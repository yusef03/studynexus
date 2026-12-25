"""Einmal-Codes per E-Mail, zum Bestätigen und für ein neues Passwort.

In Redis liegt nur ein Hash. Ein Code gilt 15 Minuten, einmal und für höchstens fünf Versuche.
"""
import hashlib
import hmac
import secrets
from typing import Literal

from app.config import settings
from app.core import speicher

GUELTIG_SEKUNDEN = 15 * 60
MAX_VERSUCHE = 5
Zweck = Literal["bestaetigen", "passwort"]


def _schluessel(zweck: Zweck, email: str) -> str:
    return f"code:{zweck}:{email.lower()}"


def _hash(schluessel: str, code: str) -> str:
    return hmac.new(settings.SECRET_KEY.encode(), f"{schluessel}:{code}".encode(), hashlib.sha256).hexdigest()


def erzeuge(zweck: Zweck, email: str) -> str:
    code, schluessel = f"{secrets.randbelow(1_000_000):06d}", _schluessel(zweck, email)
    speicher.redis_client.pipeline().set(schluessel, _hash(schluessel, code), ex=GUELTIG_SEKUNDEN).delete(
        f"{schluessel}:versuche"
    ).execute()
    return code


def loese_ein(zweck: Zweck, email: str, code: str) -> bool:
    schluessel = _schluessel(zweck, email)
    # Erst zählen, dann vergleichen: auch gleichzeitige Anfragen kommen nicht über das Limit
    versuch, _ = speicher.redis_client.pipeline().incr(f"{schluessel}:versuche").expire(
        f"{schluessel}:versuche", GUELTIG_SEKUNDEN
    ).execute()
    if versuch > MAX_VERSUCHE:
        speicher.redis_client.delete(schluessel)
        return False
    erwartet = speicher.redis_client.get(schluessel)
    if not erwartet or not hmac.compare_digest(erwartet, _hash(schluessel, code)):
        return False
    # Nur wer den Eintrag wirklich löscht, darf ihn benutzen
    return speicher.redis_client.delete(schluessel) == 1
