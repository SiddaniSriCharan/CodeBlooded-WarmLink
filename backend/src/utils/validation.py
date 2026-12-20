import re
from typing import Any, List, Optional

from src.utils.errors import ValidationError

USER_ROLES = ["Donor", "Shelter", "Volunteer", "Admin"]

DONATION_STATUSES = [
    "AVAILABLE",
    "PARTIALLY_RESERVED",
    "RESERVED",
    "PICKED_UP",
    "DELIVERED",
    "CANCELLED",
]

REQUEST_PRIORITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"]

REQUEST_STATUSES = [
    "OPEN",
    "PARTIALLY_MATCHED",
    "MATCHED",
    "FULFILLED",
    "CANCELLED",
]

ASSIGNMENT_STATUSES = [
    "AVAILABLE",
    "CLAIMED",
    "PICKED_UP",
    "DELIVERED",
    "CANCELLED",
]

ITEM_ALIASES = {
    "blanket": "Blankets",
    "blankets": "Blankets",
    "jacket": "Winter Jackets",
    "jackets": "Winter Jackets",
    "winter jacket": "Winter Jackets",
    "winter jackets": "Winter Jackets",
    "coat": "Winter Jackets",
    "coats": "Winter Jackets",
    "sweater": "Sweaters",
    "sweaters": "Sweaters",
    "woollen sock": "Woollen Socks",
    "woollen socks": "Woollen Socks",
    "woolen socks": "Woollen Socks",
    "socks": "Woollen Socks",
    "glove": "Gloves",
    "gloves": "Gloves",
    "scarf": "Scarves",
    "scarves": "Scarves",
    "heater": "Portable Heaters",
    "heaters": "Portable Heaters",
    "sleeping bag": "Sleeping Bags",
    "sleeping bags": "Sleeping Bags",
}

_EMAIL_REGEX = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def require_non_empty_string(value: Any, field_name: str, max_length: int = 200) -> str:
    if not isinstance(value, str) or len(value.strip()) == 0:
        raise ValidationError(f"{field_name} is required and must be a non-empty string")
    trimmed = value.strip()
    if len(trimmed) > max_length:
        raise ValidationError(f"{field_name} must be at most {max_length} characters")
    return trimmed


def optional_string(value: Any, field_name: str, max_length: int = 500) -> str:
    if value is None or value == "":
        return ""
    if not isinstance(value, str):
        raise ValidationError(f"{field_name} must be a string")
    trimmed = value.strip()
    if len(trimmed) > max_length:
        raise ValidationError(f"{field_name} must be at most {max_length} characters")
    return trimmed


def validate_email(value: Any, field_name: str = "email") -> str:
    email = require_non_empty_string(value, field_name, 254).lower()
    if not _EMAIL_REGEX.match(email):
        raise ValidationError(f"{field_name} must be a valid email address")
    return email


def validate_positive_int(value: Any, field_name: str = "quantity", max_val: int = 100000) -> int:
    if isinstance(value, bool):
        raise ValidationError(f"{field_name} must be a positive integer greater than 0")
    if isinstance(value, str) and value.strip() != "":
        try:
            num = float(value)
            if not num.is_integer():
                raise ValidationError(f"{field_name} must be a positive integer greater than 0")
            num = int(num)
        except ValueError as exc:
            raise ValidationError(f"{field_name} must be a positive integer greater than 0") from exc
    elif isinstance(value, (int, float)):
        if isinstance(value, float) and not value.is_integer():
            raise ValidationError(f"{field_name} must be a positive integer greater than 0")
        num = int(value)
    else:
        raise ValidationError(f"{field_name} must be a positive integer greater than 0")

    if num <= 0:
        raise ValidationError(f"{field_name} must be a positive integer greater than 0")
    if num > max_val:
        raise ValidationError(f"{field_name} cannot exceed {max_val}")
    return num


def validate_enum(value: Any, allowed: List[str], field_name: str) -> str:
    if value not in allowed:
        raise ValidationError(f"{field_name} must be one of: {', '.join(allowed)}")
    return value


def normalize_role(role: Any) -> str:
    raw = require_non_empty_string(role, "role", 30).lower()
    matched = next((r for r in USER_ROLES if r.lower() == raw), None)
    if not matched:
        raise ValidationError(f"role must be one of: {', '.join(USER_ROLES)}")
    return matched


def normalize_priority(priority: Any) -> str:
    raw = require_non_empty_string(priority, "priority", 20).upper()
    return validate_enum(raw, REQUEST_PRIORITIES, "priority")


def normalize_item_type(item_type: Any, field_name: str = "itemType") -> str:
    raw = require_non_empty_string(item_type, field_name, 100)
    return ITEM_ALIASES.get(raw.lower(), raw)
