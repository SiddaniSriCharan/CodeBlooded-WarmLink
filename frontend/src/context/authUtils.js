import { createContext, useContext } from 'react';

export const AUTH_STORAGE_KEY = 'warmlink_auth';

const ROLE_DASHBOARD_MAP = {
  Admin: '/dashboard/admin',
  Donor: '/dashboard/donor',
  Shelter: '/dashboard/shelter',
  Volunteer: '/dashboard/volunteer',
};

export function getDashboardPathForRole(role) {
  return ROLE_DASHBOARD_MAP[role] || '/';
}

export const AuthContext = createContext(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
