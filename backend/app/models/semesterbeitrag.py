import uuid

from sqlalchemy import Boolean, Column, ForeignKey, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB, UUID

from app.database import Base


class Semesterbeitrag(Base):
    """Was eine Person für ein Semester bezahlt hat oder bezahlen muss."""
    __tablename__ = "semesterbeitraege"
    __table_args__ = (UniqueConstraint("user_id", "semester", name="uq_semesterbeitrag"),)

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    semester = Column(String(5), nullable=False)
    posten = Column(JSONB, nullable=False)  # [{"name": "Deutschlandticket", "betrag": "226.80"}]
    bezahlt = Column(Boolean, nullable=False, default=False)
