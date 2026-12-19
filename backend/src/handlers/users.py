from src.repositories.user_repository import create_user, get_user_by_id
from src.utils.auth import hash_password, require_auth, sign_jwt
from src.utils.errors import ForbiddenError, NotFoundError, ValidationError
from src.utils.http import json_response, parse_json_body, with_handler
from src.utils.validation import normalize_role, optional_string, require_non_empty_string, validate_email


@with_handler
def create_user_handler(event):
    body = parse_json_body(event)
    name = require_non_empty_string(body.get("name"), "name", 120)
    email = validate_email(body.get("email"), "email")
    role = normalize_role(body.get("role"))
    phone = optional_string(body.get("phone"), "phone", 30)
    location = optional_string(body.get("location"), "location", 200)
    interest = optional_string(body.get("interest"), "interest", 200)

    password_hash = None
    raw_password = body.get("password")
    if raw_password is not None and raw_password != "":
        if not isinstance(raw_password, str) or len(raw_password) < 6:
            raise ValidationError("password must be at least 6 characters long")
        password_hash = hash_password(raw_password)

    user = create_user(
        name=name,
        email=email,
        role=role,
        phone=phone,
        location=location,
        interest=interest,
        password_hash=password_hash,
    )

    token = sign_jwt({
        "userId": user["userId"],
        "email": user["email"],
        "role": user["role"],
        "name": user["name"],
    })
    return json_response(201, {"success": True, "user": user, "token": token})


@with_handler
def get_user_handler(event):
    auth = require_auth(event)
    user_id = (event.get("pathParameters") or {}).get("userId")
    if not user_id:
        raise ValidationError("userId path parameter is required")

    if auth["role"] != "Admin" and auth["userId"] != user_id:
        raise ForbiddenError("You can only view your own user profile")

    user = get_user_by_id(user_id)
    if not user:
        raise NotFoundError(f"User '{user_id}' not found")

    return json_response(200, {"success": True, "user": user})
