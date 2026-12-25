"""Dokumente der Hochschule einlesen. Alle Personen und Ergebnisse hier sind erfunden."""
import pytest
from pypdf import PdfReader, PdfWriter

from app.importers import Unlesbar, hsh
from app.models.exam_regulation import ExamRegulation
from app.models.semesterbeitrag import Semesterbeitrag
from app.models.university import University
from app.services import pdf_text
from tests.studi import Studi

KOPF = """Notenübersicht
Alle Leistungen
Studiengang: Angewandte Informatik
Prüfungsordnung: Version 19 WiSe
Studienbeginn: 01. September 2022
"""
NOTENSPIEGEL = KOPF + """Art Credits Vers Note Status Vermerk Semester
1. Studienabschnitt 12 1 2,1 PV
BIN-105 Mathematik 2 M 6 1 2,3 BE SoSe 2024
BIN-101 Startprojekt M 4 1 BE WiSe 2022
BIN-109 Algorithmen und Datenstrukturen M 0 1 PV WiSe 2024
BIN-104 Theoretische Informatik M 0 1 PV WiSe 2026
BIN-107 Statistik M 0 1 PV SoSe 2024
UP Unternehmerisches Planspiel M 2 1 1,7 BE [H] WiSe 2024
BIN-209-09 Soft Skills 2 M 1 PV SoSe 2025
XY Unbekanntes Fach M 1 PV SoSe 2025
BIN-105 Mathematik 2 6 1 2,3 BE
BIN-105-01 Mathematik 2 PL 0 1 5,0 NB WiSe 2023
BIN-105-01 Mathematik 2 PL 6 2 2,3 BE SoSe 2024
BIN-101-01 Startprojekt PL 4 1 BE BE WiSe 2022
BIN-109-01 Algorithmen und Datenstrukturen PL 0 1 5,0 NB SoSe 2024
BIN-109-01 Algorithmen und Datenstrukturen PL 0 2 5,0 NE WiSe 2024
BIN-107-01 Statistik PL 1 KR SoSe 2024
BIN-104-01 Theoretische Informatik PL 0 1 5,0 NB SoSe 2024
BIN-104-01 Theoretische Informatik PL 2 ZU WiSe 2026
BIN-209-09 Soft Skills 2 PL 1 ZU SoSe 2025
UP Unternehmerisches Planspiel PL 2 1 1,7 BE [H] WiSe 2024
"""
PRUEFUNGEN = """Bescheinigung über angemeldete Prüfungen
100001 Webtechnologien PL 1 Muster WiSe 2026 05.01.2027
100002 Theoretische Informatik PL 2 P Beispiel WiSe 2026 07.01.2027
100003 Soft Skills 2 PL 1 Muster SoSe 2026 03.06.2026
100004 Gibt es nicht PL 1 Muster WiSe 2026 08.01.2027
100005 Mathematik 2 PL 1 Muster WiSe 2026 04.01.2027
"""
BEITRAEGE = """Zahlungsbeleg
Winter 2026/27 (01.09.2026 - 28.02.2027)
• Fahrkarte 200,00 EUR
• Studentenwerk 1.120,00 EUR
Gesamtbetrag 1.320,00 EUR
Sommer 2026 (01.03.2026 - 31.08.2026)
• Studentenwerk 120,00 EUR
"""


def pdf(text: str) -> bytes:
    """Kleinste PDF, aus der sich genau dieser Text lesen lässt."""
    zeilen = "".join(
        f"({z.replace(chr(92), '').replace('(', chr(92) + '(').replace(')', chr(92) + ')')}) Tj 0 -12 Td " for z in text.splitlines()
    )
    strom = f"BT /F1 9 Tf 20 1980 Td {zeilen}ET".encode("cp1252")
    teile = [
        b"<</Type/Catalog/Pages 2 0 R>>", b"<</Type/Pages/Kids[3 0 R]/Count 1>>",
        b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 800 2000]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
        b"<</Length %d>>stream\n%s\nendstream" % (len(strom), strom),
        b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>",
    ]
    inhalt, stellen = b"%PDF-1.4\n", []
    for i, t in enumerate(teile, 1):
        stellen.append(len(inhalt))
        inhalt += b"%d 0 obj%s\nendobj\n" % (i, t)
    start = len(inhalt)
    inhalt += b"xref\n0 6\n0000000000 65535 f \n" + b"".join(b"%010d 00000 n \n" % s for s in stellen)
    return inhalt + b"trailer<</Size 6/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF" % start


@pytest.fixture
def schnell(monkeypatch):
    """Ohne eigenen Prozess je PDF. Den prüft test_pdf_in_eigenem_prozess."""
    monkeypatch.setattr("app.routers.importieren.pdf_text", pdf_text._lies)


@pytest.fixture
def neu(pg_client, pg, schnell):
    return Studi(pg_client, pg, start=False)


def lade(s, text, anwenden=True):
    return s._ruf("POST", f"/import?anwenden={str(anwenden).lower()}", content=pdf(text) if isinstance(text, str) else text)


def aktionen(antwort):
    assert antwort.status_code == 200, antwort.text
    return {z["name"]: z["aktion"] for z in antwort.json()["zeilen"]}


def test_notenspiegel_richtet_alles_ein(neu):
    vorschau = lade(neu, NOTENSPIEGEL, anwenden=False)
    assert vorschau.json()["angewendet"] is False and neu.programm().status_code == 404  # Vorschau speichert nichts

    antwort = lade(neu, NOTENSPIEGEL)
    assert antwort.json()["zeilen"] == vorschau.json()["zeilen"]
    assert aktionen(antwort)["Mathematik 2"] == "NEU"
    assert aktionen(antwort)["Unbekanntes Fach"] == "UNBEKANNT"  # ohne Credits nicht zuzuordnen


def test_ergebnisse_nach_dem_import(neu):
    lade(neu, NOTENSPIEGEL)
    assert (neu.programm().json()["start_semester"], neu.programm().json()["fachsemester"]) == ("2022W", 9)
    m = neu.module()
    assert (m["BIN-105"]["note"], m["BIN-105"]["fehlversuche"], m["BIN-105"]["semester"]) == (2.3, 1, "2024S")
    assert (m["BIN-101"]["status"], m["BIN-101"]["note"]) == ("PASSED", None)
    assert (m["BIN-109"]["status"], m["BIN-109"]["fehlversuche"], m["BIN-109"]["fehlversuch_semester"]) == ("FAILED", 2, "2024W")
    assert (m["BIN-104"]["status"], m["BIN-104"]["fehlversuche"], m["BIN-104"]["semester"]) == ("REGISTERED", 1, "2026W")
    assert (m["BIN-107"]["status"], m["BIN-107"]["fehlversuche"]) == ("PLANNED", 0)  # krank gemeldet zählt nicht
    planspiel = m["Unternehmerisches Planspiel"]
    assert (planspiel["kategorie"], planspiel["note"], planspiel["custom_ects"]) == ("BWL", 1.7, 2)
    assert m["Soft Skills 2"]["parent_module_id"] == planspiel["parent_module_id"] == m["BIN-209"]["module_id"]
    assert set(aktionen(lade(neu, NOTENSPIEGEL)).values()) == {"GLEICH", "UNBEKANNT"}


def test_eigener_stand_wird_nicht_zurueckgesetzt(neu):
    lade(neu, NOTENSPIEGEL)
    neu.setze("BIN-104", status="PASSED", note=2.0)
    assert aktionen(lade(neu, NOTENSPIEGEL))["Theoretische Informatik"] == "BEHALTEN"
    neu.setze("BIN-105", note=1.3)
    assert aktionen(lade(neu, NOTENSPIEGEL))["Mathematik 2"] == "GEAENDERT"


def test_angemeldete_pruefungen(neu):
    assert lade(neu, PRUEFUNGEN).status_code == 422  # erst der Studiengang
    lade(neu, NOTENSPIEGEL)
    a = aktionen(lade(neu, PRUEFUNGEN))
    assert (a["Webtechnologien"], a["Gibt es nicht"]) == ("NEU", "UNBEKANNT")
    m = neu.module()
    assert (m["BIN-203"]["status"], m["BIN-203"]["pruefungs_datum"], m["BIN-203"]["pruefer"]) == ("REGISTERED", "2027-01-05", "Muster")
    assert m["BIN-104"]["fehlversuche"] == 1 and m["BIN-104"]["pruefer"] == "Beispiel"
    assert (m["BIN-105"]["status"], m["BIN-105"]["note"]) == ("PASSED", 2.3)


def test_pruefung_legt_fehlendes_fach_an(studi, schnell):
    assert aktionen(lade(studi, PRUEFUNGEN))["Soft Skills 2"] == "NEU"
    assert studi.module()["Soft Skills 2"]["custom_ects"] == 2


def test_beitraege(neu, pg):
    assert aktionen(lade(neu, BEITRAEGE)) == {"2026S": "NEU", "2026W": "NEU"}
    assert set(aktionen(lade(neu, BEITRAEGE)).values()) == {"GLEICH"}
    zeile = pg.query(Semesterbeitrag).filter_by(user_id=neu.user.id, semester="2026W").one()
    assert zeile.bezahlt and zeile.posten[1] == {"name": "Studentenwerk", "betrag": "1120.00"}


def test_zahlungsbeleg_ohne_historie():
    d = hsh.lies("Zahlungsbeleg\nBeiträge ordnungsgemäß im Wintersemester 2026/27 entrichtet.\nTicket 200,00 EUR 200,00 EUR")
    assert [(s.code, dict(p)) for s, p in d.beitraege.items()] == [("2026W", {"Ticket": hsh._betrag("200,00")})]


@pytest.mark.parametrize("text", ["Rechnung", "Zahlungsbeleg", "Notenübersicht", "Bescheinigung über angemeldete Prüfungen"])
def test_fremde_dokumente(text):
    with pytest.raises(Unlesbar):
        hsh.lies(text)


@pytest.mark.parametrize("alt,neu_,meldung", [
    ("Angewandte Informatik", "Maschinenbau", "Maschinenbau"),
    ("Version 19", "Version 31", "31"),
    ("Studienbeginn: 01. September 2022\n", "", None),
    ("01. September 2022", "01. März 2023", None),
])
def test_studiengang_erkennen(neu, alt, neu_, meldung):
    antwort = lade(neu, NOTENSPIEGEL.replace(alt, neu_))
    if meldung:
        assert antwort.status_code == 422 and meldung in antwort.json()["detail"]
    else:  # ohne Angabe zählt das früheste Semester
        assert antwort.json()["start_semester"] == ("2023S" if neu_ else "2022W")


def test_ohne_jeden_hinweis_auf_den_beginn(neu):
    text = KOPF.replace("Studienbeginn: 01. September 2022\n", "") + "BIN-114 Programmierprojekt M 1 PV WiSe 2026\n"
    assert "Studienbeginn" in lade(neu, text).json()["detail"]


def test_notenspiegel_eines_anderen_studiengangs(studi, schnell):
    antwort = lade(studi, NOTENSPIEGEL.replace("Angewandte Informatik", "Maschinenbau"))
    assert antwort.status_code == 422 and "anderen Studiengang" in antwort.json()["detail"]


def test_ohne_version_reicht_der_name(neu):
    ohne = NOTENSPIEGEL.replace("Prüfungsordnung: Version 19 WiSe\n", "")
    assert lade(neu, ohne, anwenden=False).status_code == 200


def test_ohne_sammelmodul_wird_es_ein_freies_fach(studi, schnell):
    po = studi.pg.get(ExamRegulation, studi.po)
    po.regelwerk = {**po.regelwerk, "sammelmodule": []}
    studi.pg.commit()
    lade(studi, NOTENSPIEGEL)
    planspiel = studi.module()["Unternehmerisches Planspiel"]
    assert planspiel["parent_module_id"] is None and planspiel["custom_ects"] == 2


# ── Schutz vor präparierten Dateien ───────────────────────────────────────────

def test_ohne_format_kein_import(neu, pg):
    pg.query(University).filter(University.kuerzel == "HSH").update({"importformat": None})
    pg.commit()
    assert lade(neu, NOTENSPIEGEL).status_code == 422


def test_zu_gross_und_zu_oft(neu, monkeypatch):
    assert lade(neu, b"%PDF-" + b"x" * pdf_text.MAX_BYTES).status_code == 413
    monkeypatch.setattr("app.routers.importieren.MAX_IMPORTE", 1)
    assert lade(neu, NOTENSPIEGEL).status_code == 429
    assert neu.client.post("/api/v1/me/import", content=b"x").status_code in (401, 403)


def test_pdf_in_eigenem_prozess(monkeypatch):
    assert "Zahlungsbeleg" in pdf_text.pdf_text(pdf(BEITRAEGE))
    for kaputt, meldung in ((b"PK\x03\x04", "keine PDF"), (b"%PDF-" + b"x" * pdf_text.MAX_BYTES, "größer"),
                            (b"%PDF-1.4 kaputt", "beschädigt")):
        with pytest.raises(pdf_text.PdfFehler, match=meldung):
            pdf_text.pdf_text(kaputt)
    monkeypatch.setattr(pdf_text, "MAX_SEKUNDEN", 0)
    with pytest.raises(pdf_text.PdfFehler, match="zu lange"):
        pdf_text.pdf_text(pdf(BEITRAEGE))


def test_pdf_mit_passwort_oder_zu_vielen_seiten(tmp_path):
    def schreibe(seiten, passwort=None):
        w = PdfWriter()
        for _ in range(seiten):
            w.add_blank_page(100, 100)
        if passwort:
            w.encrypt(passwort, algorithm="RC4-128")
        w.write(tmp_path / "x.pdf")
        return (tmp_path / "x.pdf").read_bytes()
    assert PdfReader(tmp_path / "x.pdf") if schreibe(1) else None
    with pytest.raises(pdf_text.PdfFehler, match="Passwort"):
        pdf_text._lies(schreibe(1, "geheim"))
    with pytest.raises(pdf_text.PdfFehler, match="Seiten"):
        pdf_text._lies(schreibe(pdf_text.MAX_SEITEN + 1))
