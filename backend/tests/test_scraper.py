from pathlib import Path

import pytest

from facematch.scraper import _photo_filename, parse_index, parse_person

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
