from datetime import date, time, timedelta
from typing import Dict, List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core import semester as zeit
from app.core.dependencies import get_current_user
from app.core.semester import Semester
from app.database import get_db
from app.models.event import Event
from app.models.exam_regulation import ExamRegulation
from app.models.module import Module
from app.models.program import Program
from app.models.student_module import StudentModule
from app.models.task import Task
from app.models.user import User
from app.models.user_program import UserProgram
from app.schemas.regelwerk import regelwerk_von
from app.services.hochschule import hochschule_zum_studiengang, hochschule_zur_email, lade_semesterdaten
from app.services.kalender import Kalenderquelle, als_ics, termine

router = APIRouter(prefix="/me/kalender", tags=["kalender"])

MAX_TAGE = 400


class TerminResponse(BaseModel):
    id: str
    art: str
    titel: Dict[str, str]
    datum: date
    bis_datum: date
    von: Optional[time]
    bis: Optional[time]
    ort: Optional[str]
    person: Optional[str]
    event_id: Optional[UUID]
    event_type: Optional[str]
    student_module_id: Optional[UUID]
    frist_art: Optional[str]
    versteckt: bool

    model_config = {"from_attributes": True}


class SemesterInfo(BaseModel):
    code: str
    von: date
    bis: date
    vorlesung_von: Optional[date]
    vorlesung_bis: Optional[date]
    vorlaeufig: bool
    quelle: Optional[str]


class KalenderResponse(BaseModel):
    heute: date
    aktuelles_semester: str
    semester: List[SemesterInfo]
    termine: List[TerminResponse]


def lade_quelle(db: Session, user_id) -> Kalenderquelle:
    up = db.query(UserProgram).filter(UserProgram.user_id == user_id).first()
    er = db.get(ExamRegulation, up.exam_regulation_id) if up else None
    program = db.get(Program, er.program_id) if er else None
    uni = hochschule_zum_studiengang(db, program) if program else hochschule_zur_email(db, db.get(User, user_id).email)
    student_modules = db.query(StudentModule).filter(StudentModule.user_id == user_id).all()
    ids = {sm.module_id for sm in student_modules if sm.module_id}
    return Kalenderquelle(
        events=db.query(Event).filter(Event.user_id == user_id).all(),
        student_modules=student_modules,
        tasks=db.query(Task).filter(Task.user_id == user_id).all(),
        module_namen=dict(db.query(Module.id, Module.name).filter(Module.id.in_(ids)).all()) if ids else {},
        semesterdaten=lade_semesterdaten(db, uni, program),
        beginn=regelwerk_von(er).semesterbeginn,
    )


@router.get("", response_model=KalenderResponse)
def get_kalender(
    von: date = Query(...),
    bis: date = Query(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not 0 <= (bis - von).days <= MAX_TAGE:
        raise HTTPException(status_code=422, detail=f"Der Zeitraum darf höchstens {MAX_TAGE} Tage lang sein.")
    quelle = lade_quelle(db, current_user.id)
    semester, infos = Semester.am(von, quelle.beginn), []
    while semester.beginn(quelle.beginn) <= bis:
        daten = quelle.semesterdaten.get(semester.code)
        zeitraum = daten.vorlesungszeit if daten else None
        infos.append(SemesterInfo(
            code=semester.code, von=semester.beginn(quelle.beginn), bis=semester.ende(quelle.beginn),
            vorlesung_von=zeitraum.von if zeitraum else None, vorlesung_bis=zeitraum.bis if zeitraum else None,
            vorlaeufig=bool(daten and daten.vorlaeufig), quelle=daten.quelle if daten else None,
        ))
        semester += 1
    heute = zeit.heute()
    return KalenderResponse(
        heute=heute, aktuelles_semester=Semester.am(heute, quelle.beginn).code, semester=infos,
        termine=[TerminResponse.model_validate(t) for t in termine(quelle, von, bis)],
    )


@router.get("/export.ics")
def export(
    sprache: str = Query("de", pattern="^[a-z]{2}$"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Laufendes und nächstes Semester für Apple, Google oder Outlook."""
    quelle = lade_quelle(db, current_user.id)
    semester = Semester.am(zeit.heute(), quelle.beginn)
    # Prüfungszeiträume liegen teils vor dem Semesterbeginn
    von, bis = semester.beginn(quelle.beginn) - timedelta(days=31), (semester + 1).ende(quelle.beginn)
    return Response(
        als_ics(termine(quelle, von, bis), sprache), media_type="text/calendar; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="studynexus.ics"'},
    )
