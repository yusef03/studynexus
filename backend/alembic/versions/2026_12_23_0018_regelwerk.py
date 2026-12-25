"""Regelwerk pro Prüfungsordnung, korrigierte BIN-Daten

Revision ID: c9d0e1f2a3b4
Revises: b8c9d0e1f2a3
Create Date: 2026-12-23

- exam_regulations.regelwerk: alle Regeln einer PO als JSON
- student_modules: kategorie, zaehlt, eindeutig je (user, module)
- BIN PO 2019, Anlage B1/B2: Seminar und Praxisprojekte sind benotet mit Gewicht 1,
  Startprojekt ist unbenotet. Bachelorarbeit: 2 Versuche (§ 23 ATPO),
  Ergänzende Fächer: 3 Versuche (§ 7 Abs. 9 PO BIN).
- Englisch (BIN-116) ist Voraussetzung für den 2. Studienabschnitt (§ 6 Abs. 1 PO BIN)
"""
import json
import uuid
from pathlib import Path

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "c9d0e1f2a3b4"
down_revision = "b8c9d0e1f2a3"
branch_labels = None
depends_on = None

REGELWERK = Path(__file__).resolve().parents[2] / "app" / "regelwerke" / "hsh_f4_bin_po2019.json"

BIN_PO = """
    SELECT m.exam_regulation_id FROM modules m
    JOIN exam_regulations e ON e.id = m.exam_regulation_id
    WHERE m.kuerzel = 'BIN-100' AND e.version = 'PO 19 WiSe'
"""

# kuerzel: ((ist_benotet, gewichtung, max_versuche) neu, alt)
MODULE = {
    "BIN-101": ((False, 0.0, 3), (True, 0.0, 3)),
    "BIN-204": ((True, 1.0, 3), (False, 0.0, 3)),
    "BIN-206": ((True, 1.0, 3), (False, 0.0, 3)),
    "BIN-208": ((True, 1.0, 3), (False, 0.0, 3)),
    "BIN-209": ((True, 1.5, 3), (True, 1.5, 2)),
    "BIN-210": ((True, 4.0, 2), (True, 4.0, 3)),
}
ENGLISCH_TEXT = "Englisch (BIN-116) muss bestanden sein (§ 6 Abs. 1 PO BIN)"


def _setze_module(conn, stand: int) -> None:
    for kuerzel, werte in MODULE.items():
        benotet, gewicht, versuche = werte[stand]
        conn.execute(
            sa.text(
                "UPDATE modules SET ist_benotet = :b, gewichtung = :g, max_versuche = :v "
                f"WHERE kuerzel = :k AND exam_regulation_id IN ({BIN_PO})"
            ),
            {"b": benotet, "g": gewicht, "v": versuche, "k": kuerzel},
        )


def upgrade() -> None:
    conn = op.get_bind()
    op.add_column("exam_regulations", sa.Column("regelwerk", postgresql.JSONB(), nullable=True))
    op.add_column("student_modules", sa.Column("kategorie", sa.String(), nullable=True))
    op.add_column("student_modules", sa.Column("zaehlt", sa.Boolean(), nullable=True))

    # Doppelte Einträge entfernen; der mit dem weitesten Stand bleibt.
    conn.execute(sa.text("""
        DELETE FROM student_modules WHERE id IN (
            SELECT id FROM (
                SELECT id, row_number() OVER (
                    PARTITION BY user_id, module_id
                    ORDER BY CASE status WHEN 'PASSED' THEN 0 WHEN 'FAILED' THEN 1
                             WHEN 'REGISTERED' THEN 2 ELSE 3 END, note NULLS LAST, id
                ) AS rang
                FROM student_modules WHERE module_id IS NOT NULL
            ) t WHERE rang > 1
        )
    """))
    op.create_index(
        "uq_student_modules_user_module", "student_modules", ["user_id", "module_id"],
        unique=True, postgresql_where=sa.text("module_id IS NOT NULL"),
    )

    conn.execute(
        sa.text(f"UPDATE exam_regulations SET regelwerk = CAST(:r AS jsonb) WHERE id IN ({BIN_PO})"),
        {"r": json.dumps(json.loads(REGELWERK.read_text(encoding="utf-8")))},
    )
    _setze_module(conn, 0)
    # Bisher stand das BWL-Fach nur im Namen
    conn.execute(sa.text(f"""
        UPDATE student_modules SET kategorie = 'BWL'
        WHERE custom_name ILIKE '%BWL%' AND parent_module_id IN (
            SELECT id FROM modules WHERE kuerzel = 'BIN-209' AND exam_regulation_id IN ({BIN_PO})
        )
    """))

    rows = conn.execute(sa.text(f"""
        SELECT m.id, eng.id FROM modules m
        JOIN modules eng ON eng.exam_regulation_id = m.exam_regulation_id AND eng.kuerzel = 'BIN-116'
        WHERE m.exam_regulation_id IN ({BIN_PO})
          AND m.kuerzel LIKE 'BIN-2%' AND m.kuerzel <> 'BIN-209'
    """)).fetchall()
    for module_id, englisch_id in rows:
        conn.execute(
            sa.text(
                "INSERT INTO module_prerequisites (id, module_id, required_module_id, prerequisite_type, description) "
                "VALUES (:id, :m, :e, 'MODULE', :d)"
            ),
            {"id": uuid.uuid4(), "m": module_id, "e": englisch_id, "d": ENGLISCH_TEXT},
        )


def downgrade() -> None:
    conn = op.get_bind()
    conn.execute(sa.text("DELETE FROM module_prerequisites WHERE description = :d"), {"d": ENGLISCH_TEXT})
    _setze_module(conn, 1)
    op.drop_index("uq_student_modules_user_module", table_name="student_modules")
    op.drop_column("student_modules", "zaehlt")
    op.drop_column("student_modules", "kategorie")
    op.drop_column("exam_regulations", "regelwerk")
