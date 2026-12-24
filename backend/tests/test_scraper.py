from functools import partial
from pathlib import Path
from types import SimpleNamespace

import httpx
import pytest

from facematch.scraper import ScrapeReport, _photo_filename, parse_index, parse_person, scrape

FIXTURES = Path(__file__).parent / "fixtures"
URL = "https://www.example.org/novo-procurado-item?id=102"


def test_parse_index_returns_unique_ids_in_order_and_skips_captured():
    html = (FIXTURES / "index.html").read_text(encoding="utf-8")
    assert parse_index(html) == [102, 101]


def test_parse_person_extracts_labelled_fields():
    person = parse_person((FIXTURES / "person.html").read_text(encoding="utf-8"), 102, URL)

    assert person.id == 102
    assert person.name == "Fulano de Tal"
    assert person.nickname == "Fulaninho"
    assert person.status == "Foragido do Sistema Penitenciário"
    assert person.crimes == (
        "1 - Roubo (Art. 157 do Código Penal)\n2 - Receptação (Art. 180 do Código Penal)"
    )
    assert person.faction == "Facção Exemplo"
    assert person.role == "Gerente"
    assert person.area == "Centro - RJ"
    assert person.birth_date == "01/01/1990"
    assert person.birthplace == "Rio de Janeiro - RJ"
    assert person.history == "Primeira linha do histórico.\nSegunda linha."
    assert person.source_url == URL
    assert person.photo_url == "https://www.example.org/uploaded/arquivos/1_1_2026__0_fulano.png"


def test_parse_person_does_not_store_id_numbers():
    person = parse_person((FIXTURES / "person.html").read_text(encoding="utf-8"), 102, URL)
    assert "00.000.000-0" not in person.model_dump_json()


def test_parse_person_without_name_raises():
    with pytest.raises(ValueError):
        parse_person("<section><p>empty</p></section>", 1, URL)


def test_photo_filename_changes_with_url():
    a = _photo_filename(7, "https://x.org/a b.PNG")
    b = _photo_filename(7, "https://x.org/other.png")
    assert a.startswith("7-") and a.endswith(".png")
    assert a != b


SITE = "https://www.example.org"
PHOTO = "/uploaded/arquivos/1_1_2026__0_fulano.png"  # in person.html


@pytest.fixture
def site(monkeypatch):
    """The source website, answering from ``pages``: path -> (status, body)."""
    index = (FIXTURES / "index.html").read_text(encoding="utf-8")
    person = (FIXTURES / "person.html").read_text(encoding="utf-8")
    pages = {
        "/novo-procurados": (200, index),
        "/novo-procurado-item?id=101": (200, person),
        "/novo-procurado-item?id=102": (200, person),
        PHOTO: (200, "a photo"),
    }
    requests = []

    def answer(request: httpx.Request) -> httpx.Response:
        path = request.url.raw_path.decode()
        requests.append(path)
        status, body = pages.get(path, (404, ""))
        return httpx.Response(status, text=body)

    client = partial(httpx.Client, transport=httpx.MockTransport(answer))
    monkeypatch.setattr("facematch.scraper.httpx.Client", client)
    return SimpleNamespace(pages=pages, requests=requests)


def run(db, settings):
    return scrape(db, settings.photos_dir, SITE, delay=0)


def test_scrape_stores_everyone_listed_and_removes_the_rest(site, db, settings):
    report = run(db, settings)

    assert report == ScrapeReport(listed=2, saved=2, failed=0, removed=3)
    people, total = db.list_persons(None, 10, 0)
    assert [p["id"] for p in people] == [102, 101]
    assert (settings.photos_dir / people[0]["photo_file"]).read_text() == "a photo"
    # The photos of people no longer listed are gone too.
    assert len(list(settings.photos_dir.iterdir())) == total == 2


def test_scrape_goes_on_after_a_page_fails(site, db, settings):
    site.pages["/novo-procurado-item?id=102"] = (500, "")
    report = run(db, settings)
    assert (report.saved, report.failed) == (1, 1)
    assert db.get_persons([101, 102]).keys() == {101}


def test_scrape_keeps_someone_whose_page_fails_but_who_is_still_listed(site, db, settings):
    run(db, settings)
    site.pages["/novo-procurado-item?id=102"] = (500, "")
    assert run(db, settings).removed == 0
    assert db.get_persons([102])


def test_scrape_downloads_a_photo_again_only_when_it_changes(site, db, settings):
    run(db, settings)
    site.requests.clear()
    run(db, settings)
    assert PHOTO not in site.requests

    url = "/novo-procurado-item?id=102"
    site.pages[url] = (200, site.pages[url][1].replace("0_fulano.png", "0_new.png"))
    site.pages[PHOTO.replace("0_fulano", "0_new")] = (200, "a newer photo")
    run(db, settings)
    (photo,) = settings.photos_dir.glob("102-*")
    assert photo.read_text() == "a newer photo"


@pytest.mark.parametrize("answer", [(200, "<html>A new layout</html>"), (503, "")])
def test_scrape_deletes_nobody_when_the_list_cannot_be_read(site, db, settings, answer):
    site.pages["/novo-procurados"] = answer
    with pytest.raises((RuntimeError, httpx.HTTPStatusError)):
        run(db, settings)
    assert db.count("any")[0] == 3
