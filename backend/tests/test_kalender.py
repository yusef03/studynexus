"""Kalender, Fristen, Export und Semesterbeiträge. Heute ist der 23.12.2026."""
import uuid

import pytest

from app.models.semester_kalender import SemesterKalender
from app.models.university import University
from tests.studi import Studi

V1 = "/api/v1"
VORLESUNG = {"title": "Mathe", "event_type": "LECTURE", "is_recurring": True, "day_of_week": 0,
             "start_time": "10:00", "end_time": "11:30"}
ARBEIT = {**VORLESUNG, "title": "Arbeit", "event_type": "WORK"}
EINMALIG = {"title": "Klausur", "event_type": "EXAM", "event_date": "2027-01-11", "start_time": "11:00", "end_time": "12:00"}


def ruf(studi, art, pfad, **k):
    return studi.client.request(art, V1 + pfad, headers=studi.headers, **k)


def anlegen(studi, force=False, **termin):
    return ruf(studi, "POST", f"/mission/events?force={str(force).lower()}", json=termin)


def kalender(studi, von="2026-09-01", bis="2027-02-28"):
    return studi._ruf("GET", f"/kalender?von={von}&bis={bis}").json()


def tage(studi, titel, **k):
    return [t["datum"] for t in kalender(studi, **k)["termine"] if t["titel"]["de"] == titel]


@pytest.fixture
def daten(pg):
    """Eigene Semesterdaten, damit die Tests nicht an echten Terminen hängen."""
    uni = pg.query(University).filter(University.kuerzel == "HSH").one()
    pg.query(SemesterKalender).filter(SemesterKalender.university_id == uni.id).delete()

    def setze(semester="2026W", program_id=None, **d):
        pg.add(SemesterKalender(university_id=uni.id, program_id=program_id, semester=semester, daten=d))
        pg.commit()
    setze(
        vorlesungszeit={"von": "2026-09-21", "bis": "2027-01-15"},
        unterbrechungen=[{"von": "2026-12-21", "bis": "2027-01-02", "name": {"de": "Weihnachten"}}],
        termine=[{"von": "2026-12-01", "bis": "2026-12-15", "art": "ANMELDUNG", "name": {"de": "Anmeldung"}},
                 {"von": "2027-01-01", "bis": "2027-01-31", "art": "RUECKMELDUNG", "name": {"de": "Rückmeldung"}}],
        beitrag=[{"name": "Ticket", "betrag": "200.50"}], quelle="https://example.org",
    )
    return setze


def test_vorlesungen_nur_in_der_vorlesungszeit(studi, daten):
    assert anlegen(studi, **VORLESUNG).json()["semester"] == "2026W"
    assert anlegen(studi, force=True, **ARBEIT).status_code == 201
    montage = tage(studi, "Mathe")
    assert (montage[0], montage[-1], "2026-12-28" in montage, len(montage)) == ("2026-09-21", "2027-01-11", False, 15)
    assert "2026-12-28" in tage(studi, "Arbeit")  # Arbeit macht keine Weihnachtspause


def test_ohne_semesterdaten_gilt_das_ganze_semester(studi, pg):
    pg.query(SemesterKalender).delete()
    pg.commit()
    anlegen(studi, **VORLESUNG)
    assert (tage(studi, "Mathe")[0], tage(studi, "Mathe")[-1]) == ("2026-09-07", "2027-02-22")


def test_rhythmus_und_zeitraum(studi, daten):
    anlegen(studi, **VORLESUNG, intervall_wochen=2, gueltig_ab="2026-10-05", gueltig_bis="2026-11-10")
    assert tage(studi, "Mathe") == ["2026-10-05", "2026-10-19", "2026-11-02"]


def test_kalender_zeigt_alles(studi, daten):
    studi.setze("BIN-111", status="REGISTERED", pruefungs_datum="2027-01-12", pruefung_von="10:00", pruefer="Muster")
    ruf(studi, "POST", "/mission/tasks", json={"title": "Abgabe", "due_date": "2027-01-10T23:30:00Z"})
    ruf(studi, "POST", "/mission/tasks", json={"title": "Fertig", "due_date": "2027-01-10T10:00:00Z", "status": "DONE"})
    k = kalender(studi)
    gefunden = {t["titel"]["de"]: (t["art"], t["datum"], t["von"]) for t in k["termine"]}
    assert gefunden == {
        "Mathematik 3": ("PRUEFUNG", "2027-01-12", "10:00:00"), "Abgabe": ("AUFGABE", "2027-01-11", "00:30:00"),
        "Weihnachten": ("PAUSE", "2026-12-21", None), "Anmeldung": ("FRIST", "2026-12-01", None),
        "Rückmeldung": ("FRIST", "2027-01-01", None),
    }
    assert (k["heute"], k["aktuelles_semester"]) == ("2026-12-23", "2026W")
    assert (k["semester"][0]["vorlesung_bis"], k["semester"][0]["quelle"]) == ("2027-01-15", "https://example.org")
    assert studi._ruf("GET", "/kalender?von=2026-01-01&bis=2028-01-01").status_code == 422
    assert studi._ruf("GET", "/kalender?von=2026-01-02&bis=2026-01-01").status_code == 422


def test_studiengang_ergaenzt_hochschule(studi, daten):
    program = studi.programm().json()["program"]["id"]
    daten(program_id=uuid.UUID(program), vorlesungszeit={"von": "2026-10-01", "bis": "2027-01-10"},
          termine=[{"von": "2027-01-11", "bis": "2027-01-30", "art": "PRUEFUNGEN", "name": {"de": "Prüfungen"}}])
    k = kalender(studi)
    assert k["semester"][0]["vorlesung_von"] == "2026-10-01"
    assert {"Prüfungen", "Rückmeldung", "Weihnachten"} <= {t["titel"]["de"] for t in k["termine"]}


def test_kalender_ohne_studiengang(pg_client, pg, daten):
    s = Studi(pg_client, pg, start=False)
    assert "Rückmeldung" in {t["titel"]["de"] for t in kalender(s)["termine"]}
    s.user.email = f"{uuid.uuid4().hex}@example.org"
    pg.commit()
    assert kalender(s)["termine"] == []


# ── Kollision ─────────────────────────────────────────────────────────────────

@pytest.mark.parametrize("vorhanden,neu,kollidiert", [
    (VORLESUNG, VORLESUNG, True),
    (VORLESUNG, EINMALIG, True),  # 11.01.2027 ist ein Montag in der Vorlesungszeit
    (EINMALIG, VORLESUNG, True),
    (EINMALIG, EINMALIG, True),
    (VORLESUNG, {**EINMALIG, "event_date": "2026-12-28"}, False),  # Weihnachtspause
    (ARBEIT, {**EINMALIG, "event_date": "2026-12-28"}, True),
    (VORLESUNG, {**EINMALIG, "event_date": "2027-02-01"}, False),  # nach der Vorlesungszeit
    (VORLESUNG, {**VORLESUNG, "semester": "2027S"}, False),
    (VORLESUNG, {**VORLESUNG, "day_of_week": 1}, False),
    (VORLESUNG, {**VORLESUNG, "start_time": "11:30", "end_time": "12:00"}, False),
    ({**VORLESUNG, "is_hidden": True}, VORLESUNG, False),
    ({**VORLESUNG, "end_time": None}, VORLESUNG, False),
    (VORLESUNG, {**VORLESUNG, "end_time": None}, False),
])
def test_terminkollision(studi, daten, vorhanden, neu, kollidiert):
    assert anlegen(studi, **vorhanden).status_code == 201
    assert anlegen(studi, **neu).status_code == (409 if kollidiert else 201)
    assert anlegen(studi, force=True, **neu).status_code == 201


def test_termin_bearbeiten(studi, daten):
    id_ = anlegen(studi, **VORLESUNG).json()["id"]
    anlegen(studi, **{**VORLESUNG, "title": "Physik", "day_of_week": 1})

    def aendere(**k):
        return ruf(studi, "PUT", f"/mission/events/{id_}", json=k)
    assert aendere(title="Neu").json()["title"] == "Neu"  # kollidiert nicht mit sich selbst
    assert aendere(day_of_week=1).json()["detail"] == "|COLLISION|Physik"
    assert aendere(end_time="09:00").status_code == 422
    verlegt = aendere(is_recurring=False, event_date="2027-04-05").json()
    assert (verlegt["semester"], verlegt["day_of_week"]) == ("2027S", None)
    assert len(ruf(studi, "GET", "/mission/events?semester=SoSe 2027").json()) == 1
    assert len(ruf(studi, "GET", "/mission/events").json()) == 2
    assert ruf(studi, "DELETE", f"/mission/events/{id_}").status_code == 204
    assert aendere(title="X").status_code == 404


@pytest.mark.parametrize("falsch", [
    {"is_recurring": True}, {"event_date": None}, {"title": "  "},
    {"end_time": "10:00"}, {"start_time": None},
    {"is_recurring": True, "day_of_week": 7}, {"is_recurring": True, "day_of_week": 1, "intervall_wochen": 2},
    {"is_recurring": True, "day_of_week": 1, "gueltig_ab": "2027-01-02", "gueltig_bis": "2027-01-01"},
])
def test_unsinnige_termine(studi, falsch):
    assert anlegen(studi, **{**EINMALIG, **falsch}).status_code == 422


def test_termin_nur_an_eigene_module(studi, pg_client, pg):
    fremd = Studi(pg_client, pg).module()["BIN-100"]["id"]
    eigen = studi.module()["BIN-100"]["id"]
    assert anlegen(studi, **EINMALIG, module_id=fremd).status_code == 404
    assert anlegen(studi, **EINMALIG, module_id=eigen).status_code == 201
    assert ruf(studi, "POST", "/mission/tasks", json={"title": "A", "module_id": fremd}).status_code == 404
    assert ruf(studi, "POST", "/mission/tasks", json={"title": "A", "module_id": eigen}).status_code == 201


def test_alte_termine_ohne_tag_stoeren_nicht(studi, pg):
    from app.models.event import Event
    pg.add_all([Event(user_id=studi.user.id, title="A", semester="2026W", is_recurring=True),
                Event(user_id=studi.user.id, title="B", semester="2026W", is_recurring=False)])
    pg.commit()
    assert not {"A", "B"} & {t["titel"]["de"] for t in kalender(studi)["termine"]}


# ── Export ────────────────────────────────────────────────────────────────────

def test_export(studi, daten):
    anlegen(studi, **{**EINMALIG, "title": "Klausur; Räume, A\\B " + "ü" * 60, "location": "1H.0.01", "lecturer": "Muster"})
    anlegen(studi, **{**EINMALIG, "title": "Ohne Ende", "end_time": None, "event_date": "2027-04-05"})
    assert anlegen(studi, force=True, **{**EINMALIG, "title": "Geheim", "is_hidden": True}).status_code == 201
    antwort = studi._ruf("GET", "/kalender/export.ics")
    assert antwort.headers["content-type"].startswith("text/calendar")
    text = antwort.text
    assert all(len(z.encode()) <= 75 for z in text.split("\r\n")) and "Geheim" not in text
    glatt = text.replace("\r\n ", "")
    assert "SUMMARY:Klausur\\; Räume\\, A\\\\B " + "ü" * 60 in glatt
    # 11 Uhr in Hannover: im Winter 10 Uhr UTC, im Sommer 9 Uhr UTC
    assert "DTSTART:20270111T100000Z\r\nDTEND:20270111T110000Z" in glatt
    assert "DTSTART:20270405T090000Z\r\nDTEND:20270405T090000Z" in glatt
    # Ganztägig: das Ende ist der Tag danach
    assert "DTSTART;VALUE=DATE:20261221\r\nDTEND;VALUE=DATE:20270103" in glatt


# ── Semesterbeiträge ──────────────────────────────────────────────────────────

def test_beitraege(studi, daten):
    def lies():
        r = studi._ruf("GET", "/beitraege").json()
        return r, {s["semester"]: (s["herkunft"], s["summe"], s["bezahlt"]) for s in r["semester"]}
    r, b = lies()
    assert list(b) == ["2024W", "2025S", "2025W", "2026S", "2026W", "2027S"]
    assert b["2026S"] == ("FEHLT", 0.0, False)
    assert b["2026W"] == ("HOCHSCHULE", 200.5, False)
    assert b["2027S"] == ("SCHAETZUNG", 200.5, False)  # noch nicht veröffentlicht
    assert r["semester"][4]["rueckmeldung_bis"] == "2027-01-31" and r["gesamt_bezahlt"] == 0

    body = {"posten": [{"name": "Ticket", "betrag": 226.8}, {"name": "Studentenwerk", "betrag": 130}], "bezahlt": True}
    assert studi._ruf("PUT", "/beitraege/WiSe 2026", json=body).status_code == 204
    assert studi._ruf("PUT", "/beitraege/2026W", json=body).status_code == 204
    r, b = lies()
    assert b["2026W"] == ("EIGEN", 356.8, True) and r["gesamt_bezahlt"] == 356.8
    assert studi._ruf("DELETE", "/beitraege/2026W").status_code == 204
    assert lies()[1]["2026W"][0] == "HOCHSCHULE"


@pytest.mark.parametrize("posten", [[], [{"name": "X", "betrag": -1}], [{"name": "", "betrag": 1}], [{"name": "X", "betrag": 1.234}]])
def test_ungueltige_beitraege(studi, posten):
    assert studi._ruf("PUT", "/beitraege/2026W", json={"posten": posten}).status_code == 422


def test_beitraege_ohne_studiengang(pg_client, pg):
    assert Studi(pg_client, pg, start=False)._ruf("GET", "/beitraege").status_code == 404


def test_mitgelieferte_hochschuldaten(studi):
    """Die echten Daten der HsH sind gültig und decken laufendes und nächstes Semester ab."""
    beitraege = {s["semester"]: s for s in studi._ruf("GET", "/beitraege").json()["semester"]}
    assert (beitraege["2026W"]["summe"], beitraege["2027S"]["summe"]) == (459.8, 484.8)
    assert all(beitraege[s]["herkunft"] == "HOCHSCHULE" and beitraege[s]["quelle"] for s in ("2026W", "2027S"))
    arten = {t["frist_art"] for t in kalender(studi)["termine"]}
    assert {"ANMELDUNG", "ABMELDUNG", "PRUEFUNGEN"} <= arten


def test_admin_pflegt_semesterkalender(pg_client, pg, studi):
    admin = Studi(pg_client, pg, start=False)
    admin.user.is_admin = True
    pg.commit()
    uni = pg.query(University).filter(University.kuerzel == "HSH").one().id
    program = studi.programm().json()["program"]["id"]
    pfad = f"/admin/universities/{uni}/semesterkalender"
    daten = {"beitrag": [{"name": "Neu", "betrag": "500"}]}
    vorher = len(ruf(admin, "GET", pfad).json())
    assert ruf(studi, "PUT", f"{pfad}/2027S", json=daten).status_code == 403
    assert ruf(admin, "PUT", f"{pfad}/2027S?program_id={program}", json=daten).status_code == 200
    assert studi._ruf("GET", "/beitraege").json()["semester"][-1]["summe"] == 500  # sofort sichtbar
    assert ruf(admin, "PUT", f"{pfad}/SoSe 2027?program_id={program}", json={}).json()["semester"] == "2027S"
    assert ruf(admin, "PUT", f"{pfad}/2027S", json={"tippfehler": 1}).status_code == 422
    assert ruf(admin, "PUT", f"{pfad}/2027S?program_id={uuid.uuid4()}", json={}).status_code == 404
    assert ruf(admin, "DELETE", f"{pfad}/2027S?program_id={program}").status_code == 204
    assert ruf(admin, "PUT", f"{pfad}/2030S", json=daten).status_code == 200
    assert ruf(admin, "DELETE", f"{pfad}/2030S").status_code == 204
    assert ruf(admin, "DELETE", f"{pfad}/2099S").status_code == 404
    assert len(ruf(admin, "GET", pfad).json()) in (vorher, vorher - 1)

    uni_pfad = f"/admin/universities/{uni}"
    assert ruf(admin, "PATCH", uni_pfad, json={"email_domains": ["HS-Hannover.de"]}).json()["email_domains"] == ["hs-hannover.de"]
    assert ruf(admin, "PATCH", uni_pfad, json={"email_domains": ["@x"]}).status_code == 422
    assert ruf(admin, "PATCH", uni_pfad, json={"importformat": "XYZ"}).status_code == 422
    assert ruf(admin, "PATCH", uni_pfad, json={"importformat": "HSH"}).status_code == 200
