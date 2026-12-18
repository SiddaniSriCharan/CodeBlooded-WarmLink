import { listAssignments } from '../repositories/assignmentRepository.js';
import { claimAssignment, updateAssignmentStatus } from '../services/assignmentService.js';
import { requireRole } from '../utils/auth.js';
import { ValidationError } from '../utils/errors.js';
import { jsonResponse, parseJsonBody, withHandler } from '../utils/http.js';
import {
  ASSIGNMENT_STATUSES,
  requireNonEmptyString,
  validateEnum,
} from '../utils/validation.js';

export const listAssignmentsHandler = withHandler(async (event) => {
  requireRole(event, ['Volunteer', 'Admin', 'Shelter']);
  const qs = event.queryStringParameters || {};
  const status = qs.status
    ? validateEnum(qs.status.toUpperCase(), ASSIGNMENT_STATUSES, 'status')
    : undefined;
  const volunteerId = qs.volunteerId ? String(qs.volunteerId) : undefined;

  const assignments = await listAssignments({ status, volunteerId });
  return jsonResponse(200, {
    success: true,
    count: assignments.length,
    assignments,
  });
});

export const claimAssignmentHandler = withHandler(async (event) => {
  const auth = requireRole(event, ['Volunteer', 'Admin']);
  const assignmentId = event.pathParameters?.assignmentId;
  if (!assignmentId) {
    throw new ValidationError('assignmentId path parameter is required');
  }

  const body = parseJsonBody(event);
  const volunteer =
    auth.role === 'Admin' && body.volunteerId
      ? { userId: String(body.volunteerId), name: body.volunteerName || 'Volunteer' }
      : auth;

  const assignment = await claimAssignment({ assignmentId, volunteer });
  return jsonResponse(200, {
    success: true,
    assignment,
  });
});

export const updateAssignmentStatusHandler = withHandler(async (event) => {
  const auth = requireRole(event, ['Volunteer', 'Admin']);
  const assignmentId = event.pathParameters?.assignmentId;
  if (!assignmentId) {
    throw new ValidationError('assignmentId path parameter is required');
  }

  const body = parseJsonBody(event);
  const rawStatus = requireNonEmptyString(body.status, 'status', 30).toUpperCase();

  const assignment = await updateAssignmentStatus({
    assignmentId,
    status: rawStatus,
    actor: auth,
  });

  return jsonResponse(200, {
    success: true,
    assignment,
  });
});
