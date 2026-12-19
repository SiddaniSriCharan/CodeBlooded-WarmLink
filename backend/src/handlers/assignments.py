from src.repositories.assignment_repository import list_assignments
from src.services.assignment_service import claim_assignment, update_assignment_status
from src.utils.auth import require_role
from src.utils.errors import ValidationError
from src.utils.http import json_response, parse_json_body, with_handler
from src.utils.validation import ASSIGNMENT_STATUSES, require_non_empty_string, validate_enum


@with_handler
def list_assignments_handler(event):
    require_role(event, ["Volunteer", "Admin", "Shelter"])
    qs = event.get("queryStringParameters") or {}
    status = validate_enum(qs["status"].upper(), ASSIGNMENT_STATUSES, "status") if qs.get("status") else None
    volunteer_id = str(qs["volunteerId"]) if qs.get("volunteerId") else None

    assignments = list_assignments(status=status, volunteer_id=volunteer_id)
    return json_response(200, {"success": True, "count": len(assignments), "assignments": assignments})


@with_handler
def claim_assignment_handler(event):
    auth = require_role(event, ["Volunteer", "Admin"])
    assignment_id = (event.get("pathParameters") or {}).get("assignmentId")
    if not assignment_id:
        raise ValidationError("assignmentId path parameter is required")

    body = parse_json_body(event)
    volunteer = (
        {"userId": str(body["volunteerId"]), "name": body.get("volunteerName") or "Volunteer"}
        if auth["role"] == "Admin" and body.get("volunteerId")
        else auth
    )

    assignment = claim_assignment(assignment_id=assignment_id, volunteer=volunteer)
    return json_response(200, {"success": True, "assignment": assignment})


@with_handler
def update_assignment_status_handler(event):
    auth = require_role(event, ["Volunteer", "Admin"])
    assignment_id = (event.get("pathParameters") or {}).get("assignmentId")
    if not assignment_id:
        raise ValidationError("assignmentId path parameter is required")

    body = parse_json_body(event)
    raw_status = require_non_empty_string(body.get("status"), "status", 30).upper()

    assignment = update_assignment_status(assignment_id=assignment_id, status=raw_status, actor=auth)
    return json_response(200, {"success": True, "assignment": assignment})
