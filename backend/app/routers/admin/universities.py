"""Admin Universities CRUD (Sprint 5 Phase 3).

Universities have no soft-delete (no student data tied directly).
DELETE only allowed when no faculties exist.
"""
from uuid import UUID
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.university import University
from app.core.semester import SemesterCode
from app.models.faculty import Faculty
from app.models.program import Program
from app.models.semester_kalender import SemesterKalender
from app.core.admin_auth import get_admin_user, get_verified_admin
from app.core.audit import AuditLogger, get_audit_logger
from app.models.user import User
from app.schemas.admin.po import (
    AdminUniversityCreate,
    AdminUniversityPatch,
    AdminUniversityResponse,
    AdminUniversityDetailResponse,
    AdminFacultyResponse,
    AdminSemesterkalender,
)
from app.schemas.semesterkalender import Semesterdaten

router = APIRouter(prefix="/universities", tags=["admin-universities"])


@router.get("", response_model=List[AdminUniversityResponse])
def list_universities(
    admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    return db.query(University).order_by(University.name).all()


@router.post("", response_model=AdminUniversityResponse, status_code=status.HTTP_201_CREATED)
def create_university(
    payload: AdminUniversityCreate,
    admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
    audit: AuditLogger = Depends(get_audit_logger),
):
    uni = University(**payload.model_dump())
    db.add(uni)
    db.flush()
    audit.log("CREATE", "University", entity_id=uni.id, entity_label=uni.name, new_value=payload.model_dump())
    db.commit()
    db.refresh(uni)
    return uni


@router.get("/{university_id}", response_model=AdminUniversityDetailResponse)
def get_university(
    university_id: UUID,
    admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    uni = db.get(University, university_id)
    if not uni:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="University not found")
    faculties = db.query(Faculty).filter(Faculty.university_id == university_id).all()
    return AdminUniversityDetailResponse(
        **AdminUniversityResponse.model_validate(uni).model_dump(),
        faculties=[AdminFacultyResponse.model_validate(f) for f in faculties],
    )


@router.patch("/{university_id}", response_model=AdminUniversityResponse)
def patch_university(
    university_id: UUID,
    payload: AdminUniversityPatch,
    admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
    audit: AuditLogger = Depends(get_audit_logger),
):
    uni = db.get(University, university_id)
    if not uni:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="University not found")

    old_snap = {"name": uni.name, "kuerzel": uni.kuerzel}
    for field, value in payload.model_dump(exclude_none=True).items():
        setattr(uni, field, value)

    db.flush()
    audit.log("UPDATE", "University", entity_id=uni.id, entity_label=uni.name, old_value=old_snap, new_value=payload.model_dump(exclude_none=True))
    db.commit()
    db.refresh(uni)
    return uni


@router.delete("/{university_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_university(
    university_id: UUID,
    verified_admin: User = Depends(get_verified_admin),
    db: Session = Depends(get_db),
    audit: AuditLogger = Depends(get_audit_logger),
):
    uni = db.get(University, university_id)
    if not uni:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="University not found")

    faculty_count = db.query(Faculty).filter(Faculty.university_id == university_id).count()
    if faculty_count > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot delete university with {faculty_count} faculties. Remove faculties first.",
        )

    audit.log("DELETE", "University", entity_id=uni.id, entity_label=uni.name, old_value={"name": uni.name})
    db.flush()
    db.delete(uni)
    db.commit()
    return None


# ── Semesterkalender ──────────────────────────────────────────────────────────

def _zeile(db: Session, university_id: UUID, program_id: Optional[UUID], semester: str) -> Optional[SemesterKalender]:
    return db.query(SemesterKalender).filter(
        SemesterKalender.university_id == university_id, SemesterKalender.semester == semester,
        SemesterKalender.program_id.is_(None) if program_id is None else SemesterKalender.program_id == program_id,
    ).first()


@router.get("/{university_id}/semesterkalender", response_model=List[AdminSemesterkalender])
def list_semesterkalender(university_id: UUID, admin: User = Depends(get_admin_user), db: Session = Depends(get_db)):
    zeilen = db.query(SemesterKalender).filter(SemesterKalender.university_id == university_id).all()
    return sorted(zeilen, key=lambda z: (z.semester[:4], z.semester[4:], str(z.program_id or "")), reverse=True)


@router.put("/{university_id}/semesterkalender/{semester}", response_model=AdminSemesterkalender)
def put_semesterkalender(
    university_id: UUID,
    semester: SemesterCode,
    payload: Semesterdaten,
    program_id: Optional[UUID] = Query(None, description="Nur für diesen Studiengang"),
    admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
    audit: AuditLogger = Depends(get_audit_logger),
):
    """Termine, Fristen und Beiträge eines Semesters. Gilt sofort für alle, ohne neuen Code."""
    uni = db.get(University, university_id)
    if not uni or (program_id and not db.query(Program.id).join(Faculty).filter(
        Program.id == program_id, Faculty.university_id == university_id
    ).first()):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="University or program not found")
    zeile = _zeile(db, university_id, program_id, semester)
    alt = zeile.daten if zeile else None
    if not zeile:
        zeile = SemesterKalender(university_id=university_id, program_id=program_id, semester=semester)
        db.add(zeile)
    zeile.daten = payload.model_dump(mode="json")
    db.flush()
    audit.log(
        "UPDATE" if alt else "CREATE", "Semesterkalender", entity_id=zeile.id, entity_label=f"{uni.kuerzel} {semester}",
        old_value=alt, new_value=zeile.daten,
    )
    db.commit()
    return zeile


@router.delete("/{university_id}/semesterkalender/{semester}", status_code=status.HTTP_204_NO_CONTENT)
def delete_semesterkalender(
    university_id: UUID,
    semester: SemesterCode,
    program_id: Optional[UUID] = Query(None),
    admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
    audit: AuditLogger = Depends(get_audit_logger),
):
    zeile = _zeile(db, university_id, program_id, semester)
    if not zeile:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Semesterkalender not found")
    audit.log("DELETE", "Semesterkalender", entity_id=zeile.id, entity_label=semester, old_value=zeile.daten)
    db.delete(zeile)
    db.commit()
