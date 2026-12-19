from typing import Any, Dict, List, Optional

from src.config.env import get_config
from src.db.in_memory_client import InMemoryDocClient

_in_memory_instance: Optional[InMemoryDocClient] = None
_boto_table: Any = None
_boto_client: Any = None


class Boto3DocClient:
    """Thin wrapper around boto3 DynamoDB Table & Client matching our repository interface."""

    def __init__(self, region_name: str, table_name: str) -> None:
        import boto3
        from boto3.dynamodb.types import TypeSerializer

        self._table_name = table_name
        self._dynamodb = boto3.resource("dynamodb", region_name=region_name)
        self._table = self._dynamodb.Table(table_name)
        self._raw_client = boto3.client("dynamodb", region_name=region_name)
        self._serializer = TypeSerializer()

    def get_item(self, **kwargs: Any) -> Dict[str, Any]:
        kwargs.pop("TableName", None)
        return self._table.get_item(**kwargs)

    def put_item(self, **kwargs: Any) -> Dict[str, Any]:
        kwargs.pop("TableName", None)
        return self._table.put_item(**kwargs)

    def update_item(self, **kwargs: Any) -> Dict[str, Any]:
        kwargs.pop("TableName", None)
        kwargs.setdefault("ReturnValues", "ALL_NEW")
        return self._table.update_item(**kwargs)

    def query(self, **kwargs: Any) -> Dict[str, Any]:
        kwargs.pop("TableName", None)
        return self._table.query(**kwargs)

    def _serialize_map(self, data: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        if not data:
            return None
        return {k: self._serializer.serialize(v) for k, v in data.items()}

    def transact_write_items(self, TransactItems: List[Dict[str, Any]]) -> Dict[str, Any]:
        serialized_ops: List[Dict[str, Any]] = []
        for op in TransactItems:
            if "Put" in op:
                p = dict(op["Put"])
                p["Item"] = self._serialize_map(p["Item"])
                if "ExpressionAttributeValues" in p:
                    p["ExpressionAttributeValues"] = self._serialize_map(p["ExpressionAttributeValues"])
                serialized_ops.append({"Put": p})
            elif "Update" in op:
                u = dict(op["Update"])
                u["Key"] = self._serialize_map(u["Key"])
                if "ExpressionAttributeValues" in u:
                    u["ExpressionAttributeValues"] = self._serialize_map(u["ExpressionAttributeValues"])
                serialized_ops.append({"Update": u})
        return self._raw_client.transact_write_items(TransactItems=serialized_ops)


def get_doc_client() -> Any:
    global _in_memory_instance, _boto_table
    cfg = get_config()
    if cfg.use_in_memory_db:
        if _in_memory_instance is None:
            _in_memory_instance = InMemoryDocClient()
        return _in_memory_instance

    if _boto_table is None:
        _boto_table = Boto3DocClient(cfg.aws_region, cfg.table_name)
    return _boto_table


def reset_in_memory_db() -> None:
    if _in_memory_instance is not None:
        _in_memory_instance.clear()
