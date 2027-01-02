"""One SQLite connection per request, with a single transactional demo seed."""
import os
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PATH = Path(os.getenv("DIGONCE_DB", ROOT / "digonce.db"))
SEED = ROOT / "data" / "seed.sql"


def connect():
    db = sqlite3.connect(PATH, timeout=10)
    db.row_factory = sqlite3.Row
    try:
        db.execute("PRAGMA foreign_keys = ON")
        if db.execute("PRAGMA user_version").fetchone()[0] == 0:
            # Two first requests can arrive together. Seed IDs make the script idempotent.
            db.executescript(SEED.read_text(encoding="utf-8"))
        return db
    except Exception:
        db.close()
        raise
