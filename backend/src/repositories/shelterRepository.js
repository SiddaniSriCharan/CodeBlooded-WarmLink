import crypto from 'node:crypto';
import { GetCommand, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { getConfig } from '../config/env.js';
import { getDocClient } from '../db/client.js';
import { Keys, sanitizeItem } from '../db/keys.js';
import { NotFoundError } from '../utils/errors.js';

export async function createShelter({
  ownerUserId,
  name,
  area,
  location = '',
  type = 'Emergency shelter',
  capacity = 'Standard capacity',
  contactPhone = '',
  contactEmail = '',
}) {
  const { tableName } = getConfig();
  const shelterId = `shl_${crypto.randomUUID()}`;
  const now = new Date().toISOString();

  const item = {
    ...Keys.shelter(shelterId),
    ...Keys.shelterListGsi(now, shelterId),
    ...Keys.shelterOwnerGsi(ownerUserId, shelterId),
    entityType: 'SHELTER',
    shelterId,
    ownerUserId,
    name,
    area,
    location: location || area,
    type,
    capacity,
    contactPhone,
    contactEmail,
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

export async function getShelterById(shelterId) {
  const { tableName } = getConfig();
  const res = await getDocClient().send(
    new GetCommand({
      TableName: tableName,
      Key: Keys.shelter(shelterId),
    })
  );
  if (!res.Item) {
    throw new NotFoundError(`Shelter '${shelterId}' not found`);
  }
  return sanitizeItem(res.Item);
}

export async function listShelters() {
  const { tableName } = getConfig();
  const res = await getDocClient().send(
    new QueryCommand({
      TableName: tableName,
      IndexName: 'GSI1',
      KeyConditionExpression: 'GSI1PK = :pk',
      ExpressionAttributeValues: {
        ':pk': 'SHELTERS#ALL',
      },
      ScanIndexForward: true,
    })
  );
  return (res.Items || []).map(sanitizeItem);
}

export async function updateShelter(shelterId, updates) {
  const { tableName } = getConfig();
  const now = new Date().toISOString();
  const setParts = ['updatedAt = :updatedAt'];
  const values = { ':updatedAt': now };
  const names = {};

  for (const field of ['name', 'area', 'location', 'type', 'capacity', 'contactPhone', 'contactEmail']) {
    if (updates[field] !== undefined) {
      names[`#${field}`] = field;
      values[`:${field}`] = updates[field];
      setParts.push(`#${field} = :${field}`);
    }
  }

  const res = await getDocClient().send(
    new UpdateCommand({
      TableName: tableName,
      Key: Keys.shelter(shelterId),
      UpdateExpression: `SET ${setParts.join(', ')}`,
      ConditionExpression: 'attribute_exists(PK)',
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: values,
    })
  );

  return sanitizeItem(res.Attributes);
}
