import { Navigate, useLocation } from 'react-router-dom';
import { getDashboardPathForRole, useAuth } from '../context/authUtils';

export default function ProtectedRoute({ allowedRoles, children }) {
  const { isAuthenticated, role, initializing, sessionExpired } = useAuth();
  const location = useLocation();

  if (initializing) {
    return (
      <div className="app auth-loading-screen">
        <div className="auth-card auth-loading-card">
          <div className="auth-spinner" aria-hidden="true" />
          <p>Verifying your WarmLink session...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <Navigate
        to={sessionExpired ? '/signin?expired=1' : '/signin'}
        replace
        state={{ from: location }}
      />
    );
  }

  if (allowedRoles && !allowedRoles.includes(role)) {
    return <Navigate to={getDashboardPathForRole(role)} replace />;
  }

  return children;
}
