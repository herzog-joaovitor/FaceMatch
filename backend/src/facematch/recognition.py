"""Face detection, embedding and matching.

Each reference photo is turned into an embedding (a vector describing the face) once, when
indexing. Recognising a face is then a single nearest-neighbour search over those vectors,
instead of a pairwise comparison against every photo.
"""

import logging
import threading
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

from facematch.db import Database

log = logging.getLogger(__name__)


@dataclass
class Face:
    box: tuple[int, int, int, int]  # x, y, width, height
    embedding: np.ndarray


def _normalize(vectors: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(vectors, axis=-1, keepdims=True)
    return vectors / np.where(norms == 0, 1, norms)


def decode_image(data: bytes) -> np.ndarray:
    """Decode an encoded image (JPEG, PNG, ...) into a BGR array."""
    image = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError("Not a valid image")
    return image


class FaceIndex:
    """Nearest-neighbour search over face embeddings, by cosine distance."""

    def __init__(self, ids: np.ndarray, vectors: np.ndarray):
        self.ids = ids
        self.vectors = _normalize(vectors.astype(np.float32)) if len(ids) else vectors

    def __len__(self) -> int:
        return len(self.ids)

    def search(self, embedding: np.ndarray, k: int = 3) -> list[tuple[int, float]]:
        """Return up to ``k`` (person id, distance) pairs, closest first."""
        if not len(self):
            return []
        distances = 1 - self.vectors @ _normalize(embedding.astype(np.float32))
        best = np.argsort(distances)[:k]
        return [(int(self.ids[i]), float(distances[i])) for i in best]


class FaceEngine:
    """Wraps DeepFace. TensorFlow is imported lazily, so the rest of the app starts fast."""

    def __init__(self, model_name: str, detector_backend: str, threshold: float | None = None):
        from deepface.modules.verification import find_threshold

        self.model_name = model_name
        self.detector_backend = detector_backend
        # Embeddings depend on both the model and the detector (which crops and aligns faces).
        self.key = f"{model_name}/{detector_backend}"
        self.threshold = (
            threshold if threshold is not None else find_threshold(model_name, "cosine")
        )
        self._lock = threading.Lock()  # DeepFace models are not safe to call concurrently

    def warm_up(self) -> None:
        """Load the model weights (downloaded on first use)."""
        from deepface import DeepFace

        DeepFace.build_model(self.model_name)

    def detect(
        self, image: np.ndarray | str | Path, whole_image_fallback: bool = False
    ) -> list[Face]:
        """Find every face in ``image`` and compute its embedding.

        With ``whole_image_fallback``, an image where no face is detected is treated as a
        single face. This suits tightly cropped reference photos.
        """
        from deepface import DeepFace

        if isinstance(image, Path):
            image = str(image)
        with self._lock:
            results = DeepFace.represent(
                image,
                model_name=self.model_name,
                detector_backend=self.detector_backend,
                enforce_detection=False,
            )
        faces = []
        for result in results:
            # With enforce_detection=False, DeepFace returns the whole image with a
            # confidence of 0 when it finds no face.
            if result["face_confidence"] > 0 or whole_image_fallback:
                area = result["facial_area"]
                box = (area["x"], area["y"], area["w"], area["h"])
                faces.append(Face(box=box, embedding=np.asarray(result["embedding"])))
        return faces


class Recognizer:
    """Matches faces in an image against the indexed wanted persons."""

    def __init__(self, db: Database, engine: FaceEngine):
        self.db = db
        self.engine = engine
        self.reload()

    def reload(self) -> None:
        self.index = FaceIndex(*self.db.load_embeddings(self.engine.key))
        log.info("Loaded %d face embeddings (%s)", len(self.index), self.engine.key)

    def recognize(
        self, image: np.ndarray, k: int = 3
    ) -> list[tuple[Face, list[tuple[int, float]]]]:
        # Pick up embeddings added (e.g. by `facematch index`) since the server started.
        if self.db.count(self.engine.key)[1] != len(self.index):
            self.reload()
        return [(face, self.index.search(face.embedding, k)) for face in self.engine.detect(image)]


def index_persons(db: Database, engine: FaceEngine, photos_dir: Path) -> tuple[int, int]:
    """Compute embeddings for persons who don't have one yet. Returns (indexed, failed)."""
    pending = db.persons_to_index(engine.key)
    log.info("%d photos to index with %s", len(pending), engine.key)
    indexed = failed = 0
    for n, person in enumerate(pending, 1):
        try:
            faces = engine.detect(photos_dir / person["photo_file"], whole_image_fallback=True)
            largest = max(faces, key=lambda f: f.box[2] * f.box[3])
        except Exception as exc:  # DeepFace raises a variety of errors on unreadable images
            log.warning("[%d/%d] %s: %s", n, len(pending), person["name"], exc)
            failed += 1
            continue
        db.save_embedding(person["id"], engine.key, largest.embedding)
        indexed += 1
        log.info("[%d/%d] %s", n, len(pending), person["name"])
    return indexed, failed
