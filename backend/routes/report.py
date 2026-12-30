import math
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError, PyMongoError

from auth.dependencies import require_citizen, require_police
from database.db import analyses_collection, reports_collection, users_collection
from utils.entities import case_id_for, entity_keys, split_key
from utils.uploads import mark_reported

router = APIRouter(tags=["reports"])

VALID_STATUSES = ["Active", "Under Investigation", "Resolved", "Closed"]
OPEN_STATUSES = ["Active", "Under Investigation"]
RISKS = ["High", "Medium", "Low"]
HARMLESS_TYPES = ["No Major Scam Detected", "Safe Website"]
LIST_FIELDS = ("findings", "explanation", "recommendation", "phone", "email", "website", "upi", "bank")
RESULT_FIELDS = ("type", "risk", "score", "confidence", "summary", "engine") + LIST_FIELDS
CITY_RE = re.compile(r"^[A-Za-z][A-Za-z .'-]{0,59}$")
IST = timezone(timedelta(hours=5, minutes=30))
MAX_EVENTS = 200

DB_DOWN = "Database unavailable. Please try again later."

# The table does not need the long text fields; the case view loads them.
LIST_PROJECTION = {
    "notes": 0, "events": 0, "entity_keys": 0, "extracted_text": 0,
    "content": 0, "explanation": 0, "recommendation": 0,
}


class ReportRequest(BaseModel):
    analysis_id: str = Field(..., max_length=64)
    city: str = Field("Unknown", max_length=60)


class StatusUpdate(BaseModel):
    status: str


class AssignRequest(BaseModel):
    officer_id: Optional[str] = Field(None, max_length=64)


class NoteRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)


def _now():
    return datetime.now(timezone.utc)


def _oid(value: str, not_found="Report not found.") -> ObjectId:
    try:
        return ObjectId(value)
    except (InvalidId, TypeError):
        raise HTTPException(status_code=404, detail=not_found)


def _iso(value):
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.isoformat()
    return value


def _event(kind: str, user: Optional[dict], detail: str) -> dict:
    return {
        "type": kind,
        "at": _now(),
        "by_id": str(user["_id"]) if user else None,
        "by_name": (user.get("name") or user.get("email")) if user else "System",
        "detail": detail,
    }


def _db_error(e: Exception):
    print("DB ERROR:", e)
    return HTTPException(status_code=503, detail=DB_DOWN)


def serialize(doc: dict, full: bool = True) -> dict:
    out = dict(doc)
    oid = doc["_id"]
    out["_id"] = str(oid)
    out["case_id"] = doc.get("case_id") or case_id_for(oid)
    created = doc.get("created_at") or oid.generation_time
    out["created_at"] = _iso(created)
    out["updated_at"] = _iso(doc.get("updated_at") or created)
    out["city"] = doc.get("city") or "Unknown"
    out.pop("entity_keys", None)
    for field in LIST_FIELDS:
        if field in out or full:
            out[field] = out.get(field) or []

    if full:
        events = doc.get("events") or [{
            "type": "created",
            "at": created,
            "by_name": doc.get("reporter_name") or "Citizen",
            "detail": "Report submitted",
        }]
        out["events"] = [{**e, "at": _iso(e.get("at"))} for e in events]
        out["notes"] = [{**n, "created_at": _iso(n.get("created_at"))} for n in doc.get("notes") or []]
    return out


def citizen_view(doc: dict) -> dict:
    """What a citizen may see about their own report: no officer notes or internal ids."""
    full = serialize(doc)
    assigned = full.get("assigned_to") or None
    return {
        "_id": full["_id"],
        "case_id": full["case_id"],
        "type": full.get("type"),
        "risk": full.get("risk"),
        "score": full.get("score"),
        "status": full.get("status", "Active"),
        "city": full["city"],
        "kind": full.get("kind"),
        "summary": full.get("summary"),
        "findings": full.get("findings", []),
        "created_at": full["created_at"],
        "updated_at": full["updated_at"],
        "assigned_officer": assigned.get("name") if assigned else None,
        "events": [
            {"type": e["type"], "at": e["at"], "detail": e.get("detail", "")}
            for e in full["events"]
            if e.get("type") in ("created", "status", "assigned")
        ],
    }


def _find_report(oid: ObjectId) -> dict:
    try:
        doc = reports_collection.find_one({"_id": oid})
    except PyMongoError as e:
        raise _db_error(e)
    if not doc:
        raise HTTPException(status_code=404, detail="Report not found.")
    return doc


# ---------------------------------------------------------------- citizens


@router.post("/report")
def create_report(data: ReportRequest, user: dict = Depends(require_citizen)):
    city = " ".join(data.city.split()) or "Unknown"
    if not CITY_RE.match(city):
        raise HTTPException(status_code=400, detail="Please choose a valid city.")

    analysis_oid = _oid(data.analysis_id, not_found="Analysis not found. Please analyse the message again.")
    user_id = str(user["_id"])

    # Claim the analysis atomically, so it can be reported only once and only by its owner.
    existing = None
    try:
        analysis = analyses_collection.find_one_and_update(
            {"_id": analysis_oid, "user_id": user_id, "reported": False},
            {"$set": {"reported": True}, "$unset": {"expires_at": ""}},
        )
        if not analysis:
            existing = analyses_collection.find_one({"_id": analysis_oid, "user_id": user_id}, {"reported": 1})
    except PyMongoError as e:
        raise _db_error(e)

    if not analysis:
        if existing and existing.get("reported"):
            raise HTTPException(status_code=409, detail="This analysis has already been reported.")
        raise HTTPException(
            status_code=404,
            detail="This analysis has expired. Please analyse the message again and report it.",
        )

    result = analysis.get("result") or {}
    kind = analysis.get("kind", "message")
    now = _now()
    oid = ObjectId()
    doc = {
        "_id": oid,
        "case_id": case_id_for(oid),
        "analysis_id": str(analysis_oid),
        "kind": kind,
        "content": analysis.get("source") if kind in ("message", "url") else None,
        "extracted_text": analysis.get("source") if kind == "image" else None,
        "image": analysis.get("image"),
        **{field: result.get(field) for field in RESULT_FIELDS},
        "city": city,
        "status": "Active",
        "assigned_to": None,
        "reporter_id": user_id,
        "reporter_name": user.get("name", ""),
        "reporter_email": user["email"],
        "created_at": now,
        "updated_at": now,
        "notes": [],
        "events": [_event("created", user, "Report submitted by citizen")],
    }
    for field in LIST_FIELDS:
        doc[field] = doc.get(field) or []
    doc["entity_keys"] = entity_keys(doc)

    try:
        reports_collection.insert_one(doc)
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail="This analysis has already been reported.")
    except PyMongoError as e:
        # Release the analysis so the citizen can try again.
        try:
            analyses_collection.update_one(
                {"_id": analysis_oid},
                {"$set": {"reported": False, "expires_at": now + timedelta(hours=24)}},
            )
        except PyMongoError:
            pass
        raise _db_error(e)

    try:
        mark_reported(doc.get("image"))
    except PyMongoError as e:
        print("UPLOAD MARK ERROR:", e)

    return {"message": "Report submitted successfully", "id": str(oid), "case_id": doc["case_id"]}


@router.get("/my-reports")
def my_reports(user: dict = Depends(require_citizen)):
    try:
        cursor = reports_collection.find({"reporter_id": str(user["_id"])}).sort("_id", -1).limit(100)
        return [citizen_view(doc) for doc in cursor]
    except PyMongoError as e:
        raise _db_error(e)


# ------------------------------------------------------------------ police


def _build_query(q, risk, status, city, assigned, user) -> dict:
    query = {}
    if risk:
        if risk not in RISKS:
            raise HTTPException(status_code=400, detail="Unknown risk level.")
        query["risk"] = risk
    if status:
        if status == "open":
            query["status"] = {"$in": OPEN_STATUSES}
        elif status in VALID_STATUSES:
            query["status"] = status
        else:
            raise HTTPException(status_code=400, detail="Unknown status.")
    if city:
        query["city"] = city
    if assigned == "me":
        query["assigned_to.id"] = str(user["_id"])
    elif assigned == "unassigned":
        query["assigned_to"] = None
    elif assigned:
        query["assigned_to.id"] = assigned

    q = (q or "").strip()
    if q:
        pattern = {"$regex": re.escape(q), "$options": "i"}
        query["$or"] = [
            {field: pattern}
            for field in ("case_id", "type", "city", "phone", "upi", "email", "website",
                          "reporter_name", "content", "extracted_text", "entity_keys")
        ]
        # Phone numbers are written many ways ("+91 98765 43210"); match their digits too.
        digits = re.sub(r"\D", "", q)
        if len(digits) >= 5:
            query["$or"].append({"entity_keys": {"$regex": f"^phone:.*{re.escape(digits[-10:])}"}})
    return query


@router.get("/reports")
def list_reports(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    q: str = Query("", max_length=100),
    risk: Optional[str] = None,
    status: Optional[str] = None,
    city: Optional[str] = Query(None, max_length=60),
    assigned: Optional[str] = Query(None, max_length=64),
    sort: str = Query("newest", pattern="^(newest|oldest|score)$"),
    user: dict = Depends(require_police),
):
    query = _build_query(q, risk, status, city, assigned, user)
    sort_spec = {
        "newest": [("_id", -1)],
        "oldest": [("_id", 1)],
        "score": [("score", -1), ("_id", -1)],
    }[sort]

    try:
        total = reports_collection.count_documents(query)
        pages = max(1, math.ceil(total / limit))
        page = min(page, pages)
        cursor = (
            reports_collection.find(query, LIST_PROJECTION)
            .sort(sort_spec)
            .skip((page - 1) * limit)
            .limit(limit)
        )
        items = [serialize(doc, full=False) for doc in cursor]
    except PyMongoError as e:
        raise _db_error(e)

    return {"items": items, "total": total, "page": page, "pages": pages, "limit": limit}


def _risk_count(risk: str):
    return {"$sum": {"$cond": [{"$eq": ["$risk", risk]}, 1, 0]}}


@router.get("/reports/stats")
def report_stats(user: dict = Depends(require_police)):
    user_id = str(user["_id"])
    today = datetime.now(IST).replace(hour=0, minute=0, second=0, microsecond=0)
    since = today - timedelta(days=6)
    is_open = {"$in": ["$status", OPEN_STATUSES]}

    pipeline = [
        # Older reports may lack created_at: use the ObjectId's timestamp instead.
        {"$addFields": {"_created": {"$ifNull": ["$created_at", {"$toDate": "$_id"}]}}},
        {"$facet": {
            "totals": [{"$group": {
                "_id": None,
                "total": {"$sum": 1},
                "high": _risk_count("High"),
                "medium": _risk_count("Medium"),
                "low": _risk_count("Low"),
                "open": {"$sum": {"$cond": [is_open, 1, 0]}},
                "avg_confidence": {"$avg": "$confidence"},
                "assigned_to_me": {"$sum": {"$cond": [
                    {"$and": [is_open, {"$eq": ["$assigned_to.id", user_id]}]}, 1, 0,
                ]}},
                "unassigned_open": {"$sum": {"$cond": [
                    {"$and": [is_open, {"$not": [{"$ifNull": ["$assigned_to.id", False]}]}]}, 1, 0,
                ]}},
            }}],
            "status": [{"$group": {"_id": "$status", "n": {"$sum": 1}}}],
            "types": [
                {"$match": {"type": {"$nin": HARMLESS_TYPES + [None]}}},
                {"$group": {"_id": "$type", "n": {"$sum": 1}}},
                {"$sort": {"n": -1, "_id": 1}},
                {"$limit": 10},
            ],
            "cities": [
                {"$group": {
                    "_id": {"$ifNull": ["$city", "Unknown"]},
                    "total": {"$sum": 1},
                    "high": _risk_count("High"),
                    "medium": _risk_count("Medium"),
                    "low": _risk_count("Low"),
                }},
                {"$sort": {"total": -1, "_id": 1}},
            ],
            "trend": [
                {"$match": {"_created": {"$gte": since}}},
                {"$group": {
                    "_id": {"$dateToString": {"format": "%Y-%m-%d", "date": "$_created", "timezone": "+05:30"}},
                    "total": {"$sum": 1},
                    "high": _risk_count("High"),
                }},
            ],
            "banks": [
                {"$unwind": "$bank"},
                {"$group": {"_id": {"$toUpper": "$bank"}}},
                {"$count": "n"},
            ],
            "latest": [
                {"$sort": {"_id": -1}},
                {"$limit": 10},
                {"$project": {"case_id": 1, "type": 1, "risk": 1, "city": 1, "status": 1, "score": 1, "created_at": "$_created"}},
            ],
        }},
    ]

    entity_pipeline = [
        {"$unwind": "$entity_keys"},
        {"$group": {"_id": "$entity_keys", "ids": {"$addToSet": "$_id"}}},
        {"$addFields": {
            "n": {"$size": "$ids"},
            "field": {"$arrayElemAt": [{"$split": ["$_id", ":"]}, 0]},
        }},
        {"$facet": {
            "per_field": [{"$group": {"_id": "$field", "n": {"$sum": 1}}}],
            "shared": [
                {"$match": {"n": {"$gte": 2}}},
                {"$sort": {"n": -1, "_id": 1}},
                {"$group": {
                    "_id": None,
                    "count": {"$sum": 1},
                    "ids": {"$push": "$ids"},
                    "top": {"$push": {"key": "$_id", "n": "$n"}},
                }},
                {"$project": {
                    "count": 1,
                    "top": {"$slice": ["$top", 10]},
                    "linked": {"$size": {"$reduce": {
                        "input": "$ids", "initialValue": [], "in": {"$setUnion": ["$$value", "$$this"]},
                    }}},
                }},
            ],
        }},
    ]

    try:
        facets = next(reports_collection.aggregate(pipeline))
        entities = next(reports_collection.aggregate(entity_pipeline), {"per_field": [], "shared": []})
    except PyMongoError as e:
        raise _db_error(e)

    totals = (facets["totals"] or [{}])[0]
    trend_by_day = {row["_id"]: row for row in facets["trend"]}
    trend = []
    for i in range(6, -1, -1):
        day = (today - timedelta(days=i)).strftime("%Y-%m-%d")
        row = trend_by_day.get(day, {})
        trend.append({"date": day, "total": row.get("total", 0), "high": row.get("high", 0)})

    entity_counts = {"phone": 0, "upi": 0, "website": 0, "email": 0}
    for row in entities.get("per_field", []):
        if row["_id"] in entity_counts:
            entity_counts[row["_id"]] = row["n"]
    entity_counts["bank"] = (facets["banks"] or [{"n": 0}])[0]["n"]

    shared = (entities.get("shared") or [{}])[0]
    top_entities = []
    for item in shared.get("top", []):
        field, value = split_key(item["key"])
        top_entities.append({"field": field, "value": value, "count": item["n"]})

    cities = [
        {"city": row["_id"], "total": row["total"], "high": row["high"], "medium": row["medium"], "low": row["low"]}
        for row in facets["cities"]
    ]
    types = [{"type": row["_id"], "count": row["n"]} for row in facets["types"]]

    return {
        "total": totals.get("total", 0),
        "high": totals.get("high", 0),
        "medium": totals.get("medium", 0),
        "low": totals.get("low", 0),
        "open": totals.get("open", 0),
        "today": trend[-1]["total"],
        "avg_confidence": round(totals.get("avg_confidence") or 0),
        "assigned_to_me": totals.get("assigned_to_me", 0),
        "unassigned_open": totals.get("unassigned_open", 0),
        "status_counts": {row["_id"] or "Active": row["n"] for row in facets["status"]},
        "types": types,
        "top_scam": types[0]["type"] if types else None,
        "cities": cities,
        "top_city": next((c["city"] for c in cities if c["city"] != "Unknown"), None),
        "trend": trend,
        "entity_counts": entity_counts,
        "shared_entities": shared.get("count", 0),
        "linked_cases": shared.get("linked", 0),
        "top_entities": top_entities,
        "latest": [
            {**{k: v for k, v in row.items() if k != "_id"},
             "_id": str(row["_id"]),
             "case_id": row.get("case_id") or case_id_for(row["_id"]),
             "created_at": _iso(row.get("created_at"))}
            for row in facets["latest"]
        ],
    }


@router.get("/reports/network")
def report_network(limit: int = Query(150, ge=10, le=500), user: dict = Depends(require_police)):
    """Reports and the evidence that links them, for the fraud-network graph."""
    try:
        groups = list(reports_collection.aggregate([
            {"$unwind": "$entity_keys"},
            {"$group": {"_id": "$entity_keys", "ids": {"$addToSet": "$_id"}}},
            {"$match": {"ids.1": {"$exists": True}}},
            {"$addFields": {"n": {"$size": "$ids"}}},
            {"$sort": {"n": -1, "_id": 1}},
            {"$limit": 1000},
        ]))

        linked_ids = sorted({oid for g in groups for oid in g["ids"]}, reverse=True)
        chosen = linked_ids[:limit]
        # Fill any remaining room with the newest unlinked reports.
        if len(chosen) < limit:
            extra = reports_collection.find(
                {"_id": {"$nin": chosen}}, {"_id": 1}
            ).sort("_id", -1).limit(limit - len(chosen))
            chosen += [doc["_id"] for doc in extra]

        projection = {"case_id": 1, "type": 1, "risk": 1, "city": 1, "status": 1, "score": 1,
                      "created_at": 1, "findings": 1, "phone": 1, "upi": 1, "website": 1, "email": 1, "bank": 1}
        reports = [serialize(doc, full=False)
                   for doc in reports_collection.find({"_id": {"$in": chosen}}, projection).sort("_id", -1)]
    except PyMongoError as e:
        raise _db_error(e)

    included = {r["_id"] for r in reports}
    links = []
    for g in groups:
        ids = [str(oid) for oid in g["ids"] if str(oid) in included]
        if len(ids) >= 2:
            field, value = split_key(g["_id"])
            links.append({"key": g["_id"], "field": field, "value": value, "ids": ids})

    return {"reports": reports, "links": links, "linked_total": len(linked_ids)}


@router.get("/reports/{report_id}")
def get_report(report_id: str, user: dict = Depends(require_police)):
    doc = _find_report(_oid(report_id))
    keys = doc.get("entity_keys") or entity_keys(doc)

    related = []
    if keys:
        try:
            cursor = reports_collection.find(
                {"_id": {"$ne": doc["_id"]}, "entity_keys": {"$in": keys}},
                {"case_id": 1, "type": 1, "risk": 1, "city": 1, "status": 1, "created_at": 1, "entity_keys": 1},
            ).sort("_id", -1).limit(25)
            for other in cursor:
                shared = [split_key(k)[1] for k in other.get("entity_keys", []) if k in keys]
                related.append({"report": serialize(other, full=False), "shared": shared})
        except PyMongoError as e:
            raise _db_error(e)

    return {**serialize(doc), "related": related}


def _update_report(oid: ObjectId, changes: dict, events: list) -> dict:
    update = {"$set": {**changes, "updated_at": _now()}}
    if events:
        update["$push"] = {"events": {"$each": events, "$slice": -MAX_EVENTS}}
    try:
        doc = reports_collection.find_one_and_update({"_id": oid}, update, return_document=ReturnDocument.AFTER)
    except PyMongoError as e:
        raise _db_error(e)
    if not doc:
        raise HTTPException(status_code=404, detail="Report not found.")
    return serialize(doc)


@router.patch("/report/{report_id}/status")
def update_report_status(report_id: str, update: StatusUpdate, user: dict = Depends(require_police)):
    if update.status not in VALID_STATUSES:
        raise HTTPException(status_code=400, detail=f"Status must be one of: {', '.join(VALID_STATUSES)}")

    oid = _oid(report_id)
    current = _find_report(oid)
    old = current.get("status") or "Active"
    events = [] if old == update.status else [
        _event("status", user, f"Status changed from {old} to {update.status}")
    ]
    report = _update_report(oid, {"status": update.status}, events)
    return {"message": "Status updated", "status": update.status, "report": report}


@router.patch("/report/{report_id}/assign")
def assign_report(report_id: str, data: AssignRequest, user: dict = Depends(require_police)):
    oid = _oid(report_id)
    current = _find_report(oid)

    if data.officer_id:
        try:
            officer = users_collection.find_one({"_id": ObjectId(data.officer_id), "role": "police"})
        except (InvalidId, TypeError):
            officer = None
        except PyMongoError as e:
            raise _db_error(e)
        if not officer:
            raise HTTPException(status_code=404, detail="Officer not found.")
        assigned = {"id": str(officer["_id"]), "name": officer.get("name") or officer["email"]}
        changes = {"assigned_to": assigned}
        events = [_event("assigned", user, f"Assigned to {assigned['name']}")]
        # Picking up an Active case starts the investigation.
        if (current.get("status") or "Active") == "Active":
            changes["status"] = "Under Investigation"
            events.append(_event("status", user, "Status changed from Active to Under Investigation"))
    else:
        changes = {"assigned_to": None}
        events = [_event("assigned", user, "Officer unassigned")] if current.get("assigned_to") else []

    return {"message": "Assignment updated", "report": _update_report(oid, changes, events)}


@router.post("/report/{report_id}/notes")
def add_note(report_id: str, data: NoteRequest, user: dict = Depends(require_police)):
    text = data.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Note cannot be empty.")
    oid = _oid(report_id)
    note = {
        "id": uuid.uuid4().hex,
        "author_id": str(user["_id"]),
        "author_name": user.get("name") or user["email"],
        "text": text,
        "created_at": _now(),
    }
    try:
        doc = reports_collection.find_one_and_update(
            {"_id": oid},
            {
                "$push": {
                    "notes": note,
                    "events": {"$each": [_event("note", user, "Added a case note")], "$slice": -MAX_EVENTS},
                },
                "$set": {"updated_at": _now()},
            },
            return_document=ReturnDocument.AFTER,
        )
    except PyMongoError as e:
        raise _db_error(e)
    if not doc:
        raise HTTPException(status_code=404, detail="Report not found.")
    return {"message": "Note added", "report": serialize(doc)}


@router.get("/officers")
def list_officers(user: dict = Depends(require_police)):
    try:
        cursor = users_collection.find({"role": "police"}, {"name": 1, "email": 1}).sort("name", 1)
        return [{"id": str(u["_id"]), "name": u.get("name") or u["email"], "email": u["email"]} for u in cursor]
    except PyMongoError as e:
        raise _db_error(e)
