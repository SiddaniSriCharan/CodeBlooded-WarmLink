import os
import secrets
from dataclasses import dataclass

_EPHEMERAL_DEV_SECRET = secrets.token_hex(32)


@dataclass(frozen=True)
class AppConfig:
    aws_region: str
    table_name: str
    use_in_memory_db: bool
    jwt_secret: str
    jwt_expires_in_seconds: int
    cors_origin: str
    auth_mode: str
    cognito_issuer: str
    log_level: str


def get_config() -> AppConfig:
    is_prod = (
        os.environ.get("NODE_ENV") == "production"
        or os.environ.get("ENVIRONMENT") == "production"
        or bool(os.environ.get("AWS_LAMBDA_FUNCTION_NAME"))
    )
    jwt_secret = os.environ.get("JWT_SECRET") or ("" if is_prod else _EPHEMERAL_DEV_SECRET)

    if is_prod and not jwt_secret:
        raise RuntimeError("JWT_SECRET environment variable must be configured in production")

    return AppConfig(
        aws_region=os.environ.get("AWS_REGION", "ap-south-1"),
        table_name=os.environ.get("DYNAMODB_TABLE", "WarmLinkTable"),
        use_in_memory_db=os.environ.get("USE_IN_MEMORY_DB", "false").lower() == "true",
        jwt_secret=jwt_secret,
        jwt_expires_in_seconds=int(os.environ.get("JWT_EXPIRES_IN_SECONDS", "86400")),
        cors_origin=os.environ.get("CORS_ORIGIN", "*"),
        auth_mode=os.environ.get("AUTH_MODE", "jwt"),
        cognito_issuer=os.environ.get("COGNITO_ISSUER", ""),
        log_level=os.environ.get("LOG_LEVEL", "info"),
    )
