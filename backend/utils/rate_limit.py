"""Fixed-window rate limiting stored in MongoDB.

Counters live in the rate_limits collection, so limits hold across server
restarts and across several server instances. A TTL index removes them when
their window ends.
"""

import logging
import math
import time
from datetime import datetime, timezone

from fastapi import HTTPException
from pymongo import ReturnDocument
from pymongo.errors import PyMongoError

from database.db import rate_limits_collection

log = logging.getLogger("surakshanet.ratelimit")


def _window(window_seconds: int):
    now = time.time()
    start = int(now // window_seconds) * window_seconds
    return now, start, start + window_seconds


def hit(key: str, limit: int, window_seconds: int):
    """Counts one request. Returns (allowed, seconds until the window resets).

    Fails open when the database is down: rate limiting must never take the
    whole API offline.
    """
    now, start, end = _window(window_seconds)
    try:
        doc = rate_limits_collection.find_one_and_update(
            {"_id": f"{key}:{start}"},
            {
                "$inc": {"count": 1},
                "$setOnInsert": {"key": key, "expires_at": datetime.fromtimestamp(end, tz=timezone.utc)},
            },
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )
    except PyMongoError as e:
        log.warning("rate limit check skipped: %s", e)
        return True, 0
    return doc["count"] <= limit, max(1, math.ceil(end - now))


def count(key: str, window_seconds: int) -> int:
    _, start, _ = _window(window_seconds)
    try:
        doc = rate_limits_collection.find_one({"_id": f"{key}:{start}"})
    except PyMongoError:
        return 0
    return doc["count"] if doc else 0


def reset(key: str):
    try:
        rate_limits_collection.delete_many({"key": key})
    except PyMongoError as e:
        log.warning("rate limit reset failed: %s", e)


def enforce(key: str, limit: int, window_seconds: int, message: str):
    allowed, retry_after = hit(key, limit, window_seconds)
    if not allowed:
        raise HTTPException(status_code=429, detail=message, headers={"Retry-After": str(retry_after)})
