from datetime import date

import pytest
from pydantic import ValidationError

from app.config import Settings
from app.core import semester
from app.core.semester import Semester
from app.schemas.regelwerk import Semesterbeginn
from app.schemas.semesterkalender import Zeitraum

echtes_heute = semester.heute  # vor dem Festsetzen durch conftest.heute
HSH = Semesterbeginn(winter_monat=9, sommer_monat=3)


@pytest.mark.parametrize("text,code", [
    ("2026W", "2026W"), ("WS2024/25", "2024W"), ("WiSe2425", "2024W"), ("WiSe 2026", "2026W"), ("SoSe 2027", "2027S"),
    ("SS27", "2027S"), ("Wintersemester 2026/27", "2026W"), ("WiSe 2021", "2021W"), ("WS2021", "2021W"),
])
def test_schreibweisen(text, code):
    assert Semester.lies(text).code == code


@pytest.mark.parametrize("text", ["", "Ungeplant", "3", "WS1812", "2026X"])
def test_unbekannte_schreibweise(text):
    with pytest.raises(ValueError):
        Semester.lies(text)


@pytest.mark.parametrize("tag,code", [
    (date(2026, 9, 1), "2026W"), (date(2027, 2, 28), "2026W"), (date(2027, 3, 1), "2027S"), (date(2026, 8, 31), "2026S"),
])
def test_semester_am_tag(tag, code):
    assert Semester.am(tag, HSH).code == code


def test_heute_gilt_die_zeit_an_der_hochschule():
    assert abs((echtes_heute() - date.today()).days) <= 1


def test_rechnen():
    s = Semester(2026, True)
    assert ((s + 1).code, (s + -1).code, (s + 3) - s) == ("2027S", "2026S", 3)
    assert (s.beginn(HSH), s.ende(HSH)) == (date(2026, 9, 1), date(2027, 2, 28))
    assert Semester(2027, False) > s


def test_zeitraum_rueckwaerts():
    with pytest.raises(ValidationError):
        Zeitraum(von="2027-01-02", bis="2027-01-01")


def test_produktion_verlangt_starken_schluessel():
    basis = {"DATABASE_URL": "x", "ENVIRONMENT": "production", "_env_file": None}
    for schwach in ("kurz", "change-me-" + "x" * 40):
        with pytest.raises(ValidationError):
            Settings(SECRET_KEY=schwach, **basis)
    assert Settings(SECRET_KEY="k" * 64, **basis).ist_produktion
