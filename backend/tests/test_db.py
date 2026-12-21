import numpy as np

from tests.conftest import MODEL, make_person


def test_list_persons_searches_name_and_nickname(db):
    rows, total = db.list_persons("fulan", limit=10, offset=0)
    assert total == 1 and rows[0]["name"] == "Fulano de Tal"

    rows, total = db.list_persons("sicra", limit=10, offset=0)
    assert total == 1 and rows[0]["id"] == 3


def test_list_persons_paginates_newest_first(db):
    rows, total = db.list_persons(None, limit=2, offset=0)
    assert total == 3
    assert [r["id"] for r in rows] == [3, 2]


def test_count_and_persons_to_index(db):
    assert db.count(MODEL) == (3, 2)
    assert [p["id"] for p in db.persons_to_index(MODEL)] == [3]


def test_load_embeddings_round_trips(db):
    ids, vectors = db.load_embeddings(MODEL)
    assert ids.tolist() == [1, 2]
    np.testing.assert_array_equal(vectors[0], [1, 0, 0])


def test_changing_photo_invalidates_embedding(db):
    db.upsert_person(make_person(1, "Fulano de Tal"), "1.jpg")  # same photo URL
    assert db.count(MODEL) == (3, 2)

    person = make_person(1, "Fulano de Tal").model_copy(update={"photo_url": "https://x/new.jpg"})
    db.upsert_person(person, "1-new.jpg")
    assert db.count(MODEL) == (3, 1)


def test_delete_persons_except_removes_unlisted_and_their_embeddings(db):
    removed = db.delete_persons_except([2, 3])
    assert [r["id"] for r in removed] == [1]
    assert db.count(MODEL) == (2, 1)
