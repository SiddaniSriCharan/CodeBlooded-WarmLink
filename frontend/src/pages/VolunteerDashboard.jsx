import { useEffect, useState } from 'react';
import { CheckCircle2, Truck } from 'lucide-react';
import toast from 'react-hot-toast';
import DashboardShell from '../components/DashboardShell';
import {
  claimAssignment,
  fetchAssignments,
  fetchVolunteerAssignments,
  updateAssignmentStatus,
} from '../api/client';
import { useAuth } from '../context/authUtils';

export default function VolunteerDashboard() {
  const { user, token } = useAuth();
  const [myRuns, setMyRuns] = useState([]);
  const [availableRuns, setAvailableRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const userId = user?.userId;

  useEffect(() => {
    if (!userId || !token) return;
    let active = true;

    async function loadRuns() {
      try {
        const [mineRes, availRes] = await Promise.all([
          fetchVolunteerAssignments(userId, token),
          fetchAssignments({ status: 'AVAILABLE' }, token),
        ]);
        if (!active) return;
        setMyRuns(mineRes.assignments || []);
        setAvailableRuns(availRes.assignments || []);
      } catch (err) {
        if (active) toast.error(err.message || 'Failed to load volunteer assignments');
      } finally {
        if (active) setLoading(false);
      }
    }

    loadRuns();
    return () => {
      active = false;
    };
  }, [userId, token, refreshKey]);

  const handleClaim = async (assignmentId) => {
    setBusyId(assignmentId);
    try {
      await claimAssignment(assignmentId, token);
      toast.success('Pickup claimed!');
      setRefreshKey((k) => k + 1);
    } catch (err) {
      toast.error(err.message || 'Unable to claim pickup');
    } finally {
      setBusyId(null);
    }
  };

  const handleAdvance = async (assignmentId, nextStatus) => {
    setBusyId(assignmentId);
    try {
      await updateAssignmentStatus(assignmentId, nextStatus, token);
      toast.success(`Delivery marked ${nextStatus.replace('_', ' ')}!`);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      toast.error(err.message || 'Unable to update status');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <DashboardShell
      title={`Volunteer Dispatch — ${user?.name || 'Volunteer'}`}
      subtitle="Claim available supply pickups and update delivery progress."
    >
      <div className="dash-two-col">
        <section className="dash-card">
          <h3>
            <Truck size={17} /> Your Claimed Runs ({myRuns.length})
          </h3>
          {loading ? (
            <p className="dash-muted">Loading your runs...</p>
          ) : myRuns.length === 0 ? (
            <p className="dash-muted">No claimed runs yet. Claim an available pickup on the right.</p>
          ) : (
            <div className="dash-list">
              {myRuns.map((run) => (
                <div className="dash-list-item" key={run.assignmentId}>
                  <div>
                    <strong>
                      {run.allocatedQuantity} {run.itemType}
                    </strong>
                    <div className="dash-meta">
                      {run.pickupLocation || 'Hub'} → {run.dropoffLocation || run.shelterName}
                    </div>
                  </div>
                  <div className="dash-item-actions">
                    <span className="dash-badge">{run.status}</span>
                    {run.status === 'CLAIMED' && (
                      <button
                        type="button"
                        className="primary-btn dash-sm-btn"
                        disabled={busyId === run.assignmentId}
                        onClick={() => handleAdvance(run.assignmentId, 'PICKED_UP')}
                      >
                        Pick Up
                      </button>
                    )}
                    {run.status === 'PICKED_UP' && (
                      <button
                        type="button"
                        className="primary-btn dash-sm-btn"
                        disabled={busyId === run.assignmentId}
                        onClick={() => handleAdvance(run.assignmentId, 'DELIVERED')}
                      >
                        <CheckCircle2 size={14} /> Deliver
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="dash-card">
          <h3>Available Pickups ({availableRuns.length})</h3>
          {loading ? (
            <p className="dash-muted">Loading pickup board...</p>
          ) : availableRuns.length === 0 ? (
            <p className="dash-muted">No open pickups available right now.</p>
          ) : (
            <div className="dash-list">
              {availableRuns.map((run) => (
                <div className="dash-list-item" key={run.assignmentId}>
                  <div>
                    <strong>
                      {run.allocatedQuantity} {run.itemType}
                    </strong>
                    <div className="dash-meta">
                      {run.pickupLocation || 'Hub'} → {run.dropoffLocation || run.shelterName}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="primary-btn dash-sm-btn"
                    disabled={busyId === run.assignmentId}
                    onClick={() => handleClaim(run.assignmentId)}
                  >
                    {busyId === run.assignmentId ? 'Claiming...' : 'Claim'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
