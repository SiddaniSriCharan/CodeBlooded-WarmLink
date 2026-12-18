import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  AlertCircle,
  Building2,
  Eye,
  EyeOff,
  Heart,
  Lock,
  Mail,
  MapPin,
  Phone,
  Truck,
  User,
  UserPlus,
} from 'lucide-react';
import toast from 'react-hot-toast';
import Snowfall from '../Snowfall';
import { getDashboardPathForRole, useAuth } from '../context/authUtils';

const REGISTER_ROLES = [
  {
    value: 'Donor',
    label: 'Donor',
    desc: 'Pledge blankets, jackets, and winter essentials',
    icon: Heart,
  },
  {
    value: 'Shelter',
    label: 'Shelter',
    desc: 'Register your shelter and request urgent supplies',
    icon: Building2,
  },
  {
    value: 'Volunteer',
    label: 'Volunteer',
    desc: 'Claim pickups and deliver warmth to shelters',
    icon: Truck,
  },
];

export default function RegisterPage() {
  const { isAuthenticated, role: activeRole, register } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
    role: 'Donor',
    phone: '',
    location: '',
    interest: 'Distribution of essentials',
  });

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (isAuthenticated) {
    return <Navigate to={getDashboardPathForRole(activeRole)} replace />;
  }

  const updateField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const validate = () => {
    const trimmedName = form.name.trim();
    const trimmedEmail = form.email.trim();

    if (trimmedName.length < 2) {
      return 'Please enter your full name (at least 2 characters).';
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return 'Please enter a valid email address.';
    }
    if (form.password.length < 6) {
      return 'Password must be at least 6 characters long.';
    }
    if (form.password !== form.confirmPassword) {
      return 'Passwords do not match.';
    }
    if (form.role === 'Volunteer' && !form.phone.trim()) {
      return 'Phone number is required for Volunteer registration.';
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
      const createdUser = await register({
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
        role: form.role,
        phone: form.phone.trim() || undefined,
        location: form.location.trim() || undefined,
        interest: form.role === 'Volunteer' ? form.interest.trim() : undefined,
      });

      toast.success(`Account created! Welcome to WarmLink, ${createdUser.name}.`);
      navigate(getDashboardPathForRole(createdUser.role), { replace: true });
    } catch (err) {
      const msg =
        err?.status === 409
          ? err.message || 'An account with this email already exists.'
          : err?.message || 'Registration failed. Please try again.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="app auth-page">
      <Snowfall />

      <div className="auth-shell auth-shell-wide">
        <div className="auth-topbar">
          <Link to="/" className="auth-back-link">
            <ArrowLeft size={16} />
            <span>Back to Home</span>
          </Link>
          <div className="logo">❄️ WarmLink</div>
        </div>

        <div className="auth-card">
          <div className="auth-card-header">
            <span className="eyebrow">JOIN THE NETWORK</span>
            <h1>Create Your WarmLink Account</h1>
            <p>Choose how you want to help make winter warmer for everyone.</p>
          </div>

          {error && (
            <div className="auth-alert auth-alert-error" role="alert">
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="auth-form" noValidate>
            <div className="auth-field">
              <label>Select Your Role</label>
              <div className="auth-role-grid">
                {REGISTER_ROLES.map((item) => {
                  const Icon = item.icon;
                  const selected = form.role === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => updateField('role', item.value)}
                      className={`auth-role-option ${selected ? 'is-selected' : ''}`}
                    >
                      <div className="auth-role-title">
                        <Icon size={16} />
                        <span>{item.label}</span>
                      </div>
                      <p>{item.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="auth-grid-2">
              <div className="auth-field">
                <label htmlFor="reg-name">Full Name</label>
                <div className="auth-input-wrap">
                  <User size={16} className="auth-input-icon" />
                  <input
                    id="reg-name"
                    type="text"
                    autoComplete="name"
                    required
                    value={form.name}
                    onChange={(e) => updateField('name', e.target.value)}
                    placeholder="Enter your full name"
                  />
                </div>
              </div>

              <div className="auth-field">
                <label htmlFor="reg-email">Email Address</label>
                <div className="auth-input-wrap">
                  <Mail size={16} className="auth-input-icon" />
                  <input
                    id="reg-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={form.email}
                    onChange={(e) => updateField('email', e.target.value)}
                    placeholder="you@example.com"
                  />
                </div>
              </div>
            </div>

            <div className="auth-grid-2">
              <div className="auth-field">
                <label htmlFor="reg-password">Password</label>
                <div className="auth-input-wrap">
                  <Lock size={16} className="auth-input-icon" />
                  <input
                    id="reg-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={form.password}
                    onChange={(e) => updateField('password', e.target.value)}
                    placeholder="At least 6 characters"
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

              <div className="auth-field">
                <label htmlFor="reg-confirm-password">Confirm Password</label>
                <div className="auth-input-wrap">
                  <Lock size={16} className="auth-input-icon" />
                  <input
                    id="reg-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={form.confirmPassword}
                    onChange={(e) => updateField('confirmPassword', e.target.value)}
                    placeholder="Re-enter password"
                    className="has-toggle"
                  />
                  <button
                    type="button"
                    className="auth-eye-btn"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  >
                    {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
            </div>

            <div className="auth-grid-2">
              <div className="auth-field">
                <label htmlFor="reg-phone">
                  Phone Number {form.role === 'Volunteer' ? '(Required)' : '(Optional)'}
                </label>
                <div className="auth-input-wrap">
                  <Phone size={16} className="auth-input-icon" />
                  <input
                    id="reg-phone"
                    type="tel"
                    required={form.role === 'Volunteer'}
                    value={form.phone}
                    onChange={(e) => updateField('phone', e.target.value)}
                    placeholder="+91 98765 43210"
                  />
                </div>
              </div>

              <div className="auth-field">
                <label htmlFor="reg-location">Area / Location (Optional)</label>
                <div className="auth-input-wrap">
                  <MapPin size={16} className="auth-input-icon" />
                  <input
                    id="reg-location"
                    type="text"
                    value={form.location}
                    onChange={(e) => updateField('location', e.target.value)}
                    placeholder="Central City"
                  />
                </div>
              </div>
            </div>

            {form.role === 'Volunteer' && (
              <div className="auth-field">
                <label htmlFor="reg-interest">Volunteer Focus</label>
                <select
                  id="reg-interest"
                  value={form.interest}
                  onChange={(e) => updateField('interest', e.target.value)}
                >
                  <option value="Distribution of essentials">Distribution of essentials</option>
                  <option value="Emergency pickup & delivery">Emergency pickup & delivery</option>
                  <option value="Shelter support">Shelter support</option>
                  <option value="Community outreach">Community outreach</option>
                </select>
              </div>
            )}

            <button className="primary-btn auth-submit-btn" type="submit" disabled={loading}>
              <UserPlus size={16} />
              <span>{loading ? 'Creating Account...' : `Register as ${form.role}`}</span>
            </button>
          </form>

          <div className="auth-footer-link">
            <span>Already have a WarmLink account?</span>{' '}
            <Link to="/signin">Sign In</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
