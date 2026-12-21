import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from facematch.api import create_app
from facematch.recognition import Face
from tests.conftest import FakeEngine


@pytest.fixture
def engine() -> FakeEngine:
    return FakeEngine()


@pytest.fixture
def client(settings, db, engine):
    with TestClient(create_app(settings, engine)) as client:
        yield client


def png_bytes() -> bytes:
    return cv2.imencode(".png", np.zeros((8, 8, 3), dtype=np.uint8))[1].tobytes()


def test_health(client):
    assert client.get("/api/health").json() == {"status": "ok"}


def test_stats(client):
    assert client.get("/api/stats").json() == {
        "persons": 3,
        "indexed": 2,
        "model": "fake-model",
        "threshold": 0.3,
    }


def test_list_persons(client):
    body = client.get("/api/persons", params={"limit": 2}).json()
    assert body["total"] == 3
    assert [p["id"] for p in body["items"]] == [3, 2]
    assert body["items"][0]["photo"] == "/api/persons/3/photo"


def test_search_persons(client):
    body = client.get("/api/persons", params={"q": "beltrano"}).json()
    assert [p["name"] for p in body["items"]] == ["Beltrano da Silva"]


def test_get_person(client):
    body = client.get("/api/persons/1").json()
    assert body["name"] == "Fulano de Tal"
    assert body["indexed"] is True
    assert client.get("/api/persons/3").json()["indexed"] is False
    assert client.get("/api/persons/999").status_code == 404


def test_get_photo(client):
    response = client.get("/api/persons/1/photo")
    assert response.status_code == 200
    assert response.content == b"jpeg bytes"
    assert client.get("/api/persons/999/photo").status_code == 404


def test_recognize_returns_match_and_candidates(client, engine):
    engine.faces = [
        Face(box=(5, 6, 7, 8), embedding=np.array([0.99, 0.05, 0.0])),  # close to Fulano
        Face(box=(0, 0, 4, 4), embedding=np.array([0.0, 0.0, 1.0])),  # nobody
    ]

    response = client.post("/api/recognize?top_k=2", files={"image": ("f.png", png_bytes())})

    assert response.status_code == 200
    first, second = response.json()["faces"]
    assert first["box"] == {"x": 5, "y": 6, "w": 7, "h": 8}
    assert first["match"]["person"]["name"] == "Fulano de Tal"
    assert [c["person"]["id"] for c in first["candidates"]] == [1, 2]
    assert second["match"] is None
    assert len(second["candidates"]) == 2


def test_recognize_with_no_faces(client):
    response = client.post("/api/recognize", files={"image": ("f.png", png_bytes())})
    assert response.json()["faces"] == []


def test_recognize_rejects_invalid_image(client):
    response = client.post("/api/recognize", files={"image": ("f.txt", b"hello")})
    assert response.status_code == 400


def test_recognize_is_rate_limited(settings, db, engine):
    settings.recognize_per_minute = 2
    with TestClient(create_app(settings, engine)) as client:
        codes = [
            client.post("/api/recognize", files={"image": ("f.png", png_bytes())}).status_code
            for _ in range(3)
        ]
    assert codes == [200, 200, 429]
