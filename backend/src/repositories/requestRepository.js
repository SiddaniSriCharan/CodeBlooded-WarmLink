import crypto from 'node:crypto';
import { GetCommand, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { getConfig } from '../config/env.js';
import { getDocClient } from '../db/client.js';
import { Keys, sanitizeItem } from '../db/keys.js';
import { NotFoundError } from '../utils/errors.js';

export async function createShelterRequest({
  shelterId,
  shelterName,
  createdByUserId,
  itemType,
  requestedQuantity,
  priority = 'MEDIUM',
  location = '',
}) {
  const { tableName } = getConfig();
  const requestId = `req_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const status = 'OPEN';

  const item = {
    ...Keys.request(requestId),
    ...Keys.requestListGsi(status, priority, now, requestId),
    ...Keys.requestShelterGsi(shelterId, now, requestId),
    entityType: 'SHELTER_REQUEST',
    requestId,
    shelterId,
    shelterName,
    createdByUserId,
    itemType,
    requestedQuantity,
    fulfilledQuantity: 0,
    remainingQuantity: requestedQuantity,
    priority,
    location,
    status,
    createdAt: now,
    updatedAt: now,
  };

  await getDocClient().send(
    new PutCommand({
      TableName: tableName,
      Item: item,
      ConditionExpression: 'attribute_not_exists(PK)',
    })
  );

  return sanitizeItem(item);
}

export async function getRequestById(requestId) {
  const { tableName } = getConfig();
  const res = await getDocClient().send(
    new GetCommand({
      TableName: tableName,
      Key: Keys.request(requestId),
    })
  );
  if (!res.Item) {
    throw new NotFoundError(`Shelter request '${requestId}' not found`);
  }
  return sanitizeItem(res.Item);
}

export async function listShelterRequests({ shelterId, status, priority } = {}) {
  const { tableName } = getConfig();
  let res;

  if (shelterId) {
    res = await getDocClient().send(
      new QueryCommand({
        TableName: tableName,
        IndexName: 'GSI2',
        KeyConditionExpression: 'GSI2PK = :pk',
        ExpressionAttributeValues: { ':pk': `SHELTER#${shelterId}` },
        ScanIndexForward: false,
      })
    );
  } else {
    res = await getDocClient().send(
      new QueryCommand({
        TableName: tableName,
        IndexName: 'GSI1',
        KeyConditionExpression: status
          ? 'GSI1PK = :pk AND begins_with(GSI1SK, :statusPrefix)'
          : 'GSI1PK = :pk',
        ExpressionAttributeValues: status
          ? { ':pk': 'REQUESTS#ALL', ':statusPrefix': `${status}#` }
          : { ':pk': 'REQUESTS#ALL' },
        ScanIndexForward: true,
      })
    );
  }

  let items = (res.Items || []).map(sanitizeItem);
  if (status && shelterId) {
    items = items.filter((r) => r.status === status);
  }
  if (priority) {
    const p = priority.toUpperCase();
    items = items.filter((r) => r.priority === p);
  }
  return items;
}
