"""Password hashing and signed session tokens, using only the standard library."""

import base64
import hashlib
import hmac
import json
import os
import secrets
import time

PBKDF2_ITERATIONS = 390_000
TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60  # 7 days

SECRET_KEY = os.getenv("SECRET_KEY")
if not SECRET_KEY:
    # Works, but every restart logs everybody out. Set SECRET_KEY in production.
    print("WARNING: SECRET_KEY is not set; using a random key (sessions reset on restart).")
    SECRET_KEY = secrets.token_urlsafe(48)
_KEY = SECRET_KEY.encode()


def _b64e(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _b64d(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${_b64e(salt)}${_b64e(digest)}"


def verify_password(password: str, stored: str) -> bool:
    try:
        algorithm, iterations, salt, expected = stored.split("$")
        if algorithm != "pbkdf2_sha256":
            return False
        digest = hashlib.pbkdf2_hmac("sha256", password.encode(), _b64d(salt), int(iterations))
        return hmac.compare_digest(digest, _b64d(expected))
    except (ValueError, TypeError):
        return False


def create_token(user_id: str, role: str) -> str:
    payload = {"sub": user_id, "role": role, "exp": int(time.time()) + TOKEN_TTL_SECONDS}
    body = _b64e(json.dumps(payload, separators=(",", ":")).encode())
    signature = _b64e(hmac.new(_KEY, body.encode(), hashlib.sha256).digest())
    return f"{body}.{signature}"


def decode_token(token: str):
    """Returns the payload of a valid, unexpired token, otherwise None."""
    try:
        body, signature = token.split(".")
        expected = _b64e(hmac.new(_KEY, body.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(signature, expected):
            return None
        payload = json.loads(_b64d(body))
        if payload.get("exp", 0) < time.time():
            return None
        return payload
    except (ValueError, TypeError, json.JSONDecodeError):
        return None
