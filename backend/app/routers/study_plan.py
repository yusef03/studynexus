from collections import defaultdict
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core import semester as zeit
from app.core.dependencies import get_current_user
from app.core.semester import Semester
from app.database import get_db
from app.models.exam_regulation import ExamRegulation
from app.models.module import ModulTyp, Module
from app.models.program import Program
from app.models.student_module import StudentModule, StudiengangStatus
from app.models.user import User
from app.models.user_program import UserProgram
from app.schemas.regelwerk import Regelwerk, regelwerk_von
from app.schemas.study_plan import (
    AddModuleRequest,
    ExamRegulationResponse,
    ModuleResponse,
    PlanEintrag,
    PlanResponse,
    PlanSemester,
    ProgramResponse,
    SelectProgramRequest,
    StudentModuleResponse,
    StudentModulesBySemester,
    UpdateModuleRequest,
    UserProgramResponse,
)
from app.services.study_context import Studienkontext, ergaenze_pflichtmodule, lade_kontext
from app.services.study_rules import (
    ModulErgebnis,
    ist_endgueltig_nicht_bestanden,
    max_versuche,
    pflichtmodule_je_semester,
    voraussetzung_erfuellt,
)

router = APIRouter(prefix="/me", tags=["study-plan"])


# ── Program selection ─────────────────────────────────────────────────────────

@router.post("/program", response_model=UserProgramResponse, status_code=status.HTTP_201_CREATED)
def select_program(
    payload: SelectProgramRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if db.query(UserProgram).filter(UserProgram.user_id == current_user.id).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Program already selected. Use PUT to change.",
        )
    exam_reg = _waehlbare_po(db, payload.exam_regulation_id)

    user_program = UserProgram(
        user_id=current_user.id,
        exam_regulation_id=exam_reg.id,
        start_semester=payload.start_semester,
        ects_pro_semester=payload.ects_pro_semester,
    )
    db.add(user_program)
    ergaenze_pflichtmodule(db, current_user.id, exam_reg.id)
    db.commit()
    db.refresh(user_program)
    return _build_user_program_response(db, user_program, exam_reg)


@router.get("/program", response_model=UserProgramResponse)
def get_my_program(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    user_program = _mein_studiengang(db, current_user.id, status.HTTP_404_NOT_FOUND, "No program selected")
    # Übernimmt Pflichtmodule, die nachträglich in den Katalog gekommen sind
    ergaenze_pflichtmodule(db, current_user.id, user_program.exam_regulation_id)
    db.commit()
    return _build_user_program_response(db, user_program, db.get(ExamRegulation, user_program.exam_regulation_id))


@router.put("/program", response_model=UserProgramResponse)
def update_my_program(
    payload: SelectProgramRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    user_program = _mein_studiengang(
        db, current_user.id, status.HTTP_404_NOT_FOUND, "No program selected. Use POST first."
    )
    exam_reg = _waehlbare_po(db, payload.exam_regulation_id)

    if exam_reg.id != user_program.exam_regulation_id:
        _raeume_alten_plan_auf(db, current_user.id, exam_reg)
    user_program.exam_regulation_id = exam_reg.id
    user_program.start_semester = payload.start_semester
    user_program.ects_pro_semester = payload.ects_pro_semester
    ergaenze_pflichtmodule(db, current_user.id, exam_reg.id)
    db.commit()
    db.refresh(user_program)
    return _build_user_program_response(db, user_program, exam_reg)


# ── Modules ───────────────────────────────────────────────────────────────────

@router.get("/modules", response_model=List[StudentModulesBySemester])
def get_my_modules(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    k = lade_kontext(db, current_user.id)
    je_semester = pflichtmodule_je_semester(k.katalog)
    voraussetzungen: dict = defaultdict(list)
    for p in k.voraussetzungen:
        voraussetzungen[p.module_id].append(p)

    grouped: dict = defaultdict(list)
    for sm in k.student_modules:
        module = k.modules_by_id.get(sm.module_id)
        platz = k.plan.eintrag(sm.id) if k.plan else None
        erfuellt = all(
            voraussetzung_erfuellt(p, je_semester, k.auswertung.bestandene_module, k.auswertung.ects)
            for p in voraussetzungen[sm.module_id]
        )
        antwort = _build_sm_response(sm, module, k.regeln, erfuellt, k.auswertung.ergebnisse[sm.id])
        if platz:
            antwort.geplant_fuer = platz.semester.code if platz.semester else None
            antwort.hinweise = platz.hinweise
            antwort.wiederholen_bis = platz.frist.code if platz.frist else None
            antwort.verbesserung_moeglich = _verbesserung_moeglich(antwort, k)
        grouped[platz.semester if platz else None].append(antwort)
    return [
        StudentModulesBySemester(
            semester=sem.code if sem else None, fachsemester=k.plan.fachsemester(sem) if sem else None,
            modules=sorted(mods, key=_modul_sortierung),
        )
        for sem, mods in sorted(grouped.items(), key=lambda g: (g[0] is None, g[0] or k.aktuelles_semester))
    ]


@router.get("/plan", response_model=PlanResponse)
def get_plan(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Studienverlauf vom ersten Semester bis zum voraussichtlichen Abschluss."""
    k = lade_kontext(db, current_user.id)
    if not k.plan:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No program selected")
    plan = k.plan
    belegt = [e.semester for e in plan.eintraege if e.semester]
    erstes = min([plan.start, *belegt])
    # Bis zur Regelstudienzeit immer alle Semester zeigen, damit man dorthin schieben kann
    letztes = max([plan.start + (k.program.regelstudienzeit - 1), plan.aktuell + 1, *belegt])
    spalten = [erstes + i for i in range(letztes - erstes + 1)]
    return PlanResponse(
        aktuelles_semester=plan.aktuell.code,
        start_semester=plan.start.code,
        ects_pro_semester=plan.ects_pro_semester,
        regelstudienzeit=k.program.regelstudienzeit,
        abschluss_semester=plan.abschluss.code if plan.abschluss else None,
        abschluss_fachsemester=plan.fachsemester(plan.abschluss) if plan.abschluss else None,
        semester=[
            PlanSemester(
                semester=sem.code, fachsemester=plan.fachsemester(sem),
                ects=sum(e.ects for e in plan.eintraege if e.semester == sem),
                eintraege=_plan_eintraege(k, sem),
            )
            for sem in spalten
        ],
        ohne_platz=_plan_eintraege(k, None),
    )


@router.post("/plan/zuruecksetzen", status_code=status.HTTP_204_NO_CONTENT)
def plan_zuruecksetzen(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Verwirft eigene Verschiebungen. Ergebnisse und Anmeldungen bleiben, wo sie sind."""
    db.query(StudentModule).filter(
        StudentModule.user_id == current_user.id,
        StudentModule.status.in_([StudiengangStatus.PLANNED, StudiengangStatus.FAILED]),
    ).update({StudentModule.semester: None}, synchronize_session=False)
    db.commit()


@router.post("/modules", response_model=StudentModuleResponse, status_code=status.HTTP_201_CREATED)
def add_module(
    payload: AddModuleRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    user_program = _mein_studiengang(db, current_user.id, status.HTTP_400_BAD_REQUEST, "Select a program first")
    exam_reg = db.get(ExamRegulation, user_program.exam_regulation_id)
    regeln = regelwerk_von(exam_reg)

    module, parent = None, None
    if payload.module_id:
        module = db.get(Module, payload.module_id)
        if not module or module.is_archived or module.exam_regulation_id != exam_reg.id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Module not found")
        if module.modul_typ == ModulTyp.PFLICHT:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only WAHLPFLICHT or ERGAENZEND modules can be added manually",
            )
        if db.query(StudentModule).filter(
            StudentModule.user_id == current_user.id, StudentModule.module_id == module.id
        ).first():
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Module already in your study plan")
    elif payload.parent_module_id:
        parent = db.get(Module, payload.parent_module_id)
        if not parent or parent.exam_regulation_id != exam_reg.id or not regeln.sammelmodul(parent.kuerzel):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sammelmodul nicht gefunden")
    _pruefe_kategorie(regeln, parent, payload.kategorie)

    sm = StudentModule(
        user_id=current_user.id,
        module_id=module.id if module else None,
        custom_name=payload.custom_name,
        custom_ects=payload.custom_ects,
        custom_ist_benotet=payload.custom_ist_benotet,
        semester=payload.semester,
        parent_module_id=parent.id if parent else None,
        kategorie=payload.kategorie,
        status=StudiengangStatus.PLANNED,
        versuch_nummer=1,
    )
    db.add(sm)
    db.commit()
    db.refresh(sm)
    return _build_sm_response(sm, module, regeln)


@router.put("/modules/{sm_id}", response_model=StudentModuleResponse)
def update_module(
    sm_id: UUID,
    payload: UpdateModuleRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    sm = _mein_modul(db, sm_id, current_user.id)
    module = db.get(Module, sm.module_id) if sm.module_id else None
    user_program = db.query(UserProgram).filter(UserProgram.user_id == current_user.id).first()
    regeln = regelwerk_von(db.get(ExamRegulation, user_program.exam_regulation_id) if user_program else None)
    gesetzt = payload.model_fields_set

    if "custom_ist_benotet" in gesetzt:
        sm.custom_ist_benotet = payload.custom_ist_benotet
    if "kategorie" in gesetzt:
        parent = db.get(Module, sm.parent_module_id) if sm.parent_module_id else None
        _pruefe_kategorie(regeln, parent, payload.kategorie)
        sm.kategorie = payload.kategorie
    if "zaehlt" in gesetzt:
        sm.zaehlt = payload.zaehlt
    if gesetzt & {"status", "note", "fehlversuche"}:
        _aendere_ergebnis(db, sm, module, payload, regeln)

    for feld in ("anmelde_datum", "pruefungs_datum", "pruefung_von", "pruefung_bis", "pruefung_ort", "pruefer",
                 "semester", "fehlversuch_semester"):
        if feld in gesetzt:
            setattr(sm, feld, getattr(payload, feld))
    _halte_semester_fest(sm, regeln)
    if sm.pruefung_bis and (not sm.pruefung_von or sm.pruefung_bis <= sm.pruefung_von):
        raise _unzulaessig("Die Prüfung muss nach ihrem Beginn enden.")

    db.commit()
    db.refresh(sm)
    return _build_sm_response(sm, module, regeln)


@router.delete("/modules/{sm_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_module(
    sm_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    sm = _mein_modul(db, sm_id, current_user.id)
    module = db.get(Module, sm.module_id) if sm.module_id else None
    if module and module.modul_typ == ModulTyp.PFLICHT:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Pflichtmodule können nicht entfernt werden.")
    if sm.status == StudiengangStatus.PASSED:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Cannot delete a passed module.")
    db.delete(sm)
    db.commit()
    return None


# ── Helpers ───────────────────────────────────────────────────────────────────

def _unzulaessig(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=detail)


def _mein_studiengang(db: Session, user_id, fehlercode: int, detail: str) -> UserProgram:
    user_program = db.query(UserProgram).filter(UserProgram.user_id == user_id).first()
    if not user_program:
        raise HTTPException(status_code=fehlercode, detail=detail)
    return user_program


def _mein_modul(db: Session, sm_id: UUID, user_id) -> StudentModule:
    sm = db.query(StudentModule).filter(StudentModule.id == sm_id, StudentModule.user_id == user_id).first()
    if not sm:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Module not found in your study plan")
    return sm


def _waehlbare_po(db: Session, exam_regulation_id: UUID) -> ExamRegulation:
    exam_reg = db.get(ExamRegulation, exam_regulation_id)
    if not exam_reg or exam_reg.is_archived:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Exam regulation not found")
    return exam_reg


def _pruefe_kategorie(regeln: Regelwerk, parent: Optional[Module], kategorie: Optional[str]) -> None:
    if kategorie is None:
        return
    sammelmodul = regeln.sammelmodul(parent.kuerzel) if parent else None
    if not sammelmodul or kategorie not in {k.key for k in sammelmodul.kategorien}:
        raise _unzulaessig(f"Unbekannte Kategorie: {kategorie}")


def _aendere_ergebnis(db: Session, sm: StudentModule, module: Optional[Module], payload, regeln: Regelwerk) -> None:
    """Status, Note und Fehlversuche ändern sich nur gemeinsam, damit sie immer zusammenpassen."""
    if module and db.query(StudentModule).filter(
        StudentModule.user_id == sm.user_id, StudentModule.parent_module_id == module.id
    ).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Status und Note ergeben sich aus den eingetragenen Fächern.",
        )

    bewertung = regeln.bewertung
    neuer_status = payload.status or sm.status
    benotet = module.ist_benotet if module else sm.custom_ist_benotet is not False
    erlaubt = max_versuche(module, regeln)

    if payload.note is not None:
        if not benotet:
            raise _unzulaessig("This module is not graded. Remove the note.")
        if neuer_status not in (StudiengangStatus.PASSED, StudiengangStatus.FAILED):
            raise _unzulaessig("Eine Note gibt es nur für bestandene oder nicht bestandene Module.")
        if payload.note not in bewertung.noten:
            stufen = ", ".join(f"{n:.1f}" for n in bewertung.noten)
            raise _unzulaessig(f"Ungültige Note {payload.note}. Zulässig: {stufen}")
        if neuer_status == StudiengangStatus.PASSED and payload.note > bewertung.bestanden_bis:
            raise _unzulaessig(f"Note {payload.note} counts as failed. Use status FAILED instead.")
        if neuer_status == StudiengangStatus.FAILED and payload.note <= bewertung.bestanden_bis:
            raise _unzulaessig(f"Note {payload.note} ist eine Bestehensnote.")

    fehlversuche = sm.versuch_nummer - 1
    if payload.fehlversuche is not None:
        fehlversuche = payload.fehlversuche
        if neuer_status == StudiengangStatus.FAILED and fehlversuche == 0:
            raise _unzulaessig("Nicht bestanden bedeutet mindestens einen Fehlversuch.")
    elif neuer_status == StudiengangStatus.FAILED and sm.status != StudiengangStatus.FAILED:
        fehlversuche += 1
    if fehlversuche > erlaubt or (neuer_status != StudiengangStatus.FAILED and fehlversuche >= erlaubt):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=f"Maximale Anzahl Versuche ({erlaubt}) erreicht."
        )

    note = payload.note if "note" in payload.model_fields_set else sm.note
    passt = note is not None and (
        (neuer_status == StudiengangStatus.PASSED and note <= bewertung.bestanden_bis)
        or (neuer_status == StudiengangStatus.FAILED and note > bewertung.bestanden_bis)
    )
    sm.status = neuer_status
    sm.versuch_nummer = fehlversuche + 1
    sm.note = note if passt else None


def _halte_semester_fest(sm: StudentModule, regeln: Regelwerk) -> None:
    """Eine Anmeldung gilt für das laufende Semester, ein Fehlversuch startet die Wiederholungsfrist."""
    aktuell = Semester.am(zeit.heute(), regeln.semesterbeginn).code
    if sm.status == StudiengangStatus.REGISTERED and sm.semester is None:
        sm.semester = aktuell
    if sm.versuch_nummer == 1:
        sm.fehlversuch_semester = None
    elif sm.fehlversuch_semester is None:
        sm.fehlversuch_semester = min(sm.semester, aktuell, key=Semester.lies) if sm.semester else aktuell


def _raeume_alten_plan_auf(db: Session, user_id, neue_po: ExamRegulation) -> None:
    """Beim PO-Wechsel fliegen nur unberührte Module raus. Alles mit Ergebnis bleibt erhalten."""
    regeln = regelwerk_von(neue_po)
    sammelmodule = {
        m.kuerzel: m for m in db.query(Module).filter(Module.exam_regulation_id == neue_po.id).all()
        if regeln.sammelmodul(m.kuerzel)
    }
    for sm in db.query(StudentModule).filter(StudentModule.user_id == user_id).all():
        module = db.get(Module, sm.module_id) if sm.module_id else None
        if module is None:
            alt = db.get(Module, sm.parent_module_id) if sm.parent_module_id else None
            neu = sammelmodule.get(alt.kuerzel) if alt else None
            sm.parent_module_id = neu.id if neu else None
            if not neu:
                sm.kategorie = None
        elif module.exam_regulation_id != neue_po.id and (
            sm.status == StudiengangStatus.PLANNED and sm.versuch_nummer == 1
        ):
            db.delete(sm)


def _plan_eintraege(k: Studienkontext, semester: Optional[Semester]) -> List[PlanEintrag]:
    ergebnis = []
    for e in k.plan.eintraege:
        if e.semester != semester:
            continue
        sm = e.sm
        stand = k.auswertung.ergebnisse[sm.id] if sm else None
        modul = e.module if sm is None or sm.module_id else None
        abgeleitet = stand is not None and stand.faecher_bestanden is not None
        ergebnis.append(PlanEintrag(
            student_module_id=sm.id if sm else None,
            name=None if e.offene_wahl else modul.name if modul else sm.custom_name,
            kuerzel=modul.kuerzel if modul and sm else None,
            ects=e.ects,
            status=stand.status if stand else StudiengangStatus.PLANNED,
            note=stand.note if stand else None,
            versuch_nummer=sm.versuch_nummer if sm else 1,
            modul_typ=modul.modul_typ if modul else ModulTyp.ERGAENZEND,
            semester_empfehlung=e.module.semester_empfehlung if e.module else None,
            pruefungs_datum=sm.pruefungs_datum if sm else None,
            automatisch=e.automatisch,
            offene_wahl=e.offene_wahl,
            verschiebbar=sm is not None and stand.status != StudiengangStatus.PASSED and not (abgeleitet and e.ects == 0),
            hinweise=e.hinweise,
            wiederholen_bis=e.frist.code if e.frist else None,
        ))
    return sorted(ergebnis, key=lambda e: (e.offene_wahl, e.kuerzel is None, e.kuerzel or e.name or ""))


def _verbesserung_moeglich(m: StudentModuleResponse, k: Studienkontext) -> bool:
    """Bestanden im ersten Versuch, nicht schon Bestnote und noch in der Frist der PO."""
    regel = k.regeln.versuche
    return bool(
        regel.verbesserungen_max and m.module and m.status == StudiengangStatus.PASSED and m.versuch_nummer == 1
        and not m.ist_abgeleitet and m.note is not None and m.note > min(k.regeln.bewertung.noten)
        and (regel.verbesserung_bis_semester is None
             or k.plan.fachsemester(k.aktuelles_semester) <= regel.verbesserung_bis_semester)
    )


def _modul_sortierung(sm: StudentModuleResponse):
    return (sm.module is None, (sm.module.kuerzel or sm.module.name) if sm.module else sm.custom_name)


def _build_user_program_response(db: Session, user_program, exam_reg) -> UserProgramResponse:
    regeln = regelwerk_von(exam_reg)
    aktuell = Semester.am(zeit.heute(), regeln.semesterbeginn)
    return UserProgramResponse(
        id=user_program.id,
        user_id=user_program.user_id,
        exam_regulation_id=user_program.exam_regulation_id,
        start_semester=user_program.start_semester,
        ects_pro_semester=user_program.ects_pro_semester,
        aktuelles_semester=aktuell.code,
        fachsemester=max(1, aktuell - Semester.lies(user_program.start_semester) + 1),
        created_at=user_program.created_at,
        exam_regulation=ExamRegulationResponse.model_validate(exam_reg),
        program=ProgramResponse.model_validate(db.get(Program, exam_reg.program_id)),
        regelwerk=regeln,
        regelwerk_hinterlegt=exam_reg.regelwerk is not None,
    )


def _build_sm_response(
    sm: StudentModule,
    module: Optional[Module],
    regeln: Regelwerk,
    prerequisites_met: Optional[bool] = None,
    ergebnis: Optional[ModulErgebnis] = None,
) -> StudentModuleResponse:
    return StudentModuleResponse(
        id=sm.id,
        user_id=sm.user_id,
        module_id=sm.module_id,
        custom_name=sm.custom_name,
        custom_ects=sm.custom_ects,
        status=ergebnis.status if ergebnis else sm.status,
        note=ergebnis.note if ergebnis else sm.note,
        versuch_nummer=sm.versuch_nummer,
        anmelde_datum=sm.anmelde_datum,
        pruefungs_datum=sm.pruefungs_datum,
        pruefung_von=sm.pruefung_von,
        pruefung_bis=sm.pruefung_bis,
        pruefung_ort=sm.pruefung_ort,
        pruefer=sm.pruefer,
        semester=sm.semester,
        fehlversuch_semester=sm.fehlversuch_semester,
        custom_ist_benotet=sm.custom_ist_benotet,
        parent_module_id=sm.parent_module_id,
        kategorie=sm.kategorie,
        zaehlt=sm.zaehlt,
        fehlversuche=sm.versuch_nummer - 1,
        max_versuche=max_versuche(module, regeln),
        zaehlt_fuer_abschluss=ergebnis.zaehlt if ergebnis else None,
        endgueltig_nicht_bestanden=ist_endgueltig_nicht_bestanden(sm, module, regeln),
        ist_abgeleitet=ergebnis is not None and ergebnis.faecher_bestanden is not None,
        faecher_bestanden=ergebnis.faecher_bestanden if ergebnis else None,
        faecher_noetig=ergebnis.faecher_noetig if ergebnis else None,
        fehlende_kategorien=ergebnis.fehlende_kategorien if ergebnis else [],
        prerequisites_met=prerequisites_met,
        module=ModuleResponse.model_validate(module) if module else None,
    )
