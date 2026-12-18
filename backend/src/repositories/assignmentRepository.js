import { GetCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { getConfig } from '../config/env.js';
import { getDocClient } from '../db/client.js';
import { sanitizeItem } from '../db/keys.js';
import { Keys } from '../db/keys.js';
import { NotFoundError } from '../utils/errors.js';

export async function getAssignmentById(assignmentId) {
  const { tableName } = getConfig();
  const res = await getDocClient().send(
    new GetCommand({
      TableName: tableName,
      Key: Keys.assignment(assignmentId),
    })
  );
  if (!res.Item) {
    throw new NotFoundError(`Assignment '${assignmentId}' not found`);
  }
  return sanitizeItem(res.Item);
}

export async function listAssignments({ status, volunteerId } = {}) {
  const { tableName } = getConfig();
  let res;

  if (volunteerId) {
    res = await getDocClient().send(
      new QueryCommand({
        TableName: tableName,
        IndexName: 'GSI2',
        KeyConditionExpression: 'GSI2PK = :pk',
        ExpressionAttributeValues: { ':pk': `VOLUNTEER#${volunteerId}` },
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
          ? { ':pk': 'ASSIGNMENTS#ALL', ':statusPrefix': `${status}#` }
          : { ':pk': 'ASSIGNMENTS#ALL' },
        ScanIndexForward: false,
      })
    );
  }

  let items = (res.Items || []).map(sanitizeItem);
  if (status && volunteerId) {
    items = items.filter((a) => a.status === status);
  }
  return items;
}
