"""Konto und Sitzung gegen echte Datenbank, mit den Angriffen, vor denen sie schützen sollen."""
import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import jwt
import pytest

from app.schemas.user import UserCreate
from app.config import settings
from app.core import codes
from app.core.security import create_access_token
from app.models.user import User
from app.services import email_service
from tests.studi import PASSWORT, Studi

AUTH = "/api/v1/auth"
MAILS = ("send_verification_email", "send_existing_account_email", "send_reset_code_email")


@pytest.fixture
def post(pg_client):
    """Sammelt E-Mails, statt sie zu senden. post.code() ist der zuletzt verschickte Code."""
    class Post(list):
        def code(self):
            return self[-1][2]

        def __call__(self, pfad, **body):
            return pg_client.post(f"{AUTH}/{pfad}", json=body)
    p = Post()
    patches = [patch(f"app.routers.auth.{n}", side_effect=lambda *a, n=n: p.append((n, *a))) for n in MAILS]
    for x in patches:
        x.start()
    yield p
    for x in patches:
        x.stop()


def neue_email():
    return f"{uuid.uuid4().hex}@stud.hs-hannover.de"


def sitzung_gilt(client, token):
    return client.get("/api/v1/me", headers={"Authorization": f"Bearer {token}"}).status_code == 200


# ── Registrieren ──────────────────────────────────────────────────────────────

def test_registrieren_bestaetigen_anmelden(post, pg_client):
    email = neue_email()
    login = {"email": email, "password": PASSWORT}
    assert post("register", **login, full_name="Test").status_code == 202
    assert post("login", **login).json()["detail"] == "NICHT_BESTAETIGT"
    falsch = "000000" if post.code() != "000000" else "111111"
    assert post("verify", **login, code=falsch).status_code == 400
    assert post("verify", email=email, password="falsches-passwort", code=post.code()).status_code == 401
    antwort = post("verify", **login, code=post.code())
    assert antwort.status_code == 200 and sitzung_gilt(pg_client, antwort.json()["access_token"])
    assert post("verify", **login, code=post.code()).status_code == 400  # gilt nur einmal
    assert sitzung_gilt(pg_client, post("login", email=email.upper(), password=PASSWORT).json()["access_token"])


def test_nur_freigeschaltete_hochschulen(post):
    for email in ("a@example.org", "a@evil-hs-hannover.de", "a@stud.hs-hannover.de.evil.org", "a@x.stud.hs-hannover.de"):
        assert post("register", email=email, password=PASSWORT, full_name="Test").status_code == 422
    assert not post


def test_registrieren_verraet_keine_konten(post, studi):
    neu = post("register", email=neue_email(), password=PASSWORT, full_name="Test")
    vorhanden = post("register", email=studi.user.email, password="ein-anderes-passwort", full_name="Angreifer")
    assert (neu.status_code, neu.json()) == (vorhanden.status_code, vorhanden.json())
    assert post[-1] == ("send_existing_account_email", studi.user.email)
    assert post("login", email=studi.user.email, password=PASSWORT).status_code == 200


def test_unbestaetigtes_konto_blockiert_niemanden(post):
    """Wer eine fremde Adresse registriert, sperrt damit die echte Person nicht aus."""
    email = neue_email()
    post("register", email=email, password="passt-dem-angreifer", full_name="Angreifer")
    alter_code = post.code()
    post("register", email=email, password=PASSWORT, full_name="Echt")
    assert post("verify", email=email, password="passt-dem-angreifer", code=alter_code).status_code == 401
    assert post("verify", email=email, password=PASSWORT, code=post.code()).status_code == 200


@pytest.mark.parametrize("passwort", ["kurz", "aaaaaaaaaaaa", "passwort1234", "x" * 60 + "ü" * 10])
def test_schwache_passwoerter(post, passwort):
    assert post("register", email=neue_email(), password=passwort, full_name="Test").status_code == 422


def test_passwort_ohne_eigene_adresse(post):
    assert post("register", email="max.muster@stud.hs-hannover.de", password="max.muster-2026", full_name="Max").status_code == 422


def test_neuer_code(post):
    email = neue_email()
    login = {"email": email, "password": PASSWORT}
    post("register", **login, full_name="Test")
    alt = post.code()
    assert post("code", **login).status_code == 202
    assert len(post) == 2
    if post.code() != alt:
        assert post("verify", **login, code=alt).status_code == 400
    assert post("verify", **login, code=post.code()).status_code == 200
    assert post("code", **login).status_code == 202 and len(post) == 2


# ── Durchprobieren ────────────────────────────────────────────────────────────

def test_code_laesst_sich_nicht_durchprobieren():
    code = codes.erzeuge("bestaetigen", "a@b.de")
    falsch = "000000" if code != "000000" else "111111"
    assert not any(codes.loese_ein("bestaetigen", "a@b.de", falsch) for _ in range(codes.MAX_VERSUCHE))
    assert codes.loese_ein("bestaetigen", "a@b.de", code) is False


def test_code_ist_an_zweck_gebunden_und_nicht_lesbar(redis):
    code = codes.erzeuge("bestaetigen", "a@b.de")
    assert codes.loese_ein("passwort", "a@b.de", code) is False
    assert code not in redis.get("code:bestaetigen:a@b.de")
    assert 0 < redis.ttl("code:bestaetigen:a@b.de") <= 15 * 60


def test_login_wird_gebremst(post, studi, redis):
    falsch = {"email": studi.user.email, "password": "falsches-passwort"}
    assert {post("login", **falsch).status_code for _ in range(10)} == {401}
    gesperrt = post("login", email=studi.user.email, password=PASSWORT)
    assert gesperrt.status_code == 429 and int(gesperrt.headers["Retry-After"]) > 0
    redis.flushall()  # Zeit abgelaufen
    assert post("login", email=studi.user.email, password=PASSWORT).status_code == 200


def test_mails_werden_gebremst(post):
    email = neue_email()
    assert [post("passwort-vergessen", email=email).status_code for _ in range(6)] == [202] * 5 + [429]


def test_login_unbekannt_und_gesperrt(post, studi):
    unbekannt = post("login", email=neue_email(), password=PASSWORT)
    falsch = post("login", email=studi.user.email, password="falsches-passwort")
    assert unbekannt.status_code == falsch.status_code == 401 and unbekannt.json() == falsch.json()
    studi.user.is_active = False
    studi.pg.commit()
    assert post("login", email=studi.user.email, password=PASSWORT).status_code == 403


# ── Sitzung ───────────────────────────────────────────────────────────────────

def test_abmelden_sperrt_nur_diese_sitzung(post, studi):
    login = {"email": studi.user.email, "password": PASSWORT}
    a, b = (post("login", **login).json()["access_token"] for _ in range(2))

    def abmelden():
        return studi.client.post(f"{AUTH}/logout", headers={"Authorization": f"Bearer {a}"}).status_code
    assert abmelden() == abmelden() == 204
    assert not sitzung_gilt(studi.client, a) and sitzung_gilt(studi.client, b)


def test_gefaelschte_und_abgelaufene_sitzungen(studi):
    sub, jetzt = str(studi.user.id), datetime.now(timezone.utc)
    gueltig = {"sub": sub, "exp": jetzt + timedelta(hours=1), "jti": "x", "ver": 0}

    def token(schluessel=settings.SECRET_KEY, alg="HS256", **k):
        return jwt.encode({n: w for n, w in {**gueltig, **k}.items() if w is not None}, schluessel, algorithm=alg)
    assert sitzung_gilt(studi.client, token())
    for falsch in (
        "quatsch", token("f" * 40), token(None, "none"), token(exp=jetzt - timedelta(seconds=1)), token(exp=None),
        token(jti=None), token(ver=None), token(ver=1), token(sub="1 OR 1=1"), create_access_token(str(uuid.uuid4())),
    ):
        assert not sitzung_gilt(studi.client, falsch)
    studi.user.is_active = False
    studi.pg.commit()
    assert not sitzung_gilt(studi.client, token())


def test_passwort_vergessen(post, studi):
    alt = post("login", email=studi.user.email, password=PASSWORT).json()["access_token"]
    unbekannt = post("passwort-vergessen", email=neue_email())
    bekannt = post("passwort-vergessen", email=studi.user.email)
    assert unbekannt.json() == bekannt.json() and len(post) == 1
    neu = {"email": studi.user.email, "new_password": "ganz-neues-geheimnis"}
    assert post("passwort-neu", **{**neu, "email": neue_email()}, code=post.code()).status_code == 400
    assert post("passwort-neu", **neu, code=post.code()).status_code == 204
    assert not sitzung_gilt(studi.client, alt)  # alle alten Sitzungen sind beendet
    assert post("login", email=studi.user.email, password=PASSWORT).status_code == 401
    assert post("login", email=studi.user.email, password="ganz-neues-geheimnis").status_code == 200


def test_passwort_aendern(studi):
    def aendere(alt, neu="neu-nur-fuer-tests"):
        return studi._ruf("PUT", "/password", json={"old_password": alt, "new_password": neu})
    assert aendere("falsch").status_code == 400
    assert aendere(PASSWORT, "kurz").status_code == 422
    antwort = aendere(PASSWORT)
    assert antwort.status_code == 200 and studi.programm().status_code == 401
    studi.headers = {"Authorization": f"Bearer {antwort.json()['access_token']}"}
    assert studi.programm().status_code == 200
    assert [aendere("falsch").status_code for _ in range(10)][-1] == 429


def test_konto_loeschen(studi, pg):
    id_, email = studi.user.id, studi.user.email
    studi.fach("Planspiel", 2.0, "BWL")
    studi._ruf("PUT", "/beitraege/2026W", json={"posten": [{"name": "X", "betrag": 1}]})
    assert studi._ruf("POST", "/loeschen", json={"password": "falsch"}).status_code == 400
    assert studi._ruf("POST", "/loeschen", json={"password": PASSWORT}).status_code == 204
    pg.expire_all()
    assert pg.query(User).filter(User.email == email).first() is None
    for tabelle in ("student_modules", "user_programs", "events", "tasks", "semesterbeitraege"):
        assert pg.connection().exec_driver_sql(f"SELECT count(*) FROM {tabelle} WHERE user_id = %s", (id_,)).scalar() == 0


def test_admin_loescht_sich_nicht_selbst(pg_client, pg):
    s = Studi(pg_client, pg, start=False)
    s.user.is_admin = True
    pg.commit()
    assert s._ruf("POST", "/loeschen", json={"password": PASSWORT}).status_code == 403


# ── E-Mail ────────────────────────────────────────────────────────────────────

@pytest.mark.parametrize("senden", [email_service.send_verification_email, email_service.send_reset_code_email])
def test_mailversand(senden, monkeypatch, caplog):
    monkeypatch.setattr(settings, "RESEND_API_KEY", "test")
    with patch.object(email_service.resend.Emails, "send") as send:
        senden("a@example.org", "<b>12")
        assert "&lt;b&gt;12" in send.call_args.args[0]["html"] and send.call_args.args[0]["from"] == settings.MAIL_FROM
        email_service.send_existing_account_email("a@example.org")
        send.side_effect = RuntimeError("offline")
        senden("a@example.org", "123456")
    assert "123456" not in caplog.text


def test_ohne_mailzugang_steht_der_code_nur_beim_entwickeln_im_log(monkeypatch, caplog):
    monkeypatch.setattr(settings, "RESEND_API_KEY", "")
    email_service.send_verification_email("a@example.org", "123456")
    assert "123456" in caplog.text
    caplog.clear()
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    email_service.send_verification_email("a@example.org", "123456")
    assert "123456" not in caplog.text


def test_fehlermeldung_wiederholt_die_eingabe_nicht(post):
    antwort = post("register", email="max.muster@stud.hs-hannover.de", password="max.muster-2026", full_name="Max")
    assert antwort.status_code == 422 and "max.muster-2026" not in antwort.text


def test_kurzer_name_in_der_adresse_sperrt_nicht_jedes_passwort():
    daten = UserCreate(email="al@stud.hs-hannover.de", password="ein normales passwort", full_name="Al")
    assert daten.email == "al@stud.hs-hannover.de"
