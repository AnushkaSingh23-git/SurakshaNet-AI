import re

# Keyword -> weight. Matched on whole words / phrases only (see _contains),
# so short words like "ed" or "pan" no longer match inside "verified" or "company".
KEYWORDS = {
    "cbi": 20,
    "enforcement directorate": 20,
    "customs": 20,
    "police": 15,
    "cyber cell": 15,
    "narcotics": 20,
    "drugs": 15,
    "parcel": 10,
    "arrest": 25,
    "digital arrest": 30,
    "warrant": 20,
    "crime": 5,
    "criminal": 10,
    "illegal": 10,
    "money laundering": 25,
    "otp": 15,
    "kyc": 10,
    "aadhaar": 10,
    "aadhar": 10,
    "pan card": 10,
    "bank account": 15,
    "account blocked": 20,
    "account suspended": 20,
    "transfer": 20,
    "transfer money": 25,
    "payment": 15,
    "upi": 15,
    "immediately": 10,
    "urgent": 10,
    "video call": 15,
    # "fine" alone matches "I'm fine"; only count it as a penalty.
    "pay the fine": 15,
    "pay a fine": 15,
    "penalty": 15,
    "court": 15,
    "jail": 20,
    "verify": 10,
    "freeze": 20,
    "lottery": 20,
    "prize": 15,
    "refund": 10,
    "click here": 10,
    # Prize and lottery scams
    "kbc": 25,
    "you won": 20,
    "you have won": 20,
    "congratulations": 10,
    "claim": 10,
    "processing fee": 25,
    "registration fee": 20,
    "lucky draw": 20,
    # Job / task scams
    "work from home": 15,
    "part time job": 20,
    "part-time job": 20,
    "daily income": 15,
    "earn daily": 15,
    "like videos": 15,
    "task": 5,
    # Investment scams
    "guaranteed returns": 25,
    "double your money": 30,
    "trading tips": 15,
    "crypto": 10,
    # Loan apps, utility threats, remote access
    "loan approved": 15,
    "instant loan": 15,
    "electricity": 5,
    "disconnected": 15,
    "anydesk": 30,
    "teamviewer": 25,
    "screen share": 20,
    "share the otp": 30,
    "share otp": 30,
}

DIGITAL_ARREST_WORDS = [
    "cbi", "enforcement directorate", "customs", "arrest", "digital arrest",
    "police", "court", "warrant", "narcotics", "money laundering", "jail",
]
FINANCIAL_WORDS = ["otp", "bank account", "upi", "payment", "transfer", "refund", "account blocked"]
KYC_WORDS = ["kyc", "aadhaar", "aadhar", "pan card"]
LOTTERY_WORDS = ["lottery", "prize", "kbc", "you won", "you have won", "lucky draw"]
JOB_WORDS = ["work from home", "part time job", "part-time job", "daily income", "earn daily", "like videos"]
INVESTMENT_WORDS = ["guaranteed returns", "double your money", "trading tips", "crypto"]

BANKS = [
    "sbi", "state bank of india", "hdfc", "icici", "axis", "kotak", "pnb",
    "canara", "union bank", "bank of baroda", "indusind", "yes bank", "paytm",
]

PHONE_RE = re.compile(r"(?<!\d)(?:\+91[-\s]?|0)?[6-9]\d{4}[-\s]?\d{5}(?!\d)")
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
WEBSITE_RE = re.compile(r"(?:https?://|www\.)[^\s<>\"']+", re.IGNORECASE)
# UPI handles look like name@bank with NO dot-TLD after the handle, which is
# what separates them from email addresses.
UPI_RE = re.compile(r"\b[\w.\-]{2,}@[A-Za-z]{2,}\b(?!\.[A-Za-z])")


def _contains(text: str, phrase: str) -> bool:
    return re.search(rf"\b{re.escape(phrase)}\b", text) is not None


def _unique(items):
    seen = []
    for item in items:
        item = item.strip().rstrip(".,;:!?)")
        if item and item not in seen:
            seen.append(item)
    return seen


def analyze_text(text: str):
    original_text = text or ""
    text = original_text.lower()

    phone_match = _unique(PHONE_RE.findall(original_text))
    email_match = _unique(EMAIL_RE.findall(original_text))
    website_match = _unique(WEBSITE_RE.findall(original_text))
    upi_match = _unique(m for m in UPI_RE.findall(original_text) if m not in email_match)

    bank_found = [bank.upper() for bank in BANKS if _contains(text, bank)]

    score = 0
    findings = []

    for keyword, weight in KEYWORDS.items():
        if _contains(text, keyword):
            score += weight
            findings.append(keyword)

    # "ED" (Enforcement Directorate) only counts when written in capitals,
    # otherwise it would match the ordinary word "ed".
    if re.search(r"\bED\b", original_text) and "enforcement directorate" not in findings:
        score += 20
        findings.append("ED")

    # Contact details and payment handles inside a suspicious message raise the risk.
    if findings and (upi_match or website_match):
        score += 10

    score = min(score, 100)

    if score >= 70:
        risk = "High"
    elif score >= 35:
        risk = "Medium"
    else:
        risk = "Low"

    def has_any(words):
        return any(w in findings for w in words)

    if risk == "Low":
        # A few stray keywords ("police", "payment") are not enough to name a scam.
        scam_type = "Suspicious Message" if score >= 20 else "No Major Scam Detected"
    elif has_any(DIGITAL_ARREST_WORDS) or "ED" in findings:
        scam_type = "Digital Arrest"
    elif has_any(LOTTERY_WORDS):
        scam_type = "Lottery / Prize"
    elif has_any(JOB_WORDS):
        scam_type = "Job / Task Scam"
    elif has_any(INVESTMENT_WORDS):
        scam_type = "Investment Scam"
    elif has_any(FINANCIAL_WORDS):
        scam_type = "Financial Fraud"
    elif has_any(KYC_WORDS):
        scam_type = "KYC Verification Scam"
    elif findings:
        scam_type = "Suspicious Message"
    else:
        scam_type = "No Major Scam Detected"

    if risk == "High":
        recommendation = [
            "Do NOT transfer money.",
            "End the call immediately.",
            "Call Cyber Helpline 1930.",
            "Report at cybercrime.gov.in",
        ]
    elif risk == "Medium":
        recommendation = [
            "Verify the caller's identity.",
            "Never share OTP or banking details.",
            "Avoid clicking suspicious links.",
        ]
    else:
        recommendation = [
            "No major threat detected.",
            "Stay alert while sharing personal information.",
        ]

    if findings:
        explanation = [f"Detected suspicious keyword: '{item}'" for item in findings]
    else:
        explanation = ["No suspicious keywords detected."]

    if phone_match:
        explanation.append(f"Found {len(phone_match)} phone number(s) in the message.")
    if upi_match:
        explanation.append(f"Found {len(upi_match)} UPI ID(s) — a common way to collect scam payments.")
    if website_match:
        explanation.append(f"Found {len(website_match)} link(s) — never open links from unknown senders.")

    # Confidence grows with the amount of evidence, whichever way the verdict goes.
    evidence = len(findings) + len(phone_match) + len(upi_match) + len(website_match)
    confidence = min(70 + evidence * 4, 98) if findings else 80

    return {
        "risk": risk,
        "score": score,
        "confidence": confidence,
        "type": scam_type,
        "findings": findings,
        "recommendation": recommendation,
        "explanation": explanation,
        "phone": phone_match,
        "email": email_match,
        "website": website_match,
        "upi": upi_match,
        "bank": bank_found,
    }
