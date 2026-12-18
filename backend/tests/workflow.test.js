import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';

process.env.USE_IN_MEMORY_DB = 'true';
process.env.LOG_LEVEL = 'silent';
process.env.JWT_SECRET = 'test-secret-for-automated-suite-only';

const { resetInMemoryDb } = await import('../src/db/client.js');
const { handler } = await import('../src/handlers/router.js');

async function invoke(method, path, { body, token, query } = {}) {
  const qs = query
    ? '?' + new URLSearchParams(query).toString()
    : '';
  const event = {
    version: '2.0',
    routeKey: `${method} ${path}`,
    rawPath: path,
    rawQueryString: qs.slice(1),
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    queryStringParameters: query || {},
    requestContext: {
      http: { method, path },
      requestId: 'test-req',
      stage: '$default',
    },
    body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
    isBase64Encoded: false,
  };

  const res = await handler(event);
  return {
    statusCode: res.statusCode,
    headers: res.headers,
    data: res.body ? JSON.parse(res.body) : {},
  };
}

beforeEach(() => {
  resetInMemoryDb();
});

test('Complete WarmLink end-to-end workflow and admin dashboard verification', async () => {
  // 0. Register Admin for dashboard verification & matching trigger
  const adminRes = await invoke('POST', '/users', {
    body: {
      name: 'Admin Coordinator',
      email: 'admin@warmlink.test',
      password: 'Password123!',
      role: 'Admin',
    },
  });
  assert.equal(adminRes.statusCode, 201);
  const adminToken = adminRes.data.token;

  // 1. Register a Donor
  const donorRes = await invoke('POST', '/users', {
    body: {
      name: 'Aarav Donor',
      email: 'aarav@donor.test',
      password: 'Password123!',
      role: 'Donor',
      location: 'Central City',
    },
  });
  assert.equal(donorRes.statusCode, 201);
  assert.equal(donorRes.data.user.role, 'Donor');
  const donorId = donorRes.data.user.userId;
  const donorToken = donorRes.data.token;

  // Verify GET /users/{userId}
  const getDonorRes = await invoke('GET', `/users/${donorId}`, { token: donorToken });
  assert.equal(getDonorRes.statusCode, 200);
  assert.equal(getDonorRes.data.user.email, 'aarav@donor.test');

  // 2. Create a donation of 20 blankets
  const donationRes = await invoke('POST', '/donations', {
    token: donorToken,
    body: {
      itemType: 'Blankets',
      quantity: 20,
      description: '20 clean heavy woollen blankets',
      pickupLocation: 'Central City',
    },
  });
  assert.equal(donationRes.statusCode, 201);
  const donationId = donationRes.data.donation.donationId;
  assert.equal(donationRes.data.donation.quantity, 20);
  assert.equal(donationRes.data.donation.availableQuantity, 20);
  assert.equal(donationRes.data.donation.status, 'AVAILABLE');

  // 3. Register a Shelter user and Shelter entity
  const shelterUserRes = await invoke('POST', '/users', {
    body: {
      name: 'Community Care Admin',
      email: 'care@shelter.test',
      password: 'Password123!',
      role: 'Shelter',
      location: 'Central City',
    },
  });
  assert.equal(shelterUserRes.statusCode, 201);
  const shelterToken = shelterUserRes.data.token;

  const shelterRes = await invoke('POST', '/shelters', {
    token: shelterToken,
    body: {
      name: 'Community Care Centre',
      area: 'Central City',
      type: 'Emergency shelter',
      capacity: '120 beds',
    },
  });
  assert.equal(shelterRes.statusCode, 201);
  const shelterId = shelterRes.data.shelter.shelterId;

  // 4. Create a shelter request for 15 blankets (HIGH priority)
  const requestRes = await invoke('POST', '/requests', {
    token: shelterToken,
    body: {
      shelterId,
      itemType: 'Blankets',
      requestedQuantity: 15,
      priority: 'HIGH',
      location: 'Central City',
    },
  });
  assert.equal(requestRes.statusCode, 201);
  const requestId = requestRes.data.request.requestId;
  assert.equal(requestRes.data.request.remainingQuantity, 15);
  assert.equal(requestRes.data.request.status, 'OPEN');

  // 5. Preview and generate intelligent matching result
  const previewRes = await invoke('GET', '/matches', { token: adminToken });
  assert.equal(previewRes.statusCode, 200);
  assert.equal(previewRes.data.count, 1);
  assert.equal(previewRes.data.matches[0].allocateQuantity, 15);
  assert.ok(previewRes.data.matches[0].matchScore >= 100);

  const matchRes = await invoke('POST', '/matches', { token: adminToken, body: {} });
  assert.equal(matchRes.statusCode, 201);
  assert.equal(matchRes.data.count, 1);
  const assignment = matchRes.data.assignments[0];
  assert.equal(assignment.allocatedQuantity, 15);
  assert.equal(assignment.status, 'AVAILABLE');

  // Verify donation updated to PARTIALLY_RESERVED with 5 remaining
  const updatedDon = await invoke('GET', `/donations/${donationId}`);
  assert.equal(updatedDon.statusCode, 200);
  assert.equal(updatedDon.data.donation.availableQuantity, 5);
  assert.equal(updatedDon.data.donation.reservedQuantity, 15);
  assert.equal(updatedDon.data.donation.status, 'PARTIALLY_RESERVED');

  // 6. Register a volunteer
  const volRes = await invoke('POST', '/volunteers', {
    body: {
      name: 'Priya Volunteer',
      email: 'priya@volunteer.test',
      phone: '+91-9876543210',
      interest: 'Distribution of essentials',
      password: 'Password123!',
    },
  });
  assert.equal(volRes.statusCode, 201);
  const volunteerId = volRes.data.volunteer.userId;
  const volToken = volRes.data.token;

  // 7. Claim the assignment
  const claimRes = await invoke('POST', `/assignments/${assignment.assignmentId}/claim`, {
    token: volToken,
    body: {},
  });
  assert.equal(claimRes.statusCode, 200);
  assert.equal(claimRes.data.assignment.status, 'CLAIMED');
  assert.equal(claimRes.data.assignment.volunteerId, volunteerId);

  // Verify volunteer's assignments endpoint
  const myAsgRes = await invoke('GET', `/volunteers/${volunteerId}/assignments`, {
    token: volToken,
  });
  assert.equal(myAsgRes.statusCode, 200);
  assert.equal(myAsgRes.data.count, 1);

  // 8. Update pickup status
  const pickupRes = await invoke('PATCH', `/assignments/${assignment.assignmentId}/status`, {
    token: volToken,
    body: { status: 'PICKED_UP' },
  });
  assert.equal(pickupRes.statusCode, 200);
  assert.equal(pickupRes.data.assignment.status, 'PICKED_UP');

  // 9. Update delivery status
  const deliverRes = await invoke('PATCH', `/assignments/${assignment.assignmentId}/status`, {
    token: volToken,
    body: { status: 'DELIVERED' },
  });
  assert.equal(deliverRes.statusCode, 200);
  assert.equal(deliverRes.data.assignment.status, 'DELIVERED');

  // Verify request is now FULFILLED
  const reqAfter = await invoke('GET', `/requests/${requestId}`);
  assert.equal(reqAfter.statusCode, 200);
  assert.equal(reqAfter.data.request.status, 'FULFILLED');
  assert.equal(reqAfter.data.request.deliveredQuantity, 15);

  // 10. Verify admin dashboard statistics
  const statsRes = await invoke('GET', '/dashboard/stats', { token: adminToken });
  assert.equal(statsRes.statusCode, 200);
  assert.equal(statsRes.data.stats.totalDonations, 1);
  assert.equal(statsRes.data.stats.totalShelters, 1);
  assert.equal(statsRes.data.stats.totalVolunteers, 1);
  assert.equal(statsRes.data.stats.totalDeliveredSupplies, 15);
  assert.equal(statsRes.data.stats.pendingDonations, 1); // 5 blankets still available
  assert.equal(statsRes.data.stats.activeAssignments, 0);
  assert.equal(statsRes.data.stats.urgentShelterRequests, 0); // fulfilled!
});

test('Matching prioritizes CRITICAL requests and location affinity without oversubscribing', async () => {
  const adminRes = await invoke('POST', '/users', {
    body: { name: 'Admin', email: 'admin2@warmlink.test', role: 'Admin' },
  });
  const adminToken = adminRes.data.token;

  const donorRes = await invoke('POST', '/users', {
    body: { name: 'Donor', email: 'donor2@warmlink.test', role: 'Donor' },
  });
  const donorToken = donorRes.data.token;

  const shelterUserRes = await invoke('POST', '/users', {
    body: { name: 'ShelterMgr', email: 'sh2@warmlink.test', role: 'Shelter' },
  });
  const shelterToken = shelterUserRes.data.token;

  const shNorth = (
    await invoke('POST', '/shelters', {
      token: shelterToken,
      body: { name: 'North Refuge', area: 'North District' },
    })
  ).data.shelter;

  const shSouth = (
    await invoke('POST', '/shelters', {
      token: shelterToken,
      body: { name: 'South Refuge', area: 'South District' },
    })
  ).data.shelter;

  // Donate 10 jackets in North District
  await invoke('POST', '/donations', {
    token: donorToken,
    body: { itemType: 'Winter Jackets', quantity: 10, pickupLocation: 'North District' },
  });

  // Low priority request in South created earlier, CRITICAL request in North created later
  await invoke('POST', '/requests', {
    token: shelterToken,
    body: {
      shelterId: shSouth.shelterId,
      itemType: 'Winter Jackets',
      requestedQuantity: 10,
      priority: 'LOW',
      location: 'South District',
    },
  });

  const criticalReq = (
    await invoke('POST', '/requests', {
      token: shelterToken,
      body: {
        shelterId: shNorth.shelterId,
        itemType: 'Winter Jackets',
        requestedQuantity: 8,
        priority: 'CRITICAL',
        location: 'North District',
      },
    })
  ).data.request;

  const matchRes = await invoke('POST', '/matches', { token: adminToken, body: {} });
  assert.equal(matchRes.statusCode, 201);
  // First assignment must go to CRITICAL North request (8), remaining 2 go to South request (2)
  assert.equal(matchRes.data.assignments[0].requestId, criticalReq.requestId);
  assert.equal(matchRes.data.assignments[0].allocatedQuantity, 8);
  assert.equal(matchRes.data.assignments[1].allocatedQuantity, 2);
  const totalAllocated = matchRes.data.assignments.reduce((s, a) => s + a.allocatedQuantity, 0);
  assert.equal(totalAllocated, 10);
});

test('Concurrency-safe claiming: two volunteers racing for the same assignment', async () => {
  const adminToken = (
    await invoke('POST', '/users', {
      body: { name: 'Admin', email: 'admin3@warmlink.test', role: 'Admin' },
    })
  ).data.token;
  const donorToken = (
    await invoke('POST', '/users', {
      body: { name: 'Donor', email: 'donor3@warmlink.test', role: 'Donor' },
    })
  ).data.token;
  const shelterToken = (
    await invoke('POST', '/users', {
      body: { name: 'Shelter', email: 'sh3@warmlink.test', role: 'Shelter' },
    })
  ).data.token;

  await invoke('POST', '/donations', {
    token: donorToken,
    body: { itemType: 'Sweaters', quantity: 10 },
  });
  const shelter = (
    await invoke('POST', '/shelters', {
      token: shelterToken,
      body: { name: 'Test Shelter', area: 'Central' },
    })
  ).data.shelter;
  await invoke('POST', '/requests', {
    token: shelterToken,
    body: { shelterId: shelter.shelterId, itemType: 'Sweaters', requestedQuantity: 10, priority: 'HIGH' },
  });
  const matchRes = await invoke('POST', '/matches', { token: adminToken, body: {} });
  const assignmentId = matchRes.data.assignments[0].assignmentId;

  const vol1Token = (
    await invoke('POST', '/volunteers', {
      body: { name: 'Vol One', email: 'v1@warmlink.test', phone: '9999999991' },
    })
  ).data.token;
  const vol2Token = (
    await invoke('POST', '/volunteers', {
      body: { name: 'Vol Two', email: 'v2@warmlink.test', phone: '9999999992' },
    })
  ).data.token;

  // Fire two simultaneous claims
  const [r1, r2] = await Promise.all([
    invoke('POST', `/assignments/${assignmentId}/claim`, { token: vol1Token, body: {} }),
    invoke('POST', `/assignments/${assignmentId}/claim`, { token: vol2Token, body: {} }),
  ]);

  const statuses = [r1.statusCode, r2.statusCode].sort();
  assert.deepEqual(statuses, [200, 409]);

  // Duplicate claim by the winner also fails with 409
  const winnerToken = r1.statusCode === 200 ? vol1Token : vol2Token;
  const dupRes = await invoke('POST', `/assignments/${assignmentId}/claim`, {
    token: winnerToken,
    body: {},
  });
  assert.equal(dupRes.statusCode, 409);
});

test('Validation, negative/zero quantities, over-allocation, and RBAC authorization', async () => {
  const donorRes = await invoke('POST', '/users', {
    body: { name: 'Donor', email: 'donor4@warmlink.test', password: 'Password123!', role: 'Donor' },
  });
  const donorToken = donorRes.data.token;

  const volRes = await invoke('POST', '/volunteers', {
    body: { name: 'Volunteer', email: 'vol4@warmlink.test', phone: '9999999994' },
  });
  const volToken = volRes.data.token;

  const shelterRes = await invoke('POST', '/users', {
    body: { name: 'ShelterMgr', email: 'sh4@warmlink.test', role: 'Shelter' },
  });
  const shelterToken = shelterRes.data.token;

  // Unauthenticated mutation -> 401
  const unauthDon = await invoke('POST', '/donations', {
    body: { itemType: 'Blankets', quantity: 5 },
  });
  assert.equal(unauthDon.statusCode, 401);

  // Volunteer trying to create donation -> 403
  const volDon = await invoke('POST', '/donations', {
    token: volToken,
    body: { itemType: 'Blankets', quantity: 5 },
  });
  assert.equal(volDon.statusCode, 403);

  // Donor trying to view admin dashboard -> 403
  const donorDash = await invoke('GET', '/dashboard/stats', { token: donorToken });
  assert.equal(donorDash.statusCode, 403);

  // Zero and negative quantities -> 400
  const zeroDon = await invoke('POST', '/donations', {
    token: donorToken,
    body: { itemType: 'Blankets', quantity: 0 },
  });
  assert.equal(zeroDon.statusCode, 400);

  const negDon = await invoke('POST', '/donations', {
    token: donorToken,
    body: { itemType: 'Blankets', quantity: -3 },
  });
  assert.equal(negDon.statusCode, 400);

  // Malformed JSON -> 400
  const badJson = await invoke('POST', '/donations', {
    token: donorToken,
    body: '{bad json',
  });
  assert.equal(badJson.statusCode, 400);

  // Create valid donation (10) & shelter request (15), try explicit match of 15 -> 409 Conflict
  const don = (
    await invoke('POST', '/donations', {
      token: donorToken,
      body: { itemType: 'Gloves', quantity: 10 },
    })
  ).data.donation;
  const sh = (
    await invoke('POST', '/shelters', {
      token: shelterToken,
      body: { name: 'OverAlloc Shelter', area: 'East' },
    })
  ).data.shelter;
  const req = (
    await invoke('POST', '/requests', {
      token: shelterToken,
      body: { shelterId: sh.shelterId, itemType: 'Gloves', requestedQuantity: 15 },
    })
  ).data.request;

  const overMatch = await invoke('POST', '/matches', {
    token: shelterToken,
    body: { donationId: don.donationId, requestId: req.requestId, quantity: 15 },
  });
  assert.equal(overMatch.statusCode, 409);

  // Login failure -> 401
  const badLogin = await invoke('POST', '/auth/login', {
    body: { email: 'donor4@warmlink.test', password: 'WrongPassword' },
  });
  assert.equal(badLogin.statusCode, 401);

  // Valid login -> 200
  const goodLogin = await invoke('POST', '/auth/login', {
    body: { email: 'donor4@warmlink.test', password: 'Password123!' },
  });
  assert.equal(goodLogin.statusCode, 200);
  assert.ok(goodLogin.data.token);
});

test('Contact form and guest donor endpoints work cleanly', async () => {
  const contactRes = await invoke('POST', '/contact', {
    body: { name: 'Maya', email: 'maya@example.com', message: 'Would love to help with winter drives!' },
  });
  assert.equal(contactRes.statusCode, 201);
  assert.ok(contactRes.data.contact.contactId);

  const guest1 = await invoke('POST', '/auth/guest-donor', {
    body: { name: 'Maya', email: 'maya@example.com' },
  });
  assert.equal(guest1.statusCode, 200);
  assert.equal(guest1.data.user.role, 'Donor');

  // Calling guest-donor again with same passwordless donor email succeeds cleanly
  const guest2 = await invoke('POST', '/auth/guest-donor', {
    body: { name: 'Maya', email: 'maya@example.com' },
  });
  assert.equal(guest2.statusCode, 200);
  assert.equal(guest2.data.user.userId, guest1.data.user.userId);
});

test('Concurrent matching never oversubscribes stock and status transitions are strictly guarded', async () => {
  const adminToken = (
    await invoke('POST', '/users', {
      body: { name: 'Admin', email: 'admin5@warmlink.test', role: 'Admin' },
    })
  ).data.token;
  const donorToken = (
    await invoke('POST', '/users', {
      body: { name: 'Donor', email: 'donor5@warmlink.test', role: 'Donor' },
    })
  ).data.token;
  const shelterToken = (
    await invoke('POST', '/users', {
      body: { name: 'Shelter', email: 'sh5@warmlink.test', role: 'Shelter' },
    })
  ).data.token;

  const don = (
    await invoke('POST', '/donations', {
      token: donorToken,
      body: { itemType: 'Blankets', quantity: 10, pickupLocation: 'Central' },
    })
  ).data.donation;

  const sh = (
    await invoke('POST', '/shelters', {
      token: shelterToken,
      body: { name: 'Race Shelter', area: 'Central' },
    })
  ).data.shelter;

  const req1 = (
    await invoke('POST', '/requests', {
      token: shelterToken,
      body: { shelterId: sh.shelterId, itemType: 'Blankets', requestedQuantity: 8, priority: 'HIGH' },
    })
  ).data.request;

  const req2 = (
    await invoke('POST', '/requests', {
      token: shelterToken,
      body: { shelterId: sh.shelterId, itemType: 'Blankets', requestedQuantity: 8, priority: 'MEDIUM' },
    })
  ).data.request;

  // Two concurrent explicit matches trying to take 8 each from a 10-blanket donation
  const [m1, m2] = await Promise.all([
    invoke('POST', '/matches', {
      token: adminToken,
      body: { donationId: don.donationId, requestId: req1.requestId, quantity: 8 },
    }),
    invoke('POST', '/matches', {
      token: adminToken,
      body: { donationId: don.donationId, requestId: req2.requestId, quantity: 8 },
    }),
  ]);

  assert.deepEqual([m1.statusCode, m2.statusCode].sort(), [201, 409]);

  // Cannot reduce donation quantity below already reserved (8)
  const badUpdate = await invoke('PUT', `/donations/${don.donationId}`, {
    token: donorToken,
    body: { quantity: 5 },
  });
  assert.equal(badUpdate.statusCode, 409);

  // Valid update to 12 increases availableQuantity to 4
  const goodUpdate = await invoke('PUT', `/donations/${don.donationId}`, {
    token: donorToken,
    body: { quantity: 12 },
  });
  assert.equal(goodUpdate.statusCode, 200);
  assert.equal(goodUpdate.data.donation.availableQuantity, 4);

  const assignmentId = (m1.statusCode === 201 ? m1 : m2).data.assignments[0].assignmentId;

  const vol1Token = (
    await invoke('POST', '/volunteers', {
      body: { name: 'V1', email: 'vol5a@warmlink.test', phone: '9999999901' },
    })
  ).data.token;
  const vol2Token = (
    await invoke('POST', '/volunteers', {
      body: { name: 'V2', email: 'vol5b@warmlink.test', phone: '9999999902' },
    })
  ).data.token;

  await invoke('POST', `/assignments/${assignmentId}/claim`, { token: vol1Token, body: {} });

  // Skipping PICKED_UP -> DELIVERED fails with 409
  const skipRes = await invoke('PATCH', `/assignments/${assignmentId}/status`, {
    token: vol1Token,
    body: { status: 'DELIVERED' },
  });
  assert.equal(skipRes.statusCode, 409);

  // Different volunteer trying to update status fails with 403
  const otherVolRes = await invoke('PATCH', `/assignments/${assignmentId}/status`, {
    token: vol2Token,
    body: { status: 'PICKED_UP' },
  });
  assert.equal(otherVolRes.statusCode, 403);
});
