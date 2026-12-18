import { sanitizeItem } from '../db/keys.js';
import { createUser, findUserByEmail } from '../repositories/userRepository.js';
import { hashPassword, signJwt, verifyPassword } from '../utils/auth.js';
import { ConflictError, UnauthorizedError, ValidationError } from '../utils/errors.js';
import { jsonResponse, parseJsonBody, withHandler } from '../utils/http.js';
import { requireNonEmptyString, validateEmail } from '../utils/validation.js';

export const loginHandler = withHandler(async (event) => {
  const body = parseJsonBody(event);
  const email = validateEmail(body.email, 'email');
  const password = requireNonEmptyString(body.password, 'password', 128);

  const userRecord = await findUserByEmail(email);
  if (!userRecord || !userRecord.passwordHash || !verifyPassword(password, userRecord.passwordHash)) {
    throw new UnauthorizedError('Invalid email or password');
  }

  const user = sanitizeItem(userRecord);
  const token = signJwt({
    userId: user.userId,
    email: user.email,
    role: user.role,
    name: user.name,
  });

  return jsonResponse(200, {
    success: true,
    token,
    user,
  });
});

export const guestDonorHandler = withHandler(async (event) => {
  const body = parseJsonBody(event);
  const name = requireNonEmptyString(body.name, 'name', 120);
  const email = validateEmail(body.email, 'email');

  const existing = await findUserByEmail(email);
  let user;

  if (existing) {
    if (existing.hasPassword) {
      throw new ConflictError(
        'This email belongs to a password-protected account. Please log in to continue.'
      );
    }
    if (existing.role !== 'Donor') {
      throw new ValidationError(
        `This email is registered with role '${existing.role}'. Please log in or use a donor email.`
      );
    }
    user = sanitizeItem(existing);
  } else {
    user = await createUser({
      name,
      email,
      role: 'Donor',
      passwordHash: null,
    });
  }

  const token = signJwt({
    userId: user.userId,
    email: user.email,
    role: user.role,
    name: user.name,
  });

  return jsonResponse(200, {
    success: true,
    token,
    user,
  });
});

export { hashPassword };
