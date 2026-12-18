import { listAssignments } from '../repositories/assignmentRepository.js';
import { listDonations } from '../repositories/donationRepository.js';
import { listShelterRequests } from '../repositories/requestRepository.js';
import { listShelters } from '../repositories/shelterRepository.js';
import { listUsersByRole } from '../repositories/userRepository.js';

export async function getDashboardStats() {
  const [donations, shelters, volunteers, requests, assignments] = await Promise.all([
    listDonations(),
    listShelters(),
    listUsersByRole('Volunteer'),
    listShelterRequests(),
    listAssignments(),
  ]);

  const totalDonations = donations.length;
  const totalDonatedItems = donations.reduce((sum, d) => sum + (Number(d.quantity) || 0), 0);
  const totalShelters = shelters.length;
  const totalVolunteers = volunteers.length;

  const deliveredAssignments = assignments.filter((a) => a.status === 'DELIVERED');
  const totalDeliveredSupplies = deliveredAssignments.reduce(
    (sum, a) => sum + (Number(a.allocatedQuantity) || 0),
    0
  );

  const pendingDonations = donations.filter(
    (d) =>
      d.status === 'AVAILABLE' ||
      d.status === 'PARTIALLY_RESERVED' ||
      d.status === 'RESERVED' ||
      d.status === 'PICKED_UP'
  ).length;

  const activeAssignments = assignments.filter(
    (a) => a.status === 'AVAILABLE' || a.status === 'CLAIMED' || a.status === 'PICKED_UP'
  ).length;

  const urgentShelterRequests = requests.filter(
    (r) =>
      (r.priority === 'CRITICAL' || r.priority === 'HIGH') &&
      r.status !== 'FULFILLED' &&
      r.status !== 'CANCELLED'
  ).length;

  return {
    totalDonations,
    totalDonatedItems,
    totalShelters,
    totalVolunteers,
    totalDeliveredSupplies,
    pendingDonations,
    activeAssignments,
    urgentShelterRequests,
    breakdown: {
      donationsByStatus: countByField(donations, 'status'),
      assignmentsByStatus: countByField(assignments, 'status'),
      requestsByPriority: countByField(requests, 'priority'),
    },
    generatedAt: new Date().toISOString(),
  };
}

export async function getPublicImpactStats() {
  const stats = await getDashboardStats();
  return {
    totalDonations: stats.totalDonations,
    totalDonatedItems: stats.totalDonatedItems,
    totalShelters: stats.totalShelters,
    totalVolunteers: stats.totalVolunteers,
    totalDeliveredSupplies: stats.totalDeliveredSupplies,
    generatedAt: stats.generatedAt,
  };
}

function countByField(items, field) {
  const counts = {};
  for (const item of items) {
    const key = item[field] || 'UNKNOWN';
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}
