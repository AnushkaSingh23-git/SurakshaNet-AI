from datetime import datetime, timezone

from bson import ObjectId

from database.db import db
from migrate import migrate_reports
from tests.conftest import SCAM_TEXT
from utils.entities import entity_keys, normalize

OTHER_SCAM = "You won a lottery of 25 lakh! Call 9876543210 to claim, pay processing fee to winner@paytm"


def test_report_uses_server_side_analysis(client, citizen):
    analysis = client.post("/analyze", json={"message": SCAM_TEXT}, headers=citizen).json()
    # Extra fields such as a forged risk or status are ignored.
    res = client.post("/report", json={
        "analysis_id": analysis["analysis_id"], "city": "Pune", "risk": "Low", "status": "Closed",
    }, headers=citizen)
    assert res.status_code == 200
    report = db["reports"].find_one({"_id": ObjectId(res.json()["id"])})
    assert report["risk"] == "High" and report["status"] == "Active"
    assert report["content"] == SCAM_TEXT
    assert report["case_id"] == res.json()["case_id"]
    assert "phone:9876543210" in report["entity_keys"]
    # Reported analyses no longer expire.
    assert "expires_at" not in db["analyses"].find_one({"_id": ObjectId(analysis["analysis_id"])})


def test_report_only_once_and_only_by_owner(client, citizen, make_citizen, police):
    analysis_id = client.post("/analyze", json={"message": SCAM_TEXT}, headers=citizen).json()["analysis_id"]
    other = make_citizen()
    assert client.post("/report", json={"analysis_id": analysis_id}, headers=other).status_code == 404
    assert client.post("/report", json={"analysis_id": analysis_id}, headers=police).status_code == 403
    assert client.post("/report", json={"analysis_id": analysis_id}, headers=citizen).status_code == 200
    assert client.post("/report", json={"analysis_id": analysis_id}, headers=citizen).status_code == 409


def test_invalid_city_and_unknown_analysis(client, citizen):
    analysis_id = client.post("/analyze", json={"message": SCAM_TEXT}, headers=citizen).json()["analysis_id"]
    assert client.post("/report", json={"analysis_id": analysis_id, "city": "<script>"}, headers=citizen).status_code == 400
    assert client.post("/report", json={"analysis_id": str(ObjectId())}, headers=citizen).status_code == 404
    assert client.post("/report", json={"analysis_id": "nope"}, headers=citizen).status_code == 404


def test_police_only_endpoints(client, citizen):
    for path in ("/reports", "/reports/stats", "/reports/network", "/officers"):
        assert client.get(path, headers=citizen).status_code == 403
        assert client.get(path).status_code == 401


def test_list_filters_search_and_pagination(client, citizen, police, submit_report):
    for i in range(3):
        submit_report(citizen, city="Mumbai")
    submit_report(citizen, text="hello, are we meeting tomorrow?", city="Delhi")

    page = client.get("/reports", params={"limit": 2}, headers=police).json()
    assert page["total"] == 4 and page["pages"] == 2 and len(page["items"]) == 2
    assert "notes" not in page["items"][0] and "content" not in page["items"][0]

    assert client.get("/reports", params={"city": "Delhi"}, headers=police).json()["total"] == 1
    assert client.get("/reports", params={"risk": "High"}, headers=police).json()["total"] == 3
    assert client.get("/reports", params={"q": "fraudster@ybl"}, headers=police).json()["total"] == 3
    case_id = page["items"][0]["case_id"]
    assert client.get("/reports", params={"q": case_id.lower()}, headers=police).json()["total"] == 1
    # Regex characters in the search box are treated literally.
    assert client.get("/reports", params={"q": ".*"}, headers=police).json()["total"] == 0
    assert client.get("/reports", params={"risk": "Bogus"}, headers=police).status_code == 400


def test_stats_and_network(client, citizen, police, submit_report):
    submit_report(citizen, city="Mumbai")
    submit_report(citizen, text=OTHER_SCAM, city="Delhi")
    submit_report(citizen, text="hello friend", city="Delhi")

    stats = client.get("/reports/stats", headers=police).json()
    assert stats["total"] == 3 and stats["high"] >= 1 and stats["open"] == 3
    assert stats["today"] == 3 and len(stats["trend"]) == 7
    # Both scam messages contain 98765 43210 -> they are linked.
    assert stats["linked_cases"] == 2 and stats["shared_entities"] >= 1
    assert stats["top_entities"][0] == {"field": "phone", "value": "9876543210", "count": 2}
    assert {c["city"] for c in stats["cities"]} == {"Mumbai", "Delhi"}
    assert len(stats["latest"]) == 3

    network = client.get("/reports/network", headers=police).json()
    assert len(network["reports"]) == 3 and network["linked_total"] == 2
    assert any(link["key"] == "phone:9876543210" for link in network["links"])


def test_case_management(client, citizen, police, make_police, submit_report):
    first = submit_report(citizen)
    second = submit_report(citizen, text=OTHER_SCAM)

    detail = client.get(f"/reports/{first}", headers=police).json()
    assert detail["related"][0]["report"]["_id"] == second
    assert "9876543210" in detail["related"][0]["shared"]
    assert detail["events"][0]["type"] == "created"

    officers = client.get("/officers", headers=police).json()
    me = officers[0]["id"]
    res = client.patch(f"/report/{first}/assign", json={"officer_id": me}, headers=police).json()
    assert res["report"]["assigned_to"]["id"] == me
    assert res["report"]["status"] == "Under Investigation"

    assert client.patch(f"/report/{first}/assign", json={"officer_id": str(ObjectId())}, headers=police).status_code == 404
    assert client.patch(f"/report/{first}/status", json={"status": "Bogus"}, headers=police).status_code == 400
    res = client.patch(f"/report/{first}/status", json={"status": "Resolved"}, headers=police).json()
    assert res["report"]["status"] == "Resolved"

    note = client.post(f"/report/{first}/notes", json={"text": "Called the bank nodal officer."}, headers=police)
    assert note.status_code == 200
    events = [e["type"] for e in note.json()["report"]["events"]]
    assert events == ["created", "assigned", "status", "status", "note"]

    stats = client.get("/reports/stats", headers=police).json()
    assert stats["assigned_to_me"] == 0 and stats["status_counts"]["Resolved"] == 1
    assert client.get("/reports", params={"assigned": "me"}, headers=police).json()["total"] == 1
    assert client.get("/reports", params={"assigned": "unassigned"}, headers=police).json()["total"] == 1

    # Citizens follow their case, but never see officer notes.
    mine = client.get("/my-reports", headers=citizen).json()
    case = next(r for r in mine if r["_id"] == first)
    assert case["status"] == "Resolved" and case["assigned_officer"] == "Inspector Rao"
    assert "notes" not in case and all(e["type"] != "note" for e in case["events"])
    assert "reporter_email" not in case

    assert client.patch(f"/report/{first}/status", json={"status": "Closed"}, headers=citizen).status_code == 403
    assert client.get(f"/reports/{ObjectId()}", headers=police).status_code == 404


def test_migration_of_legacy_reports(client, police):
    legacy_id = db["reports"].insert_one({
        "type": "Lottery / Prize", "risk": "High", "city": "", "status": "Pending",
        "phone": "9876543210", "image": "https://old.example.com/uploads/my_photo.png",
    }).inserted_id
    assert migrate_reports() == 1
    doc = db["reports"].find_one({"_id": legacy_id})
    assert doc["case_id"].startswith("SRK-") and doc["city"] == "Unknown" and doc["status"] == "Active"
    assert doc["phone"] == ["9876543210"] and doc["entity_keys"] == ["phone:9876543210"]
    assert doc["image"] is None and doc["legacy_image"].endswith("my_photo.png")
    assert isinstance(doc["created_at"], datetime)
    assert migrate_reports() == 0  # idempotent
    assert client.get("/reports", headers=police).json()["total"] == 1


def test_entity_normalisation():
    assert normalize("phone", "+91 98765-43210") == "9876543210"
    assert normalize("website", "HTTPS://www.Example.com/") == "example.com"
    keys = entity_keys({"phone": ["1234"], "upi": ["A@YBL"], "website": [], "email": ["x@y.co"]})
    assert keys == ["upi:a@ybl", "email:x@y.co"]


def test_created_at_is_timezone_aware(client, citizen, police, submit_report):
    submit_report(citizen)
    item = client.get("/reports", headers=police).json()["items"][0]
    assert datetime.fromisoformat(item["created_at"]).tzinfo is not None
    assert datetime.fromisoformat(item["created_at"]) <= datetime.now(timezone.utc)


def test_search_matches_phone_in_any_format(client, citizen, police, submit_report):
    submit_report(citizen)  # contains "+91 98765 43210"
    submit_report(citizen, text=OTHER_SCAM)  # contains "9876543210"
    for q in ("9876543210", "+91 98765 43210", "98765-43210"):
        assert client.get("/reports", params={"q": q}, headers=police).json()["total"] == 2, q
