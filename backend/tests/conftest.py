import os
import sys
import uuid

# Configure before the app (and its database client) is imported.
os.environ.setdefault("MONGO_DB_NAME", f"surakshanet_pytest_{uuid.uuid4().hex[:8]}")
os.environ["SECRET_KEY"] = "pytest-secret-key"
os.environ.pop("ANTHROPIC_API_KEY", None)
os.environ.pop("ANTHROPIC_AUTH_TOKEN", None)
os.environ.pop("POLICE_EMAIL", None)
os.environ.pop("POLICE_PASSWORD", None)

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import app  # noqa: E402
from create_police import upsert_police  # noqa: E402
from database.db import client as mongo_client, db  # noqa: E402

SCAM_TEXT = (
    "URGENT: Your SBI account will be blocked today. Complete KYC now at http://sbi-kyc-update.top "
    "or call +91 98765 43210. Pay Rs 10 to verify via UPI fraudster@ybl. Share the OTP."
)


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as test_client:
        yield test_client
    mongo_client.drop_database(db.name)


@pytest.fixture(autouse=True)
def clean_db(client):
    for name in ("reports", "analyses", "rate_limits"):
        db[name].delete_many({})
    db["users"].delete_many({})
    yield


def _auth(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def make_citizen(client):
    def make(name="Asha Citizen", email=None):
        email = email or f"{uuid.uuid4().hex[:10]}@example.com"
        res = client.post("/auth/signup", json={"name": name, "email": email, "password": "secret123"})
        assert res.status_code == 200, res.text
        return _auth(res.json()["token"])
    return make


@pytest.fixture
def citizen(make_citizen):
    return make_citizen()


@pytest.fixture
def make_police(client):
    def make(name="Inspector Rao", email=None):
        email = email or f"{uuid.uuid4().hex[:10]}@police.gov.in"
        upsert_police(email, name, "police1234")
        res = client.post("/auth/login", json={"email": email, "password": "police1234", "role": "police"})
        assert res.status_code == 200, res.text
        return _auth(res.json()["token"])
    return make


@pytest.fixture
def police(make_police):
    return make_police()


@pytest.fixture
def submit_report(client):
    """Analyses `text` as the given citizen and reports it. Returns the report id."""
    def submit(headers, text=SCAM_TEXT, city="Mumbai"):
        analysis = client.post("/analyze", json={"message": text}, headers=headers)
        assert analysis.status_code == 200, analysis.text
        res = client.post(
            "/report", json={"analysis_id": analysis.json()["analysis_id"], "city": city}, headers=headers,
        )
        assert res.status_code == 200, res.text
        return res.json()["id"]
    return submit
