"""Notenspiegel, Prüfungsanmeldung und Zahlungsbeleg einlesen.

Die Datei wird nur im Arbeitsspeicher gelesen und nie gespeichert.
"""
from datetime import date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.begrenzung import verbrauche
from app.core.dependencies import get_current_user
from app.database import get_db
from app.importers import FORMATE, Unlesbar
from app.models.student_module import StudiengangStatus
from app.models.user import User
from app.services.hochschule import hochschule_zur_email
from app.services.importieren import ImportFehler, uebernimm
from app.services.pdf_text import MAX_BYTES, PdfFehler, pdf_text

router = APIRouter(prefix="/me/import", tags=["import"])

MAX_IMPORTE = 40


class ZeileResponse(BaseModel):
    name: str
    aktion: str
    kuerzel: Optional[str]
    status: Optional[StudiengangStatus]
    note: Optional[float]
    fehlversuche: int
    semester: Optional[str]
    datum: Optional[date]
    betrag: Optional[float]

    model_config = {"from_attributes": True}


class ImportResponse(BaseModel):
    art: str
    angewendet: bool
    studiengang: Optional[str]
    po_version: Optional[str]
    start_semester: Optional[str]
    zeilen: List[ZeileResponse]


def _begrenzt(user: User = Depends(get_current_user)) -> User:
    verbrauche(f"import:{user.id}", MAX_IMPORTE)
    return user


async def _datei(request: Request, _: User = Depends(_begrenzt)) -> bytes:
    """Liest höchstens MAX_BYTES, egal was im Content-Length steht."""
    inhalt = bytearray()
    async for stueck in request.stream():
        inhalt += stueck
        if len(inhalt) > MAX_BYTES:
            raise HTTPException(status_code=413, detail="Die Datei ist größer als 5 MB.")
    return bytes(inhalt)


@router.post("", response_model=ImportResponse)
def importiere(
    anwenden: bool = False,
    user: User = Depends(_begrenzt),
    inhalt: bytes = Depends(_datei),
    db: Session = Depends(get_db),
):
    """Ohne ``anwenden`` nur eine Vorschau."""
    uni = hochschule_zur_email(db, user.email)
    lies = FORMATE.get(uni.importformat) if uni else None
    if not lies:
        raise HTTPException(status_code=422, detail="Für deine Hochschule lassen sich noch keine Dokumente einlesen.")
    try:
        ergebnis = uebernimm(db, user, uni, lies(pdf_text(inhalt)))
    except (PdfFehler, Unlesbar, ImportFehler) as e:
        db.rollback()
        raise HTTPException(status_code=422, detail=str(e))
    antwort = ImportResponse(
        art=ergebnis.art, angewendet=anwenden, studiengang=ergebnis.studiengang, po_version=ergebnis.po_version,
        start_semester=ergebnis.start_semester, zeilen=[ZeileResponse.model_validate(z) for z in ergebnis.zeilen],
    )
    if anwenden:
        db.commit()
    else:
        db.rollback()
    return antwort
