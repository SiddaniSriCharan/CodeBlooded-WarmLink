import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from src.config.env import get_config
from src.db.client import get_doc_client
from src.db.keys import PRIORITY_RANK, Keys, sanitize_item
from src.repositories.donation_repository import list_donations
from src.repositories.request_repository import list_shelter_requests
from src.repositories.shelter_repository import list_shelters
from src.utils.errors import ConflictError, NotFoundError, ValidationError
from src.utils.validation import normalize_item_type

PRIORITY_WEIGHT: Dict[str, int] = {
    "CRITICAL": 40,
    "HIGH": 30,
    "MEDIUM": 15,
    "LOW": 5,
}


def _compute_location_score(pickup_location: str, dropoff_location: str) -> Tuple[int, str]:
    a = (pickup_location or "").strip().lower()
    b = (dropoff_location or "").strip().lower()
    if not a or not b:
        return 5, "Location optional/partial"
    if a == b:
        return 25, f"Exact location match ({pickup_location})"
    tokens_a = {t for t in a.replace(",", " ").split() if len(t) > 2}
    tokens_b = [t for t in b.replace(",", " ").split() if len(t) > 2]
    if any(t in tokens_a for t in tokens_b):
        return 15, "Nearby district/area match"
    return 0, "Different location"


def score_match_candidate(
    donation: Dict[str, Any],
    request: Dict[str, Any],
    shelter: Optional[Dict[str, Any]] = None,
) -> Optional[Dict[str, Any]]:
    raw_don_item = donation.get("itemType")
    raw_req_item = request.get("itemType")
    if not isinstance(raw_don_item, str) or not raw_don_item.strip():
        return None
    if not isinstance(raw_req_item, str) or not raw_req_item.strip():
        return None

    donation_item = normalize_item_type(raw_don_item)
    request_item = normalize_item_type(raw_req_item)
    if donation_item.lower() != request_item.lower():
        return None

    score = 50
    reasons = [f"Item match ({donation_item})"]

    urgency_bonus = PRIORITY_WEIGHT.get(request.get("priority", "MEDIUM"), 5)
    score += urgency_bonus
    reasons.append(f"Priority {request.get('priority')} (+{urgency_bonus})")

    dropoff_location = request.get("location") or (shelter or {}).get("location") or (shelter or {}).get("area") or ""
    loc_score, loc_reason = _compute_location_score(donation.get("pickupLocation", ""), dropoff_location)
    score += loc_score
    reasons.append(f"{loc_reason} (+{loc_score})")

    if donation.get("workingAvailable", 0) >= request.get("workingRemaining", 0):
        score += 10
        reasons.append("Single-donation full fulfillment (+10)")

    return {"score": score, "reasons": reasons, "dropoffLocation": dropoff_location}


def preview_matches() -> List[Dict[str, Any]]:
    donations = list_donations()
    requests = list_shelter_requests()
    shelters = list_shelters()
    shelters_by_id = {s["shelterId"]: s for s in shelters}

    working_donations = [
        {**d, "workingAvailable": d["availableQuantity"]}
        for d in donations
        if d.get("availableQuantity", 0) > 0
        and d.get("status") in ("AVAILABLE", "PARTIALLY_RESERVED")
    ]

    open_requests = sorted(
        [
            {**r, "workingRemaining": r["remainingQuantity"]}
            for r in requests
            if r.get("remainingQuantity", 0) > 0
            and r.get("status") in ("OPEN", "PARTIALLY_MATCHED")
        ],
        key=lambda r: (
            int(PRIORITY_RANK.get(r.get("priority", "LOW"), "9")),
            str(r.get("createdAt", "")),
        ),
    )

    proposed_matches: List[Dict[str, Any]] = []

    for req in open_requests:
        shelter = shelters_by_id.get(req.get("shelterId", ""))
        while req["workingRemaining"] > 0:
            best_candidate = None
            for don in working_donations:
                if don["workingAvailable"] <= 0:
                    continue
                scored = score_match_candidate(don, req, shelter)
                if not scored:
                    continue
                if best_candidate is None or scored["score"] > best_candidate["score"]:
                    best_candidate = {"donation": don, **scored}

            if best_candidate is None:
                break

            don = best_candidate["donation"]
            alloc_qty = min(don["workingAvailable"], req["workingRemaining"])
            don["workingAvailable"] -= alloc_qty
            req["workingRemaining"] -= alloc_qty

            proposed_matches.append(
                {
                    "donationId": don["donationId"],
                    "requestId": req["requestId"],
                    "shelterId": req.get("shelterId", ""),
                    "shelterName": req.get("shelterName") or (shelter or {}).get("name") or "Shelter",
                    "itemType": don.get("itemType", ""),
                    "allocatedQuantity": alloc_qty,
                    "priority": req.get("priority", "MEDIUM"),
                    "pickupLocation": don.get("pickupLocation") or "Donor location",
                    "dropoffLocation": best_candidate["dropoffLocation"] or "Shelter location",
                    "score": best_candidate["score"],
                    "reasons": best_candidate["reasons"],
                }
            )

    return proposed_matches


def commit_match_assignment(
    *,
    donation_id: str,
    request_id: str,
    quantity: Optional[int] = None,
) -> Dict[str, Any]:
    cfg = get_config()
    doc = get_doc_client()

    don_res = doc.get_item(TableName=cfg.table_name, Key=Keys.donation(donation_id))
    req_res = doc.get_item(TableName=cfg.table_name, Key=Keys.request(request_id))
    donation = don_res.get("Item")
    request = req_res.get("Item")

    if not donation:
        raise NotFoundError(f"Donation '{donation_id}' not found")
    if not request:
        raise NotFoundError(f"Shelter request '{request_id}' not found")

    if normalize_item_type(donation["itemType"]).lower() != normalize_item_type(request["itemType"]).lower():
        raise ValidationError(
            f"Item type mismatch: donation is '{donation['itemType']}', request is '{request['itemType']}'"
        )

    if donation.get("availableQuantity", 0) <= 0:
        raise ConflictError("Donation has no remaining available quantity")
    if request.get("remainingQuantity", 0) <= 0:
        raise ConflictError("Shelter request is already fully matched or fulfilled")

    alloc_qty = quantity if quantity is not None else min(donation["availableQuantity"], request["remainingQuantity"])
    if alloc_qty <= 0:
        raise ValidationError("Allocated quantity must be greater than 0")
    if alloc_qty > donation["availableQuantity"]:
        raise ConflictError(
            f"Requested allocation ({alloc_qty}) exceeds donation availableQuantity ({donation['availableQuantity']})"
        )
    if alloc_qty > request["remainingQuantity"]:
        raise ConflictError(
            f"Requested allocation ({alloc_qty}) exceeds request remainingQuantity ({request['remainingQuantity']})"
        )

    new_don_avail = donation["availableQuantity"] - alloc_qty
    new_don_status = "RESERVED" if new_don_avail == 0 else "PARTIALLY_RESERVED"

    new_req_rem = request["remainingQuantity"] - alloc_qty
    new_req_status = "MATCHED" if new_req_rem == 0 else "PARTIALLY_MATCHED"

    now = datetime.now(timezone.utc).isoformat()
    assignment_id = f"asg_{uuid.uuid4()}"

    assignment_item: Dict[str, Any] = {
        **Keys.assignment(assignment_id),
        **Keys.assignment_list_gsi("AVAILABLE", now, assignment_id),
        **Keys.assignment_volunteer_gsi(None, now, assignment_id),
        "entityType": "ASSIGNMENT",
        "assignmentId": assignment_id,
        "donationId": donation["donationId"],
        "donorId": donation.get("donorId", ""),
        "donorName": donation.get("donorName", "Donor"),
        "requestId": request["requestId"],
        "shelterId": request.get("shelterId", ""),
        "shelterName": request.get("shelterName", "Shelter"),
        "itemType": donation["itemType"],
        "allocatedQuantity": alloc_qty,
        "priority": request.get("priority", "MEDIUM"),
        "pickupLocation": donation.get("pickupLocation") or "Donor location",
        "dropoffLocation": request.get("location") or "Shelter location",
        "status": "AVAILABLE",
        "volunteerId": None,
        "volunteerName": None,
        "createdAt": now,
        "updatedAt": now,
    }

    try:
        doc.transact_write_items(
            TransactItems=[
                {
                    "Update": {
                        "TableName": cfg.table_name,
                        "Key": Keys.donation(donation_id),
                        "UpdateExpression": (
                            "SET availableQuantity = availableQuantity - :qty, "
                            "reservedQuantity = reservedQuantity + :qty, "
                            "#status = :newStatus, GSI1SK = :gsi1sk, updatedAt = :now"
                        ),
                        "ConditionExpression": "attribute_exists(PK) AND availableQuantity >= :qty",
                        "ExpressionAttributeNames": {"#status": "status"},
                        "ExpressionAttributeValues": {
                            ":qty": alloc_qty,
                            ":newStatus": new_don_status,
                            ":gsi1sk": f"{new_don_status}#{donation['createdAt']}#{donation_id}",
                            ":now": now,
                        },
                    }
                },
                {
                    "Update": {
                        "TableName": cfg.table_name,
                        "Key": Keys.request(request_id),
                        "UpdateExpression": (
                            "SET remainingQuantity = remainingQuantity - :qty, "
                            "matchedQuantity = matchedQuantity + :qty, "
                            "#status = :newStatus, GSI1SK = :gsi1sk, updatedAt = :now"
                        ),
                        "ConditionExpression": "attribute_exists(PK) AND remainingQuantity >= :qty",
                        "ExpressionAttributeNames": {"#status": "status"},
                        "ExpressionAttributeValues": {
                            ":qty": alloc_qty,
                            ":newStatus": new_req_status,
                            ":gsi1sk": (
                                f"{new_req_status}#{PRIORITY_RANK.get(request['priority'], '9')}"
                                f"#{request['createdAt']}#{request_id}"
                            ),
                            ":now": now,
                        },
                    }
                },
                {
                    "Put": {
                        "TableName": cfg.table_name,
                        "Item": assignment_item,
                        "ConditionExpression": "attribute_not_exists(PK)",
                    }
                },
            ]
        )
    except Exception as err:
        err_name = type(err).__name__
        if err_name == "TransactionCanceledException" or "TransactionCanceledException" in str(err):
            raise ConflictError("Concurrent inventory update prevented match allocation; please retry") from err
        raise

    return sanitize_item(assignment_item)  # type: ignore[return-value]


def generate_and_persist_matches() -> List[Dict[str, Any]]:
    proposed = preview_matches()
    created: List[Dict[str, Any]] = []
    for match in proposed:
        try:
            asg = commit_match_assignment(
                donation_id=match["donationId"],
                request_id=match["requestId"],
                quantity=match["allocatedQuantity"],
            )
            created.append(asg)
        except ConflictError:
            # Skip if a concurrent request already allocated this inventory
            continue
    return created
