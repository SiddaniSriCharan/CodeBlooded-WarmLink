from src.repositories.contact_repository import create_contact_message
from src.utils.http import json_response, parse_json_body, with_handler
from src.utils.validation import require_non_empty_string, validate_email


@with_handler
def create_contact_handler(event):
    body = parse_json_body(event)
    name = require_non_empty_string(body.get("name"), "name", 120)
    email = validate_email(body.get("email"), "email")
    message = require_non_empty_string(body.get("message"), "message", 2000)

    contact = create_contact_message(name=name, email=email, message=message)
    return json_response(201, {"success": True, "contact": contact})
