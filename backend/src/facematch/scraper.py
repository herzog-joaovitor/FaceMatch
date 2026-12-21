"""Scraper for the public wanted-persons list published by Disque Denúncia (Rio de Janeiro)."""

import hashlib
import logging
import re
import time
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from urllib.parse import urljoin, urlparse

import httpx
from bs4 import BeautifulSoup, Tag

from facematch.db import Database
from facematch.models import PersonRecord

log = logging.getLogger(__name__)

INDEX_PATH = "/novo-procurados"
PERSON_PATH = "/novo-procurado-item?id={id}"

# Labels on the detail page -> PersonRecord fields. Fields not listed (e.g. ID numbers) are
# deliberately not stored: face matching does not need them.
FIELD_LABELS = {
    "crimes": "crimes",
    "situação": "status",
    "apelido": "nickname",
    "facção": "faction",
    "função": "role",
    "atuação": "area",
    "nascimento": "birth_date",
    "naturalidade": "birthplace",
}


@dataclass
class ScrapeReport:
    listed: int = 0
    saved: int = 0
    failed: int = 0
    removed: int = 0


# --- Parsing --------------------------------------------------------------------


def _clean(text: str | None) -> str | None:
    """Collapse whitespace within each line and drop blank lines."""
    if not text:
        return None
    lines = (re.sub(r"\s+", " ", line).strip() for line in text.splitlines())
    return "\n".join(line for line in lines if line) or None


def parse_index(html: str) -> list[int]:
    """Return the ids of everyone on the wanted list, in page order."""
    soup = BeautifulSoup(html, "html.parser")
    container = soup.find(id="card-container") or soup
    ids: dict[int, None] = {}  # ordered set
    for link in container.select('a[href*="novo-procurado-item?id="]'):
        match = re.search(r"id=(\d+)", link["href"])
        if match:
            ids[int(match.group(1))] = None
    return list(ids)


def parse_person(html: str, person_id: int, url: str) -> PersonRecord:
    soup = BeautifulSoup(html, "html.parser")
    section = soup.find("section") or soup

    name = section.find("h1")
    if not name or not name.get_text(strip=True):
        raise ValueError(f"No name found on {url}")

    fields: dict[str, str | None] = {}
    for strong in section.find_all("strong"):
        label = strong.get_text(strip=True).rstrip(":").strip().lower()
        parent = strong.parent
        if label in FIELD_LABELS and isinstance(parent, Tag):
            strong.extract()
            fields[FIELD_LABELS[label]] = _clean(parent.get_text())

    history = None
    heading = section.find("h4", string=re.compile("Histórico"))
    if heading and (paragraph := heading.find_next_sibling("p")):
        history = _clean(paragraph.get_text("\n"))

    image = section.find("img")
    photo_url = urljoin(url, image["src"]) if image and image.get("src") else None

    return PersonRecord(
        id=person_id,
        name=_clean(name.get_text()),
        history=history,
        source_url=url,
        photo_url=photo_url,
        **fields,
    )


# --- Fetching -------------------------------------------------------------------


def _photo_filename(person_id: int, photo_url: str) -> str:
    """A filename that changes whenever the photo URL does."""
    suffix = PurePosixPath(urlparse(photo_url).path).suffix.lower() or ".jpg"
    digest = hashlib.sha1(photo_url.encode()).hexdigest()[:8]
    return f"{person_id}-{digest}{suffix}"


def _download_photo(client: httpx.Client, person: PersonRecord, photos_dir: Path) -> str | None:
    if not person.photo_url:
        return None
    filename = _photo_filename(person.id, person.photo_url)
    target = photos_dir / filename
    if not target.exists():
        response = client.get(person.photo_url)
        response.raise_for_status()
        for old in photos_dir.glob(f"{person.id}-*"):
            old.unlink()
        target.write_bytes(response.content)
    return filename


def scrape(db: Database, photos_dir: Path, base_url: str, delay: float = 0.5) -> ScrapeReport:
    """Fetch the wanted list and store every person and photo in the database.

    People who are no longer listed (e.g. because they were captured) are removed.
    """
    photos_dir.mkdir(parents=True, exist_ok=True)
    report = ScrapeReport()
    headers = {"User-Agent": "Mozilla/5.0 (compatible; facematch/1.0)"}

    with httpx.Client(headers=headers, timeout=30, follow_redirects=True) as client:
        index = client.get(urljoin(base_url, INDEX_PATH))
        index.raise_for_status()
        ids = parse_index(index.text)
        if not ids:
            raise RuntimeError("No one found on the wanted list: has the page layout changed?")
        report.listed = len(ids)
        log.info("Found %d people on the wanted list", len(ids))

        for n, person_id in enumerate(ids, 1):
            url = urljoin(base_url, PERSON_PATH.format(id=person_id))
            try:
                response = client.get(url)
                response.raise_for_status()
                person = parse_person(response.text, person_id, url)
                photo_file = _download_photo(client, person, photos_dir)
                db.upsert_person(person, photo_file)
                report.saved += 1
                log.info("[%d/%d] %s", n, len(ids), person.name)
            except (httpx.HTTPError, ValueError) as exc:
                report.failed += 1
                log.warning("[%d/%d] Failed to scrape %s: %s", n, len(ids), url, exc)
            time.sleep(delay)

    for removed in db.delete_persons_except(ids):
        if removed["photo_file"]:
            (photos_dir / removed["photo_file"]).unlink(missing_ok=True)
        report.removed += 1
    return report
