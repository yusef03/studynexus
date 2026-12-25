"""Testperson, die StudyNexus über die echte API benutzt."""
import uuid
from datetime import datetime, timezone

from app.core.security import create_access_token, hash_password
from app.models.module import Module
from app.models.user import User

API = "/api/v1/me"
PASSWORT = "nur-fuer-tests"
PASSWORT_HASH = hash_password(PASSWORT)


class Studi:
    def __init__(self, client, pg, start=True):
        self.pg, self.client = pg, client
        self.user = User(
            email=f"{uuid.uuid4().hex}@stud.hs-hannover.de", hashed_password=PASSWORT_HASH, full_name="Test",
            matrikelnummer=uuid.uuid4().hex[:10], birth_date=datetime(2002, 1, 1, tzinfo=timezone.utc),
            university="HsH", is_verified=True,
        )
        pg.add(self.user)
        pg.commit()
        self.headers = {"Authorization": f"Bearer {create_access_token(str(self.user.id))}"}
        self.po = pg.query(Module).filter(Module.kuerzel == "BIN-100").one().exam_regulation_id
        if start:
            assert self.waehle(self.po).status_code == 201

    def _ruf(self, art, pfad, **k):
        return self.client.request(art, API + pfad, headers=self.headers, **k)

    def waehle(self, po, art="POST", **k):
        return self._ruf(art, "/program", json={"exam_regulation_id": str(po), "start_semester": "WS2024/25", **k})

    def programm(self):
        return self._ruf("GET", "/program")

    def plan(self):
        return self._ruf("GET", "/plan").json()

    def verlauf(self):
        """{Semester: [Kürzel oder Name]}, offene Wahlpflicht heißt WP."""
        return {
            s["semester"]: ["WP" if e["offene_wahl"] else e["kuerzel"] or e["name"] for e in s["eintraege"]]
            for s in self.plan()["semester"]
        }

    def stats(self):
        return self._ruf("GET", "/stats").json()

    def meilenstein(self, key):
        return next(m for m in self.stats()["meilensteine"] if m["key"] == key)

    def module(self):
        alle = [m for g in self._ruf("GET", "/modules").json() for m in g["modules"]]
        return {(m["module"]["kuerzel"] if m["module"] else m["custom_name"]): m for m in alle}

    def katalog(self, kuerzel):
        return self.pg.query(Module).filter(Module.kuerzel == kuerzel, Module.exam_regulation_id == self.po).one()

    def neu(self, **body):
        return self._ruf("POST", "/modules", json=body)

    def waehle_wp(self, *kuerzel):
        for k in kuerzel:
            assert self.neu(module_id=str(self.katalog(k).id)).status_code == 201

    def fach(self, name, note=None, kategorie=None, ects=2):
        r = self.neu(custom_name=name, custom_ects=ects, kategorie=kategorie, parent_module_id=str(self.katalog("BIN-209").id))
        assert r.status_code == 201, r.text
        if note:
            self.setze(name, status="PASSED", note=note)

    def aendere(self, name, **body):
        return self._ruf("PUT", f"/modules/{self.module()[name]['id']}", json=body)

    def setze(self, name, **body):
        r = self.aendere(name, **body)
        assert r.status_code == 200, r.text
        return r.json()

    def loesche(self, name):
        return self._ruf("DELETE", f"/modules/{self.module()[name]['id']}").status_code

    def bestehe(self, *semester, note=2.0):
        for name, m in self.module().items():
            if m["module"] and m["module"]["semester_empfehlung"] in semester and name != "BIN-209":
                self.setze(name, status="PASSED", **({"note": note} if m["module"]["ist_benotet"] else {}))
