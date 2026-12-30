"""
Create or update a police officer account.

Usage (from the backend folder, with MONGO_URL set):
    python create_police.py officer@police.gov.in "Inspector Name"
You will be asked for the password.
"""

import getpass
import sys
from datetime import datetime, timezone

from auth.security import hash_password
from database.db import users_collection


def upsert_police(email: str, name: str, password: str) -> str:
    email = email.strip().lower()
    result = users_collection.update_one(
        {"email": email},
        {
            "$set": {"name": name, "role": "police", "password_hash": hash_password(password)},
            "$setOnInsert": {"email": email, "created_at": datetime.now(timezone.utc)},
        },
        upsert=True,
    )
    return "created" if result.upserted_id else "updated"


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)

    email_arg = sys.argv[1]
    name_arg = sys.argv[2] if len(sys.argv) > 2 else "Police Officer"
    pw = getpass.getpass("Password (min 8 characters): ")
    if len(pw) < 8:
        sys.exit("Password must be at least 8 characters.")
    if pw != getpass.getpass("Repeat password: "):
        sys.exit("Passwords do not match.")

    print(f"Police account {upsert_police(email_arg, name_arg, pw)}: {email_arg}")
