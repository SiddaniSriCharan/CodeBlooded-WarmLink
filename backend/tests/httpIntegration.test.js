import assert from 'node:assert/strict';
import test from 'node:test';

process.env.USE_IN_MEMORY_DB = 'true';
process.env.LOG_LEVEL = 'silent';
process.env.JWT_SECRET = 'http-integration-test-secret';

const { getDocClient, resetInMemoryDb } = await import('../src/db/client.js');
const { createLocalServer } = await import('../src/localServer.js');
const { seedDatabase } = await import('../src/seed.js');

test('Live HTTP server handles CORS, seeded shelters, frontend client flows, and full relief lifecycle', async () => {
  resetInMemoryDb();
  const seedResult = await seedDatabase();
  assert.equal(seedResult.seeded, true);
  assert.equal(seedResult.sheltersCreated, 3);

  const server = createLocalServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // CORS preflight
    const corsRes = await fetch(`${baseUrl}/donations`, { method: 'OPTIONS' });
    assert.equal(corsRes.status, 204);
    assert.equal(corsRes.headers.get('access-control-allow-origin'), '*');

    // Health check
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, 'healthy');

    // Public shelters list (used on frontend load)
    const sheltersRes = await fetch(`${baseUrl}/shelters`);
    assert.equal(sheltersRes.status, 200);
    const sheltersBody = await sheltersRes.json();
    assert.equal(sheltersBody.count, 3);
    const firstShelterId = sheltersBody.shelters[0].shelterId;

    // Shelter details + open requests (used by frontend "View Details" modal)
    const detailRes = await fetch(`${baseUrl}/shelters/${firstShelterId}`);
    assert.equal(detailRes.status, 200);
    const detailBody = await detailRes.json();
    assert.ok(detailBody.requests.length >= 1);

    // Public impact metrics (used by frontend Impact section)
    const impactRes = await fetch(`${baseUrl}/impact`);
    assert.equal(impactRes.status, 200);
    const impactBody = await impactRes.json();
    assert.equal(impactBody.impact.totalShelters, 3);

    // Guest donor session + donation (used by frontend Donation Form)
    const guestRes = await fetch(`${baseUrl}/auth/guest-donor`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Rohan', email: 'rohan@donor.org' }),
    });
    assert.equal(guestRes.status, 200);
    const guestBody = await guestRes.json();

    const donRes = await fetch(`${baseUrl}/donations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${guestBody.token}`,
      },
      body: JSON.stringify({
        name: 'Rohan',
        email: 'rohan@donor.org',
        itemType: 'Blankets',
        quantity: 20,
        pickupLocation: 'Central City',
      }),
    });
    assert.equal(donRes.status, 201);

    // Volunteer registration (used by frontend Volunteer Form)
    const volRes = await fetch(`${baseUrl}/volunteers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Ananya',
        email: 'ananya@vol.org',
        phone: '+91-9000011111',
        interest: 'Distribution of essentials',
      }),
    });
    assert.equal(volRes.status, 201);
    const volBody = await volRes.json();

    // Contact form (used by frontend Contact Form)
    const contactRes = await fetch(`${baseUrl}/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Kiran',
        email: 'kiran@example.com',
        message: 'Happy to coordinate North District collection!',
      }),
    });
    assert.equal(contactRes.status, 201);

    // Admin login (used by Login panel / Admin dashboard)
    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'admin@warmlink.org',
        password: process.env.SEED_ADMIN_PASSWORD || 'WarmLinkAdmin2026!',
      }),
    });
    assert.equal(loginRes.status, 200);
    const loginBody = await loginRes.json();
    assert.equal(loginBody.user.role, 'Admin');

    // Match, Claim, Pickup, Deliver, Verify Dashboard
    const matchRes = await fetch(`${baseUrl}/matches`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${loginBody.token}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(matchRes.status, 201);
    const matchBody = await matchRes.json();
    assert.ok(matchBody.assignments.length >= 1);
    const asgId = matchBody.assignments[0].assignmentId;

    const claimRes = await fetch(`${baseUrl}/assignments/${asgId}/claim`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${volBody.token}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(claimRes.status, 200);

    const pickupRes = await fetch(`${baseUrl}/assignments/${asgId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${volBody.token}`,
      },
      body: JSON.stringify({ status: 'PICKED_UP' }),
    });
    assert.equal(pickupRes.status, 200);

    const deliverRes = await fetch(`${baseUrl}/assignments/${asgId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${volBody.token}`,
      },
      body: JSON.stringify({ status: 'DELIVERED' }),
    });
    assert.equal(deliverRes.status, 200);

    const statsRes = await fetch(`${baseUrl}/dashboard/stats`, {
      headers: { Authorization: `Bearer ${loginBody.token}` },
    });
    assert.equal(statsRes.status, 200);
    const statsBody = await statsRes.json();
    assert.equal(statsBody.stats.totalDonations, 1);
    assert.equal(statsBody.stats.totalShelters, 3);
    assert.equal(statsBody.stats.totalVolunteers, 1);
    assert.equal(statsBody.stats.totalDeliveredSupplies, 20);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('AWS SDK v3 DynamoDBDocumentClient initializes cleanly when USE_IN_MEMORY_DB=false', () => {
  process.env.USE_IN_MEMORY_DB = 'false';
  process.env.AWS_REGION = 'ap-south-1';
  const client = getDocClient();
  assert.ok(client);
  assert.equal(typeof client.send, 'function');
  process.env.USE_IN_MEMORY_DB = 'true';
});
