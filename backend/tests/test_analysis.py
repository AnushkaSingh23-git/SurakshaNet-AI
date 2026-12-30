import io

import pytest
from PIL import Image

import routes.analyze as analyze_routes
from models import ai_analyzer
from services import analysis as analysis_service
from tests.conftest import SCAM_TEXT


def _ai_result(**overrides):
    base = {
        "risk": "High", "score": 92, "confidence": 90, "type": "KYC Verification Scam",
        "summary": "A fake KYC message asking for money and an OTP.",
        "findings": ["Fake KYC deadline"], "explanation": ["Banks never ask for OTPs."],
        "recommendation": ["Call 1930."], "phone": [], "email": [], "website": [],
        "upi": ["extra@okaxis"], "extracted_text": "",
    }
    return {**base, **overrides}


@pytest.fixture
def fake_ai(monkeypatch):
    """Turns Claude on with a canned answer instead of calling the API."""
    calls = []

    def install(result):
        monkeypatch.setattr(ai_analyzer, "ai_enabled", lambda: True)
        monkeypatch.setattr(ai_analyzer, "_ask_claude", lambda content: calls.append(content) or result)
        return calls
    return install


def test_analysis_requires_login(client):
    assert client.post("/analyze", json={"message": "hello"}).status_code == 401


def test_rules_engine_without_api_key(client, citizen):
    res = client.post("/analyze", json={"message": SCAM_TEXT}, headers=citizen)
    assert res.status_code == 200
    body = res.json()
    assert body["engine"] == "rules"
    assert body["risk"] == "High"
    assert body["analysis_id"]
    assert "fraudster@ybl" in body["upi"]
    assert body["summary"]


def test_harmless_message_is_low(client, citizen):
    body = client.post("/analyze", json={"message": "I'm fine, see you at dinner."}, headers=citizen).json()
    assert body["risk"] == "Low"


def test_ai_engine_result_is_merged_with_regex_entities(client, citizen, fake_ai):
    calls = fake_ai(_ai_result())
    body = client.post("/analyze", json={"message": SCAM_TEXT}, headers=citizen).json()
    assert body["engine"] == "ai"
    assert body["type"] == "KYC Verification Scam"
    # Regex finds and AI finds are combined.
    assert "fraudster@ybl" in body["upi"] and "extra@okaxis" in body["upi"]
    assert "extracted_text" not in body
    # The message is sent inside tags, as untrusted data.
    assert "<message>" in calls[0][0]["text"]


def test_ai_cannot_be_talked_into_low_risk(client, citizen, fake_ai):
    fake_ai(_ai_result(risk="Low", score=5, type="No Major Scam Detected"))
    body = client.post("/analyze", json={"message": SCAM_TEXT}, headers=citizen).json()
    assert body["risk"] == "Medium"
    assert body["type"] != "No Major Scam Detected"


def test_ai_failure_falls_back_to_rules(client, citizen, fake_ai):
    fake_ai(None)
    body = client.post("/analyze", json={"message": SCAM_TEXT}, headers=citizen).json()
    assert body["engine"] == "rules" and body["risk"] == "High"


def test_daily_ai_budget(client, citizen, fake_ai, monkeypatch):
    fake_ai(_ai_result())
    monkeypatch.setattr(analysis_service, "AI_DAILY_LIMIT", 1)
    first = client.post("/analyze", json={"message": SCAM_TEXT}, headers=citizen).json()
    second = client.post("/analyze", json={"message": SCAM_TEXT}, headers=citizen).json()
    assert (first["engine"], second["engine"]) == ("ai", "rules")


def test_validate_clamps_model_output():
    out = ai_analyzer._validate({"risk": "High", "score": 12, "confidence": 500, "type": "Bogus",
                                 "findings": ["a", "a", "", 3, "b"]})
    assert out["score"] == 70 and out["confidence"] == 99
    assert out["type"] == "Suspicious Message"
    assert out["findings"] == ["a", "b"]


def test_url_analysis(client, citizen):
    body = client.post("/analyze-url", json={"url": "http://sbi.co.in.verify-kyc.top/login"}, headers=citizen).json()
    assert body["risk"] == "High" and body["kind"] == "url"
    safe = client.post("/analyze-url", json={"url": "www.sbi.co.in"}, headers=citizen).json()
    assert safe["risk"] == "Low"


def test_rate_limit(client, citizen, monkeypatch):
    monkeypatch.setattr(analyze_routes, "ANALYSES_PER_10_MIN", 2)
    for _ in range(2):
        assert client.post("/analyze", json={"message": "hi"}, headers=citizen).status_code == 200
    res = client.post("/analyze", json={"message": "hi"}, headers=citizen)
    assert res.status_code == 429 and int(res.headers["Retry-After"]) > 0


def _png_bytes():
    buf = io.BytesIO()
    Image.new("RGB", (200, 80), "white").save(buf, format="PNG")
    return buf.getvalue()


def test_image_with_ai_vision(client, citizen, fake_ai):
    calls = fake_ai(_ai_result(extracted_text=SCAM_TEXT))
    res = client.post(
        "/analyze-image", files={"file": ("shot.png", _png_bytes(), "image/png")}, headers=citizen,
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["extracted_text"] == SCAM_TEXT
    assert body["image"].endswith(".png")
    assert calls[0][0]["type"] == "image" and calls[0][0]["source"]["media_type"] == "image/jpeg"
    # Entities are also pulled from the transcribed text by the regex engine.
    assert "fraudster@ybl" in body["upi"]

    stored = client.get("/uploads/" + body["image"].rsplit("/", 1)[1])
    assert stored.status_code == 200 and stored.content == _png_bytes()


def test_image_without_ai_or_ocr(client, citizen, monkeypatch):
    monkeypatch.setattr(analysis_service, "tesseract_available", lambda: False)
    res = client.post("/analyze-image", files={"file": ("a.png", _png_bytes(), "image/png")}, headers=citizen)
    assert res.status_code == 503


def test_invalid_image(client, citizen):
    res = client.post("/analyze-image", files={"file": ("a.png", b"not an image", "image/png")}, headers=citizen)
    assert res.status_code == 400
