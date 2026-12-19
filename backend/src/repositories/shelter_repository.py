import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List

from src.config.env import get_config
from src.db.client import get_doc_client
from src.db.keys import Keys, sanitize_item
from src.utils.errors import NotFoundError


def create_shelter(
    *,
    owner_user_id: str,
    name: str,
    area: str,
    location: str = "",
    type: str = "Emergency shelter",
    capacity: str = "Standard capacity",
    contact_phone: str = "",
    contact_email: str = "",
) -> Dict[str, Any]:
    cfg = get_config()
    doc = get_doc_client()
    shelter_id = f"shl_{uuid.uuid4()}"
    now = datetime.now(timezone.utc).isoformat()

    item: Dict[str, Any] = {
        **Keys.shelter(shelter_id),
        **Keys.shelter_list_gsi(now, shelter_id),
        **Keys.shelter_owner_gsi(owner_user_id, shelter_id),
        "entityType": "SHELTER",
        "shelterId": shelter_id,
        "ownerUserId": owner_user_id,
        "name": name,
        "area": area,
        "location": location or area,
        "type": type,
        "capacity": capacity,
        "contactPhone": contact_phone,
        "contactEmail": contact_email,
        "createdAt": now,
        "updatedAt": now,
    }

    doc.put_item(
        TableName=cfg.table_name,
        Item=item,
        ConditionExpression="attribute_not_exists(PK)",
    )
    return sanitize_item(item)  # type: ignore[return-value]


def get_shelter_by_id(shelter_id: str) -> Dict[str, Any]:
    cfg = get_config()
    doc = get_doc_client()
    res = doc.get_item(TableName=cfg.table_name, Key=Keys.shelter(shelter_id))
    item = res.get("Item")
    if not item:
        raise NotFoundError(f"Shelter '{shelter_id}' not found")
    return sanitize_item(item)  # type: ignore[return-value]


def list_shelters() -> List[Dict[str, Any]]:
    cfg = get_config()
    doc = get_doc_client()
    res = doc.query(
        TableName=cfg.table_name,
        IndexName="GSI1",
        KeyConditionExpression="GSI1PK = :pk",
        ExpressionAttributeValues={":pk": "SHELTERS#ALL"},
        ScanIndexForward=False,
    )
    return [sanitize_item(it) for it in (res.get("Items") or [])]  # type: ignore[return-value]


def update_shelter(shelter_id: str, updates: Dict[str, Any]) -> Dict[str, Any]:
    cfg = get_config()
    doc = get_doc_client()
    now = datetime.now(timezone.utc).isoformat()
    set_parts = ["updatedAt = :updatedAt"]
    expr_names: Dict[str, str] = {}
    expr_values: Dict[str, Any] = {":updatedAt": now}

    for field in ("name", "area", "location", "type", "capacity", "contactPhone", "contactEmail"):
        if field in updates:
            alias = f"#f_{field}"
            val_key = f":v_{field}"
            expr_names[alias] = field
            expr_values[val_key] = updates[field]
            set_parts.append(f"{alias} = {val_key}")

    res = doc.update_item(
        TableName=cfg.table_name,
        Key=Keys.shelter(shelter_id),
        UpdateExpression="SET " + ", ".join(set_parts),
        ConditionExpression="attribute_exists(PK)",
        ExpressionAttributeNames=expr_names,
        ExpressionAttributeValues=expr_values,
        ReturnValues="ALL_NEW",
    )
    return sanitize_item(res.get("Attributes"))  # type: ignore[return-value]
