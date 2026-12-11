import sqlite3
from pathlib import Path
from flask import g

DB_PATH = Path(__file__).resolve().parent / "hospital_portal.sqlite3"

BOOKINGS_DDL = """
    CREATE TABLE bookings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        service TEXT NOT NULL,
        doctor_name TEXT NOT NULL DEFAULT 'Doctor to be assigned',
        appointment_date TEXT NOT NULL,
        appointment_time TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'confirmed',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
    );
"""

def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
    return g.db

def init_db():
    connection = sqlite3.connect(DB_PATH)
    connection.execute("PRAGMA foreign_keys = ON")
    connection.executescript("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            full_name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            phone TEXT,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'patient',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS medical_records (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            record_date TEXT NOT NULL,
            record_type TEXT NOT NULL,
            doctor_name TEXT,
            notes TEXT,
            FOREIGN KEY (user_id) REFERENCES users(id)
        );
    """)
    _create_or_migrate_bookings(connection)
    _migrate_users(connection)
    connection.commit()
    connection.close()

def _migrate_users(connection):
    """Older databases have no 'role' column: add it (everyone becomes a patient)."""
    columns = {row[1] for row in connection.execute("PRAGMA table_info(users)")}
    if "role" not in columns:
        connection.execute("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'patient'")

def _create_or_migrate_bookings(connection):
    row = connection.execute(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'bookings'"
    ).fetchone()
    if row is None:
        connection.executescript(BOOKINGS_DDL)
    elif "UNIQUE (appointment_date" in row[0]:
        # The old table forbade two *cancelled* bookings for the same slot, which made the
        # second cancellation crash. Rebuild it without that constraint.
        connection.executescript(
            "ALTER TABLE bookings RENAME TO bookings_old;" + BOOKINGS_DDL + """
            INSERT INTO bookings (id, user_id, service, doctor_name, appointment_date,
                                  appointment_time, status, created_at)
            SELECT id, user_id, service, doctor_name, appointment_date,
                   appointment_time, status, created_at FROM bookings_old;
            DROP TABLE bookings_old;
            """
        )
    # Only one *confirmed* booking per slot; cancelled ones can repeat freely.
    connection.execute(
        """CREATE UNIQUE INDEX IF NOT EXISTS ux_active_slot
           ON bookings (appointment_date, appointment_time) WHERE status = 'confirmed'"""
    )

def close_db(exception=None):
    db = g.pop("db", None)
    if db is not None:
        db.close()
