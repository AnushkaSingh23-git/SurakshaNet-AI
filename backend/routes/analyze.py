import mimetypes
import os
import re
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from fastapi.responses import Response
from PIL import UnidentifiedImageError
from pydantic import BaseModel, Field
from pymongo.errors import PyMongoError

from auth.dependencies import get_current_user
from database.db import analyses_collection, uploads_fs
from services.analysis import AnalysisError, analyze_link, analyze_message, analyze_screenshot
from utils import rate_limit
from utils.uploads import cleanup_unreported

router = APIRouter(tags=["analysis"])

ALLOWED_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".bmp"}
MAX_IMAGE_BYTES = 5 * 1024 * 1024
UPLOAD_NAME_RE = re.compile(r"^[0-9a-f]{32}\.(png|jpg|jpeg|webp|bmp)$")

# Analyses that are never reported are deleted after a day, like their screenshots.
ANALYSIS_TTL = timedelta(hours=24)
ANALYSES_PER_10_MIN = int(os.getenv("ANALYSES_PER_10_MIN", "20"))
LIMIT_MESSAGE = "You have run a lot of checks in a short time. Please wait a few minutes and try again."


class Message(BaseModel):
    message: str = Field(..., max_length=10000)


class URLRequest(BaseModel):
    url: str = Field(..., max_length=2048)


def public_base_url(request: Request) -> str:
    # PUBLIC_BASE_URL can be set explicitly; Render sets RENDER_EXTERNAL_URL itself.
    base = os.getenv("PUBLIC_BASE_URL") or os.getenv("RENDER_EXTERNAL_URL") or str(request.base_url)
    return base.rstrip("/")


def _limit(user: dict):
    rate_limit.enforce(f"analyze:{user['_id']}", ANALYSES_PER_10_MIN, 600, LIMIT_MESSAGE)


def _store(user: dict, kind: str, source: str, result: dict, image=None):
    """Saves the analysis and returns its id, which a report must reference."""
    now = datetime.now(timezone.utc)
    try:
        inserted = analyses_collection.insert_one({
            "user_id": str(user["_id"]),
            "kind": kind,
            "source": source,
            "result": result,
            "image": image,
            "reported": False,
            "created_at": now,
            "expires_at": now + ANALYSIS_TTL,
        })
        return str(inserted.inserted_id)
    except PyMongoError as e:
        # The citizen still gets the analysis; only reporting it is unavailable.
        print("ANALYSIS STORE ERROR:", e)
        return None


def _response(result: dict, kind: str, analysis_id, **extra) -> dict:
    return {**result, **extra, "kind": kind, "analysis_id": analysis_id}


@router.post("/analyze")
def analyze(data: Message, user: dict = Depends(get_current_user)):
    text = data.message.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Message cannot be empty.")
    _limit(user)
    result = analyze_message(text)
    return _response(result, "message", _store(user, "message", text, result))


@router.post("/analyze-url")
def analyze_website(data: URLRequest, user: dict = Depends(get_current_user)):
    url = data.url.strip()
    if not url:
        raise HTTPException(status_code=400, detail="URL cannot be empty.")
    _limit(user)
    result = analyze_link(url)
    return _response(result, "url", _store(user, "url", url, result))


# A plain `def` so FastAPI runs the slow analysis in a worker thread instead of
# blocking the event loop for every other request.
@router.post("/analyze-image")
def analyze_image(request: Request, file: UploadFile = File(...), user: dict = Depends(get_current_user)):
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in ALLOWED_EXTENSIONS or not (file.content_type or "").startswith("image/"):
        raise HTTPException(status_code=400, detail="Please upload a PNG, JPG, JPEG, WEBP or BMP image.")

    data = file.file.read(MAX_IMAGE_BYTES + 1)
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image must be smaller than 5 MB.")

    _limit(user)
    try:
        result, extracted_text = analyze_screenshot(data)
    except UnidentifiedImageError:
        raise HTTPException(status_code=400, detail="This file is not a valid image.")
    except AnalysisError as e:
        raise HTTPException(status_code=e.status_code, detail=e.detail)

    # Never trust the client's filename: generate our own unguessable name.
    stored_name = f"{uuid.uuid4().hex}{ext}"
    image_url = None
    try:
        uploads_fs.put(data, filename=stored_name, metadata={"reported": False})
        image_url = f"{public_base_url(request)}/uploads/{stored_name}"
    except PyMongoError as e:
        # The analysis is still useful without the stored copy of the image.
        print("UPLOAD STORE ERROR:", e)

    cleanup_unreported()  # runs at most once an hour
    analysis_id = _store(user, "image", extracted_text, result, image=image_url)
    return _response(result, "image", analysis_id, extracted_text=extracted_text, image=image_url)


@router.get("/uploads/{name}")
def get_upload(name: str):
    if not UPLOAD_NAME_RE.match(name):
        raise HTTPException(status_code=404, detail="Image not found.")
    try:
        stored = uploads_fs.find_one({"filename": name})
    except PyMongoError:
        raise HTTPException(status_code=503, detail="Database unavailable. Please try again later.")
    if stored is None:
        raise HTTPException(status_code=404, detail="Image not found.")
    return Response(
        content=stored.read(),
        media_type=mimetypes.guess_type(name)[0] or "application/octet-stream",
        headers={"Cache-Control": "private, max-age=86400"},
    )
