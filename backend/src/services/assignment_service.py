from datetime import datetime, timezone
from typing import Any, Dict

from src.config.env import get_config
from src.db.client import get_doc_client
from src.db.keys import PRIORITY_RANK, Keys, sanitize_item
from src.utils.errors import ConflictError, ForbiddenError, NotFoundError, ValidationError


def claim_assignment(*, assignment_id: str, volunteer: Dict[str, Any]) -> Dict[str, Any]:
    cfg = get_config()
    doc = get_doc_client()

    existing_res = doc.get_item(TableName=cfg.table_name, Key=Keys.assignment(assignment_id))
    existing = existing_res.get("Item")
    if not existing:
        raise NotFoundError(f"Assignment '{assignment_id}' not found")

    if existing.get("status") != "AVAILABLE" or existing.get("volunteerId"):
        raise ConflictError("Assignment has already been claimed or is no longer available")

    now = datetime.now(timezone.utc).isoformat()
    v_name = volunteer.get("name") or volunteer.get("email") or "Volunteer"

    try:
        res = doc.update_item(
            TableName=cfg.table_name,
            Key=Keys.assignment(assignment_id),
            UpdateExpression=(
                "SET volunteerId = :vid, volunteerName = :vname, #status = :claimed, "
                "claimedAt = :now, updatedAt = :now, GSI1SK = :gsi1sk, GSI2PK = :gsi2pk"
            ),
            ConditionExpression=(
                "attribute_exists(PK) AND #status = :available AND "
                "(attribute_not_exists(volunteerId) OR volunteerId = :nullVal)"
            ),
            ExpressionAttributeNames={"#status": "status"},
            ExpressionAttributeValues={
                ":vid": volunteer["userId"],
                ":vname": v_name,
                ":claimed": "CLAIMED",
                ":available": "AVAILABLE",
                ":nullVal": None,
                ":now": now,
                ":gsi1sk": f"CLAIMED#{existing['createdAt']}#{assignment_id}",
                ":gsi2pk": f"VOLUNTEER#{volunteer['userId']}",
            },
            ReturnValues="ALL_NEW",
        )
        return sanitize_item(res.get("Attributes"))  # type: ignore[return-value]
    except Exception as err:
        err_name = type(err).__name__
        if err_name == "ConditionalCheckFailedException" or "ConditionalCheckFailedException" in str(err):
            raise ConflictError("Assignment was claimed concurrently by another volunteer") from err
        raise


def update_assignment_status(
    *,
    assignment_id: str,
    status: str,
    actor: Dict[str, Any],
) -> Dict[str, Any]:
    if status not in ("PICKED_UP", "DELIVERED"):
        raise ValidationError("status must be either 'PICKED_UP' or 'DELIVERED'")

    cfg = get_config()
    doc = get_doc_client()

    asg_res = doc.get_item(TableName=cfg.table_name, Key=Keys.assignment(assignment_id))
    assignment = asg_res.get("Item")
    if not assignment:
        raise NotFoundError(f"Assignment '{assignment_id}' not found")

    if actor.get("role") != "Admin" and assignment.get("volunteerId") != actor.get("userId"):
        raise ForbiddenError("You can only update status for assignments you claimed")

    expected_prev = "CLAIMED" if status == "PICKED_UP" else "PICKED_UP"
    if assignment.get("status") != expected_prev:
        raise ConflictError(
            f"Cannot transition assignment from '{assignment.get('status')}' to '{status}'. Expected '{expected_prev}'"
        )

    don_res = doc.get_item(TableName=cfg.table_name, Key=Keys.donation(assignment["donationId"]))
    req_res = doc.get_item(TableName=cfg.table_name, Key=Keys.request(assignment["requestId"]))
    donation = don_res.get("Item")
    request = req_res.get("Item")

    now = datetime.now(timezone.utc).isoformat()
    time_field = "pickedUpAt" if status == "PICKED_UP" else "deliveredAt"

    transact_items = [
        {
            "Update": {
                "TableName": cfg.table_name,
                "Key": Keys.assignment(assignment_id),
                "UpdateExpression": f"SET #status = :newStatus, {time_field} = :now, updatedAt = :now, GSI1SK = :gsi1sk",
                "ConditionExpression": "attribute_exists(PK) AND #status = :expectedPrev",
                "ExpressionAttributeNames": {"#status": "status"},
                "ExpressionAttributeValues": {
                    ":newStatus": status,
                    ":expectedPrev": expected_prev,
                    ":now": now,
                    ":gsi1sk": f"{status}#{assignment['createdAt']}#{assignment_id}",
                },
            }
        }
    ]

    if status == "PICKED_UP" and donation and donation.get("availableQuantity") == 0:
        transact_items.append(
            {
                "Update": {
                    "TableName": cfg.table_name,
                    "Key": Keys.donation(donation["donationId"]),
                    "UpdateExpression": "SET #status = :pickedUp, GSI1SK = :gsi1sk, updatedAt = :now",
                    "ConditionExpression": "attribute_exists(PK)",
                    "ExpressionAttributeNames": {"#status": "status"},
                    "ExpressionAttributeValues": {
                        ":pickedUp": "PICKED_UP",
                        ":gsi1sk": f"PICKED_UP#{donation['createdAt']}#{donation['donationId']}",
                        ":now": now,
                    },
                }
            }
        )

    if status == "DELIVERED":
        if donation:
            new_delivered = (donation.get("deliveredQuantity") or 0) + assignment["allocatedQuantity"]
            is_fully_delivered = new_delivered >= donation["quantity"]
            next_don_status = "DELIVERED" if is_fully_delivered else donation["status"]
            transact_items.append(
                {
                    "Update": {
                        "TableName": cfg.table_name,
                        "Key": Keys.donation(donation["donationId"]),
                        "UpdateExpression": (
                            "SET deliveredQuantity = deliveredQuantity + :qty, "
                            "#status = :nextStatus, GSI1SK = :gsi1sk, updatedAt = :now"
                        ),
                        "ConditionExpression": "attribute_exists(PK)",
                        "ExpressionAttributeNames": {"#status": "status"},
                        "ExpressionAttributeValues": {
                            ":qty": assignment["allocatedQuantity"],
                            ":nextStatus": next_don_status,
                            ":gsi1sk": f"{next_don_status}#{donation['createdAt']}#{donation['donationId']}",
                            ":now": now,
                        },
                    }
                }
            )

        if request:
            new_fulfilled = (request.get("fulfilledQuantity") or 0) + assignment["allocatedQuantity"]
            is_fully_fulfilled = new_fulfilled >= request["requestedQuantity"]
            next_req_status = "FULFILLED" if is_fully_fulfilled else request["status"]
            transact_items.append(
                {
                    "Update": {
                        "TableName": cfg.table_name,
                        "Key": Keys.request(request["requestId"]),
                        "UpdateExpression": (
                            "SET fulfilledQuantity = fulfilledQuantity + :qty, "
                            "#status = :nextStatus, GSI1SK = :gsi1sk, updatedAt = :now"
                        ),
                        "ConditionExpression": "attribute_exists(PK)",
                        "ExpressionAttributeNames": {"#status": "status"},
                        "ExpressionAttributeValues": {
                            ":qty": assignment["allocatedQuantity"],
                            ":nextStatus": next_req_status,
                            ":gsi1sk": (
                                f"{next_req_status}#{PRIORITY_RANK.get(request['priority'], '9')}"
                                f"#{request['createdAt']}#{request['requestId']}"
                            ),
                            ":now": now,
                        },
                    }
                }
            )

    try:
        doc.transact_write_items(TransactItems=transact_items)
    except Exception as err:
        err_name = type(err).__name__
        if err_name == "TransactionCanceledException" or "TransactionCanceledException" in str(err):
            raise ConflictError("Assignment status changed concurrently; please refresh and retry") from err
        raise

    updated_res = doc.get_item(TableName=cfg.table_name, Key=Keys.assignment(assignment_id))
    return sanitize_item(updated_res.get("Item"))  # type: ignore[return-value]
