from datetime import date, datetime
from datetime import time as time_obj
from typing import Annotated, Optional
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints, model_validator

from app.core.semester import SemesterCode
from app.models.event import EventType

Titel = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Kurz = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]


class EventBase(BaseModel):
    title: Titel
    event_type: EventType = EventType.CUSTOM_STUDY
    # Ohne Angabe: Semester des Datums, sonst das laufende
    semester: Optional[SemesterCode] = None
    is_recurring: bool = False
    day_of_week: Optional[int] = Field(default=None, ge=0, le=6)
    event_date: Optional[date] = None
    intervall_wochen: int = Field(default=1, ge=1, le=8)
    gueltig_ab: Optional[date] = None
    gueltig_bis: Optional[date] = None
    start_time: Optional[time_obj] = None
    end_time: Optional[time_obj] = None
    location: Optional[Kurz] = None
    lecturer: Optional[Kurz] = None
    is_hidden: bool = False
    module_id: Optional[UUID] = None


class EventCreate(EventBase):
    @model_validator(mode="after")
    def _stimmig(self) -> "EventCreate":
        if self.is_recurring:
            if self.day_of_week is None:
                raise ValueError("Wöchentliche Termine brauchen einen Wochentag.")
            if self.intervall_wochen > 1 and not self.gueltig_ab:
                raise ValueError("Bitte angeben, ab wann der Rhythmus zählt.")
            self.event_date = None
        else:
            if self.event_date is None:
                raise ValueError("Einzeltermine brauchen ein Datum.")
            self.day_of_week = self.gueltig_ab = self.gueltig_bis = None
            self.intervall_wochen = 1
        if self.gueltig_ab and self.gueltig_bis and self.gueltig_bis < self.gueltig_ab:
            raise ValueError("Das Enddatum liegt vor dem Startdatum.")
        if self.end_time and not self.start_time:
            raise ValueError("Zur Endzeit fehlt die Startzeit.")
        if self.start_time and self.end_time and self.end_time <= self.start_time:
            raise ValueError("Das Ende muss nach dem Anfang liegen.")
        return self


class EventUpdate(BaseModel):
    """Nur geänderte Felder. Geprüft wird der Termin, der dabei herauskommt."""
    model_config = {"extra": "allow"}


class EventResponse(EventBase):
    id: UUID
    user_id: UUID
    semester: str
    created_at: datetime
    updated_at: Optional[datetime]

    model_config = {"from_attributes": True}
