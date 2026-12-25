"""Admin User Management (Sprint 5 Phase 2).

Endpoints:
  GET    /admin/users             → Paginated user list (search, filter, ADR-022)
  GET    /admin/users/{id}        → Full user detail incl. study plan summary
  PATCH  /admin/users/{id}        → Toggle is_active/is_premium/is_verified, admin_notes
  POST   /admin/users/{id}/reset-password → Lock old password, email a code [Admin-Token]
  DELETE /admin/users/{id}        → Hard delete incl. cascade [Admin-Token + reason]

All mutations are audit-logged (AuditLogger dependency, ADR-019).
DELETE and reset-password require a valid Admin-Session token (ADR-019).
"""
import math
import secrets
from uuid import UUID
from typing import Optional
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, BackgroundTasks, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.models.user_program import UserProgram
from app.models.exam_regulation import ExamRegulation
from app.models.program import Program
from app.core import codes
from app.core.admin_auth import get_admin_user, get_verified_admin
from app.core.audit import AuditLogger, get_audit_logger
from app.core.security import hash_password
from app.services.konto import loesche_konto
from app.services.study_context import lade_kontext
from app.services.email_service import send_reset_code_email
from app.schemas.admin.user import (
    AdminUserListItem,
    AdminUserListResponse,
    AdminUserDetailResponse,
    AdminUserPatch,
    DeleteUserRequest,
)

router = APIRouter(prefix="/users", tags=["admin-users"])


# ── Helpers ────────────────────────────────────────────────────────────────────

def _user_snap(user: User) -> dict:
    return {
        "is_active": user.is_active,
        "is_premium": user.is_premium,
        "is_verified": user.is_verified,
        "admin_notes": user.admin_notes,
    }


def _get_program_info(user_id: UUID, db: Session) -> tuple[Optional[str], Optional[str]]:
    """Returns (program_name, start_semester) for a user."""
    up = db.query(UserProgram).filter(UserProgram.user_id == user_id).first()
    if not up:
        return None, None
    er = db.get(ExamRegulation, up.exam_regulation_id)
    if not er:
        return None, up.start_semester
    prog = db.get(Program, er.program_id)
    return (prog.name if prog else None), up.start_semester


def _get_module_summary(user_id: UUID, db: Session) -> dict:
    """Gleiche Berechnung wie im Dashboard der Studierenden."""
    k = lade_kontext(db, user_id)
    return {
        "total_modules": len(k.student_modules),
        "passed_modules": k.auswertung.bestanden,
        "erreichte_ects": k.auswertung.ects,
        "gpa": k.auswertung.note,
    }


def _build_list_item(user: User, db: Session) -> AdminUserListItem:
    program_name, start_semester = _get_program_info(user.id, db)
    summary = _get_module_summary(user.id, db)
    return AdminUserListItem(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        matrikelnummer=user.matrikelnummer,
        is_active=user.is_active,
        is_premium=user.is_premium,
        is_verified=user.is_verified,
        is_admin=user.is_admin,
        preferred_language=user.preferred_language,
        created_at=user.created_at,
        last_login_at=user.last_login_at,
        program_name=program_name,
        start_semester=start_semester,
        total_modules=summary["total_modules"],
        passed_modules=summary["passed_modules"],
        erreichte_ects=summary["erreichte_ects"],
    )


def _build_detail(user: User, db: Session) -> AdminUserDetailResponse:
    program_name, start_semester = _get_program_info(user.id, db)
    summary = _get_module_summary(user.id, db)
    return AdminUserDetailResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        matrikelnummer=user.matrikelnummer,
        university=user.university,
        birth_date=user.birth_date,
        is_active=user.is_active,
        is_premium=user.is_premium,
        is_verified=user.is_verified,
        is_admin=user.is_admin,
        preferred_language=user.preferred_language,
        admin_notes=user.admin_notes,
        created_at=user.created_at,
        last_login_at=user.last_login_at,
        program_name=program_name,
        start_semester=start_semester,
        total_modules=summary["total_modules"],
        passed_modules=summary["passed_modules"],
        erreichte_ects=summary["erreichte_ects"],
        gpa=summary["gpa"],
    )


# ── Endpoints ──────────────────────────────────────────────────────────────────

@router.get("", response_model=AdminUserListResponse)
def list_users(
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    search: Optional[str] = Query(None, description="Name, Email oder Matrikelnummer"),
    is_active: Optional[bool] = Query(None),
    is_premium: Optional[bool] = Query(None),
    is_verified: Optional[bool] = Query(None),
    admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    q = db.query(User)

    if search:
        term = f"%{search}%"
        q = q.filter(
            or_(
                User.email.ilike(term),
                User.full_name.ilike(term),
                User.matrikelnummer.ilike(term),
            )
        )
    if is_active is not None:
        q = q.filter(User.is_active == is_active)
    if is_premium is not None:
        q = q.filter(User.is_premium == is_premium)
    if is_verified is not None:
        q = q.filter(User.is_verified == is_verified)

    total = q.count()
    users = q.order_by(User.created_at.desc()).offset((page - 1) * page_size).limit(page_size).all()

    return AdminUserListResponse(
        items=[_build_list_item(u, db) for u in users],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=math.ceil(total / page_size) if total > 0 else 1,
    )


@router.get("/{user_id}", response_model=AdminUserDetailResponse)
def get_user(
    user_id: UUID,
    admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return _build_detail(user, db)


@router.patch("/{user_id}", response_model=AdminUserDetailResponse)
def patch_user(
    user_id: UUID,
    payload: AdminUserPatch,
    admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
    audit: AuditLogger = Depends(get_audit_logger),
):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    old_snap = _user_snap(user)

    if payload.is_active is not None:
        if payload.is_active is False and user.id == admin.id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot deactivate your own account.")
        user.is_active = payload.is_active
    if payload.is_premium is not None:
        user.is_premium = payload.is_premium
    if payload.is_verified is not None:
        user.is_verified = payload.is_verified
    if payload.admin_notes is not None:
        user.admin_notes = payload.admin_notes

    db.flush()
    audit.log(
        action="UPDATE",
        entity_type="User",
        entity_id=user.id,
        entity_label=f"{user.full_name} <{user.email}>",
        old_value=old_snap,
        new_value=_user_snap(user),
    )
    db.commit()
    db.refresh(user)
    return _build_detail(user, db)


@router.post("/{user_id}/reset-password", status_code=status.HTTP_200_OK)
def reset_password(
    user_id: UUID,
    background_tasks: BackgroundTasks,
    verified_admin: User = Depends(get_verified_admin),
    db: Session = Depends(get_db),
    audit: AuditLogger = Depends(get_audit_logger),
):
    """Sperrt das alte Passwort und schickt einen Code, mit dem die Person selbst ein neues festlegt."""
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    user.hashed_password = hash_password(secrets.token_urlsafe(32))
    user.token_version += 1

    audit.log(
        action="RESET_PASSWORD",
        entity_type="User",
        entity_id=user.id,
        entity_label=f"{user.full_name} <{user.email}>",
    )
    db.commit()

    background_tasks.add_task(send_reset_code_email, user.email, codes.erzeuge("passwort", user.email))
    return {"detail": "Password reset. The user received a code to choose a new one."}


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(
    user_id: UUID,
    reason: str = Query(..., min_length=1, description="Begründung für die Löschung"),
    verified_admin: User = Depends(get_verified_admin),
    db: Session = Depends(get_db),
    audit: AuditLogger = Depends(get_audit_logger),
):
    """Hard-delete user and all their data. [Admin-Token + reason required]"""
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if user.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin accounts cannot be deleted via this endpoint.",
        )

    old_snap = {
        "email": user.email,
        "full_name": user.full_name,
        "matrikelnummer": user.matrikelnummer,
        "created_at": user.created_at.isoformat() if user.created_at else None,
    }

    audit.log(
        action="DELETE",
        entity_type="User",
        entity_id=user.id,
        entity_label=f"{user.full_name} <{user.email}>",
        old_value=old_snap,
        reason=reason,
    )

    loesche_konto(db, user)
    db.commit()
    return None
