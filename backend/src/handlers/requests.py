from src.repositories.request_repository import (
    create_shelter_request,
    get_request_by_id,
    list_shelter_requests,
)
from src.repositories.shelter_repository import get_shelter_by_id
from src.utils.auth import require_role
from src.utils.errors import ForbiddenError, ValidationError
from src.utils.http import json_response, parse_json_body, with_handler
from src.utils.validation import (
    REQUEST_PRIORITIES,
    REQUEST_STATUSES,
    normalize_item_type,
    normalize_priority,
    optional_string,
    require_non_empty_string,
    validate_enum,
    validate_positive_int,
)


@with_handler
def create_request_handler(event):
    auth = require_role(event, ["Shelter", "Admin"])
    body = parse_json_body(event)

    shelter_id = require_non_empty_string(body.get("shelterId"), "shelterId", 100)
    shelter = get_shelter_by_id(shelter_id)

    if auth["role"] != "Admin" and shelter["ownerUserId"] != auth["userId"]:
        raise ForbiddenError("You can only create supply requests for your own shelter")

    raw_item = body.get("itemType") if body.get("itemType") is not None else body.get("item")
    item_type = normalize_item_type(raw_item, "itemType")
    raw_qty = body.get("requestedQuantity") if body.get("requestedQuantity") is not None else body.get("quantity")
    requested_quantity = validate_positive_int(raw_qty, "requestedQuantity")
    priority = normalize_priority(body["priority"]) if body.get("priority") else "MEDIUM"
    location = optional_string(body.get("location"), "location", 200) or shelter.get("location") or shelter.get("area") or ""

    req = create_shelter_request(
        shelter_id=shelter_id,
        shelter_name=shelter["name"],
        created_by_user_id=auth["userId"],
        item_type=item_type,
        requested_quantity=requested_quantity,
        priority=priority,
        location=location,
    )
    return json_response(201, {"success": True, "request": req})


@with_handler
def list_requests_handler(event):
    qs = event.get("queryStringParameters") or {}
    shelter_id = str(qs["shelterId"]) if qs.get("shelterId") else None
    status = validate_enum(qs["status"].upper(), REQUEST_STATUSES, "status") if qs.get("status") else None
    priority = validate_enum(qs["priority"].upper(), REQUEST_PRIORITIES, "priority") if qs.get("priority") else None

    requests = list_shelter_requests(shelter_id=shelter_id, status=status, priority=priority)
    return json_response(200, {"success": True, "count": len(requests), "requests": requests})


@with_handler
def get_request_handler(event):
    request_id = (event.get("pathParameters") or {}).get("requestId")
    if not request_id:
        raise ValidationError("requestId path parameter is required")
    req = get_request_by_id(request_id)
    return json_response(200, {"success": True, "request": req})
