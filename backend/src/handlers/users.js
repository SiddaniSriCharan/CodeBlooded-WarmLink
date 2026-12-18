import { createUser, getUserById } from '../repositories/userRepository.js';
import { hashPassword, requireAuth, signJwt } from '../utils/auth.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../utils/errors.js';
import { jsonResponse, parseJsonBody, withHandler } from '../utils/http.js';
import {
  normalizeRole,
  optionalString,
  requireNonEmptyString,
  validateEmail,
} from '../utils/validation.js';

export const createUserHandler = withHandler(async (event) => {
  const body = parseJsonBody(event);
  const name = requireNonEmptyString(body.name, 'name', 120);
  const email = validateEmail(body.email, 'email');
  const role = normalizeRole(body.role);
  const phone = optionalString(body.phone, 'phone', 30);
  const location = optionalString(body.location, 'location', 200);
  const interest = optionalString(body.interest, 'interest', 200);

  let passwordHash = null;
  if (body.password !== undefined && body.password !== '') {
    if (typeof body.password !== 'string' || body.password.length < 6) {
      throw new ValidationError('password must be at least 6 characters long');
    }
    passwordHash = hashPassword(body.password);
  }

  const user = await createUser({
    name,
    email,
    role,
    phone,
    location,
    interest,
    passwordHash,
  });

  const token = signJwt({
    userId: user.userId,
    email: user.email,
    role: user.role,
    name: user.name,
  });

  return jsonResponse(201, {
    success: true,
    user,
    token,
  });
});

export const getUserHandler = withHandler(async (event) => {
  const auth = requireAuth(event);
  const userId = event.pathParameters?.userId;
  if (!userId) {
    throw new ValidationError('userId path parameter is required');
  }

  if (auth.role !== 'Admin' && auth.userId !== userId) {
    throw new ForbiddenError('You can only view your own user profile');
  }

  const user = await getUserById(userId);
  if (!user) {
    throw new NotFoundError(`User '${userId}' not found`);
  }

  return jsonResponse(200, {
    success: true,
    user,
  });
});
