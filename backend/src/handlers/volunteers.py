from src.repositories.assignment_repository import list_assignments
from src.repositories.user_repository import create_user, get_user_by_id, list_users_by_role
from src.utils.auth import hash_password, require_auth, require_role, sign_jwt
from src.utils.errors import ForbiddenError, NotFoundError, ValidationError
from src.utils.http import json_response, parse_json_body, with_handler
from src.utils.validation import optional_string, require_non_empty_string, validate_email


@with_handler
def register_volunteer_handler(event):
    body = parse_json_body(event)
    name = require_non_empty_string(body.get("name"), "name", 120)
    email = validate_email(body.get("email"), "email")
    phone = require_non_empty_string(body.get("phone"), "phone", 30)
    interest = optional_string(body.get("interest"), "interest", 200) or "Distribution of essentials"
    location = optional_string(body.get("location"), "location", 200)

    password_hash = None
    raw_password = body.get("password")
    if raw_password is not None and raw_password != "":
        if not isinstance(raw_password, str) or len(raw_password) < 6:
            raise ValidationError("password must be at least 6 characters long")
        password_hash = hash_password(raw_password)

    volunteer = create_user(
        name=name,
        email=email,
        role="Volunteer",
        phone=phone,
        location=location,
        interest=interest,
        password_hash=password_hash,
    )

    token = sign_jwt({
        "userId": volunteer["userId"],
        "email": volunteer["email"],
        "role": volunteer["role"],
        "name": volunteer["name"],
    })
    return json_response(201, {"success": True, "volunteer": volunteer, "user": volunteer, "token": token})


@with_handler
def list_volunteers_handler(event):
    require_role(event, ["Admin", "Volunteer", "Shelter"])
    volunteers = list_users_by_role("Volunteer")
    return json_response(200, {"success": True, "count": len(volunteers), "volunteers": volunteers})


@with_handler
def get_volunteer_assignments_handler(event):
    auth = require_auth(event)
    volunteer_id = (event.get("pathParameters") or {}).get("volunteerId")
    if not volunteer_id:
        raise ValidationError("volunteerId path parameter is required")

    if auth["role"] != "Admin" and auth["userId"] != volunteer_id:
        raise ForbiddenError("You can only view your own volunteer assignments")

    volunteer = get_user_by_id(volunteer_id)
    if not volunteer or volunteer.get("role") != "Volunteer":
        raise NotFoundError(f"Volunteer '{volunteer_id}' not found")

    assignments = list_assignments(volunteer_id=volunteer_id)
    return json_response(200, {"success": True, "count": len(assignments), "assignments": assignments})
