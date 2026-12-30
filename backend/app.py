# Run locally:
#   source ../.venv/bin/activate
#   uvicorn app:app --reload
#
# Environment variables (see .env.example):
#   MONGO_URL        MongoDB Atlas connection string (required)
#   SECRET_KEY       long random string used to sign login sessions (required in production)
#   POLICE_EMAIL     \
#   POLICE_PASSWORD   } police officer account created/updated at startup (optional;
#   POLICE_NAME      /   more officers can be added with create_police.py)
#   ALLOWED_ORIGINS  extra comma-separated frontend origins for CORS (optional)
#   PUBLIC_BASE_URL  public URL of this backend, used for screenshot links (optional)
#   MONGO_DB_NAME    database name, default "surakshanet" (optional)
#   ANTHROPIC_API_KEY enables Claude AI analysis; without it the keyword engine is used (optional)

import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pymongo.errors import PyMongoError

from create_police import upsert_police
from database.db import client, ensure_indexes
from migrate import migrate_reports
from models.ai_analyzer import MODEL as AI_MODEL, ai_enabled
from routes.analyze import router as analyze_router
from routes.auth import router as auth_router
from routes.report import router as report_router
from utils.ocr import tesseract_available
from utils.uploads import cleanup_unreported

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")


def setup_database():
    try:
        ensure_indexes()
        migrated = migrate_reports()
        if migrated:
            print(f"Migrated {migrated} older report(s) to the current format.")

        police_email = os.getenv("POLICE_EMAIL")
        police_password = os.getenv("POLICE_PASSWORD")
        if police_email and police_password:
            if len(police_password) < 8:
                print("WARNING: POLICE_PASSWORD must be at least 8 characters; police account not created.")
            else:
                status = upsert_police(police_email, os.getenv("POLICE_NAME", "Police Officer"), police_password)
                print(f"Police account {status}: {police_email}")
        else:
            print("NOTE: POLICE_EMAIL/POLICE_PASSWORD not set. Use create_police.py to add officers.")
    except PyMongoError as e:
        # Keep the API up (text/URL analysis needs no database); DB routes return 503.
        print("WARNING: database setup failed:", e)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    setup_database()
    cleanup_unreported(force=True)
    if ai_enabled():
        print(f"Claude AI analysis enabled ({AI_MODEL}).")
    else:
        print("NOTE: ANTHROPIC_API_KEY not set; using the keyword engine only.")
        if not tesseract_available():
            print("WARNING: Tesseract OCR is not installed either; screenshot analysis is unavailable.")
    yield


app = FastAPI(
    title="SurakshaNet AI",
    version="3.0",
    lifespan=lifespan,
)

origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://surakshanet-ai-bice.vercel.app",
]
origins += [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(analyze_router)
app.include_router(report_router)


@app.get("/")
def home():
    return {"message": "SurakshaNet AI Backend Running"}


@app.get("/health")
def health():
    try:
        client.admin.command("ping")
        database = "ok"
    except PyMongoError:
        database = "unavailable"

    return {
        "status": "ok" if database == "ok" else "degraded",
        "database": database,
        "ai": AI_MODEL if ai_enabled() else "disabled",
        "ocr": "ok" if tesseract_available() else "tesseract not installed",
    }
