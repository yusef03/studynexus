"""Architekturregeln als Tests: Was hier steht, kann keine Änderung unbemerkt brechen.

Eine Regel, die nur im Dokument steht, wird irgendwann übersehen. Sie muss einen Build
anhalten können.
"""
import ast
import re
from pathlib import Path

import pytest

from app.main import app

APP = Path(__file__).resolve().parents[1] / "app"
DATEIEN = {p.relative_to(APP).as_posix(): ast.parse(p.read_text()) for p in APP.rglob("*.py")}
RECHENKERN = ["services/study_rules.py", "services/planung.py"]

# Wer wen nicht kennen darf
VERBOTEN = {
    "models/": ("app.routers", "app.services", "app.schemas"),
    "schemas/": ("app.routers", "app.services"),
    "core/": ("app.routers", "app.services"),
    "importers/": ("app.routers", "app.services", "app.database"),
    "services/": ("app.routers", "fastapi"),
}

# Anmeldung und der Katalog, den auch die Hochschule öffentlich zeigt. Alles andere verlangt ein Login.
OEFFENTLICH = re.compile(r"/api/v1/(health|ping|auth/(login|register|verify|code|passwort-vergessen|passwort-neu)"
                         r"|universities.*|faculties/.*|programs/.*|exam-regulations/.*)")


def importe(baum):
    for knoten in ast.walk(baum):
        if isinstance(knoten, ast.Import):
            yield from (a.name for a in knoten.names)
        elif isinstance(knoten, ast.ImportFrom):
            yield knoten.module or ""


def texte(baum):
    """Alle Zeichenketten im Code, ohne Docstrings."""
    doku = {id(k.value) for k in ast.walk(baum) if isinstance(k, ast.Expr)}
    return (k.value for k in ast.walk(baum) if isinstance(k, ast.Constant) and isinstance(k.value, str) and id(k) not in doku)


def test_schichten_zeigen_nur_nach_innen():
    verstoesse = [
        f"{datei} importiert {name}" for datei, baum in DATEIEN.items() for schicht, tabu in VERBOTEN.items()
        if datei.startswith(schicht) for name in importe(baum) if name.startswith(tabu)
    ]
    assert not verstoesse


@pytest.mark.parametrize("datei", RECHENKERN)
def test_rechenkern_kennt_weder_datenbank_noch_web(datei):
    tabu = ("sqlalchemy", "fastapi", "redis", "app.database", "app.config", "datetime")
    assert not [name for name in importe(DATEIEN[datei]) if name.startswith(tabu)]


def test_note_und_abschluss_haben_nur_eine_quelle():
    # Wer rundet oder gewichtet, rechnet Noten. Das darf nur der Rechenkern.
    for datei, baum in DATEIEN.items():
        if datei not in RECHENKERN:
            namen = {k.attr if isinstance(k, ast.Attribute) else k.id for k in ast.walk(baum) if isinstance(k, (ast.Attribute, ast.Name))}
            assert not namen & {"ROUND_DOWN", "ROUND_HALF_UP", "quantize", "kuerze_note"}, datei


def test_kein_semester_und_kein_modul_steht_im_code():
    fest = re.compile(r"\b(BIN-\d+|(WiSe|SoSe|WS|SS) ?\d{2,4}|20\d\d[WS])\b")
    assert not [(datei, t) for datei, baum in DATEIEN.items() for t in texte(baum) if fest.search(t)]


def test_ohne_anmeldung_antwortet_nur_was_oeffentlich_sein_soll(pg_client):
    offen = set()
    for pfad, methoden in app.openapi()["paths"].items():
        for methode in methoden:
            url = re.sub(r"\{[^}]+\}", "123e4567-e89b-12d3-a456-426614174000", pfad)
            if pg_client.request(methode.upper(), url).status_code != 401:
                offen.add(pfad)
    assert not [pfad for pfad in offen if not OEFFENTLICH.fullmatch(pfad)]
