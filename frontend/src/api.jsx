import { useEffect, useRef, useState } from 'react';

const API_BASE = '/api';
const USER_KEY = 'smartSocietyUser';

function authToken() {
  try {
    const raw = localStorage.getItem(USER_KEY) || sessionStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw).accessToken || '' : '';
  } catch {
    return '';
  }
}

async function request(path, options = {}) {
  const token = authToken();
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      if (body.detail) message = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail);
    } catch {
      message = `Request failed (${response.status})`;
    }
    throw new Error(message);
  }
  return response.json();
}

export const api = {
  login: (email, password) => request('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  me: () => request('/auth/me'),
  health: () => request('/health'),
  dashboard: () => request('/dashboard'),
  cameras: () => request('/cameras'),
  createCamera: (payload) => request('/cameras', { method: 'POST', body: JSON.stringify(payload) }),
  deleteCamera: (id) => request(`/cameras/${id}`, { method: 'DELETE' }),
  updateCamera: (cameraId, payload) => request(`/cameras/${cameraId}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  cameraStreamInfo: (cameraId) => request(`/cameras/${cameraId}/stream-info`),
  cameraDetectionZone: (cameraId) => request(`/cameras/${cameraId}/detection-zone`),
  updateCameraDetectionZone: (cameraId, payload) =>
    request(`/cameras/${cameraId}/detection-zone`, { method: 'PUT', body: JSON.stringify(payload) }),
  cameraSnapshotUrl: (cameraId) => `${API_BASE}/cameras/${cameraId}/snapshot`,
  cameraStreamUrl: (cameraId) => `${API_BASE}/cameras/${cameraId}/stream`,
  anprStatus: () => request('/anpr/status'),
  anprScan: (payload) => request('/anpr/scan', { method: 'POST', body: JSON.stringify(payload) }),
  throwingStatus: () => request('/throwing/status'),
  throwingScan: (payload) => request('/throwing/scan', { method: 'POST', body: JSON.stringify(payload) }),
  throwingCalibration: (cameraId) => request(`/throwing/calibration/${cameraId}`),
  updateThrowingCalibration: (cameraId, payload) =>
    request(`/throwing/calibration/${cameraId}`, { method: 'PUT', body: JSON.stringify(payload) }),
  throwingEvidenceUrl: (filename) => `${API_BASE}/throwing/evidence/${encodeURIComponent(filename)}`,
  analyticsLive: () => request('/analytics/live'),
  alerts: () => request('/alerts'),
  vehicles: (search = '', category = 'All') =>
    request(`/vehicles?search=${encodeURIComponent(search)}&category=${encodeURIComponent(category)}`),
  updateVehicle: (id, payload) => request(`/vehicles/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  incidents: () => request('/incidents'),
  incidentSummary: () => request('/incidents/summary'),
  updateIncident: (id, payload) =>
    request(`/incidents/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  cleanliness: () => request('/cleanliness'),
  reports: () => request('/reports'),
  reportSchedule: () => request('/reports/schedule'),
  updateReportSchedule: (payload) => request('/reports/schedule', { method: 'PATCH', body: JSON.stringify(payload) }),
  residents: () => request('/residents'),
  residentSummary: () => request('/residents/summary'),
  createResident: (payload) => request('/residents', { method: 'POST', body: JSON.stringify(payload) }),
  updateResident: (id, payload) => request(`/residents/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  importResidents: (payload) => request('/residents/import', { method: 'POST', body: JSON.stringify(payload) }),
  users: () => request('/users'),
  createUser: (payload) => request('/users', { method: 'POST', body: JSON.stringify(payload) }),
  updateUser: (email, payload) =>
    request(`/users/${encodeURIComponent(email)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteUser: (email) => request(`/users/${encodeURIComponent(email)}`, { method: 'DELETE' }),
  settings: () => request('/settings'),
  updateSettings: (payload) => request('/settings', { method: 'PATCH', body: JSON.stringify(payload) }),
  updateNotificationRecipients: (payload) =>
    request('/settings/notification-recipients', { method: 'PUT', body: JSON.stringify(payload) }),
  updateSmtpConfig: (payload) => request('/settings/smtp', { method: 'PATCH', body: JSON.stringify(payload) }),
  testSmtpConfig: (payload = {}) => request('/settings/smtp/test', { method: 'POST', body: JSON.stringify(payload) }),
  sendTestNotification: (payload) => request('/notifications/test-send', { method: 'POST', body: JSON.stringify(payload) }),
  sendNotification: (payload) => request('/notifications/send', { method: 'POST', body: JSON.stringify(payload) }),
  aiFeatures: () => request('/ai/features'),
  updateAiFeatures: (payload) => request('/ai/features', { method: 'PATCH', body: JSON.stringify(payload) }),
  enableAllAiFeatures: () => request('/ai/features/enable-all', { method: 'POST' }),
};

export function useApi(loader, deps = [], refreshMs = 0) {
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    const load = (showLoading = true) => {
      if (showLoading) setLoading(true);
      setError(null);
      loaderRef
        .current()
        .then((result) => {
          if (active) {
            setData(result);
            setLoading(false);
          }
        })
        .catch((err) => {
          if (active) {
            setError(err.message || 'Unable to reach the API');
            setLoading(false);
          }
        });
    };
    load();
    const timer = refreshMs > 0 ? window.setInterval(() => load(false), refreshMs) : null;
    return () => {
      active = false;
      if (timer !== null) window.clearInterval(timer);
    };
  }, [...deps, tick, refreshMs]);

  return { data, loading, error, setData, reload: () => setTick((value) => value + 1) };
}

export function ApiError({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="api-error">
      <span>Backend unavailable: {error}</span>
      {onRetry && <button className="btn btn-sm" onClick={onRetry}>Retry</button>}
    </div>
  );
}

export function Loading({ loading, children }) {
  if (!loading) return null;
  return <div className="loading-bar">Loading data from API… {children}</div>;
}
