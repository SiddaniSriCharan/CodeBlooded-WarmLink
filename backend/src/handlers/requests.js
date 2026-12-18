import {
  createShelterRequest,
  getRequestById,
  listShelterRequests,
} from '../repositories/requestRepository.js';
import { getShelterById } from '../repositories/shelterRepository.js';
import { requireRole } from '../utils/auth.js';
import { ForbiddenError, ValidationError } from '../utils/errors.js';
import { jsonResponse, parseJsonBody, withHandler } from '../utils/http.js';
import {
  normalizeItemType,
  normalizePriority,
  optionalString,
  REQUEST_PRIORITIES,
  REQUEST_STATUSES,
  requireNonEmptyString,
  validateEnum,
  validatePositiveInt,
} from '../utils/validation.js';

export const createRequestHandler = withHandler(async (event) => {
  const auth = requireRole(event, ['Shelter', 'Admin']);
  const body = parseJsonBody(event);

  const shelterId = requireNonEmptyString(body.shelterId, 'shelterId', 100);
  const shelter = await getShelterById(shelterId);

  if (auth.role !== 'Admin' && shelter.ownerUserId !== auth.userId) {
    throw new ForbiddenError('You can only create supply requests for your own shelter');
  }

  const itemType = normalizeItemType(body.itemType ?? body.item, 'itemType');
  const requestedQuantity = validatePositiveInt(
    body.requestedQuantity ?? body.quantity,
    'requestedQuantity'
  );
  const priority = body.priority ? normalizePriority(body.priority) : 'MEDIUM';
  const location =
    optionalString(body.location, 'location', 200) || shelter.location || shelter.area || '';

  const request = await createShelterRequest({
    shelterId,
    shelterName: shelter.name,
    createdByUserId: auth.userId,
    itemType,
    requestedQuantity,
    priority,
    location,
  });

  return jsonResponse(201, {
    success: true,
    request,
  });
});

export const listRequestsHandler = withHandler(async (event) => {
  const qs = event.queryStringParameters || {};
  const shelterId = qs.shelterId ? String(qs.shelterId) : undefined;
  const status = qs.status ? validateEnum(qs.status.toUpperCase(), REQUEST_STATUSES, 'status') : undefined;
  const priority = qs.priority
    ? validateEnum(qs.priority.toUpperCase(), REQUEST_PRIORITIES, 'priority')
    : undefined;

  const requests = await listShelterRequests({ shelterId, status, priority });
  return jsonResponse(200, {
    success: true,
    count: requests.length,
    requests,
  });
});

export const getRequestHandler = withHandler(async (event) => {
  const requestId = event.pathParameters?.requestId;
  if (!requestId) {
    throw new ValidationError('requestId path parameter is required');
  }
  const request = await getRequestById(requestId);
  return jsonResponse(200, {
    success: true,
    request,
  });
});
