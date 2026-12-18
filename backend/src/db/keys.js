export const PRIORITY_RANK = {
  CRITICAL: '1',
  HIGH: '2',
  MEDIUM: '3',
  LOW: '4',
};

export const Keys = {
  user(userId) {
    return { PK: `USER#${userId}`, SK: 'PROFILE' };
  },
  userEmailGsi(email) {
    return { GSI1PK: `EMAIL#${email.toLowerCase()}`, GSI1SK: 'USER' };
  },
  userRoleGsi(role, createdAt, userId) {
    return { GSI2PK: `ROLE#${role}`, GSI2SK: `USER#${createdAt}#${userId}` };
  },

  donation(donationId) {
    return { PK: `DONATION#${donationId}`, SK: 'METADATA' };
  },
  donationListGsi(status, createdAt, donationId) {
    return { GSI1PK: 'DONATIONS#ALL', GSI1SK: `${status}#${createdAt}#${donationId}` };
  },
  donationDonorGsi(donorId, createdAt, donationId) {
    return { GSI2PK: `DONOR#${donorId}`, GSI2SK: `DONATION#${createdAt}#${donationId}` };
  },

  shelter(shelterId) {
    return { PK: `SHELTER#${shelterId}`, SK: 'METADATA' };
  },
  shelterListGsi(createdAt, shelterId) {
    return { GSI1PK: 'SHELTERS#ALL', GSI1SK: `${createdAt}#${shelterId}` };
  },
  shelterOwnerGsi(ownerUserId, shelterId) {
    return { GSI2PK: `OWNER#${ownerUserId}`, GSI2SK: `SHELTER#${shelterId}` };
  },

  request(requestId) {
    return { PK: `REQUEST#${requestId}`, SK: 'METADATA' };
  },
  requestListGsi(status, priority, createdAt, requestId) {
    const rank = PRIORITY_RANK[priority] || '9';
    return { GSI1PK: 'REQUESTS#ALL', GSI1SK: `${status}#${rank}#${createdAt}#${requestId}` };
  },
  requestShelterGsi(shelterId, createdAt, requestId) {
    return { GSI2PK: `SHELTER#${shelterId}`, GSI2SK: `REQUEST#${createdAt}#${requestId}` };
  },

  assignment(assignmentId) {
    return { PK: `ASSIGNMENT#${assignmentId}`, SK: 'METADATA' };
  },
  assignmentListGsi(status, createdAt, assignmentId) {
    return { GSI1PK: 'ASSIGNMENTS#ALL', GSI1SK: `${status}#${createdAt}#${assignmentId}` };
  },
  assignmentVolunteerGsi(volunteerId, createdAt, assignmentId) {
    return {
      GSI2PK: volunteerId ? `VOLUNTEER#${volunteerId}` : 'VOLUNTEER#UNASSIGNED',
      GSI2SK: `ASSIGNMENT#${createdAt}#${assignmentId}`,
    };
  },

  contact(contactId) {
    return { PK: `CONTACT#${contactId}`, SK: 'METADATA' };
  },
  contactListGsi(createdAt, contactId) {
    return { GSI1PK: 'CONTACTS#ALL', GSI1SK: `${createdAt}#${contactId}` };
  },
};

const INTERNAL_FIELDS = new Set([
  'PK',
  'SK',
  'GSI1PK',
  'GSI1SK',
  'GSI2PK',
  'GSI2SK',
  'entityType',
  'passwordHash',
]);

export function sanitizeItem(item) {
  if (!item) return null;
  const clean = {};
  for (const [k, v] of Object.entries(item)) {
    if (!INTERNAL_FIELDS.has(k)) {
      clean[k] = v;
    }
  }
  return clean;
}
