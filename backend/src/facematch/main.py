"""ASGI entry point: ``uvicorn facematch.main:app``."""

from facematch.api import create_app

app = create_app()
