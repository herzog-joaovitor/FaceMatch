"""Data models shared by the scraper, the database layer and the API."""

from pydantic import BaseModel


class PersonRecord(BaseModel):
    """A wanted person as scraped from the source site."""

    id: int
    name: str
    nickname: str | None = None
    status: str | None = None
    crimes: str | None = None
    faction: str | None = None
    role: str | None = None
    area: str | None = None
    birth_date: str | None = None
    birthplace: str | None = None
    history: str | None = None
    source_url: str
    photo_url: str | None = None


# --- API responses ------------------------------------------------------------


class PersonSummary(BaseModel):
    id: int
    name: str
    nickname: str | None
    status: str | None
    faction: str | None
    photo: str
    """API path of the person's photo."""


class Person(PersonSummary):
    crimes: str | None
    role: str | None
    area: str | None
    birth_date: str | None
    birthplace: str | None
    history: str | None
    source_url: str
    indexed: bool
    """Whether a face embedding exists for this person, i.e. whether they can be matched."""


class PersonPage(BaseModel):
    items: list[PersonSummary]
    total: int
    limit: int
    offset: int


class Box(BaseModel):
    x: int
    y: int
    w: int
    h: int


class Candidate(BaseModel):
    person: PersonSummary
    distance: float
    """Cosine distance between the faces: lower is more similar."""


class DetectedFace(BaseModel):
    box: Box
    match: Candidate | None
    """The closest candidate, if its distance is under the threshold."""
    candidates: list[Candidate]
    """The closest people, best first, whether or not they pass the threshold."""


class RecognitionResult(BaseModel):
    faces: list[DetectedFace]
    model: str
    threshold: float


class Stats(BaseModel):
    persons: int
    indexed: int
    model: str
    threshold: float
