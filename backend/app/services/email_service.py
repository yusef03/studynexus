"""E-Mails an Studierende. Ohne RESEND_API_KEY landet der Text beim Entwickeln im Log."""
import logging
from html import escape

import resend

from app.config import settings

log = logging.getLogger("studynexus.mail")


def _sende(an: str, betreff: str, absatz: str, hervorgehoben: str = "", schluss: str = "") -> None:
    if not settings.RESEND_API_KEY:
        if settings.ist_produktion:
            log.error("RESEND_API_KEY fehlt, E-Mail nicht gesendet: %s", betreff)
        else:
            log.warning("E-Mail an %s: %s %s", an, betreff, hervorgehoben)
        return
    kasten = (
        '<h1 style="background:#f4f4f5;padding:12px;letter-spacing:4px;text-align:center;border-radius:8px">'
        f"{escape(hervorgehoben)}</h1>" if hervorgehoben else ""
    )
    resend.api_key = settings.RESEND_API_KEY
    try:
        resend.Emails.send({
            "from": settings.MAIL_FROM, "to": an, "subject": betreff,
            "html": '<div style="font-family:sans-serif;max-width:600px;margin:0 auto">'
                    f"<h2>{escape(betreff)}</h2><p>{escape(absatz)}</p>{kasten}<p>{escape(schluss)}</p></div>",
        })
    except Exception as e:
        # Ohne Empfänger und Inhalt, damit keine Codes im Log stehen
        log.error("E-Mail nicht gesendet: %s", type(e).__name__)


def send_verification_email(to_email: str, code: str) -> None:
    _sende(to_email, "Willkommen bei StudyNexus", "Dein Bestätigungscode lautet:", code,
           "Er gilt 15 Minuten. Wenn du dich nicht registriert hast, ignoriere diese E-Mail.")


def send_existing_account_email(to_email: str) -> None:
    _sende(to_email, "Du hast schon ein StudyNexus-Konto",
           "Jemand wollte sich mit deiner Adresse registrieren. Du hast schon ein Konto und kannst dich einfach anmelden.",
           schluss="Passwort vergessen? Auf der Anmeldeseite kannst du ein neues festlegen.")


def send_reset_code_email(to_email: str, code: str) -> None:
    _sende(to_email, "Neues Passwort für StudyNexus", "Mit diesem Code legst du ein neues Passwort fest:", code,
           "Er gilt 15 Minuten. Wenn du das nicht warst, ignoriere diese E-Mail. Dein Passwort bleibt gleich.")
