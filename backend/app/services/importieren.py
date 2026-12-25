"""Übernimmt ein gelesenes Hochschul-Dokument in den Studienverlauf.

Die Vorschau macht genau dasselbe wie das Übernehmen, nur ohne Speichern.
So zeigt sie immer, was wirklich passieren würde.
"""
import re
from dataclasses import dataclass, field
from datetime import date
from typing import List, Optional

from sqlalchemy.orm import Session

from app.importers import Dokument
from app.importers.dokument import Leistung, Pruefung
from app.models.exam_regulation import ExamRegulation
from app.models.faculty import Faculty
from app.models.module import Module
from app.models.program import Program
from app.models.semesterbeitrag import Semesterbeitrag
from app.models.student_module import StudentModule, StudiengangStatus
from app.models.user_program import UserProgram
from app.schemas.regelwerk import regelwerk_von
from app.schemas.semesterkalender import Posten
from app.services.study_context import ergaenze_pflichtmodule


class ImportFehler(ValueError):
    pass


@dataclass
class Zeile:
    name: str
    # NEU, GEAENDERT, GLEICH, BEHALTEN (eigener Stand ist weiter), UNBEKANNT
    aktion: str
    kuerzel: Optional[str] = None
    status: Optional[StudiengangStatus] = None
    note: Optional[float] = None
    fehlversuche: int = 0
    semester: Optional[str] = None
    datum: Optional[date] = None
    betrag: Optional[float] = None


@dataclass
class ImportErgebnis:
    art: str
    studiengang: Optional[str] = None
    po_version: Optional[str] = None
    start_semester: Optional[str] = None
    zeilen: List[Zeile] = field(default_factory=list)


def _norm(name: str) -> str:
    return re.sub(r"\W+", " ", name).strip().lower()


def finde_po(db: Session, university_id, studiengang: Optional[str], version: Optional[str]) -> Optional[ExamRegulation]:
    """"Version 19 WiSe" passt zu einer PO, deren Name oder Beginn das Jahr 2019 nennt."""
    kandidaten = [
        (er, name) for er, name in db.query(ExamRegulation, Program.name)
        .join(Program, ExamRegulation.program_id == Program.id).join(Faculty, Program.faculty_id == Faculty.id)
        .filter(Faculty.university_id == university_id, ExamRegulation.is_archived.is_(False), Program.is_archived.is_(False))
        if studiengang and _norm(name) == _norm(studiengang)
    ]
    zahl = re.search(r"\d{4}|\d{2}", version or "")
    if zahl:
        jahr = int(zahl[0]) + (2000 if len(zahl[0]) == 2 else 0)
        genau = [er for er, _ in kandidaten if str(jahr) in er.version or (er.gueltig_ab and er.gueltig_ab.year == jahr)]
        return genau[0] if len(genau) == 1 else None
    return kandidaten[0][0] if len(kandidaten) == 1 else None


class _Uebernahme:
    def __init__(self, db: Session, user, university):
        self.db, self.user, self.university = db, user, university

    def _lade_plan(self) -> None:
        up = self.db.query(UserProgram).filter(UserProgram.user_id == self.user.id).first()
        if not up:
            raise ImportFehler("Lade zuerst deinen Notenspiegel hoch oder wähle deinen Studiengang.")
        po = self.db.get(ExamRegulation, up.exam_regulation_id)
        self.regeln = regelwerk_von(po)
        self.katalog = self.db.query(Module).filter(
            Module.exam_regulation_id == po.id, Module.is_archived.is_(False)
        ).all()
        self.plan = self.db.query(StudentModule).filter(StudentModule.user_id == self.user.id).all()

    def _finde_modul(self, name: str, nummer: Optional[str] = None) -> Optional[Module]:
        return next((m for m in self.katalog if nummer and m.kuerzel == nummer), None) or next(
            (m for m in self.katalog if _norm(m.name) == _norm(name)), None
        )

    def _eintrag(self, name: str, ects: int, nummer: Optional[str] = None):
        """Vorhandener oder neuer Eintrag im Plan, dazu ob er neu ist. (None, False) = nicht zuzuordnen."""
        if modul := self._finde_modul(name, nummer):
            sm = next((x for x in self.plan if x.module_id == modul.id), None)
            return (sm, False) if sm else (self._neu(module_id=modul.id), True)
        sm = next((x for x in self.plan if x.module_id is None and _norm(x.custom_name or "") == _norm(name)), None)
        if sm:
            return sm, False
        # Fächer ohne eigenes Katalogmodul gehören ins Sammelmodul der PO
        regel = next((s for s in self.regeln.sammelmodule if nummer and nummer.startswith(f"{s.modul}-")), None) or next(
            (s for s in self.regeln.sammelmodule if any(_norm(v.name) == _norm(name) for v in s.vorschlaege)), None
        ) or (self.regeln.sammelmodule[0] if len(self.regeln.sammelmodule) == 1 and ects else None)
        if regel:
            vorschlag = next((v for v in regel.vorschlaege if _norm(v.name) == _norm(name)), None)
            sammel = next((m for m in self.katalog if m.kuerzel == regel.modul), None)
            return self._neu(
                custom_name=name, custom_ects=ects or (vorschlag.ects if vorschlag else regel.ects_pro_fach),
                custom_ist_benotet=True, parent_module_id=sammel.id if sammel else None,
                kategorie=vorschlag.kategorie if vorschlag and sammel else None,
            ), True
        return (self._neu(custom_name=name, custom_ects=ects, custom_ist_benotet=True), True) if ects else (None, False)

    def _neu(self, **felder) -> StudentModule:
        sm = StudentModule(user_id=self.user.id, status=StudiengangStatus.PLANNED, versuch_nummer=1, **felder)
        self.db.add(sm)
        self.plan.append(sm)
        return sm

    def _kuerzel(self, sm: StudentModule) -> Optional[str]:
        return next((m.kuerzel for m in self.katalog if m.id == sm.module_id), None)

    @staticmethod
    def _setze(sm: StudentModule, neu: bool, werte: dict) -> str:
        # Ein unberührtes Pflichtmodul aus dem Studienplan hat für die Studierenden noch keinen Stand
        unberuehrt = sm.status == StudiengangStatus.PLANNED and sm.versuch_nummer == 1
        geaendert = any(getattr(sm, feld) != wert for feld, wert in werte.items())
        for feld, wert in werte.items():
            setattr(sm, feld, wert)
        return "NEU" if neu or (unberuehrt and geaendert) else "GEAENDERT" if geaendert else "GLEICH"

    # ── Notenspiegel ──────────────────────────────────────────────────────────

    def notenspiegel(self, d: Dokument) -> ImportErgebnis:
        up = self.db.query(UserProgram).filter(UserProgram.user_id == self.user.id).first()
        po = finde_po(self.db, self.university.id, d.studiengang, d.po_version)
        if up is None:
            if po is None:
                raise ImportFehler(
                    f"Für {d.studiengang or 'diesen Studiengang'} (PO {d.po_version or 'unbekannt'}) sind noch keine Regeln hinterlegt."
                )
            beginn = d.studienbeginn or min((x.semester for x in d.leistungen if x.semester), default=None)
            if beginn is None:
                raise ImportFehler("Im Notenspiegel fehlt der Studienbeginn.")
            up = UserProgram(user_id=self.user.id, exam_regulation_id=po.id, start_semester=beginn.code)
            self.db.add(up)
        elif po is None or po.id != up.exam_regulation_id:
            raise ImportFehler("Der Notenspiegel gehört zu einem anderen Studiengang als dem, den du gewählt hast.")
        elif d.studienbeginn:
            up.start_semester = d.studienbeginn.code
        self.db.flush()
        ergaenze_pflichtmodule(self.db, self.user.id, up.exam_regulation_id)
        self._lade_plan()
        return ImportErgebnis(
            d.art, d.studiengang, d.po_version, up.start_semester, [self._leistung(x) for x in d.leistungen]
        )

    def _leistung(self, x: Leistung) -> Zeile:
        sm, neu = self._eintrag(x.name, x.ects, x.nummer)
        if sm is None:
            return Zeile(x.name, "UNBEKANNT", x.nummer, x.status, x.note)
        werte = {
            "status": x.status, "note": x.note, "versuch_nummer": x.fehlversuche + 1,
            "fehlversuch_semester": x.fehlversuch_semester.code if x.fehlversuch_semester else None,
        }
        if x.semester:
            werte["semester"] = x.semester.code
        if sm.status == StudiengangStatus.PASSED and x.status != StudiengangStatus.PASSED:
            aktion = "BEHALTEN"  # selbst schon als bestanden eingetragen, der Notenspiegel hinkt nach
        else:
            aktion = self._setze(sm, neu, werte)
        return Zeile(x.name, aktion, self._kuerzel(sm), sm.status, sm.note, sm.versuch_nummer - 1, sm.semester)

    # ── Angemeldete Prüfungen ─────────────────────────────────────────────────

    def pruefungen(self, d: Dokument) -> ImportErgebnis:
        self._lade_plan()
        return ImportErgebnis(d.art, zeilen=[self._pruefung(p) for p in d.pruefungen])

    def _pruefung(self, p: Pruefung) -> Zeile:
        sm, neu = self._eintrag(p.name, 0)
        if sm is None:
            return Zeile(p.name, "UNBEKANNT", semester=p.semester.code, datum=p.datum)
        werte = {"pruefungs_datum": p.datum, "pruefer": p.pruefer}
        if sm.status != StudiengangStatus.PASSED:
            werte |= {
                "status": StudiengangStatus.REGISTERED, "note": None, "semester": p.semester.code,
                "versuch_nummer": max(p.versuch, sm.versuch_nummer),
            }
        aktion = self._setze(sm, neu, werte)
        return Zeile(
            p.name, aktion, self._kuerzel(sm), sm.status, sm.note, sm.versuch_nummer - 1, p.semester.code, p.datum
        )

    # ── Beiträge ──────────────────────────────────────────────────────────────

    def beitraege(self, d: Dokument) -> ImportErgebnis:
        ergebnis = ImportErgebnis(d.art)
        for semester, betraege in sorted(d.beitraege.items()):
            posten = [Posten(name=name, betrag=betrag) for name, betrag in betraege.items()]
            aktion = speichere_beitrag(self.db, self.user.id, semester.code, posten, True)
            ergebnis.zeilen.append(
                Zeile(semester.code, aktion, semester=semester.code, betrag=float(sum(betraege.values())))
            )
        return ergebnis


def speichere_beitrag(db: Session, user_id, semester: str, posten: List[Posten], bezahlt: bool) -> str:
    werte = {"posten": [p.model_dump(mode="json") for p in posten], "bezahlt": bezahlt}
    zeile = db.query(Semesterbeitrag).filter_by(user_id=user_id, semester=semester).first()
    neu = zeile is None
    if neu:
        zeile = Semesterbeitrag(user_id=user_id, semester=semester)
        db.add(zeile)
    geaendert = any(getattr(zeile, feld) != wert for feld, wert in werte.items())
    for feld, wert in werte.items():
        setattr(zeile, feld, wert)
    return "NEU" if neu else "GEAENDERT" if geaendert else "GLEICH"


def uebernimm(db: Session, user, university, dokument: Dokument) -> ImportErgebnis:
    """Ändert die Sitzung, speichert aber nicht. Das entscheidet der Aufrufer."""
    schritt = {"NOTENSPIEGEL": "notenspiegel", "PRUEFUNGEN": "pruefungen", "BEITRAEGE": "beitraege"}[dokument.art]
    return getattr(_Uebernahme(db, user, university), schritt)(dokument)
