import crypto from 'node:crypto';
import { GetCommand, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { getConfig } from '../config/env.js';
import { getDocClient } from '../db/client.js';
import { Keys, sanitizeItem } from '../db/keys.js';
import { ConflictError } from '../utils/errors.js';

export async function findUserByEmail(email) {
  const { tableName } = getConfig();
  const res = await getDocClient().send(
    new QueryCommand({
      TableName: tableName,
      IndexName: 'GSI1',
      KeyConditionExpression: 'GSI1PK = :pk AND GSI1SK = :sk',
      ExpressionAttributeValues: {
        ':pk': `EMAIL#${email.toLowerCase()}`,
        ':sk': 'USER',
      },
      Limit: 1,
    })
  );
  return res.Items?.[0] || null;
}

export async function getUserById(userId) {
  const { tableName } = getConfig();
  const res = await getDocClient().send(
    new GetCommand({
      TableName: tableName,
      Key: Keys.user(userId),
    })
  );
  return sanitizeItem(res.Item);
}

export async function createUser({
  name,
  email,
  role,
  phone = '',
  location = '',
  interest = '',
  passwordHash = null,
}) {
  const existing = await findUserByEmail(email);
  if (existing) {
    throw new ConflictError('A user with this email address already exists');
  }

  const { tableName } = getConfig();
  const userId = `usr_${crypto.randomUUID()}`;
  const now = new Date().toISOString();

  const item = {
    ...Keys.user(userId),
    ...Keys.userEmailGsi(email),
    ...Keys.userRoleGsi(role, now, userId),
    entityType: 'USER',
    userId,
    name,
    email: email.toLowerCase(),
    role,
    phone,
    location,
    interest,
    hasPassword: Boolean(passwordHash),
    ...(passwordHash ? { passwordHash } : {}),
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

export async function updateUserProfile(userId, updates) {
  const { tableName } = getConfig();
  const now = new Date().toISOString();
  const setParts = ['updatedAt = :updatedAt'];
  const values = { ':updatedAt': now };
  const names = {};

  for (const field of ['name', 'phone', 'location', 'interest']) {
    if (updates[field] !== undefined) {
      names[`#${field}`] = field;
      values[`:${field}`] = updates[field];
      setParts.push(`#${field} = :${field}`);
    }
  }

  const res = await getDocClient().send(
    new UpdateCommand({
      TableName: tableName,
      Key: Keys.user(userId),
      UpdateExpression: `SET ${setParts.join(', ')}`,
      ConditionExpression: 'attribute_exists(PK)',
      ExpressionAttributeNames: Object.keys(names).length ? names : undefined,
      ExpressionAttributeValues: values,
    })
  );

  return sanitizeItem(res.Attributes);
}

export async function listUsersByRole(role) {
  const { tableName } = getConfig();
  const res = await getDocClient().send(
    new QueryCommand({
      TableName: tableName,
      IndexName: 'GSI2',
      KeyConditionExpression: 'GSI2PK = :pk',
      ExpressionAttributeValues: {
        ':pk': `ROLE#${role}`,
      },
    })
  );
  return (res.Items || []).map(sanitizeItem);
}
