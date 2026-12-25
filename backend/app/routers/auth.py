"""Registrieren, Anmelden, Abmelden, Passwort vergessen.

Keine Antwort verrät, ob es zu einer E-Mail-Adresse ein Konto gibt.
"""
from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.orm import Session

from app.config import settings
from app.core import codes
from app.core.audit import AuditLogger
from app.core.begrenzung import ip_von, pruefe, verbrauche, vergiss, zaehle
from app.core.dependencies import bearer_scheme
from app.core.security import SitzungUngueltig, hash_password, sperre_token, token_fuer, verify_password_or_dummy
from app.database import get_db
from app.models.user import User
from app.schemas.user import (
    LoginRequest,
    PasswortNeuRequest,
    PasswortVergessenRequest,
    TokenResponse,
    UserCreate,
    VerifyEmailRequest,
)
from app.services.email_service import send_existing_account_email, send_reset_code_email, send_verification_email
from app.services.hochschule import hochschule_zur_email

router = APIRouter(prefix="/auth", tags=["auth"])

MAX_PRO_KONTO, MAX_PRO_IP, MAX_MAILS = 10, 100, 5
CODE_FALSCH = "Der Code ist falsch oder abgelaufen."


def sitzung(user: User) -> TokenResponse:
    return TokenResponse(access_token=token_fuer(user), expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60)


def _mail_erlaubt(email: str, request: Request) -> None:
    verbrauche(f"mail-ip:{ip_von(request)}", MAX_PRO_IP)
    verbrauche(f"mail:{email}", MAX_MAILS)


def _pruefe_passwort(db: Session, daten: LoginRequest, request: Request):
    """Nutzer bei richtigem Passwort, sonst 401. Fehlversuche werden pro Konto und Adresse gezählt."""
    konto, ip = f"login:{daten.email}", f"login-ip:{ip_von(request)}"
    pruefe(konto, MAX_PRO_KONTO)
    pruefe(ip, MAX_PRO_IP)
    user = db.query(User).filter(User.email == daten.email).first()
    if not verify_password_or_dummy(daten.password, user):
        zaehle(konto)
        zaehle(ip)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="E-Mail oder Passwort ist falsch.")
    vergiss(konto)
    return user


@router.post("/register", status_code=status.HTTP_202_ACCEPTED)
def register(payload: UserCreate, request: Request, tasks: BackgroundTasks, db: Session = Depends(get_db)):
    if not (uni := hochschule_zur_email(db, payload.email)):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Registrieren geht nur mit der E-Mail-Adresse einer freigeschalteten Hochschule.",
        )
    _mail_erlaubt(payload.email, request)
    passwort = hash_password(payload.password)  # immer rechnen, damit die Antwortzeit gleich bleibt
    user = db.query(User).filter(User.email == payload.email).first()
    if user and user.is_verified:
        tasks.add_task(send_existing_account_email, payload.email)
    else:
        # Ein unbestätigtes Konto gehört noch niemandem und darf überschrieben werden
        user = user or User(email=payload.email, is_verified=False)
        user.full_name, user.hashed_password = payload.full_name, passwort
        user.preferred_language, user.university = payload.preferred_language, uni.name
        db.add(user)
        db.commit()
        tasks.add_task(send_verification_email, payload.email, codes.erzeuge("bestaetigen", payload.email))
    return {"msg": "Wir haben dir eine E-Mail geschickt."}


@router.post("/verify", response_model=TokenResponse)
def verify_email(payload: VerifyEmailRequest, request: Request, db: Session = Depends(get_db)):
    """Mit Passwort, damit niemand ein fremd angelegtes Konto für jemand anderen bestätigt."""
    user = _pruefe_passwort(db, payload, request)
    if user.is_verified or not codes.loese_ein("bestaetigen", payload.email, payload.code):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=CODE_FALSCH)
    user.is_verified = True
    return _angemeldet(db, user, request)


@router.post("/code", status_code=status.HTTP_202_ACCEPTED)
def neuer_code(payload: LoginRequest, request: Request, tasks: BackgroundTasks, db: Session = Depends(get_db)):
    user = _pruefe_passwort(db, payload, request)
    _mail_erlaubt(payload.email, request)
    if not user.is_verified:
        tasks.add_task(send_verification_email, user.email, codes.erzeuge("bestaetigen", payload.email))
    return {"msg": "Wir haben dir eine E-Mail geschickt."}


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    user = _pruefe_passwort(db, payload, request)
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Dieses Konto ist gesperrt.")
    if not user.is_verified:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="NICHT_BESTAETIGT")
    return _angemeldet(db, user, request)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme)):
    try:
        sperre_token(credentials.credentials)
    except SitzungUngueltig:
        pass  # schon abgemeldet


@router.post("/passwort-vergessen", status_code=status.HTTP_202_ACCEPTED)
def passwort_vergessen(
    payload: PasswortVergessenRequest, request: Request, tasks: BackgroundTasks, db: Session = Depends(get_db)
):
    _mail_erlaubt(payload.email, request)
    user = db.query(User).filter(User.email == payload.email).first()
    if user and user.is_active:
        tasks.add_task(send_reset_code_email, user.email, codes.erzeuge("passwort", payload.email))
    return {"msg": "Falls es das Konto gibt, haben wir dir eine E-Mail geschickt."}


@router.post("/passwort-neu", status_code=status.HTTP_204_NO_CONTENT)
def passwort_neu(payload: PasswortNeuRequest, request: Request, db: Session = Depends(get_db)):
    verbrauche(f"passwort-neu-ip:{ip_von(request)}", MAX_PRO_IP)
    gueltig = codes.loese_ein("passwort", payload.email, payload.code)
    user = db.query(User).filter(User.email == payload.email).first()
    if not gueltig or not user:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=CODE_FALSCH)
    user.hashed_password = hash_password(payload.new_password)
    user.token_version += 1
    user.is_verified = True  # der Code kam über diese E-Mail-Adresse
    db.commit()
    vergiss(f"login:{payload.email}")


def _angemeldet(db: Session, user: User, request: Request) -> TokenResponse:
    user.last_login_at = datetime.now(timezone.utc)
    if user.is_admin:
        AuditLogger(db=db, admin=user, ip=ip_von(request)).log(
            action="LOGIN", entity_type="SYSTEM", entity_label=user.email, reason="Admin Panel Login"
        )
    db.commit()
    return sitzung(user)
