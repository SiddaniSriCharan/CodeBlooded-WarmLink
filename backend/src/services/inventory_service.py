from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from src.config.env import get_config
from src.db.client import get_doc_client
from src.db.keys import Keys, sanitize_item
from src.repositories.donation_repository import list_donations
from src.utils.errors import ConflictError, ForbiddenError, NotFoundError


def get_inventory_summary(
    *,
    category: Optional[str] = None,
    location: Optional[str] = None,
    status: Optional[str] = None,
) -> Dict[str, Any]:
    donations = list_donations(status=status, item_type=category)
    if location:
        loc_lower = location.strip().lower()
        donations = [
            d for d in donations
            if loc_lower in (d.get("pickupLocation") or "").lower()
        ]

    total_quantity = 0
    available_qty = 0
    reserved_qty = 0
    picked_up_qty = 0
    delivered_qty = 0
    cancelled_qty = 0

    by_category: Dict[str, Dict[str, int]] = {}
    by_cp: Dict[str, Dict[str, Any]] = {}

    for d in donations:
        qty = int(d.get("quantity") or 0)
        avail = int(d.get("availableQuantity") or 0)
        res = int(d.get("reservedQuantity") or 0)
        picked = int(d.get("pickedUpQuantity") or 0)
        deliv = int(d.get("deliveredQuantity") or 0)
        canc = qty if d.get("status") == "CANCELLED" else 0

        total_quantity += qty
        available_qty += avail
        reserved_qty += res
        picked_up_qty += picked
        delivered_qty += deliv
        cancelled_qty += canc

        cat = d.get("itemType") or "Other"
        if cat not in by_category:
            by_category[cat] = {
                "category": cat,
                "totalQuantity": 0,
                "availableQuantity": 0,
                "reservedQuantity": 0,
                "pickedUpQuantity": 0,
                "deliveredQuantity": 0,
            }
        by_category[cat]["totalQuantity"] += qty
        by_category[cat]["availableQuantity"] += avail
        by_category[cat]["reservedQuantity"] += res
        by_category[cat]["pickedUpQuantity"] += picked
        by_category[cat]["deliveredQuantity"] += deliv

        cp_name = (d.get("pickupLocation") or "Community Drop-off").strip() or "Community Drop-off"
        if cp_name not in by_cp:
            by_cp[cp_name] = {
                "collectionPoint": cp_name,
                "location": cp_name,
                "totalBlankets": 0,
                "totalJackets": 0,
                "totalWinterEssentials": 0,
                "totalQuantity": 0,
                "availableQuantity": 0,
                "reservedQuantity": 0,
                "pickedUpQuantity": 0,
                "deliveredQuantity": 0,
                "lowStock": False,
            }
        cp = by_cp[cp_name]
        cp["totalQuantity"] += qty
        cp["availableQuantity"] += avail
        cp["reservedQuantity"] += res
        cp["pickedUpQuantity"] += picked
        cp["deliveredQuantity"] += deliv

        cat_lower = cat.lower()
        if "blanket" in cat_lower:
            cp["totalBlankets"] += qty
        elif "jacket" in cat_lower or "coat" in cat_lower:
            cp["totalJackets"] += qty
        else:
            cp["totalWinterEssentials"] += qty

    collection_points = list(by_cp.values())
    for cp in collection_points:
        cp["lowStock"] = cp["availableQuantity"] <= 5

    low_stock_cps = [cp for cp in collection_points if cp["lowStock"]]
    recent_activity = sorted(
        donations,
        key=lambda x: str(x.get("updatedAt") or x.get("createdAt") or ""),
        reverse=True,
    )[:10]

    return {
        "summary": {
            "totalDonations": len(donations),
            "totalQuantity": total_quantity,
            "availableQuantity": available_qty,
            "reservedQuantity": reserved_qty,
            "pickedUpQuantity": picked_up_qty,
            "deliveredQuantity": delivered_qty,
            "cancelledQuantity": cancelled_qty,
            "activeCollectionPoints": len(collection_points),
        },
        "byCategory": list(by_category.values()),
        "byCollectionPoint": collection_points,
        "lowStockCollectionPoints": low_stock_cps,
        "recentActivity": recent_activity,
        "donations": donations,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
    }


def cancel_donation(*, donation_id: str, actor: Dict[str, Any]) -> Dict[str, Any]:
    cfg = get_config()
    doc = get_doc_client()

    res = doc.get_item(TableName=cfg.table_name, Key=Keys.donation(donation_id))
    existing = res.get("Item")
    if not existing:
        raise NotFoundError(f"Donation '{donation_id}' not found")

    if actor.get("role") != "Admin" and existing.get("donorId") != actor.get("userId"):
        raise ForbiddenError("You can only cancel your own donations")

    if (
        existing.get("status") != "AVAILABLE"
        or int(existing.get("reservedQuantity") or 0) > 0
        or int(existing.get("pickedUpQuantity") or 0) > 0
        or int(existing.get("deliveredQuantity") or 0) > 0
    ):
        raise ConflictError("Only unreserved AVAILABLE donations can be cancelled")

    now = datetime.now(timezone.utc).isoformat()
    try:
        updated = doc.update_item(
            TableName=cfg.table_name,
            Key=Keys.donation(donation_id),
            UpdateExpression=(
                "SET #status = :cancelled, availableQuantity = :zero, "
                "cancelledQuantity = :qty, GSI1SK = :gsi1sk, updatedAt = :now"
            ),
            ConditionExpression=(
                "attribute_exists(PK) AND #status = :available AND reservedQuantity = :zero"
            ),
            ExpressionAttributeNames={"#status": "status"},
            ExpressionAttributeValues={
                ":cancelled": "CANCELLED",
                ":available": "AVAILABLE",
                ":zero": 0,
                ":qty": existing["quantity"],
                ":gsi1sk": f"CANCELLED#{existing['createdAt']}#{donation_id}",
                ":now": now,
            },
            ReturnValues="ALL_NEW",
        )
        return sanitize_item(updated.get("Attributes"))  # type: ignore[return-value]
    except Exception as err:
        err_name = type(err).__name__
        if err_name == "ConditionalCheckFailedException" or "ConditionalCheckFailedException" in str(err):
            raise ConflictError("Donation state changed concurrently and cannot be cancelled") from err
        raise
