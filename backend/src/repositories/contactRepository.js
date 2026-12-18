import crypto from 'node:crypto';
import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { getConfig } from '../config/env.js';
import { getDocClient } from '../db/client.js';
import { Keys, sanitizeItem } from '../db/keys.js';

export async function createContactMessage({ name, email, message }) {
  const { tableName } = getConfig();
  const contactId = `cnt_${crypto.randomUUID()}`;
  const now = new Date().toISOString();

  const item = {
    ...Keys.contact(contactId),
    ...Keys.contactListGsi(now, contactId),
    entityType: 'CONTACT_MESSAGE',
    contactId,
    name,
    email: email.toLowerCase(),
    message,
    createdAt: now,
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
