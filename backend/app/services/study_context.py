"""Lädt alles, was die Auswertung eines Studierenden braucht."""
from dataclasses import dataclass
from functools import cached_property
from typing import Dict, List, Optional

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core import semester as zeit
from app.core.semester import Semester
from app.models.exam_regulation import ExamRegulation
from app.models.module import ModulTyp, Module
from app.models.module_prerequisite import ModulePrerequisite
from app.models.program import Program
from app.models.student_module import StudentModule, StudiengangStatus
from app.models.user_program import UserProgram
from app.schemas.regelwerk import Regelwerk, regelwerk_von
from app.services.planung import Plan, plane
from app.services.study_rules import Auswertung, werte_aus


@dataclass
class Studienkontext:
    user_program: Optional[UserProgram]
    exam_regulation: Optional[ExamRegulation]
    program: Optional[Program]
    regeln: Regelwerk
    student_modules: List[StudentModule]
    modules_by_id: Dict
    katalog: List[Module]
    voraussetzungen: List[ModulePrerequisite]
    auswertung: Auswertung

    @property
    def aktuelles_semester(self) -> Semester:
        return Semester.am(zeit.heute(), self.regeln.semesterbeginn)

    @cached_property
    def plan(self) -> Optional[Plan]:
        return plane(self, self.aktuelles_semester) if self.user_program else None


def lade_kontext(db: Session, user_id) -> Studienkontext:
    up = db.query(UserProgram).filter(UserProgram.user_id == user_id).first()
    er = db.get(ExamRegulation, up.exam_regulation_id) if up else None
    program = db.get(Program, er.program_id) if er else None
    regeln = regelwerk_von(er)

    student_modules = db.query(StudentModule).filter(StudentModule.user_id == user_id).all()
    ids = {sm.module_id for sm in student_modules} | {sm.parent_module_id for sm in student_modules}
    ids.discard(None)
    modules = db.query(Module).filter(Module.id.in_(ids)).all() if ids else []

    katalog = (
        db.query(Module).filter(Module.exam_regulation_id == er.id, Module.is_archived.is_(False)).all()
        if er else []
    )
    relevante_ids = ids | {m.id for m in katalog}
    voraussetzungen = (
        db.query(ModulePrerequisite).filter(ModulePrerequisite.module_id.in_(relevante_ids)).all()
        if relevante_ids else []
    )
    modules_by_id = {m.id: m for m in modules}
    return Studienkontext(
        user_program=up,
        exam_regulation=er,
        program=program,
        regeln=regeln,
        student_modules=student_modules,
        modules_by_id=modules_by_id,
        katalog=katalog,
        voraussetzungen=voraussetzungen,
        auswertung=werte_aus(student_modules, modules_by_id, regeln, er.id if er else None),
    )


def ergaenze_pflichtmodule(db: Session, user_id, exam_regulation_id) -> None:
    """Legt fehlende Pflichtmodule an. Gleichzeitige Aufrufe erzeugen keine Dubletten."""
    vorhanden = db.query(StudentModule.module_id).filter(
        StudentModule.user_id == user_id, StudentModule.module_id.isnot(None)
    )
    fehlend = db.query(Module.id).filter(
        Module.exam_regulation_id == exam_regulation_id,
        Module.modul_typ == ModulTyp.PFLICHT,
        Module.is_archived.is_(False),
        Module.id.notin_(vorhanden),
    ).all()
    if fehlend:
        db.execute(
            insert(StudentModule)
            .values([
                {"user_id": user_id, "module_id": id_, "status": StudiengangStatus.PLANNED, "versuch_nummer": 1}
                for (id_,) in fehlend
            ])
            .on_conflict_do_nothing()
        )
