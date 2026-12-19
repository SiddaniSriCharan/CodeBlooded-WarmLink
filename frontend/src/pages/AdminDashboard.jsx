import { useEffect, useState } from 'react';
import { ShieldCheck, Zap } from 'lucide-react';
import toast from 'react-hot-toast';
import DashboardShell from '../components/DashboardShell';
import { commitMatch, fetchAdminDashboardStats, previewMatches } from '../api/client';
import { useAuth } from '../context/authUtils';

export default function AdminDashboard() {
  const { user, token } = useAuth();
  const [stats, setStats] = useState(null);
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [runningAuto, setRunningAuto] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (!token) return;
    let active = true;

    async function loadAdmin() {
      try {
        const [statsRes, matchRes] = await Promise.all([
          fetchAdminDashboardStats(token),
          previewMatches(token),
        ]);
        if (!active) return;
        setStats(statsRes.stats || null);
        setMatches(matchRes.matches || []);
      } catch (err) {
        if (active) toast.error(err.message || 'Failed to load admin metrics');
      } finally {
        if (active) setLoading(false);
      }
    }

    loadAdmin();
    return () => {
      active = false;
    };
  }, [token, refreshKey]);

  const handleAutoMatch = async () => {
    setRunningAuto(true);
    try {
      const res = await commitMatch({}, token);
      toast.success(`Created ${res.count || 0} volunteer assignments!`);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      toast.error(err.message || 'Auto-match failed');
    } finally {
      setRunningAuto(false);
    }
  };

  return (
    <DashboardShell
      title={`Coordinator Console — ${user?.name || 'Admin'}`}
      subtitle="Monitor live platform metrics and run rule-based donation-to-shelter matching."
    >
      <div className="dash-kpi-grid">
        <div className="dash-card">
          <div className="dash-kpi-label">Total Donations</div>
          <div className="dash-kpi-value">{stats ? stats.totalDonations : '—'}</div>
        </div>
        <div className="dash-card">
          <div className="dash-kpi-label">Partner Shelters</div>
          <div className="dash-kpi-value">{stats ? stats.totalShelters : '—'}</div>
        </div>
        <div className="dash-card">
          <div className="dash-kpi-label">Volunteers</div>
          <div className="dash-kpi-value">{stats ? stats.totalVolunteers : '—'}</div>
        </div>
        <div className="dash-card">
          <div className="dash-kpi-label">Delivered Units</div>
          <div className="dash-kpi-value">{stats ? stats.totalDeliveredSupplies : '—'}</div>
        </div>
      </div>

      <section className="dash-card" style={{ marginTop: 22 }}>
        <div className="dash-section-head">
          <h3>
            <ShieldCheck size={17} /> Proposed Smart Matches ({matches.length})
          </h3>
          <button
            type="button"
            className="primary-btn dash-sm-btn"
            disabled={runningAuto || matches.length === 0}
            onClick={handleAutoMatch}
          >
            <Zap size={14} />
            <span>{runningAuto ? 'Matching...' : 'Auto-Match All'}</span>
          </button>
        </div>

        {loading ? (
          <p className="dash-muted">Loading matches...</p>
        ) : matches.length === 0 ? (
          <p className="dash-muted">No pending unmatched pairs right now.</p>
        ) : (
          <div className="dash-list">
            {matches.map((m) => (
              <div className="dash-list-item" key={`${m.donationId}-${m.requestId}`}>
                <div>
                  <strong>
                    {m.allocatedQuantity ?? 0} {m.itemType || 'Items'} → {m.shelterName || 'Shelter'}
                  </strong>
                  <div className="dash-meta">
                    {m.pickupLocation || 'Donor location'} → {m.dropoffLocation || 'Shelter location'} • Score:{' '}
                    {m.score ?? '—'}
                  </div>
                </div>
                <span className="dash-badge">{m.priority}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </DashboardShell>
  );
}
