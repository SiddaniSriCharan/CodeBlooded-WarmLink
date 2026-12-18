import { getDashboardStats, getPublicImpactStats } from '../services/dashboardService.js';
import { requireRole } from '../utils/auth.js';
import { jsonResponse, withHandler } from '../utils/http.js';

export const getDashboardStatsHandler = withHandler(async (event) => {
  requireRole(event, ['Admin']);
  const stats = await getDashboardStats();
  return jsonResponse(200, {
    success: true,
    stats,
  });
});

export const getPublicImpactHandler = withHandler(async () => {
  const impact = await getPublicImpactStats();
  return jsonResponse(200, {
    success: true,
    impact,
  });
});

export const healthHandler = withHandler(async () => {
  return jsonResponse(200, {
    success: true,
    service: 'warmlink-api',
    region: process.env.AWS_REGION || 'ap-south-1',
    status: 'healthy',
    timestamp: new Date().toISOString(),
  });
});
