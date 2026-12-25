"""Begrenzt wiederholte Versuche, z. B. beim Anmelden."""
from fastapi import HTTPException, Request, status

from app.core import speicher

VIERTELSTUNDE = 15 * 60


def _schluessel(name: str) -> str:
    return f"versuche:{name}"


def pruefe(name: str, maximum: int) -> None:
    """429, wenn das Maximum in diesem Zeitfenster schon erreicht ist."""
    schluessel = _schluessel(name)
    if int(speicher.redis_client.get(schluessel) or 0) >= maximum:
        rest = max(speicher.redis_client.ttl(schluessel), 1)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Zu viele Versuche. Bitte in {rest // 60 + 1} Minuten noch einmal probieren.",
            headers={"Retry-After": str(rest)},
        )


def zaehle(name: str, sekunden: int = VIERTELSTUNDE) -> None:
    schluessel = _schluessel(name)
    # Anlegen mit Ablauf und Hochzählen in einem Schritt, damit kein Zähler ewig stehen bleibt
    speicher.redis_client.pipeline().set(schluessel, 0, ex=sekunden, nx=True).incr(schluessel).execute()


def verbrauche(name: str, maximum: int, sekunden: int = VIERTELSTUNDE) -> None:
    pruefe(name, maximum)
    zaehle(name, sekunden)


def vergiss(name: str) -> None:
    speicher.redis_client.delete(_schluessel(name))


def ip_von(request: Request) -> str:
    return request.client.host if request.client else "unbekannt"
