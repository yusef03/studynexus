"""Inhalt eines Hochschul-Dokuments, unabhängig von dessen Aufbau.

Name, Anschrift, Geburtsdatum und Matrikelnummer werden bewusst nicht übernommen.
"""
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from typing import Dict, List, Optional

from app.core.semester import Semester
from app.models.student_module import StudiengangStatus


class Unlesbar(ValueError):
    """Das Dokument ist kein bekanntes oder lesbares Dokument dieser Hochschule."""


@dataclass
class Leistung:
    nummer: str
    name: str
    status: StudiengangStatus
    ects: int
    note: Optional[float] = None
    fehlversuche: int = 0
    semester: Optional[Semester] = None
    fehlversuch_semester: Optional[Semester] = None


@dataclass
class Pruefung:
    name: str
    versuch: int
    semester: Semester
    datum: date
    pruefer: Optional[str] = None


@dataclass
class Dokument:
    art: str  # NOTENSPIEGEL, PRUEFUNGEN, BEITRAEGE
    studiengang: Optional[str] = None
    po_version: Optional[str] = None
    studienbeginn: Optional[Semester] = None
    leistungen: List[Leistung] = field(default_factory=list)
    pruefungen: List[Pruefung] = field(default_factory=list)
    beitraege: Dict[Semester, Dict[str, Decimal]] = field(default_factory=dict)
