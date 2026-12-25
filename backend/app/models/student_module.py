import uuid
import enum
from sqlalchemy import Column, String, Integer, Float, Boolean, Date, ForeignKey, DateTime, Enum, Index, Time, text
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base


class StudiengangStatus(str, enum.Enum):
    PLANNED = "PLANNED"
    REGISTERED = "REGISTERED"
    PASSED = "PASSED"
    FAILED = "FAILED"


class StudentModule(Base):
    __tablename__ = "student_modules"
    # Ein Katalogmodul kann pro Person nur einmal im Plan stehen.
    __table_args__ = (
        Index(
            "uq_student_modules_user_module", "user_id", "module_id",
            unique=True, postgresql_where=text("module_id IS NOT NULL"),
        ),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True)
    module_id = Column(UUID(as_uuid=True), ForeignKey("modules.id"), nullable=True, index=True)
    custom_name = Column(String, nullable=True)
    custom_ects = Column(Integer, nullable=True)
    status = Column(Enum(StudiengangStatus, name="studiengang_status"), nullable=False, default=StudiengangStatus.PLANNED)
    note = Column(Float, nullable=True)
    # Nächster möglicher Versuch, also Fehlversuche + 1
    versuch_nummer = Column(Integer, nullable=False, default=1)
    anmelde_datum = Column(DateTime(timezone=True), nullable=True)
    pruefungs_datum = Column(Date, nullable=True)
    pruefung_von = Column(Time, nullable=True)
    pruefung_bis = Column(Time, nullable=True)
    pruefung_ort = Column(String, nullable=True)
    pruefer = Column(String, nullable=True)
    # Semester, in dem das Modul belegt oder abgeschlossen wird (Code, z. B. "2026W").
    # NULL = der Planer findet den Platz, siehe services/planung.py
    semester = Column(String(5), nullable=True)
    # Semester des letzten Fehlversuchs, daraus folgt die Wiederholungsfrist
    fehlversuch_semester = Column(String(5), nullable=True)
    # NULL for catalogue modules (ist_benotet comes from module.ist_benotet).
    # Set explicitly for custom ERGAENZEND modules which have no catalogue entry.
    custom_ist_benotet = Column(Boolean, nullable=True)
    # Sammelmodul, zu dem dieses eigene Fach gehört (siehe Regelwerk.sammelmodule)
    parent_module_id = Column(UUID(as_uuid=True), ForeignKey("modules.id", ondelete="SET NULL"), nullable=True)
    # Kategorie innerhalb des Sammelmoduls, z. B. "BWL"
    kategorie = Column(String, nullable=True)
    # Eigene Wahl, ob ein überzähliges Fach für den Abschluss zählt. NULL = automatisch die beste Note.
    zaehlt = Column(Boolean, nullable=True)
