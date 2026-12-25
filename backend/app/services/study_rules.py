"""Einzige Stelle, die aus Modulen, Noten und Regelwerk den Studienstand berechnet.

Reine Funktionen ohne Datenbankzugriff, damit sich jede PO direkt testen lässt.
"""
from dataclasses import dataclass, field
from decimal import ROUND_DOWN, ROUND_HALF_UP, Decimal
from typing import Dict, Iterable, List, Optional, Set

from app.models.module import ModulTyp
from app.models.module_prerequisite import PrerequisiteType
from app.models.student_module import StudiengangStatus
from app.schemas.regelwerk import Bewertung, Regelwerk, Sammelmodul

PASSED = StudiengangStatus.PASSED
FAILED = StudiengangStatus.FAILED
PLANNED = StudiengangStatus.PLANNED


@dataclass
class ModulErgebnis:
    status: StudiengangStatus
    note: Optional[float]
    # Fließt in ECTS (und ggf. Note) des Abschlusses ein
    zaehlt: bool = False
    endgueltig_nicht_bestanden: bool = False
    # Nur bei Sammelmodulen, für die schon Fächer eingetragen sind
    faecher_bestanden: Optional[int] = None
    faecher_noetig: Optional[int] = None
    fehlende_kategorien: List[str] = field(default_factory=list)


@dataclass
class Auswertung:
    ergebnisse: Dict = field(default_factory=dict)  # StudentModule.id -> ModulErgebnis
    bestandene_module: Set = field(default_factory=set)  # Module.id
    ects: int = 0
    zusatz_ects: int = 0
    note: Optional[float] = None
    note_genau: Optional[float] = None
    praedikat: Optional[dict] = None
    auszeichnung: bool = False
    bestanden: int = 0
    nicht_bestanden: int = 0
    offen: int = 0


def kuerze_note(wert: Decimal, bewertung: Bewertung) -> Decimal:
    modus = ROUND_DOWN if bewertung.rundung == "ABSCHNEIDEN" else ROUND_HALF_UP
    return wert.quantize(Decimal(1).scaleb(-bewertung.nachkommastellen), rounding=modus)


def max_versuche(module, regeln: Regelwerk) -> int:
    return module.max_versuche if module else regeln.versuche.standard


def ist_endgueltig_nicht_bestanden(sm, module, regeln: Regelwerk) -> bool:
    # versuch_nummer ist der nächste mögliche Versuch, also Fehlversuche + 1
    return sm.status == FAILED and sm.versuch_nummer > max_versuche(module, regeln)


def _gewicht(module, bewertung: Bewertung) -> Decimal:
    gewicht, ects = Decimal(str(module.gewichtung)), Decimal(module.ects)
    return {"GEWICHT": gewicht, "ECTS": ects, "ECTS_X_GEWICHT": gewicht * ects}[bewertung.gewichtung]


def _rangfolge(sm):
    """Eigene Auswahl zuerst, danach die beste Note, unbenotete zuletzt."""
    return (sm.zaehlt is not True, sm.note is None, sm.note or 0, str(sm.id))


def _waehle(kandidaten: Iterable, anzahl: Optional[int]) -> list:
    erlaubt = sorted((sm for sm in kandidaten if sm.zaehlt is not False), key=_rangfolge)
    return erlaubt if anzahl is None else erlaubt[:anzahl]


def _waehle_faecher(bestanden: list, regel: Sammelmodul) -> list:
    """Belegt zuerst die Pflichtkategorien (z. B. ein BWL-Fach), dann den Rest."""
    gewaehlt: list = []
    for kategorie in regel.kategorien:
        passend = [sm for sm in bestanden if sm.kategorie == kategorie.key]
        gewaehlt += _waehle(passend, kategorie.mindestens)
    rest = [sm for sm in bestanden if sm not in gewaehlt]
    return gewaehlt + _waehle(rest, regel.anzahl - len(gewaehlt))


def _werte_sammelmodul_aus(module, faecher: list, regeln: Regelwerk):
    bestanden = [sm for sm in faecher if sm.status == PASSED]
    regel = regeln.sammelmodul(module.kuerzel)
    if regel:
        gewaehlt = _waehle_faecher(bestanden, regel)
        fehlend = [
            k.key for k in regel.kategorien
            if sum(sm.kategorie == k.key for sm in gewaehlt) < k.mindestens
        ]
        noetig = regel.anzahl
        komplett = len(gewaehlt) >= noetig and not fehlend
    else:
        gewaehlt, fehlend, noetig = _waehle(bestanden, None), [], None
        komplett = True
    komplett = komplett and sum(sm.custom_ects or 0 for sm in gewaehlt) >= module.ects

    note = None
    noten = [Decimal(str(sm.note)) for sm in gewaehlt if sm.note is not None and sm.custom_ist_benotet is not False]
    if komplett and noten:
        note = float(kuerze_note(sum(noten) / len(noten), regeln.bewertung))
    ergebnis = ModulErgebnis(
        status=PASSED if komplett else PLANNED,
        note=note,
        faecher_bestanden=len(gewaehlt),
        faecher_noetig=noetig,
        fehlende_kategorien=fehlend,
    )
    return ergebnis, gewaehlt


def werte_aus(student_modules: list, modules_by_id: Dict, regeln: Regelwerk, exam_regulation_id=None) -> Auswertung:
    a = Auswertung()

    faecher_je_sammelmodul: Dict = {}
    for sm in student_modules:
        if sm.module_id is None and sm.parent_module_id in modules_by_id:
            faecher_je_sammelmodul.setdefault(sm.parent_module_id, []).append(sm)

    # 1. Status und Note je Eintrag; Sammelmodule ergeben sich aus ihren Fächern
    gewaehlte_faecher: Set = set()
    for sm in student_modules:
        module = modules_by_id.get(sm.module_id) if sm.module_id else None
        if module is not None and module.id in faecher_je_sammelmodul:
            a.ergebnisse[sm.id], gewaehlt = _werte_sammelmodul_aus(module, faecher_je_sammelmodul[module.id], regeln)
            gewaehlte_faecher |= {fach.id for fach in gewaehlt}
            continue
        benotet = module.ist_benotet if module else sm.custom_ist_benotet is not False
        a.ergebnisse[sm.id] = ModulErgebnis(
            status=sm.status,
            note=sm.note if benotet else None,
            endgueltig_nicht_bestanden=ist_endgueltig_nicht_bestanden(sm, module, regeln),
        )

    # 2. Was zählt für den Abschluss?
    wahlpflicht = []
    for sm in student_modules:
        ergebnis = a.ergebnisse[sm.id]
        module = modules_by_id.get(sm.module_id) if sm.module_id else None
        if sm.module_id is None and sm.parent_module_id in modules_by_id:
            ergebnis.zaehlt = sm.id in gewaehlte_faecher  # ECTS zählen über das Sammelmodul
            continue
        if ergebnis.status != PASSED:
            continue
        aus_dieser_po = module is not None and exam_regulation_id in (None, module.exam_regulation_id)
        if aus_dieser_po:
            a.bestandene_module.add(module.id)
        if aus_dieser_po and module.modul_typ == ModulTyp.WAHLPFLICHT:
            wahlpflicht.append(sm)
        elif aus_dieser_po and module.modul_typ == ModulTyp.PFLICHT:
            ergebnis.zaehlt = True
        else:
            ergebnis.zaehlt = regeln.zusatzmodule_zaehlen and (module is None or aus_dieser_po)
    for sm in _waehle(wahlpflicht, regeln.wahlpflicht.anzahl if regeln.wahlpflicht else None):
        a.ergebnisse[sm.id].zaehlt = True

    # 3. Summen
    zaehler = nenner = Decimal(0)
    for sm in student_modules:
        ergebnis = a.ergebnisse[sm.id]
        module = modules_by_id.get(sm.module_id) if sm.module_id else None
        if sm.module_id is None and sm.parent_module_id in modules_by_id:
            if ergebnis.status == PASSED and not ergebnis.zaehlt:
                a.zusatz_ects += sm.custom_ects or 0
            continue
        if ergebnis.status == PASSED:
            a.bestanden += 1
        elif ergebnis.status == FAILED:
            a.nicht_bestanden += 1
        else:
            a.offen += 1
        if ergebnis.faecher_bestanden and ergebnis.status != PASSED:
            # Bestandene Fächer zählen sofort, so rechnet auch der Notenspiegel
            a.ects += min(module.ects, sum(f.custom_ects or 0 for f in faecher_je_sammelmodul[module.id] if f.id in gewaehlte_faecher))
        if ergebnis.status != PASSED:
            continue
        ects = module.ects if module else (sm.custom_ects or 0)
        if not ergebnis.zaehlt:
            a.zusatz_ects += ects
            continue
        a.ects += ects
        if module is not None and ergebnis.note is not None:
            gewicht = _gewicht(module, regeln.bewertung)
            zaehler += Decimal(str(ergebnis.note)) * gewicht
            nenner += gewicht

    if nenner > 0:
        genau = zaehler / nenner
        note = kuerze_note(genau, regeln.bewertung)
        a.note, a.note_genau = float(note), float(round(genau, 3))
        a.praedikat = next((p.name for p in regeln.bewertung.praedikate if float(note) <= p.bis), None)
        grenze = regeln.bewertung.auszeichnung_bis
        a.auszeichnung = grenze is not None and float(note) <= grenze
    return a


def pflichtmodule_je_semester(katalog: Iterable) -> Dict[int, Set]:
    ergebnis: Dict[int, Set] = {}
    for m in katalog:
        if m.modul_typ == ModulTyp.PFLICHT and m.semester_empfehlung is not None:
            ergebnis.setdefault(m.semester_empfehlung, set()).add(m.id)
    return ergebnis


def semester_bestanden(semester: int, je_semester: Dict[int, Set], bestanden: Set) -> bool:
    ids = je_semester.get(semester)
    return bool(ids) and ids <= bestanden


def voraussetzung_erfuellt(p, je_semester: Dict[int, Set], bestanden: Set, ects: int) -> bool:
    if p.prerequisite_type == PrerequisiteType.SEMESTER_COMPLETE:
        return all(semester_bestanden(int(s), je_semester, bestanden) for s in p.required_semesters.split(","))
    if p.prerequisite_type == PrerequisiteType.ECTS_THRESHOLD:
        return ects >= p.minimum_ects
    return p.required_module_id in bestanden


def werte_meilensteine_aus(regeln: Regelwerk, katalog: list, voraussetzungen: list, bestanden: Set, ects: int) -> List[dict]:
    """Die Anforderungen kommen aus module_prerequisites, damit es nur eine Quelle gibt."""
    je_semester = pflichtmodule_je_semester(katalog)
    nach_kuerzel = {m.kuerzel: m for m in katalog}
    nach_id = {m.id: m for m in katalog}
    ergebnis = []
    for ms in regeln.meilensteine:
        semester, noetige_module, mindest_ects = set(ms.semester), set(), None
        erfuellt = all(semester_bestanden(s, je_semester, bestanden) for s in ms.semester)
        ids = {nach_kuerzel[k].id for k in ms.module if k in nach_kuerzel}
        if ms.art == "ZULASSUNG" and not ids:
            continue  # Modul wurde archiviert oder umbenannt
        for p in (p for p in voraussetzungen if p.module_id in ids):
            erfuellt = erfuellt and voraussetzung_erfuellt(p, je_semester, bestanden, ects)
            if p.prerequisite_type == PrerequisiteType.SEMESTER_COMPLETE:
                semester |= {int(s) for s in p.required_semesters.split(",")}
            elif p.prerequisite_type == PrerequisiteType.ECTS_THRESHOLD:
                mindest_ects = max(mindest_ects or 0, p.minimum_ects)
            elif p.required_module_id in nach_id:
                noetige_module.add(nach_id[p.required_module_id].name)
        ergebnis.append({
            "key": ms.key,
            "name": ms.name,
            "art": ms.art,
            "erfuellt": erfuellt,
            "semester": sorted(semester),
            "module": sorted(noetige_module),
            "mindest_ects": mindest_ects,
        })
    return ergebnis
