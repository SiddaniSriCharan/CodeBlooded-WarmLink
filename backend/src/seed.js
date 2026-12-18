import { createShelterRequest } from './repositories/requestRepository.js';
import { createShelter, listShelters } from './repositories/shelterRepository.js';
import { createUser, findUserByEmail } from './repositories/userRepository.js';
import { hashPassword } from './utils/auth.js';

export async function seedDatabase() {
  const existingShelters = await listShelters();
  if (existingShelters.length > 0) {
    return { seeded: false, reason: 'Database already contains shelters' };
  }

  let adminUser = await findUserByEmail(process.env.SEED_ADMIN_EMAIL || 'admin@warmlink.org');
  if (!adminUser) {
    adminUser = await createUser({
      name: 'WarmLink Coordinator',
      email: process.env.SEED_ADMIN_EMAIL || 'admin@warmlink.org',
      role: 'Admin',
      location: 'Central City',
      passwordHash: hashPassword(process.env.SEED_ADMIN_PASSWORD || 'WarmLinkAdmin2026!'),
    });
  }

  let shelterManager = await findUserByEmail('shelters@warmlink.org');
  if (!shelterManager) {
    shelterManager = await createUser({
      name: 'Shelter Network Manager',
      email: 'shelters@warmlink.org',
      role: 'Shelter',
      location: 'Central City',
      passwordHash: hashPassword(process.env.SEED_SHELTER_PASSWORD || 'WarmLinkShelter2026!'),
    });
  }

  const seedShelters = [
    {
      name: 'Community Care Centre',
      area: 'Central City',
      location: 'Central City',
      type: 'Emergency shelter',
      capacity: '120 beds • Open 24/7',
      contactPhone: '+91-22-4000-1101',
      contactEmail: 'care@warmlink.org',
      requests: [
        { itemType: 'Blankets', requestedQuantity: 40, priority: 'CRITICAL' },
        { itemType: 'Winter Jackets', requestedQuantity: 25, priority: 'HIGH' },
      ],
    },
    {
      name: 'Hope Winter Shelter',
      area: 'North District',
      location: 'North District',
      type: 'Night shelter',
      capacity: '85 beds • Night refuge',
      contactPhone: '+91-22-4000-1102',
      contactEmail: 'hope@warmlink.org',
      requests: [
        { itemType: 'Sweaters', requestedQuantity: 30, priority: 'HIGH' },
        { itemType: 'Woollen Socks', requestedQuantity: 50, priority: 'MEDIUM' },
      ],
    },
    {
      name: 'Warm Hearts Support Centre',
      area: 'South District',
      location: 'South District',
      type: 'Community support',
      capacity: '150 families supported',
      contactPhone: '+91-22-4000-1103',
      contactEmail: 'warmhearts@warmlink.org',
      requests: [
        { itemType: 'Gloves', requestedQuantity: 35, priority: 'MEDIUM' },
        { itemType: 'Blankets', requestedQuantity: 20, priority: 'HIGH' },
      ],
    },
  ];

  const createdShelters = [];
  for (const s of seedShelters) {
    const shelter = await createShelter({
      ownerUserId: shelterManager.userId,
      name: s.name,
      area: s.area,
      location: s.location,
      type: s.type,
      capacity: s.capacity,
      contactPhone: s.contactPhone,
      contactEmail: s.contactEmail,
    });
    createdShelters.push(shelter);

    for (const req of s.requests) {
      await createShelterRequest({
        shelterId: shelter.shelterId,
        shelterName: shelter.name,
        createdByUserId: shelterManager.userId,
        itemType: req.itemType,
        requestedQuantity: req.requestedQuantity,
        priority: req.priority,
        location: shelter.location,
      });
    }
  }

  return {
    seeded: true,
    sheltersCreated: createdShelters.length,
    adminEmail: adminUser.email,
  };
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('seed.js')) {
  seedDatabase()
    .then((res) => {
      console.log(JSON.stringify({ success: true, ...res }, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
