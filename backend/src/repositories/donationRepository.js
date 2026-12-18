import crypto from 'node:crypto';
import { GetCommand, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { getConfig } from '../config/env.js';
import { getDocClient } from '../db/client.js';
import { Keys, sanitizeItem } from '../db/keys.js';
import { ConflictError, NotFoundError } from '../utils/errors.js';

export async function createDonation({
  donorId,
  donorName,
  donorEmail,
  itemType,
  quantity,
  description = '',
  pickupLocation = '',
}) {
  const { tableName } = getConfig();
  const donationId = `don_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const status = 'AVAILABLE';

  const item = {
    ...Keys.donation(donationId),
    ...Keys.donationListGsi(status, now, donationId),
    ...Keys.donationDonorGsi(donorId, now, donationId),
    entityType: 'DONATION',
    donationId,
    donorId,
    donorName,
    donorEmail,
    itemType,
    quantity,
    availableQuantity: quantity,
    reservedQuantity: 0,
    deliveredQuantity: 0,
    description,
    pickupLocation,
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

export async function getDonationById(donationId) {
  const { tableName } = getConfig();
  const res = await getDocClient().send(
    new GetCommand({
      TableName: tableName,
      Key: Keys.donation(donationId),
    })
  );
  if (!res.Item) {
    throw new NotFoundError(`Donation '${donationId}' not found`);
  }
  return sanitizeItem(res.Item);
}

export async function listDonations({ status, itemType, donorId } = {}) {
  const { tableName } = getConfig();

  let res;
  if (donorId) {
    res = await getDocClient().send(
      new QueryCommand({
        TableName: tableName,
        IndexName: 'GSI2',
        KeyConditionExpression: 'GSI2PK = :pk',
        ExpressionAttributeValues: { ':pk': `DONOR#${donorId}` },
        ScanIndexForward: false,
      })
    );
  } else {
    const queryParams = {
      TableName: tableName,
      IndexName: 'GSI1',
      KeyConditionExpression: status
        ? 'GSI1PK = :pk AND begins_with(GSI1SK, :statusPrefix)'
        : 'GSI1PK = :pk',
      ExpressionAttributeValues: status
        ? { ':pk': 'DONATIONS#ALL', ':statusPrefix': `${status}#` }
        : { ':pk': 'DONATIONS#ALL' },
      ScanIndexForward: false,
    };
    res = await getDocClient().send(new QueryCommand(queryParams));
  }

  let items = (res.Items || []).map(sanitizeItem);
  if (status && donorId) {
    items = items.filter((d) => d.status === status);
  }
  if (itemType) {
    const target = itemType.toLowerCase();
    items = items.filter((d) => d.itemType?.toLowerCase() === target);
  }
  return items;
}

export async function updateDonation(donationId, updates) {
  const { tableName } = getConfig();
  const existingRes = await getDocClient().send(
    new GetCommand({
      TableName: tableName,
      Key: Keys.donation(donationId),
    })
  );

  const existing = existingRes.Item;
  if (!existing) {
    throw new NotFoundError(`Donation '${donationId}' not found`);
  }

  const now = new Date().toISOString();
  const setParts = ['updatedAt = :updatedAt'];
  const values = { ':updatedAt': now };
  const names = {};

  if (updates.quantity !== undefined) {
    if (updates.quantity < existing.reservedQuantity) {
      throw new ConflictError(
        `Cannot reduce quantity below already reserved quantity (${existing.reservedQuantity})`
      );
    }
    const newAvailable = updates.quantity - existing.reservedQuantity;
    let nextStatus;
    if (existing.deliveredQuantity >= updates.quantity) {
      nextStatus = 'DELIVERED';
    } else if (newAvailable === 0) {
      nextStatus = 'RESERVED';
    } else if (existing.reservedQuantity > 0) {
      nextStatus = 'PARTIALLY_RESERVED';
    } else {
      nextStatus = 'AVAILABLE';
    }

    setParts.push('quantity = :quantity', 'availableQuantity = :availableQuantity', '#status = :status', 'GSI1SK = :gsi1sk');
    names['#status'] = 'status';
    values[':quantity'] = updates.quantity;
    values[':availableQuantity'] = newAvailable;
    values[':status'] = nextStatus;
    values[':gsi1sk'] = `${nextStatus}#${existing.createdAt}#${donationId}`;
  }

  for (const field of ['itemType', 'description', 'pickupLocation']) {
    if (updates[field] !== undefined) {
      names[`#${field}`] = field;
      values[`:${field}`] = updates[field];
      setParts.push(`#${field} = :${field}`);
    }
  }

  const res = await getDocClient().send(
    new UpdateCommand({
      TableName: tableName,
      Key: Keys.donation(donationId),
      UpdateExpression: `SET ${setParts.join(', ')}`,
      ConditionExpression: 'attribute_exists(PK)',
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: values,
    })
  );

  return sanitizeItem(res.Attributes);
}
