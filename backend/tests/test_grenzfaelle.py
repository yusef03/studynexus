"""Grenzfälle, die erst Mutation Testing gezeigt hat.

Bei 100 % Coverage blieben eingebaute Fehler im Rechenkern unbemerkt. Jeder Test hier
schließt eine solche Lücke. Messung und Vorgehen: docs/testing.md
"""
import uuid
from types import SimpleNamespace as NS

import pytest

from app.core.semester import Semester
from app.models.module import ModulTyp
from app.models.module_prerequisite import PrerequisiteType as Art
from app.models.student_module import StudiengangStatus as S
from app.schemas.regelwerk import Regelwerk
from app.services.planung import plane
from app.services.study_rules import pflichtmodule_je_semester, voraussetzung_erfuellt, werte_aus, werte_meilensteine_aus
from tests.test_regelwerk import eintrag, modul

WP = ModulTyp.WAHLPFLICHT


def werte(module, eintraege, **regeln):
    return werte_aus(eintraege, {m.id: m for m in module}, Regelwerk.model_validate(regeln))


# ── Bewertung ─────────────────────────────────────────────────────────────────

@pytest.mark.parametrize("versuch,erwartet", [(3, False), (4, True)])
def test_endgueltig_nicht_bestanden_folgt_dem_modul_oder_der_po(versuch, erwartet):
    normal, streng, sm = modul(), modul(max_versuche=2), dict(status=S.FAILED, note=5.0, versuch_nummer=versuch)
    a, b, eigenes = eintrag(normal, **sm), eintrag(streng, **sm), eintrag(custom_ects=3, **sm)
    r = werte([normal, streng], [a, b, eigenes], versuche={"standard": 3}).ergebnisse
    assert [r[x.id].endgueltig_nicht_bestanden for x in (a, b, eigenes)] == [erwartet, True, erwartet]


def test_benotete_wahlpflicht_geht_vor_unbenoteter():
    a, b = modul(typ=WP), modul(typ=WP)
    ohne, mit = eintrag(a), eintrag(b, 3.0)
    r = werte([a, b], [ohne, mit], wahlpflicht={"anzahl": 1})
    assert (r.ergebnisse[mit.id].zaehlt, r.ergebnisse[ohne.id].zaehlt, r.note) == (True, False, 3.0)


def test_gleichstand_haengt_nicht_von_der_reihenfolge_ab():
    a, b = modul(typ=WP, ects=6), modul(typ=WP, ects=8)
    sms = [eintrag(a, 2.0), eintrag(b, 2.0)]
    regeln = {"wahlpflicht": {"anzahl": 1}}
    assert werte([a, b], sms, **regeln).ects == werte([a, b], sms[::-1], **regeln).ects


def test_eigene_faecher_ohne_note_oder_punkte():
    faecher = [eintrag(custom_ects=3, note=2.0, custom_ist_benotet=x) for x in (None, True, False)]
    ohne_ects = eintrag(note=1.0)
    r = werte([], [*faecher, ohne_ects])
    assert [r.ergebnisse[f.id].note for f in faecher] == [2.0, 2.0, None]
    assert r.zusatz_ects == 9


def test_zaehler_fuer_bestanden_nicht_bestanden_und_offen():
    m = [modul() for _ in range(9)]
    stand = [S.PASSED] * 2 + [S.FAILED] * 3 + [S.PLANNED] * 4
    r = werte(m, [eintrag(x, status=s) for x, s in zip(m, stand)])
    assert (r.bestanden, r.nicht_bestanden, r.offen) == (2, 3, 4)


@pytest.mark.parametrize("note,praedikat,auszeichnung", [(1.2, "sehr gut", True), (1.3, "sehr gut", False), (1.5, "sehr gut", False), (1.6, "gut", False)])
def test_praedikat_genau_an_der_grenze(note, praedikat, auszeichnung):
    m = modul(gewichtung=1.0)
    bewertung = {"gewichtung": "GEWICHT", "auszeichnung_bis": 1.2,
                 "praedikate": [{"bis": 1.5, "name": {"de": "sehr gut"}}, {"bis": 2.5, "name": {"de": "gut"}}]}
    r = werte([m], [eintrag(m, note)], bewertung=bewertung)
    assert (r.note, r.praedikat, r.auszeichnung) == (note, {"de": praedikat}, auszeichnung)


# ── Sammelmodule ──────────────────────────────────────────────────────────────

SAMMEL = {"modul": "SAM", "anzahl": 3, "ects_pro_fach": 2, "kategorien": [
    {"key": "BWL", "name": {}, "mindestens": 1}, {"key": "RECHT", "name": {}, "mindestens": 1}]}


def sammelmodul(*faecher, ects=6, regel=SAMMEL, vorher=()):
    m = modul("SAM", ects=ects)
    kopf = eintrag(m, status=S.PLANNED)
    sms = [eintrag(parent_module_id=m.id, **{"custom_ects": 2, **f}) for f in faecher]
    r = werte([m, *(x for x, _ in vorher)], [*(e for _, e in vorher), kopf, *sms], sammelmodule=[regel] if regel else [])
    return r, r.ergebnisse[kopf.id]


def test_jede_pflichtkategorie_wird_belegt():
    r, kopf = sammelmodul({"note": 4.0, "kategorie": "BWL"}, {"note": 3.0, "kategorie": "RECHT"}, {"note": 1.0}, {"note": 1.0})
    # Ein BWL-, ein Rechtsfach und das beste übrige: (4,0 + 3,0 + 1,0) / 3 = 2,6
    assert (kopf.status, kopf.note, kopf.faecher_bestanden, kopf.fehlende_kategorien) == (S.PASSED, 2.6, 3, [])
    assert (r.ects, r.zusatz_ects) == (6, 2)


def test_ueber_die_pflicht_hinaus_zaehlt_die_beste_note():
    _, kopf = sammelmodul(
        {"note": 2.0, "kategorie": "BWL"}, {"note": 4.0, "kategorie": "BWL"}, {"note": 2.0, "kategorie": "RECHT"}, {"note": 1.0})
    assert kopf.note == 1.6


def test_ohne_regel_zaehlt_ein_sammelmodul_nach_punkten():
    assert (sammelmodul({"note": 2.0, "custom_ects": 6}, regel=None)[1].status) == S.PASSED
    r, kopf = sammelmodul({"note": 2.0, "custom_ects": None}, ects=1, regel=None)
    assert (kopf.status, kopf.note, r.ects) == (S.PLANNED, None, 0)


def test_unbenotete_faecher_aendern_die_modulnote_nicht():
    _, kopf = sammelmodul({"note": 2.0, "custom_ist_benotet": True}, {"note": None}, {"note": 4.0, "custom_ist_benotet": False}, regel=None)
    assert kopf.note == 2.0


def test_teilpunkte_kommen_zu_den_bisherigen_dazu():
    m = modul(ects=5)
    r, _ = sammelmodul({"note": 2.0}, vorher=[(m, eintrag(m, 2.0))])
    assert r.ects == 7


def test_zwei_sammelmodule_kommen_sich_nicht_in_die_quere():
    a, b = modul("A", ects=2), modul("B", ects=2)
    faecher = [eintrag(parent_module_id=m.id, custom_ects=2, note=2.0) for m in (a, b)]
    r = werte([a, b], [eintrag(a, status=S.PLANNED), eintrag(b, status=S.PLANNED), *faecher])
    assert all(r.ergebnisse[f.id].zaehlt for f in faecher) and (r.ects, r.zusatz_ects) == (4, 0)


def test_ueberzaehlige_faecher_sind_zusatzpunkte():
    regel = {"modul": "SAM", "anzahl": 1, "ects_pro_fach": 2}
    r, _ = sammelmodul({"note": 1.0}, {"note": 2.0}, {"note": 3.0}, {"note": 3.0, "custom_ects": None}, ects=2, regel=regel)
    assert (r.ects, r.zusatz_ects) == (2, 4)


# ── Voraussetzungen und Meilensteine ──────────────────────────────────────────

def bedingung(m, **k):
    art = Art.SEMESTER_COMPLETE if "required_semesters" in k else Art.ECTS_THRESHOLD if "minimum_ects" in k else Art.MODULE
    return NS(**{"module_id": m.id, "prerequisite_type": art, "required_semesters": None, "minimum_ects": None, "required_module_id": None, **k})


@pytest.mark.parametrize("ects,erfuellt", [(89, False), (90, True)])
def test_ects_schwelle_ist_genau_erreicht(ects, erfuellt):
    assert voraussetzung_erfuellt(bedingung(modul(), minimum_ects=90), {}, set(), ects) is erfuellt


def test_nur_pflichtmodule_mit_semester_gehoeren_zum_semester():
    m = modul()
    assert pflichtmodule_je_semester([m, modul(typ=WP), modul(semester_empfehlung=None)]) == {1: {m.id}}


def test_meilensteine_sammeln_alle_bedingungen():
    m = modul("PRAXIS")
    regeln = Regelwerk.model_validate({"meilensteine": [
        {"key": key, "name": {}, "art": "ZULASSUNG", "module": [k]} for key, k in (("weg", "WEG"), ("praxis", "PRAXIS"))]})
    bedingungen = [bedingung(m, required_semesters="1,2"), bedingung(m, required_semesters="3"), bedingung(m, minimum_ects=90)]
    [ms] = werte_meilensteine_aus(regeln, [m], bedingungen, set(), 90)
    assert (ms["key"], ms["semester"], ms["mindest_ects"], ms["erfuellt"]) == ("praxis", [1, 2, 3], 90, False)


# ── Planer ────────────────────────────────────────────────────────────────────

def plan(module, sms, tempo=30, aktuell="2026W", start="2026W", bedingungen=(), katalog=None, **regeln):
    r, nach_id = Regelwerk.model_validate(regeln), {m.id: m for m in module}
    return plane(NS(
        user_program=NS(start_semester=start, ects_pro_semester=tempo), regeln=r, katalog=katalog or module, student_modules=sms,
        modules_by_id=nach_id, voraussetzungen=list(bedingungen), auswertung=werte_aus(sms, nach_id, r),
    ), Semester.lies(aktuell))


def wann(p, *sms):
    codes = [(e.semester.code if e.semester else None) for e in (p.eintrag(sm.id) for sm in sms)]
    return codes[0] if len(codes) == 1 else codes


def offen(m=None, **k):
    return eintrag(m, status=S.PLANNED, **k)


def durchgefallen(m=None, **k):
    return eintrag(m, 5.0, **{"status": S.FAILED, "versuch_nummer": 2, "fehlversuch_semester": "2026S", **k})


def test_naechstes_semester_wartet_bis_die_haelfte_begonnen_ist():
    a, b, c = modul("A", ects=5), modul("B", ects=6), modul("C", semester_empfehlung=2)
    winter = {"planung": {"studienbeginn": "WINTER"}}
    # Sommer: B gibt es erst wieder im Winter. 5 von 11 ECTS sind zu wenig, um C vorzuziehen.
    sms = [eintrag(a, 2.0), offen(b), offen(c)]
    assert wann(plan([a, b, c], sms, aktuell="2027S", **winter), *sms[1:]) == ["2027W", "2028S"]
    a.ects = 6
    assert wann(plan([a, b, c], sms, aktuell="2027S", **winter), *sms[1:]) == ["2027W", "2027S"]


def test_folgesemester_startet_nicht_gleichzeitig():
    a, b = modul("A"), modul("B", semester_empfehlung=2)
    sms = [offen(a), offen(b)]
    p = plan([a, b], sms)
    assert wann(p, *sms) == ["2026W", "2027S"]
    assert all(p.eintrag(sm.id).automatisch for sm in sms)


def test_voraussetzung_muss_vorher_bestanden_sein():
    a, b = modul("A"), modul("B")
    braucht_a = [bedingung(b, required_module_id=a.id)]
    for semester, hinweise in (("2027W", ["VORAUSSETZUNG"]), ("2027S", [])):
        sms = [offen(a, semester=semester), offen(b, semester="2027W")]
        assert plan([a, b], sms, bedingungen=braucht_a).eintrag(sms[1].id).hinweise == hinweise


def test_faecher_liegen_wo_die_po_das_sammelmodul_vorsieht():
    m = modul("SAM", semester_empfehlung=3)
    sms = [offen(m), offen(parent_module_id=m.id, custom_ects=2), offen(parent_module_id=m.id)]
    p = plan([m], sms, planung={"studienbeginn": "WINTER"}, start="2026S", aktuell="2027S")
    assert wann(p, *sms) == ["2027W", "2027W", "2027W"]
    # Fächer ohne Punkte nehmen dem Sammelmodul nichts weg
    assert [p.eintrag(sm.id).ects for sm in sms] == [4, 2, 0]


def test_abgedecktes_sammelmodul_wird_nicht_selbst_geplant():
    m = modul("SAM", ects=2)
    kopf, fach = offen(m), offen(parent_module_id=m.id, custom_ects=2, semester="2027W")
    p = plan([m], [kopf, fach])
    assert (wann(p, kopf), p.eintrag(kopf.id).automatisch) == ("2027W", False)


def test_sammelmodul_ohne_platz_wenn_ein_fach_keinen_hat():
    m = modul("SAM", ects=4)
    kopf, fertig, zu = offen(m), eintrag(note=2.0, parent_module_id=m.id, custom_ects=2), offen(parent_module_id=m.id, custom_ects=2)
    p = plan([m], [kopf, fertig, zu], bedingungen=[bedingung(m, minimum_ects=999)])
    assert wann(p, zu, kopf) == [None, None] and p.abschluss is None


def test_bestandenes_ohne_modul_liegt_im_ersten_semester():
    sm = eintrag(note=2.0, custom_ects=3)
    assert wann(plan([], [sm], start="2024W"), sm) == "2024W"


def test_offene_wahlpflicht_nimmt_das_frueheste_und_kleinste_modul():
    spaet, frueh, gross = modul("A", 6, typ=WP, semester_empfehlung=5), modul("C", 8, typ=WP, semester_empfehlung=4), modul("B", 9, typ=WP, semester_empfehlung=4)
    gleich = modul("D", 8, typ=WP, semester_empfehlung=4)
    p = plan([gleich, spaet, gross, frueh], [], wahlpflicht={"anzahl": 2})
    assert [(e.module.kuerzel, e.ects) for e in p.eintraege] == [("C", 8), ("C", 8)]
    p = plan([spaet, gross, frueh], [], wahlpflicht={"anzahl": 1})
    assert [(e.module.kuerzel, e.ects) for e in p.eintraege] == [("C", 8)]


def test_gewaehlte_wahlpflicht_ersetzt_genau_einen_platz():
    a, b = modul("A", typ=WP), modul("B", typ=WP)

    def plaetze(sm):
        return sum(e.offene_wahl for e in plan([a, b], [sm], wahlpflicht={"anzahl": 2}).eintraege)
    assert plaetze(offen(a)) == plaetze(offen(a, zaehlt=True)) == 1
    assert plaetze(offen(a, zaehlt=False)) == 2
    a.max_versuche = 1  # endgültig nicht bestanden: Ein anderes Modul muss her
    assert plaetze(durchgefallen(a)) == 2


def test_endgueltig_nicht_bestandenes_wird_nicht_neu_geplant():
    m, sam = modul("A", max_versuche=1), modul("SAM", max_versuche=9)
    pflicht = durchgefallen(m)
    p = plan([m], [pflicht])
    assert (wann(p, pflicht), p.eintrag(pflicht.id).automatisch, p.abschluss) == ("2026W", False, None)
    fach = durchgefallen(parent_module_id=sam.id, custom_ects=2, versuch_nummer=4)
    assert plan([sam], [offen(sam), fach]).eintrag(fach.id).automatisch is False


def test_vergangene_ergebnisse_bekommen_keine_hinweise():
    m = modul("A", max_versuche=1)
    sm = durchgefallen(m, semester="2026S")
    p = plan([m], [sm], start="2025W", planung={"studienbeginn": "WINTER", "wiederholung_jedes_semester": False})
    assert p.eintrag(sm.id).hinweise == []


def test_angemeldet_ohne_semester_ist_jetzt():
    m = modul()
    sm = eintrag(m, status=S.REGISTERED)
    p = plan([m], [sm])
    assert (wann(p, sm), p.eintrag(sm.id).automatisch) == ("2026W", False)


def test_gerade_durchgefallen_rueckt_ein_semester_weiter():
    m = modul()
    sm = durchgefallen(m, semester="2026W", fehlversuch_semester="2026W")
    assert wann(plan([m], [sm]), sm) == "2027S"


def test_ferner_wunsch_blockiert_das_laufende_semester_nicht():
    a, b = modul("A"), modul("B")
    sms = [offen(a, semester="2028W"), offen(b)]
    assert wann(plan([a, b], sms), *sms) == ["2028W", "2026W"]


def test_wiederholungen_zuerst_dann_nach_kuerzel():
    a, b, alt = modul("A"), modul("B"), modul("Z", semester_empfehlung=3)
    for ids in ((1, 2), (2, 1)):  # Das Kürzel entscheidet, nicht die zufällige ID
        sms = {m.kuerzel: offen(m, id=uuid.UUID(int=i)) for m, i in zip((b, a), ids)} | {"Z": durchgefallen(alt)}
        p = plan([a, b, alt], list(sms.values()), tempo=6)
        assert wann(p, sms["Z"], sms["A"], sms["B"]) == ["2026W", "2027S", "2027W"]


def test_gleiche_faecher_behalten_ihren_platz():
    m = modul("SAM", ects=12)
    faecher = [offen(parent_module_id=m.id, custom_ects=6) for _ in range(2)]
    # Die Datenbank liefert die Zeilen in beliebiger Reihenfolge, der Plan darf davon nicht springen
    hin, her = (wann(plan([m], [offen(m), *f], tempo=6), *faecher) for f in (faecher, faecher[::-1]))
    assert hin == her and set(hin) == {"2026W", "2027S"}


def test_zu_grosses_modul_bekommt_ein_eigenes_semester():
    a, b = modul("A", ects=6), modul("B", ects=12)
    sms = [offen(a), offen(b)]
    assert wann(plan([a, b], sms, tempo=6), *sms) == ["2026W", "2027S"]


def test_frist_schliesst_ihr_letztes_semester_ein():
    m = modul()
    for semester, hinweise in (("2027S", []), ("2027W", ["FRIST"])):
        sm = durchgefallen(m, semester=semester)
        assert plan([m], [sm], versuche={"wiederholungsfrist_monate": 13}).eintrag(sm.id).hinweise == hinweise


def test_abschluss_richtet_sich_nur_nach_dem_was_noetig_ist():
    p1, a, b = modul("P"), modul("A", typ=WP), modul("B", typ=WP)
    pflicht = eintrag(p1, 2.0, semester="2026W")

    def abschluss(*sms, **k):
        ende = plan([p1, a, b], [pflicht, *sms], start="2025W", aktuell="2028S", wahlpflicht={"anzahl": 1}, **k).abschluss
        return ende.code
    assert abschluss(eintrag(a, 1.0, semester="2027W")) == "2027W"
    # Das zweite Wahlpflichtmodul ist freiwillig und verlängert nichts
    assert abschluss(eintrag(a, 1.0, semester="2027S"), eintrag(b, 3.0, semester="2027W")) == "2027S"
    assert abschluss(offen(a, semester="2029S")) == "2029S"
