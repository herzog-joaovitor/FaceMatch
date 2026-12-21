import cv2
import numpy as np
import pytest

from facematch.recognition import FaceIndex, decode_image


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
