"""SQLite storage for wanted persons and their face embeddings."""

import sqlite3
from collections.abc import Iterable, Iterator
from contextlib import contextmanager
from pathlib import Path

import numpy as np

from facematch.models import PersonRecord

SCHEMA = """
CREATE TABLE IF NOT EXISTS persons (
    id          INTEGER PRIMARY KEY,
    name        TEXT NOT NULL,
    nickname    TEXT,
    status      TEXT,
    crimes      TEXT,
    faction     TEXT,
    role        TEXT,
    area        TEXT,
    birth_date  TEXT,
    birthplace  TEXT,
    history     TEXT,
    source_url  TEXT NOT NULL,
    photo_url   TEXT,
    photo_file  TEXT,
    updated_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS embeddings (
    person_id  INTEGER NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
    model      TEXT NOT NULL,  -- "<model>/<detector>"
    vector     BLOB NOT NULL,
    PRIMARY KEY (person_id, model)
);
"""


class Database:
    def __init__(self, path: Path):
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as conn:
            conn.executescript(SCHEMA)

    @contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self.path)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        try:
            with conn:  # commits on success, rolls back on error
                yield conn
        finally:
            conn.close()

    # --- Persons --------------------------------------------------------------

    def upsert_person(self, person: PersonRecord, photo_file: str | None) -> None:
        fields = person.model_dump()
        fields["photo_file"] = photo_file
        columns = ", ".join(fields)
        placeholders = ", ".join(f":{c}" for c in fields)
        updates = ", ".join(f"{c} = excluded.{c}" for c in fields if c != "id")
        with self.connect() as conn:
            old = conn.execute(
                "SELECT photo_url FROM persons WHERE id = ?", (person.id,)
            ).fetchone()
            if old and old["photo_url"] != person.photo_url:
                # A new photo invalidates the stored embeddings.
                conn.execute("DELETE FROM embeddings WHERE person_id = ?", (person.id,))
            conn.execute(
                f"INSERT INTO persons ({columns}) VALUES ({placeholders}) "
                f"ON CONFLICT(id) DO UPDATE SET {updates}, updated_at = CURRENT_TIMESTAMP",
                fields,
            )

    def delete_persons_except(self, keep_ids: Iterable[int]) -> list[dict]:
        """Delete everyone not in ``keep_ids`` (e.g. people no longer listed as wanted)."""
        keep = list(keep_ids)
        placeholders = ", ".join("?" * len(keep)) or "NULL"
        with self.connect() as conn:
            rows = conn.execute(
                f"SELECT id, photo_file FROM persons WHERE id NOT IN ({placeholders})", keep
            ).fetchall()
            conn.execute(f"DELETE FROM persons WHERE id NOT IN ({placeholders})", keep)
        return [dict(r) for r in rows]

    def list_persons(self, query: str | None, limit: int, offset: int) -> tuple[list[dict], int]:
        where, params = "", []
        if query:
            where = "WHERE name LIKE ? OR nickname LIKE ?"
            params = [f"%{query}%"] * 2
        with self.connect() as conn:
            total = conn.execute(f"SELECT COUNT(*) FROM persons {where}", params).fetchone()[0]
            rows = conn.execute(
                f"SELECT * FROM persons {where} ORDER BY id DESC LIMIT ? OFFSET ?",
                [*params, limit, offset],
            ).fetchall()
        return [dict(r) for r in rows], total

    def get_person(self, person_id: int, model: str) -> dict | None:
        with self.connect() as conn:
            row = conn.execute(
                "SELECT p.*, EXISTS(SELECT 1 FROM embeddings e "
                "WHERE e.person_id = p.id AND e.model = ?) AS indexed "
                "FROM persons p WHERE p.id = ?",
                (model, person_id),
            ).fetchone()
        return dict(row) if row else None

    def get_persons(self, ids: Iterable[int]) -> dict[int, dict]:
        ids = list(ids)
        with self.connect() as conn:
            rows = conn.execute(
                f"SELECT * FROM persons WHERE id IN ({', '.join('?' * len(ids)) or 'NULL'})", ids
            ).fetchall()
        return {r["id"]: dict(r) for r in rows}

    def count(self, model: str) -> tuple[int, int]:
        """Return (number of persons, number of persons indexed with ``model``)."""
        with self.connect() as conn:
            persons = conn.execute("SELECT COUNT(*) FROM persons").fetchone()[0]
            indexed = conn.execute(
                "SELECT COUNT(*) FROM embeddings WHERE model = ?", (model,)
            ).fetchone()[0]
        return persons, indexed

    # --- Embeddings -----------------------------------------------------------

    def persons_to_index(self, model: str) -> list[dict]:
        """Persons with a photo but no embedding for ``model`` yet."""
        with self.connect() as conn:
            rows = conn.execute(
                "SELECT id, name, photo_file FROM persons p WHERE photo_file IS NOT NULL "
                "AND NOT EXISTS (SELECT 1 FROM embeddings e "
                "WHERE e.person_id = p.id AND e.model = ?)",
                (model,),
            ).fetchall()
        return [dict(r) for r in rows]

    def save_embedding(self, person_id: int, model: str, vector: np.ndarray) -> None:
        with self.connect() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO embeddings (person_id, model, vector) VALUES (?, ?, ?)",
                (person_id, model, np.asarray(vector, dtype=np.float32).tobytes()),
            )

    def load_embeddings(self, model: str) -> tuple[np.ndarray, np.ndarray]:
        """Return (person ids, matrix with one embedding per row)."""
        with self.connect() as conn:
            rows = conn.execute(
                "SELECT person_id, vector FROM embeddings WHERE model = ? ORDER BY person_id",
                (model,),
            ).fetchall()
        if not rows:
            return np.empty(0, dtype=np.int64), np.empty((0, 0), dtype=np.float32)
        ids = np.array([r["person_id"] for r in rows], dtype=np.int64)
        vectors = np.stack([np.frombuffer(r["vector"], dtype=np.float32) for r in rows])
        return ids, vectors
