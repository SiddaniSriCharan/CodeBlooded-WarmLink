import re
from typing import Any, Callable, Dict, List, Optional, Tuple
from urllib.parse import unquote

from src.handlers.assignments import (
    claim_assignment_handler,
    list_assignments_handler,
    update_assignment_status_handler,
)
from src.handlers.auth import guest_donor_handler, login_handler
from src.handlers.contact import create_contact_handler
from src.handlers.dashboard import (
    get_dashboard_stats_handler,
    get_public_impact_handler,
    health_handler,
)
from src.handlers.donations import (
    create_donation_handler,
    get_donation_handler,
    list_donations_handler,
    update_donation_handler,
)
from src.handlers.inventory import (
    cancel_donation_handler,
    get_collection_points_inventory_handler,
    get_inventory_summary_handler,
)
from src.handlers.matches import create_matches_handler, preview_matches_handler
from src.handlers.requests import (
    create_request_handler,
    get_request_handler,
    list_requests_handler,
)
from src.handlers.shelters import (
    create_shelter_handler,
    get_shelter_handler,
    list_shelters_handler,
    update_shelter_handler,
)
from src.handlers.users import create_user_handler, get_user_handler
from src.handlers.volunteers import (
    get_volunteer_assignments_handler,
    list_volunteers_handler,
    register_volunteer_handler,
)
from src.utils.errors import NotFoundError
from src.utils.http import json_response, map_error_to_response

RouteEntry = Tuple[str, re.Pattern, List[str], Callable[[Dict[str, Any]], Dict[str, Any]]]

ROUTES: List[RouteEntry] = [
    ("GET", re.compile(r"^/health$"), [], health_handler),
    ("POST", re.compile(r"^/auth/login$"), [], login_handler),
    ("POST", re.compile(r"^/auth/guest-donor$"), [], guest_donor_handler),
    ("POST", re.compile(r"^/users$"), [], create_user_handler),
    ("GET", re.compile(r"^/users/([^/]+)$"), ["userId"], get_user_handler),
    ("POST", re.compile(r"^/donations$"), [], create_donation_handler),
    ("GET", re.compile(r"^/donations$"), [], list_donations_handler),
    ("GET", re.compile(r"^/donations/([^/]+)$"), ["donationId"], get_donation_handler),
    ("PUT", re.compile(r"^/donations/([^/]+)$"), ["donationId"], update_donation_handler),
    ("POST", re.compile(r"^/donations/([^/]+)/cancel$"), ["donationId"], cancel_donation_handler),
    ("GET", re.compile(r"^/inventory/summary$"), [], get_inventory_summary_handler),
    ("GET", re.compile(r"^/inventory/collection-points$"), [], get_collection_points_inventory_handler),
    ("POST", re.compile(r"^/shelters$"), [], create_shelter_handler),
    ("GET", re.compile(r"^/shelters$"), [], list_shelters_handler),
    ("GET", re.compile(r"^/shelters/([^/]+)$"), ["shelterId"], get_shelter_handler),
    ("PUT", re.compile(r"^/shelters/([^/]+)$"), ["shelterId"], update_shelter_handler),
    ("POST", re.compile(r"^/requests$"), [], create_request_handler),
    ("GET", re.compile(r"^/requests$"), [], list_requests_handler),
    ("GET", re.compile(r"^/requests/([^/]+)$"), ["requestId"], get_request_handler),
    ("GET", re.compile(r"^/matches$"), [], preview_matches_handler),
    ("POST", re.compile(r"^/matches$"), [], create_matches_handler),
    ("POST", re.compile(r"^/volunteers$"), [], register_volunteer_handler),
    ("GET", re.compile(r"^/volunteers$"), [], list_volunteers_handler),
    ("GET", re.compile(r"^/volunteers/([^/]+)/assignments$"), ["volunteerId"], get_volunteer_assignments_handler),
    ("GET", re.compile(r"^/assignments$"), [], list_assignments_handler),
    ("POST", re.compile(r"^/assignments/([^/]+)/claim$"), ["assignmentId"], claim_assignment_handler),
    ("PATCH", re.compile(r"^/assignments/([^/]+)/status$"), ["assignmentId"], update_assignment_status_handler),
    ("GET", re.compile(r"^/dashboard/stats$"), [], get_dashboard_stats_handler),
    ("GET", re.compile(r"^/impact$"), [], get_public_impact_handler),
    ("POST", re.compile(r"^/contact$"), [], create_contact_handler),
]


def handler(event: Optional[Dict[str, Any]], context: Any = None) -> Dict[str, Any]:
    event = event or {}
    req_ctx = event.get("requestContext") or {}
    method = (req_ctx.get("http", {}).get("method") or event.get("httpMethod") or "GET").upper()
    path = event.get("rawPath") or event.get("path") or "/"

    stage = req_ctx.get("stage")
    if stage and stage != "$default" and path.startswith(f"/{stage}/"):
        path = path[len(stage) + 1 :]
    if len(path) > 1 and path.endswith("/"):
        path = path[:-1]

    if method == "OPTIONS":
        return json_response(204, {})

    for route_method, pattern, param_names, route_handler in ROUTES:
        if route_method != method:
            continue
        match = pattern.match(path)
        if not match:
            continue

        path_params = dict(event.get("pathParameters") or {})
        for idx, name in enumerate(param_names):
            path_params[name] = unquote(match.group(idx + 1))

        enriched_event = {**event, "pathParameters": path_params}
        return route_handler(enriched_event)

    return map_error_to_response(
        NotFoundError(f"Route {method} {path} not found"),
        req_ctx.get("requestId"),
    )
