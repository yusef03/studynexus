"""Termine und Beiträge eines Semesters als Daten (semester_kalender.daten)."""
from datetime import date
from decimal import Decimal
from typing import List, Literal, Optional

from pydantic import Field, model_validator

from app.schemas.regelwerk import LocalText, _Strict


class Zeitraum(_Strict):
    von: date
    bis: date

    @model_validator(mode="after")
    def _reihenfolge(self):
        if self.bis < self.von:
            raise ValueError("bis liegt vor von")
        return self


class Unterbrechung(Zeitraum):
    """Vorlesungsfreie Tage, an denen wöchentliche Lehrveranstaltungen ausfallen."""
    name: LocalText


class Frist(Zeitraum):
    art: Literal["ANMELDUNG", "ABMELDUNG", "PRUEFUNGEN", "RUECKMELDUNG", "SONSTIGES"]
    name: LocalText


class Posten(_Strict):
    name: str = Field(min_length=1, max_length=80)
    betrag: Decimal = Field(ge=0, le=100_000, decimal_places=2)


class Semesterdaten(_Strict):
    vorlesungszeit: Optional[Zeitraum] = None
    unterbrechungen: List[Unterbrechung] = []
    termine: List[Frist] = []
    beitrag: List[Posten] = []
    vorlaeufig: bool = False
    quelle: Optional[str] = None

    def ergaenzt_um(self, speziell: "Semesterdaten") -> "Semesterdaten":
        """Angaben des Studiengangs gehen vor, der Rest kommt von der Hochschule."""
        return Semesterdaten(
            vorlesungszeit=speziell.vorlesungszeit or self.vorlesungszeit,
            unterbrechungen=speziell.unterbrechungen or self.unterbrechungen,
            termine=[*self.termine, *speziell.termine],
            beitrag=speziell.beitrag or self.beitrag,
            vorlaeufig=self.vorlaeufig or speziell.vorlaeufig,
            quelle=speziell.quelle or self.quelle,
        )
