"""Semesterbeiträge: was bezahlt ist und was als Nächstes fällig wird."""
from datetime import date
from decimal import Decimal
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, field_serializer
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.core.semester import Semester, SemesterCode
from app.database import get_db
from app.models.semesterbeitrag import Semesterbeitrag
from app.models.user import User
from app.schemas.semesterkalender import Posten
from app.services.hochschule import hochschule_zum_studiengang, lade_semesterdaten
from app.services.importieren import speichere_beitrag
from app.services.study_context import lade_kontext

router = APIRouter(prefix="/me/beitraege", tags=["beitraege"])


class BeitragRequest(BaseModel):
    posten: List[Posten] = Field(min_length=1, max_length=20)
    bezahlt: bool = False


class BeitragResponse(BaseModel):
    semester: str
    fachsemester: int
    posten: List[Posten]
    summe: Decimal
    bezahlt: bool
    # EIGEN: selbst eingetragen oder importiert, HOCHSCHULE: offizieller Betrag,
    # SCHAETZUNG: Betrag des Vorsemesters, FEHLT: nichts bekannt
    herkunft: Literal["EIGEN", "HOCHSCHULE", "SCHAETZUNG", "FEHLT"]
    rueckmeldung_von: Optional[date] = None
    rueckmeldung_bis: Optional[date] = None
    quelle: Optional[str] = None

    @field_serializer("summe")
    def _zahl(self, wert: Decimal) -> float:
        return float(wert)


class BeitraegeResponse(BaseModel):
    aktuelles_semester: str
    semester: List[BeitragResponse]
    gesamt_bezahlt: float


@router.get("", response_model=BeitraegeResponse)
def get_beitraege(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    k = lade_kontext(db, current_user.id)
    if not k.user_program:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No program selected")
    daten = lade_semesterdaten(db, hochschule_zum_studiengang(db, k.program), k.program)
    eigene = {b.semester: b for b in db.query(Semesterbeitrag).filter(Semesterbeitrag.user_id == current_user.id)}
    start, aktuell = Semester.lies(k.user_program.start_semester), k.aktuelles_semester

    ergebnis, vorher = [], []
    for i in range(max(aktuell - start, 0) + 2):
        semester = start + i
        info, eigener = daten.get(semester.code), eigene.get(semester.code)
        if eigener:
            posten, herkunft = [Posten.model_validate(p) for p in eigener.posten], "EIGEN"
        elif info and info.beitrag:
            posten, herkunft = info.beitrag, "HOCHSCHULE"
        elif vorher and semester > aktuell:
            posten, herkunft = vorher, "SCHAETZUNG"
        else:
            posten, herkunft = [], "FEHLT"
        frist = next((t for t in info.termine if t.art == "RUECKMELDUNG"), None) if info else None
        ergebnis.append(BeitragResponse(
            semester=semester.code, fachsemester=i + 1, posten=posten, summe=sum((p.betrag for p in posten), Decimal(0)),
            bezahlt=bool(eigener and eigener.bezahlt), herkunft=herkunft,
            rueckmeldung_von=frist.von if frist else None, rueckmeldung_bis=frist.bis if frist else None,
            quelle=info.quelle if info and herkunft == "HOCHSCHULE" else None,
        ))
        vorher = posten or vorher
    return BeitraegeResponse(
        aktuelles_semester=aktuell.code, semester=ergebnis,
        gesamt_bezahlt=float(sum((b.summe for b in ergebnis if b.bezahlt), Decimal(0))),
    )


@router.put("/{semester}", status_code=status.HTTP_204_NO_CONTENT)
def put_beitrag(
    semester: SemesterCode, payload: BeitragRequest,
    db: Session = Depends(get_db), current_user: User = Depends(get_current_user),
):
    speichere_beitrag(db, current_user.id, semester, payload.posten, payload.bezahlt)
    db.commit()


@router.delete("/{semester}", status_code=status.HTTP_204_NO_CONTENT)
def delete_beitrag(semester: SemesterCode, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Zurück zum offiziellen Betrag."""
    db.query(Semesterbeitrag).filter(
        Semesterbeitrag.user_id == current_user.id, Semesterbeitrag.semester == semester
    ).delete()
    db.commit()
