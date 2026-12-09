# IIIF OCR Compare (MVP)

Simple MVP web app to compare OCR outputs for one IIIF page:
- Azure Document Intelligence
- Tesseract
- Optional Azure OpenAI post-refine pass

Outputs side-by-side text, overlap stats, and a basic word diff.
Also reports whether Azure detected handwritten content on the compared page.
Also includes viewer options below results:
- OpenSeadragon (in-app pan/zoom)
- Universal Viewer (embedded)
Includes basic OCR text search/highlighting across Azure and Tesseract outputs.
Search also calls a minimal IIIF Search-style API and overlays hit boxes in the in-app viewer.
Universal Viewer is served locally from the backend (`/uv/uv.html`) so it can consume local IIIF manifest/search endpoints.
IIIF page images are proxied through the backend (`/api/image/proxy`) to avoid browser tainted-image/WebGL issues.

## Stack

- Frontend: React + Vite
- Backend: Node + Express (single service)
- State: in-memory only (no DB)

## Prerequisites

- Node.js 18+
- Tesseract installed and available on PATH (`tesseract --version`)
- Azure Document Intelligence resource + key

## Quick setup (<10 min)

1. Install deps:

   ```bash
   npm install
   ```

2. Create env file:

   ```bash
   cp .env.example .env
   ```

3. Fill in Azure values in `.env`.
   - Optional (only if you enable AI refine in UI):
     - `AZURE_OPENAI_ENDPOINT`
     - `AZURE_OPENAI_KEY`
     - `AZURE_OPENAI_DEPLOYMENT`
     - `AZURE_OPENAI_API_VERSION`
   - If ports conflict, also change:
     - `PORT` (API, default `3001`)
     - `VITE_DEV_PORT` (frontend, default `5173`)
     - `VITE_API_PROXY_TARGET` (usually `http://localhost:<PORT>`)

4. Start app:

   ```bash
   npm run dev
   ```

5. Open:
   - Frontend: `http://localhost:<VITE_DEV_PORT>`
   - API: `http://localhost:<PORT>`

## Docker (single-container deploy)

Prerequisite: Docker Desktop running.

1. Build image:

   ```bash
   docker build -t iiif-ocr-compare .
   ```

2. Run container:

   ```bash
   docker run --rm -p 3001:3001 \
     -e AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT="https://YOUR-RESOURCE.cognitiveservices.azure.com/" \
     -e AZURE_DOCUMENT_INTELLIGENCE_KEY="YOUR_AZURE_KEY" \
     -e AZURE_DOCUMENT_INTELLIGENCE_MODEL="prebuilt-read" \
     -e TESSERACT_LANG="eng" \
     iiif-ocr-compare
   ```

3. Open app:
   - `http://localhost:3001`

## Deploy on Render

This repo includes a Render Blueprint file: [render.yaml](/Users/lawans/Documents/02_Misc/ocr-compare-er/render.yaml).

1. Push this repo to GitHub.
2. In Render, choose **New +** → **Blueprint**.
3. Connect the repo and deploy.
4. In Render service environment, set:
   - `AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT`
   - `AZURE_DOCUMENT_INTELLIGENCE_KEY`
5. After deploy, open the Render service URL.

Notes:
- `PORT` is provided automatically by Render.
- `AZURE_DOCUMENT_INTELLIGENCE_MODEL` defaults to `prebuilt-read`.
- `TESSERACT_LANG` defaults to `eng`.

## API (tiny surface)

- `POST /api/manifest/load`
  - body: `{ "manifestUrl": "..." }`
- `POST /api/ocr/compare`
  - body: `{ "pageId": "...", "pageLabel": "...", "imageUrl": "...", "aiRefine": { "enabled": true, "prompt": "optional prompt" } }`
- `GET /api/iiif/search/<runId>?q=<term>`
  - returns IIIF Search-style annotations + hit boxes for the latest Azure OCR run
- `GET /api/iiif/manifest?runId=<runId>`
  - returns a generated IIIF manifest wired to the run-specific search service
- `GET /api/image/proxy?url=<imageUrl>`
  - fetches remote image bytes via backend for same-origin viewer rendering

## Tests

```bash
npm test
```

Includes:
- unit tests for text overlap/diff utility
- integration test for compare API happy path (mocked OCR)

## Minimal folder structure

```text
.
├── client/                 # React app
│   └── src/
│       ├── components/     # UI components
│       └── lib/            # API and UI helpers
├── server/                 # Express API
│   └── src/
│       ├── routes/         # Route modules
│       ├── services/       # OCR + IIIF services
│       └── utils/          # Shared helpers
├── .env.example
├── Dockerfile
├── package.json            # workspace + single dev command
└── README.md
```

## Error behavior in MVP

- Invalid manifest URL or unsupported manifest shape => clear 400 error
- OCR failures => clear 502 error
- Azure throttling (429) => explicit retry message
- Azure OpenAI refine not configured (when enabled) => clear configuration error

## Next steps for scaling

1. Add queue + worker for OCR jobs
2. Persist job/results in DB
3. Add auth + per-user quotas
4. Add multi-page batching and progress tracking
