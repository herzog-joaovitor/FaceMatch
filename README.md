# FaceMatch

[![CI](https://github.com/herzog-joaovitor/FaceMatch/actions/workflows/ci.yml/badge.svg)](https://github.com/herzog-joaovitor/FaceMatch/actions/workflows/ci.yml)

**Face recognition against Rio de Janeiro's public wanted-persons list.**

**[Live demo](https://facematch.joaovitor-herzog.com)** · [API docs](https://api.64-181-171-239.sslip.io/docs) · [How it works](#how-it-works) · [Choosing the threshold](#choosing-the-threshold)

FaceMatch collects the wanted list published by [Disque Denúncia](https://www.disquedenuncia.org.br/novo-procurados) and builds a face index from it. A web app lets anyone upload a photo or use their camera: every face found is shown with the closest people on the list, how close each one is, and whether any is close enough to count as a possible match.

Built by [Leonan Maycon](https://github.com/LeonanMaycon) and [João Vitor](https://github.com/herzog-joaovitor) as our undergraduate thesis project (TCC).

## Highlights

- **End-to-end pipeline:** a scraper, an offline indexing step, a REST API and a web app, each with its own tests.
- **Fast matching:** each search is one vectorised cosine-distance comparison against every stored face, so it stays a single matrix product however long the list grows.
- **A threshold chosen from data:** measured on the real list rather than taken from the library's default, to keep false matches at zero (see [below](#choosing-the-threshold)).
- **Multi-face photos:** every face in an image is detected, boxed and matched separately.
- **Live camera mode:** faces are detected and followed in the browser on every frame (MediaPipe, WebAssembly), and each one is sent for recognition every few seconds, within the API's rate limit.
- **Bilingual interface:** Brazilian Portuguese by default, with a one-click switch to English.
- **Privacy by design:** uploaded photos are analysed in memory, never stored, and each visitor is rate-limited.
- **Self-hosted for free:** Docker Compose and Caddy (automatic HTTPS) on an Oracle Cloud Always Free server, with the frontend on Cloudflare Pages, deployed automatically from GitHub.

## How it works

```mermaid
flowchart LR
    A[disquedenuncia.org.br] -->|facematch scrape| B[(SQLite + photos)]
    B -->|facematch index| C[(Face embeddings)]
    D[Photo / webcam frame] -->|POST /api/recognize| E[FastAPI]
    C --> E
    E -->|faces + matches| F[React web app]
```

1. **Scrape.** Download each person's details and photo into SQLite. People who are no longer listed (e.g. because they were captured) are removed.
2. **Index.** Run each photo through [DeepFace](https://github.com/serengil/deepface) (Facenet512 by default) to get a 512-dimension embedding, computed once and stored.
3. **Recognise.** Detect the faces in an uploaded image, embed them, and find their nearest neighbours by cosine distance. A match is reported when the distance is under 0.20.
4. **Live mode.** In the browser, [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/face_detector)'s BlazeFace detector finds faces on every camera frame, and a small tracker keeps each face's box steady as it moves. A crop of each face goes through step 3 when it first appears, then again every few seconds, so the server only ever sees occasional small images, never a video stream.

   Detection runs on the CPU, on a copy of each frame scaled down to 480 pixels: a few milliseconds per frame, even on phones. MediaPipe's GPU mode is avoided on purpose, because on many phone GPUs it silently finds no faces. Add `?debug` to the page's URL to see the detector's input size, speed and confidence under the video.

### Choosing the threshold

DeepFace recommends 0.30 for Facenet512. On this dataset, that would let one in five listed people "match" someone *else* on the list, which is not acceptable for a public demo about wanted persons. We measured both detectors over all 192 photos:

| Detector        | Different people under 0.30 | Different people under 0.20 | Altered copies still matched at 0.20 |
| --------------- | --------------------------- | --------------------------- | ------------------------------------ |
| OpenCV (Haar)   | 15%                         | 1%                          | not measured                         |
| YuNet (default) | 20%                         | **0%**                      | **94%**                              |

"Altered copies" are a sample of the listed photos, mirrored, rotated 8°, halved in size and darkened. FaceMatch therefore uses YuNet with a 0.20 threshold: it misses some real matches, which matters far less here than flagging the wrong person. The list has one photo per person, so recall on genuinely different photos of the same person couldn't be measured.

## Tech stack

| Area       | Tools                                                                  |
| ---------- | ---------------------------------------------------------------------- |
| Backend    | Python 3.12, FastAPI, DeepFace (TensorFlow), OpenCV, NumPy, SQLite     |
| Scraping   | httpx, BeautifulSoup                                                   |
| Frontend   | React 19, TypeScript, Vite, MediaPipe Tasks (WebAssembly)              |
| Quality    | pytest, Vitest, Testing Library, Ruff, oxlint, Prettier, GitHub Actions |
| Deployment | Docker, Docker Compose, Caddy, Oracle Cloud, Cloudflare Pages          |

## Running it locally

You need [uv](https://docs.astral.sh/uv/) and Node.js 22+.

### Backend

```bash
cd backend
uv sync                      # install dependencies (TensorFlow is large: give it a minute)
uv run facematch scrape      # download the wanted list (~3 minutes)
uv run facematch index       # compute face embeddings (downloads model weights on first run)
uv run facematch serve       # API on http://127.0.0.1:8000, docs at /docs
```

Run the checks:

```bash
uv run pytest                # seconds: the face model and the source website are faked
uv run ruff check . && uv run ruff format --check .
```

### Frontend

With the backend running:

```bash
cd frontend
npm install
npm run dev                  # http://localhost:5173, proxies /api to the backend
npm test && npm run lint     # checks
npm run format               # Prettier
```

### What the tests cover

- **Scraper:** what it reads, stores and leaves out, failed pages, changed photos, people who left the list, and that nobody is deleted when the list can't be read.
- **Recognition and API:** the search, indexing, every endpoint, upload and rate limits, and which websites may call it.
- **Web app:** uploading, dropping and taking photos, the live camera, the list, both languages, and errors at each step.

They don't measure how accurate the face model is: that was done once, by hand, [on the real list](#choosing-the-threshold).

## API

Interactive OpenAPI docs are served at `/docs` ([live](https://api.64-181-171-239.sslip.io/docs)).

| Method | Endpoint                  | Description                                                  |
| ------ | ------------------------- | ------------------------------------------------------------ |
| GET    | `/api/health`             | Liveness check                                               |
| GET    | `/api/stats`              | Number of people and indexed faces, model and threshold      |
| GET    | `/api/persons`            | Paginated list; `q` searches name and nickname               |
| GET    | `/api/persons/{id}`       | Full details                                                 |
| GET    | `/api/persons/{id}/photo` | Photo                                                        |
| POST   | `/api/recognize`          | Multipart `image` → detected faces, best match, candidates   |

Example `POST /api/recognize` response:

```json
{
  "faces": [
    {
      "box": { "x": 212, "y": 98, "w": 141, "h": 141 },
      "match": { "person": { "id": 4223, "name": "…", "photo": "/api/persons/4223/photo", "…": "…" }, "distance": 0.08 },
      "candidates": [ { "person": { "…": "…" }, "distance": 0.08 }, { "person": { "…": "…" }, "distance": 0.41 } ]
    }
  ],
  "model": "Facenet512",
  "threshold": 0.2
}
```

`box` is in pixels of the uploaded image, ready to draw over it. `match` is `null` when no candidate is close enough. Images can be up to 10 MB. Errors have the shape `{"detail": "…"}`: 400 for something that isn't an image, 413 when it is too large, and 429 after too many in a minute.

### Calling it from a browser

```js
// Capture a webcam frame from a <video> element and send it for recognition.
const canvas = Object.assign(document.createElement("canvas"), {
  width: video.videoWidth,
  height: video.videoHeight,
});
canvas.getContext("2d").drawImage(video, 0, 0);
const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.8));

const form = new FormData();
form.append("image", blob, "frame.jpg");
const { faces } = await fetch("http://127.0.0.1:8000/api/recognize", { method: "POST", body: form })
  .then((r) => r.json());
```

CORS allows `localhost:5173` (Vite) and `localhost:3000` by default.

## Configuration

Settings come from environment variables or `backend/.env` (see [`.env.example`](backend/.env.example)).

| Variable                         | Default                  | Description                                                |
| -------------------------------- | ------------------------ | ---------------------------------------------------------- |
| `FACEMATCH_DATA_DIR`             | `data`                   | Where the database and photos are stored                   |
| `FACEMATCH_MODEL_NAME`           | `Facenet512`             | Any DeepFace model (`ArcFace`, `VGG-Face`, …)              |
| `FACEMATCH_DETECTOR_BACKEND`     | `yunet`                  | Face detector (`opencv`, `retinaface`, `mtcnn`, …)         |
| `FACEMATCH_DISTANCE_THRESHOLD`   | `0.20`                   | Maximum cosine distance for a match (see above)            |
| `FACEMATCH_SOURCE_URL`           | Disque Denúncia's site   | Where the list is scraped from                             |
| `FACEMATCH_CORS_ORIGINS`         | Vite and CRA dev servers | JSON list of allowed frontend origins                      |
| `FACEMATCH_REQUEST_DELAY`        | `0.5`                    | Seconds between requests while scraping                    |
| `FACEMATCH_RECOGNIZE_PER_MINUTE` | `20`                     | Recognitions allowed per visitor per minute (0 = no limit) |

Changing the model or detector needs a new `facematch index`. Embeddings are stored per model and detector, so you can switch back and forth.

## Deployment

The live demo runs at no cost:

- **Backend:** [`deploy/`](deploy/) runs the API with Docker Compose on an Oracle Cloud Always Free server (Ampere ARM), behind [Caddy](https://caddyserver.com/), which gets and renews the HTTPS certificate on its own. It needs about 1 GB of RAM. The server follows `main` and updates itself once the tests pass.
- **Frontend:** [Cloudflare Pages](https://pages.cloudflare.com/), connected to this repository: every push to `main` tests and builds `frontend/`, then deploys it. [`frontend/public/_headers`](frontend/public/_headers) lets browsers cache the hashed assets for a year.

To deploy the backend on any server with Docker, open ports 80 and 443, point a hostname at it, then:

```bash
cd deploy
cp .env.example .env         # set API_HOST and CORS_ORIGINS (the frontend's URL)
docker compose up -d --build
```

The image scrapes the list and indexes the faces at build time. Changing the backend's code does that again, but other updates reuse the data. To refresh it, rebuild without the cache:

```bash
docker compose build --no-cache api && docker compose up -d
```

To build the frontend yourself, set `VITE_API_URL` to the backend's URL, then serve `dist/` from any static host. On Cloudflare Pages, use `frontend` as the root directory, `npm test && npm run build` as the build command and `dist` as the output directory, and set `VITE_API_URL` and `NODE_VERSION=22` as environment variables.

```bash
cd frontend
VITE_API_URL=https://api.example.com npm run build
```

## Project structure

```
backend/
├── src/facematch/
│   ├── api.py           # FastAPI app and routes
│   ├── cli.py           # `facematch scrape | index | serve`
│   ├── config.py        # Settings (environment variables)
│   ├── db.py            # SQLite storage
│   ├── models.py        # Pydantic models
│   ├── recognition.py   # Face detection, embeddings, nearest-neighbour search
│   └── scraper.py       # Wanted-list scraper
├── tests/               # pytest suite
└── Dockerfile           # Production image with the data and embeddings built in
frontend/
└── src/
    ├── api.ts           # Typed API client
    ├── i18n.tsx         # Interface text in Portuguese and English
    ├── images.ts        # Turns camera frames into JPEGs to upload
    ├── live/tracker.ts  # Follows faces across video frames, schedules recognitions
    ├── App.tsx          # Page layout
    └── components/      # Scanner (upload/camera), LiveCamera, Lineup (results), WantedList, PersonDialog, language switch
deploy/
├── compose.yaml         # API + Caddy
└── Caddyfile            # HTTPS reverse proxy
```

## Responsible use

This is an academic project. The data is public, but it describes real people.

- Uploaded photos are analysed in memory and never stored, and each visitor is rate-limited.
- Live mode runs on the visitor's own camera, as a demonstration. It is not built or meant for surveillance cameras: at that scale, even a very low false-match rate would flag innocent people every day.
- Scraped data and photos stay on the server (`data/` is git-ignored) and are never committed.
- Only what matching needs is stored. ID numbers and warrant details are not stored.
- Face recognition makes mistakes, and it is less accurate for some demographics. A match is a lead to check against the official source, never an identification.

## Authors

- [Leonan Maycon](https://github.com/LeonanMaycon)
- [João Vitor](https://github.com/herzog-joaovitor)

## License

[MIT](LICENSE)
