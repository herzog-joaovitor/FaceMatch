import numpy as np
import pytest

from facematch.config import Settings
from facematch.db import Database
from facematch.models import PersonRecord
from facematch.recognition import Face

MODEL = "fake-model/fake-detector"


def make_person(person_id: int, name: str, **fields) -> PersonRecord:
    return PersonRecord(
        id=person_id,
        name=name,
        source_url=f"https://example.org/novo-procurado-item?id={person_id}",
        photo_url=f"https://example.org/{person_id}.jpg",
        **fields,
    )


class FakeEngine:
    """Stands in for FaceEngine, so tests don't need TensorFlow or model weights."""

    model_name = "fake-model"
    key = MODEL
    threshold = 0.3

    def __init__(self, faces: list[Face] | None = None):
        self.faces = faces or []

    def detect(self, image, whole_image_fallback: bool = False) -> list[Face]:
        return self.faces


@pytest.fixture
def settings(tmp_path) -> Settings:
    return Settings(data_dir=tmp_path)


@pytest.fixture
def db(settings) -> Database:
    db = Database(settings.db_path)
    settings.photos_dir.mkdir(parents=True)
    for person_id, name, nickname, vector in [
        (1, "Fulano de Tal", "Fulaninho", [1.0, 0.0, 0.0]),
        (2, "Beltrano da Silva", None, [0.0, 1.0, 0.0]),
        (3, "Sicrano Souza", "Sicra", None),  # not indexed
    ]:
        db.upsert_person(make_person(person_id, name, nickname=nickname), f"{person_id}.jpg")
        (settings.photos_dir / f"{person_id}.jpg").write_bytes(b"jpeg bytes")
        if vector:
            db.save_embedding(person_id, MODEL, np.array(vector))
    return db
