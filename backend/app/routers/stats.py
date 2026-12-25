from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.database import get_db
from app.models.user import User
from app.schemas.study_plan import StatsResponse
from app.services.study_context import lade_kontext
from app.services.study_rules import werte_meilensteine_aus

router = APIRouter(prefix="/me", tags=["stats"])


@router.get("/stats", response_model=StatsResponse)
def get_my_stats(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    k = lade_kontext(db, current_user.id)
    a = k.auswertung
    gesamt_ects = k.program.gesamt_ects if k.program else 0
    fortschritt = round(a.ects / gesamt_ects * 100, 1) if gesamt_ects > 0 else 0.0

    return StatsResponse(
        gpa=a.note,
        gpa_genau=a.note_genau,
        praedikat=a.praedikat,
        auszeichnung=a.auszeichnung,
        erreichte_ects=a.ects,
        zusatz_ects=a.zusatz_ects,
        gesamt_ects=gesamt_ects,
        fortschritt_prozent=min(fortschritt, 100.0),
        bestandene_module=a.bestanden,
        nicht_bestandene_module=a.nicht_bestanden,
        offene_module=a.offen,
        meilensteine=werte_meilensteine_aus(
            k.regeln, k.katalog, k.voraussetzungen, a.bestandene_module, a.ects
        ),
    )
