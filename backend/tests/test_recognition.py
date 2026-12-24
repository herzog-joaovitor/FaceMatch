import sys
from types import ModuleType, SimpleNamespace

import cv2
import numpy as np
import pytest

from facematch.recognition import (
    Face,
    FaceEngine,
    FaceIndex,
    Recognizer,
    decode_image,
    index_persons,
)
from tests.conftest import MODEL, FakeEngine


def test_search_returns_closest_first_with_cosine_distance():
    index = FaceIndex(np.array([10, 20, 30]), np.array([[1, 0], [0, 1], [1, 1]], dtype=float))

    results = index.search(np.array([2.0, 0.1]), k=2)

    assert [pid for pid, _ in results] == [10, 30]
    assert results[0][1] == pytest.approx(1 - 2 / np.hypot(2, 0.1), abs=1e-6)


def test_search_is_scale_invariant():
    index = FaceIndex(np.array([1, 2]), np.array([[3.0, 4.0], [-4.0, 3.0]]))
    assert index.search(np.array([30.0, 40.0]), k=1) == [(1, pytest.approx(0.0, abs=1e-6))]


def test_search_on_empty_index_returns_nothing():
    index = FaceIndex(np.empty(0, dtype=np.int64), np.empty((0, 0)))
    assert len(index) == 0
    assert index.search(np.array([1.0, 0.0])) == []


def test_decode_image():
    ok, png = cv2.imencode(".png", np.zeros((4, 6, 3), dtype=np.uint8))
    assert decode_image(png.tobytes()).shape == (4, 6, 3)

    with pytest.raises(ValueError):
        decode_image(b"not an image")


def test_index_persons_keeps_the_largest_face_and_goes_on_after_a_failure(db, settings):
    class Engine(FakeEngine):
        def detect(self, image, whole_image_fallback=False):
            assert whole_image_fallback  # reference photos may be cropped too tightly to detect
            if image.name == "3.jpg":
                raise ValueError("unreadable")
            return super().detect(image)

    with db.connect() as conn:
        conn.execute("DELETE FROM embeddings")
    small = Face(box=(0, 0, 5, 5), embedding=np.array([0.0, 0.0, 1.0]))
    large = Face(box=(9, 9, 50, 50), embedding=np.array([0.0, 1.0, 0.0]))

    assert index_persons(db, Engine([small, large]), settings.photos_dir) == (2, 1)
    ids, vectors = db.load_embeddings(MODEL)
    assert ids.tolist() == [1, 2]
    assert vectors.tolist() == [[0, 1, 0], [0, 1, 0]]
    # Only the one that failed is left to try again.
    assert [p["id"] for p in db.persons_to_index(MODEL)] == [3]


def test_recognizer_picks_up_people_indexed_after_it_started(db):
    engine = FakeEngine([Face(box=(0, 0, 1, 1), embedding=np.array([0.0, 0.0, 1.0]))])
    recognizer = Recognizer(db, engine)
    db.save_embedding(3, MODEL, np.array([0.0, 0.0, 1.0]))

    ((_, matches),) = recognizer.recognize(np.zeros((2, 2, 3)), k=1)

    assert matches == [(3, pytest.approx(0))]


@pytest.fixture
def deepface(monkeypatch):
    """Stands in for DeepFace, which finds one clear face and one it isn't sure is a face."""
    area = {"x": 1, "y": 2, "w": 3, "h": 4}
    fake = SimpleNamespace(
        calls=[],
        results=[
            {"face_confidence": 0.9, "facial_area": area, "embedding": [1.0, 0.0]},
            {"face_confidence": 0, "facial_area": area, "embedding": [0.0, 1.0]},
        ],
    )

    def represent(image, **options):
        fake.calls.append((image, options))
        return fake.results

    package, modules, verification = map(
        ModuleType, ("deepface", "deepface.modules", "deepface.modules.verification")
    )
    package.DeepFace = SimpleNamespace(represent=represent)
    verification.find_threshold = lambda model, metric: 0.3
    for module in (package, modules, verification):
        monkeypatch.setitem(sys.modules, module.__name__, module)
    return fake


def test_engine_ignores_what_deepface_is_not_sure_is_a_face(deepface, tmp_path):
    engine = FaceEngine("Facenet512", "yunet", threshold=0.2)

    (face,) = engine.detect(tmp_path / "photo.jpg")

    assert (face.box, face.embedding.tolist()) == ((1, 2, 3, 4), [1.0, 0.0])
    image, options = deepface.calls[0]
    assert image == str(tmp_path / "photo.jpg")
    assert (options["model_name"], options["detector_backend"]) == ("Facenet512", "yunet")
    assert len(engine.detect("photo.jpg", whole_image_fallback=True)) == 2


def test_engine_uses_the_recommended_threshold_unless_told_otherwise(deepface):
    assert FaceEngine("Facenet512", "yunet").threshold == 0.3
    assert FaceEngine("Facenet512", "yunet", threshold=0.0).threshold == 0.0
