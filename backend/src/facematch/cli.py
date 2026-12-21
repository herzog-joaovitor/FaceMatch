"""Command-line entry point: ``facematch scrape | index | serve``."""

import argparse
import logging

from facematch.config import get_settings
from facematch.db import Database


def scrape() -> None:
    from facematch.scraper import scrape

    settings = get_settings()
    report = scrape(
        Database(settings.db_path), settings.photos_dir, settings.source_url, settings.request_delay
    )
    print(
        f"Listed {report.listed}, saved {report.saved}, "
        f"failed {report.failed}, removed {report.removed} no longer listed."
    )


def index() -> None:
    from facematch.recognition import FaceEngine, index_persons

    settings = get_settings()
    engine = FaceEngine(settings.model_name, settings.detector_backend, settings.distance_threshold)
    indexed, failed = index_persons(Database(settings.db_path), engine, settings.photos_dir)
    print(f"Indexed {indexed} faces, {failed} failed.")


def serve(host: str, port: int, reload: bool) -> None:
    import uvicorn

    uvicorn.run("facematch.main:app", host=host, port=port, reload=reload)


def main() -> None:
    parser = argparse.ArgumentParser(prog="facematch", description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("scrape", help="download the wanted list and photos into the database")
    commands.add_parser("index", help="compute face embeddings for photos not yet indexed")
    serve_parser = commands.add_parser("serve", help="run the REST API")
    serve_parser.add_argument("--host", default="127.0.0.1")
    serve_parser.add_argument("--port", type=int, default=8000)
    serve_parser.add_argument("--reload", action="store_true", help="restart on code changes")
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    if args.command == "scrape":
        scrape()
    elif args.command == "index":
        index()
    else:
        serve(args.host, args.port, args.reload)


if __name__ == "__main__":
    main()
