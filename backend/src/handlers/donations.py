from src.repositories.donation_repository import (
    create_donation,
    get_donation_by_id,
    list_donations,
    update_donation,
)
from src.utils.auth import require_role
from src.utils.errors import ForbiddenError, ValidationError
from src.utils.http import json_response, parse_json_body, with_handler
from src.utils.validation import (
    DONATION_STATUSES,
    normalize_item_type,
    optional_string,
    validate_enum,
    validate_positive_int,
)


@with_handler
def create_donation_handler(event):
    auth = require_role(event, ["Donor", "Admin"])
    body = parse_json_body(event)

    raw_item = body.get("itemType") if body.get("itemType") is not None else body.get("item")
    item_type = normalize_item_type(raw_item, "itemType")
    quantity = validate_positive_int(body.get("quantity"), "quantity")
    description = optional_string(body.get("description"), "description", 500)
    raw_loc = body.get("pickupLocation") if body.get("pickupLocation") is not None else body.get("location")
    pickup_location = optional_string(raw_loc, "pickupLocation", 200)

    donor_id = str(body["donorId"]) if auth["role"] == "Admin" and body.get("donorId") else auth["userId"]
    raw_name = body.get("donorName") if body.get("donorName") is not None else body.get("name")
    donor_name = optional_string(raw_name, "donorName", 120) or auth.get("name") or "Donor"
    raw_email = body.get("donorEmail") if body.get("donorEmail") is not None else body.get("email")
    donor_email = optional_string(raw_email, "donorEmail", 254) or auth.get("email") or ""

    donation = create_donation(
        donor_id=donor_id,
        donor_name=donor_name,
        donor_email=donor_email,
        item_type=item_type,
        quantity=quantity,
        description=description,
        pickup_location=pickup_location,
    )
    return json_response(201, {"success": True, "donation": donation})


@with_handler
def list_donations_handler(event):
    qs = event.get("queryStringParameters") or {}
    status = validate_enum(qs["status"].upper(), DONATION_STATUSES, "status") if qs.get("status") else None
    item_type = normalize_item_type(qs["itemType"], "itemType") if qs.get("itemType") else None
    donor_id = str(qs["donorId"]) if qs.get("donorId") else None

    donations = list_donations(status=status, item_type=item_type, donor_id=donor_id)
    return json_response(200, {"success": True, "count": len(donations), "donations": donations})


@with_handler
def get_donation_handler(event):
    donation_id = (event.get("pathParameters") or {}).get("donationId")
    if not donation_id:
        raise ValidationError("donationId path parameter is required")
    donation = get_donation_by_id(donation_id)
    return json_response(200, {"success": True, "donation": donation})


@with_handler
def update_donation_handler(event):
    auth = require_role(event, ["Donor", "Admin"])
    donation_id = (event.get("pathParameters") or {}).get("donationId")
    if not donation_id:
        raise ValidationError("donationId path parameter is required")

    existing = get_donation_by_id(donation_id)
    if auth["role"] != "Admin" and existing["donorId"] != auth["userId"]:
        raise ForbiddenError("You can only update your own donations")

    body = parse_json_body(event)
    updates = {}
    if "itemType" in body or "item" in body:
        raw_item = body.get("itemType") if body.get("itemType") is not None else body.get("item")
        updates["itemType"] = normalize_item_type(raw_item, "itemType")
    if "quantity" in body:
        updates["quantity"] = validate_positive_int(body["quantity"], "quantity")
    if "description" in body:
        updates["description"] = optional_string(body["description"], "description", 500)
    if "pickupLocation" in body or "location" in body:
        raw_loc = body.get("pickupLocation") if body.get("pickupLocation") is not None else body.get("location")
        updates["pickupLocation"] = optional_string(raw_loc, "pickupLocation", 200)

    if not updates:
        raise ValidationError("No valid updatable fields provided")

    donation = update_donation(donation_id, updates)
    return json_response(200, {"success": True, "donation": donation})
