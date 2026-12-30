import re
import threading
import time
from datetime import datetime, timedelta, timezone

from pymongo.errors import PyMongoError

from database.db import db, uploads_fs

# Screenshots of analyses that were never reported are deleted after this long.
UNREPORTED_TTL = timedelta(hours=24)
CLEANUP_INTERVAL_SECONDS = 60 * 60

UPLOAD_URL_RE = re.compile(r"/uploads/([0-9a-f]{32}\.(?:png|jpg|jpeg|webp|bmp))$")

_files = db["uploads.files"]
_last_cleanup = 0.0
_lock = threading.Lock()


def mark_reported(image_url):
    """Keeps a screenshot permanently once it is attached to a submitted report."""
    match = UPLOAD_URL_RE.search(image_url or "")
    if match:
        _files.update_one({"filename": match.group(1)}, {"$set": {"metadata.reported": True}})


def cleanup_unreported(force=False):
    """Deletes old screenshots that were analyzed but never reported (privacy + storage)."""
    global _last_cleanup
    with _lock:
        if not force and time.time() - _last_cleanup < CLEANUP_INTERVAL_SECONDS:
            return 0
        _last_cleanup = time.time()

    cutoff = datetime.now(timezone.utc) - UNREPORTED_TTL
    removed = 0
    try:
        for f in _files.find({"metadata.reported": {"$ne": True}, "uploadDate": {"$lt": cutoff}}, {"_id": 1}):
            uploads_fs.delete(f["_id"])
            removed += 1
    except PyMongoError as e:
        print("UPLOAD CLEANUP ERROR:", e)
    if removed:
        print(f"Removed {removed} unreported screenshot(s).")
    return removed
