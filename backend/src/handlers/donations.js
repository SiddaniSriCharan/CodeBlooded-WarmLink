import {
  createDonation,
  getDonationById,
  listDonations,
  updateDonation,
} from '../repositories/donationRepository.js';
import { requireRole } from '../utils/auth.js';
import { ForbiddenError, ValidationError } from '../utils/errors.js';
import { jsonResponse, parseJsonBody, withHandler } from '../utils/http.js';
import {
  DONATION_STATUSES,
  normalizeItemType,
  optionalString,
  validateEnum,
  validatePositiveInt,
} from '../utils/validation.js';

export const createDonationHandler = withHandler(async (event) => {
  const auth = requireRole(event, ['Donor', 'Admin']);
  const body = parseJsonBody(event);

  const rawItem = body.itemType ?? body.item;
  const itemType = normalizeItemType(rawItem, 'itemType');
  const quantity = validatePositiveInt(body.quantity, 'quantity');
  const description = optionalString(body.description, 'description', 500);
  const pickupLocation = optionalString(body.pickupLocation ?? body.location, 'pickupLocation', 200);

  const donorId = auth.role === 'Admin' && body.donorId ? String(body.donorId) : auth.userId;
  const donorName = optionalString(body.donorName ?? body.name, 'donorName', 120) || auth.name || 'Donor';
  const donorEmail = optionalString(body.donorEmail ?? body.email, 'donorEmail', 254) || auth.email || '';

  const donation = await createDonation({
    donorId,
    donorName,
    donorEmail,
    itemType,
    quantity,
    description,
    pickupLocation,
  });

  return jsonResponse(201, {
    success: true,
    donation,
  });
});

export const listDonationsHandler = withHandler(async (event) => {
  const qs = event.queryStringParameters || {};
  const status = qs.status ? validateEnum(qs.status.toUpperCase(), DONATION_STATUSES, 'status') : undefined;
  const itemType = qs.itemType ? normalizeItemType(qs.itemType, 'itemType') : undefined;
  const donorId = qs.donorId ? String(qs.donorId) : undefined;

  const donations = await listDonations({ status, itemType, donorId });
  return jsonResponse(200, {
    success: true,
    count: donations.length,
    donations,
  });
});

export const getDonationHandler = withHandler(async (event) => {
  const donationId = event.pathParameters?.donationId;
  if (!donationId) {
    throw new ValidationError('donationId path parameter is required');
  }
  const donation = await getDonationById(donationId);
  return jsonResponse(200, {
    success: true,
    donation,
  });
});

export const updateDonationHandler = withHandler(async (event) => {
  const auth = requireRole(event, ['Donor', 'Admin']);
  const donationId = event.pathParameters?.donationId;
  if (!donationId) {
    throw new ValidationError('donationId path parameter is required');
  }

  const existing = await getDonationById(donationId);
  if (auth.role !== 'Admin' && existing.donorId !== auth.userId) {
    throw new ForbiddenError('You can only update your own donations');
  }

  const body = parseJsonBody(event);
  const updates = {};

  if (body.itemType !== undefined || body.item !== undefined) {
    updates.itemType = normalizeItemType(body.itemType ?? body.item, 'itemType');
  }
  if (body.quantity !== undefined) {
    updates.quantity = validatePositiveInt(body.quantity, 'quantity');
  }
  if (body.description !== undefined) {
    updates.description = optionalString(body.description, 'description', 500);
  }
  if (body.pickupLocation !== undefined || body.location !== undefined) {
    updates.pickupLocation = optionalString(
      body.pickupLocation ?? body.location,
      'pickupLocation',
      200
    );
  }

  if (Object.keys(updates).length === 0) {
    throw new ValidationError('No valid updatable fields provided');
  }

  const donation = await updateDonation(donationId, updates);
  return jsonResponse(200, {
    success: true,
    donation,
  });
});
