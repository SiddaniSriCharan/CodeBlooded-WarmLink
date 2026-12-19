import uuid
from datetime import datetime, timezone
from typing import Any, Dict

from src.config.env import get_config
from src.db.client import get_doc_client
from src.db.keys import Keys, sanitize_item


def create_contact_message(*, name: str, email: str, message: str) -> Dict[str, Any]:
    cfg = get_config()
    doc = get_doc_client()
    contact_id = f"cnt_{uuid.uuid4()}"
    now = datetime.now(timezone.utc).isoformat()

    item: Dict[str, Any] = {
        **Keys.contact(contact_id),
        **Keys.contact_list_gsi(now, contact_id),
        "entityType": "CONTACT_MESSAGE",
        "contactId": contact_id,
        "name": name,
        "email": email,
        "message": message,
        "createdAt": now,
    }

    doc.put_item(
        TableName=cfg.table_name,
        Item=item,
        ConditionExpression="attribute_not_exists(PK)",
    )
    return sanitize_item(item)  # type: ignore[return-value]
