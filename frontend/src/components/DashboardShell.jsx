import { Link, useNavigate } from 'react-router-dom';
import { Home, LogOut, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import Snowfall from '../Snowfall';
import { useAuth } from '../context/authUtils';

export default function DashboardShell({ title, subtitle, children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    toast.success('Signed out of WarmLink.');
    navigate('/signin', { replace: true });
  };

  return (
    <div className="app dashboard-page">
      <Snowfall />

      <nav className="navbar">
        <Link to="/" className="logo" style={{ textDecoration: 'none', color: 'inherit' }}>
          ❄️ WarmLink
        </Link>

        <div className="dash-nav-actions">
          <Link to="/" className="secondary-btn dash-nav-btn">
            <Home size={15} />
            <span>Home</span>
          </Link>
          <span className="dash-user-pill">
            <ShieldCheck size={14} />
            <span>
              {user?.name} ({user?.role})
            </span>
          </span>
          <button type="button" className="login-btn dash-nav-btn" onClick={handleLogout}>
            <LogOut size={15} />
            <span>Sign Out</span>
          </button>
        </div>
      </nav>

      <main className="dash-main">
        <header className="dash-header">
          <span className="eyebrow">{user?.role?.toUpperCase()} DASHBOARD</span>
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </header>

        {children}
      </main>
    </div>
  );
}
