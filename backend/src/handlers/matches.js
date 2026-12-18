import { listAssignments } from '../repositories/assignmentRepository.js';
import {
  commitMatchAssignment,
  generateAndPersistMatches,
  previewMatches,
} from '../services/matchingService.js';
import { requireAuth, requireRole } from '../utils/auth.js';
import { jsonResponse, parseJsonBody, withHandler } from '../utils/http.js';
import { requireNonEmptyString, validatePositiveInt } from '../utils/validation.js';

export const previewMatchesHandler = withHandler(async (event) => {
  requireAuth(event);
  const qs = event.queryStringParameters || {};
  const proposedMatches = await previewMatches();

  let assignments;
  if (qs.includeAssignments === 'true') {
    assignments = await listAssignments();
  }

  return jsonResponse(200, {
    success: true,
    count: proposedMatches.length,
    matches: proposedMatches,
    ...(assignments ? { assignments } : {}),
  });
});

export const createMatchesHandler = withHandler(async (event) => {
  requireRole(event, ['Admin', 'Shelter']);
  const body = parseJsonBody(event);

  if (body.donationId || body.requestId) {
    const donationId = requireNonEmptyString(body.donationId, 'donationId', 100);
    const requestId = requireNonEmptyString(body.requestId, 'requestId', 100);
    const quantity =
      body.quantity !== undefined ? validatePositiveInt(body.quantity, 'quantity') : undefined;

    const assignment = await commitMatchAssignment({
      donationId,
      requestId,
      quantity,
    });

    return jsonResponse(201, {
      success: true,
      count: 1,
      assignments: [assignment],
    });
  }

  const assignments = await generateAndPersistMatches();
  return jsonResponse(201, {
    success: true,
    count: assignments.length,
    assignments,
  });
});
