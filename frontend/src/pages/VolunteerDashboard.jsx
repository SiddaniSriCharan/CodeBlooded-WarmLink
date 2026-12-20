import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, RefreshCw, Truck } from 'lucide-react';
import toast from 'react-hot-toast';
import DashboardShell from '../components/DashboardShell';
import {
  claimAssignment,
  fetchAssignments,
  fetchVolunteerAssignments,
  updateAssignmentStatus,
} from '../api/client';
import { useAuth } from '../context/authUtils';

const STATUS_FILTERS = ['ALL', 'CLAIMED', 'PICKED_UP', 'DELIVERED'];

function formatTimestamp(ts) {
  if (!ts) return null;
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function PriorityBadge({ priority }) {
  if (!priority) return null;
  const normalized = String(priority).toUpperCase();
  const variant =
    normalized === 'CRITICAL'
      ? 'priority-critical'
      : normalized === 'HIGH'
      ? 'priority-high'
      : normalized === 'MEDIUM'
      ? 'priority-medium'
      : 'priority-low';

  return <span className={`dash-priority-badge ${variant}`}>{normalized}</span>;
}

export default function VolunteerDashboard() {
  const { user, token } = useAuth();
  const [myRuns, setMyRuns] = useState([]);
  const [availableRuns, setAvailableRuns] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const userId = user?.userId;

  useEffect(() => {
    if (!userId || !token) return;
    let active = true;

    async function loadRuns() {
      if (refreshKey > 0) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setLoadError('');

      try {
        const [mineRes, availRes] = await Promise.all([
          fetchVolunteerAssignments(userId, token),
          fetchAssignments({ status: 'AVAILABLE' }, token),
        ]);
        if (!active) return;
        setMyRuns(mineRes.assignments || []);
        setAvailableRuns(availRes.assignments || []);
      } catch (err) {
        if (!active) return;
        const msg = err.message || 'Failed to load volunteer assignments';
        setLoadError(msg);
        toast.error(msg);
      } finally {
        if (active) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    }

    loadRuns();
    return () => {
      active = false;
    };
  }, [userId, token, refreshKey]);

  const handleManualRefresh = () => {
    if (loading || refreshing || busyId !== null) return;
    setRefreshKey((k) => k + 1);
  };

  const handleClaim = async (assignmentId) => {
    if (busyId !== null) return;
    setBusyId(assignmentId);
    try {
      await claimAssignment(assignmentId, token);
      toast.success('Pickup claimed!');
      setRefreshKey((k) => k + 1);
    } catch (err) {
      if (err?.status === 409) {
        toast.error(err.message || 'This pickup was already claimed. Refreshing lists...');
      } else {
        toast.error(err.message || 'Unable to claim pickup');
      }
      // Refresh both available and assigned pickups so stale items are cleared
      setRefreshKey((k) => k + 1);
    } finally {
      setBusyId(null);
    }
  };

  const handleAdvance = async (assignmentId, nextStatus) => {
    if (busyId !== null) return;
    setBusyId(assignmentId);
    try {
      await updateAssignmentStatus(assignmentId, nextStatus, token);
      toast.success(`Delivery marked ${nextStatus.replace('_', ' ')}!`);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      toast.error(err.message || 'Unable to update status');
      if (err?.status === 409) {
        setRefreshKey((k) => k + 1);
      }
    } finally {
      setBusyId(null);
    }
  };

  const filteredMyRuns =
    statusFilter === 'ALL' ? myRuns : myRuns.filter((run) => run.status === statusFilter);

  const isBusy = busyId !== null;

  return (
    <DashboardShell
      title={`Volunteer Dispatch — ${user?.name || 'Volunteer'}`}
      subtitle="Claim available supply pickups and update delivery progress."
    >
      <div className="dash-toolbar">
        <div className="dash-filter-bar" role="group" aria-label="Filter my assigned pickups">
          {STATUS_FILTERS.map((filter) => (
            <button
              key={filter}
              type="button"
              onClick={() => setStatusFilter(filter)}
              className={`dash-filter-pill ${statusFilter === filter ? 'is-active' : ''}`}
            >
              {filter.replace('_', ' ')}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="secondary-btn dash-sm-btn"
          onClick={handleManualRefresh}
          disabled={loading || refreshing || isBusy}
        >
          <RefreshCw size={14} className={loading || refreshing ? 'dash-spin' : ''} />
          <span>{loading || refreshing ? 'Refreshing...' : 'Refresh'}</span>
        </button>
      </div>

      {loadError && (
        <div className="auth-alert auth-alert-error" role="alert">
          <AlertCircle size={16} />
          <span>{loadError}</span>
        </div>
      )}

      <div className="dash-two-col">
        <section className="dash-card">
          <h3>
            <Truck size={17} /> My Assigned Pickups ({filteredMyRuns.length})
          </h3>
          {loading ? (
            <p className="dash-muted">Loading your assigned pickups...</p>
          ) : myRuns.length === 0 ? (
            <p className="dash-muted">No claimed pickups yet. Claim an available pickup on the right.</p>
          ) : filteredMyRuns.length === 0 ? (
            <p className="dash-muted">
              No assignments with status {statusFilter.replace('_', ' ')}.
            </p>
          ) : (
            <div className="dash-list">
              {filteredMyRuns.map((run) => {
                const claimedStr = formatTimestamp(run.claimedAt);
                const pickedStr = formatTimestamp(run.pickedUpAt);
                const deliveredStr = formatTimestamp(run.deliveredAt);
                return (
                  <div className="dash-list-item" key={run.assignmentId}>
                    <div>
                      <div className="dash-item-title-row">
                        <strong>
                          {run.allocatedQuantity} {run.itemType}
                        </strong>
                        <PriorityBadge priority={run.priority} />
                      </div>
                      <div className="dash-meta">
                        {run.pickupLocation || 'Hub'} → {run.dropoffLocation || run.shelterName}
                      </div>
                      {(claimedStr || pickedStr || deliveredStr) && (
                        <div className="dash-timestamps">
                          <Clock size={11} />
                          {claimedStr && <span>Claimed: {claimedStr}</span>}
                          {pickedStr && <span>• Picked up: {pickedStr}</span>}
                          {deliveredStr && <span>• Delivered: {deliveredStr}</span>}
                        </div>
                      )}
                    </div>
                    <div className="dash-item-actions">
                      <span className="dash-badge">{run.status}</span>
                      {run.status === 'CLAIMED' && (
                        <button
                          type="button"
                          className="primary-btn dash-sm-btn"
                          disabled={isBusy}
                          onClick={() => handleAdvance(run.assignmentId, 'PICKED_UP')}
                        >
                          {busyId === run.assignmentId ? 'Updating...' : 'Pick Up'}
                        </button>
                      )}
                      {run.status === 'PICKED_UP' && (
                        <button
                          type="button"
                          className="primary-btn dash-sm-btn"
                          disabled={isBusy}
                          onClick={() => handleAdvance(run.assignmentId, 'DELIVERED')}
                        >
                          <CheckCircle2 size={14} />{' '}
                          {busyId === run.assignmentId ? 'Updating...' : 'Deliver'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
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
                    <div className="dash-item-title-row">
                      <strong>
                        {run.allocatedQuantity} {run.itemType}
                      </strong>
                      <PriorityBadge priority={run.priority} />
                    </div>
                    <div className="dash-meta">
                      {run.pickupLocation || 'Hub'} → {run.dropoffLocation || run.shelterName}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="primary-btn dash-sm-btn"
                    disabled={isBusy}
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
