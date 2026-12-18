import { useEffect, useState } from 'react';
import { Heart, MapPin, Package, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import DashboardShell from '../components/DashboardShell';
import { createDonation, fetchDonations } from '../api/client';
import { useAuth } from '../context/authUtils';

const ITEM_TYPES = [
  'Blankets',
  'Winter Jackets',
  'Sweaters',
  'Woollen Socks',
  'Gloves',
  'Scarves',
  'Sleeping Bags',
  'Portable Heaters',
];

export default function DonorDashboard() {
  const { user, token } = useAuth();
  const [donations, setDonations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const [form, setForm] = useState({
    itemType: 'Blankets',
    quantity: 5,
    pickupLocation: user?.location || '',
    description: '',
  });

  const userId = user?.userId;

  useEffect(() => {
    if (!userId) return;
    let active = true;

    async function loadDonations() {
      try {
        const res = await fetchDonations({ donorId: userId }, token);
        if (active) setDonations(res.donations || []);
      } catch (err) {
        if (active) toast.error(err.message || 'Failed to load your donations');
      } finally {
        if (active) setLoading(false);
      }
    }

    loadDonations();
    return () => {
      active = false;
    };
  }, [userId, token, refreshKey]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await createDonation(
        {
          name: user.name,
          email: user.email,
          itemType: form.itemType,
          quantity: Number(form.quantity),
          pickupLocation: form.pickupLocation,
          description: form.description,
        },
        token
      );
      toast.success('Donation recorded!');
      setForm((prev) => ({ ...prev, quantity: 5, description: '' }));
      setRefreshKey((k) => k + 1);
    } catch (err) {
      toast.error(err.message || 'Failed to create donation');
    } finally {
      setSubmitting(false);
    }
  };

  const totalUnits = donations.reduce((sum, d) => sum + (Number(d.quantity) || 0), 0);

  return (
    <DashboardShell
      title={`Welcome, ${user?.name || 'Donor'}`}
      subtitle="Log winter supply donations and track their fulfillment status."
    >
      <div className="dash-kpi-grid">
        <div className="dash-card">
          <div className="dash-kpi-label">Total Pledges</div>
          <div className="dash-kpi-value">{donations.length}</div>
        </div>
        <div className="dash-card">
          <div className="dash-kpi-label">Total Units Pledged</div>
          <div className="dash-kpi-value">{totalUnits}</div>
        </div>
        <div className="dash-card">
          <div className="dash-kpi-label">Account Email</div>
          <div className="dash-kpi-sub">{user?.email}</div>
        </div>
      </div>

      <div className="dash-two-col">
        <form className="dash-card dash-form" onSubmit={handleCreate}>
          <h3>
            <Plus size={17} /> Log New Donation
          </h3>
          <label>Item Type</label>
          <select
            value={form.itemType}
            onChange={(e) => setForm({ ...form, itemType: e.target.value })}
          >
            {ITEM_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <label>Quantity</label>
          <input
            type="number"
            min="1"
            required
            value={form.quantity}
            onChange={(e) => setForm({ ...form, quantity: e.target.value })}
          />

          <label>Pickup Location</label>
          <input
            type="text"
            placeholder="e.g. Central City"
            value={form.pickupLocation}
            onChange={(e) => setForm({ ...form, pickupLocation: e.target.value })}
          />

          <label>Notes (Optional)</label>
          <textarea
            rows="2"
            placeholder="Condition or pickup instructions..."
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />

          <button className="primary-btn" type="submit" disabled={submitting}>
            <Heart size={15} />
            <span>{submitting ? 'Submitting...' : 'Submit Donation'}</span>
          </button>
        </form>

        <section className="dash-card">
          <h3>
            <Package size={17} /> Your Donations
          </h3>
          {loading ? (
            <p className="dash-muted">Loading your donations...</p>
          ) : donations.length === 0 ? (
            <p className="dash-muted">No donations yet. Use the form to log your first pledge.</p>
          ) : (
            <div className="dash-list">
              {donations.map((d) => (
                <div className="dash-list-item" key={d.donationId}>
                  <div>
                    <strong>
                      {d.itemType} — {d.quantity} units
                    </strong>
                    <div className="dash-meta">
                      <MapPin size={12} /> {d.pickupLocation || 'Central Hub'} • Available:{' '}
                      {d.availableQuantity ?? d.quantity}
                    </div>
                  </div>
                  <span className="dash-badge">{d.status}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
