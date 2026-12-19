from src.repositories.request_repository import list_shelter_requests
from src.repositories.shelter_repository import (
    create_shelter,
    get_shelter_by_id,
    list_shelters,
    update_shelter,
)
from src.utils.auth import require_role
from src.utils.errors import ForbiddenError, ValidationError
from src.utils.http import json_response, parse_json_body, with_handler
from src.utils.validation import optional_string, require_non_empty_string


@with_handler
def create_shelter_handler(event):
    auth = require_role(event, ["Shelter", "Admin"])
    body = parse_json_body(event)

    name = require_non_empty_string(body.get("name"), "name", 150)
    raw_area = body.get("area") if body.get("area") is not None else body.get("location")
    area = require_non_empty_string(raw_area, "area", 150)
    raw_loc = body.get("location") if body.get("location") is not None else body.get("area")
    location = optional_string(raw_loc, "location", 200) or area
    shelter_type = optional_string(body.get("type"), "type", 100) or "Emergency shelter"
    capacity = optional_string(str(body.get("capacity") or ""), "capacity", 100) or "Standard capacity"
    contact_phone = optional_string(body.get("contactPhone"), "contactPhone", 30)
    contact_email = optional_string(body.get("contactEmail"), "contactEmail", 254) or auth.get("email") or ""

    shelter = create_shelter(
        owner_user_id=auth["userId"],
        name=name,
        area=area,
        location=location,
        type=shelter_type,
        capacity=capacity,
        contact_phone=contact_phone,
        contact_email=contact_email,
    )
    return json_response(201, {"success": True, "shelter": shelter})


@with_handler
def list_shelters_handler(event):
    shelters = list_shelters()
    return json_response(200, {"success": True, "count": len(shelters), "shelters": shelters})


@with_handler
def get_shelter_handler(event):
    shelter_id = (event.get("pathParameters") or {}).get("shelterId")
    if not shelter_id:
        raise ValidationError("shelterId path parameter is required")

    shelter = get_shelter_by_id(shelter_id)
    requests = list_shelter_requests(shelter_id=shelter_id)
    return json_response(200, {"success": True, "shelter": shelter, "requests": requests})


@with_handler
def update_shelter_handler(event):
    auth = require_role(event, ["Shelter", "Admin"])
    shelter_id = (event.get("pathParameters") or {}).get("shelterId")
    if not shelter_id:
        raise ValidationError("shelterId path parameter is required")

    existing = get_shelter_by_id(shelter_id)
    if auth["role"] != "Admin" and existing["ownerUserId"] != auth["userId"]:
        raise ForbiddenError("You can only update your own shelter")

    body = parse_json_body(event)
    updates = {}
    for field in ("name", "area", "location", "type", "capacity", "contactPhone", "contactEmail"):
        if field in body and body[field] is not None:
            updates[field] = optional_string(str(body[field]), field, 200)

    if not updates:
        raise ValidationError("No valid shelter fields provided to update")

    shelter = update_shelter(shelter_id, updates)
    return json_response(200, {"success": True, "shelter": shelter})
