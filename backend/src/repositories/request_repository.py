import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from src.config.env import get_config
from src.db.client import get_doc_client
from src.db.keys import Keys, sanitize_item
from src.utils.errors import NotFoundError


def create_shelter_request(
    *,
    shelter_id: str,
    shelter_name: str = "",
    created_by_user_id: str,
    item_type: str,
    requested_quantity: int,
    priority: str = "MEDIUM",
    location: str = "",
) -> Dict[str, Any]:
    cfg = get_config()
    doc = get_doc_client()
    request_id = f"req_{uuid.uuid4()}"
    now = datetime.now(timezone.utc).isoformat()

    item: Dict[str, Any] = {
        **Keys.request(request_id),
        **Keys.request_list_gsi("OPEN", priority, now, request_id),
        **Keys.request_shelter_gsi(shelter_id, now, request_id),
        "entityType": "SHELTER_REQUEST",
        "requestId": request_id,
        "shelterId": shelter_id,
        "shelterName": shelter_name,
        "createdByUserId": created_by_user_id,
        "itemType": item_type,
        "requestedQuantity": requested_quantity,
        "remainingQuantity": requested_quantity,
        "matchedQuantity": 0,
        "fulfilledQuantity": 0,
        "priority": priority,
        "location": location,
        "status": "OPEN",
        "createdAt": now,
        "updatedAt": now,
    }

    doc.put_item(
        TableName=cfg.table_name,
        Item=item,
        ConditionExpression="attribute_not_exists(PK)",
    )
    return sanitize_item(item)  # type: ignore[return-value]


def get_request_by_id(request_id: str) -> Dict[str, Any]:
    cfg = get_config()
    doc = get_doc_client()
    res = doc.get_item(TableName=cfg.table_name, Key=Keys.request(request_id))
    item = res.get("Item")
    if not item:
        raise NotFoundError(f"Shelter request '{request_id}' not found")
    return sanitize_item(item)  # type: ignore[return-value]


def list_shelter_requests(
    *,
    shelter_id: Optional[str] = None,
    status: Optional[str] = None,
    priority: Optional[str] = None,
) -> List[Dict[str, Any]]:
    cfg = get_config()
    doc = get_doc_client()

    if shelter_id:
        res = doc.query(
            TableName=cfg.table_name,
            IndexName="GSI2",
            KeyConditionExpression="GSI2PK = :pk",
            ExpressionAttributeValues={":pk": f"SHELTER#{shelter_id}"},
            ScanIndexForward=False,
        )
    elif status:
        res = doc.query(
            TableName=cfg.table_name,
            IndexName="GSI1",
            KeyConditionExpression="GSI1PK = :pk AND begins_with(GSI1SK, :prefix)",
            ExpressionAttributeValues={":pk": "REQUESTS#ALL", ":prefix": f"{status}#"},
            ScanIndexForward=True,
        )
    else:
        res = doc.query(
            TableName=cfg.table_name,
            IndexName="GSI1",
            KeyConditionExpression="GSI1PK = :pk",
            ExpressionAttributeValues={":pk": "REQUESTS#ALL"},
            ScanIndexForward=True,
        )

    items = [sanitize_item(it) for it in (res.get("Items") or [])]
    if status and shelter_id:
        items = [r for r in items if r and r.get("status") == status]
    if priority:
        items = [r for r in items if r and r.get("priority") == priority]
    return items  # type: ignore[return-value]
