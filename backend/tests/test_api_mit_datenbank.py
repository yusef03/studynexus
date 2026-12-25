"""Profil, Aufgaben und Admin-Sicht gegen die echte Datenbank."""
import uuid

import pytest

from app.core.security import create_access_token
from app.database import get_db
from tests.studi import Studi

V1 = "/api/v1"


def test_datenbank_sitzung_wird_geschlossen():
    gen = get_db()
    assert next(gen).is_active
    with pytest.raises(StopIteration):
        next(gen)


# ── Profil ────────────────────────────────────────────────────────────────────

def test_profil(studi, pg_client, pg):
    andere = Studi(pg_client, pg, start=False)
    neu = {"full_name": "Neu", "matrikelnummer": uuid.uuid4().hex[:8], "birth_date": "2001-02-03T00:00:00Z",
           "university": "Andere", "profile_picture_url": "https://example.org/a.png"}
    antwort = studi._ruf("PUT", "/profile", json=neu).json()
    assert {k: antwort[k] for k in neu if k != "birth_date"} == {k: v for k, v in neu.items() if k != "birth_date"}
    assert studi._ruf("PUT", "/profile", json={"profile_picture_url": "http://example.org/a.png"}).status_code == 422
    assert studi._ruf("PUT", "/profile", json={"matrikelnummer": andere.user.matrikelnummer}).status_code == 409


# ── Aufgaben ──────────────────────────────────────────────────────────────────

def ruf(studi, art, pfad, **k):
    return studi.client.request(art, V1 + pfad, headers=studi.headers, **k)


def test_aufgaben(studi):
    ids = [ruf(studi, "POST", "/mission/tasks", json={"title": t}).json()["id"] for t in "AB"]
    assert [t["position"] for t in ruf(studi, "GET", "/mission/tasks").json()] == [0, 1]
    assert ruf(studi, "PUT", f"/mission/tasks/{ids[0]}", json={"title": "C"}).json()["title"] == "C"
    assert ruf(studi, "DELETE", f"/mission/tasks/{ids[0]}").status_code == 204
    assert ruf(studi, "PUT", f"/mission/tasks/{ids[0]}", json={}).status_code == 404
    assert ruf(studi, "DELETE", f"/mission/tasks/{ids[0]}").status_code == 404


# ── Admin ─────────────────────────────────────────────────────────────────────

@pytest.fixture
def admin(pg_client, pg):
    a = Studi(pg_client, pg, start=False)
    a.user.is_admin = True
    pg.commit()
    a.headers = {"Authorization": f"Bearer {create_access_token(str(a.user.id), is_admin=True)}"}
    return a


def test_admin_sieht_dieselbe_note_wie_studierende(admin, studi):
    studi.setze("BIN-100", status="PASSED", note=1.3)
    studi.setze("BIN-102", status="FAILED", note=5.0)
    detail = ruf(admin, "GET", f"/admin/users/{studi.user.id}").json()
    stats = studi.stats()
    assert (detail["gpa"], detail["erreichte_ects"], detail["passed_modules"]) == (1.3, 6, 1)
    assert (stats["gpa"], stats["erreichte_ects"], stats["bestandene_module"]) == (1.3, 6, 1)


def test_admin_anmeldung_wird_protokolliert(admin, pg):
    from app.models.admin_audit_log import AdminAuditLog as AuditLog
    login = {"email": admin.user.email, "password": "nur-fuer-tests"}
    assert admin.client.post(f"{V1}/auth/login", json=login).status_code == 200
    assert pg.query(AuditLog).filter(AuditLog.entity_label == admin.user.email).one().action == "LOGIN"


def test_admin_import_prueft_modultyp(admin, studi):
    body = {"exam_regulation_id": str(studi.po), "modules": [{"name": "X", "ects": 5, "modul_typ": "QUATSCH"}]}
    assert ruf(admin, "POST", "/admin/modules/import/json", json=body).status_code == 422


def test_admin_aendert_regelwerk(admin, studi):
    pfad = f"/admin/exam-regulations/{studi.po}"
    regeln = ruf(admin, "GET", pfad).json()["regelwerk"]
    studi.waehle_wp("BIN-211", "BIN-212", "BIN-213")
    for k in ("BIN-211", "BIN-212", "BIN-213"):
        studi.setze(k, status="PASSED", note=2.0)
    assert studi.stats()["erreichte_ects"] == 12

    regeln["wahlpflicht"]["anzahl"] = 3
    assert ruf(admin, "PATCH", pfad, json={"regelwerk": regeln}).status_code == 200
    assert studi.stats()["erreichte_ects"] == 18  # sofort wirksam, ohne neuen Code

    falsch = {**regeln, "planung": {**regeln["planung"], "jedes_semester": ["BIN-999"]}}
    assert "BIN-999" in ruf(admin, "PATCH", pfad, json={"regelwerk": falsch}).json()["detail"]
    regeln["sammelmodule"][0]["modul"] = "BIN-29"
    antwort = ruf(admin, "PATCH", pfad, json={"regelwerk": regeln})
    assert antwort.status_code == 422 and "BIN-29" in antwort.json()["detail"]
    assert ruf(admin, "PATCH", pfad, json={"regelwerk": {"unbekannt": 1}}).status_code == 422
    assert ruf(studi, "PATCH", pfad, json={"regelwerk": regeln}).status_code == 403


@pytest.mark.parametrize("art, pfad, daten", [
    ("POST", "/mission/tasks", {"title": "a\x00b"}),
    ("GET", "/me/modules?suche=%00", None),
    ("GET", "/universities/%00/faculties", None),
])
def test_nullzeichen_wird_abgelehnt(studi, art, pfad, daten):
    assert ruf(studi, art, pfad, json=daten).status_code == 422
