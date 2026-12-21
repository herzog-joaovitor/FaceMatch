# FaceMatch API, listening on port 7860. deploy/compose.yaml runs it behind Caddy for HTTPS.
FROM python:3.12-slim

COPY --from=ghcr.io/astral-sh/uv:0.13 /uv /bin/uv
RUN useradd --create-home --uid 1000 app
USER app
WORKDIR /home/app/backend

ENV PATH=/home/app/backend/.venv/bin:$PATH \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    FACEMATCH_DATA_DIR=/home/app/data \
    DEEPFACE_HOME=/home/app \
    FORWARDED_ALLOW_IPS=* \
    TF_CPP_MIN_LOG_LEVEL=2

# Dependencies first, so code changes don't reinstall TensorFlow.
COPY --chown=app pyproject.toml uv.lock .python-version ./
RUN uv sync --locked --no-dev --no-install-project
COPY --chown=app src ./src
RUN uv sync --locked --no-dev

# Bake the wanted list and face embeddings into the image (rebuild to refresh them).
RUN facematch scrape && facematch index

EXPOSE 7860
CMD ["facematch", "serve", "--host", "0.0.0.0", "--port", "7860"]
