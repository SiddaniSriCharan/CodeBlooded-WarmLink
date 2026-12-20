from src.services.inventory_service import cancel_donation, get_inventory_summary
from src.utils.auth import require_role
from src.utils.errors import ValidationError
from src.utils.http import json_response, with_handler
from src.utils.validation import DONATION_STATUSES, normalize_item_type, validate_enum


@with_handler
def get_inventory_summary_handler(event):
    qs = event.get("queryStringParameters") or {}
    category = normalize_item_type(qs["category"], "category") if qs.get("category") else None
    location = str(qs["location"]).strip() if qs.get("location") else None
    status = validate_enum(qs["status"].upper(), DONATION_STATUSES, "status") if qs.get("status") else None

    data = get_inventory_summary(category=category, location=location, status=status)
    return json_response(200, {"success": True, **data})


@with_handler
def get_collection_points_inventory_handler(event):
    qs = event.get("queryStringParameters") or {}
    category = normalize_item_type(qs["category"], "category") if qs.get("category") else None
    location = str(qs["location"]).strip() if qs.get("location") else None

    data = get_inventory_summary(category=category, location=location)
    return json_response(
        200,
        {
            "success": True,
            "summary": data["summary"],
            "collectionPoints": data["byCollectionPoint"],
            "lowStockCollectionPoints": data["lowStockCollectionPoints"],
            "generatedAt": data["generatedAt"],
        },
    )


@with_handler
def cancel_donation_handler(event):
    auth = require_role(event, ["Donor", "Admin"])
    donation_id = (event.get("pathParameters") or {}).get("donationId")
    if not donation_id:
        raise ValidationError("donationId path parameter is required")

    donation = cancel_donation(donation_id=donation_id, actor=auth)
    return json_response(200, {"success": True, "donation": donation})
