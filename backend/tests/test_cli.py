import sys

import pytest

from facematch import cli
from facematch.scraper import ScrapeReport
from tests.conftest import FakeEngine


@pytest.fixture
def run(monkeypatch, settings):
    monkeypatch.setattr(cli, "get_settings", lambda: settings)

    def run(*args):
        monkeypatch.setattr(sys, "argv", ["facematch", *args])
        cli.main()

    return run


def test_scrape(run, monkeypatch, settings, capsys):
    settings.source_url = "https://list.example"

    def scrape(db, photos_dir, base_url, delay):
        assert (db.path, photos_dir) == (settings.db_path, settings.photos_dir)
        assert base_url == "https://list.example"
        return ScrapeReport(listed=5, saved=4, failed=1, removed=2)

    monkeypatch.setattr("facematch.scraper.scrape", scrape)
    run("scrape")
    assert capsys.readouterr().out == "Listed 5, saved 4, failed 1, removed 2 no longer listed.\n"


def test_index(run, monkeypatch, db, capsys):
    monkeypatch.setattr("facematch.recognition.FaceEngine", lambda *settings: FakeEngine())
    run("index")
    # The fake engine finds no face, and only one of the three people wasn't indexed yet.
    assert capsys.readouterr().out == "Indexed 0 faces, 1 failed.\n"


def test_serve(run, monkeypatch):
    calls = []
    monkeypatch.setattr("uvicorn.run", lambda app, **options: calls.append((app, options)))
    run("serve", "--host", "0.0.0.0", "--port", "7860")  # as in the Dockerfile
    assert calls == [("facematch.main:app", {"host": "0.0.0.0", "port": 7860, "reload": False})]


def test_a_command_is_required(run):
    with pytest.raises(SystemExit):
        run()
