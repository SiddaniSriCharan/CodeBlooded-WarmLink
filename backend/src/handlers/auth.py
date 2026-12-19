from src.db.keys import sanitize_item
from src.repositories.user_repository import create_user, find_user_by_email
from src.utils.auth import hash_password, sign_jwt, verify_password
from src.utils.errors import ConflictError, UnauthorizedError, ValidationError
from src.utils.http import json_response, parse_json_body, with_handler
from src.utils.validation import require_non_empty_string, validate_email


@with_handler
def login_handler(event):
    body = parse_json_body(event)
    email = validate_email(body.get("email"), "email")
    password = require_non_empty_string(body.get("password"), "password", 128)

    user_record = find_user_by_email(email)
    if not user_record or not user_record.get("passwordHash") or not verify_password(password, user_record["passwordHash"]):
        raise UnauthorizedError("Invalid email or password")

    user = sanitize_item(user_record)
    token = sign_jwt({
        "userId": user["userId"],
        "email": user["email"],
        "role": user["role"],
        "name": user["name"],
    })
    return json_response(200, {"success": True, "token": token, "user": user})


@with_handler
def guest_donor_handler(event):
    body = parse_json_body(event)
    name = require_non_empty_string(body.get("name"), "name", 120)
    email = validate_email(body.get("email"), "email")

    existing = find_user_by_email(email)
    if existing:
        if existing.get("hasPassword"):
            raise ConflictError("This email belongs to a password-protected account. Please log in to continue.")
        if existing.get("role") != "Donor":
            raise ValidationError(
                f"This email is registered with role '{existing.get('role')}'. Please log in or use a donor email."
            )
        user = sanitize_item(existing)
    else:
        user = create_user(name=name, email=email, role="Donor", password_hash=None)

    token = sign_jwt({
        "userId": user["userId"],
        "email": user["email"],
        "role": user["role"],
        "name": user["name"],
    })
    return json_response(200, {"success": True, "token": token, "user": user})
