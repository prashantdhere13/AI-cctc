import { useEffect, useState } from 'react';
import { ApiError, api, Loading, useApi } from '../api.jsx';
import StreamPlayer from '../components/StreamPlayer.jsx';
import { Badge, Card, KpiCard, toneForStatus } from '../components/UI.jsx';

export default function Vehicles({ notify }) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const { data, loading, error, reload, setData } = useApi(() => api.vehicles(search, category), [search, category]);
  const [detailVehicle, setDetailVehicle] = useState(null);
  const [verifyVehicle, setVerifyVehicle] = useState(null);
  const [videoVehicle, setVideoVehicle] = useState(null);
  const [verifyDraft, setVerifyDraft] = useState({ category: 'Resident', person: '' });
  const [confirmVerify, setConfirmVerify] = useState(false);
  const [savingVerify, setSavingVerify] = useState(false);

  const vehicles = data || [];
  const unknownVehicle = vehicles.find((item) => item.plate === 'MH 02 AB 4821')
    || vehicles.find((item) => item.category === 'Unknown')
    || { plate: 'MH 02 AB 4821', vehicleType: 'SUV (White)', category: 'Unknown', status: 'Inside', person: '—' };
  const cameraForVehicle = () => ({ id: 1, name: 'Gate ANPR' });

  const closeVerify = () => {
    setVerifyVehicle(null);
    setConfirmVerify(false);
  };

  const openVerify = (vehicle) => {
    setVerifyVehicle(vehicle);
    setConfirmVerify(false);
    setVerifyDraft({
      category: vehicle?.category === 'Visitor' ? 'Visitor' : 'Resident',
      person: vehicle?.person && vehicle.person !== '—' ? vehicle.person : '',
    });
  };

  const requestVerification = (event) => {
    event.preventDefault();
    if (!verifyVehicle) return;
    setConfirmVerify(true);
  };

  const saveVerification = async () => {
    if (!verifyVehicle) return;
    const target = verifyVehicle;
    const person = verifyDraft.person.trim() || '—';
    const { category } = verifyDraft;
    setSavingVerify(true);
    closeVerify();
    setDetailVehicle(null);
    setVideoVehicle(null);
    try {
      const updated = await api.updateVehicle(target.id, {
        category,
        person,
        verified: true,
      });
      setData((current) => (current ? current.map((item) => (item.id === updated.id ? updated : item)) : current));
      notify(`${updated.plate} verified and saved to the database`);
    } catch (err) {
      notify(err.message || 'Could not verify vehicle');
    } finally {
      setSavingVerify(false);
    }
  };

  useEffect(() => {
    if (!detailVehicle && !verifyVehicle && !videoVehicle) return undefined;
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return;
      setDetailVehicle(null);
      setVerifyVehicle(null);
      setConfirmVerify(false);
      setVideoVehicle(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [detailVehicle, verifyVehicle, videoVehicle]);

  return (
    <section id="page-vehicles">
      <div className="page-header">
        <div>
          <h1>Vehicle Entry &amp; Exit</h1>
          <p>Track and manage all vehicle movements in your society</p>
        </div>
        <div className="header-actions">
          <select className="select-box" defaultValue="today"><option>Sun, 27 Apr 2025</option></select>
          <button className="btn" onClick={() => notify('All systems are operational')}><span className="dot-live" /> All Systems Operational ▾</button>
        </div>
      </div>

      <Loading loading={loading} />
      <ApiError error={error} onRetry={reload} />

      <div className="kpi-grid kpi-3">
        <KpiCard tone="cyan" icon="🚗" label="Vehicles Inside" value="48" sub="↑ +12 today" subTone="up" />
        <KpiCard tone="green" icon="➡️" label="Entries Today" value="124" sub="↑ +8% vs. yesterday" subTone="up" />
        <KpiCard tone="red" icon="⬅️" label="Exits Today" value="118" sub="↑ +6% vs. yesterday" subTone="up" />
      </div>

      <div className="grid-main-side">
        <div>
          <div className="grid-2" style={{ marginBottom: 12 }}>
            <Card style={{ padding: 10 }} title="Main Gate – Entry (Camera 01)" actions={<Badge tone="green" dot>LIVE</Badge>}>
              <div className="cctv-frame">
                <StreamPlayer camera={{ id: 1, name: 'Entrance 01' }} height={175} notify={notify} />
                <div className="cctv-bar-bottom"><span className="plate-chip">MH 02 AB 4821</span><span>SUV | White</span></div>
              </div>
            </Card>
            <Card style={{ padding: 10 }} title="Exit Gate – Camera 02" actions={<Badge tone="green" dot>LIVE</Badge>}>
              <div className="cctv-frame">
                <StreamPlayer camera={{ id: 2, name: 'Exit 02' }} height={175} notify={notify} />
                <div className="cctv-bar-bottom"><span className="plate-chip">KA 03 MN 7788</span><span>SUV | Grey</span></div>
              </div>
            </Card>
          </div>

          <Card
            title="📋 Vehicle Log"
            actions={
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input-box"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search by plate number..."
                  style={{ width: 180 }}
                />
                <select className="select-box" value={category} onChange={(event) => setCategory(event.target.value)}>
                  <option value="All">All Categories</option>
                  <option value="Resident">Resident</option>
                  <option value="Visitor">Visitor</option>
                  <option value="Unknown">Unknown</option>
                </select>
              </div>
            }
          >
            <div className="table-wrap">
              <table id="vehicleLogTable">
                <thead>
                  <tr>
                    <th>#</th><th>Plate Number</th><th>Entry Time</th><th>Exit Time</th><th>Category</th>
                    <th>Vehicle Type</th><th>Resident / Visitor</th><th>Status</th><th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {(data || []).map((row, index) => (
                    <tr key={row.id} data-cat={row.category}>
                      <td>{index + 1}</td>
                      <td><strong>{row.plate}</strong></td>
                      <td>{row.entryTime}</td>
                      <td>{row.exitTime || '—'}</td>
                      <td><Badge tone={toneForStatus(row.category)}>{row.category}</Badge></td>
                      <td>{row.vehicleType}</td>
                      <td>{row.person}</td>
                      <td><Badge tone={toneForStatus(row.status)}>{row.status}</Badge></td>
                      <td><span className="link" onClick={() => setDetailVehicle(row)}>View</span></td>
                    </tr>
                  ))}
                  {!data?.length && <tr className="empty-row"><td colSpan={9}>No vehicles match the current filters</td></tr>}
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Card style={{ background: unknownVehicle.verified ? '#ecfdf5' : 'var(--amber-tint)', borderColor: 'var(--border)' }} title={<span style={{ color: unknownVehicle.verified ? '#065f46' : 'var(--amber-text)' }}>{unknownVehicle.verified ? '✓ Vehicle verified at gate' : '⚠️ Unknown vehicle — Verify at gate'}</span>}>
            <div className="kv-row"><span>Number Plate</span><strong>{unknownVehicle.plate}</strong></div>
            <div className="kv-row"><span>Vehicle Type</span><strong>{unknownVehicle.vehicleType}{unknownVehicle.vehicleType === 'SUV' ? ' (White)' : ''}</strong></div>
            <div className="kv-row"><span>Camera</span><strong>Main Gate (Entry)</strong></div>
            <div className="kv-row"><span>Status</span><Badge tone={unknownVehicle.verified ? 'green' : 'amber'}>{unknownVehicle.verified ? 'Verified' : unknownVehicle.category || 'Unknown'}</Badge></div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 12 }}>
              <button className="btn btn-amber" style={{ justifyContent: 'center' }} disabled={Boolean(unknownVehicle.verified)} onClick={() => openVerify(unknownVehicle)}>{unknownVehicle.verified ? '✓ Verified' : 'Verify at gate'}</button>
              <button className="btn" style={{ justifyContent: 'center' }} onClick={() => setVideoVehicle(unknownVehicle)}>View full video</button>
            </div>
          </Card>

          <Card style={{ background: '#ecfdf5', borderColor: '#a7f3d0' }}>
            <strong style={{ color: '#065f46' }}>✓ Exit recorded — Database updated</strong>
            <p style={{ fontSize: 11.5, color: '#047857', marginTop: 4 }}>Vehicle KA 03 MN 7788 exit has been logged successfully.</p>
          </Card>

          <Card title="🔄 Vehicle Processing Workflow">
            <div className="wf-steps">
              <div className="wf-step"><div className="wf-circle">🚗</div><small><strong>Plate detected</strong><br />10:03:08</small></div>
              <div className="wf-line" />
              <div className="wf-step"><div className="wf-circle">🔍</div><small><strong>Registry checked</strong><br />10:03:09</small></div>
              <div className="wf-line" />
              <div className="wf-step"><div className="wf-circle">📝</div><small><strong>Entry logged</strong><br />10:03:10</small></div>
              <div className="wf-line" />
              <div className="wf-step"><div className="wf-circle">✓</div><small><strong>Exit synced</strong><br />10:03:11</small></div>
            </div>
          </Card>

          <Card title="Recent Entries / Exits">
            <div className="kv-row"><span><strong>KA 03 MN 7788</strong> · Exit</span><span>10:03:11</span></div>
            <div className="kv-row"><span><strong>MH 12 PQ 3345</strong> · Exit</span><span>10:20:04</span></div>
            <div className="kv-row"><span><strong>MH 47 KJ 9001</strong> · Entry</span><span>10:17:38</span></div>
            <div className="kv-row"><span><strong>HR 26 BD 1122</strong> · Entry</span><span>10:11:03</span></div>
          </Card>
        </div>
      </div>

      {detailVehicle && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetailVehicle(null); }}>
          <div className="modal-card evidence-modal" role="dialog" aria-modal="true" aria-labelledby="vehicle-detail-title">
            <div className="modal-header">
              <div>
                <h2 id="vehicle-detail-title">Vehicle details — {detailVehicle.plate}</h2>
                <p>{detailVehicle.category || '—'} · {detailVehicle.vehicleType || '—'}</p>
              </div>
              <button className="modal-close" type="button" aria-label="Close" onClick={() => setDetailVehicle(null)}>×</button>
            </div>
            <div className="evidence-meta">
              <div><small>Plate Number</small><strong>{detailVehicle.plate}</strong></div>
              <div><small>Entry Time</small><strong>{detailVehicle.entryTime || '—'}</strong></div>
              <div><small>Exit Time</small><strong>{detailVehicle.exitTime || '—'}</strong></div>
              <div><small>Status</small><Badge tone={detailVehicle.verified ? 'green' : toneForStatus(detailVehicle.status)}>{detailVehicle.verified ? 'Verified' : detailVehicle.status || '—'}</Badge></div>
            </div>
            <div className="kv-row"><span>Category</span><strong>{detailVehicle.category || '—'}</strong></div>
            <div className="kv-row"><span>Resident / Visitor</span><strong>{detailVehicle.person || '—'}</strong></div>
            <div className="kv-row"><span>Gate verification</span><Badge tone={detailVehicle.verified ? 'green' : 'amber'}>{detailVehicle.verified ? 'Completed' : 'Pending'}</Badge></div>
            <div className="evidence-actions">
              <button className="btn btn-sm" type="button" onClick={() => { setVideoVehicle(detailVehicle); setDetailVehicle(null); }}>▶ View full video</button>
              <button className="btn btn-amber btn-sm" type="button" disabled={Boolean(detailVehicle.verified)} onClick={() => { openVerify(detailVehicle); setDetailVehicle(null); }}>🛂 Verify at gate</button>
              <button className="btn btn-primary btn-sm" type="button" onClick={() => setDetailVehicle(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {videoVehicle && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setVideoVehicle(null); }}>
          <div className="modal-card evidence-modal" role="dialog" aria-modal="true" aria-labelledby="vehicle-video-title">
            <div className="modal-header">
              <div>
                <h2 id="vehicle-video-title">Full video — {videoVehicle.plate}</h2>
                <p>{cameraForVehicle(videoVehicle).name} · {videoVehicle.entryTime || '—'} to {videoVehicle.exitTime || 'now'}</p>
              </div>
              <button className="modal-close" type="button" aria-label="Close" onClick={() => setVideoVehicle(null)}>×</button>
            </div>
            <div className="evidence-meta">
              <div><small>Plate Number</small><strong>{videoVehicle.plate}</strong></div>
              <div><small>Vehicle Type</small><strong>{videoVehicle.vehicleType || '—'}</strong></div>
              <div><small>Category</small><strong>{videoVehicle.category || '—'}</strong></div>
              <div><small>Status</small><Badge tone={toneForStatus(videoVehicle.status)}>{videoVehicle.status || '—'}</Badge></div>
            </div>
            <div className="evidence-video">
              <StreamPlayer camera={cameraForVehicle(videoVehicle)} height={340} notify={notify} />
            </div>
            <div className="evidence-actions">
              <a
                className="btn btn-sm"
                href={api.cameraSnapshotUrl(cameraForVehicle(videoVehicle).id)}
                download={`${videoVehicle.plate}-${cameraForVehicle(videoVehicle).name}.jpg`}
                style={{ textDecoration: 'none' }}
              >
                📸 Download snapshot
              </a>
              <button className="btn btn-primary btn-sm" type="button" onClick={() => setVideoVehicle(null)}>Close video</button>
            </div>
          </div>
        </div>
      )}

      {verifyVehicle && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeVerify(); }}>
          <div className="modal-card evidence-modal" role="dialog" aria-modal="true" aria-labelledby="vehicle-verify-title">
            <div className="modal-header">
              <div>
                <h2 id="vehicle-verify-title">{confirmVerify ? '✓ Confirm gate verification' : '🛂 Verify at gate'} — {verifyVehicle.plate}</h2>
                <p>{confirmVerify ? 'Review the details before saving to the database.' : 'Confirm the vehicle owner or visitor before updating the gate log.'}</p>
              </div>
              <button className="modal-close" type="button" aria-label="Close" onClick={closeVerify}>×</button>
            </div>
            {confirmVerify ? (
              <>
                <div className="evidence-meta">
                  <div><small>Plate Number</small><strong>{verifyVehicle.plate}</strong></div>
                  <div><small>Category</small><strong>{verifyDraft.category}</strong></div>
                  <div><small>Resident / Visitor</small><strong>{verifyDraft.person.trim() || '—'}</strong></div>
                  <div><small>Database update</small><Badge tone="amber">Pending</Badge></div>
                </div>
                <div className="notice-box">
                  <span>ℹ️</span><span>This will mark {verifyVehicle.plate} as verified and save the details to the vehicle database.</span>
                </div>
                <div className="evidence-actions">
                  <button className="btn btn-sm" type="button" disabled={savingVerify} onClick={() => setConfirmVerify(false)}>Back</button>
                  <button className="btn btn-amber btn-sm" type="button" disabled={savingVerify} onClick={saveVerification}>{savingVerify ? 'Saving…' : 'Yes, verify & save'}</button>
                </div>
              </>
            ) : (
              <form onSubmit={requestVerification}>
                <div className="evidence-meta">
                  <div><small>Plate Number</small><strong>{verifyVehicle.plate}</strong></div>
                  <div><small>Vehicle Type</small><strong>{verifyVehicle.vehicleType || '—'}</strong></div>
                  <div><small>Entry Time</small><strong>{verifyVehicle.entryTime || '—'}</strong></div>
                  <div><small>Current Status</small><Badge tone="amber">{verifyVehicle.category || 'Unknown'}</Badge></div>
                </div>
                <div className="camera-form-grid">
                  <div className="camera-field">
                    <label htmlFor="verify-category">Category</label>
                    <select id="verify-category" className="select-box" value={verifyDraft.category} onChange={(event) => setVerifyDraft({ ...verifyDraft, category: event.target.value })}>
                      <option value="Resident">Resident</option>
                      <option value="Visitor">Visitor</option>
                    </select>
                  </div>
                  <div className="camera-field">
                    <label htmlFor="verify-person">Resident / Visitor</label>
                    <input id="verify-person" className="input-box" placeholder="e.g. Rahul Iyer, Flat 402" required value={verifyDraft.person} onChange={(event) => setVerifyDraft({ ...verifyDraft, person: event.target.value })} />
                  </div>
                </div>
                <div className="notice-box" style={{ marginTop: 12 }}>
                  <span>ℹ️</span><span>Verification saves the vehicle category and gate confirmation to the database.</span>
                </div>
                <div className="evidence-actions">
                  <button className="btn btn-sm" type="button" onClick={closeVerify}>Cancel</button>
                  <button className="btn btn-amber btn-sm" type="submit">Confirm verification</button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
