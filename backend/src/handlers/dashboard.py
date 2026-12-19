import os
from datetime import datetime, timezone

from src.services.dashboard_service import get_dashboard_stats, get_public_impact_stats
from src.utils.auth import require_role
from src.utils.http import json_response, with_handler


@with_handler
def get_dashboard_stats_handler(event):
    require_role(event, ["Admin"])
    stats = get_dashboard_stats()
    return json_response(200, {"success": True, "stats": stats})


@with_handler
def get_public_impact_handler(event):
    impact = get_public_impact_stats()
    return json_response(200, {"success": True, "impact": impact})


@with_handler
def health_handler(event):
    return json_response(
        200,
        {
            "success": True,
            "service": "warmlink-api",
            "runtime": "python",
            "region": os.environ.get("AWS_REGION", "ap-south-1"),
            "status": "healthy",
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
    )
