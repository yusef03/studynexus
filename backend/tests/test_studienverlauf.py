"""Studienverlauf über die echte API und Datenbank, geprüft gegen PO BIN 2019 / ATPO-FIV 2025."""
import json
import uuid

import pytest

from app.models.exam_regulation import ExamRegulation
from app.models.module import Module, ModulTyp
from app.models.program import Program
from app.models.student_module import StudentModule
from tests.studi import Studi


# ── Datenbestand gegen Anlage B1/B2 ───────────────────────────────────────────

def test_katalog_entspricht_der_po(studi):
    katalog = studi.pg.query(Module).filter(Module.exam_regulation_id == studi.po).all()
    pflicht = [m for m in katalog if m.modul_typ == ModulTyp.PFLICHT]
    assert sum(m.ects for m in pflicht) == 90 + 78
    assert sum(m.gewichtung for m in pflicht) == 28.5
    assert {m.kuerzel for m in katalog if not m.ist_benotet} == {"BIN-101", "BIN-114"}
    assert {m.kuerzel for m in katalog if m.max_versuche != 3} == {"BIN-210"}
    regelwerk = studi.programm().json()["regelwerk"]
    kuerzel = {m.kuerzel for m in katalog}
    assert {k for ms in regelwerk["meilensteine"] for k in ms["module"]} <= kuerzel
    assert {s["modul"] for s in regelwerk["sammelmodule"]} <= kuerzel
    assert {m.pruefungsart for m in katalog} <= {p["kuerzel"] for p in regelwerk["pruefungsarten"]}


# ── Studiengang ───────────────────────────────────────────────────────────────

def test_studiengang_waehlen(pg_client, pg):
    s = Studi(pg_client, pg, start=False)
    assert s.programm().status_code == 404
    assert s.waehle(s.po, "PUT").status_code == 404
    assert s.neu(custom_name="X", custom_ects=2).status_code == 400
    assert s.waehle(uuid.uuid4()).status_code == 404
    assert (s.stats()["gesamt_ects"], s.stats()["fortschritt_prozent"], s.module()) == (0, 0.0, {})
    assert s.waehle(s.po).status_code == 201
    assert len(s.module()) == 28
    assert s.waehle(s.po).status_code == 409
    assert s.programm().json()["regelwerk_hinterlegt"] is True
    assert len(s.module()) == 28


def test_po_wechsel_behaelt_ergebnisse(studi):
    alt = studi.pg.get(ExamRegulation, studi.po)
    neu = ExamRegulation(program_id=alt.program_id, version="Test-PO", regelwerk=None)
    studi.pg.add(neu)
    studi.pg.flush()
    studi.pg.add_all([
        Module(exam_regulation_id=neu.id, name="Neu", kuerzel="NEU-1", ects=5, semester_empfehlung=1),
        Module(exam_regulation_id=neu.id, name="Archiv", kuerzel="NEU-2", ects=5, is_archived=True),
    ])
    studi.pg.commit()
    studi.setze("BIN-100", status="PASSED", note=1.0)
    studi.fach("Planspiel", 1.0, "BWL")
    assert studi.neu(custom_name="Frei", custom_ects=1).status_code == 201

    antwort = studi.waehle(neu.id, "PUT")
    assert antwort.status_code == 200 and antwort.json()["regelwerk_hinterlegt"] is False
    module = studi.module()
    assert set(module) == {"NEU-1", "BIN-100", "Planspiel", "Frei"}
    assert module["Planspiel"]["parent_module_id"] is None and module["Planspiel"]["kategorie"] is None
    assert (studi.stats()["erreichte_ects"], studi.stats()["zusatz_ects"]) == (0, 8)
    # und zurück: alles zählt wieder
    assert studi.waehle(studi.po, "PUT").status_code == 200
    assert studi.stats()["erreichte_ects"] == 6 and len(studi.module()) == 28 + 2


def test_po_wechsel_uebernimmt_faecher_in_gleiches_sammelmodul(studi):
    alt = studi.pg.get(ExamRegulation, studi.po)
    neu = ExamRegulation(program_id=alt.program_id, version="Neue BIN", regelwerk=alt.regelwerk)
    studi.pg.add(neu)
    studi.pg.flush()
    sammel = Module(exam_regulation_id=neu.id, name="Ergänzende Fächer", kuerzel="BIN-209", ects=6)
    studi.pg.add(sammel)
    studi.pg.commit()
    studi.fach("Planspiel", 1.0, "BWL")
    studi.waehle(neu.id, "PUT")
    fach = studi.module()["Planspiel"]
    assert (fach["parent_module_id"], fach["kategorie"]) == (str(sammel.id), "BWL")


# ── Gesamtnote: ATPO § 10 Abs. 5, § 24 Abs. 2 ─────────────────────────────────

def test_kompletter_abschluss(studi):
    studi.bestehe(1, 2, 3, 4, 5, 6)
    studi.setze("BIN-210", status="PASSED", note=1.0)
    studi.waehle_wp("BIN-214", "BIN-216")
    studi.setze("BIN-214", status="PASSED", note=2.0)
    studi.setze("BIN-216", status="PASSED", note=2.0)
    for name, kategorie in (("Planspiel", "BWL"), ("Soft Skills", None), ("Recht", None)):
        studi.fach(name, 2.0, kategorie)
    s = studi.stats()
    # (26,5 * 2,0 + 4 * 1,0) / 30,5 = 1,868… → abgeschnitten 1,8
    assert (s["gpa"], s["gpa_genau"]) == (1.8, 1.869)
    assert (s["erreichte_ects"], s["fortschritt_prozent"], s["offene_module"]) == (180, 100.0, 0)
    assert (s["praedikat"]["de"], s["auszeichnung"]) == ("Gut", False)


@pytest.mark.parametrize("note,auszeichnung,praedikat", [(1.0, True, "Sehr gut"), (1.3, False, "Sehr gut")])
def test_auszeichnung(studi, note, auszeichnung, praedikat):
    studi.bestehe(1, note=note)
    s = studi.stats()
    assert (s["auszeichnung"], s["praedikat"]["de"]) == (auszeichnung, praedikat)


# ── Ergänzende Fächer: Anlage B2, § 10 Abs. 6 ATPO ────────────────────────────

def test_ergaenzende_faecher(studi):
    studi.fach("A", 1.0)
    studi.fach("B", 1.3)
    studi.fach("C", 1.7)
    m = studi.module()["BIN-209"]
    assert (m["status"], m["fehlende_kategorien"], m["ist_abgeleitet"]) == ("PLANNED", ["BWL"], True)
    assert studi.stats()["erreichte_ects"] == 6  # wie im Notenspiegel: Credits je Fach, die Note erst komplett
    assert studi.stats()["gpa"] is None

    studi.fach("Planspiel", 2.3, "BWL")
    module, s = studi.module(), studi.stats()
    m = module["BIN-209"]
    # BWL ist Pflicht, dazu die zwei besten: (2,3 + 1,0 + 1,3) / 3 = 1,53 → 1,5
    assert (m["status"], m["note"], m["faecher_bestanden"], m["faecher_noetig"]) == ("PASSED", 1.5, 3, 3)
    assert module["C"]["zaehlt_fuer_abschluss"] is False
    assert (s["erreichte_ects"], s["zusatz_ects"], s["gpa"]) == (6, 2, 1.5)
    assert studi.aendere("BIN-209", status="PASSED").status_code == 409


def test_kategorie_nachtraeglich_setzen(studi):
    studi.fach("Planspiel", 2.0)
    assert studi.aendere("Planspiel", kategorie="QUATSCH").status_code == 422
    assert studi.setze("Planspiel", kategorie="BWL")["kategorie"] == "BWL"
    assert studi.setze("Planspiel", kategorie=None)["kategorie"] is None
    assert studi.setze("Planspiel", custom_ist_benotet=False)["custom_ist_benotet"] is False


@pytest.mark.parametrize("ects", [-500, 0, 9000])
def test_unsinnige_ects_werden_abgelehnt(studi, ects):
    assert studi.neu(custom_name="X", custom_ects=ects).status_code == 422


def test_faecher_anlegen_wird_geprueft(studi):
    fremd = str(studi.katalog("BIN-100").id)
    assert studi.neu(custom_name="X", custom_ects=2, parent_module_id=fremd).status_code == 404
    assert studi.neu(custom_name="X", custom_ects=2, kategorie="BWL").status_code == 422
    assert studi.neu().status_code == 422
    assert studi.neu(custom_name="X", custom_ects=2, module_id=fremd).status_code == 422


# ── Wahlpflicht: § 24 Abs. 2 ATPO ─────────────────────────────────────────────

def test_mehr_wahlpflicht_als_noetig(studi):
    noten = {"BIN-211": 3.0, "BIN-212": 1.0, "BIN-213": 2.0}
    studi.waehle_wp(*noten)
    for k, n in noten.items():
        studi.setze(k, status="PASSED", note=n)
    s = studi.stats()
    assert (s["erreichte_ects"], s["zusatz_ects"], s["gpa"]) == (12, 6, 1.5)  # automatisch die besten
    studi.setze("BIN-211", zaehlt=True)
    assert studi.stats()["gpa"] == 2.0  # eigene Wahl: 3,0 und 1,0
    studi.setze("BIN-212", zaehlt=False)
    assert studi.stats()["gpa"] == 2.5


def test_wahlpflicht_anlegen_und_entfernen(studi):
    assert studi.neu(module_id=str(uuid.uuid4())).status_code == 404
    assert studi.neu(module_id=str(studi.katalog("BIN-100").id)).status_code == 400
    studi.waehle_wp("BIN-211")
    assert studi.neu(module_id=str(studi.katalog("BIN-211").id)).status_code == 409
    studi.setze("BIN-211", status="PASSED", note=1.0)
    assert studi.loesche("BIN-211") == 409
    studi.setze("BIN-211", status="PLANNED")
    assert studi.loesche("BIN-211") == 204
    assert studi.loesche("BIN-100") == 409
    assert studi._ruf("DELETE", f"/modules/{uuid.uuid4()}").status_code == 404


# ── Versuche: § 7 Abs. 9 PO BIN, § 23 ATPO ────────────────────────────────────

@pytest.mark.parametrize("kuerzel,versuche", [("BIN-100", 3), ("BIN-210", 2)])
def test_endgueltig_nicht_bestanden(studi, kuerzel, versuche):
    for n in range(1, versuche + 1):
        m = studi.setze(kuerzel, status="FAILED", note=5.0)
        assert (m["fehlversuche"], m["endgueltig_nicht_bestanden"]) == (n, n == versuche)
        if n < versuche:
            studi.setze(kuerzel, status="REGISTERED")
    assert studi.aendere(kuerzel, status="PASSED", note=4.0).status_code == 409
    assert studi.aendere(kuerzel, status="FAILED", fehlversuche=versuche + 1).status_code == 409
    assert studi.stats()["nicht_bestandene_module"] == 1
    # Vertippt? Korrigieren geht.
    assert studi.setze(kuerzel, status="PASSED", note=4.0, fehlversuche=1)["fehlversuche"] == 1


def test_erneutes_speichern_zaehlt_keinen_fehlversuch(studi):
    studi.setze("BIN-100", status="FAILED", note=5.0)
    assert studi.setze("BIN-100", status="FAILED", note=5.0)["fehlversuche"] == 1
    assert studi.aendere("BIN-100", status="FAILED", fehlversuche=0).status_code == 422


# ── Noten ─────────────────────────────────────────────────────────────────────

def test_note_passt_immer_zum_status(studi):
    studi.setze("BIN-100", status="FAILED", note=5.0)
    assert studi.setze("BIN-100", status="PASSED")["note"] is None  # alte 5,0 bleibt nicht stehen
    assert studi.setze("BIN-100", note=2.3)["note"] == 2.3
    assert studi.setze("BIN-100", note=None)["note"] is None
    studi.setze("BIN-100", note=1.7)
    assert studi.setze("BIN-100", status="PLANNED")["note"] is None


@pytest.mark.parametrize("body", [
    {"status": "PASSED", "note": 0.5}, {"status": "PASSED", "note": 2.1}, {"status": "PASSED", "note": 5.0},
    {"status": "FAILED", "note": 2.0}, {"status": "PLANNED", "note": 2.0}, {"note": 2.0},
])
def test_ungueltige_noten(studi, body):
    assert studi.aendere("BIN-100", **body).status_code == 422


def test_unbenotetes_modul_nimmt_keine_note(studi):
    assert studi.aendere("BIN-101", status="PASSED", note=1.0).status_code == 422
    assert studi.setze("BIN-101", status="PASSED")["status"] == "PASSED"


# ── Zulassung: § 6 PO BIN ─────────────────────────────────────────────────────

def test_zulassungen(studi):
    assert not any(m["erfuellt"] for m in studi.stats()["meilensteine"])
    sem4 = studi.meilenstein("sem4")
    assert (sem4["semester"], sem4["module"]) == ([1], ["Englisch"])
    assert studi.module()["BIN-209"]["prerequisites_met"] is True
    studi.bestehe(1)
    assert studi.meilenstein("sem4")["erfuellt"] and not studi.meilenstein("sem5")["erfuellt"]
    assert studi.module()["BIN-200"]["prerequisites_met"] is True
    studi.bestehe(2)
    assert studi.meilenstein("sem5")["erfuellt"] and not studi.meilenstein("vorpruefung")["erfuellt"]
    studi.bestehe(3)
    assert studi.meilenstein("vorpruefung")["erfuellt"] and studi.meilenstein("praxisprojekt1")["erfuellt"]
    ba = studi.meilenstein("bachelorarbeit")
    assert (ba["erfuellt"], ba["mindest_ects"], ba["semester"]) == (False, 134, [1, 2, 3])
    studi.bestehe(4, 5)  # 90 + 28 + 22 = 140
    assert studi.meilenstein("bachelorarbeit")["erfuellt"]


# ── Planung und Zugriff ───────────────────────────────────────────────────────

def test_pruefungsdaten(studi):
    daten = {"semester": "2026W", "pruefungs_datum": "2027-01-12", "pruefung_von": "10:30:00", "pruefung_bis": "12:00:00",
             "pruefung_ort": "1H.0.01", "pruefer": "Muster"}
    m = studi.setze("BIN-111", anmelde_datum="2026-12-01T00:00:00Z", **daten)
    assert {k: m[k] for k in daten} == daten
    assert studi.setze("BIN-111", pruefer=None)["pruefer"] is None
    assert studi.setze("BIN-111", semester=None)["semester"] is None
    assert studi.aendere("BIN-111", pruefung_bis="09:00:00").status_code == 422
    assert studi.aendere("BIN-111", semester="irgendwann").status_code == 422


def test_fremde_module_sind_unsichtbar(studi, pg_client, pg):
    fremd = Studi(pg_client, pg).module()["BIN-100"]["id"]
    assert studi._ruf("PUT", f"/modules/{fremd}", json={"status": "PASSED"}).status_code == 404


def test_anderer_studiengang_ganz_ohne_code(studi):
    """Neue Hochschule = neue Daten: ECTS-gewichtet, gerundet, eigene Notenstufen."""
    alt = studi.pg.get(ExamRegulation, studi.po)
    fakultaet = studi.pg.get(Program, alt.program_id).faculty_id
    prog = Program(faculty_id=fakultaet, name="Physik", abschluss="B.Sc.", regelstudienzeit=6, gesamt_ects=20)
    studi.pg.add(prog)
    studi.pg.flush()
    po = ExamRegulation(program_id=prog.id, version="2030", regelwerk=json.loads(json.dumps({
        "bewertung": {"noten": [1, 2, 3, 4, 5], "gewichtung": "ECTS", "nachkommastellen": 2, "rundung": "RUNDEN"},
        "meilensteine": [{"key": "basis", "name": {"de": "Basis"}, "art": "BESTANDEN", "semester": [1]}],
    })))
    studi.pg.add(po)
    studi.pg.flush()
    studi.pg.add_all([
        Module(exam_regulation_id=po.id, name="Mechanik", kuerzel="P1", ects=10, semester_empfehlung=1),
        Module(exam_regulation_id=po.id, name="Optik", kuerzel="P2", ects=5, semester_empfehlung=2),
    ])
    studi.pg.commit()
    assert studi.waehle(po.id, "PUT").status_code == 200
    assert studi.aendere("P1", status="PASSED", note=1.3).status_code == 422
    studi.setze("P1", status="PASSED", note=1)
    studi.setze("P2", status="PASSED", note=3)
    s = studi.stats()
    assert (s["gpa"], s["erreichte_ects"], s["fortschritt_prozent"]) == (1.67, 15, 75.0)
    assert s["meilensteine"][0]["erfuellt"] is True


def test_dubletten_sind_ausgeschlossen(studi):
    from sqlalchemy.exc import IntegrityError
    m = studi.katalog("BIN-100")
    studi.pg.add(StudentModule(user_id=studi.user.id, module_id=m.id))
    with pytest.raises(IntegrityError):
        studi.pg.flush()
