"""Passwörter und Sitzungen."""
import uuid
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt

from app.config import settings
from app.core import speicher

# bcrypt berücksichtigt nur die ersten 72 Bytes
MAX_PASSWORT_BYTES = 72


class SitzungUngueltig(Exception):
    pass


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode()[:MAX_PASSWORT_BYTES], bcrypt.gensalt()).decode()


def verify_password(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(plain.encode()[:MAX_PASSWORT_BYTES], hashed.encode())


_PLATZHALTER = hash_password(uuid.uuid4().hex)


def verify_password_or_dummy(plain: str, user) -> bool:
    """Dauert gleich lang, egal ob es das Konto gibt. So verrät die Antwortzeit nichts."""
    passt = verify_password(plain, user.hashed_password if user else _PLATZHALTER)
    return passt and user is not None


def create_access_token(subject: str, is_admin: bool = False, version: int = 0) -> str:
    jetzt = datetime.now(timezone.utc)
    return jwt.encode(
        {
            "sub": subject, "iat": jetzt, "exp": jetzt + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
            "jti": uuid.uuid4().hex, "ver": version, "is_admin": is_admin,
        },
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )


def token_fuer(user) -> str:
    return create_access_token(str(user.id), is_admin=user.is_admin, version=user.token_version)


def _gesperrt(jti: str) -> str:
    return f"abgemeldet:{jti}"


def lies_token(token: str) -> dict:
    try:
        payload = jwt.decode(
            token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM],
            options={"require": ["sub", "exp", "jti", "ver"]},
        )
        uuid.UUID(payload["sub"])
    except (jwt.PyJWTError, ValueError) as e:
        raise SitzungUngueltig from e
    if speicher.redis_client.exists(_gesperrt(payload["jti"])):
        raise SitzungUngueltig
    return payload


def sperre_token(token: str) -> None:
    """Meldet genau diese Sitzung ab, andere Geräte bleiben angemeldet."""
    payload = lies_token(token)
    rest = int(payload["exp"] - datetime.now(timezone.utc).timestamp()) + 1
    speicher.redis_client.set(_gesperrt(payload["jti"]), "1", ex=max(rest, 1))
