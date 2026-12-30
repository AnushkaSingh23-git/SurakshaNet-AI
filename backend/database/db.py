import os

import gridfs
from pymongo import ASCENDING, DESCENDING, MongoClient

MONGO_URL = os.getenv("MONGO_URL")

if not MONGO_URL:
    print("WARNING: MONGO_URL is not set; falling back to mongodb://localhost:27017")

# A short server-selection timeout makes requests fail fast with a clear
# 503 instead of hanging for 30 seconds when the database is unreachable.
client = MongoClient(
    MONGO_URL or "mongodb://localhost:27017",
    serverSelectionTimeoutMS=5000,
    tz_aware=True,
)

db = client[os.getenv("MONGO_DB_NAME", "surakshanet")]

reports_collection = db["reports"]
users_collection = db["users"]
# Every analysis is stored, so a report can only contain results the server produced.
analyses_collection = db["analyses"]
# Request counters for rate limiting; MongoDB deletes them when they expire.
rate_limits_collection = db["rate_limits"]

# Screenshots are stored in MongoDB (GridFS) rather than on local disk, so
# they survive restarts on hosts with temporary file systems such as Render.
uploads_fs = gridfs.GridFS(db, collection="uploads")


def ensure_indexes():
    users_collection.create_index("email", unique=True)
    users_collection.create_index("role")

    reports_collection.create_index([("created_at", DESCENDING)])
    reports_collection.create_index("status")
    reports_collection.create_index("risk")
    reports_collection.create_index("city")
    reports_collection.create_index("reporter_id")
    reports_collection.create_index("assigned_to.id")
    reports_collection.create_index("entity_keys")
    reports_collection.create_index("case_id")
    # One report per analysis, even if the citizen double-clicks.
    reports_collection.create_index(
        "analysis_id",
        unique=True,
        partialFilterExpression={"analysis_id": {"$type": "string"}},
    )

    analyses_collection.create_index("user_id")
    # Unreported analyses expire; reporting one removes its expires_at.
    analyses_collection.create_index("expires_at", expireAfterSeconds=0)

    rate_limits_collection.create_index("expires_at", expireAfterSeconds=0)
    rate_limits_collection.create_index([("key", ASCENDING)])
