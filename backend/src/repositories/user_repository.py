import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from src.config.env import get_config
from src.db.client import get_doc_client
from src.db.keys import Keys, sanitize_item
from src.utils.errors import ConflictError


def find_user_by_email(email: str) -> Optional[Dict[str, Any]]:
    cfg = get_config()
    doc = get_doc_client()
    res = doc.query(
        TableName=cfg.table_name,
        IndexName="GSI1",
        KeyConditionExpression="GSI1PK = :pk AND GSI1SK = :sk",
        ExpressionAttributeValues={
            ":pk": f"EMAIL#{email.lower()}",
            ":sk": "USER",
        },
        Limit=1,
    )
    items = res.get("Items") or []
    return items[0] if items else None


def get_user_by_id(user_id: str) -> Optional[Dict[str, Any]]:
    cfg = get_config()
    doc = get_doc_client()
    res = doc.get_item(TableName=cfg.table_name, Key=Keys.user(user_id))
    return sanitize_item(res.get("Item"))


def list_users_by_role(role: str) -> List[Dict[str, Any]]:
    cfg = get_config()
    doc = get_doc_client()
    res = doc.query(
        TableName=cfg.table_name,
        IndexName="GSI2",
        KeyConditionExpression="GSI2PK = :pk",
        ExpressionAttributeValues={":pk": f"ROLE#{role}"},
        ScanIndexForward=False,
    )
    return [sanitize_item(it) for it in (res.get("Items") or [])]


def create_user(
    *,
    name: str,
    email: str,
    role: str,
    phone: str = "",
    location: str = "",
    interest: str = "",
    password_hash: Optional[str] = None,
) -> Dict[str, Any]:
    existing = find_user_by_email(email)
    if existing:
        raise ConflictError(f"A user with email '{email}' already exists")

    cfg = get_config()
    doc = get_doc_client()
    user_id = f"usr_{uuid.uuid4()}"
    now = datetime.now(timezone.utc).isoformat()
    normalized_email = email.lower()

    item: Dict[str, Any] = {
        **Keys.user(user_id),
        **Keys.user_email_gsi(normalized_email),
        **Keys.user_role_gsi(role, now, user_id),
        "entityType": "USER",
        "userId": user_id,
        "name": name,
        "email": normalized_email,
        "role": role,
        "phone": phone,
        "location": location,
        "interest": interest,
        "hasPassword": bool(password_hash),
        "createdAt": now,
        "updatedAt": now,
    }
    if password_hash:
        item["passwordHash"] = password_hash

    doc.put_item(
        TableName=cfg.table_name,
        Item=item,
        ConditionExpression="attribute_not_exists(PK)",
    )
    return sanitize_item(item)  # type: ignore[return-value]
