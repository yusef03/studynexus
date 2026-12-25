from typing import List

from pydantic import model_validator
from pydantic_settings import BaseSettings

_BEISPIELWERTE = ("change-me", "changeme", "secret", "dev")


class Settings(BaseSettings):
    DATABASE_URL: str
    REDIS_URL: str = "redis://redis:6379/0"
    SECRET_KEY: str
    ALGORITHM: str = "HS256"
    # Abgemeldete und geänderte Konten werden serverseitig gesperrt, siehe core/security.py
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 7
    ENVIRONMENT: str = "development"
    ALLOWED_ORIGINS: List[str] = ["http://localhost:3000"]
    RESEND_API_KEY: str = ""
    MAIL_FROM: str = "StudyNexus <onboarding@resend.dev>"
    TIMEZONE: str = "Europe/Berlin"

    model_config = {"env_file": ".env", "extra": "ignore", "hide_input_in_errors": True}

    @property
    def ist_produktion(self) -> bool:
        return self.ENVIRONMENT == "production"

    @model_validator(mode="after")
    def _schluessel_pruefen(self) -> "Settings":
        schwach = len(self.SECRET_KEY) < 32 or self.SECRET_KEY.lower().startswith(_BEISPIELWERTE)
        if self.ist_produktion and schwach:
            raise ValueError("SECRET_KEY ist zu schwach. Erzeugen mit: openssl rand -hex 32")
        return self


settings = Settings()
