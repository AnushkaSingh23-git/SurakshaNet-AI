# SurakshaNet AI — Public Safety Analysis Platform

SurakshaNet AI is a web-based public safety prototype designed to analyze potentially suspicious text and images and present the analysis results through an interactive interface.

## Features

- **Text Analysis:** Submit text for analysis through the backend API.
- **Image Analysis:** Upload an image for analysis using the image-analysis endpoint.
- **Result Dashboard:** View analysis results through a structured frontend interface.
- **Police Dashboard:** Provides a dedicated interface for viewing safety-related information.
- **Interactive Visualizations:** Includes heatmap and network-graph components to present information visually.

## Tech Stack

**Frontend:** React, JavaScript, CSS  
**Backend:** Python, FastAPI  
**Data Visualization:** React Simple Maps, React Flow  
**Tools:** Git, GitHub, VS Code

## Project Structure

```text
SurakshaNet-AI/
├── frontend/
│   └── src/
│       ├── components/
│       └── ...
├── backend/
│   └── ...
└── README.md
```

## Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/AnushkaSingh23-git/SurakshaNet-AI.git
cd SurakshaNet-AI
```

### 2. Set up the backend

```bash
cd backend
python3 -m venv venv
source venv/bin/activate
python3 -m pip install -r requirements.txt
```

Start the FastAPI server using the command configured for your backend entry point. For example, if the file is `main.py`:

```bash
uvicorn main:app --reload
```

Open `http://127.0.0.1:8000/docs` to explore the API documentation.

### 3. Set up the frontend

Open a new terminal:

```bash
cd frontend
npm install
npm run dev
```

Open the local URL displayed by Vite in your terminal.

## API Endpoints

| Endpoint | Purpose |
|---|---|
| `/analyze` | Text or data analysis |
| `/analyze-image` | Image analysis |

Refer to the backend implementation and `/docs` for the exact request formats and response fields.

## Future Improvements

- Integrate and evaluate reliable detection models.
- Improve analysis explanations and result visualization.
- Add authentication, logging and deployment support.
- Evaluate the system using a labeled test dataset.

## Project Status

Prototype under development.

## Contributors

Developed as a software project focused on public safety analysis and interactive data visualization.
=======
# SurakshaNet AI

AI-powered cyber-fraud detection and case management for citizens and police in India.

- **Citizens** check suspicious messages, links and screenshots with Claude AI, report scams, and follow each case on **My Reports**.
- **Police** work from a live command center: server-side search and filters, case assignment, internal notes, an audit trail, a city heatmap, and a fraud-network graph that links cases sharing a phone number, UPI ID, website or email.

| Part | Stack | Folder |
| --- | --- | --- |
| Frontend | React 19, Vite, Tailwind, framer-motion | `frontend/` |
| Backend | FastAPI, MongoDB, Claude API (Anthropic SDK) | `backend/` |

## How detection works

1. **Claude AI** (`claude-opus-5-5`) analyses the content when `ANTHROPIC_API_KEY` is set. It returns structured JSON and reads screenshots directly, so no OCR is needed. The scam text is passed to it as untrusted data.
2. **The keyword engine** always runs. It extracts phone numbers, UPI IDs, links and emails exactly. If it finds strong scam signals, Claude's verdict can't be lowered to "Low" risk.
3. If Claude is unavailable (no key, an outage, the daily budget is used up, or a refusal), the keyword engine's result is used. Screenshots then fall back to Tesseract OCR. The result shows which engine produced it.

Every analysis is stored on the server. A citizen's report sends only the `analysis_id`, so a report can't be forged with a fake risk level.

## Run with Docker (everything)

```bash
echo "SECRET_KEY=$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')" > .env
echo "POLICE_EMAIL=officer@police.gov.in" >> .env
echo "POLICE_PASSWORD=choose-a-strong-password" >> .env
echo "ANTHROPIC_API_KEY=sk-ant-..." >> .env     # optional: enables Claude AI
docker compose up --build
```

The frontend runs at http://localhost:8080, the API at http://localhost:8000, and the API docs at http://localhost:8000/docs.

## Run locally (development)

**Backend**

```bash
cd backend
cp .env.example .env            # fill in MONGO_URL, SECRET_KEY, POLICE_*, optionally ANTHROPIC_API_KEY
python -m venv ../.venv && source ../.venv/bin/activate
pip install -r requirements-dev.txt
set -a && source .env && set +a
uvicorn app:app --reload        # http://localhost:8000
```

`GET /health` reports the status of the database, the AI engine and OCR.

**Frontend**

```bash
cd frontend
echo "VITE_API_URL=http://localhost:8000" > .env
npm install
npm run dev                     # http://localhost:5173
```

**Tests.** Start a local MongoDB, then run `cd backend && python -m pytest`. Claude is mocked, so the tests make no API calls. CI (`.github/workflows/ci.yml`) runs the backend tests, the frontend lint and build, and both Docker builds.

## Accounts

- **Citizens** sign up in the app. Passwords are hashed with PBKDF2, and sessions use signed tokens.
- **Police accounts are created by an administrator**, not through sign-up. Either:
  - set `POLICE_EMAIL` / `POLICE_PASSWORD` / `POLICE_NAME` on the backend; the account is created or updated at startup, or
  - run `python create_police.py officer@example.gov.in "Officer Name"` from `backend/`.

## Limits and data retention

| What | Default | Setting |
| --- | --- | --- |
| Analyses per user | 20 per 10 minutes | `ANALYSES_PER_10_MIN` |
| Claude calls, all users | 2,000 per day (then the keyword engine) | `AI_DAILY_LIMIT` |
| Failed logins | 5 per email per 15 minutes | — |
| Sign-ups | 10 per IP address per hour | — |
| Unreported analyses and screenshots | deleted after 24 hours | — |

Rate-limit counters are stored in MongoDB, so the limits hold across restarts and across multiple server instances.

## Deploy

**Backend on Render.** Use the **Docker** runtime with `backend/` as the root directory. Set these environment variables:

- `MONGO_URL`
- `SECRET_KEY`
- `POLICE_EMAIL`, `POLICE_PASSWORD`, `POLICE_NAME`
- `ANTHROPIC_API_KEY`, to enable Claude AI analysis
- `ALLOWED_ORIGINS`, only if the frontend URL differs from `https://surakshanet-ai-bice.vercel.app`

**Frontend on Vercel.** Set `VITE_API_URL` to the backend URL. It defaults to `https://surakshanet-ai.onrender.com`.

**Existing data.** Reports from older versions are upgraded automatically at startup. This adds case IDs, dates, evidence links and a timeline. To preview the changes first, run `python migrate.py --dry-run`.

## API overview

| Method | Path | Access |
| --- | --- | --- |
| POST | `/auth/signup`, `/auth/login` | public |
| GET | `/auth/me` | logged in |
| POST | `/analyze`, `/analyze-url`, `/analyze-image` | logged in (rate limited) |
| GET | `/uploads/{name}` | public (unguessable names) |
| POST | `/report` (body: `analysis_id`, `city`) | citizen |
| GET | `/my-reports` | citizen |
| GET | `/reports?page&limit&q&risk&status&city&assigned&sort` | police |
| GET | `/reports/stats`, `/reports/network`, `/reports/{id}` | police |
| PATCH | `/report/{id}/status`, `/report/{id}/assign` | police |
| POST | `/report/{id}/notes` | police |
| GET | `/officers` | police |
| GET | `/health` | public |
