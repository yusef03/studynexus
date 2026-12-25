from uuid import UUID
from datetime import date, datetime, time
from typing import Annotated, Optional, List
from pydantic import BaseModel, Field, StringConstraints, model_validator
from app.core.semester import SemesterCode
from app.models.module import ModulTyp
from app.models.student_module import StudiengangStatus
from app.schemas.regelwerk import LocalText, Regelwerk

Kurz = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


# ── University ────────────────────────────────────────────────────────────────

class UniversityResponse(BaseModel):
    id: UUID
    name: str
    kuerzel: str
    stadt: str
    bundesland: str
    typ: str
    email_domains: List[str] = []
    importformat: Optional[str] = None

    model_config = {"from_attributes": True}


# ── Faculty ───────────────────────────────────────────────────────────────────

class FacultyResponse(BaseModel):
    id: UUID
    university_id: UUID
    name: str
    kuerzel: str

    model_config = {"from_attributes": True}


# ── Program ───────────────────────────────────────────────────────────────────

class ProgramResponse(BaseModel):
    id: UUID
    faculty_id: UUID
    name: str
    abschluss: str
    regelstudienzeit: int
    gesamt_ects: int

    model_config = {"from_attributes": True}


# ── ExamRegulation ────────────────────────────────────────────────────────────

class ExamRegulationResponse(BaseModel):
    id: UUID
    program_id: UUID
    version: str
    gueltig_ab: Optional[date]
    ist_aktuell: bool

    model_config = {"from_attributes": True}


# ── Module ────────────────────────────────────────────────────────────────────

class ModuleResponse(BaseModel):
    id: UUID
    exam_regulation_id: UUID
    name: str
    kuerzel: Optional[str]
    ects: int
    semester_empfehlung: Optional[int]
    modul_typ: ModulTyp
    ist_benotet: bool
    max_versuche: int
    gewichtung: float
    has_prerequisites: bool
    # Kürzel, Bezeichnung steht in Regelwerk.pruefungsarten
    pruefungsart: Optional[str] = None
    # Sprint 4 Phase 1: Semesterwochenstunden — NULL for project/thesis modules
    sws: Optional[int] = None

    model_config = {"from_attributes": True}


class ModulesBySemester(BaseModel):
    semester: Optional[int]
    modules: List[ModuleResponse]


# ── UserProgram ───────────────────────────────────────────────────────────────

class SelectProgramRequest(BaseModel):
    exam_regulation_id: UUID
    start_semester: SemesterCode
    # Eigenes Tempo, None = Vorgabe aus dem Regelwerk
    ects_pro_semester: Optional[int] = Field(default=None, ge=1, le=60)


class UserProgramResponse(BaseModel):
    id: UUID
    user_id: UUID
    exam_regulation_id: UUID
    start_semester: str
    ects_pro_semester: Optional[int]
    aktuelles_semester: str
    fachsemester: int
    created_at: datetime
    exam_regulation: ExamRegulationResponse
    program: ProgramResponse
    regelwerk: Regelwerk
    # False = für diese PO sind noch keine Regeln hinterlegt, es gelten Standardwerte
    regelwerk_hinterlegt: bool

    model_config = {"from_attributes": True}


# ── StudentModule ─────────────────────────────────────────────────────────────

class StudentModuleResponse(BaseModel):
    id: UUID
    user_id: UUID
    module_id: Optional[UUID]
    custom_name: Optional[str]
    custom_ects: Optional[int]
    status: StudiengangStatus
    note: Optional[float]
    versuch_nummer: int
    anmelde_datum: Optional[datetime]
    pruefungs_datum: Optional[date]
    pruefung_von: Optional[time]
    pruefung_bis: Optional[time]
    pruefung_ort: Optional[str]
    pruefer: Optional[str]
    # Eigene Festlegung; None = der Planer findet den Platz
    semester: Optional[str]
    fehlversuch_semester: Optional[str]
    # NULL for catalogue modules (use module.ist_benotet). Set for custom ERGAENZEND modules.
    custom_ist_benotet: Optional[bool]
    # Sammelmodul, zu dem dieses eigene Fach gehört
    parent_module_id: Optional[UUID] = None
    kategorie: Optional[str] = None
    # Eigene Wahl; None = automatisch
    zaehlt: Optional[bool] = None
    fehlversuche: int = 0
    max_versuche: int
    # ── Berechnet, None bei Antworten auf Änderungen ──
    zaehlt_fuer_abschluss: Optional[bool] = None
    endgueltig_nicht_bestanden: bool = False
    # Status und Note ergeben sich aus den Fächern und sind nicht direkt änderbar
    ist_abgeleitet: bool = False
    faecher_bestanden: Optional[int] = None
    faecher_noetig: Optional[int] = None
    fehlende_kategorien: List[str] = []
    # Notenverbesserung ist nach der PO noch möglich
    verbesserung_moeglich: bool = False
    # Aus dem Studienverlauf, siehe services/planung.py
    geplant_fuer: Optional[str] = None
    hinweise: List[str] = []
    wiederholen_bis: Optional[str] = None
    # Sprint 4 Phase 5: True if all prerequisites for this module are met. None on mutations.
    prerequisites_met: Optional[bool] = None
    module: Optional[ModuleResponse]

    model_config = {"from_attributes": True}


class StudentModulesBySemester(BaseModel):
    # None = noch ohne Platz im Studienverlauf
    semester: Optional[str]
    fachsemester: Optional[int]
    modules: List[StudentModuleResponse]


class AddModuleRequest(BaseModel):
    module_id: Optional[UUID] = None
    custom_name: Optional[Kurz] = None
    custom_ects: Optional[int] = Field(default=None, ge=1, le=60)
    custom_ist_benotet: Optional[bool] = None
    # Sammelmodul und Kategorie für eigene Fächer
    parent_module_id: Optional[UUID] = None
    kategorie: Optional[str] = None
    semester: Optional[SemesterCode] = None

    @model_validator(mode="after")
    def check_either_module_or_custom(self) -> "AddModuleRequest":
        has_module = self.module_id is not None
        has_custom = self.custom_name is not None and self.custom_ects is not None
        if not has_module and not has_custom:
            raise ValueError("Provide either module_id or custom_name + custom_ects")
        if has_module and has_custom:
            raise ValueError("Provide either module_id or custom_name + custom_ects, not both")
        return self


class UpdateModuleRequest(BaseModel):
    # Grade/status fields — written by ModuleList (/modules page)
    status: Optional[StudiengangStatus] = None
    note: Optional[float] = None
    anmelde_datum: Optional[datetime] = None
    pruefungs_datum: Optional[date] = None
    pruefung_von: Optional[time] = None
    pruefung_bis: Optional[time] = None
    pruefung_ort: Optional[Kurz] = None
    pruefer: Optional[Kurz] = None
    # None = automatisch planen
    semester: Optional[SemesterCode] = None
    fehlversuch_semester: Optional[SemesterCode] = None
    # Grading flag for custom ERGAENZEND modules (no catalogue entry to inherit from)
    custom_ist_benotet: Optional[bool] = None
    kategorie: Optional[str] = None
    # Setzt die Zahl der Fehlversuche direkt, auch zum Korrigieren
    fehlversuche: Optional[int] = Field(default=None, ge=0)
    zaehlt: Optional[bool] = None


# ── Studienverlauf ────────────────────────────────────────────────────────────

class PlanEintrag(BaseModel):
    # None = noch nicht gewähltes Wahlpflichtmodul
    student_module_id: Optional[UUID]
    name: Optional[str]
    kuerzel: Optional[str]
    ects: int
    status: StudiengangStatus
    note: Optional[float]
    versuch_nummer: int
    modul_typ: Optional[ModulTyp]
    semester_empfehlung: Optional[int]
    pruefungs_datum: Optional[date]
    # Platz kommt vom Planer, nicht von der Person
    automatisch: bool
    offene_wahl: bool
    verschiebbar: bool
    hinweise: List[str]
    wiederholen_bis: Optional[str]


class PlanSemester(BaseModel):
    semester: str
    fachsemester: int
    ects: int
    eintraege: List[PlanEintrag]


class PlanResponse(BaseModel):
    aktuelles_semester: str
    start_semester: str
    ects_pro_semester: int
    regelstudienzeit: int
    abschluss_semester: Optional[str]
    abschluss_fachsemester: Optional[int]
    semester: List[PlanSemester]
    ohne_platz: List[PlanEintrag]


# ── Stats ─────────────────────────────────────────────────────────────────────

class MeilensteinResponse(BaseModel):
    key: str
    name: LocalText
    art: str
    erfuellt: bool
    semester: List[int]
    module: List[str]
    mindest_ects: Optional[int]


class StatsResponse(BaseModel):
    # Gesamtnote so gekürzt, wie es die PO vorschreibt
    gpa: Optional[float]
    gpa_genau: Optional[float] = None
    praedikat: Optional[LocalText] = None
    auszeichnung: bool = False
    erreichte_ects: int
    # Bestanden, zählt aber nicht für den Abschluss
    zusatz_ects: int = 0
    gesamt_ects: int
    fortschritt_prozent: float
    bestandene_module: int
    nicht_bestandene_module: int
    offene_module: int
    meilensteine: List[MeilensteinResponse] = []
