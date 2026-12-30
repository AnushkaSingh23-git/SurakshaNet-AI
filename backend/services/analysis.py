"""Runs an analysis with Claude when it is available, and with the keyword
engine otherwise. Both paths return the same result shape, plus `engine`
("ai" or "rules") and a plain-language `summary`.
"""

import io
import os

from models import ai_analyzer
from models.scam_detector import analyze_text
from models.url_detector import analyze_url
from utils import rate_limit
from utils.ocr import extract_text, tesseract_available

ENTITY_FIELDS = ("phone", "email", "website", "upi")

# A hard ceiling on Claude calls per day across all users, to cap API spend.
# Above it, analyses quietly use the keyword engine.
AI_DAILY_LIMIT = int(os.getenv("AI_DAILY_LIMIT", "2000"))


class AnalysisError(Exception):
    def __init__(self, status_code: int, detail: str):
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


def _unique(items):
    seen, out = set(), []
    for item in items:
        key = str(item).strip().lower()
        if key and key not in seen:
            seen.add(key)
            out.append(item)
    return out


def _ai_budget_available() -> bool:
    if not ai_analyzer.ai_enabled():
        return False
    allowed, _ = rate_limit.hit("ai:global", AI_DAILY_LIMIT, 24 * 3600)
    return allowed


def _rule_summary(result: dict) -> str:
    scam_type = result.get("type") or "scam"
    if "scam" not in scam_type.lower():
        scam_type = f"{scam_type} scam"
    if result["risk"] == "High":
        return f"This looks like a {scam_type}. Do not reply, pay or share any OTP, PIN or personal details."
    if result["risk"] == "Medium":
        return f"This has warning signs of a {scam_type}. Verify it through an official channel before you act."
    return "No major scam indicators were found, but stay alert before sharing personal information."


def _with_rules(rules: dict) -> dict:
    result = dict(rules)
    result["engine"] = "rules"
    result["summary"] = _rule_summary(result)
    return result


def _merge(ai: dict, rules: dict, keep_rule_findings: bool = False) -> dict:
    result = {k: v for k, v in ai.items() if k != "extracted_text"}

    # Regex extraction is exact; Claude may catch entities written in odd formats.
    for field in ENTITY_FIELDS:
        result[field] = _unique(list(rules.get(field) or []) + list(ai.get(field) or []))
    result["bank"] = list(rules.get("bank") or [])

    if keep_rule_findings:
        result["findings"] = _unique(result["findings"] + list(rules.get("findings") or []))[:8]

    # Defence in depth: a scammer's message can try to talk the model into
    # calling it safe. Strong keyword evidence keeps the verdict cautious.
    if rules.get("risk") == "High" and result["risk"] == "Low":
        result["risk"] = "Medium"
        result["score"] = max(result["score"], 45)
        if result["type"] == "No Major Scam Detected":
            result["type"] = rules.get("type") or "Suspicious Message"
        result["findings"].append("Strong scam keywords present")
        result["explanation"].append(
            "The keyword scanner found strong scam indicators, so treat this message with caution."
        )

    result["engine"] = "ai"
    return result


def analyze_message(text: str) -> dict:
    rules = analyze_text(text)
    if _ai_budget_available():
        ai = ai_analyzer.ai_analyze_text(text, rules.get("findings") or [])
        if ai:
            return _merge(ai, rules)
    return _with_rules(rules)


def analyze_link(url: str) -> dict:
    rules = analyze_url(url)
    if _ai_budget_available():
        ai = ai_analyzer.ai_analyze_url(url, rules.get("findings") or [])
        if ai:
            # The structural URL checks (IP address, punycode, look-alike TLD) are facts; keep them.
            return _merge(ai, rules, keep_rule_findings=True)
    return _with_rules(rules)


def analyze_screenshot(data: bytes):
    """Returns (result, extracted_text). Raises PIL.UnidentifiedImageError for non-images."""
    jpeg = ai_analyzer.prepare_image(data)

    if _ai_budget_available():
        ai = ai_analyzer.ai_analyze_image(jpeg)
        if ai:
            text = ai.get("extracted_text", "")
            rules = analyze_text(text) if text else analyze_text("")
            return _merge(ai, rules), text

    # Fallback: local OCR with Tesseract, then the keyword engine.
    if not tesseract_available():
        raise AnalysisError(
            503,
            "Screenshot analysis is temporarily unavailable. Please paste the message text instead.",
        )
    try:
        text = extract_text(io.BytesIO(data))
    except Exception as e:  # pytesseract raises several unrelated exception types
        print("OCR ERROR:", e)
        raise AnalysisError(500, "Could not read text from the image.")
    if not text:
        raise AnalysisError(422, "No readable text found in the screenshot. Try a clearer image.")
    return _with_rules(analyze_text(text)), text
