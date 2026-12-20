const DEFAULT_API_BASE_URL = 'http://127.0.0.1:4000';

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL
).replace(/\/+$/, '');

let onUnauthorizedCallback = null;

export function setUnauthorizedHandler(fn) {
  onUnauthorizedCallback = fn;
}

async function apiRequest(path, { method = 'GET', body, token } = {}) {
  const headers = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new Error(
      `Unable to reach WarmLink API at ${API_BASE_URL}. Please ensure the backend server is running.`
    );
  }

  let data;
  try {
    data = await response.json();
  } catch {
    data = {};
  }

  if (!response.ok) {
    if (response.status === 401 && token && onUnauthorizedCallback) {
      onUnauthorizedCallback();
    }
    const message =
      data?.error?.message || data?.message || `Request failed with status ${response.status}`;
    const err = new Error(message);
    err.status = response.status;
    err.code = data?.error?.code;
    throw err;
  }

  return data;
}

export function loginUser({ email, password }) {
  return apiRequest('/auth/login', {
    method: 'POST',
    body: { email, password },
  });
}

export function registerAccount({ name, email, password, role, phone, location, interest }) {
  return apiRequest('/users', {
    method: 'POST',
    body: {
      name,
      email,
      password,
      role,
      ...(phone ? { phone } : {}),
      ...(location ? { location } : {}),
      ...(interest ? { interest } : {}),
    },
  });
}

export function fetchUserProfile(userId, token) {
  return apiRequest(`/users/${encodeURIComponent(userId)}`, { token });
}

export function getGuestDonorSession({ name, email }) {
  return apiRequest('/auth/guest-donor', {
    method: 'POST',
    body: { name, email },
  });
}

export function createDonation(
  { name, email, itemType, quantity, description, pickupLocation },
  token
) {
  return apiRequest('/donations', {
    method: 'POST',
    token,
    body: {
      name,
      email,
      itemType,
      quantity: Number(quantity),
      description,
      pickupLocation,
    },
  });
}

export function fetchDonations(params = {}, token) {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== '')
  ).toString();
  return apiRequest(`/donations${qs ? `?${qs}` : ''}`, { token });
}

export function registerVolunteer({ name, email, phone, interest, location, password }) {
  return apiRequest('/volunteers', {
    method: 'POST',
    body: {
      name,
      email,
      phone,
      interest,
      ...(location ? { location } : {}),
      ...(password ? { password } : {}),
    },
  });
}

export function fetchShelters() {
  return apiRequest('/shelters');
}

export function fetchShelterDetails(shelterId) {
  return apiRequest(`/shelters/${encodeURIComponent(shelterId)}`);
}

export function createShelter(payload, token) {
  return apiRequest('/shelters', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function fetchRequests(params = {}) {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== '')
  ).toString();
  return apiRequest(`/requests${qs ? `?${qs}` : ''}`);
}

export function createShelterRequest(payload, token) {
  return apiRequest('/requests', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function previewMatches(token) {
  return apiRequest('/matches?includeAssignments=true', { token });
}

export function commitMatch(payload, token) {
  return apiRequest('/matches', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function fetchAssignments(params = {}, token) {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== '')
  ).toString();
  return apiRequest(`/assignments${qs ? `?${qs}` : ''}`, { token });
}

export function fetchVolunteerAssignments(volunteerId, token) {
  return apiRequest(`/volunteers/${encodeURIComponent(volunteerId)}/assignments`, { token });
}

export function claimAssignment(assignmentId, token) {
  return apiRequest(`/assignments/${encodeURIComponent(assignmentId)}/claim`, {
    method: 'POST',
    token,
    body: {},
  });
}

export function updateAssignmentStatus(assignmentId, status, token) {
  return apiRequest(`/assignments/${encodeURIComponent(assignmentId)}/status`, {
    method: 'PATCH',
    token,
    body: { status },
  });
}

export function fetchAdminDashboardStats(token) {
  return apiRequest('/dashboard/stats', { token });
}

export function fetchPublicImpact() {
  return apiRequest('/impact');
}

export function sendContactMessage({ name, email, message }) {
  return apiRequest('/contact', {
    method: 'POST',
    body: { name, email, message },
  });
}

export function cancelDonation(donationId, token) {
  return apiRequest(`/donations/${encodeURIComponent(donationId)}/cancel`, {
    method: 'POST',
    body: {},
    token,
  })
}

export function fetchInventorySummary(params = {}, token) {
  const qs = new URLSearchParams()
  if (params.category) qs.set('category', params.category)
  if (params.location) qs.set('location', params.location)
  if (params.status) qs.set('status', params.status)
  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  return apiRequest(`/inventory/summary${suffix}`, { token })
}

export function fetchCollectionPointsInventory(params = {}, token) {
  const qs = new URLSearchParams()
  if (params.category) qs.set('category', params.category)
  if (params.location) qs.set('location', params.location)
  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  return apiRequest(`/inventory/collection-points${suffix}`, { token })
}
