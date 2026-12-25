"""Findet zu einer Person die Hochschule und deren Semesterdaten."""
from typing import Dict, List, Optional

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models.faculty import Faculty
from app.models.program import Program
from app.models.semester_kalender import SemesterKalender
from app.models.university import University
from app.schemas.semesterkalender import Semesterdaten


def domain_von(email: str) -> str:
    return email.rsplit("@", 1)[-1].lower()


def hochschule_zur_email(db: Session, email: str) -> Optional[University]:
    """Entscheidet auch, wer sich registrieren darf: ohne Treffer kein Konto."""
    return db.query(University).filter(University.email_domains.contains([domain_von(email)])).first()


def hochschule_zum_studiengang(db: Session, program: Program) -> University:
    return db.get(University, db.get(Faculty, program.faculty_id).university_id)


def lade_semesterdaten(db: Session, university: Optional[University], program: Optional[Program]) -> Dict[str, Semesterdaten]:
    if university is None:
        return {}
    zeilen: List[SemesterKalender] = db.query(SemesterKalender).filter(
        SemesterKalender.university_id == university.id,
        or_(SemesterKalender.program_id.is_(None), SemesterKalender.program_id == (program.id if program else None)),
    ).all()
    ergebnis: Dict[str, Semesterdaten] = {}
    for zeile in sorted(zeilen, key=lambda z: z.program_id is not None):
        daten = Semesterdaten.model_validate(zeile.daten)
        allgemein = ergebnis.get(zeile.semester)
        ergebnis[zeile.semester] = allgemein.ergaenzt_um(daten) if allgemein else daten
    return ergebnis
