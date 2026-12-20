from datetime import datetime, timezone
from typing import Any, Dict, List

from src.repositories.assignment_repository import list_assignments
from src.repositories.donation_repository import list_donations
from src.repositories.request_repository import list_shelter_requests
from src.repositories.shelter_repository import list_shelters
from src.repositories.user_repository import list_users_by_role
from src.utils.validation import normalize_item_type


def _normalized_item_or_empty(raw_item: Any) -> str:
    if not isinstance(raw_item, str) or not raw_item.strip():
        return ""
    try:
        return normalize_item_type(raw_item)
    except Exception:
        return ""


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

    total_blankets_donated = sum(
        int(d.get("quantity") or 0)
        for d in donations
        if _normalized_item_or_empty(d.get("itemType")) == "Blankets"
    )
    total_jackets_donated = sum(
        int(d.get("quantity") or 0)
        for d in donations
        if _normalized_item_or_empty(d.get("itemType")) == "Winter Jackets"
    )
    shelters_supported = len(
        {a.get("shelterId") for a in delivered_assignments if a.get("shelterId")}
    )
    successful_deliveries = len(delivered_assignments)
    active_volunteers = len(
        {
            a.get("volunteerId")
            for a in assignments
            if a.get("status") in ("CLAIMED", "PICKED_UP") and a.get("volunteerId")
        }
    )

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
        "totalBlanketsDonated": total_blankets_donated,
        "totalJacketsDonated": total_jackets_donated,
        "sheltersSupported": shelters_supported,
        "successfulDeliveries": successful_deliveries,
        "activeVolunteers": active_volunteers,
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
        "totalBlanketsDonated": stats["totalBlanketsDonated"],
        "totalJacketsDonated": stats["totalJacketsDonated"],
        "sheltersSupported": stats["sheltersSupported"],
        "successfulDeliveries": stats["successfulDeliveries"],
        "activeVolunteers": stats["activeVolunteers"],
        "generatedAt": stats["generatedAt"],
    }
