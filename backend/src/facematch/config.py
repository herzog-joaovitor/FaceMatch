"""Runtime settings, read from environment variables prefixed with ``FACEMATCH_``."""

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="FACEMATCH_", env_file=".env", extra="ignore")

    data_dir: Path = Path("data")

    # Scraper
    source_url: str = "https://www.disquedenuncia.org.br"
    request_delay: float = 0.5  # seconds between requests, to be polite to the source site

    # Face recognition (see https://github.com/serengil/deepface for the options)
    model_name: str = "Facenet512"
    detector_backend: str = "yunet"
    # Maximum cosine distance for a match. DeepFace recommends 0.30 for Facenet512, but on this
    # dataset that lets 1 in 5 listed people "match" someone else on the list. At 0.20 none do,
    # while 94% of altered copies (mirrored, rotated, scaled, darkened) still match their original.
    # None = DeepFace's recommended value for the model.
    distance_threshold: float | None = 0.20

    # API
    recognize_per_minute: int = 20  # per client IP, to protect a public deployment; 0 = no limit
    cors_origins: list[str] = ["http://localhost:5173", "http://localhost:3000"]

    @property
    def db_path(self) -> Path:
        return self.data_dir / "facematch.db"

    @property
    def photos_dir(self) -> Path:
        return self.data_dir / "photos"


@lru_cache
def get_settings() -> Settings:
    return Settings()
