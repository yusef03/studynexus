from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.encoders import jsonable_encoder
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.core import semester as zeit
from app.core.dependencies import get_current_user
from app.core.semester import Semester, SemesterCode
from app.database import get_db
from app.models.event import Event
from app.models.student_module import StudentModule
from app.models.user import User
from app.routers.kalender import lade_quelle
from app.schemas.event import EventCreate, EventResponse, EventUpdate
from app.services.kalender import kollision

router = APIRouter(prefix="/mission/events", tags=["events"])


@router.get("", response_model=List[EventResponse])
def get_events(
    semester: Optional[SemesterCode] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(Event).filter(Event.user_id == current_user.id)
    if semester:
        query = query.filter(Event.semester == semester)
    return query.order_by(Event.created_at, Event.id).all()


@router.post("", response_model=EventResponse, status_code=status.HTTP_201_CREATED)
def create_event(
    payload: EventCreate,
    force: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    event = Event(user_id=current_user.id)
    _uebernimm(db, event, payload, force)
    db.add(event)
    db.commit()
    db.refresh(event)
    return event


@router.put("/{event_id}", response_model=EventResponse)
def update_event(
    event_id: UUID,
    payload: EventUpdate,
    force: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    event = _mein_termin(db, event_id, current_user)
    bisher = {name: getattr(event, name) for name in EventCreate.model_fields}
    aenderung = {k: v for k, v in payload.model_dump().items() if k in EventCreate.model_fields}
    if "event_date" in aenderung and "semester" not in aenderung:
        aenderung["semester"] = None
    try:
        neu = EventCreate.model_validate({**bisher, **aenderung})
    except ValidationError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=jsonable_encoder(e.errors(include_url=False, include_context=False, include_input=False)),
        )
    _uebernimm(db, event, neu, force)
    db.commit()
    db.refresh(event)
    return event


@router.delete("/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_event(event_id: UUID, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    db.delete(_mein_termin(db, event_id, current_user))
    db.commit()


def _mein_termin(db: Session, event_id: UUID, user: User) -> Event:
    event = db.query(Event).filter(Event.id == event_id, Event.user_id == user.id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found")
    return event


def _uebernimm(db: Session, event: Event, daten: EventCreate, force: bool) -> None:
    if daten.module_id and not db.query(StudentModule.id).filter(
        StudentModule.id == daten.module_id, StudentModule.user_id == event.user_id
    ).first():
        raise HTTPException(status_code=404, detail="Module not found in your study plan")

    quelle = lade_quelle(db, event.user_id)
    if not daten.semester:
        daten.semester = Semester.am(daten.event_date or zeit.heute(), quelle.beginn).code
    if not force:
        andere = [e for e in quelle.events if e.id != event.id]
        if treffer := kollision(daten, andere, quelle.semesterdaten, quelle.beginn):
            raise HTTPException(status_code=409, detail=f"|COLLISION|{treffer.title}")
    for name, wert in daten.model_dump().items():
        setattr(event, name, wert)
