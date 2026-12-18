import { ValidationError } from './errors.js';

export const USER_ROLES = ['Donor', 'Shelter', 'Volunteer', 'Admin'];

export const DONATION_STATUSES = [
  'AVAILABLE',
  'PARTIALLY_RESERVED',
  'RESERVED',
  'PICKED_UP',
  'DELIVERED',
];

export const REQUEST_PRIORITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

export const REQUEST_STATUSES = [
  'OPEN',
  'PARTIALLY_MATCHED',
  'MATCHED',
  'FULFILLED',
  'CANCELLED',
];

export const ASSIGNMENT_STATUSES = [
  'AVAILABLE',
  'CLAIMED',
  'PICKED_UP',
  'DELIVERED',
  'CANCELLED',
];

const ITEM_ALIASES = {
  blanket: 'Blankets',
  blankets: 'Blankets',
  jacket: 'Winter Jackets',
  jackets: 'Winter Jackets',
  'winter jacket': 'Winter Jackets',
  'winter jackets': 'Winter Jackets',
  coat: 'Winter Jackets',
  coats: 'Winter Jackets',
  sweater: 'Sweaters',
  sweaters: 'Sweaters',
  'woollen sock': 'Woollen Socks',
  'woollen socks': 'Woollen Socks',
  'woolen socks': 'Woollen Socks',
  socks: 'Woollen Socks',
  glove: 'Gloves',
  gloves: 'Gloves',
  scarf: 'Scarves',
  scarves: 'Scarves',
  heater: 'Portable Heaters',
  heaters: 'Portable Heaters',
  'sleeping bag': 'Sleeping Bags',
  'sleeping bags': 'Sleeping Bags',
};

export function requireNonEmptyString(value, fieldName, maxLength = 200) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ValidationError(`${fieldName} is required and must be a non-empty string`);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new ValidationError(`${fieldName} must be at most ${maxLength} characters`);
  }
  return trimmed;
}

export function optionalString(value, fieldName, maxLength = 500) {
  if (value === undefined || value === null || value === '') {
    return '';
  }
  if (typeof value !== 'string') {
    throw new ValidationError(`${fieldName} must be a string`);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new ValidationError(`${fieldName} must be at most ${maxLength} characters`);
  }
  return trimmed;
}

export function validateEmail(value, fieldName = 'email') {
  const email = requireNonEmptyString(value, fieldName, 254).toLowerCase();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    throw new ValidationError(`${fieldName} must be a valid email address`);
  }
  return email;
}

export function validatePositiveInt(value, fieldName = 'quantity', max = 100000) {
  const num = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof num !== 'number' || !Number.isFinite(num) || !Number.isInteger(num) || num <= 0) {
    throw new ValidationError(`${fieldName} must be a positive integer greater than 0`);
  }
  if (num > max) {
    throw new ValidationError(`${fieldName} cannot exceed ${max}`);
  }
  return num;
}

export function normalizeRole(value) {
  const raw = requireNonEmptyString(value, 'role', 40).toLowerCase();
  const matched = USER_ROLES.find((r) => r.toLowerCase() === raw);
  if (!matched) {
    throw new ValidationError(`role must be one of: ${USER_ROLES.join(', ')}`);
  }
  return matched;
}

export function normalizePriority(value = 'MEDIUM') {
  const raw = requireNonEmptyString(String(value), 'priority', 20).toUpperCase();
  if (!REQUEST_PRIORITIES.includes(raw)) {
    throw new ValidationError(`priority must be one of: ${REQUEST_PRIORITIES.join(', ')}`);
  }
  return raw;
}

export function normalizeItemType(value, fieldName = 'itemType') {
  const raw = requireNonEmptyString(value, fieldName, 100);
  const key = raw.toLowerCase().replace(/\s+/g, ' ');
  return ITEM_ALIASES[key] || raw;
}

export function validateEnum(value, allowed, fieldName) {
  if (!allowed.includes(value)) {
    throw new ValidationError(`${fieldName} must be one of: ${allowed.join(', ')}`);
  }
  return value;
}
