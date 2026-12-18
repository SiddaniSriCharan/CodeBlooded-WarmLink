import { listAssignments } from '../repositories/assignmentRepository.js';
import { createUser, getUserById, listUsersByRole } from '../repositories/userRepository.js';
import { hashPassword, requireAuth, requireRole, signJwt } from '../utils/auth.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../utils/errors.js';
import { jsonResponse, parseJsonBody, withHandler } from '../utils/http.js';
import { optionalString, requireNonEmptyString, validateEmail } from '../utils/validation.js';

export const registerVolunteerHandler = withHandler(async (event) => {
  const body = parseJsonBody(event);
  const name = requireNonEmptyString(body.name, 'name', 120);
  const email = validateEmail(body.email, 'email');
  const phone = requireNonEmptyString(body.phone, 'phone', 30);
  const interest = optionalString(body.interest, 'interest', 200) || 'Distribution of essentials';
  const location = optionalString(body.location, 'location', 200);

  let passwordHash = null;
  if (body.password !== undefined && body.password !== '') {
    if (typeof body.password !== 'string' || body.password.length < 6) {
      throw new ValidationError('password must be at least 6 characters long');
    }
    passwordHash = hashPassword(body.password);
  }

  const volunteer = await createUser({
    name,
    email,
    role: 'Volunteer',
    phone,
    location,
    interest,
    passwordHash,
  });

  const token = signJwt({
    userId: volunteer.userId,
    email: volunteer.email,
    role: volunteer.role,
    name: volunteer.name,
  });

  return jsonResponse(201, {
    success: true,
    volunteer,
    user: volunteer,
    token,
  });
});

export const listVolunteersHandler = withHandler(async (event) => {
  requireRole(event, ['Admin', 'Volunteer', 'Shelter']);
  const volunteers = await listUsersByRole('Volunteer');
  return jsonResponse(200, {
    success: true,
    count: volunteers.length,
    volunteers,
  });
});

export const getVolunteerAssignmentsHandler = withHandler(async (event) => {
  const auth = requireAuth(event);
  const volunteerId = event.pathParameters?.volunteerId;
  if (!volunteerId) {
    throw new ValidationError('volunteerId path parameter is required');
  }

  if (auth.role !== 'Admin' && auth.userId !== volunteerId) {
    throw new ForbiddenError('You can only view your own volunteer assignments');
  }

  const volunteer = await getUserById(volunteerId);
  if (!volunteer || volunteer.role !== 'Volunteer') {
    throw new NotFoundError(`Volunteer '${volunteerId}' not found`);
  }

  const assignments = await listAssignments({ volunteerId });
  return jsonResponse(200, {
    success: true,
    count: assignments.length,
    assignments,
  });
});
