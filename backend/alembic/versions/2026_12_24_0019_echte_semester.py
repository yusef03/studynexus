"""Echte Semester, Semesterkalender, Beiträge und Sitzungsversion

Revision ID: d0e1f2a3b4c5
Revises: c9d0e1f2a3b4
Create Date: 2026-12-24

- Semester stehen überall als Code ("2026W"); plan_semester (Fachsemester) geht darin auf
- Prüfungsdetails und Semester des letzten Fehlversuchs je Modul
- events: Semestercode, Rhythmus und Gültigkeit, module_id zeigt nur auf eigene Module
- semester_kalender: Termine und Beiträge je Hochschule oder Studiengang
- semesterbeitraege: Zahlungen je Person
- users.token_version ersetzt die Codes in der Datenbank (jetzt gehasht in Redis)
"""
import json
import re
import uuid
from pathlib import Path

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "d0e1f2a3b4c5"
down_revision = "c9d0e1f2a3b4"
branch_labels = None
depends_on = None

APP = Path(__file__).resolve().parents[2] / "app"
HOCHSCHULE = APP / "hochschulen" / "hsh.json"
NEU_IM_REGELWERK = {
    "planung": {
        "ects_pro_semester": 34, "studienbeginn": "WINTER",
        "jedes_semester": ["BIN-209", "BIN-210"], "wiederholung_jedes_semester": True,
    },
}


# Bewusst ohne Import aus app: eine Migration muss auch später noch dasselbe tun.
def _index(text):
    """Alte Schreibweisen: WS2024/25, SoSe2025, WiSe2425, WiSe 2024/25."""
    text = (text or "").strip()
    if m := re.fullmatch(r"(?:WS|WiSe)\s*(20\d\d)(?:/\d\d)?", text):
        return int(m[1]) * 2 + 1
    if m := re.fullmatch(r"WiSe(\d\d)(\d\d)", text):
        return (2000 + int(m[1])) * 2 + 1
    if m := re.fullmatch(r"(?:SS|SoSe)\s*(20\d\d|\d\d)", text):
        return int(m[1][-2:]) * 2 + 4000
    return None


def _code(index):
    return f"{index // 2}{'W' if index % 2 else 'S'}"


def upgrade() -> None:
    conn = op.get_bind()

    # ── Semestercodes ─────────────────────────────────────────────────────────
    start = {}
    for id_, user_id, text, angelegt in conn.execute(
        sa.text("SELECT id, user_id, start_semester, created_at FROM user_programs")
    ).all():
        start[user_id] = _index(text) or angelegt.year * 2 + (1 if angelegt.month >= 9 else 0 if angelegt.month >= 3 else -1)
        conn.execute(sa.text("UPDATE user_programs SET start_semester = :s WHERE id = :i"),
                     {"s": _code(start[user_id]), "i": id_})
    for id_, user_id, semester, plan in conn.execute(
        sa.text("SELECT id, user_id, semester, plan_semester FROM student_modules "
                "WHERE semester IS NOT NULL OR plan_semester IS NOT NULL")
    ).all():
        index = _index(semester)
        for nummer in (plan, semester):
            if (nummer or "").isdigit() and user_id in start:
                index = start[user_id] + int(nummer) - 1
                break
        conn.execute(sa.text("UPDATE student_modules SET semester = :s WHERE id = :i"),
                     {"s": _code(index) if index else None, "i": id_})
    op.drop_column("student_modules", "plan_semester")
    op.alter_column("user_programs", "start_semester", type_=sa.String(5))
    op.alter_column("student_modules", "semester", type_=sa.String(5))
    op.add_column("user_programs", sa.Column("ects_pro_semester", sa.Integer(), nullable=True))

    # ── Prüfungen ─────────────────────────────────────────────────────────────
    op.alter_column("student_modules", "pruefungs_datum", type_=sa.Date(),
                    postgresql_using="(pruefungs_datum AT TIME ZONE 'Europe/Berlin')::date")
    op.add_column("student_modules", sa.Column("pruefung_von", sa.Time(), nullable=True))
    op.add_column("student_modules", sa.Column("pruefung_bis", sa.Time(), nullable=True))
    op.add_column("student_modules", sa.Column("pruefung_ort", sa.String(), nullable=True))
    op.add_column("student_modules", sa.Column("pruefer", sa.String(), nullable=True))
    op.add_column("student_modules", sa.Column("fehlversuch_semester", sa.String(5), nullable=True))

    # ── Kalender ──────────────────────────────────────────────────────────────
    for (tag,) in conn.execute(sa.text("SELECT DISTINCT semester_tag FROM events")).all():
        index = _index(tag)
        if index:
            conn.execute(sa.text("UPDATE events SET semester_tag = :s WHERE semester_tag = :t"),
                         {"s": _code(index), "t": tag})
    # Ohne lesbares Semester: das Semester, in dem der Termin angelegt wurde (WS ab September)
    conn.execute(sa.text("""
        UPDATE events SET semester_tag = CASE
            WHEN extract(month FROM created_at) >= 9 THEN extract(year FROM created_at)::int || 'W'
            WHEN extract(month FROM created_at) >= 3 THEN extract(year FROM created_at)::int || 'S'
            ELSE (extract(year FROM created_at)::int - 1) || 'W' END
        WHERE semester_tag IS NULL OR semester_tag !~ '^[0-9]{4}[WS]$'
    """))
    op.alter_column("events", "semester_tag", new_column_name="semester", type_=sa.String(5), nullable=False)
    op.alter_column("events", "event_date", type_=sa.Date(),
                    postgresql_using="(event_date AT TIME ZONE 'Europe/Berlin')::date")
    op.add_column("events", sa.Column("intervall_wochen", sa.Integer(), nullable=False, server_default="1"))
    op.add_column("events", sa.Column("gueltig_ab", sa.Date(), nullable=True))
    op.add_column("events", sa.Column("gueltig_bis", sa.Date(), nullable=True))

    # ── Hochschule ────────────────────────────────────────────────────────────
    op.add_column("universities", sa.Column("email_domains", postgresql.JSONB(), nullable=False, server_default="[]"))
    op.add_column("universities", sa.Column("importformat", sa.String(), nullable=True))
    kalender = op.create_table(
        "semester_kalender",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("university_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("universities.id", ondelete="CASCADE"), nullable=False),
        sa.Column("program_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("programs.id", ondelete="CASCADE"), nullable=True),
        sa.Column("semester", sa.String(5), nullable=False),
        sa.Column("daten", postgresql.JSONB(), nullable=False),
    )
    op.create_index("uq_semester_kalender", "semester_kalender", ["university_id", "program_id", "semester"],
                    unique=True, postgresql_nulls_not_distinct=True)
    op.create_table(
        "semesterbeitraege",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("semester", sa.String(5), nullable=False),
        sa.Column("posten", postgresql.JSONB(), nullable=False),
        sa.Column("bezahlt", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.UniqueConstraint("user_id", "semester", name="uq_semesterbeitrag"),
    )

    daten = json.loads(HOCHSCHULE.read_text(encoding="utf-8"))
    for (uni,) in conn.execute(sa.text("SELECT id FROM universities WHERE lower(kuerzel) = 'hsh'")).all():
        conn.execute(
            sa.text("UPDATE universities SET email_domains = CAST(:d AS jsonb), importformat = :f WHERE id = :i"),
            {"d": json.dumps(daten["email_domains"]), "f": daten["importformat"], "i": uni},
        )
        zeilen = [(None, s, d) for s, d in daten["hochschule"].items()]
        for name, semester in daten["studiengaenge"].items():
            for (program,) in conn.execute(
                sa.text("SELECT p.id FROM programs p JOIN faculties f ON f.id = p.faculty_id "
                        "WHERE f.university_id = :u AND p.name = :n"), {"u": uni, "n": name}
            ).all():
                zeilen += [(program, s, d) for s, d in semester.items()]
        op.bulk_insert(kalender, [
            {"id": uuid.uuid4(), "university_id": uni, "program_id": p, "semester": s, "daten": d} for p, s, d in zeilen
        ])

    conn.execute(sa.text("""
        UPDATE exam_regulations SET regelwerk = jsonb_set(
            regelwerk || CAST(:neu AS jsonb), '{versuche,wiederholungsfrist_wahlpflicht}', 'false')
        WHERE regelwerk->'versuche' IS NOT NULL AND id IN (
            SELECT exam_regulation_id FROM modules WHERE kuerzel = 'BIN-100') AND version = 'PO 19 WiSe'
    """), {"neu": json.dumps(NEU_IM_REGELWERK)})

    # ── Sitzungen ─────────────────────────────────────────────────────────────
    op.add_column("users", sa.Column("token_version", sa.Integer(), nullable=False, server_default="0"))
    op.drop_column("users", "verification_code")
    op.drop_column("users", "verification_expires_at")


def downgrade() -> None:
    conn = op.get_bind()
    op.add_column("users", sa.Column("verification_expires_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("users", sa.Column("verification_code", sa.String(), nullable=True))
    op.drop_column("users", "token_version")
    conn.execute(sa.text("""
        UPDATE exam_regulations SET regelwerk = (regelwerk - 'planung') #- '{versuche,wiederholungsfrist_wahlpflicht}'
        WHERE regelwerk IS NOT NULL
    """))
    op.drop_table("semesterbeitraege")
    op.drop_table("semester_kalender")
    op.drop_column("universities", "importformat")
    op.drop_column("universities", "email_domains")
    for spalte in ("gueltig_bis", "gueltig_ab", "intervall_wochen"):
        op.drop_column("events", spalte)
    op.alter_column("events", "event_date", type_=sa.DateTime(timezone=True),
                    postgresql_using="event_date::timestamp AT TIME ZONE 'Europe/Berlin'")
    op.alter_column("events", "semester", new_column_name="semester_tag", type_=sa.String(50), nullable=True)
    for spalte in ("fehlversuch_semester", "pruefer", "pruefung_ort", "pruefung_bis", "pruefung_von"):
        op.drop_column("student_modules", spalte)
    op.alter_column("student_modules", "pruefungs_datum", type_=sa.DateTime(timezone=True),
                    postgresql_using="pruefungs_datum::timestamp AT TIME ZONE 'Europe/Berlin'")
    op.drop_column("user_programs", "ects_pro_semester")
    op.alter_column("student_modules", "semester", type_=sa.String())
    op.alter_column("user_programs", "start_semester", type_=sa.String())
    op.add_column("student_modules", sa.Column("plan_semester", sa.String(), nullable=True))
    # Zurück in das alte Format: Fachsemester im Plan, "WS2024/25" beim Studienbeginn
    nummer = "(left({0}, 4)::int * 2 + (right({0}, 1) = 'W')::int)"
    conn.execute(sa.text(f"""
        UPDATE student_modules sm SET semester = NULL,
            plan_semester = greatest(1, {nummer.format('sm.semester')} - {nummer.format('up.start_semester')} + 1)::text
        FROM user_programs up WHERE up.user_id = sm.user_id AND sm.semester IS NOT NULL
    """))
    alt = ("CASE right({0}, 1) WHEN 'W' THEN 'WS' || left({0}, 4) || '/' || right((left({0}, 4)::int + 1)::text, 2) "
           "ELSE 'SoSe' || left({0}, 4) END")
    conn.execute(sa.text(f"UPDATE user_programs SET start_semester = {alt.format('start_semester')}"))
    conn.execute(sa.text(f"UPDATE events SET semester_tag = {alt.format('semester_tag')}"))
