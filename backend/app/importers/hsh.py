"""Dokumente der Hochschule Hannover: Notenspiegel, Prüfungsanmeldungen, Zahlungsbeleg."""
import re
from datetime import datetime
from decimal import Decimal
from typing import Dict, List

from app.core.semester import Semester
from app.importers.dokument import Dokument, Leistung, Pruefung, Unlesbar
from app.models.student_module import StudiengangStatus as Status

_SEM = r"((?:WiSe|SoSe) \d{4})"
_NOTE = r"(?:(\d,\d) )?"
# BIN-105 Mathematik 2 M 6 1 2,3 BE SoSe 2024
_MODUL = re.compile(rf"(\S+) (.+) M (?:(\d+) )?\d+ {_NOTE}([A-Z]{{2}})(?: \[\w\])?(?: [A-Z]{{2}})? {_SEM}")
# BIN-105-01 Mathematik 2 PL 0 1 5,0 NB WiSe 2023
_LEISTUNG = re.compile(rf"(\S+) .+ (?:PL|SL|PVL) (?:\d+ )?\d+ (?:\d,\d )?([A-Z]{{2}})(?: \[\w\])?(?: [A-Z]{{2}})? {_SEM}")
# 100002 Theoretische Informatik PL 2 P Beispiel WiSe 2026 07.01.2027
_ANMELDUNG = re.compile(rf"\d+ (.+) PL (\d+)(?: P(?= \S+ (?:\S+ )*(?:WiSe|SoSe)))? (.*?) ?{_SEM} (\d\d\.\d\d\.\d{{4}})")
_ZAHLUNG_SEMESTER = re.compile(r"(Winter|Sommer) (\d{4})(?:/\d\d)? \(.*\)")
_ZAHLUNG_POSTEN = re.compile(r"[•\-*] ?(.+?) (\d{1,3}(?:\.\d{3})*,\d\d) EUR")
_ZAHLUNG_EINZELN = re.compile(r"(.+?) \d[\d.]*,\d\d EUR (\d[\d.]*,\d\d) EUR")

# Zählen als Fehlversuch: nicht bestanden, nicht erschienen, Täuschung, endgültig nicht bestanden.
# Krankmeldung, genehmigter Rücktritt und Abmeldung zählen nicht.
_FEHLVERSUCH = {"NB", "NE", "TA", "EN"}


def _betrag(text: str) -> Decimal:
    return Decimal(text.replace(".", "").replace(",", "."))


def _erste(muster: str, text: str):
    m = re.search(muster, text, re.M)
    return m[1].strip() if m else None


def _notenspiegel(zeilen: List[str], text: str) -> Dokument:
    leistungen = []
    versuche = [m.groups() for z in zeilen if (m := _LEISTUNG.fullmatch(z))]
    for z in zeilen:
        if not (m := _MODUL.fullmatch(z)):
            continue
        nummer, name, ects, note, ergebnis, semester = m.groups()
        # BIN-105-01 gehört zu BIN-105. Bei mehreren Teilprüfungen zählt die mit den meisten Fehlversuchen.
        teile: Dict[str, list] = {}
        for nr, status, sem in versuche:
            if nr == nummer or nr.startswith(f"{nummer}-"):
                teile.setdefault(nr, []).append((status, Semester.lies(sem)))
        gescheitert = max(([s for e, s in t if e in _FEHLVERSUCH] for t in teile.values()), key=len, default=[])
        alle = [v for t in teile.values() for v in t]
        zugelassen = [s for e, s in alle if e == "ZU"]

        if ergebnis == "BE":
            status, wann = Status.PASSED, Semester.lies(semester)
        elif zugelassen:
            status, wann = Status.REGISTERED, max(zugelassen)
        elif gescheitert:
            status, wann = Status.FAILED, max(gescheitert)
        else:
            status, wann = Status.PLANNED, None
        leistungen.append(Leistung(
            nummer=nummer, name=name, status=status, ects=int(ects or 0),
            note=float(note.replace(",", ".")) if note and status == Status.PASSED else None,
            fehlversuche=len(gescheitert), semester=wann, fehlversuch_semester=max(gescheitert, default=None),
        ))
    beginn = _erste(r"Studienbeginn: \d+\. (\w+ \d{4})", text)
    semester = None
    if beginn:
        monat, jahr = beginn.split()
        # Das Sommersemester beginnt im März, das Wintersemester im September
        sommer = monat in ("März", "April", "Mai", "Juni", "Juli", "August")
        semester = Semester(int(jahr) - (monat in ("Januar", "Februar")), not sommer)
    return Dokument(
        "NOTENSPIEGEL", studiengang=_erste(r"Studiengang: (.+)$", text),
        po_version=_erste(r"Prüfungsordnung: (?:Version )?(.+)$", text), studienbeginn=semester, leistungen=leistungen,
    )


def _pruefungen(zeilen: List[str]) -> Dokument:
    gefunden = [m.groups() for z in zeilen if (m := _ANMELDUNG.fullmatch(z))]
    return Dokument("PRUEFUNGEN", pruefungen=[
        Pruefung(name, int(versuch), Semester.lies(sem), datetime.strptime(tag, "%d.%m.%Y").date(), pruefer or None)
        for name, versuch, pruefer, sem, tag in gefunden
    ])


def _beitraege(zeilen: List[str], text: str) -> Dokument:
    dokument, aktuell = Dokument("BEITRAEGE"), None
    for z in zeilen:
        if m := _ZAHLUNG_SEMESTER.fullmatch(z):
            aktuell = dokument.beitraege.setdefault(Semester(int(m[2]), m[1] == "Winter"), {})
        elif aktuell is not None and (m := _ZAHLUNG_POSTEN.fullmatch(z)):
            aktuell[m[1]] = _betrag(m[2])
    if not dokument.beitraege and (sem := _erste(r"im ((?:Winter|Sommer)semester \d{4}(?:/\d\d)?)", text)):
        posten = {m[1]: _betrag(m[2]) for z in zeilen if (m := _ZAHLUNG_EINZELN.fullmatch(z))}
        dokument.beitraege = {Semester.lies(sem): posten} if posten else {}
    return dokument


def lies(text: str) -> Dokument:
    zeilen = [re.sub(r"\s+", " ", z).strip() for z in text.splitlines()]
    text = "\n".join(zeilen)
    if "Notenübersicht" in text:
        dokument = _notenspiegel(zeilen, text)
    elif "angemeldete Prüfungen" in text:
        dokument = _pruefungen(zeilen)
    elif "Zahlungsbeleg" in text:
        dokument = _beitraege(zeilen, text)
    else:
        raise Unlesbar("Kein Notenspiegel, keine Prüfungsanmeldung und kein Zahlungsbeleg der Hochschule Hannover.")
    if not (dokument.leistungen or dokument.pruefungen or dokument.beitraege):
        raise Unlesbar("Im Dokument wurden keine Einträge gefunden.")
    return dokument
