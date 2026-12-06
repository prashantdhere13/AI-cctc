import { useEffect, useState } from 'react';
import { ApiError, api, Loading, useApi } from '../api.jsx';
import StreamPlayer from '../components/StreamPlayer.jsx';
import { Badge, Card, KpiCard, toneForStatus } from '../components/UI.jsx';

export default function Incidents({ notify }) {
  const { data, loading, error, reload, setData } = useApi(() => Promise.all([api.incidents(), api.incidentSummary()]));
  const [selectedId, setSelectedId] = useState('INC-024');
  const [query, setQuery] = useState('');
  const [evidenceOpen, setEvidenceOpen] = useState(false);

  const incidents = data?.[0] || [];
  const summary = data?.[1] || {};
  const selected = incidents.find((item) => item.id === selectedId) || incidents[0] || {};
  const filtered = incidents.filter((item) =>
    `${item.id} ${item.type} ${item.location} ${item.status}`.toLowerCase().includes(query.toLowerCase()),
  );
  const evidenceCamera = selected.type?.toLowerCase().includes('garbage') || selected.type?.toLowerCase().includes('litter')
    ? { id: 3, name: 'Tower B Exterior 07' }
    : { id: 1, name: 'Entrance 01' };

  useEffect(() => {
    if (!evidenceOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setEvidenceOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [evidenceOpen]);

  const exportReport = () => {
    const rows = filtered.length ? filtered : incidents;
    if (!rows.length) {
      notify('No incidents to export');
      return;
    }
    const escapeCell = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const lines = [
      ['Sheetal Dharmaraj Incident Report'],
      ['Generated', new Date().toLocaleString()],
      ['Total incidents', summary.total || incidents.length],
      ['Open', summary.open ?? ''],
      ['Under review', summary.underReview ?? ''],
      ['Resolved', summary.resolved ?? ''],
      [],
      ['Incident ID', 'Date & Time', 'Type', 'Location', 'Priority', 'Assigned to', 'Status'],
      ...rows.map((item) => [item.id, item.dateTime, item.type, item.location, item.priority, item.assignedTo, item.status]),
    ];
    const csv = lines.map((line) => line.map(escapeCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `sheetal-dharmaraj-incidents-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    notify(`Exported ${rows.length} incidents`);
  };

  const update = async (payload, message) => {
    try {
      const updated = await api.updateIncident(selected.id, payload);
      setData((current) => [current[0].map((item) => (item.id === updated.id ? updated : item)), current[1]]);
      setSelectedId(updated.id);
      notify(message);
    } catch (err) {
      notify(err.message || 'Could not update incident');
    }
  };

  return (
    <section id="page-incidents">
      <div className="page-header">
        <div>
          <h1>Incidents Management</h1>
          <p>Track, review and resolve security and cleanliness incidents for a safer community</p>
        </div>
        <div className="header-actions"><button className="btn" disabled={!incidents.length} onClick={exportReport}>📥 Export Report</button></div>
      </div>

      <Loading loading={loading} />
      <ApiError error={error} onRetry={reload} />

      <div className="kpi-grid kpi-3">
        <KpiCard tone="amber" icon="⚠️" label="Open Incidents" value={summary.open ?? '—'} sub="↑ +3 from yesterday" subTone="warn" />
        <KpiCard tone="blue" icon="🔍" label="Under Review" value={summary.underReview ?? '—'} sub="↑ +2 from yesterday" />
        <KpiCard tone="green" icon="✓" label="Resolved" value={summary.resolved ?? '—'} sub="↑ +8 from yesterday" subTone="up" />
      </div>

      <div className="grid-main-side">
        <Card
          title={`Incident Queue (${summary.total || incidents.length})`}
          actions={
            <input
              className="input-box"
              style={{ width: 220 }}
              placeholder="Search by ID, type, location..."
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          }
        >
          <div className="table-wrap">
            <table>
              <thead><tr><th>#</th><th>Incident ID</th><th>Date &amp; Time</th><th>Type</th><th>Location</th><th>Priority</th><th>Assigned to</th><th>Status</th></tr></thead>
              <tbody id="incidentTableBody">
                {filtered.map((item, index) => (
                  <tr
                    key={item.id}
                    className={`clickable ${selected.id === item.id ? 'row-selected' : ''}`}
                    onClick={() => setSelectedId(item.id)}
                  >
                    <td>{index + 1}</td>
                    <td><strong>{item.id}</strong></td>
                    <td>{item.dateTime}</td>
                    <td>{item.type}</td>
                    <td>{item.location}</td>
                    <td><Badge tone={toneForStatus(item.priority)}>{item.priority}</Badge></td>
                    <td>{item.assignedTo}</td>
                    <td><Badge tone={toneForStatus(item.status)}>{item.status}</Badge></td>
                  </tr>
                ))}
                {!filtered.length && <tr className="empty-row"><td colSpan={8}>No incidents match your search</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <div className="card-header">
            <div className="card-title">
              ⚠️ <span id="incDetailId">{selected.id || '—'}</span>{' '}
              <Badge tone={toneForStatus(selected.status)}>{selected.status || '—'}</Badge>
            </div>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Sun, 27 Apr 2025</span>
          </div>
          <h3 id="incDetailTitle" style={{ fontSize: 15, marginBottom: 6 }}>{selected.type || '—'}</h3>
          <div style={{ borderRadius: 8, overflow: 'hidden', marginBottom: 10, id: 'svg-inc-detail' }}>
            <StreamPlayer camera={evidenceCamera} height={165} notify={notify} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
            <div>
              <div className="kv-row"><span>Location</span><strong>{selected.location || '—'}</strong></div>
              <div className="kv-row"><span>Sub-location</span><strong>{selected.area || '—'}</strong></div>
              <div className="kv-row"><span>Flat</span><strong>Not confirmed</strong></div>
              <div className="kv-row"><span>Verification</span><strong>Required</strong></div>
            </div>
            <div className="notice-box" style={{ margin: 0 }}>
              <span>ℹ️</span><span>AI has detected a tentative event. Please review footage and confirm manually. No resident is being accused at this stage.</span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-amber" onClick={() => setEvidenceOpen(true)}>▶ Review evidence</button>
            <button
              className="btn"
              onClick={() => {
                const assigned = window.prompt('Assign incident to', selected.assignedTo || 'Security Team');
                if (assigned) update({ assignedTo: assigned }, `${selected.id} assigned to ${assigned}`);
              }}
            >
              👤 Assign
            </button>
            <button className="btn btn-green" onClick={() => update({ status: 'Resolved' }, `${selected.id} marked as resolved`)}>✓ Resolve</button>
            <button className="btn" onClick={() => update({ status: 'Dismissed' }, `${selected.id} dismissed`)}>✕ Dismiss</button>
          </div>
        </Card>
      </div>

      {evidenceOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setEvidenceOpen(false); }}>
          <div className="modal-card evidence-modal" role="dialog" aria-modal="true" aria-labelledby="evidence-modal-title">
            <div className="modal-header">
              <div>
                <h2 id="evidence-modal-title">▶ Evidence Review — {selected.id || '—'}</h2>
                <p>{selected.type || 'Incident'} · {selected.dateTime || 'Date unavailable'}</p>
              </div>
              <button className="modal-close" type="button" aria-label="Close" onClick={() => setEvidenceOpen(false)}>×</button>
            </div>
            <div className="evidence-meta">
              <div><small>Incident</small><strong>{selected.id || '—'}</strong></div>
              <div><small>Location</small><strong>{selected.location || '—'} · {selected.area || '—'}</strong></div>
              <div><small>Priority</small><Badge tone={toneForStatus(selected.priority)}>{selected.priority || '—'}</Badge></div>
              <div><small>Status</small><Badge tone={toneForStatus(selected.status)}>{selected.status || '—'}</Badge></div>
            </div>
            <div className="evidence-video">
              <StreamPlayer camera={evidenceCamera} height={340} notify={notify} />
            </div>
            <div className="notice-box" style={{ marginTop: 12 }}>
              <span>ℹ️</span><span>Review the footage carefully and confirm manually. No resident is being accused at this stage.</span>
            </div>
            <div className="evidence-actions">
              <a
                className="btn btn-sm"
                href={api.cameraSnapshotUrl(evidenceCamera.id)}
                download={`${selected.id || 'evidence'}-${evidenceCamera.name}.jpg`}
                style={{ textDecoration: 'none' }}
              >
                📸 Download snapshot
              </a>
              <button className="btn btn-primary btn-sm" type="button" onClick={() => setEvidenceOpen(false)}>Close review</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
