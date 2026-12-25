import uuid
from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, ForeignKey, DateTime
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.sql import func
from app.database import Base


class UserProgram(Base):
    __tablename__ = "user_programs"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True)
    exam_regulation_id = Column(UUID(as_uuid=True), ForeignKey("exam_regulations.id"), nullable=False)
    # Semestercode, z. B. "2024W"
    start_semester = Column(String(5), nullable=False)
    # Eigenes Tempo für den Planer. NULL = Vorgabe aus dem Regelwerk
    ects_pro_semester = Column(Integer, nullable=True)
    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
