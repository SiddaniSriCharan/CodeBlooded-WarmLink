from typing import Any, Dict, List, Optional

from src.config.env import get_config
from src.db.client import get_doc_client
from src.db.keys import Keys, sanitize_item
from src.utils.errors import NotFoundError


def get_assignment_by_id(assignment_id: str) -> Dict[str, Any]:
    cfg = get_config()
    doc = get_doc_client()
    res = doc.get_item(TableName=cfg.table_name, Key=Keys.assignment(assignment_id))
    item = res.get("Item")
    if not item:
        raise NotFoundError(f"Assignment '{assignment_id}' not found")
    return sanitize_item(item)  # type: ignore[return-value]


def list_assignments(
    *,
    status: Optional[str] = None,
    volunteer_id: Optional[str] = None,
) -> List[Dict[str, Any]]:
    cfg = get_config()
    doc = get_doc_client()

    if volunteer_id:
        res = doc.query(
            TableName=cfg.table_name,
            IndexName="GSI2",
            KeyConditionExpression="GSI2PK = :pk",
            ExpressionAttributeValues={":pk": f"VOLUNTEER#{volunteer_id}"},
            ScanIndexForward=False,
        )
    elif status:
        res = doc.query(
            TableName=cfg.table_name,
            IndexName="GSI1",
            KeyConditionExpression="GSI1PK = :pk AND begins_with(GSI1SK, :prefix)",
            ExpressionAttributeValues={":pk": "ASSIGNMENTS#ALL", ":prefix": f"{status}#"},
            ScanIndexForward=False,
        )
    else:
        res = doc.query(
            TableName=cfg.table_name,
            IndexName="GSI1",
            KeyConditionExpression="GSI1PK = :pk",
            ExpressionAttributeValues={":pk": "ASSIGNMENTS#ALL"},
            ScanIndexForward=False,
        )

    items = [sanitize_item(it) for it in (res.get("Items") or [])]
    if status and volunteer_id:
        items = [a for a in items if a and a.get("status") == status]
    return items  # type: ignore[return-value]
