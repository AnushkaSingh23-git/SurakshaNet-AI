import re
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError, PyMongoError

from auth.dependencies import get_current_user
from auth.security import create_token, hash_password, verify_password
from database.db import users_collection
from utils import rate_limit

router = APIRouter(prefix="/auth", tags=["auth"])

EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")

# Brute-force protection, stored in MongoDB so it survives restarts:
# 5 failed logins per email in 15 minutes, 10 sign-ups per IP address per hour.
MAX_FAILURES = 5
WINDOW_SECONDS = 15 * 60
SIGNUPS_PER_HOUR = 10


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


class SignupRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    email: str = Field(..., max_length=254)
    password: str = Field(..., min_length=6, max_length=128)


class LoginRequest(BaseModel):
    email: str = Field(..., max_length=254)
    password: str = Field(..., max_length=128)
    role: str = Field(..., pattern="^(citizen|police)$")


def public_user(user: dict) -> dict:
    return {
        "id": str(user["_id"]),
        "name": user.get("name", ""),
        "email": user["email"],
        "role": user["role"],
    }


def session_response(user: dict) -> dict:
    return {"token": create_token(str(user["_id"]), user["role"]), "user": public_user(user)}


@router.post("/signup")
def signup(data: SignupRequest, request: Request):
    """Creates a citizen account. Police accounts are created by an administrator."""
    rate_limit.enforce(
        f"signup:{client_ip(request)}", SIGNUPS_PER_HOUR, 3600,
        "Too many sign-ups from this network. Please try again later.",
    )
    email = data.email.strip().lower()
    name = data.name.strip()

    if not name:
        raise HTTPException(status_code=400, detail="Please enter your full name.")
    if not EMAIL_RE.match(email):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")

    user = {
        "name": name,
        "email": email,
        "password_hash": hash_password(data.password),
        "role": "citizen",
        "created_at": datetime.now(timezone.utc),
    }

    try:
        result = users_collection.insert_one(user)
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail="An account with this email already exists. Please log in.")
    except PyMongoError as e:
        print("DB ERROR:", e)
        raise HTTPException(status_code=503, detail="Database unavailable. Please try again later.")

    user["_id"] = result.inserted_id
    return session_response(user)


@router.post("/login")
def login(data: LoginRequest):
    email = data.email.strip().lower()

    failure_key = f"login:{email}"
    if rate_limit.count(failure_key, WINDOW_SECONDS) >= MAX_FAILURES:
        raise HTTPException(status_code=429, detail="Too many failed attempts. Please wait 15 minutes and try again.")

    try:
        user = users_collection.find_one({"email": email})
    except PyMongoError as e:
        print("DB ERROR:", e)
        raise HTTPException(status_code=503, detail="Database unavailable. Please try again later.")

    if not user or not verify_password(data.password, user.get("password_hash", "")) or user.get("role") != data.role:
        rate_limit.hit(failure_key, MAX_FAILURES, WINDOW_SECONDS)
        # Same message in every case, so attackers can't tell which emails exist.
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    rate_limit.reset(failure_key)
    return session_response(user)


@router.get("/me")
def me(user: dict = Depends(get_current_user)):
    return public_user(user)
