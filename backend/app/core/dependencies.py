from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.security import SitzungUngueltig, lies_token
from app.database import get_db
from app.models.user import User

bearer_scheme = HTTPBearer()


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    ungueltig = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = lies_token(credentials.credentials)
    except SitzungUngueltig:
        raise ungueltig
    user = db.get(User, payload["sub"])
    # Eine höhere Version heißt: Passwort geändert oder überall abgemeldet
    if not user or not user.is_active or payload["ver"] != user.token_version:
        raise ungueltig
    return user
