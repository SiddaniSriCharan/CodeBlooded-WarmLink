import { GetCommand, TransactWriteCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { getConfig } from '../config/env.js';
import { getDocClient } from '../db/client.js';
import { Keys, PRIORITY_RANK, sanitizeItem } from '../db/keys.js';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../utils/errors.js';

export async function claimAssignment({ assignmentId, volunteer }) {
  const { tableName } = getConfig();
  const docClient = getDocClient();

  const existingRes = await docClient.send(
    new GetCommand({
      TableName: tableName,
      Key: Keys.assignment(assignmentId),
    })
  );

  const existing = existingRes.Item;
  if (!existing) {
    throw new NotFoundError(`Assignment '${assignmentId}' not found`);
  }

  if (existing.status !== 'AVAILABLE' || existing.volunteerId) {
    throw new ConflictError('Assignment has already been claimed or is no longer available');
  }

  const now = new Date().toISOString();

  try {
    const res = await docClient.send(
      new UpdateCommand({
        TableName: tableName,
        Key: Keys.assignment(assignmentId),
        UpdateExpression:
          'SET volunteerId = :vid, volunteerName = :vname, #status = :claimed, claimedAt = :now, updatedAt = :now, GSI1SK = :gsi1sk, GSI2PK = :gsi2pk',
        ConditionExpression:
          'attribute_exists(PK) AND #status = :available AND (attribute_not_exists(volunteerId) OR volunteerId = :nullVal)',
        ExpressionAttributeNames: {
          '#status': 'status',
        },
        ExpressionAttributeValues: {
          ':vid': volunteer.userId,
          ':vname': volunteer.name || volunteer.email || 'Volunteer',
          ':claimed': 'CLAIMED',
          ':available': 'AVAILABLE',
          ':nullVal': null,
          ':now': now,
          ':gsi1sk': `CLAIMED#${existing.createdAt}#${assignmentId}`,
          ':gsi2pk': `VOLUNTEER#${volunteer.userId}`,
        },
      })
    );

    return sanitizeItem(res.Attributes);
  } catch (err) {
    if (err?.name === 'ConditionalCheckFailedException') {
      throw new ConflictError('Assignment was claimed concurrently by another volunteer');
    }
    throw err;
  }
}

export async function updateAssignmentStatus({ assignmentId, status, actor }) {
  if (status !== 'PICKED_UP' && status !== 'DELIVERED') {
    throw new ValidationError("status must be either 'PICKED_UP' or 'DELIVERED'");
  }

  const { tableName } = getConfig();
  const docClient = getDocClient();

  const asgRes = await docClient.send(
    new GetCommand({
      TableName: tableName,
      Key: Keys.assignment(assignmentId),
    })
  );

  const assignment = asgRes.Item;
  if (!assignment) {
    throw new NotFoundError(`Assignment '${assignmentId}' not found`);
  }

  if (actor.role !== 'Admin' && assignment.volunteerId !== actor.userId) {
    throw new ForbiddenError('You can only update status for assignments you claimed');
  }

  const expectedPrevStatus = status === 'PICKED_UP' ? 'CLAIMED' : 'PICKED_UP';
  if (assignment.status !== expectedPrevStatus) {
    throw new ConflictError(
      `Cannot transition assignment from '${assignment.status}' to '${status}'. Expected '${expectedPrevStatus}'`
    );
  }

  const [donRes, reqRes] = await Promise.all([
    docClient.send(new GetCommand({ TableName: tableName, Key: Keys.donation(assignment.donationId) })),
    docClient.send(new GetCommand({ TableName: tableName, Key: Keys.request(assignment.requestId) })),
  ]);

  const donation = donRes.Item;
  const request = reqRes.Item;
  const now = new Date().toISOString();

  const transactItems = [
    {
      Update: {
        TableName: tableName,
        Key: Keys.assignment(assignmentId),
        UpdateExpression:
          status === 'PICKED_UP'
            ? 'SET #status = :nextStatus, pickedUpAt = :now, updatedAt = :now, GSI1SK = :gsi1sk'
            : 'SET #status = :nextStatus, deliveredAt = :now, updatedAt = :now, GSI1SK = :gsi1sk',
        ConditionExpression: 'attribute_exists(PK) AND #status = :expectedStatus',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':nextStatus': status,
          ':expectedStatus': expectedPrevStatus,
          ':now': now,
          ':gsi1sk': `${status}#${assignment.createdAt}#${assignmentId}`,
        },
      },
    },
  ];

  if (status === 'PICKED_UP' && donation) {
    const nextDonStatus =
      donation.availableQuantity === 0 && donation.status !== 'DELIVERED'
        ? 'PICKED_UP'
        : donation.status;
    transactItems.push({
      Update: {
        TableName: tableName,
        Key: Keys.donation(donation.donationId),
        UpdateExpression: 'SET #status = :nextStatus, GSI1SK = :gsi1sk, updatedAt = :now',
        ConditionExpression: 'attribute_exists(PK)',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':nextStatus': nextDonStatus,
          ':gsi1sk': `${nextDonStatus}#${donation.createdAt}#${donation.donationId}`,
          ':now': now,
        },
      },
    });
  }

  if (status === 'DELIVERED' && donation) {
    const nextDelivered = (donation.deliveredQuantity || 0) + assignment.allocatedQuantity;
    const nextDonStatus =
      nextDelivered >= donation.quantity && donation.availableQuantity === 0
        ? 'DELIVERED'
        : donation.status;

    transactItems.push({
      Update: {
        TableName: tableName,
        Key: Keys.donation(donation.donationId),
        UpdateExpression:
          'SET deliveredQuantity = :nextDelivered, #status = :nextStatus, GSI1SK = :gsi1sk, updatedAt = :now',
        ConditionExpression: 'attribute_exists(PK)',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':nextDelivered': nextDelivered,
          ':nextStatus': nextDonStatus,
          ':gsi1sk': `${nextDonStatus}#${donation.createdAt}#${donation.donationId}`,
          ':now': now,
        },
      },
    });
  }

  if (status === 'DELIVERED' && request) {
    const nextReqDelivered = (request.deliveredQuantity || 0) + assignment.allocatedQuantity;
    const nextReqStatus =
      nextReqDelivered >= request.requestedQuantity && request.remainingQuantity === 0
        ? 'FULFILLED'
        : request.status;

    transactItems.push({
      Update: {
        TableName: tableName,
        Key: Keys.request(request.requestId),
        UpdateExpression:
          'SET deliveredQuantity = :nextDelivered, #status = :nextStatus, GSI1SK = :gsi1sk, updatedAt = :now',
        ConditionExpression: 'attribute_exists(PK)',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':nextDelivered': nextReqDelivered,
          ':nextStatus': nextReqStatus,
          ':gsi1sk': `${nextReqStatus}#${PRIORITY_RANK[request.priority] || '9'}#${request.createdAt}#${request.requestId}`,
          ':now': now,
        },
      },
    });
  }

  try {
    await docClient.send(new TransactWriteCommand({ TransactItems: transactItems }));
  } catch (err) {
    if (
      err?.name === 'TransactionCanceledException' ||
      err?.name === 'ConditionalCheckFailedException'
    ) {
      throw new ConflictError('Assignment status changed concurrently; update aborted');
    }
    throw err;
  }

  const updatedRes = await docClient.send(
    new GetCommand({
      TableName: tableName,
      Key: Keys.assignment(assignmentId),
    })
  );

  return sanitizeItem(updatedRes.Item);
}
