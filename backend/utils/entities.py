"""Normalised evidence keys used to link reports that share a phone number,
UPI ID, website or email address (a likely fraud network).

Bank names are not linked: "SBI" alone is far too common to connect cases.
"""

import re

LINKABLE_FIELDS = ("phone", "upi", "website", "email")


def normalize(field: str, value: str) -> str:
    v = str(value).strip().lower()
    if field == "phone":
        digits = re.sub(r"\D", "", v)
        return digits[-10:] if len(digits) >= 10 else digits
    if field == "website":
        v = re.sub(r"^[a-z][a-z0-9+.-]*://", "", v)
        v = re.sub(r"^www\.", "", v)
        return v.rstrip("/")
    return v


def entity_keys(doc: dict) -> list:
    keys = []
    for field in LINKABLE_FIELDS:
        for value in doc.get(field) or []:
            norm = normalize(field, value)
            # Very short values (e.g. a 4-digit number) would link unrelated cases.
            if len(norm) >= 5:
                key = f"{field}:{norm}"
                if key not in keys:
                    keys.append(key)
    return keys


def split_key(key: str):
    field, _, value = key.partition(":")
    return field, value


def case_id_for(oid) -> str:
    return f"SRK-{str(oid)[-6:].upper()}"
