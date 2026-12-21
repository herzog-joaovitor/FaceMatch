"""REST API. Interactive documentation is served at /docs."""

import threading
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import APIRouter, FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from facematch.config import Settings, get_settings
from facematch.db import Database
from facematch.models import (
    Box,
    Candidate,
    DetectedFace,
    Person,
    PersonPage,
    PersonSummary,
    RecognitionResult,
    Stats,
)
from facematch.recognition import FaceEngine, Recognizer, decode_image

MAX_UPLOAD_BYTES = 10 * 1024 * 1024


class RateLimiter:
    """Allows ``limit`` requests per client in any ``window``-second span."""

    def __init__(self, limit: int, window: float = 60.0):
        self.limit = limit
        self.window = window
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def allow(self, client: str) -> bool:
        if self.limit <= 0:
            return True
        now = time.monotonic()
        with self._lock:
            hits = self._hits[client]
            while hits and now - hits[0] > self.window:
                hits.popleft()
            if len(hits) >= self.limit:
                return False
            hits.append(now)
            return True


def _summary(row: dict) -> PersonSummary:
    return PersonSummary.model_validate({**row, "photo": f"/api/persons/{row['id']}/photo"})


def create_app(settings: Settings | None = None, engine: FaceEngine | None = None) -> FastAPI:
    settings = settings or get_settings()
    db = Database(settings.db_path)
    limiter = RateLimiter(settings.recognize_per_minute)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        face_engine = engine
        if face_engine is None:
            face_engine = FaceEngine(
                settings.model_name, settings.detector_backend, settings.distance_threshold
            )
            face_engine.warm_up()
        app.state.recognizer = Recognizer(db, face_engine)
        yield

    app = FastAPI(
        title="FaceMatch API",
        description="Face recognition against Rio de Janeiro's public wanted-persons list.",
        version="1.0.0",
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "POST"],
        allow_headers=["*"],
    )
    api = APIRouter(prefix="/api")

    @api.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @api.get("/stats")
    def stats(request: Request) -> Stats:
        engine: FaceEngine = request.app.state.recognizer.engine
        persons, indexed = db.count(engine.key)
        return Stats(
            persons=persons, indexed=indexed, model=engine.model_name, threshold=engine.threshold
        )

    @api.get("/persons")
    def list_persons(
        q: Annotated[str | None, Query(description="Search by name or nickname")] = None,
        limit: Annotated[int, Query(ge=1, le=100)] = 24,
        offset: Annotated[int, Query(ge=0)] = 0,
    ) -> PersonPage:
        rows, total = db.list_persons(q, limit, offset)
        return PersonPage(
            items=[_summary(r) for r in rows], total=total, limit=limit, offset=offset
        )

    @api.get("/persons/{person_id}", responses={404: {"description": "Person not found"}})
    def get_person(person_id: int, request: Request) -> Person:
        row = db.get_person(person_id, request.app.state.recognizer.engine.key)
        if not row:
            raise HTTPException(404, "Person not found")
        return Person.model_validate({**_summary(row).model_dump(), **row})

    @api.get(
        "/persons/{person_id}/photo",
        response_class=FileResponse,
        responses={404: {"description": "Photo not found"}},
    )
    def get_photo(person_id: int) -> FileResponse:
        row = db.get_persons([person_id]).get(person_id)
        path = settings.photos_dir / row["photo_file"] if row and row["photo_file"] else None
        if not path or not path.exists():
            raise HTTPException(404, "Photo not found")
        return FileResponse(path, headers={"Cache-Control": "public, max-age=86400"})

    @api.post(
        "/recognize",
        responses={
            400: {"description": "Invalid image"},
            413: {"description": "Image too large"},
            429: {"description": "Rate limit exceeded"},
        },
    )
    def recognize(
        request: Request,
        image: Annotated[UploadFile, File(description="A photo or webcam frame (JPEG, PNG...)")],
        top_k: Annotated[int, Query(ge=1, le=10, description="Candidates per face")] = 3,
    ) -> RecognitionResult:
        """Detect every face in the image and find the closest wanted persons for each."""
        if not limiter.allow(request.client.host if request.client else "unknown"):
            raise HTTPException(
                429, "Too many photos in a short time. Wait a minute and try again."
            )
        data = image.file.read(MAX_UPLOAD_BYTES + 1)
        if len(data) > MAX_UPLOAD_BYTES:
            raise HTTPException(413, "Image too large (max 10 MB)")
        try:
            frame = decode_image(data)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

        recognizer: Recognizer = request.app.state.recognizer
        results = recognizer.recognize(frame, top_k)
        people = db.get_persons({pid for _, matches in results for pid, _ in matches})
        threshold = recognizer.engine.threshold

        faces = []
        for face, matches in results:
            candidates = [
                Candidate(person=_summary(people[pid]), distance=round(dist, 4))
                for pid, dist in matches
                if pid in people
            ]
            match = candidates[0] if candidates and candidates[0].distance <= threshold else None
            x, y, w, h = face.box
            faces.append(
                DetectedFace(box=Box(x=x, y=y, w=w, h=h), match=match, candidates=candidates)
            )
        return RecognitionResult(
            faces=faces, model=recognizer.engine.model_name, threshold=threshold
        )

    app.include_router(api)
    return app
