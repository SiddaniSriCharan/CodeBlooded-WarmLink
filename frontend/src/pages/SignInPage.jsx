import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, Lock, LogIn, Mail, AlertCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import Snowfall from '../Snowfall';
import { getDashboardPathForRole, useAuth } from '../context/authUtils';

export default function SignInPage() {
  const { isAuthenticated, role, login, sessionExpired, clearSessionExpired } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const isExpiredRedirect = searchParams.get('expired') === '1' || sessionExpired;

  useEffect(() => {
    return () => {
      clearSessionExpired();
    };
  }, [clearSessionExpired]);

  if (isAuthenticated) {
    const target = location.state?.from?.pathname || getDashboardPathForRole(role);
    return <Navigate to={target} replace />;
  }

  const validate = () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return 'Please enter a valid email address.';
    }
    if (!password) {
      return 'Please enter your password.';
    }
    return '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setError('');
    setLoading(true);
    try {
      const user = await login({
        email: email.trim().toLowerCase(),
        password,
        rememberMe,
      });
      toast.success(`Welcome back, ${user.name}!`);
      const destination = getDashboardPathForRole(user.role);
      navigate(destination, { replace: true });
    } catch (err) {
      const msg = err?.message || 'Unable to sign in. Please check your credentials.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="app auth-page">
      <Snowfall />

      <div className="auth-shell">
        <div className="auth-topbar">
          <Link to="/" className="auth-back-link">
            <ArrowLeft size={16} />
            <span>Back to Home</span>
          </Link>
          <div className="logo">❄️ WarmLink</div>
        </div>

        <div className="auth-card">
          <div className="auth-card-header">
            <span className="eyebrow">WELCOME BACK</span>
            <h1>Sign In to WarmLink</h1>
            <p>Access your personalized donor, shelter, volunteer, or coordinator dashboard.</p>
          </div>

          {isExpiredRedirect && !error && (
            <div className="auth-alert auth-alert-warning" role="alert">
              <AlertCircle size={16} />
              <span>Your session has expired. Please sign in again to continue.</span>
            </div>
          )}

          {error && (
            <div className="auth-alert auth-alert-error" role="alert">
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="auth-form" noValidate>
            <div className="auth-field">
              <label htmlFor="signin-email">Email Address</label>
              <div className="auth-input-wrap">
                <Mail size={16} className="auth-input-icon" />
                <input
                  id="signin-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </div>
            </div>

            <div className="auth-field">
              <label htmlFor="signin-password">Password</label>
              <div className="auth-input-wrap">
                <Lock size={16} className="auth-input-icon" />
                <input
                  id="signin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="has-toggle"
                />
                <button
                  type="button"
                  className="auth-eye-btn"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div className="auth-options-row">
              <label className="auth-checkbox-label">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                />
                <span>Remember me</span>
              </label>
            </div>

            <button className="primary-btn auth-submit-btn" type="submit" disabled={loading}>
              <LogIn size={16} />
              <span>{loading ? 'Signing In...' : 'Sign In'}</span>
            </button>
          </form>

          <div className="auth-footer-link">
            <span>New to WarmLink?</span>{' '}
            <Link to="/register">Create an account</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
