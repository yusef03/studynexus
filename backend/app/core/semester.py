"""Ein Semester als Wert: vergleichbar, verschiebbar und mit echten Daten.

Gespeichert wird überall derselbe Code: "2026W" ist das Wintersemester 2026/27,
"2027S" das Sommersemester 2027. Andere Schreibweisen werden beim Einlesen übersetzt.
"""
import re
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Annotated
from zoneinfo import ZoneInfo

from pydantic import BeforeValidator

from app.config import settings
from app.schemas.regelwerk import Semesterbeginn

_CODE = re.compile(r"(\d{4})([WS])")
# "WiSe2425": zweistellig ohne Trenner, so stand es früher im Kalender
_ALT = re.compile(r"ws|wise", re.I)
_TEXT = re.compile(r"(ws|wise|winter(?:semester)?|ss|sose|sommer(?:semester)?)\s*(\d{4}|\d{2})(?:\s*/\s*\d{2,4})?", re.I)


@dataclass(frozen=True, order=True)
class Semester:
    jahr: int
    winter: bool

    @classmethod
    def lies(cls, text: str) -> "Semester":
        text = str(text).strip()
        if m := _CODE.fullmatch(text):
            return cls(int(m[1]), m[2] == "W")
        if m := _TEXT.fullmatch(text):
            winter, zahl = m[1].lower().startswith("w"), int(m[2])
            if len(m[2]) == 2:
                zahl += 2000
            elif winter and _ALT.fullmatch(m[1]) and not 2000 <= zahl < 2100 and zahl % 100 == zahl // 100 + 1:
                zahl = 2000 + zahl // 100
            if 1990 <= zahl < 2100:
                return cls(zahl, winter)
        raise ValueError(f"Unbekanntes Semester: {text}")

    @classmethod
    def am(cls, tag: date, beginn: Semesterbeginn) -> "Semester":
        if tag.month >= beginn.winter_monat:
            return cls(tag.year, True)
        if tag.month >= beginn.sommer_monat:
            return cls(tag.year, False)
        return cls(tag.year - 1, True)

    @property
    def code(self) -> str:
        return f"{self.jahr}{'W' if self.winter else 'S'}"

    def __add__(self, anzahl: int) -> "Semester":
        jahr, winter = divmod(self.jahr * 2 + self.winter + anzahl, 2)
        return Semester(jahr, bool(winter))

    def __sub__(self, anderes: "Semester") -> int:
        return (self.jahr * 2 + self.winter) - (anderes.jahr * 2 + anderes.winter)

    def beginn(self, regel: Semesterbeginn) -> date:
        return date(self.jahr, regel.winter_monat if self.winter else regel.sommer_monat, 1)

    def ende(self, regel: Semesterbeginn) -> date:
        return (self + 1).beginn(regel) - timedelta(days=1)


def heute() -> date:
    """Datum an der Hochschule, unabhängig von der Zeitzone des Servers."""
    return datetime.now(ZoneInfo(settings.TIMEZONE)).date()


# Für Anfragen: nimmt jede bekannte Schreibweise an und liefert den Code
SemesterCode = Annotated[str, BeforeValidator(lambda v: Semester.lies(v).code)]
