import copy
import re
import threading
from typing import Any, Dict, List, Optional


class ConditionalCheckFailedException(Exception):
    pass


class TransactionCanceledException(Exception):
    pass


def _split_top_level(expr: str, keyword: str) -> List[str]:
    parts: List[str] = []
    depth = 0
    current: List[str] = []
    i = 0
    kw_len = len(keyword)
    while i < len(expr):
        ch = expr[i]
        if ch == "(":
            depth += 1
            current.append(ch)
            i += 1
        elif ch == ")":
            depth -= 1
            current.append(ch)
            i += 1
        elif depth == 0 and expr[i : i + kw_len].upper() == keyword:
            parts.append("".join(current).strip())
            current = []
            i += kw_len
        else:
            current.append(ch)
            i += 1
    parts.append("".join(current).strip())
    return [p for p in parts if p]


def _resolve_attr(name_token: str, names: Dict[str, str]) -> str:
    t = name_token.strip()
    return names.get(t, t)


def _resolve_val(val_token: str, values: Dict[str, Any]) -> Any:
    t = val_token.strip()
    return values[t] if t in values else t


def _eval_condition(
    expr: Optional[str],
    item: Optional[Dict[str, Any]],
    names: Optional[Dict[str, str]] = None,
    values: Optional[Dict[str, Any]] = None,
) -> bool:
    if not expr:
        return True
    names = names or {}
    values = values or {}
    trimmed = expr.strip()

    if trimmed.startswith("(") and trimmed.endswith(")"):
        depth = 0
        wraps_all = True
        for i, ch in enumerate(trimmed):
            if ch == "(":
                depth += 1
            elif ch == ")":
                depth -= 1
            if depth == 0 and i < len(trimmed) - 1:
                wraps_all = False
                break
        if wraps_all:
            return _eval_condition(trimmed[1:-1], item, names, values)

    or_parts = _split_top_level(trimmed, " OR ")
    if len(or_parts) > 1:
        return any(_eval_condition(p, item, names, values) for p in or_parts)

    and_parts = _split_top_level(trimmed, " AND ")
    if len(and_parts) > 1:
        return all(_eval_condition(p, item, names, values) for p in and_parts)

    m = re.match(r"^attribute_not_exists\(([^)]+)\)$", trimmed)
    if m:
        attr = _resolve_attr(m.group(1), names)
        return item is None or attr not in item

    m = re.match(r"^attribute_exists\(([^)]+)\)$", trimmed)
    if m:
        attr = _resolve_attr(m.group(1), names)
        return item is not None and attr in item

    m = re.match(r"^begins_with\(([^,]+),\s*([^)]+)\)$", trimmed)
    if m:
        attr = _resolve_attr(m.group(1), names)
        prefix = str(_resolve_val(m.group(2), values))
        val = (item or {}).get(attr)
        return isinstance(val, str) and val.startswith(prefix)

    m = re.match(r"^([^\s<>=!]+)\s*(>=|<=|=|<>|>|<)\s*(.+)$", trimmed)
    if m:
        attr = _resolve_attr(m.group(1), names)
        op = m.group(2)
        rhs = _resolve_val(m.group(3), values)
        lhs = (item or {}).get(attr)
        if op == "=":
            return lhs == rhs
        if op == "<>":
            return lhs != rhs
        if lhs is None or rhs is None:
            return False
        if op == ">=":
            return lhs >= rhs
        if op == "<=":
            return lhs <= rhs
        if op == ">":
            return lhs > rhs
        if op == "<":
            return lhs < rhs

    return True


def _resolve_operand(
    token: str,
    item: Dict[str, Any],
    names: Dict[str, str],
    values: Dict[str, Any],
) -> Any:
    t = token.strip()
    if_not_exists_match = re.match(r"^if_not_exists\(([^,]+),\s*([^)]+)\)$", t)
    if if_not_exists_match:
        attr = _resolve_attr(if_not_exists_match.group(1), names)
        if attr in item and item[attr] is not None:
            return item[attr]
        return _resolve_val(if_not_exists_match.group(2), values)
    if t in values:
        return values[t]
    attr = _resolve_attr(t, names)
    return item.get(attr)


def _apply_update(
    existing: Optional[Dict[str, Any]],
    key: Dict[str, str],
    update_expr: str,
    names: Optional[Dict[str, str]] = None,
    values: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    names = names or {}
    values = values or {}
    item = copy.deepcopy(existing) if existing else copy.deepcopy(key)
    set_match = re.search(r"SET\s+(.+?)(?:\s+REMOVE|\s+ADD|$)", update_expr, re.IGNORECASE)
    if set_match:
        assignments = _split_top_level(set_match.group(1), ",")
        for assignment in assignments:
            lhs_raw, rhs_raw = [s.strip() for s in assignment.split("=", 1)]
            attr = _resolve_attr(lhs_raw, names)

            add_match = re.match(r"^(.+?)\s*\+\s*(.+)$", rhs_raw)
            sub_match = re.match(r"^(.+?)\s*-\s*(.+)$", rhs_raw)
            if add_match:
                base_val = _resolve_operand(add_match.group(1), item, names, values) or 0
                delta = _resolve_val(add_match.group(2), values)
                item[attr] = base_val + delta
            elif sub_match:
                base_val = _resolve_operand(sub_match.group(1), item, names, values) or 0
                delta = _resolve_val(sub_match.group(2), values)
                item[attr] = base_val - delta
            else:
                item[attr] = _resolve_val(rhs_raw, values)
    return item


class InMemoryDocClient:
    def __init__(self) -> None:
        self._tables: Dict[str, Dict[str, Dict[str, Any]]] = {}
        self._lock = threading.RLock()

    def _get_table(self, table_name: str) -> Dict[str, Dict[str, Any]]:
        if table_name not in self._tables:
            self._tables[table_name] = {}
        return self._tables[table_name]

    @staticmethod
    def _key_str(key: Dict[str, str]) -> str:
        return f"{key['PK']}::{key['SK']}"

    def get_item(self, TableName: str, Key: Dict[str, str], **kwargs: Any) -> Dict[str, Any]:
        with self._lock:
            table = self._get_table(TableName)
            item = table.get(self._key_str(Key))
            return {"Item": copy.deepcopy(item)} if item else {}

    def put_item(
        self,
        TableName: str,
        Item: Dict[str, Any],
        ConditionExpression: Optional[str] = None,
        ExpressionAttributeNames: Optional[Dict[str, str]] = None,
        ExpressionAttributeValues: Optional[Dict[str, Any]] = None,
        **kwargs: Any,
    ) -> Dict[str, Any]:
        with self._lock:
            table = self._get_table(TableName)
            k = self._key_str({"PK": Item["PK"], "SK": Item["SK"]})
            existing = table.get(k)
            if ConditionExpression and not _eval_condition(
                ConditionExpression, existing, ExpressionAttributeNames, ExpressionAttributeValues
            ):
                raise ConditionalCheckFailedException("ConditionalCheckFailedException")
            table[k] = copy.deepcopy(Item)
            return {}

    def update_item(
        self,
        TableName: str,
        Key: Dict[str, str],
        UpdateExpression: str,
        ConditionExpression: Optional[str] = None,
        ExpressionAttributeNames: Optional[Dict[str, str]] = None,
        ExpressionAttributeValues: Optional[Dict[str, Any]] = None,
        **kwargs: Any,
    ) -> Dict[str, Any]:
        with self._lock:
            table = self._get_table(TableName)
            k = self._key_str(Key)
            existing = table.get(k)
            if ConditionExpression and not _eval_condition(
                ConditionExpression, existing, ExpressionAttributeNames, ExpressionAttributeValues
            ):
                raise ConditionalCheckFailedException("ConditionalCheckFailedException")
            updated = _apply_update(
                existing, Key, UpdateExpression, ExpressionAttributeNames, ExpressionAttributeValues
            )
            table[k] = updated
            return {"Attributes": copy.deepcopy(updated)}

    def query(
        self,
        TableName: str,
        KeyConditionExpression: str,
        ExpressionAttributeNames: Optional[Dict[str, str]] = None,
        ExpressionAttributeValues: Optional[Dict[str, Any]] = None,
        FilterExpression: Optional[str] = None,
        IndexName: Optional[str] = None,
        ScanIndexForward: bool = True,
        **kwargs: Any,
    ) -> Dict[str, Any]:
        with self._lock:
            table = self._get_table(TableName)
            items = [
                copy.deepcopy(it)
                for it in table.values()
                if _eval_condition(
                    KeyConditionExpression, it, ExpressionAttributeNames, ExpressionAttributeValues
                )
            ]

            sort_attr = f"{IndexName}SK" if IndexName else "SK"
            items.sort(
                key=lambda x: str(x.get(sort_attr, "")),
                reverse=not ScanIndexForward,
            )

            if FilterExpression:
                items = [
                    it
                    for it in items
                    if _eval_condition(
                        FilterExpression, it, ExpressionAttributeNames, ExpressionAttributeValues
                    )
                ]
            return {"Items": items, "Count": len(items)}

    def transact_write_items(self, TransactItems: List[Dict[str, Any]], **kwargs: Any) -> Dict[str, Any]:
        with self._lock:
            snapshot = copy.deepcopy(self._tables)
            try:
                for op in TransactItems:
                    if "Put" in op:
                        self.put_item(**op["Put"])
                    elif "Update" in op:
                        self.update_item(**op["Update"])
                return {}
            except Exception as exc:
                self._tables = snapshot
                if isinstance(exc, ConditionalCheckFailedException):
                    raise TransactionCanceledException("TransactionCanceledException") from exc
                raise

    def clear(self) -> None:
        with self._lock:
            self._tables.clear()
