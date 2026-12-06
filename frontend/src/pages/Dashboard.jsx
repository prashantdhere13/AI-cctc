import { useEffect, useRef, useState } from 'react';
import { ApiError, api, Loading, useApi } from '../api.jsx';
import { BarChart } from '../components/Charts.jsx';
import StreamPlayer from '../components/StreamPlayer.jsx';
import { Badge, Card, KpiCard, toneForStatus } from '../components/UI.jsx';

export default function Dashboard({ onNavigate, notify }) {
  const { data, loading, error, reload } = useApi(api.dashboard);
  const { data: cameras } = useApi(api.cameras, [], 30000);
  const cameraById = Object.fromEntries((cameras || []).map((camera) => [camera.id, camera]));
  const d = data || {};
  const kpis = d.kpis || {};
  const activity = d.activityChart || {};
  const plateEvent = d.plateEvent || {};
  const garbageEvent = d.garbageEvent || {};
  const dashboardRef = useRef(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (dashboardRef.current?.requestFullscreen) {
      dashboardRef.current.requestFullscreen().catch(() => notify('Fullscreen is not available'));
    }
  };

  useEffect(() => {
    const onFullscreenChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key.toLowerCase() !== 'f' || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      if (target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName)) return;
      event.preventDefault();
      toggleFullscreen();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [notify]);

  return (
    <section id="page-dashboard" ref={dashboardRef}>
      <div className="page-header">
        <div>
          <h1>Dashboard</h1>
          <p>Real-time overview of your society's security and cleanliness</p>
        </div>
        <div className="header-actions">
          <button className="btn" onClick={toggleFullscreen} title="Press F to toggle fullscreen">
            ⛶ {isFullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)'}
          </button>
          <select className="select-box" defaultValue="today">
            <option value="today">Sun, 27 Apr 2025</option>
          </select>
          <button className="btn" onClick={() => notify('All systems are operational')}>
            <span className="dot-live" /> All Systems Operational ▾
          </button>
        </div>
      </div>

      <Loading loading={loading} />
      <ApiError error={error} onRetry={reload} />

      <div className="kpi-grid kpi-4">
        <KpiCard tone="cyan" icon="🚗" label="Vehicles Inside" value={kpis.vehiclesInside ?? '—'} sub="↑ +12 today" subTone="up" />
        <KpiCard tone="red" icon="👤" label="Unknown Entries" value={kpis.unknownEntries ?? '—'} sub="↑ +1 today" subTone="warn" />
        <KpiCard tone="amber" icon="⚠️" label="Open Incidents" value={kpis.openIncidents ?? '—'} sub="→ no change" />
        <KpiCard tone="green" icon="📹" label="Cameras Online" value={kpis.camerasOnline ?? '—'} sub="● All operational" subTone="up" />
      </div>

      <div className="grid-dash-mid">
        <Card
          title="Main Gate – Live CCTV (Camera 01)"
          actions={
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 11.5 }}>
              <Badge tone="green" dot>LIVE</Badge>
              <span style={{ color: 'var(--text-muted)' }}>27 Apr 2025 | {plateEvent.time || '--:--:--'}</span>
            </div>
          }
        >
          <div className="cctv-frame">
            <StreamPlayer camera={cameraById[1] || { id: 1, name: 'Entrance 01' }} height={225} notify={notify} />
            <div className="cctv-bar-bottom">
              <div className="plate-chip">{plateEvent.plate || '—'}</div>
              <div><span style={{ color: '#94a3b8' }}>Detected Number Plate:</span> <strong>{plateEvent.plate || '—'}</strong></div>
              <div><span style={{ color: '#94a3b8' }}>Vehicle Type:</span> <strong>{plateEvent.type || '—'}</strong></div>
              <div><span style={{ color: '#94a3b8' }}>Colour:</span> <strong>{plateEvent.color || '—'}</strong></div>
            </div>
          </div>
        </Card>

        <Card className="dashboard-side-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div className="card-header">
              <div className="card-title" style={{ color: '#b91c1c' }}>⚠️ Unknown Vehicle Detected</div>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{plateEvent.time || '--:--:--'}</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
              <div style={{ borderRadius: 6, overflow: 'hidden' }}>
                <StreamPlayer camera={cameraById[1] || { id: 1, name: 'Entrance 01' }} height={110} notify={notify} />
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Number Plate</div>
                <div style={{ fontWeight: 800, marginBottom: 4 }}>{plateEvent.plate || '—'}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Vehicle Type</div>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>{plateEvent.type || '—'}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Colour</div>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>{plateEvent.color || '—'}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Status</div>
                <Badge tone="amber">Unknown</Badge>
              </div>
            </div>
            <div className="notice-box notice-amber" style={{ marginBottom: 10 }}>
              <span>ℹ️</span><span>Verify this vehicle at the gate before entry.</span>
            </div>
          </div>
          <button
            className="btn btn-amber"
            style={{ width: '100%', justifyContent: 'center' }}
            onClick={() => notify(`Gate verification request sent to Main Gate security guard for ${plateEvent.plate}.`)}
          >
            🛂 Verify at Gate
          </button>
        </Card>

        <Card style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div className="card-header">
              <div className="card-title">🧹 Cleanliness Alert</div>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{garbageEvent.time || '--:--:--'}</span>
            </div>
            <div style={{ borderRadius: 8, overflow: 'hidden', marginBottom: 10 }}>
              <StreamPlayer camera={cameraById[3] || { id: 3, name: 'Tower B Exterior 07' }} height={125} notify={notify} />
            </div>
            <div style={{ fontWeight: 700, fontSize: 14, color: '#b91c1c', marginBottom: 2 }}>⚠️ Possible garbage throwing</div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 6 }}>
              {garbageEvent.location || '—'} &nbsp;|&nbsp; 27 Apr 2025 &nbsp;|&nbsp; {garbageEvent.time || '--:--:--'}
            </div>
            <div style={{ fontSize: 11.5, marginBottom: 8 }}>
              Suspected source: <strong>{garbageEvent.source || 'Source pending review'}</strong>
            </div>
            <p style={{ fontSize: 11, color: '#475569', marginBottom: 10 }}>
              AI has detected a possible garbage throwing event. This is a tentative indication only. Please review the footage and confirm manually.
            </p>
          </div>
          <button className="btn btn-amber" style={{ width: '100%', justifyContent: 'center' }} onClick={() => onNavigate('incidents')}>
            ▶ Review evidence
          </button>
        </Card>
      </div>

      <div className="grid-dash-bot">
        <Card
          title="Recent Entry / Exit Activity"
          actions={<span className="link" onClick={() => onNavigate('vehicles')}>View All ›</span>}
        >
          <div className="table-wrap">
            <table>
              <thead><tr><th>#</th><th>Date &amp; Time</th><th>Plate Number</th><th>Entry / Exit</th><th>Type</th><th>Status</th></tr></thead>
              <tbody>
                {(d.recentActivity || []).map((row) => (
                  <tr key={row.id}>
                    <td>{row.id}</td>
                    <td>{row.dateTime}</td>
                    <td><strong>{row.plate}</strong></td>
                    <td>{row.direction}</td>
                    <td>{row.type}</td>
                    <td><Badge tone={toneForStatus(row.status)}>{row.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card
          title="Daily Vehicle Activity"
          actions={
            <select className="select-box" style={{ padding: '3px 8px', fontSize: 11.5 }} defaultValue="today">
              <option value="today">Today</option>
            </select>
          }
        >
          <div style={{ fontSize: 11.5, color: '#475569', marginBottom: 8 }}>
            <span style={{ color: '#0d9488' }}>●</span> Entries ({(activity.entries || []).reduce((a, b) => a + b, 0)}) &nbsp;&nbsp;
            <span style={{ color: '#38bdf8' }}>●</span> Exits ({(activity.exits || []).reduce((a, b) => a + b, 0)})
          </div>
          <BarChart labels={activity.labels} entries={activity.entries} exits={activity.exits} height={145} />
        </Card>

        <Card title="🛡️ System Status">
          {(d.systemStatus || []).map((item) => (
            <div className="kv-row" key={item.label}>
              <span>● {item.label}</span>
              <Badge tone={item.state || 'green'}>{item.value}</Badge>
            </div>
          ))}
        </Card>
      </div>
    </section>
  );
}
