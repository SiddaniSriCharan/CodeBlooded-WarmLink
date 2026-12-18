import { NotFoundError } from '../utils/errors.js';
import { jsonResponse, mapErrorToResponse } from '../utils/http.js';
import {
  claimAssignmentHandler,
  listAssignmentsHandler,
  updateAssignmentStatusHandler,
} from './assignments.js';
import { guestDonorHandler, loginHandler } from './auth.js';
import { createContactHandler } from './contact.js';
import {
  getDashboardStatsHandler,
  getPublicImpactHandler,
  healthHandler,
} from './dashboard.js';
import {
  createDonationHandler,
  getDonationHandler,
  listDonationsHandler,
  updateDonationHandler,
} from './donations.js';
import { createMatchesHandler, previewMatchesHandler } from './matches.js';
import {
  createRequestHandler,
  getRequestHandler,
  listRequestsHandler,
} from './requests.js';
import {
  createShelterHandler,
  getShelterHandler,
  listSheltersHandler,
  updateShelterHandler,
} from './shelters.js';
import { createUserHandler, getUserHandler } from './users.js';
import {
  getVolunteerAssignmentsHandler,
  listVolunteersHandler,
  registerVolunteerHandler,
} from './volunteers.js';

const ROUTES = [
  { method: 'GET', pattern: /^\/health$/, handler: healthHandler },

  { method: 'POST', pattern: /^\/auth\/login$/, handler: loginHandler },
  { method: 'POST', pattern: /^\/auth\/guest-donor$/, handler: guestDonorHandler },

  { method: 'POST', pattern: /^\/users$/, handler: createUserHandler },
  { method: 'GET', pattern: /^\/users\/([^/]+)$/, paramNames: ['userId'], handler: getUserHandler },

  { method: 'POST', pattern: /^\/donations$/, handler: createDonationHandler },
  { method: 'GET', pattern: /^\/donations$/, handler: listDonationsHandler },
  {
    method: 'GET',
    pattern: /^\/donations\/([^/]+)$/,
    paramNames: ['donationId'],
    handler: getDonationHandler,
  },
  {
    method: 'PUT',
    pattern: /^\/donations\/([^/]+)$/,
    paramNames: ['donationId'],
    handler: updateDonationHandler,
  },

  { method: 'POST', pattern: /^\/shelters$/, handler: createShelterHandler },
  { method: 'GET', pattern: /^\/shelters$/, handler: listSheltersHandler },
  {
    method: 'GET',
    pattern: /^\/shelters\/([^/]+)$/,
    paramNames: ['shelterId'],
    handler: getShelterHandler,
  },
  {
    method: 'PUT',
    pattern: /^\/shelters\/([^/]+)$/,
    paramNames: ['shelterId'],
    handler: updateShelterHandler,
  },

  { method: 'POST', pattern: /^\/requests$/, handler: createRequestHandler },
  { method: 'GET', pattern: /^\/requests$/, handler: listRequestsHandler },
  {
    method: 'GET',
    pattern: /^\/requests\/([^/]+)$/,
    paramNames: ['requestId'],
    handler: getRequestHandler,
  },

  { method: 'GET', pattern: /^\/matches$/, handler: previewMatchesHandler },
  { method: 'POST', pattern: /^\/matches$/, handler: createMatchesHandler },

  { method: 'POST', pattern: /^\/volunteers$/, handler: registerVolunteerHandler },
  { method: 'GET', pattern: /^\/volunteers$/, handler: listVolunteersHandler },
  {
    method: 'GET',
    pattern: /^\/volunteers\/([^/]+)\/assignments$/,
    paramNames: ['volunteerId'],
    handler: getVolunteerAssignmentsHandler,
  },

  { method: 'GET', pattern: /^\/assignments$/, handler: listAssignmentsHandler },
  {
    method: 'POST',
    pattern: /^\/assignments\/([^/]+)\/claim$/,
    paramNames: ['assignmentId'],
    handler: claimAssignmentHandler,
  },
  {
    method: 'PATCH',
    pattern: /^\/assignments\/([^/]+)\/status$/,
    paramNames: ['assignmentId'],
    handler: updateAssignmentStatusHandler,
  },

  { method: 'GET', pattern: /^\/dashboard\/stats$/, handler: getDashboardStatsHandler },
  { method: 'GET', pattern: /^\/impact$/, handler: getPublicImpactHandler },
  { method: 'POST', pattern: /^\/contact$/, handler: createContactHandler },
];

export async function handler(event) {
  const method = (event?.requestContext?.http?.method || event?.httpMethod || 'GET').toUpperCase();
  let path = event?.rawPath || event?.path || '/';

  // Normalize API Gateway stage prefix if present (e.g., /prod/donations -> /donations)
  const stage = event?.requestContext?.stage;
  if (stage && stage !== '$default' && path.startsWith(`/${stage}/`)) {
    path = path.slice(stage.length + 1);
  }
  if (path.length > 1 && path.endsWith('/')) {
    path = path.slice(0, -1);
  }

  if (method === 'OPTIONS') {
    return jsonResponse(204, {});
  }

  for (const route of ROUTES) {
    if (route.method !== method) continue;
    const match = route.pattern.exec(path);
    if (!match) continue;

    const pathParameters = { ...(event.pathParameters || {}) };
    if (route.paramNames) {
      route.paramNames.forEach((name, idx) => {
        pathParameters[name] = decodeURIComponent(match[idx + 1]);
      });
    }

    return route.handler({
      ...event,
      pathParameters,
    });
  }

  const requestId = event?.requestContext?.requestId || 'local';
  return mapErrorToResponse(new NotFoundError(`Route not found: ${method} ${path}`), requestId);
}
