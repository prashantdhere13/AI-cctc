import { useEffect, useRef, useState } from 'react';
import { ApiError, api, Loading, useApi } from '../api.jsx';
import StreamPlayer from '../components/StreamPlayer.jsx';
import { Badge, CameraHeader, Card, KpiCard } from '../components/UI.jsx';

const LIVE_TILES = [
  { id: 1, title: 'Entry & Exit Gate — ANPR', bar: 'Gate ANPR active', tag: 'ANPR enabled' },
  { id: 2, title: 'Front Court — Frontend View', bar: 'Front area · Cleanliness AI', tag: 'Garbage detection' },
  { id: 3, title: 'Garden — Garden View', bar: 'Central garden · Cleanliness AI', tag: 'Garbage detection' },
  { id: 4, title: 'Rear Area — Back View', bar: 'Rear area · Cleanliness AI', tag: 'Garbage detection' },
  { id: 5, title: 'Swimming Pool — Pool View', bar: 'Swimming pool · Cleanliness AI', tag: 'Garbage detection' },
];

const TIMELINE = [
  { time: '10:24:17', title: 'Vehicle detected', detail: 'MH 02 AB 4821', tone: 'plain' },
  { time: '10:23:11', title: 'Exit recorded', detail: 'KA 03 MN 7788', tone: 'plain' },
  { time: '10:17:38', title: 'Vehicle detected', detail: 'MH 47 KJ 9001', tone: 'plain' },
  { time: '10:16:24', title: 'Possible littering', detail: 'Tower B (Cam 07)', tone: 'amber' },
  { time: '10:12:05', title: 'Vehicle detected', detail: 'DL 10 CX 5199', tone: 'plain' },
];

export default function Live({ onNavigate, notify }) {
  const { data: dashboard, error, loading, reload } = useApi(api.dashboard);
  const { data: alerts } = useApi(api.alerts);
  const { data: cameras } = useApi(api.cameras, [], 30000);
  const { data: anpr } = useApi(api.anprStatus, [], 5000);
  const [liveAlerts, setLiveAlerts] = useState([]);
  const [now, setNow] = useState(() => new Date().toLocaleTimeString());
  const kpis = dashboard?.kpis || {};
  const cameraById = Object.fromEntries((cameras || []).map((camera) => [camera.id, camera]));
  const camerasOnline = (cameras || []).filter((camera) => camera.status === 'Online').length;
  const cameraCount = cameras?.length || 12;
  const pageRef = useRef(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (pageRef.current?.requestFullscreen) {
      pageRef.current.requestFullscreen().catch(() => notify('Fullscreen is not available'));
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

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date().toLocaleTimeString()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let socket;
    try {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const host = import.meta.env.DEV
        ? `${window.location.hostname}:8000`
        : window.location.host;
      socket = new WebSocket(`${protocol}//${host}/api/ws/alerts`);
      socket.onerror = () => {};
      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          if (payload.type === 'alert') {
            setLiveAlerts((current) => [{ ...payload, live: true }, ...current].slice(0, 6));
            notify(`Live alert: ${payload.title}`);
          }
        } catch {
          notify('Live alert stream message could not be read');
        }
      };
    } catch {
      notify('Live alert stream unavailable');
    }
    return () => socket?.close();
  }, [notify]);

  const feedAlerts = liveAlerts.length ? liveAlerts : alerts || [];

  return (
    <section id="page-live" ref={pageRef}>
      <div className="page-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <h1>Live Monitoring</h1>
            <Badge tone="green" dot>{cameras ? `${camerasOnline} / ${cameraCount}` : '—'} cameras online</Badge>
          </div>
          <p>Real-time CCTV monitoring for a safer and cleaner community</p>
        </div>
        <div className="header-actions">
          <button className="btn" onClick={toggleFullscreen} title="Press F to toggle fullscreen">
            ⛶ {isFullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)'}
          </button>
        </div>
      </div>

      <Loading loading={loading} />
      <ApiError error={error} onRetry={reload} />

      <div className="kpi-grid kpi-4">
        <KpiCard tone="blue" icon="📹" label="Active cameras" value={cameras ? String(camerasOnline) : '—'} sub={`of ${cameraCount} online`} />
        <KpiCard tone="cyan" icon="🚗" label="Vehicles inside" value={kpis.vehiclesInside ?? '—'} sub="↑ +12 today" subTone="up" />
        <KpiCard tone="red" icon="👤" label="Pending gate verification" value={kpis.unknownEntries ?? '—'} sub="↑ +1 today" subTone="warn" />
        <KpiCard tone="amber" icon="⚠️" label="Incidents to review" value={kpis.openIncidents ?? '—'} sub="→ no change" />
      </div>

      <div className="grid-main-side">
        <div>
          <div className="grid-2" style={{ marginBottom: 12 }}>
            {LIVE_TILES.map((tile) => (
              <div className="cctv-frame" key={tile.id}>
                <CameraHeader title={tile.title} time={now} />
                <StreamPlayer camera={cameraById[tile.id] || { id: tile.id, name: tile.title }} height={175} notify={notify} />
                <div className="cctv-bar-bottom">
                  <span>
                    {tile.id === 1 && anpr?.lastPlate
                      ? `${anpr.lastPlate} · ${anpr.lastDirection}${anpr.lastVehicleType ? ` · ${anpr.lastVehicleType}` : ''} · ${anpr.lastSeen}`
                      : tile.id === 1 && anpr?.lastVehicleType
                        ? `${anpr.lastVehicleType} detected${anpr.lastVehicleSeen ? ` · ${anpr.lastVehicleSeen}` : ''}`
                        : tile.bar}
                  </span>
                  <span>{tile.id === 1 ? `${anpr?.lastVehicleType || 'Vehicle'} · ANPR ${anpr?.state || 'connecting'}` : tile.tag}</span>
                </div>
              </div>
            ))}
          </div>

          <Card title="🕒 Recent Detection Timeline">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10 }}>
              {(anpr?.recent?.length
                ? anpr.recent.map((item) => ({ time: item.time, title: `${item.direction} · ${item.category}`, detail: `${item.plate}${item.vehicleType ? ` · ${item.vehicleType}` : ''}`, tone: 'plain' }))
                : TIMELINE
              ).map((event, index) => (
                <div
                  key={`${event.time}-${index}`}
                  className="card"
                  style={{ padding: 10, background: event.tone === 'amber' ? 'var(--amber-tint)' : 'var(--surface-alt)' }}
                >
                  <small style={{ color: 'var(--text-muted)' }}>{event.time}</small>
                  <div style={{ fontWeight: 700, color: event.tone === 'amber' ? '#b45309' : undefined }}>{event.title}</div>
                  <small>{event.detail}</small>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <Card
          title="🔔 Live Alerts"
          actions={<span className="link" onClick={() => onNavigate('incidents')}>View All →</span>}
        >
          {feedAlerts.slice(0, 3).map((alert) => (
            <div
              key={alert.id}
              className="card"
              style={{
                background: alert.kind === 'vehicle' ? 'var(--red-tint)' : 'var(--amber-tint)',
                borderColor: alert.kind === 'vehicle' ? '#fecaca' : '#fde68a',
                marginBottom: 10,
              }}
            >
              <div style={{ fontWeight: 700, color: alert.kind === 'vehicle' ? '#b91c1c' : '#b45309', marginBottom: 6 }}>
                {alert.live && <span className="dot-live" />} {alert.title}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 8 }}>27 Apr 2025 | {alert.time}</div>
              {alert.kind === 'vehicle' ? (
                <>
                  <div className="kv-row"><span>Number Plate</span><strong>{alert.details?.plate}</strong></div>
                  <div className="kv-row"><span>Vehicle Type</span><strong>{alert.details?.type} ({alert.details?.color})</strong></div>
                  <div className="kv-row"><span>Registry match</span><strong style={{ color: '#dc2626' }}>Not found</strong></div>
                  <button className="btn btn-amber" style={{ width: '100%', justifyContent: 'center', marginTop: 10 }} onClick={() => notify(`Gate verification sent for ${alert.details?.plate}`)}>
                    🛂 Verify at gate
                  </button>
                </>
              ) : (
                <>
                  <div className="kv-row"><span>Suspected source</span><strong>{alert.details?.area}</strong></div>
                  <div className="kv-row"><span>Flat</span><strong style={{ color: '#dc2626' }}>Pending verification</strong></div>
                  <div className="kv-row"><span>Camera</span><strong>{alert.details?.camera}</strong></div>
                  <button className="btn btn-amber" style={{ width: '100%', justifyContent: 'center', marginTop: 10 }} onClick={() => onNavigate('incidents')}>
                    ▶ Review footage
                  </button>
                </>
              )}
            </div>
          ))}
          {!feedAlerts.length && <div className="notice-box">No active alerts at the moment.</div>}
        </Card>
      </div>
    </section>
  );
}
