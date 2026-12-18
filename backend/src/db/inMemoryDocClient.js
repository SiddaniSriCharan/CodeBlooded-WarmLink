/**
 * Faithful in-memory DynamoDB DocumentClient for local development and automated testing.
 * Enforces ConditionExpression, UpdateExpression, QueryCommand (PK/GSI), and atomic TransactWriteCommand.
 */

function clone(value) {
  return value === undefined ? undefined : structuredClone(value);
}

function resolveName(token, attrNames = {}) {
  const trimmed = token.trim();
  return attrNames[trimmed] ?? trimmed;
}

function resolveOperand(token, item, attrNames = {}, attrValues = {}) {
  const t = token.trim();
  if (t.startsWith(':')) {
    return attrValues[t];
  }
  const attr = resolveName(t, attrNames);
  return item ? item[attr] : undefined;
}

function evaluateCondition(expr, item, attrNames = {}, attrValues = {}) {
  if (!expr || !expr.trim()) return true;
  const s = expr.trim();

  // Strip balanced outer parentheses
  if (s.startsWith('(') && s.endsWith(')')) {
    let depth = 0;
    let wrapsAll = true;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '(') depth++;
      else if (s[i] === ')') depth--;
      if (depth === 0 && i < s.length - 1) {
        wrapsAll = false;
        break;
      }
    }
    if (wrapsAll) {
      return evaluateCondition(s.slice(1, -1), item, attrNames, attrValues);
    }
  }

  // Split by top-level OR
  const orParts = splitTopLevel(s, 'OR');
  if (orParts.length > 1) {
    return orParts.some((part) => evaluateCondition(part, item, attrNames, attrValues));
  }

  // Split by top-level AND
  const andParts = splitTopLevel(s, 'AND');
  if (andParts.length > 1) {
    return andParts.every((part) => evaluateCondition(part, item, attrNames, attrValues));
  }

  // Functions
  const notExistsMatch = /^attribute_not_exists\(([^)]+)\)$/i.exec(s);
  if (notExistsMatch) {
    const attr = resolveName(notExistsMatch[1], attrNames);
    return !item || item[attr] === undefined;
  }

  const existsMatch = /^attribute_exists\(([^)]+)\)$/i.exec(s);
  if (existsMatch) {
    const attr = resolveName(existsMatch[1], attrNames);
    return Boolean(item) && item[attr] !== undefined;
  }

  const beginsWithMatch = /^begins_with\(([^,]+),\s*([^)]+)\)$/i.exec(s);
  if (beginsWithMatch) {
    const left = resolveOperand(beginsWithMatch[1], item, attrNames, attrValues);
    const right = resolveOperand(beginsWithMatch[2], item, attrNames, attrValues);
    return typeof left === 'string' && typeof right === 'string' && left.startsWith(right);
  }

  // Binary comparisons
  const compMatch = /^(.+?)\s*(>=|<=|<>|=|>|<)\s*(.+)$/.exec(s);
  if (compMatch) {
    const [, lhs, op, rhs] = compMatch;
    const left = resolveOperand(lhs, item, attrNames, attrValues);
    const right = resolveOperand(rhs, item, attrNames, attrValues);
    switch (op) {
      case '=':
        return left === right;
      case '<>':
        return left !== right;
      case '>':
        return left > right;
      case '>=':
        return left >= right;
      case '<':
        return left < right;
      case '<=':
        return left <= right;
      default:
        return false;
    }
  }

  throw new Error(`Unsupported ConditionExpression in local emulator: ${expr}`);
}

function splitTopLevel(str, keyword) {
  const parts = [];
  let depth = 0;
  let lastIdx = 0;
  const regex = new RegExp(`\\s+${keyword}\\s+`, 'gi');
  let i = 0;
  while (i < str.length) {
    if (str[i] === '(') depth++;
    else if (str[i] === ')') depth--;
    if (depth === 0) {
      regex.lastIndex = i;
      const match = regex.exec(str);
      if (match && match.index === i) {
        parts.push(str.slice(lastIdx, i));
        i = regex.lastIndex;
        lastIdx = i;
        continue;
      }
    }
    i++;
  }
  parts.push(str.slice(lastIdx));
  return parts;
}

function applyUpdateExpression(item, updateExpr, attrNames = {}, attrValues = {}) {
  const updated = clone(item) || {};
  const setMatch = /\bSET\b\s+([\s\S]*?)(?=\bADD\b|\bREMOVE\b|$)/i.exec(updateExpr);
  const addMatch = /\bADD\b\s+([\s\S]*?)(?=\bSET\b|\bREMOVE\b|$)/i.exec(updateExpr);

  if (setMatch) {
    const assignments = splitTopLevelCommas(setMatch[1]);
    for (const assign of assignments) {
      const eqIdx = assign.indexOf('=');
      if (eqIdx === -1) continue;
      const lhs = resolveName(assign.slice(0, eqIdx), attrNames);
      const rhs = assign.slice(eqIdx + 1).trim();

      const plusMinus = /^(.+?)\s*([+-])\s*(.+)$/.exec(rhs);
      if (plusMinus) {
        const a = resolveOperand(plusMinus[1], updated, attrNames, attrValues) ?? 0;
        const b = resolveOperand(plusMinus[3], updated, attrNames, attrValues) ?? 0;
        updated[lhs] = plusMinus[2] === '+' ? a + b : a - b;
      } else {
        updated[lhs] = clone(resolveOperand(rhs, updated, attrNames, attrValues));
      }
    }
  }

  if (addMatch) {
    const clauses = splitTopLevelCommas(addMatch[1]);
    for (const clause of clauses) {
      const parts = clause.trim().split(/\s+/);
      if (parts.length === 2) {
        const attr = resolveName(parts[0], attrNames);
        const delta = resolveOperand(parts[1], updated, attrNames, attrValues);
        updated[attr] = (updated[attr] ?? 0) + delta;
      }
    }
  }

  return updated;
}

function splitTopLevelCommas(str) {
  const out = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < str.length; i++) {
    if (str[i] === '(') depth++;
    else if (str[i] === ')') depth--;
    else if (str[i] === ',' && depth === 0) {
      out.push(str.slice(start, i));
      start = i + 1;
    }
  }
  const tail = str.slice(start).trim();
  if (tail) out.push(tail);
  return out;
}

function makeDdbError(name, message) {
  const err = new Error(message);
  err.name = name;
  return err;
}

export function createInMemoryDocClient() {
  // Map<TableName, Map<`${PK}::${SK}`, Record>>
  const tables = new Map();

  function getTable(tableName) {
    if (!tables.has(tableName)) {
      tables.set(tableName, new Map());
    }
    return tables.get(tableName);
  }

  function itemKey(keyObj) {
    return `${keyObj.PK}::${keyObj.SK}`;
  }

  function execPut(table, input) {
    const k = itemKey(input.Item);
    const existing = table.get(k);
    if (input.ConditionExpression) {
      const ok = evaluateCondition(
        input.ConditionExpression,
        existing,
        input.ExpressionAttributeNames,
        input.ExpressionAttributeValues
      );
      if (!ok) {
        throw makeDdbError('ConditionalCheckFailedException', 'The conditional request failed');
      }
    }
    table.set(k, clone(input.Item));
    return {};
  }

  function execGet(table, input) {
    const existing = table.get(itemKey(input.Key));
    return { Item: existing ? clone(existing) : undefined };
  }

  function execUpdate(table, input) {
    const k = itemKey(input.Key);
    const existing = table.get(k);
    if (input.ConditionExpression) {
      const ok = evaluateCondition(
        input.ConditionExpression,
        existing,
        input.ExpressionAttributeNames,
        input.ExpressionAttributeValues
      );
      if (!ok) {
        throw makeDdbError('ConditionalCheckFailedException', 'The conditional request failed');
      }
    }
    const base = existing ? clone(existing) : { ...input.Key };
    const updated = applyUpdateExpression(
      base,
      input.UpdateExpression,
      input.ExpressionAttributeNames,
      input.ExpressionAttributeValues
    );
    table.set(k, updated);
    return { Attributes: clone(updated) };
  }

  function execDelete(table, input) {
    const k = itemKey(input.Key);
    const existing = table.get(k);
    if (input.ConditionExpression) {
      const ok = evaluateCondition(
        input.ConditionExpression,
        existing,
        input.ExpressionAttributeNames,
        input.ExpressionAttributeValues
      );
      if (!ok) {
        throw makeDdbError('ConditionalCheckFailedException', 'The conditional request failed');
      }
    }
    table.delete(k);
    return {};
  }

  function execQuery(table, input) {
    const index = input.IndexName;
    const pkAttr = index === 'GSI1' ? 'GSI1PK' : index === 'GSI2' ? 'GSI2PK' : 'PK';
    const skAttr = index === 'GSI1' ? 'GSI1SK' : index === 'GSI2' ? 'GSI2SK' : 'SK';

    const expr = input.KeyConditionExpression || '';
    const andParts = splitTopLevel(expr, 'AND');
    const pkClause = andParts[0]?.trim() || '';
    const pkMatch = /^(.+?)\s*=\s*(.+)$/.exec(pkClause);
    if (!pkMatch) {
      throw new Error(`Unsupported KeyConditionExpression: ${expr}`);
    }
    const targetPk = resolveOperand(
      pkMatch[2],
      null,
      input.ExpressionAttributeNames,
      input.ExpressionAttributeValues
    );

    let items = [];
    for (const record of table.values()) {
      if (record[pkAttr] !== targetPk) continue;
      if (andParts[1]) {
        const skClause = andParts[1].trim();
        const begins = /^begins_with\(([^,]+),\s*([^)]+)\)$/i.exec(skClause);
        if (begins) {
          const prefix = resolveOperand(
            begins[2],
            null,
            input.ExpressionAttributeNames,
            input.ExpressionAttributeValues
          );
          if (typeof record[skAttr] !== 'string' || !record[skAttr].startsWith(prefix)) {
            continue;
          }
        } else {
          const skEq = /^(.+?)\s*=\s*(.+)$/.exec(skClause);
          if (skEq) {
            const val = resolveOperand(
              skEq[2],
              null,
              input.ExpressionAttributeNames,
              input.ExpressionAttributeValues
            );
            if (record[skAttr] !== val) continue;
          }
        }
      }
      if (
        input.FilterExpression &&
        !evaluateCondition(
          input.FilterExpression,
          record,
          input.ExpressionAttributeNames,
          input.ExpressionAttributeValues
        )
      ) {
        continue;
      }
      items.push(clone(record));
    }

    items.sort((a, b) => {
      const sa = String(a[skAttr] ?? '');
      const sb = String(b[skAttr] ?? '');
      return input.ScanIndexForward === false ? sb.localeCompare(sa) : sa.localeCompare(sb);
    });

    if (input.Limit && items.length > input.Limit) {
      items = items.slice(0, input.Limit);
    }

    return { Items: items, Count: items.length };
  }

  function execScan(table, input) {
    let items = [];
    for (const record of table.values()) {
      if (
        input.FilterExpression &&
        !evaluateCondition(
          input.FilterExpression,
          record,
          input.ExpressionAttributeNames,
          input.ExpressionAttributeValues
        )
      ) {
        continue;
      }
      items.push(clone(record));
    }
    if (input.Limit && items.length > input.Limit) {
      items = items.slice(0, input.Limit);
    }
    return { Items: items, Count: items.length };
  }

  function execTransactWrite(input) {
    const snapshots = new Map();
    for (const [name, tbl] of tables.entries()) {
      snapshots.set(name, new Map(Array.from(tbl.entries(), ([k, v]) => [k, clone(v)])));
    }

    try {
      for (const item of input.TransactItems || []) {
        if (item.Put) {
          execPut(getTable(item.Put.TableName), item.Put);
        } else if (item.Update) {
          execUpdate(getTable(item.Update.TableName), item.Update);
        } else if (item.Delete) {
          execDelete(getTable(item.Delete.TableName), item.Delete);
        } else if (item.ConditionCheck) {
          const tbl = getTable(item.ConditionCheck.TableName);
          const existing = tbl.get(itemKey(item.ConditionCheck.Key));
          const ok = evaluateCondition(
            item.ConditionCheck.ConditionExpression,
            existing,
            item.ConditionCheck.ExpressionAttributeNames,
            item.ConditionCheck.ExpressionAttributeValues
          );
          if (!ok) {
            throw makeDdbError('ConditionalCheckFailedException', 'Condition check failed');
          }
        }
      }
      return {};
    } catch (err) {
      // Atomic rollback
      tables.clear();
      for (const [name, snap] of snapshots.entries()) {
        tables.set(name, snap);
      }
      if (err.name === 'ConditionalCheckFailedException') {
        throw makeDdbError('TransactionCanceledException', 'Transaction cancelled due to conditional check failure');
      }
      throw err;
    }
  }

  return {
    async send(command) {
      const cmdName = command?.constructor?.name;
      const input = command?.input || {};
      switch (cmdName) {
        case 'PutCommand':
          return execPut(getTable(input.TableName), input);
        case 'GetCommand':
          return execGet(getTable(input.TableName), input);
        case 'UpdateCommand':
          return execUpdate(getTable(input.TableName), input);
        case 'DeleteCommand':
          return execDelete(getTable(input.TableName), input);
        case 'QueryCommand':
          return execQuery(getTable(input.TableName), input);
        case 'ScanCommand':
          return execScan(getTable(input.TableName), input);
        case 'TransactWriteCommand':
          return execTransactWrite(input);
        default:
          throw new Error(`Unsupported command in local DynamoDB client: ${cmdName}`);
      }
    },
    reset() {
      tables.clear();
    },
  };
}
