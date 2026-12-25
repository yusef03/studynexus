"""Alle Termine einer Person aus einer Quelle.

Stundenplan, Prüfungen, Fristen, Pausen und Abgaben werden hier zu konkreten Tagen.
Wochenansicht, Dashboard, Export und Kollisionsprüfung benutzen dasselbe Ergebnis.
"""
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta, timezone
from typing import Dict, Iterable, List, Optional
from zoneinfo import ZoneInfo

from app.config import settings
from app.core.semester import Semester
from app.models.event import EventType
from app.models.task import TaskStatus
from app.schemas.regelwerk import Semesterbeginn
from app.schemas.semesterkalender import Semesterdaten

# Nur diese richten sich nach Vorlesungszeit und Pausen. Arbeit und Freizeit laufen weiter.
LEHRE = {EventType.LECTURE, EventType.EXERCISE, EventType.TUTORIAL, EventType.SEMINAR, EventType.PRACTICUM}
WOCHE = timedelta(days=7)


@dataclass
class Termin:
    id: str
    art: str  # TERMIN, PRUEFUNG, FRIST, PAUSE, AUFGABE
    titel: Dict[str, str]
    datum: date
    bis_datum: date
    von: Optional[time] = None
    bis: Optional[time] = None
    ort: Optional[str] = None
    person: Optional[str] = None
    event_id: object = None
    event_type: Optional[str] = None
    student_module_id: object = None
    frist_art: Optional[str] = None
    versteckt: bool = False


@dataclass
class Kalenderquelle:
    events: List = field(default_factory=list)
    student_modules: List = field(default_factory=list)
    tasks: List = field(default_factory=list)
    module_namen: Dict = field(default_factory=dict)  # Module.id -> Name
    semesterdaten: Dict[str, Semesterdaten] = field(default_factory=dict)
    beginn: Semesterbeginn = field(default_factory=Semesterbeginn)


def tage(event, daten: Optional[Semesterdaten], beginn: Semesterbeginn) -> List[date]:
    """Alle Tage, an denen ein Termin stattfindet."""
    if not event.is_recurring:
        return [event.event_date] if event.event_date else []
    if event.day_of_week is None:
        return []
    semester, lehre = Semester.lies(event.semester), event.event_type in LEHRE
    von, bis = semester.beginn(beginn), semester.ende(beginn)
    if lehre and daten and daten.vorlesungszeit:
        von, bis = daten.vorlesungszeit.von, daten.vorlesungszeit.bis
    von, bis = event.gueltig_ab or von, event.gueltig_bis or bis
    pausen = daten.unterbrechungen if lehre and daten else []

    ergebnis, tag = [], von + timedelta(days=(event.day_of_week - von.weekday()) % 7)
    while tag <= bis:
        if not any(p.von <= tag <= p.bis for p in pausen):
            ergebnis.append(tag)
        tag += WOCHE * (event.intervall_wochen or 1)
    return ergebnis


def termine(quelle: Kalenderquelle, von: date, bis: date) -> List[Termin]:
    ergebnis: List[Termin] = []
    for e in quelle.events:
        for tag in tage(e, quelle.semesterdaten.get(e.semester), quelle.beginn):
            ergebnis.append(Termin(
                id=f"termin-{e.id}-{tag}", art="PRUEFUNG" if e.event_type == EventType.EXAM else "TERMIN",
                titel={"de": e.title}, datum=tag, bis_datum=tag, von=e.start_time, bis=e.end_time, ort=e.location,
                person=e.lecturer, event_id=e.id, event_type=EventType(e.event_type).value,
                student_module_id=e.module_id, versteckt=e.is_hidden,
            ))
    for sm in quelle.student_modules:
        if sm.pruefungs_datum:
            ergebnis.append(Termin(
                id=f"pruefung-{sm.id}", art="PRUEFUNG",
                titel={"de": quelle.module_namen.get(sm.module_id) or sm.custom_name or ""},
                datum=sm.pruefungs_datum, bis_datum=sm.pruefungs_datum, von=sm.pruefung_von, bis=sm.pruefung_bis,
                ort=sm.pruefung_ort, person=sm.pruefer, student_module_id=sm.id, event_type=EventType.EXAM.value,
            ))
    for code, daten in quelle.semesterdaten.items():
        ergebnis += [
            Termin(id=f"pause-{code}-{i}", art="PAUSE", titel=p.name, datum=p.von, bis_datum=p.bis)
            for i, p in enumerate(daten.unterbrechungen)
        ] + [
            Termin(id=f"frist-{code}-{i}", art="FRIST", titel=f.name, datum=f.von, bis_datum=f.bis, frist_art=f.art)
            for i, f in enumerate(daten.termine)
        ]
    zone = ZoneInfo(settings.TIMEZONE)
    for t in quelle.tasks:
        if t.due_date and t.status != TaskStatus.DONE:
            wann = t.due_date.astimezone(zone)
            ergebnis.append(Termin(
                id=f"aufgabe-{t.id}", art="AUFGABE", titel={"de": t.title}, datum=wann.date(), bis_datum=wann.date(),
                von=wann.time().replace(second=0, microsecond=0), student_module_id=t.module_id,
            ))
    return sorted(
        (t for t in ergebnis if t.datum <= bis and t.bis_datum >= von),
        key=lambda t: (t.datum, t.von is not None, t.von or time.min, t.id),
    )


def kollision(neu, vorhandene: Iterable, semesterdaten: Dict[str, Semesterdaten], beginn: Semesterbeginn):
    """Erster sichtbarer Termin, der sich an einem gemeinsamen Tag zeitlich überschneidet."""
    if not (neu.start_time and neu.end_time):
        return None
    neue_tage = set(tage(neu, semesterdaten.get(neu.semester), beginn))
    for alt in vorhandene:
        if alt.is_hidden or not (alt.start_time and alt.end_time):
            continue
        if max(neu.start_time, alt.start_time) >= min(neu.end_time, alt.end_time):
            continue
        if neue_tage & set(tage(alt, semesterdaten.get(alt.semester), beginn)):
            return alt
    return None


# ── Export (RFC 5545) ─────────────────────────────────────────────────────────

def _text(wert: str) -> str:
    for alt, neu in (("\\", "\\\\"), (";", "\\;"), (",", "\\,"), ("\r\n", "\\n"), ("\n", "\\n"), ("\r", "")):
        wert = wert.replace(alt, neu)
    return wert


def _falte(zeile: str) -> str:
    """Höchstens 75 Bytes je Zeile, ohne ein Zeichen zu zerschneiden."""
    teile, laenge = [""], 0
    for zeichen in zeile:
        breite = len(zeichen.encode())
        if laenge + breite > 74:
            teile.append(" ")
            laenge = 1
        teile[-1] += zeichen
        laenge += breite
    return "\r\n".join(teile)


def als_ics(liste: Iterable[Termin], sprache: str = "de") -> str:
    zone = ZoneInfo(settings.TIMEZONE)

    def utc(tag: date, uhr: time) -> str:
        return datetime.combine(tag, uhr, zone).astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")

    jetzt = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    zeilen = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//StudyNexus//Kalender//DE", "CALSCALE:GREGORIAN", "X-WR-CALNAME:StudyNexus"]
    for t in liste:
        if t.versteckt:
            continue
        zeilen += ["BEGIN:VEVENT", f"UID:{t.id}@studynexus", f"DTSTAMP:{jetzt}"]
        if t.von:
            zeilen.append(f"DTSTART:{utc(t.datum, t.von)}")
            zeilen.append(f"DTEND:{utc(t.datum, t.bis or t.von)}")
        else:
            zeilen.append(f"DTSTART;VALUE=DATE:{t.datum:%Y%m%d}")
            zeilen.append(f"DTEND;VALUE=DATE:{t.bis_datum + timedelta(days=1):%Y%m%d}")
        zeilen.append(f"SUMMARY:{_text(t.titel.get(sprache) or t.titel.get('de', ''))}")
        if t.ort:
            zeilen.append(f"LOCATION:{_text(t.ort)}")
        if t.person:
            zeilen.append(f"DESCRIPTION:{_text(t.person)}")
        zeilen.append("END:VEVENT")
    return "\r\n".join(map(_falte, [*zeilen, "END:VCALENDAR"])) + "\r\n"
