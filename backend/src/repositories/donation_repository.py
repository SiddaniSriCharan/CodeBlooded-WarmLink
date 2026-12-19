import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from src.config.env import get_config
from src.db.client import get_doc_client
from src.db.keys import Keys, sanitize_item
from src.utils.errors import ConflictError, NotFoundError


def create_donation(
    *,
    donor_id: str,
    donor_name: str = "Donor",
    donor_email: str = "",
    item_type: str,
    quantity: int,
    description: str = "",
    pickup_location: str = "",
) -> Dict[str, Any]:
    cfg = get_config()
    doc = get_doc_client()
    donation_id = f"don_{uuid.uuid4()}"
    now = datetime.now(timezone.utc).isoformat()

    item: Dict[str, Any] = {
        **Keys.donation(donation_id),
        **Keys.donation_list_gsi("AVAILABLE", now, donation_id),
        **Keys.donation_donor_gsi(donor_id, now, donation_id),
        "entityType": "DONATION",
        "donationId": donation_id,
        "donorId": donor_id,
        "donorName": donor_name,
        "donorEmail": donor_email,
        "itemType": item_type,
        "quantity": quantity,
        "availableQuantity": quantity,
        "reservedQuantity": 0,
        "pickedUpQuantity": 0,
        "deliveredQuantity": 0,
        "description": description,
        "pickupLocation": pickup_location,
        "status": "AVAILABLE",
        "createdAt": now,
        "updatedAt": now,
    }

    doc.put_item(
        TableName=cfg.table_name,
        Item=item,
        ConditionExpression="attribute_not_exists(PK)",
    )
    return sanitize_item(item)  # type: ignore[return-value]


def get_donation_by_id(donation_id: str) -> Dict[str, Any]:
    cfg = get_config()
    doc = get_doc_client()
    res = doc.get_item(TableName=cfg.table_name, Key=Keys.donation(donation_id))
    item = res.get("Item")
    if not item:
        raise NotFoundError(f"Donation '{donation_id}' not found")
    return sanitize_item(item)  # type: ignore[return-value]


def list_donations(
    *,
    status: Optional[str] = None,
    item_type: Optional[str] = None,
    donor_id: Optional[str] = None,
) -> List[Dict[str, Any]]:
    cfg = get_config()
    doc = get_doc_client()

    if donor_id:
        res = doc.query(
            TableName=cfg.table_name,
            IndexName="GSI2",
            KeyConditionExpression="GSI2PK = :pk",
            ExpressionAttributeValues={":pk": f"DONOR#{donor_id}"},
            ScanIndexForward=False,
        )
    elif status:
        res = doc.query(
            TableName=cfg.table_name,
            IndexName="GSI1",
            KeyConditionExpression="GSI1PK = :pk AND begins_with(GSI1SK, :prefix)",
            ExpressionAttributeValues={":pk": "DONATIONS#ALL", ":prefix": f"{status}#"},
            ScanIndexForward=False,
        )
    else:
        res = doc.query(
            TableName=cfg.table_name,
            IndexName="GSI1",
            KeyConditionExpression="GSI1PK = :pk",
            ExpressionAttributeValues={":pk": "DONATIONS#ALL"},
            ScanIndexForward=False,
        )

    items = [sanitize_item(it) for it in (res.get("Items") or [])]
    if item_type:
        items = [d for d in items if d and d.get("itemType", "").lower() == item_type.lower()]
    if status and donor_id:
        items = [d for d in items if d and d.get("status") == status]
    return items  # type: ignore[return-value]


def update_donation(donation_id: str, updates: Dict[str, Any]) -> Dict[str, Any]:
    cfg = get_config()
    doc = get_doc_client()
    res = doc.get_item(TableName=cfg.table_name, Key=Keys.donation(donation_id))
    existing = res.get("Item")
    if not existing:
        raise NotFoundError(f"Donation '{donation_id}' not found")

    if existing.get("status") != "AVAILABLE" or existing.get("reservedQuantity", 0) > 0:
        raise ConflictError("Only unreserved AVAILABLE donations can be edited")

    now = datetime.now(timezone.utc).isoformat()
    set_parts = ["updatedAt = :updatedAt"]
    expr_values: Dict[str, Any] = {":updatedAt": now, ":available": "AVAILABLE"}

    if "itemType" in updates:
        set_parts.append("itemType = :itemType")
        expr_values[":itemType"] = updates["itemType"]
    if "quantity" in updates:
        set_parts.append("quantity = :quantity, availableQuantity = :quantity")
        expr_values[":quantity"] = updates["quantity"]
    if "description" in updates:
        set_parts.append("description = :description")
        expr_values[":description"] = updates["description"]
    if "pickupLocation" in updates:
        set_parts.append("pickupLocation = :pickupLocation")
        expr_values[":pickupLocation"] = updates["pickupLocation"]

    updated = doc.update_item(
        TableName=cfg.table_name,
        Key=Keys.donation(donation_id),
        UpdateExpression="SET " + ", ".join(set_parts),
        ConditionExpression="attribute_exists(PK) AND #status = :available",
        ExpressionAttributeNames={"#status": "status"},
        ExpressionAttributeValues=expr_values,
        ReturnValues="ALL_NEW",
    )
    return sanitize_item(updated.get("Attributes"))  # type: ignore[return-value]
