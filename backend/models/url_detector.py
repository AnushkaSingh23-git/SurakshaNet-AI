import ipaddress
import re
from urllib.parse import urlparse

SUSPICIOUS_WORDS = [
    "verify", "login", "signin", "bank", "update", "kyc", "otp", "reward",
    "gift", "free", "wallet", "secure", "account", "refund", "lottery", "prize",
]

# Words that appear in phishing domains impersonating authorities.
IMPERSONATION_WORDS = ["cbi", "police", "gov", "rbi", "sbi", "customs", "income-tax", "aadhaar"]

SUSPICIOUS_TLDS = [
    ".xyz", ".top", ".click", ".tk", ".ml", ".ga", ".cf", ".gq", ".buzz",
    ".link", ".work", ".rest", ".fit", ".loan", ".win",
]

SHORTENERS = ["bit.ly", "tinyurl.com", "t.co", "goo.gl", "is.gd", "cutt.ly", "rb.gy", "shorturl.at"]

TRUSTED_SUFFIXES = [".gov.in", ".nic.in"]

# Official domains of major Indian banks / regulators (and their subdomains).
OFFICIAL_DOMAINS = [
    "sbi.co.in", "onlinesbi.sbi", "sbi", "rbi.org.in", "hdfcbank.com", "icicibank.com",
    "axisbank.com", "kotak.com", "pnbindia.in", "canarabank.com", "unionbankofindia.co.in",
    "bankofbaroda.in", "indusind.com", "yesbank.in", "npci.org.in", "uidai.gov.in",
]


def _is_official(domain: str) -> bool:
    domain = domain.removeprefix("www.")
    return any(domain == d or domain.endswith("." + d) for d in OFFICIAL_DOMAINS)


def _normalize(url: str):
    """Returns (url with a scheme, whether the user typed the scheme themselves)."""
    url = (url or "").strip()
    has_scheme = bool(re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*://", url))
    if url and not has_scheme:
        url = "https://" + url
    return url, has_scheme


def analyze_url(url: str):
    normalized, has_scheme = _normalize(url)
    parsed = urlparse(normalized)
    domain = (parsed.hostname or "").lower()
    full = normalized.lower()

    score = 0
    findings = []
    explanation = []

    def flag(points, finding, reason):
        nonlocal score
        score += points
        findings.append(finding)
        explanation.append(reason)

    if not domain:
        return {
            "risk": "Low",
            "score": 0,
            "confidence": 50,
            "type": "Invalid URL",
            "findings": [],
            "recommendation": ["Enter a complete website address, e.g. https://example.com"],
            "explanation": ["Could not read a domain from the URL provided."],
            "phone": [], "email": [], "website": [url], "upi": [], "bank": [],
        }

    trusted = any(domain.endswith(s) for s in TRUSTED_SUFFIXES) or _is_official(domain)

    try:
        ipaddress.ip_address(domain)
        flag(30, "IP address instead of domain", "Website uses a raw IP address instead of a domain name.")
    except ValueError:
        pass

    # Only judge the scheme when the user actually typed one.
    if has_scheme and parsed.scheme == "http":
        flag(10, "No HTTPS", "Connection is not encrypted (no HTTPS).")

    if "@" in parsed.netloc:
        flag(30, "'@' in URL", "URL contains '@', which can hide the real destination.")

    if domain.count("-") >= 2:
        flag(20, "Multiple hyphens in domain", "Domain contains several hyphens, common in fake sites.")
    elif "-" in domain:
        flag(10, "Hyphen in domain", "Domain contains a hyphen.")

    if len(domain) > 30:
        flag(15, "Very long domain", "Domain name is unusually long.")

    if domain.count(".") >= 4:
        flag(15, "Many subdomains", "URL has many subdomains, often used to imitate real sites.")

    if "xn--" in domain:
        flag(25, "Punycode domain", "Domain uses look-alike (punycode) characters.")

    for tld in SUSPICIOUS_TLDS:
        if domain.endswith(tld):
            flag(20, f"Uses {tld} domain", f"The {tld} domain extension is frequently used for scams.")
            break

    if domain in SHORTENERS:
        flag(20, "URL shortener", "Shortened link hides the final destination.")

    if not trusted:
        for word in IMPERSONATION_WORDS:
            if word in domain:
                flag(15, f"Impersonates '{word}'", f"Domain contains '{word}' but is not an official .gov.in site.")

    for word in SUSPICIOUS_WORDS:
        if word in full:
            flag(8, word, f"Contains suspicious keyword: '{word}'")

    score = min(score, 100)
    if trusted:
        score = min(score, 20)
        explanation.insert(0, "Domain belongs to an official government / bank website.")

    if score >= 60:
        risk, scam_type = "High", "Phishing Website"
    elif score >= 30:
        risk, scam_type = "Medium", "Suspicious Website"
    else:
        risk, scam_type = "Low", "Safe Website"

    if not explanation:
        explanation = ["No common phishing indicators found in this URL."]

    if risk == "High":
        recommendation = [
            "Do not open this website.",
            "Do not enter OTP or bank details.",
            "Report the website at cybercrime.gov.in",
        ]
    elif risk == "Medium":
        recommendation = [
            "Verify the website before logging in.",
            "Avoid sharing personal information.",
        ]
    else:
        recommendation = [
            "No major risk detected.",
            "Still verify the website before entering sensitive data.",
        ]

    confidence = min(75 + len(findings) * 3, 97)

    return {
        "risk": risk,
        "score": score,
        "confidence": confidence,
        "type": scam_type,
        "findings": findings,
        "recommendation": recommendation,
        "explanation": explanation,
        # Same shape as text analysis so the UI and reports can treat both alike.
        "phone": [],
        "email": [],
        "website": [normalized],
        "upi": [],
        "bank": [],
    }
