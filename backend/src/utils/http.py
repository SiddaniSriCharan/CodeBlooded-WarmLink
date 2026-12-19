import base64
import json
import sys
from datetime import datetime, timezone
from decimal import Decimal
from functools import wraps
from typing import Any, Callable, Dict, Optional

from src.config.env import get_config
from src.utils.errors import AppError, ValidationError


class _DecimalEncoder(json.JSONEncoder):
    def default(self, obj: Any) -> Any:
        if isinstance(obj, Decimal):
            return int(obj) if obj % 1 == 0 else float(obj)
        return super().default(obj)


def build_cors_headers(origin_override: Optional[str] = None) -> Dict[str, str]:
    cfg = get_config()
    return {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": origin_override or cfg.cors_origin,
        "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Api-Key",
        "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    }


def json_response(
    status_code: int,
    payload: Any,
    origin_override: Optional[str] = None,
) -> Dict[str, Any]:
    return {
        "statusCode": status_code,
        "headers": build_cors_headers(origin_override),
        "body": json.dumps(payload, cls=_DecimalEncoder),
    }


def parse_json_body(event: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    if not event or event.get("body") is None or event.get("body") == "":
        return {}

    raw = event["body"]
    if event.get("isBase64Encoded") and isinstance(raw, str):
        raw = base64.b64decode(raw).decode("utf-8")

    if isinstance(raw, dict):
        return raw

    try:
        parsed = json.loads(raw)
    except Exception as exc:
        raise ValidationError("Malformed JSON in request body") from exc

    if not isinstance(parsed, dict):
        raise ValidationError("Request body must be a JSON object")
    return parsed


def get_header(event: Optional[Dict[str, Any]], name: str) -> Optional[str]:
    headers = (event or {}).get("headers") or {}
    target = name.lower()
    for k, v in headers.items():
        if k.lower() == target:
            return v
    return None


def log_safe(level: str, message: str, meta: Optional[Dict[str, Any]] = None) -> None:
    cfg = get_config()
    if cfg.log_level == "silent":
        return
    if cfg.log_level == "error" and level != "error":
        return

    entry = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "level": level,
        "message": message,
        **(meta or {}),
    }
    stream = sys.stderr if level == "error" else sys.stdout
    print(json.dumps(entry, cls=_DecimalEncoder), file=stream)


def map_error_to_response(err: Exception, request_id: Optional[str] = None) -> Dict[str, Any]:
    if isinstance(err, AppError):
        error_obj: Dict[str, Any] = {
            "code": err.code,
            "message": err.message,
        }
        if err.details is not None:
            error_obj["details"] = err.details
        return json_response(
            err.status_code,
            {
                "success": False,
                "error": error_obj,
                "requestId": request_id,
            },
        )

    err_name = type(err).__name__
    err_str = str(err)
    if (
        err_name in ("ConditionalCheckFailedException", "TransactionCanceledException")
        or "ConditionalCheckFailedException" in err_str
        or "TransactionCanceledException" in err_str
    ):
        return json_response(
            409,
            {
                "success": False,
                "error": {
                    "code": "CONFLICT",
                    "message": "Resource state changed concurrently; operation could not be completed",
                },
                "requestId": request_id,
            },
        )

    log_safe("error", "Unhandled internal error", {"error": err_str, "type": err_name, "requestId": request_id})
    return json_response(
        500,
        {
            "success": False,
            "error": {
                "code": "INTERNAL_ERROR",
                "message": "An unexpected internal error occurred",
            },
            "requestId": request_id,
        },
    )


def with_handler(fn: Callable[[Dict[str, Any]], Dict[str, Any]]) -> Callable[[Dict[str, Any]], Dict[str, Any]]:
    @wraps(fn)
    def wrapper(event: Dict[str, Any]) -> Dict[str, Any]:
        request_id = (event or {}).get("requestContext", {}).get("requestId")
        try:
            return fn(event)
        except Exception as err:
            return map_error_to_response(err, request_id)

    return wrapper
