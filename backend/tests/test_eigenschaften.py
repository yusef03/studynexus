"""Eigenschaften, die für jeden denkbaren Studienverlauf gelten müssen.

Beispieltests prüfen nur Fälle, an die jemand gedacht hat. Hier erzeugt Hypothesis
zufällige Verläufe mit dem echten Modulkatalog, und die Regeln müssen trotzdem halten.
"""
import uuid
from decimal import ROUND_DOWN, Decimal
from pathlib import Path
from types import SimpleNamespace as NS

import pytest
from hypothesis import HealthCheck, Phase, assume, given, settings
from hypothesis import strategies as st

from app.core.semester import Semester
from app.models.exam_regulation import ExamRegulation
from app.models.module import ModulTyp, Module
from app.models.module_prerequisite import ModulePrerequisite
from app.models.student_module import StudiengangStatus as S
from app.schemas.regelwerk import regelwerk_von
from app.services.planung import plane
from app.services.study_rules import werte_aus

START, AKTUELL = Semester.lies("2024W"), Semester.lies("2026W")
NOTEN = [1.0, 1.3, 1.7, 2.0, 2.3, 2.7, 3.0, 3.3, 3.7, 4.0]
# Beim Mutation Testing reicht der erste Fund, das Beispiel muss nicht verkleinert werden
PHASEN = [Phase.generate] if "mutants" in Path(__file__).parts else list(Phase)
zufall = settings(
    max_examples=100, deadline=None, derandomize=True, database=None, phases=PHASEN,
    suppress_health_check=[HealthCheck.function_scoped_fixture],
)


@pytest.fixture
def po(pg):
    er = pg.query(ExamRegulation).join(Module).filter(Module.kuerzel == "BIN-100").one()
    katalog = pg.query(Module).filter_by(exam_regulation_id=er.id).order_by(Module.kuerzel).all()
    voraussetzungen = pg.query(ModulePrerequisite).filter(ModulePrerequisite.module_id.in_([m.id for m in katalog])).all()
    return NS(id=er.id, regeln=regelwerk_von(er), katalog=katalog, module={m.id: m for m in katalog}, voraussetzungen=voraussetzungen)


@st.composite
def verlaeufe(draw, po):
    """Alle Pflichtmodule, zufällige Wahlpflicht und ergänzende Fächer, in beliebigem Zustand."""
    sms = []

    def neu(**k):
        status = draw(st.sampled_from([S.PLANNED, S.REGISTERED, S.PASSED, S.PASSED, S.FAILED]))
        versuch = draw(st.integers(1, 2)) + (status == S.FAILED)
        basis = dict(
            id=uuid.UUID(int=draw(st.integers(0, 2**64)) << 32 | len(sms)), module_id=None, parent_module_id=None, status=status,
            note=draw(st.sampled_from(NOTEN)) if status == S.PASSED else 5.0 if status == S.FAILED else None,
            versuch_nummer=versuch, custom_ects=None, custom_ist_benotet=None, kategorie=None, zaehlt=None,
            semester=draw(st.none() | st.integers(0, 8).map(lambda i: (START + i).code)),
            fehlversuch_semester=(START + draw(st.integers(0, 4))).code if versuch > 1 else None,
        )
        sms.append(NS(**{**basis, **k}))

    for m in po.katalog:
        regel = po.regeln.sammelmodul(m.kuerzel)
        if regel:
            neu(module_id=m.id, status=S.PLANNED, note=None, versuch_nummer=1, fehlversuch_semester=None)
            for _ in range(draw(st.integers(0, 4))):
                neu(parent_module_id=m.id, custom_ects=regel.ects_pro_fach, kategorie=draw(st.sampled_from([None, "BWL"])))
        elif m.modul_typ == ModulTyp.PFLICHT or draw(st.integers(0, 3)) == 0:
            neu(module_id=m.id)
    return sms


def rechne(po, sms):
    return werte_aus(sms, po.module, po.regeln, po.id)


def plan_fuer(po, sms, tempo=30):
    return plane(NS(
        user_program=NS(start_semester=START.code, ects_pro_semester=tempo), regeln=po.regeln, katalog=po.katalog, student_modules=sms,
        modules_by_id=po.module, voraussetzungen=po.voraussetzungen, auswertung=rechne(po, sms),
    ), AKTUELL)


@zufall
@given(data=st.data())
def test_reihenfolge_ist_egal(po, data):
    sms = data.draw(verlaeufe(po))
    gemischt = data.draw(st.permutations(sms))
    a, b = rechne(po, sms), rechne(po, gemischt)
    assert (a.ects, a.zusatz_ects, a.note, a.note_genau, a.praedikat) == (b.ects, b.zusatz_ects, b.note, b.note_genau, b.praedikat)
    p, q = plan_fuer(po, sms), plan_fuer(po, gemischt)
    assert p.abschluss == q.abschluss
    assert {e.sm.id: e.semester for e in p.eintraege if e.sm} == {e.sm.id: e.semester for e in q.eintraege if e.sm}


@zufall
@given(data=st.data())
def test_bestandenes_zaehlt_sofort(po, data):
    sms = data.draw(verlaeufe(po))
    vorher = rechne(po, sms)
    mit_faechern = {sm.parent_module_id for sm in sms}
    offen = [sm for sm in sms if sm.status != S.PASSED and sm.module_id not in mit_faechern - {None}]
    assume(offen)
    sm = data.draw(st.sampled_from(offen))
    sm.status, sm.note = S.PASSED, 4.0
    nachher = rechne(po, sms)
    assert vorher.ects <= nachher.ects <= 180
    assert nachher.ects + nachher.zusatz_ects > vorher.ects + vorher.zusatz_ects


@zufall
@given(data=st.data())
def test_note_gegen_zweite_berechnung(po, data):
    """Dieselbe Regel (§ 24 ATPO) noch einmal, bewusst anders geschrieben als im Rechenkern."""
    sms = data.draw(verlaeufe(po))
    regel = next(r for r in po.regeln.sammelmodule)
    pflicht, wahl, faecher = [], [], []
    for sm in (sm for sm in sms if sm.status == S.PASSED):
        m = po.module.get(sm.module_id)
        if m is None:
            faecher.append(sm)
        elif m.modul_typ == ModulTyp.WAHLPFLICHT:
            wahl.append((sm.note, sm.id.int, m))
        elif m.ist_benotet:
            pflicht.append((Decimal(str(sm.note)), m))
    pflicht += [(Decimal(str(n)), m) for n, _, m in sorted(wahl, key=lambda x: x[:2])[: po.regeln.wahlpflicht.anzahl] if m.ist_benotet]
    bwl = sorted(f.note for f in faecher if f.kategorie == "BWL")
    if bwl and len(faecher) >= regel.anzahl:
        rest = sorted(bwl[1:] + [f.note for f in faecher if f.kategorie != "BWL"])
        gewertet = [Decimal(str(n)) for n in [bwl[0], *rest[: regel.anzahl - 1]]]
        sammel = next(m for m in po.katalog if m.kuerzel == regel.modul)
        pflicht.append(((sum(gewertet) / regel.anzahl).quantize(Decimal("0.1"), ROUND_DOWN), sammel))
    summe = sum(Decimal(str(m.gewichtung)) for _, m in pflicht)
    note = rechne(po, sms).note
    if not summe:
        assert note is None
    else:
        schnitt = sum(n * Decimal(str(m.gewichtung)) for n, m in pflicht) / summe
        assert note == float(schnitt.quantize(Decimal("0.1"), ROUND_DOWN))


@zufall
@given(data=st.data(), tempo=st.sampled_from([12, 18, 30, 34]))
def test_der_planer_haelt_sich_an_die_pruefungsordnung(po, data, tempo):
    sms = data.draw(verlaeufe(po))
    plan = plan_fuer(po, sms, tempo)
    # Nichts geht verloren, nichts steht doppelt
    assert sorted(str(e.sm.id) for e in plan.eintraege if e.sm) == sorted(str(sm.id) for sm in sms)
    von_allein = [e for e in plan.eintraege if e.automatisch and e.semester]
    for e in von_allein:
        # Nie in die Vergangenheit, nie gegen Zulassung oder Angebot
        assert e.semester >= AKTUELL
        assert not {"VORAUSSETZUNG", "ANGEBOT"} & set(e.hinweise)
    for semester in {e.semester for e in von_allein}:
        # Nie mehr als das gewählte Tempo, außer ein einzelnes Modul ist schon größer
        belegt = [e.ects for e in plan.eintraege if e.semester == semester]
        assert sum(belegt) <= tempo or len(belegt) == 1


@zufall
@given(data=st.data())
def test_eigene_wuensche_bleiben_stehen(po, data):
    sms = data.draw(verlaeufe(po))
    plan = plan_fuer(po, sms)
    mit_faechern = {sm.parent_module_id for sm in sms} - {None}  # deren Platz ergibt sich aus den Fächern
    for sm in sms:
        if sm.status == S.PLANNED and sm.semester and Semester.lies(sm.semester) > AKTUELL and sm.module_id not in mit_faechern:
            assert plan.eintrag(sm.id).semester == Semester.lies(sm.semester)
