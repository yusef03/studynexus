from datetime import datetime
from typing import Annotated, Optional
from uuid import UUID

from pydantic import AfterValidator, BaseModel, EmailStr, Field, StringConstraints, field_validator, model_validator

from app.core.security import MAX_PASSWORT_BYTES

MIN_PASSWORT = 10
_HAEUFIG = ("passwort", "password", "qwertz", "qwerty", "1234567890", "studynexus", "hallo", "abcdef")

Email = Annotated[EmailStr, AfterValidator(str.lower)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Code = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^\d{6}$")]


def _sicheres_passwort(wert: str) -> str:
    if len(wert) < MIN_PASSWORT:
        raise ValueError(f"Das Passwort braucht mindestens {MIN_PASSWORT} Zeichen.")
    if len(wert.encode()) > MAX_PASSWORT_BYTES:
        raise ValueError("Das Passwort ist zu lang.")
    klein = wert.lower()
    rest = klein
    for wort in _HAEUFIG:
        rest = rest.replace(wort, "")
    if len(set(klein)) < 5 or len(rest) < 5:
        raise ValueError("Das Passwort ist zu leicht zu erraten.")
    return wert


Passwort = Annotated[str, AfterValidator(_sicheres_passwort)]
Eingabe = Annotated[str, StringConstraints(min_length=1, max_length=200)]


class UserBase(BaseModel):
    email: EmailStr
    full_name: Optional[str] = None
    preferred_language: str = "de"


class UserUpdate(BaseModel):
    full_name: Optional[Name] = None
    matrikelnummer: Optional[str] = Field(default=None, max_length=20)
    birth_date: Optional[datetime] = None
    university: Optional[str] = Field(default=None, max_length=200)
    profile_picture_url: Optional[str] = Field(default=None, max_length=500)

    @field_validator("profile_picture_url")
    @classmethod
    def _nur_https(cls, v: Optional[str]) -> Optional[str]:
        if v and not v.startswith("https://"):
            raise ValueError("Bilder müssen über https:// eingebunden sein.")
        return v


class ChangePasswordRequest(BaseModel):
    old_password: Eingabe
    new_password: Passwort


class UserCreate(BaseModel):
    """Bewusst wenig: Matrikelnummer und Geburtsdatum braucht die App nicht."""
    email: Email
    full_name: Name
    password: Passwort
    preferred_language: str = Field(default="de", pattern="^[a-z]{2}$")

    @model_validator(mode="after")
    def _nicht_die_email(self) -> "UserCreate":
        name = self.email.split("@")[0]
        if len(name) >= 4 and name in self.password.lower():
            raise ValueError("Das Passwort darf deine E-Mail-Adresse nicht enthalten.")
        return self


class UserResponse(UserBase):
    id: UUID
    is_active: bool
    is_premium: bool
    is_admin: bool
    matrikelnummer: Optional[str] = None
    birth_date: Optional[datetime] = None
    university: Optional[str] = None
    profile_picture_url: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class LoginRequest(BaseModel):
    email: Email
    password: Eingabe


class VerifyEmailRequest(LoginRequest):
    code: Code


class PasswortVergessenRequest(BaseModel):
    email: Email


class PasswortNeuRequest(BaseModel):
    email: Email
    code: Code
    new_password: Passwort


class KontoLoeschenRequest(BaseModel):
    password: Eingabe


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
