from bson import ObjectId
from bson.errors import InvalidId
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pymongo.errors import PyMongoError

from auth.security import decode_token
from database.db import users_collection

bearer = HTTPBearer(auto_error=False)


def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(bearer)) -> dict:
    if credentials is None:
        raise HTTPException(status_code=401, detail="Please log in to continue.")

    payload = decode_token(credentials.credentials)
    if not payload:
        raise HTTPException(status_code=401, detail="Your session has expired. Please log in again.")

    try:
        user = users_collection.find_one({"_id": ObjectId(payload["sub"])})
    except (InvalidId, KeyError):
        user = None
    except PyMongoError:
        raise HTTPException(status_code=503, detail="Database unavailable. Please try again later.")

    if not user or user.get("role") != payload.get("role"):
        raise HTTPException(status_code=401, detail="Your session is no longer valid. Please log in again.")

    return user


def require_role(role: str):
    def dependency(user: dict = Depends(get_current_user)) -> dict:
        if user.get("role") != role:
            raise HTTPException(status_code=403, detail="You do not have access to this resource.")
        return user

    return dependency


require_police = require_role("police")
require_citizen = require_role("citizen")
