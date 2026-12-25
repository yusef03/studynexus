"""Berechnet den persönlichen Studienverlauf.

Reine Funktion ohne Datenbank: Aus Ergebnissen, eigenen Entscheidungen und Regelwerk
folgt, welches Modul in welchem Semester liegt und wann das Studium fertig ist.
Wer im Plan ist, bekommt den Studienverlauf der PO. Wer Module schiebt oder
wiederholt, bekommt einen Plan, der sich daran anpasst.
"""
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Set

from app.core.semester import Semester
from app.models.module import ModulTyp
from app.models.module_prerequisite import PrerequisiteType
from app.models.student_module import StudiengangStatus
from app.schemas.regelwerk import Regelwerk
from app.services.study_rules import (
    Auswertung,
    ist_endgueltig_nicht_bestanden,
    pflichtmodule_je_semester,
    voraussetzung_erfuellt,
)

PASSED = StudiengangStatus.PASSED
PLANNED, REGISTERED = StudiengangStatus.PLANNED, StudiengangStatus.REGISTERED

# So weit wird vorausgeplant. Wer danach noch offene Module hat, dem fehlt eine Voraussetzung.
HORIZONT = 40


@dataclass
class Eintrag:
    """Ein Modul oder ein noch nicht gewähltes Fach an seinem Platz im Plan."""
    ects: int
    semester: Optional[Semester] = None
    automatisch: bool = False
    # VORAUSSETZUNG: Zulassung fehlt bis dahin noch, ANGEBOT: Modul läuft im anderen Semester,
    # FRIST: Wiederholung wäre zu spät
    hinweise: List[str] = field(default_factory=list)
    frist: Optional[Semester] = None
    sm: object = None
    module: object = None
    offene_wahl: bool = False


@dataclass
class Plan:
    aktuell: Semester
    start: Semester
    ects_pro_semester: int
    eintraege: List[Eintrag] = field(default_factory=list)
    abschluss: Optional[Semester] = None

    def eintrag(self, sm_id) -> Eintrag:
        return next(e for e in self.eintraege if e.sm is not None and e.sm.id == sm_id)

    def fachsemester(self, semester: Semester) -> int:
        return semester - self.start + 1


def wiederholungsfrist(sm, module, regeln: Regelwerk) -> Optional[Semester]:
    """Letztes Semester, in dem eine Wiederholung noch rechtzeitig ist.

    13 Monate reichen genau bis zum gleichen Prüfungszeitraum ein Jahr später.
    """
    monate = regeln.versuche.wiederholungsfrist_monate
    if monate is None or not sm.fehlversuch_semester or sm.status == PASSED:
        return None
    if module is not None and module.modul_typ == ModulTyp.WAHLPFLICHT and not regeln.versuche.wiederholungsfrist_wahlpflicht:
        return None
    return Semester.lies(sm.fehlversuch_semester) + monate // 6


class _Planer:
    def __init__(self, k, start: Semester, aktuell: Semester, ects_pro_semester: int):
        self.k, self.regeln = k, k.regeln
        self.start, self.aktuell, self.limit = start, aktuell, ects_pro_semester
        self.je_semester = pflichtmodule_je_semester(k.katalog)
        self.voraussetzungen = defaultdict(list)
        for p in k.voraussetzungen:
            self.voraussetzungen[p.module_id].append(p)
        self.faecher = defaultdict(list)
        for sm in k.student_modules:
            if sm.module_id is None and sm.parent_module_id in k.modules_by_id:
                self.faecher[sm.parent_module_id].append(sm)
        self.eintraege: List[Eintrag] = []

    # ── Regeln ────────────────────────────────────────────────────────────────

    def _empfehlung(self, e: Eintrag) -> int:
        return (e.module.semester_empfehlung if e.module else None) or 1

    def _ist_wiederholung(self, e: Eintrag) -> bool:
        return e.sm is not None and e.sm.versuch_nummer > 1

    def _angeboten(self, e: Eintrag, semester: Semester) -> bool:
        planung = self.regeln.planung
        if planung.studienbeginn is None or e.module is None or e.module.semester_empfehlung is None:
            return True
        if e.module.kuerzel in planung.jedes_semester:
            return True
        if self._ist_wiederholung(e) and planung.wiederholung_jedes_semester:
            return True
        ungerade_im_winter = planung.studienbeginn == "WINTER"
        return semester.winter == ((e.module.semester_empfehlung % 2 == 1) == ungerade_im_winter)

    def _zugelassen(self, e: Eintrag, bestanden: Set, ects: int) -> bool:
        return e.module is None or all(
            voraussetzung_erfuellt(p, self.je_semester, bestanden, ects) for p in self.voraussetzungen[e.module.id]
        )

    def _stand_vor(self, semester: Semester):
        """Was bis dahin bestanden ist, wenn alles nach Plan läuft."""
        module, ects = set(self.k.auswertung.bestandene_module), self.k.auswertung.ects
        for e in self.eintraege:
            if e.semester is None or e.semester >= semester or (e.sm is not None and self._status(e.sm) == PASSED):
                continue
            ects += e.ects
            if e.module is not None and not e.offene_wahl and e.sm.module_id == e.module.id:
                module.add(e.module.id)
        return module, ects

    def _vorsemester_begonnen(self, e: Eintrag, semester: Semester) -> bool:
        """Verschiebt sich ein ganzes Semester, rücken die folgenden nach.

        Ein einzelnes geschobenes Modul hält die nächsten dagegen nicht auf.
        """
        vorher = self._empfehlung(e) - 1
        ids = self.je_semester.get(vorher, set())
        gesamt = erledigt = 0
        for x in self.eintraege:
            if x.offene_wahl or x.module is None or x.module.id not in ids or x.sm.module_id is None:
                continue
            gesamt += x.module.ects
            if self._status(x.sm) == PASSED or (x.semester is not None and x.semester < semester):
                erledigt += x.module.ects
        return erledigt * 2 >= gesamt

    # ── Einträge ──────────────────────────────────────────────────────────────

    def _status(self, sm):
        return self.k.auswertung.ergebnisse[sm.id].status

    def _sammle(self) -> None:
        for sm in self.k.student_modules:
            module = self.k.modules_by_id.get(sm.module_id)
            parent = self.k.modules_by_id.get(sm.parent_module_id) if sm.module_id is None else None
            ects = module.ects if module else (sm.custom_ects or 0)
            if module is not None:
                # Vom Sammelmodul bleibt nur übrig, was noch kein Fach abdeckt
                ects = max(0, ects - sum(f.custom_ects or 0 for f in self.faecher[module.id]))
            self.eintraege.append(Eintrag(
                ects=ects, sm=sm, module=module or parent, frist=wiederholungsfrist(sm, module, self.regeln),
            ))
        self._ergaenze_offene_wahl()

    def _ergaenze_offene_wahl(self) -> None:
        """Noch nicht gewählte Wahlpflichtmodule brauchen trotzdem einen Platz."""
        if not self.regeln.wahlpflicht:
            return
        muster = sorted(
            (m for m in self.k.katalog if m.modul_typ == ModulTyp.WAHLPFLICHT),
            key=lambda m: (m.semester_empfehlung or 0, m.ects, m.kuerzel or ""),
        )
        gewaehlt = sum(
            1 for e in self.eintraege
            if e.sm.module_id and e.module.modul_typ == ModulTyp.WAHLPFLICHT and e.sm.zaehlt is not False
            and not ist_endgueltig_nicht_bestanden(e.sm, e.module, self.regeln)
        )
        for _ in range(max(0, self.regeln.wahlpflicht.anzahl - gewaehlt) if muster else 0):
            self.eintraege.append(Eintrag(ects=muster[0].ects, module=muster[0], offene_wahl=True))

    def _setze_feste(self) -> List[Eintrag]:
        """Ergebnisse, Anmeldungen und eigene Wünsche stehen fest. Zurück kommt, was offen ist."""
        offen = []
        for e in self.eintraege:
            if e.offene_wahl:
                offen.append(e)
                continue
            sm, status = e.sm, self._status(e.sm)
            wunsch = Semester.lies(sm.semester) if sm.semester else None
            if sm.module_id and self.faecher[sm.module_id] and e.ects == 0:
                continue  # Platz ergibt sich aus den Fächern
            if status == PASSED:
                # Ohne Angabe: wie im Studienplan der PO, aber nicht in der Zukunft
                e.semester = wunsch or min(self.aktuell, self.start + (self._empfehlung(e) - 1))
            elif ist_endgueltig_nicht_bestanden(sm, e.module if sm.module_id else None, self.regeln):
                e.semester = wunsch or self.aktuell
            elif status == REGISTERED:
                e.semester = wunsch or self.aktuell
            elif wunsch and (wunsch > self.aktuell or (wunsch == self.aktuell and status == PLANNED)):
                e.semester = wunsch
            else:
                # Verstrichene Pläne und nicht bestandene Prüfungen rücken automatisch nach
                offen.append(e)
        return offen

    def _verteile(self, offen: List[Eintrag]) -> None:
        # Sobald für das laufende Semester etwas angemeldet ist, steht es fest
        laeuft = any(
            e.semester == self.aktuell and self._status(e.sm) in (REGISTERED, PLANNED) for e in self.eintraege if e.semester
        )
        ab = max(self.start, self.aktuell + (1 if laeuft else 0))
        for e in offen:
            e.automatisch = True
        offen = sorted(offen, key=lambda e: (
            not self._ist_wiederholung(e), self._empfehlung(e), e.offene_wahl,
            (e.module.kuerzel or "") if e.module else "~", str(e.sm.id) if e.sm else "",
        ))
        for i in range(HORIZONT):
            if not offen:
                return
            semester = ab + i
            bestanden, ects = self._stand_vor(semester)
            last = sum(e.ects for e in self.eintraege if e.semester == semester)
            rest = []
            for e in offen:
                # Im laufenden Semester durchgefallen: frühestens im nächsten wieder
                neu_gescheitert = e.sm is not None and e.sm.fehlversuch_semester == semester.code
                passt = (
                    (last == 0 or last + e.ects <= self.limit)
                    and not neu_gescheitert
                    and self._angeboten(e, semester)
                    and self._zugelassen(e, bestanden, ects)
                    and (self._ist_wiederholung(e) or self._vorsemester_begonnen(e, semester))
                )
                if passt:
                    e.semester = semester
                    last += e.ects
                else:
                    rest.append(e)
            offen = rest

    def _pruefe(self) -> None:
        for e in self.eintraege:
            if e.semester is None or e.offene_wahl or self._status(e.sm) == PASSED:
                continue
            if e.semester >= self.aktuell and e.sm.module_id:
                if not self._zugelassen(e, *self._stand_vor(e.semester)):
                    e.hinweise.append("VORAUSSETZUNG")
                if not self._angeboten(e, e.semester):
                    e.hinweise.append("ANGEBOT")
            if e.frist and e.semester > e.frist:
                e.hinweise.append("FRIST")

    def plane(self) -> Plan:
        self._sammle()
        self._verteile(self._setze_feste())
        nach_modul = {e.sm.module_id: e for e in self.eintraege if e.sm is not None and e.sm.module_id}
        for modul_id, faecher in self.faecher.items():
            e, plaetze = nach_modul.get(modul_id), {id(x.sm): x.semester for x in self.eintraege if x.sm is not None}
            if e is not None and e.ects == 0:
                belegt = [plaetze[id(f)] for f in faecher if plaetze[id(f)]]
                e.semester = max(belegt) if len(belegt) == len(faecher) else None
        self._pruefe()

        plan = Plan(self.aktuell, self.start, self.limit, self.eintraege)
        noetig = [
            e for e in self.eintraege
            if e.offene_wahl or (e.sm.module_id and e.module.modul_typ == ModulTyp.PFLICHT)
            or (e.sm.module_id and e.module.modul_typ == ModulTyp.WAHLPFLICHT and self.k.auswertung.ergebnisse[e.sm.id].zaehlt)
            or (e.sm.module_id and e.module.modul_typ == ModulTyp.WAHLPFLICHT and self._status(e.sm) != PASSED)
            or (not e.sm.module_id and e.module is not None)
        ]
        gescheitert = any(
            e.sm is not None and e.sm.module_id and e.module.modul_typ == ModulTyp.PFLICHT
            and ist_endgueltig_nicht_bestanden(e.sm, e.module, self.regeln) for e in noetig
        )
        if noetig and not gescheitert and all(e.semester for e in noetig):
            plan.abschluss = max(e.semester for e in noetig)
        return plan


def plane(kontext, aktuell: Semester) -> Plan:
    up = kontext.user_program
    return _Planer(
        kontext, Semester.lies(up.start_semester), aktuell,
        up.ects_pro_semester or kontext.regeln.planung.ects_pro_semester,
    ).plane()
