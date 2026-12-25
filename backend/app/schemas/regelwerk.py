"""Regelwerk einer Prüfungsordnung als Daten.

Alles, was sich zwischen Hochschulen, Fakultäten oder PO-Versionen unterscheidet,
steht hier und nicht im Code. Gespeichert wird es als JSON in
``exam_regulations.regelwerk``; ohne Eintrag gelten die Standardwerte unten.
"""
from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator

# Sprache -> Text, z. B. {"de": "Vorprüfung", "en": "Intermediate exam"}
LocalText = Dict[str, str]


class _Strict(BaseModel):
    # Tippfehler im JSON sollen auffallen statt still ignoriert zu werden.
    model_config = ConfigDict(extra="forbid")


class Praedikat(_Strict):
    bis: float
    name: LocalText


class Bewertung(_Strict):
    noten: List[float] = [1.0, 1.3, 1.7, 2.0, 2.3, 2.7, 3.0, 3.3, 3.7, 4.0, 5.0]
    bestanden_bis: float = 4.0
    # Womit eine Modulnote in die Gesamtnote eingeht
    gewichtung: Literal["GEWICHT", "ECTS", "ECTS_X_GEWICHT"] = "ECTS_X_GEWICHT"
    nachkommastellen: int = Field(default=1, ge=0, le=3)
    rundung: Literal["ABSCHNEIDEN", "RUNDEN"] = "ABSCHNEIDEN"
    praedikate: List[Praedikat] = []
    auszeichnung_bis: Optional[float] = None

    @model_validator(mode="after")
    def _noten_pruefen(self) -> "Bewertung":
        if not self.noten or min(self.noten) > self.bestanden_bis:
            raise ValueError("noten braucht mindestens eine Bestehensnote")
        return self


class Versuche(_Strict):
    standard: int = Field(default=3, ge=1)
    ergaenzungspruefungen_max: Optional[int] = None
    wiederholungsfrist_monate: Optional[int] = None
    wiederholungsfrist_wahlpflicht: bool = True
    verbesserungen_max: Optional[int] = None
    verbesserung_bis_semester: Optional[int] = None


class Wahlpflicht(_Strict):
    # So viele zählen für den Abschluss. Mehr belegen ist erlaubt.
    anzahl: int = Field(ge=0)


class Kategorie(_Strict):
    key: str
    name: LocalText
    mindestens: int = Field(default=0, ge=0)


class Vorschlag(_Strict):
    name: str
    ects: int = Field(ge=1, le=60)
    kategorie: Optional[str] = None


class Sammelmodul(_Strict):
    """Pflichtmodul, das aus mehreren frei gewählten Fächern besteht."""
    modul: str  # Kürzel im Modulkatalog
    anzahl: int = Field(ge=1)
    ects_pro_fach: int = Field(ge=1, le=60)
    kategorien: List[Kategorie] = []
    vorschlaege: List[Vorschlag] = []

    @model_validator(mode="after")
    def _kategorien_pruefen(self) -> "Sammelmodul":
        keys = {k.key for k in self.kategorien}
        unbekannt = {v.kategorie for v in self.vorschlaege if v.kategorie} - keys
        if unbekannt:
            raise ValueError(f"Unbekannte Kategorie in vorschlaege: {sorted(unbekannt)}")
        if sum(k.mindestens for k in self.kategorien) > self.anzahl:
            raise ValueError("Kategorien verlangen mehr Fächer als anzahl erlaubt")
        return self


class Meilenstein(_Strict):
    """BESTANDEN: alle Pflichtmodule der Semester sind bestanden.
    ZULASSUNG: die Voraussetzungen der genannten Module sind erfüllt."""
    key: str
    name: LocalText
    art: Literal["BESTANDEN", "ZULASSUNG"]
    semester: List[int] = []
    module: List[str] = []

    @model_validator(mode="after")
    def _ziel_pruefen(self) -> "Meilenstein":
        if self.art == "BESTANDEN" and not self.semester:
            raise ValueError(f"Meilenstein {self.key}: semester fehlt")
        if self.art == "ZULASSUNG" and not self.module:
            raise ValueError(f"Meilenstein {self.key}: module fehlt")
        return self


class Pruefungsart(_Strict):
    kuerzel: str
    name: LocalText


class Semesterbeginn(_Strict):
    winter_monat: int = Field(default=10, ge=1, le=12)
    sommer_monat: int = Field(default=4, ge=1, le=12)


class Planung(_Strict):
    """Vorgaben für den automatischen Studienverlauf."""
    ects_pro_semester: int = Field(default=30, ge=1, le=60)
    # In welchem Semester das Studium regulär beginnt. Daraus folgt, wann ein Modul
    # angeboten wird. None = jedes Modul gibt es in jedem Semester.
    studienbeginn: Optional[Literal["WINTER", "SOMMER"]] = None
    # Kürzel, die unabhängig davon in jedem Semester möglich sind
    jedes_semester: List[str] = []
    wiederholung_jedes_semester: bool = True


class Quelle(_Strict):
    name: str
    url: Optional[str] = None


class Regelwerk(_Strict):
    bewertung: Bewertung = Bewertung()
    versuche: Versuche = Versuche()
    wahlpflicht: Optional[Wahlpflicht] = None
    sammelmodule: List[Sammelmodul] = []
    # Zählen frei angelegte Module, die zu keinem Sammelmodul gehören?
    zusatzmodule_zaehlen: bool = False
    meilensteine: List[Meilenstein] = []
    pruefungsarten: List[Pruefungsart] = []
    semesterbeginn: Semesterbeginn = Semesterbeginn()
    planung: Planung = Planung()
    hinweise: List[LocalText] = []
    quellen: List[Quelle] = []

    def sammelmodul(self, kuerzel: Optional[str]) -> Optional[Sammelmodul]:
        return next((s for s in self.sammelmodule if s.modul == kuerzel), None)


def regelwerk_von(exam_regulation) -> Regelwerk:
    """Regelwerk einer PO, oder die Standardwerte, wenn keins hinterlegt ist."""
    raw = getattr(exam_regulation, "regelwerk", None)
    return Regelwerk.model_validate(raw) if isinstance(raw, dict) else Regelwerk()
