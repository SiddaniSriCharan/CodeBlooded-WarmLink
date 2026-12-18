import crypto from 'node:crypto';
import { GetCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { getConfig } from '../config/env.js';
import { getDocClient } from '../db/client.js';
import { Keys, PRIORITY_RANK, sanitizeItem } from '../db/keys.js';
import { listDonations } from '../repositories/donationRepository.js';
import { listShelterRequests } from '../repositories/requestRepository.js';
import { listShelters } from '../repositories/shelterRepository.js';
import { ConflictError, NotFoundError, ValidationError } from '../utils/errors.js';
import { normalizeItemType } from '../utils/validation.js';

const PRIORITY_WEIGHT = {
  CRITICAL: 40,
  HIGH: 30,
  MEDIUM: 15,
  LOW: 5,
};

function computeLocationScore(pickupLocation, dropoffLocation) {
  const a = (pickupLocation || '').trim().toLowerCase();
  const b = (dropoffLocation || '').trim().toLowerCase();
  if (!a || !b) {
    return { score: 5, reason: 'Location optional/partial' };
  }
  if (a === b) {
    return { score: 25, reason: `Exact location match (${pickupLocation})` };
  }
  const tokensA = new Set(a.split(/[\s,]+/).filter((t) => t.length > 2));
  const tokensB = b.split(/[\s,]+/).filter((t) => t.length > 2);
  const hasOverlap = tokensB.some((t) => tokensA.has(t));
  if (hasOverlap) {
    return { score: 15, reason: 'Nearby district/area match' };
  }
  return { score: 0, reason: 'Different location' };
}

export function scoreMatchCandidate(donation, request, shelter) {
  const donationItem = normalizeItemType(donation.itemType);
  const requestItem = normalizeItemType(request.itemType);

  if (donationItem.toLowerCase() !== requestItem.toLowerCase()) {
    return null;
  }

  let score = 50; // Base item type match
  const reasons = [`Item match (${donationItem})`];

  const urgencyBonus = PRIORITY_WEIGHT[request.priority] || 5;
  score += urgencyBonus;
  reasons.push(`Priority ${request.priority} (+${urgencyBonus})`);

  const dropoffLocation = request.location || shelter?.location || shelter?.area || '';
  const loc = computeLocationScore(donation.pickupLocation, dropoffLocation);
  score += loc.score;
  reasons.push(`${loc.reason} (+${loc.score})`);

  if (donation.workingAvailable >= request.workingRemaining) {
    score += 10;
    reasons.push('Single-donation full fulfillment (+10)');
  }

  return { score, reasons, dropoffLocation };
}

export async function previewMatches() {
  const [donations, requests, shelters] = await Promise.all([
    listDonations(),
    listShelterRequests(),
    listShelters(),
  ]);

  const sheltersById = new Map(shelters.map((s) => [s.shelterId, s]));

  const workingDonations = donations
    .filter(
      (d) =>
        d.availableQuantity > 0 &&
        (d.status === 'AVAILABLE' || d.status === 'PARTIALLY_RESERVED')
    )
    .map((d) => ({ ...d, workingAvailable: d.availableQuantity }));

  const openRequests = requests
    .filter(
      (r) =>
        r.remainingQuantity > 0 &&
        (r.status === 'OPEN' || r.status === 'PARTIALLY_MATCHED')
    )
    .map((r) => ({ ...r, workingRemaining: r.remainingQuantity }))
    .sort((a, b) => {
      const rankA = Number(PRIORITY_RANK[a.priority] || 9);
      const rankB = Number(PRIORITY_RANK[b.priority] || 9);
      if (rankA !== rankB) return rankA - rankB;
      return String(a.createdAt).localeCompare(String(b.createdAt));
    });

  const proposedMatches = [];

  for (const req of openRequests) {
    const shelter = sheltersById.get(req.shelterId);
    while (req.workingRemaining > 0) {
      const candidates = [];
      for (const don of workingDonations) {
        if (don.workingAvailable <= 0) continue;
        const evaluation = scoreMatchCandidate(don, req, shelter);
        if (evaluation) {
          candidates.push({ don, evaluation });
        }
      }

      if (candidates.length === 0) break;

      candidates.sort((a, b) => {
        if (b.evaluation.score !== a.evaluation.score) {
          return b.evaluation.score - a.evaluation.score;
        }
        return String(a.don.createdAt).localeCompare(String(b.don.createdAt));
      });

      const best = candidates[0];
      const allocateQuantity = Math.min(best.don.workingAvailable, req.workingRemaining);
      if (allocateQuantity <= 0) break;

      best.don.workingAvailable -= allocateQuantity;
      req.workingRemaining -= allocateQuantity;

      proposedMatches.push({
        donationId: best.don.donationId,
        donorId: best.don.donorId,
        requestId: req.requestId,
        shelterId: req.shelterId,
        shelterName: req.shelterName || shelter?.name || 'Partner Shelter',
        itemType: normalizeItemType(req.itemType),
        allocateQuantity,
        priority: req.priority,
        pickupLocation: best.don.pickupLocation || 'Donor pickup',
        dropoffLocation: best.evaluation.dropoffLocation || 'Shelter dropoff',
        matchScore: best.evaluation.score,
        matchReasons: best.evaluation.reasons,
      });
    }
  }

  return proposedMatches;
}

export async function commitMatchAssignment({
  donationId,
  requestId,
  quantity,
  matchScore = 0,
  matchReasons = ['Manual or rule-based match'],
}) {
  const { tableName } = getConfig();
  const docClient = getDocClient();

  const [donRes, reqRes] = await Promise.all([
    docClient.send(new GetCommand({ TableName: tableName, Key: Keys.donation(donationId) })),
    docClient.send(new GetCommand({ TableName: tableName, Key: Keys.request(requestId) })),
  ]);

  const donation = donRes.Item;
  const request = reqRes.Item;

  if (!donation) {
    throw new NotFoundError(`Donation '${donationId}' not found`);
  }
  if (!request) {
    throw new NotFoundError(`Shelter request '${requestId}' not found`);
  }

  const donItem = normalizeItemType(donation.itemType);
  const reqItem = normalizeItemType(request.itemType);
  if (donItem.toLowerCase() !== reqItem.toLowerCase()) {
    throw new ValidationError(
      `Item mismatch: donation has '${donation.itemType}' but request needs '${request.itemType}'`
    );
  }

  const allocQty =
    quantity !== undefined
      ? quantity
      : Math.min(donation.availableQuantity, request.remainingQuantity);

  if (!Number.isInteger(allocQty) || allocQty <= 0) {
    throw new ValidationError('Allocation quantity must be a positive integer');
  }
  if (allocQty > donation.availableQuantity) {
    throw new ConflictError(
      `Requested allocation (${allocQty}) exceeds available donation stock (${donation.availableQuantity})`
    );
  }
  if (allocQty > request.remainingQuantity) {
    throw new ConflictError(
      `Requested allocation (${allocQty}) exceeds remaining shelter requirement (${request.remainingQuantity})`
    );
  }

  const shelterRes = await docClient.send(
    new GetCommand({ TableName: tableName, Key: Keys.shelter(request.shelterId) })
  );
  const shelter = shelterRes.Item;

  const now = new Date().toISOString();
  const nextAvail = donation.availableQuantity - allocQty;
  const nextReserved = (donation.reservedQuantity || 0) + allocQty;
  const nextDonStatus = nextAvail === 0 ? 'RESERVED' : 'PARTIALLY_RESERVED';

  const nextRem = request.remainingQuantity - allocQty;
  const nextFulfilled = (request.fulfilledQuantity || 0) + allocQty;
  const nextReqStatus = nextRem === 0 ? 'MATCHED' : 'PARTIALLY_MATCHED';

  const assignmentId = `asg_${crypto.randomUUID()}`;
  const dropoffLocation = request.location || shelter?.location || shelter?.area || '';

  const assignmentItem = {
    ...Keys.assignment(assignmentId),
    ...Keys.assignmentListGsi('AVAILABLE', now, assignmentId),
    ...Keys.assignmentVolunteerGsi(null, now, assignmentId),
    entityType: 'ASSIGNMENT',
    assignmentId,
    donationId,
    requestId,
    shelterId: request.shelterId,
    shelterName: request.shelterName || shelter?.name || 'Partner Shelter',
    donorId: donation.donorId,
    volunteerId: null,
    volunteerName: null,
    itemType: donItem,
    allocatedQuantity: allocQty,
    pickupLocation: donation.pickupLocation || '',
    dropoffLocation,
    priority: request.priority,
    matchScore,
    matchReasons,
    status: 'AVAILABLE',
    createdAt: now,
    claimedAt: null,
    pickedUpAt: null,
    deliveredAt: null,
    updatedAt: now,
  };

  try {
    await docClient.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: tableName,
              Key: Keys.donation(donationId),
              UpdateExpression:
                'SET availableQuantity = :nextAvail, reservedQuantity = :nextReserved, #status = :nextStatus, GSI1SK = :gsi1sk, updatedAt = :now',
              ConditionExpression:
                'attribute_exists(PK) AND availableQuantity >= :qty AND availableQuantity = :expectedAvail',
              ExpressionAttributeNames: { '#status': 'status' },
              ExpressionAttributeValues: {
                ':nextAvail': nextAvail,
                ':nextReserved': nextReserved,
                ':nextStatus': nextDonStatus,
                ':gsi1sk': `${nextDonStatus}#${donation.createdAt}#${donationId}`,
                ':now': now,
                ':qty': allocQty,
                ':expectedAvail': donation.availableQuantity,
              },
            },
          },
          {
            Update: {
              TableName: tableName,
              Key: Keys.request(requestId),
              UpdateExpression:
                'SET remainingQuantity = :nextRem, fulfilledQuantity = :nextFulfilled, #status = :nextStatus, GSI1SK = :gsi1sk, updatedAt = :now',
              ConditionExpression:
                'attribute_exists(PK) AND remainingQuantity >= :qty AND remainingQuantity = :expectedRem',
              ExpressionAttributeNames: { '#status': 'status' },
              ExpressionAttributeValues: {
                ':nextRem': nextRem,
                ':nextFulfilled': nextFulfilled,
                ':nextStatus': nextReqStatus,
                ':gsi1sk': `${nextReqStatus}#${PRIORITY_RANK[request.priority] || '9'}#${request.createdAt}#${requestId}`,
                ':now': now,
                ':qty': allocQty,
                ':expectedRem': request.remainingQuantity,
              },
            },
          },
          {
            Put: {
              TableName: tableName,
              Item: assignmentItem,
              ConditionExpression: 'attribute_not_exists(PK)',
            },
          },
        ],
      })
    );
  } catch (err) {
    if (
      err?.name === 'TransactionCanceledException' ||
      err?.name === 'ConditionalCheckFailedException'
    ) {
      throw new ConflictError(
        'Donation stock or shelter request changed concurrently; allocation aborted'
      );
    }
    throw err;
  }

  return sanitizeItem(assignmentItem);
}

export async function generateAndPersistMatches() {
  const proposed = await previewMatches();
  const createdAssignments = [];

  for (const candidate of proposed) {
    try {
      const assignment = await commitMatchAssignment({
        donationId: candidate.donationId,
        requestId: candidate.requestId,
        quantity: candidate.allocateQuantity,
        matchScore: candidate.matchScore,
        matchReasons: candidate.matchReasons,
      });
      createdAssignments.push(assignment);
    } catch (err) {
      if (err instanceof ConflictError) {
        // Another concurrent request already reserved this stock; continue to next match
        continue;
      }
      throw err;
    }
  }

  return createdAssignments;
}
