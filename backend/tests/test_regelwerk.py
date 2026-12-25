"""Regelwerk-Format und Berechnung ohne Datenbank, auch für erfundene Studiengänge."""
import json
import uuid
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace as NS

import pytest
from pydantic import ValidationError

from app.models.module import ModulTyp
from app.models.student_module import StudiengangStatus as S
from app.schemas.regelwerk import Bewertung, Regelwerk, regelwerk_von
from app.services.study_rules import kuerze_note, werte_aus, werte_meilensteine_aus

DATEIEN = sorted((Path(__file__).resolve().parents[1] / "app" / "regelwerke").glob("*.json"))


def modul(kuerzel="M", ects=6, gewichtung=1.0, typ=ModulTyp.PFLICHT, benotet=True, **k):
    basis = dict(id=uuid.uuid4(), exam_regulation_id="po", kuerzel=kuerzel, name=kuerzel, ects=ects, gewichtung=gewichtung,
                 modul_typ=typ, ist_benotet=benotet, max_versuche=3, semester_empfehlung=1)
    return NS(**{**basis, **k})


def eintrag(m=None, note=None, status=S.PASSED, **k):
    basis = dict(id=uuid.uuid4(), module_id=m.id if m else None, parent_module_id=None, note=note, status=status,
                 versuch_nummer=1, custom_ects=None, custom_ist_benotet=None, kategorie=None, zaehlt=None,
                 semester=None, fehlversuch_semester=None)
    return NS(**{**basis, **k})


def rechne(paare, regeln=None, **k):
    return werte_aus([e for _, e in paare], {m.id: m for m, _ in paare if m}, regeln or Regelwerk(), **k)


@pytest.mark.parametrize("datei", DATEIEN, ids=lambda d: d.stem)
def test_mitgelieferte_regelwerke_sind_gueltig(datei):
    assert Regelwerk.model_validate(json.loads(datei.read_text(encoding="utf-8"))).quellen


@pytest.mark.parametrize("kaputt", [
    {"bewertungg": {}},
    {"bewertung": {"noten": [5.0]}},
    {"sammelmodule": [{"modul": "X", "anzahl": 1, "ects_pro_fach": 2, "vorschlaege": [{"name": "A", "ects": 2, "kategorie": "?"}]}]},
    {"sammelmodule": [{"modul": "X", "anzahl": 1, "ects_pro_fach": 2, "kategorien": [{"key": "A", "name": {}, "mindestens": 2}]}]},
    {"meilensteine": [{"key": "a", "name": {}, "art": "BESTANDEN"}]},
    {"meilensteine": [{"key": "a", "name": {}, "art": "ZULASSUNG"}]},
])
def test_fehler_im_regelwerk_fallen_auf(kaputt):
    with pytest.raises(ValidationError):
        Regelwerk.model_validate(kaputt)


def test_ohne_eintrag_gelten_standardwerte():
    assert regelwerk_von(None) == regelwerk_von(NS(regelwerk=None)) == Regelwerk()


@pytest.mark.parametrize("rundung,stellen,erwartet", [
    ("ABSCHNEIDEN", 1, "1.8"), ("RUNDEN", 1, "1.9"), ("ABSCHNEIDEN", 2, "1.86"), ("RUNDEN", 2, "1.87"),
])
def test_rundung(rundung, stellen, erwartet):
    assert kuerze_note(Decimal("1.868"), Bewertung(rundung=rundung, nachkommastellen=stellen)) == Decimal(erwartet)


@pytest.mark.parametrize("basis,erwartet", [("GEWICHT", 1.5), ("ECTS", 3.0), ("ECTS_X_GEWICHT", 2.0)])
def test_gewichtungsarten(basis, erwartet):
    a, b = modul(ects=5, gewichtung=5), modul(ects=10, gewichtung=1)
    # GEWICHT: (1*5+4*1)/6 | ECTS: (1*5+4*10)/15 | beides: (1*25+4*10)/35
    regeln = Regelwerk(bewertung=Bewertung(gewichtung=basis))
    assert rechne([(a, eintrag(a, 1.0)), (b, eintrag(b, 4.0))], regeln).note == {1.5: 1.5, 3.0: 3.0, 2.0: 1.8}[erwartet]


def test_keine_gleitkommafehler_beim_abschneiden():
    # 2.3 darf nicht zu 2.2 werden, weil 2.3 binär knapp darunter liegt
    m = [modul(gewichtung=0.1) for _ in range(3)]
    assert rechne([(x, eintrag(x, 2.3)) for x in m]).note == 2.3


def test_unbenotet_und_gewicht_null_zaehlen_nicht_in_die_note():
    a, b, c = modul(), modul(benotet=False), modul(gewichtung=0)
    r = rechne([(a, eintrag(a, 2.0)), (b, eintrag(b, 5.0)), (c, eintrag(c, 4.0))])
    assert (r.note, r.ects) == (2.0, 18)


def test_ohne_noten_keine_gesamtnote():
    m = modul()
    r = rechne([(m, eintrag(m, status=S.PLANNED))])
    assert (r.note, r.praedikat, r.offen) == (None, None, 1)


def test_modul_aus_anderer_po_zaehlt_nicht():
    m = modul()
    r = rechne([(m, eintrag(m, 1.0))], exam_regulation_id="neue-po")
    assert (r.ects, r.zusatz_ects, r.note) == (0, 6, None)


@pytest.mark.parametrize("zaehlen,ects,zusatz", [(True, 4, 0), (False, 0, 4)])
def test_zusatzmodule(zaehlen, ects, zusatz):
    r = rechne([(None, eintrag(custom_ects=4, note=1.0))], Regelwerk(zusatzmodule_zaehlen=zaehlen))
    assert (r.ects, r.zusatz_ects, r.note) == (ects, zusatz, None)


def test_ohne_wahlpflichtregel_zaehlen_alle():
    m = [modul(typ=ModulTyp.WAHLPFLICHT) for _ in range(4)]
    assert rechne([(x, eintrag(x, 2.0)) for x in m]).ects == 24


def test_sammelmodul_zaehlt_anteilig_und_benotet_erst_komplett():
    m = modul(ects=6)
    faecher = [eintrag(parent_module_id=m.id, custom_ects=3, note=2.0) for _ in range(2)]
    assert werte_aus([eintrag(m, status=S.PLANNED), *faecher[:1]], {m.id: m}, Regelwerk()).ects == 3
    assert werte_aus([eintrag(m, status=S.PLANNED), *faecher], {m.id: m}, Regelwerk()).ects == 6


def test_meilenstein_mit_fehlendem_modul_wird_ausgelassen():
    regeln = Regelwerk.model_validate({"meilensteine": [{"key": "x", "name": {}, "art": "ZULASSUNG", "module": ["WEG"]}]})
    assert werte_meilensteine_aus(regeln, [], [], set(), 0) == []
