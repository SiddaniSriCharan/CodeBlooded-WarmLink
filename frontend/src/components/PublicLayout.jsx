import { Link, NavLink, useNavigate } from 'react-router-dom'
import { getDashboardPathForRole, useAuth } from '../context/authUtils'
import Snowfall from '../Snowfall'
import '../App.css'

const NAV_ITEMS = [
  { to: '/home', label: 'Home' },
  { to: '/about', label: 'About' },
  { to: '/impact', label: 'Impact' },
  { to: '/donate', label: 'Donate' },
  { to: '/volunteer', label: 'Volunteer' },
  { to: '/shelters', label: 'Shelters' },
  { to: '/inventory', label: 'Inventory' },
  { to: '/contact', label: 'Contact' },
]

export default function PublicLayout({ children }) {
  const { auth, logout } = useAuth()
  const navigate = useNavigate()

  const handleLogout = () => {
    logout()
    navigate('/home')
  }

  return (
    <div className="app">
      <Snowfall />

      <nav className="navbar">
        <Link to="/home" className="logo" style={{ textDecoration: 'none', color: '#f4f9ff' }}>
          ❄️ WarmLink
        </Link>

        <div className="nav-links">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              style={({ isActive }) =>
                isActive
                  ? { color: '#9cddff', fontWeight: 700, borderBottom: '2px solid #9cddff', paddingBottom: '4px' }
                  : undefined
              }
            >
              {item.label}
            </NavLink>
          ))}
        </div>

        <div className="nav-auth-actions">
          {auth?.user ? (
            <>
              <button
                className="login-btn"
                onClick={() => navigate(getDashboardPathForRole(auth.user.role))}
              >
                {auth.user.name} ({auth.user.role})
              </button>
              <button className="secondary-btn nav-compact-btn" onClick={handleLogout}>
                Sign Out
              </button>
            </>
          ) : (
            <>
              <Link to="/signin" className="login-btn" style={{ textDecoration: 'none' }}>
                Sign In
              </Link>
              <Link to="/register" className="primary-btn nav-compact-btn" style={{ textDecoration: 'none' }}>
                Register
              </Link>
            </>
          )}
        </div>
      </nav>

      <main style={{ position: 'relative', zIndex: 20 }}>{children}</main>

      <footer className="footer" style={{ position: 'relative', zIndex: 20, marginTop: '48px' }}>
        <div className="footer-logo">❄️ WarmLink</div>
        <div className="footer-links">
          {NAV_ITEMS.map((item) => (
            <Link key={item.to} to={item.to}>{item.label}</Link>
          ))}
        </div>
        <p style={{ color: '#8ca3bc', fontSize: '13px', margin: 0 }}>
          © {new Date().getFullYear()} WarmLink • Winter Relief & Volunteer Coordination
        </p>
      </footer>
    </div>
  )
}
