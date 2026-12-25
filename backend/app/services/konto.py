from sqlalchemy.orm import Session

from app.models.student_module import StudentModule
from app.models.user import User
from app.models.user_program import UserProgram


def loesche_konto(db: Session, user: User) -> None:
    """Löscht die Person mit allen Daten. Der Rest hängt per ON DELETE CASCADE daran."""
    for tabelle in (StudentModule, UserProgram):
        db.query(tabelle).filter(tabelle.user_id == user.id).delete(synchronize_session=False)
    db.flush()
    db.delete(user)
