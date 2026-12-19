import base64
import hashlib
import hmac
import json
import os
import re
import time
from typing import Any, Dict, List, Optional

from src.config.env import get_config
from src.utils.errors import ForbiddenError, UnauthorizedError
from src.utils.http import get_header


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(segment: str) -> bytes:
    padding = "=" * (-len(segment) % 4)
    return base64.urlsafe_b64decode(segment + padding)


def hash_password(password: str) -> str:
    salt = os.urandom(16).hex()
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt.encode("utf-8"),
        n=16384,
        r=8,
        p=1,
        dklen=64,
    ).hex()
    return f"{salt}:{derived}"


def verify_password(password: str, stored_hash: Optional[str]) -> bool:
    if not stored_hash or ":" not in stored_hash:
        return False
    salt, key_hex = stored_hash.split(":", 1)
    try:
        key_bytes = bytes.fromhex(key_hex)
    except ValueError:
        return False
    derived_bytes = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt.encode("utf-8"),
        n=16384,
        r=8,
        p=1,
        dklen=64,
    )
    if len(key_bytes) != len(derived_bytes):
        return False
    return hmac.compare_digest(key_bytes, derived_bytes)


def sign_jwt(payload: Dict[str, Any]) -> str:
    cfg = get_config()
    now = int(time.time())
    full_payload = {
        **payload,
        "iat": now,
        "exp": now + cfg.jwt_expires_in_seconds,
    }
    header_seg = _b64url_encode(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode("utf-8"))
    payload_seg = _b64url_encode(json.dumps(full_payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{header_seg}.{payload_seg}"
    signature = hmac.new(
        cfg.jwt_secret.encode("utf-8"),
        signing_input.encode("utf-8"),
        hashlib.sha256,
    ).digest()
    return f"{signing_input}.{_b64url_encode(signature)}"


def verify_jwt(token: str) -> Dict[str, Any]:
    cfg = get_config()
    parts = token.split(".")
    if len(parts) != 3:
        raise UnauthorizedError("Invalid authentication token")

    header_seg, payload_seg, sig_seg = parts
    signing_input = f"{header_seg}.{payload_seg}"
    expected_sig = _b64url_encode(
        hmac.new(
            cfg.jwt_secret.encode("utf-8"),
            signing_input.encode("utf-8"),
            hashlib.sha256,
        ).digest()
    )

    if not hmac.compare_digest(sig_seg, expected_sig):
        raise UnauthorizedError("Invalid authentication token signature")

    try:
        payload = json.loads(_b64url_decode(payload_seg).decode("utf-8"))
    except Exception as exc:
        raise UnauthorizedError("Malformed authentication token") from exc

    now = int(time.time())
    exp = payload.get("exp")
    if isinstance(exp, (int, float)) and exp < now:
        raise UnauthorizedError("Authentication token has expired")

    return payload


def extract_auth_context(event: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    # Support API Gateway JWT Authorizer (Amazon Cognito) claims when present
    authorizer_claims = (event or {}).get("requestContext", {}).get("authorizer", {}).get("jwt", {}).get("claims")
    if authorizer_claims and authorizer_claims.get("sub"):
        groups = authorizer_claims.get("cognito:groups")
        role_from_group = groups[0] if isinstance(groups, list) and groups else (groups if isinstance(groups, str) else None)
        return {
            "userId": authorizer_claims["sub"],
            "email": authorizer_claims.get("email"),
            "role": authorizer_claims.get("custom:role") or role_from_group or "Donor",
            "name": authorizer_claims.get("name") or authorizer_claims.get("email"),
            "provider": "cognito",
        }

    auth_header = get_header(event, "authorization")
    if not auth_header:
        return None

    match = re.match(r"^Bearer\s+(.+)$", auth_header.strip(), re.IGNORECASE)
    if not match:
        raise UnauthorizedError("Authorization header must use Bearer token format")

    payload = verify_jwt(match.group(1))
    if not payload.get("userId") or not payload.get("role"):
        raise UnauthorizedError("Token missing required identity claims")

    return {
        "userId": payload["userId"],
        "email": payload.get("email"),
        "role": payload["role"],
        "name": payload.get("name"),
        "provider": "jwt",
    }


def require_auth(event: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    auth = extract_auth_context(event)
    if not auth:
        raise UnauthorizedError("Authentication required")
    return auth


def require_role(event: Optional[Dict[str, Any]], allowed_roles: List[str]) -> Dict[str, Any]:
    auth = require_auth(event)
    if auth["role"] not in allowed_roles:
        raise ForbiddenError(f"Role '{auth['role']}' is not authorized to access this resource")
    return auth
