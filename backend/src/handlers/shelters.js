import { listShelterRequests } from '../repositories/requestRepository.js';
import {
  createShelter,
  getShelterById,
  listShelters,
  updateShelter,
} from '../repositories/shelterRepository.js';
import { requireRole } from '../utils/auth.js';
import { ForbiddenError, ValidationError } from '../utils/errors.js';
import { jsonResponse, parseJsonBody, withHandler } from '../utils/http.js';
import { optionalString, requireNonEmptyString } from '../utils/validation.js';

export const createShelterHandler = withHandler(async (event) => {
  const auth = requireRole(event, ['Shelter', 'Admin']);
  const body = parseJsonBody(event);

  const name = requireNonEmptyString(body.name, 'name', 150);
  const area = requireNonEmptyString(body.area ?? body.location, 'area', 150);
  const location = optionalString(body.location ?? body.area, 'location', 200) || area;
  const type = optionalString(body.type, 'type', 100) || 'Emergency shelter';
  const capacity = optionalString(String(body.capacity ?? ''), 'capacity', 100) || 'Standard capacity';
  const contactPhone = optionalString(body.contactPhone, 'contactPhone', 30);
  const contactEmail = optionalString(body.contactEmail, 'contactEmail', 254) || auth.email || '';

  const shelter = await createShelter({
    ownerUserId: auth.userId,
    name,
    area,
    location,
    type,
    capacity,
    contactPhone,
    contactEmail,
  });

  return jsonResponse(201, {
    success: true,
    shelter,
  });
});

export const listSheltersHandler = withHandler(async () => {
  const shelters = await listShelters();
  return jsonResponse(200, {
    success: true,
    count: shelters.length,
    shelters,
  });
});

export const getShelterHandler = withHandler(async (event) => {
  const shelterId = event.pathParameters?.shelterId;
  if (!shelterId) {
    throw new ValidationError('shelterId path parameter is required');
  }
  const [shelter, requests] = await Promise.all([
    getShelterById(shelterId),
    listShelterRequests({ shelterId }),
  ]);

  return jsonResponse(200, {
    success: true,
    shelter,
    requests,
  });
});

export const updateShelterHandler = withHandler(async (event) => {
  const auth = requireRole(event, ['Shelter', 'Admin']);
  const shelterId = event.pathParameters?.shelterId;
  if (!shelterId) {
    throw new ValidationError('shelterId path parameter is required');
  }

  const existing = await getShelterById(shelterId);
  if (auth.role !== 'Admin' && existing.ownerUserId !== auth.userId) {
    throw new ForbiddenError('You can only update your own shelter');
  }

  const body = parseJsonBody(event);
  const updates = {};
  for (const field of ['name', 'area', 'location', 'type', 'capacity', 'contactPhone', 'contactEmail']) {
    if (body[field] !== undefined) {
      updates[field] = optionalString(String(body[field]), field, 200);
    }
  }

  if (Object.keys(updates).length === 0) {
    throw new ValidationError('No valid shelter fields provided to update');
  }

  const shelter = await updateShelter(shelterId, updates);
  return jsonResponse(200, {
    success: true,
    shelter,
  });
});
