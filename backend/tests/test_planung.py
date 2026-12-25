"""Der automatische Studienverlauf, über die echte API. Heute ist der 23.12.2026."""
from datetime import date

import pytest

from app.models.exam_regulation import ExamRegulation
from app.models.program import Program
from app.models.module import Module
from tests.studi import Studi

REGULAER = {1: ("BIN-100", "BIN-104"), 2: ("BIN-105", "BIN-109"), 3: ("BIN-110", "BIN-114"), 4: ("BIN-200", "BIN-204")}


@pytest.fixture
def erstsemester(pg_client, pg):
    s = Studi(pg_client, pg, start=False)
    assert s.waehle(s.po, start_semester="WiSe 2026/27").status_code == 201
    return s


def semester_von(verlauf, name):
    return next(s for s, namen in verlauf.items() if name in namen)


def test_regelstudium_bleibt_wie_in_der_po(erstsemester):
    plan, verlauf = erstsemester.plan(), erstsemester.verlauf()
    assert (plan["abschluss_semester"], plan["abschluss_fachsemester"], plan["regelstudienzeit"]) == ("2029S", 6, 6)
    assert [s["ects"] for s in plan["semester"]] == [30, 30, 30, 34, 34, 22]
    assert [s["fachsemester"] for s in plan["semester"]] == [1, 2, 3, 4, 5, 6]
    for name, m in erstsemester.module().items():
        start = 2026 * 2 + 1 + m["module"]["semester_empfehlung"] - 1
        assert semester_von(verlauf, name) == f"{start // 2}{'W' if start % 2 else 'S'}"
    assert not plan["ohne_platz"]


def test_wer_ein_jahr_zurueck_liegt_bekommt_acht_semester(studi):
    """Fünftes Semester, belegt die Module aus dem dritten: danach viertes, fünftes, sechstes."""
    studi.bestehe(1, 2)
    for k in ("BIN-110", "BIN-111", "BIN-112", "BIN-113"):
        studi.setze(k, status="REGISTERED")
    studi.setze("BIN-114", status="PASSED")
    # Fehlt noch BWL (nur im Winter), gibt es keine Zulassung zum Praxisprojekt: ein Semester mehr
    assert studi.plan()["abschluss_fachsemester"] == 9
    studi.setze("BIN-115", status="PASSED", note=1.7)
    plan, verlauf = studi.plan(), studi.verlauf()
    assert (plan["aktuelles_semester"], plan["abschluss_semester"], plan["abschluss_fachsemester"]) == ("2026W", "2028S", 8)
    assert {"BIN-110", "BIN-111", "BIN-112", "BIN-113"} <= set(verlauf["2026W"])
    assert set(verlauf["2027S"]) >= {"BIN-200", "BIN-201", "BIN-202", "BIN-203", "BIN-204"}
    assert verlauf["2027W"].count("WP") == 2
    assert {"BIN-208", "BIN-210"} <= set(verlauf["2028S"])


def test_eigene_verschiebung_geht_vor_und_laesst_sich_zuruecksetzen(erstsemester):
    vorher = erstsemester.verlauf()
    erstsemester.setze("BIN-103", semester="2027W")
    assert semester_von(erstsemester.verlauf(), "BIN-103") == "2027W"
    eintrag = next(e for s in erstsemester.plan()["semester"] for e in s["eintraege"] if e["kuerzel"] == "BIN-103")
    assert eintrag["automatisch"] is False and eintrag["verschiebbar"] is True
    assert erstsemester._ruf("POST", "/plan/zuruecksetzen").status_code == 204
    assert erstsemester.verlauf() == vorher


def test_hinweise_beim_verschieben(erstsemester):
    erstsemester.setze("BIN-105", semester="2027W")  # Mathe 2 läuft im Sommer
    erstsemester.setze("BIN-205", semester="2026W")  # braucht die ersten beiden Semester
    module = erstsemester.module()
    assert module["BIN-105"]["hinweise"] == ["ANGEBOT"]
    assert module["BIN-205"]["hinweise"] == ["VORAUSSETZUNG"]


def test_nicht_bestanden_wird_neu_geplant(studi):
    studi.bestehe(1)
    studi.setze("BIN-105", status="FAILED", note=5.0, semester="2026S")
    m = studi.module()["BIN-105"]
    # Wiederholung geht in jedem Semester; 13 Monate nach Sommer 2026 ist spätestens Sommer 2027
    assert (m["geplant_fuer"], m["fehlversuch_semester"], m["wiederholen_bis"]) == ("2026W", "2026S", "2027S")
    assert studi.setze("BIN-105", semester="2027W")["semester"] == "2027W"
    assert studi.module()["BIN-105"]["hinweise"] == ["FRIST"]
    # In diesem Semester durchgefallen: frühestens im nächsten wieder
    studi.setze("BIN-106", status="FAILED", note=5.0)
    assert studi.module()["BIN-106"]["geplant_fuer"] == "2027S"
    studi.setze("BIN-106", status="PLANNED", fehlversuche=0)
    assert studi.module()["BIN-106"]["fehlversuch_semester"] is None


def test_wahlpflicht_hat_keine_wiederholungsfrist(studi):
    studi.waehle_wp("BIN-211")
    studi.setze("BIN-211", status="FAILED", note=5.0)
    assert studi.module()["BIN-211"]["wiederholen_bis"] is None


def test_endgueltig_nicht_bestanden_kennt_keinen_abschluss(studi):
    studi.setze("BIN-100", status="FAILED", note=5.0, fehlversuche=3)
    assert studi.plan()["abschluss_semester"] is None


def test_offene_wahlpflicht_schrumpft_mit_der_wahl(erstsemester):
    assert sum(v.count("WP") for v in erstsemester.verlauf().values()) == 2
    erstsemester.waehle_wp("BIN-211", "BIN-212")
    verlauf = erstsemester.verlauf()
    assert sum(v.count("WP") for v in verlauf.values()) == 0 and semester_von(verlauf, "BIN-211")


def test_sammelmodul_behaelt_nur_den_rest(erstsemester):
    def ects():
        return {e["kuerzel"] or e["name"]: e["ects"] for s in erstsemester.plan()["semester"] for e in s["eintraege"]}
    assert ects()["BIN-209"] == 6
    erstsemester.fach("Planspiel", 2.0, "BWL")
    assert (ects()["BIN-209"], ects()["Planspiel"]) == (4, 2)
    erstsemester.fach("A")
    erstsemester.fach("B")
    eintrag = next(e for s in erstsemester.plan()["semester"] for e in s["eintraege"] if e["kuerzel"] == "BIN-209")
    assert eintrag["ects"] == 0 and eintrag["verschiebbar"] is False


def test_eigenes_tempo(pg_client, pg):
    s = Studi(pg_client, pg, start=False)
    s.waehle(s.po, start_semester="2026W", ects_pro_semester=15)
    plan = s.plan()
    assert plan["ects_pro_semester"] == 15 and max(x["ects"] for x in plan["semester"]) <= 15
    assert plan["abschluss_fachsemester"] > 10
    assert s.waehle(s.po, "PUT", start_semester="2026W", ects_pro_semester=61).status_code == 422
    assert s.waehle(s.po, "PUT", start_semester="2026W").json()["ects_pro_semester"] is None


def test_verstrichene_plaene_ruecken_nach(erstsemester, heute):
    erstsemester.setze("BIN-103", semester="2026W")
    heute(date(2027, 10, 1))
    assert erstsemester.module()["BIN-103"]["geplant_fuer"] == "2027W"
    assert erstsemester.programm().json()["fachsemester"] == 3
    heute(date(2026, 3, 1))  # noch nicht eingeschrieben: Plan beginnt trotzdem erst im ersten Semester
    assert erstsemester.programm().json()["fachsemester"] == 1
    assert min(erstsemester.verlauf()) >= "2026"


def test_bestandenes_ohne_semester_liegt_wie_in_der_po(studi):
    studi.setze("BIN-105", status="PASSED", note=1.7)
    assert studi.module()["BIN-105"]["geplant_fuer"] == "2025S"
    studi.setze("BIN-105", semester="2023W")  # aus einem früheren Studium
    assert studi.plan()["semester"][0]["fachsemester"] == -1


def test_notenverbesserung(studi, heute):
    studi.setze("BIN-100", status="PASSED", note=3.0)
    studi.setze("BIN-102", status="PASSED", note=1.0)
    studi.setze("BIN-103", status="PASSED", note=3.0, fehlversuche=1)
    m = studi.module()
    assert [m[k]["verbesserung_moeglich"] for k in ("BIN-100", "BIN-102", "BIN-103")] == [True, False, False]
    heute(date(2028, 4, 1))  # achtes Fachsemester, die PO erlaubt es bis zum siebten
    assert studi.module()["BIN-100"]["verbesserung_moeglich"] is False


def test_ohne_studiengang(pg_client, pg):
    s = Studi(pg_client, pg, start=False)
    assert s._ruf("GET", "/plan").status_code == 404


def test_studiengang_ohne_regelwerk(studi):
    """Ohne hinterlegte Regeln: jedes Modul jederzeit, 30 ECTS je Semester, freie Module im Plan."""
    alt = studi.pg.get(ExamRegulation, studi.po)
    prog = Program(faculty_id=studi.pg.get(Program, alt.program_id).faculty_id, name="Master", abschluss="M.Sc.",
                   regelstudienzeit=4, gesamt_ects=60)
    studi.pg.add(prog)
    studi.pg.flush()
    po = ExamRegulation(program_id=prog.id, version="1")
    studi.pg.add(po)
    studi.pg.flush()
    studi.pg.add_all([Module(exam_regulation_id=po.id, name=f"M{i}", kuerzel=f"M{i}", ects=15) for i in range(4)])
    studi.pg.commit()
    studi.waehle(po.id, "PUT", start_semester="2027S")
    studi.neu(custom_name="Labor", custom_ects=5)
    plan = studi.plan()
    assert [s["ects"] for s in plan["semester"]] == [30, 30, 5, 0]
    assert plan["abschluss_semester"] == "2027W"
