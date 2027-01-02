"""One SQLite connection per request, with a single transactional demo seed."""
import os
import sqlite3
from pathlib import Path

from app import sample

ROOT = Path(__file__).resolve().parent.parent
PATH = Path(os.getenv("DIGONCE_DB", ROOT / "digonce.db"))


def connect():
    # On the website every request gets its own copy in memory, so visitors share nothing.
    seed = ROOT / "data" / ("website.sql" if sample.on.get() else "seed.sql")
    db = sqlite3.connect(":memory:" if sample.on.get() else PATH, timeout=10)
    db.row_factory = sqlite3.Row
    try:
        db.execute("PRAGMA foreign_keys = ON")
        if db.execute("PRAGMA user_version").fetchone()[0] == 0:
            # Two first requests can arrive together. Seed IDs make the script idempotent.
            db.executescript(seed.read_text(encoding="utf-8"))
        return db
    except Exception:
        db.close()
        raise
