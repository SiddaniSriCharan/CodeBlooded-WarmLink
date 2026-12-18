import { useEffect, useState } from 'react';
import { Building2, ClipboardList, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import DashboardShell from '../components/DashboardShell';
import { createShelter, createShelterRequest, fetchRequests, fetchShelters } from '../api/client';
import { useAuth } from '../context/authUtils';

const ITEM_TYPES = ['Blankets', 'Winter Jackets', 'Sweaters', 'Woollen Socks', 'Gloves', 'Scarves'];
const PRIORITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

export default function ShelterDashboard() {
  const { user, token } = useAuth();
  const [shelters, setShelters] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  const [shelterForm, setShelterForm] = useState({
    name: '',
    area: user?.location || '',
    capacity: '100 beds',
    contactPhone: user?.phone || '',
  });

  const [reqForm, setReqForm] = useState({
    shelterId: '',
    itemType: 'Blankets',
    requestedQuantity: 25,
    priority: 'HIGH',
  });

  const userId = user?.userId;

  useEffect(() => {
    let active = true;

    async function loadData() {
      try {
        const [shRes, reqRes] = await Promise.all([fetchShelters(), fetchRequests()]);
        if (!active) return;
        const allShelters = shRes.shelters || [];
        const myShelters = allShelters.filter((s) => s.ownerUserId === userId);
        const visibleShelters = myShelters.length > 0 ? myShelters : allShelters;
        setShelters(visibleShelters);
        if (visibleShelters.length > 0) {
          setReqForm((prev) => ({
            ...prev,
            shelterId: prev.shelterId || visibleShelters[0].shelterId,
          }));
        }
        setRequests(reqRes.requests || []);
      } catch (err) {
        if (active) toast.error(err.message || 'Failed to load shelter data');
      } finally {
        if (active) setLoading(false);
      }
    }

    loadData();
    return () => {
      active = false;
    };
  }, [userId, refreshKey]);

  const handleCreateShelter = async (e) => {
    e.preventDefault();
    try {
      await createShelter(shelterForm, token);
      toast.success('Shelter registered!');
      setShelterForm({ name: '', area: '', capacity: '100 beds', contactPhone: '' });
      setRefreshKey((k) => k + 1);
    } catch (err) {
      toast.error(err.message || 'Could not register shelter');
    }
  };

  const handleCreateRequest = async (e) => {
    e.preventDefault();
    try {
      await createShelterRequest(
        {
          shelterId: reqForm.shelterId,
          itemType: reqForm.itemType,
          requestedQuantity: Number(reqForm.requestedQuantity),
          priority: reqForm.priority,
        },
        token
      );
      toast.success('Supply request created!');
      setRefreshKey((k) => k + 1);
    } catch (err) {
      toast.error(err.message || 'Could not create supply request');
    }
  };

  return (
    <DashboardShell
      title={`Shelter Portal — ${user?.name || 'Manager'}`}
      subtitle="Register shelter facilities and post urgent winter supply requests."
    >
      <div className="dash-two-col">
        <form className="dash-card dash-form" onSubmit={handleCreateShelter}>
          <h3>
            <Building2 size={17} /> Register a Shelter
          </h3>
          <label>Shelter Name</label>
          <input
            required
            placeholder="Hope Winter Refuge"
            value={shelterForm.name}
            onChange={(e) => setShelterForm({ ...shelterForm, name: e.target.value })}
          />
          <label>District / Area</label>
          <input
            required
            placeholder="North District"
            value={shelterForm.area}
            onChange={(e) => setShelterForm({ ...shelterForm, area: e.target.value })}
          />
          <label>Capacity</label>
          <input
            placeholder="100 beds"
            value={shelterForm.capacity}
            onChange={(e) => setShelterForm({ ...shelterForm, capacity: e.target.value })}
          />
          <label>Contact Phone</label>
          <input
            placeholder="+91 98765 43210"
            value={shelterForm.contactPhone}
            onChange={(e) => setShelterForm({ ...shelterForm, contactPhone: e.target.value })}
          />
          <button className="primary-btn" type="submit">
            <Plus size={15} />
            <span>Save Shelter</span>
          </button>
        </form>

        <form className="dash-card dash-form" onSubmit={handleCreateRequest}>
          <h3>
            <ClipboardList size={17} /> Request Winter Supplies
          </h3>
          <label>Select Shelter</label>
          <select
            required
            value={reqForm.shelterId}
            onChange={(e) => setReqForm({ ...reqForm, shelterId: e.target.value })}
          >
            {shelters.map((s) => (
              <option key={s.shelterId} value={s.shelterId}>
                {s.name} ({s.area})
              </option>
            ))}
          </select>

          <label>Item Needed</label>
          <select
            value={reqForm.itemType}
            onChange={(e) => setReqForm({ ...reqForm, itemType: e.target.value })}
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
            value={reqForm.requestedQuantity}
            onChange={(e) => setReqForm({ ...reqForm, requestedQuantity: e.target.value })}
          />

          <label>Urgency Priority</label>
          <select
            value={reqForm.priority}
            onChange={(e) => setReqForm({ ...reqForm, priority: e.target.value })}
          >
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <button className="primary-btn" type="submit" disabled={shelters.length === 0}>
            <Plus size={15} />
            <span>Submit Request</span>
          </button>
        </form>
      </div>

      <section className="dash-card" style={{ marginTop: 22 }}>
        <h3>Active Supply Requests ({requests.length})</h3>
        {loading ? (
          <p className="dash-muted">Loading requests...</p>
        ) : (
          <div className="dash-list">
            {requests.slice(0, 10).map((r) => (
              <div className="dash-list-item" key={r.requestId}>
                <div>
                  <strong>
                    {r.shelterName} — {r.remainingQuantity ?? r.requestedQuantity} {r.itemType}
                  </strong>
                  <div className="dash-meta">
                    Location: {r.location || 'Central City'} • Status: {r.status}
                  </div>
                </div>
                <span className="dash-badge">{r.priority}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </DashboardShell>
  );
}
