import os
import subprocess
import sys
import uuid
from datetime import date, datetime, timezone
from pathlib import Path
from unittest.mock import MagicMock

import fakeredis
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.core import admin_auth, semester, speicher
from app.core.dependencies import get_current_user
from app.database import get_db
from app.main import app
from app.routers.admin import system

_FIXED_UUID = uuid.UUID("123e4567-e89b-12d3-a456-426614174000")
_FIXED_DT = datetime(2026, 4, 18, 12, 0, 0, tzinfo=timezone.utc)


@pytest.fixture(autouse=True)
def redis(monkeypatch):
    """Frischer Speicher für Codes, Sperren und Zähler in jedem Test."""
    r = fakeredis.FakeRedis(decode_responses=True)
    for modul, name in ((speicher, "redis_client"), (admin_auth, "_redis"), (system, "_redis")):
        monkeypatch.setattr(modul, name, r)
    return r


@pytest.fixture(autouse=True)
def heute(monkeypatch):
    """Alle Tests spielen am 23.12.2026, also im Wintersemester 2026/27."""
    def setze(tag):
        monkeypatch.setattr(semester, "heute", lambda: tag)
    setze(date(2026, 12, 23))
    return setze


@pytest.fixture
def mock_db():
    db = MagicMock()
    db.execute.return_value = None
    return db


@pytest.fixture
def mock_user():
    user = MagicMock()
    user.id = _FIXED_UUID
    user.email = "test@stud.hs-hannover.de"
    user.full_name = "Test User"
    user.is_active = True
    user.is_premium = False
    user.is_admin = False
    user.last_login_at = None
    user.created_at = _FIXED_DT
    return user


@pytest.fixture
def mock_admin_user():
    user = MagicMock()
    user.id = _FIXED_UUID
    user.email = "admin@stud.hs-hannover.de"
    user.full_name = "Admin User"
    user.is_active = True
    user.is_premium = False
    user.is_admin = True
    user.last_login_at = None
    user.created_at = _FIXED_DT
    return user


@pytest.fixture
def client(mock_db):
    app.dependency_overrides[get_db] = lambda: mock_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
def authed_client(mock_db, mock_user):
    app.dependency_overrides[get_db] = lambda: mock_db
    app.dependency_overrides[get_current_user] = lambda: mock_user
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
def admin_client(mock_db, mock_admin_user):
    app.dependency_overrides[get_db] = lambda: mock_db
    app.dependency_overrides[get_current_user] = lambda: mock_admin_user
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


# ── Echte Datenbank ───────────────────────────────────────────────────────────
# Regeln, Migrationen und Abfragen werden gegen Postgres geprüft, nicht gegen Mocks.
# Die Datenbank in TEST_DATABASE_URL wird dafür per Alembic aufgebaut.

@pytest.fixture(scope="session")
def pg_engine():
    url = os.environ.get("TEST_DATABASE_URL")
    if not url:
        pytest.skip("TEST_DATABASE_URL ist nicht gesetzt")
    root = Path(__file__).resolve().parents[1]
    subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=root, env={**os.environ, "DATABASE_URL": url}, check=True, capture_output=True,
    )
    engine = create_engine(url)
    yield engine
    engine.dispose()


@pytest.fixture
def pg(pg_engine):
    """Session, deren Änderungen nach jedem Test zurückgerollt werden."""
    with pg_engine.connect() as connection:
        transaction = connection.begin()
        with Session(bind=connection, join_transaction_mode="create_savepoint") as session:
            yield session
        transaction.rollback()


@pytest.fixture
def pg_client(pg):
    app.dependency_overrides[get_db] = lambda: pg
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
def studi(pg_client, pg):
    from tests.studi import Studi
    return Studi(pg_client, pg)
