"""Brings reports created by older versions of SurakshaNet up to date.

Safe to run any number of times: it only touches reports that have not been
migrated yet (they have no case_id). The server also runs it at startup.

    python migrate.py            # apply
    python migrate.py --dry-run  # only show what would change
"""

import argparse
import re

from pymongo import UpdateOne

from database.db import reports_collection, uploads_fs
from utils.entities import case_id_for, entity_keys

VALID_STATUSES = {"Active", "Under Investigation", "Resolved", "Closed"}
LIST_FIELDS = ("findings", "explanation", "recommendation", "phone", "email", "website", "upi", "bank")
GRIDFS_URL_RE = re.compile(r"/uploads/([0-9a-f]{32}\.(?:png|jpg|jpeg|webp|bmp))$")


def _image_exists(url: str) -> bool:
    match = GRIDFS_URL_RE.search(url or "")
    return bool(match) and uploads_fs.exists({"filename": match.group(1)})


def plan_updates(doc: dict) -> dict:
    oid = doc["_id"]
    changes = {"case_id": case_id_for(oid)}

    created = doc.get("created_at") or oid.generation_time
    if not doc.get("created_at"):
        changes["created_at"] = created
    if not doc.get("updated_at"):
        changes["updated_at"] = created

    city = (doc.get("city") or "").strip()
    if not city:
        changes["city"] = "Unknown"
    if doc.get("status") not in VALID_STATUSES:
        changes["status"] = "Active"

    fixed = dict(doc)
    for field in LIST_FIELDS:
        value = doc.get(field)
        if not isinstance(value, list):
            fixed[field] = [value] if isinstance(value, str) and value else []
            changes[field] = fixed[field]
    changes["entity_keys"] = entity_keys(fixed)

    # Screenshots saved on the old server's local disk were lost on redeploy.
    image = doc.get("image")
    if image and not _image_exists(image):
        changes["image"] = None
        changes["legacy_image"] = image

    if "assigned_to" not in doc:
        changes["assigned_to"] = None
    if not doc.get("events"):
        changes["events"] = [{
            "type": "created",
            "at": created,
            "by_id": None,
            "by_name": doc.get("reporter_name") or "Citizen",
            "detail": "Report submitted",
        }]
    if "notes" not in doc:
        changes["notes"] = []
    if not doc.get("engine"):
        changes["engine"] = "rules"
    return changes


def migrate_reports(dry_run: bool = False, verbose: bool = False) -> int:
    ops, count = [], 0
    for doc in reports_collection.find({"case_id": {"$exists": False}}):
        changes = plan_updates(doc)
        count += 1
        if verbose:
            print(f"{doc['_id']}: {', '.join(sorted(changes))}")
        if dry_run:
            continue
        ops.append(UpdateOne({"_id": doc["_id"]}, {"$set": changes}))
        if len(ops) >= 500:
            reports_collection.bulk_write(ops)
            ops = []
    if ops:
        reports_collection.bulk_write(ops)
    return count


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--dry-run", action="store_true", help="show changes without saving them")
    args = parser.parse_args()

    total = migrate_reports(dry_run=args.dry_run, verbose=True)
    if args.dry_run:
        print(f"{total} report(s) would be migrated.")
    else:
        print(f"Migrated {total} report(s).")


if __name__ == "__main__":
    main()
