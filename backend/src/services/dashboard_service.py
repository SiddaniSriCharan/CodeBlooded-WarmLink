from datetime import datetime, timezone
from typing import Any, Dict, List

from src.repositories.assignment_repository import list_assignments
from src.repositories.donation_repository import list_donations
from src.repositories.request_repository import list_shelter_requests
from src.repositories.shelter_repository import list_shelters
from src.repositories.user_repository import list_users_by_role


def _count_by_field(items: List[Dict[str, Any]], field: str) -> Dict[str, int]:
    counts: Dict[str, int] = {}
    for item in items:
        key = item.get(field) or "UNKNOWN"
        counts[key] = counts.get(key, 0) + 1
    return counts


def get_dashboard_stats() -> Dict[str, Any]:
    donations = list_donations()
    shelters = list_shelters()
    volunteers = list_users_by_role("Volunteer")
    requests = list_shelter_requests()
    assignments = list_assignments()

    total_donations = len(donations)
    total_donated_items = sum(int(d.get("quantity") or 0) for d in donations)
    total_shelters = len(shelters)
    total_volunteers = len(volunteers)

    delivered_assignments = [a for a in assignments if a.get("status") == "DELIVERED"]
    total_delivered_supplies = sum(int(a.get("allocatedQuantity") or 0) for a in delivered_assignments)

    pending_donations = sum(
        1
        for d in donations
        if d.get("status") in ("AVAILABLE", "PARTIALLY_RESERVED", "RESERVED", "PICKED_UP")
    )

    active_assignments = sum(
        1 for a in assignments if a.get("status") in ("AVAILABLE", "CLAIMED", "PICKED_UP")
    )

    urgent_shelter_requests = sum(
        1
        for r in requests
        if r.get("priority") in ("CRITICAL", "HIGH")
        and r.get("status") not in ("FULFILLED", "CANCELLED")
    )

    return {
        "totalDonations": total_donations,
        "totalDonatedItems": total_donated_items,
        "totalShelters": total_shelters,
        "totalVolunteers": total_volunteers,
        "totalDeliveredSupplies": total_delivered_supplies,
        "pendingDonations": pending_donations,
        "activeAssignments": active_assignments,
        "urgentShelterRequests": urgent_shelter_requests,
        "breakdown": {
            "donationsByStatus": _count_by_field(donations, "status"),
            "assignmentsByStatus": _count_by_field(assignments, "status"),
            "requestsByPriority": _count_by_field(requests, "priority"),
        },
        "generatedAt": datetime.now(timezone.utc).isoformat(),
    }


def get_public_impact_stats() -> Dict[str, Any]:
    stats = get_dashboard_stats()
    return {
        "totalDonations": stats["totalDonations"],
        "totalDonatedItems": stats["totalDonatedItems"],
        "totalShelters": stats["totalShelters"],
        "totalVolunteers": stats["totalVolunteers"],
        "totalDeliveredSupplies": stats["totalDeliveredSupplies"],
        "generatedAt": stats["generatedAt"],
    }
