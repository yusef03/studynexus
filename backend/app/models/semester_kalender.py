import uuid

from sqlalchemy import Column, ForeignKey, Index, String
from sqlalchemy.dialects.postgresql import JSONB, UUID

from app.database import Base


class SemesterKalender(Base):
    """Termine und Beiträge eines Semesters.

    Ohne program_id gelten sie für die ganze Hochschule, sonst ergänzen und
    ersetzen sie die allgemeinen Angaben für diesen Studiengang.
    """
    __tablename__ = "semester_kalender"
    __table_args__ = (
        Index(
            "uq_semester_kalender", "university_id", "program_id", "semester",
            unique=True, postgresql_nulls_not_distinct=True,
        ),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    university_id = Column(UUID(as_uuid=True), ForeignKey("universities.id", ondelete="CASCADE"), nullable=False)
    program_id = Column(UUID(as_uuid=True), ForeignKey("programs.id", ondelete="CASCADE"), nullable=True)
    semester = Column(String(5), nullable=False)
    daten = Column(JSONB, nullable=False)  # siehe schemas/semesterkalender.py
