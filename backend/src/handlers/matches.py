from src.repositories.assignment_repository import list_assignments
from src.services.matching_service import (
    commit_match_assignment,
    generate_and_persist_matches,
    preview_matches,
)
from src.utils.auth import require_auth, require_role
from src.utils.http import json_response, parse_json_body, with_handler
from src.utils.validation import require_non_empty_string, validate_positive_int


@with_handler
def preview_matches_handler(event):
    require_auth(event)
    qs = event.get("queryStringParameters") or {}
    proposed = preview_matches()

    payload = {
        "success": True,
        "count": len(proposed),
        "matches": proposed,
    }
    if qs.get("includeAssignments") == "true":
        payload["assignments"] = list_assignments()
    return json_response(200, payload)


@with_handler
def create_matches_handler(event):
    require_role(event, ["Admin", "Shelter"])
    body = parse_json_body(event)

    if body.get("donationId") or body.get("requestId"):
        donation_id = require_non_empty_string(body.get("donationId"), "donationId", 100)
        request_id = require_non_empty_string(body.get("requestId"), "requestId", 100)
        quantity = validate_positive_int(body["quantity"], "quantity") if body.get("quantity") is not None else None

        assignment = commit_match_assignment(
            donation_id=donation_id,
            request_id=request_id,
            quantity=quantity,
        )
        return json_response(201, {"success": True, "count": 1, "assignments": [assignment]})

    assignments = generate_and_persist_matches()
    return json_response(201, {"success": True, "count": len(assignments), "assignments": assignments})
