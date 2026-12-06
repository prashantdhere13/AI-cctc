import { useState } from 'react';
import { ApiError, api, Loading, useApi } from '../api.jsx';
import { Badge, Card, KpiCard, toneForStatus } from '../components/UI.jsx';

function CalibrationRow({ camera, notify, reload }) {
  const geometry = camera.geometry || {};
  const [values, setValues] = useState({
    floorCount: geometry.floorCount || 7,
    windowCount: geometry.windowCount || 4,
    topFloor: geometry.topFloor || geometry.floorCount || 7,
  });
  const [saving, setSaving] = useState(false);

  const update = (key, value) => setValues((current) => ({ ...current, [key]: Number(value) }));

  const save = async () => {
    setSaving(true);
    try {
      await api.updateThrowingCalibration(camera.cameraId, values);
      notify(`Calibration saved for ${camera.camera}`);
      reload();
    } catch (err) {
      notify(err.message || 'Could not save calibration');
    } finally {
      setSaving(false);
    }
  };

  return (
    <tr>
      <td><strong>{camera.camera}</strong></td>
      <td><input type="number" min="1" max="40" value={values.floorCount} onChange={(event) => update('floorCount', event.target.value)} style={{ width: 64 }} /></td>
      <td><input type="number" min="1" max="20" value={values.windowCount} onChange={(event) => update('windowCount', event.target.value)} style={{ width: 64 }} /></td>
      <td><input type="number" value={values.topFloor} onChange={(event) => update('topFloor', event.target.value)} style={{ width: 64 }} /></td>
      <td>{camera.state}</td>
      <td><button className="btn btn-sm btn-primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button></td>
    </tr>
  );
}

export default function Cleanliness({ onNavigate, notify }) {
  const { data, loading, error, reload } = useApi(api.cleanliness);
  const throwing = useApi(api.throwingStatus, [], 10000);
  const me = useApi(api.me);
  const kpis = data?.kpis || {};
  const canCalibrate = ['Society Manager', 'Admin'].includes(me.data?.role);

  return (
    <section id="page-cleanliness">
      <div className="page-header">
        <div>
          <h1>Cleanliness &amp; Waste Monitoring</h1>
          <p>AI-assisted monitoring of common areas, corridors, and exterior zones</p>
        </div>
        <div className="header-actions"><button className="btn btn-primary" onClick={() => onNavigate('incidents')}>View Incident Queue</button></div>
      </div>

      <Loading loading={loading} />
      <ApiError error={error} onRetry={reload} />

      <div className="kpi-grid kpi-4">
        <KpiCard tone="green" icon="✨" label="Cleanliness Score" value={kpis.score ?? '—'} sub="↑ +3% this week" subTone="up" />
        <KpiCard tone="amber" icon="🗑️" label="Alerts Flagged (7d)" value={kpis.alerts ?? '—'} sub="Garbage / Littering / Plastic" />
        <KpiCard tone="cyan" icon="🧹" label="Tasks Resolved" value={kpis.tasks ?? '—'} sub="94.4% resolution rate" subTone="up" />
        <KpiCard tone="blue" icon="📹" label="Cleanliness Cameras" value={kpis.cameras ?? '—'} sub="All operational" subTone="up" />
      </div>

      <Card title="Zone-wise Cleanliness Status">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Zone / Tower</th><th>Camera</th><th>Status</th><th>Last Housekeeping Check</th><th>Open Alerts</th><th>Action</th></tr></thead>
            <tbody>
              {(data?.zones || []).map((zone) => (
                <tr key={zone.zone}>
                  <td><strong>{zone.zone}</strong></td>
                  <td>{zone.camera}</td>
                  <td><Badge tone={toneForStatus(zone.status)}>{zone.status}</Badge></td>
                  <td>{zone.lastCheck}</td>
                  <td>{zone.openAlerts || 0}</td>
                  <td>
                    <span className="link" onClick={() => (zone.openAlerts ? onNavigate('incidents') : notify(`${zone.zone} is clean`))}>
                      {zone.openAlerts ? 'Review' : 'View'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {canCalibrate && (
        <Card title="Floor / Window Calibration">
          <p className="muted">Set the building grid for each camera so detected falling objects map to a floor and window.</p>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Camera</th><th>Floors</th><th>Windows</th><th>Top Floor</th><th>State</th><th>Action</th></tr></thead>
              <tbody>
                {(throwing.data?.cameras || []).map((camera) => (
                  <CalibrationRow key={camera.cameraId} camera={camera} notify={notify} reload={throwing.reload} />
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card title="Recent Throwing Detections">
        <p className="muted">First frame is captured when a moving object falls from a detected floor/window position.</p>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Evidence</th><th>Camera</th><th>Floor</th><th>Window</th><th>Time</th><th>Detection</th></tr></thead>
            <tbody>
              {(throwing.data?.recent || []).map((event, index) => (
                <tr key={`${event.evidence}-${index}`}>
                  <td>
                    {event.evidence
                      ? <img src={api.throwingEvidenceUrl(event.evidence)} alt="Throw evidence" style={{ width: 96, height: 54, objectFit: 'cover', borderRadius: 6 }} />
                      : <span>—</span>}
                  </td>
                  <td><strong>{event.camera}</strong></td>
                  <td>{event.floor}</td>
                  <td>{event.window}</td>
                  <td>{event.time}</td>
                  <td><Badge tone="amber">{event.duration}s / {event.drop}px</Badge></td>
                </tr>
              ))}
              {!(throwing.data?.recent || []).length && (
                <tr><td colSpan="6">No throwing events detected yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </section>
  );
}
