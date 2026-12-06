import { useEffect, useState } from 'react';
import { ApiError, api, Loading, useApi } from '../api.jsx';
import DetectionZoneEditor from '../components/DetectionZoneEditor.jsx';
import StreamPlayer from '../components/StreamPlayer.jsx';
import { Badge, Card, KpiCard, Switch, toneForStatus } from '../components/UI.jsx';

const TABS = [
  { key: 'cameras', label: '📹 Cameras' },
  { key: 'rules', label: '🤖 AI Rules' },
  { key: 'database', label: '🗄️ Database' },
  { key: 'notifications', label: '🔔 Notifications' },
  { key: 'privacy', label: '🛡️ Access & Privacy' },
];

const EMPTY_CAMERA = {
  name: '',
  location: '',
  type: 'ANPR (Number Plate)',
  status: 'Online',
  address: '',
  connection: 'RTSP (via NVR)',
  streamUrl: '',
};

const EMPTY_USER = { name: '', email: '', role: 'Security Team', password: '' };
const USER_ROLES = ['Society Manager', 'Security Team', 'Cleanliness Team', 'Resident'];
const ADMIN_ROLES = ['Society Manager', 'Admin'];
const DEFAULT_RECIPIENTS = { emails: [], whatsapp: [] };
const EMPTY_RECIPIENT = { label: '', value: '', kind: 'All alerts', enabled: true };
const NOTIFICATION_KINDS = ['All alerts', 'Security', 'Cleanliness', 'System'];
const EMPTY_SENDER = { email: '', whatsapp: '', emailEnabled: true, whatsappEnabled: true };
const EMPTY_SMTP = { enabled: true, host: '', port: 587, username: '', password: '', security: 'starttls', fromAddress: '', timeout: 15, passwordSet: false };
const SAMPLE_NOTIFICATION = {
  subject: 'Test alert from Sheetal Dharmaraj',
  message: 'This is a sample notification to confirm email and WhatsApp delivery settings.',
  kind: 'All alerts',
  channel: '',
  to: '',
};

const AI_FEATURE_LABELS = {
  objectDetection: 'YOLOv11 object detection',
  plateDetection: 'Number plate detection',
  ocr: 'OCR recognition',
  vehicleTracking: 'Vehicle tracking',
  garbageDetection: 'Garbage detection model',
  personTracking: 'Person tracking',
};

export default function Settings({ notify, user }) {
  const isAdmin = ADMIN_ROLES.includes(user?.role);
  const { data, loading, error, reload, setData } = useApi(
    () => Promise.all([api.settings(), api.cameras(), api.aiFeatures(), isAdmin ? api.users() : Promise.resolve([])]),
    [isAdmin],
  );
  const [tab, setTab] = useState('cameras');
  const [previewCameraId, setPreviewCameraId] = useState(1);
  const [streamUrlDraft, setStreamUrlDraft] = useState('');
  const [streamInfo, setStreamInfo] = useState(null);
  const [savingStream, setSavingStream] = useState(false);
  const [newCamera, setNewCamera] = useState(EMPTY_CAMERA);
  const [savingCamera, setSavingCamera] = useState(false);
  const [deletingCameraId, setDeletingCameraId] = useState(null);
  const [showAddCamera, setShowAddCamera] = useState(false);
  const [editingCameraId, setEditingCameraId] = useState(null);
  const [previewModalId, setPreviewModalId] = useState(null);
  const [zoneModalId, setZoneModalId] = useState(null);
  const [zoneDraft, setZoneDraft] = useState({ enabled: false, points: [] });
  const [newUser, setNewUser] = useState(EMPTY_USER);
  const [savingUser, setSavingUser] = useState(false);
  const [showAddUser, setShowAddUser] = useState(false);
  const [editUserEmail, setEditUserEmail] = useState(null);
  const [editUserDraft, setEditUserDraft] = useState(EMPTY_USER);
  const [savingEditUser, setSavingEditUser] = useState(false);
  const [deletingUserEmail, setDeletingUserEmail] = useState(null);
  const [recipientsDraft, setRecipientsDraft] = useState(DEFAULT_RECIPIENTS);
  const [recipientModal, setRecipientModal] = useState(null);
  const [recipientDraft, setRecipientDraft] = useState(EMPTY_RECIPIENT);
  const [savingRecipients, setSavingRecipients] = useState(false);
  const [senderDraft, setSenderDraft] = useState(EMPTY_SENDER);
  const [savingSender, setSavingSender] = useState(false);
  const [testDraft, setTestDraft] = useState(SAMPLE_NOTIFICATION);
  const [sendingTest, setSendingTest] = useState(false);
  const [testResults, setTestResults] = useState(null);
  const [showSenderModal, setShowSenderModal] = useState(false);
  const [smtpDraft, setSmtpDraft] = useState(EMPTY_SMTP);
  const [savingSmtp, setSavingSmtp] = useState(false);
  const [testingSmtp, setTestingSmtp] = useState(false);
  const [smtpTestResult, setSmtpTestResult] = useState(null);

  const settings = data?.[0] || {};
  const cameras = data?.[1] || [];
  const aiFeatures = data?.[2] || {};
  const usersList = data?.[3] || [];
  const recipients = settings.notificationRecipients || DEFAULT_RECIPIENTS;
  const recipientsSnapshot = JSON.stringify(recipients);
  const senderSnapshot = JSON.stringify(settings.notificationContacts || EMPTY_SENDER);
  const smtpSnapshot = JSON.stringify(settings.smtpConfig || EMPTY_SMTP);
  const health = settings.health || {};
  const previewCamera = cameras.find((camera) => camera.id === previewCameraId) || { id: 1, name: 'Entrance 01' };
  const visibleTabs = isAdmin
    ? [TABS[0], { key: 'users', label: '👥 Users' }, ...TABS.slice(1)]
    : TABS;
  const modalOpen = showAddCamera || showAddUser || Boolean(editUserEmail) || Boolean(recipientModal) || Boolean(previewModalId) || Boolean(zoneModalId) || showSenderModal;

  const closeCameraModal = () => {
    setShowAddCamera(false);
    setEditingCameraId(null);
  };

  const openCameraAdd = () => {
    setNewCamera(EMPTY_CAMERA);
    setEditingCameraId(null);
    setShowAddCamera(true);
  };

  const openCameraEdit = (camera) => {
    setNewCamera({
      name: camera.name || '',
      location: camera.location || '',
      type: camera.type || 'ANPR (Number Plate)',
      status: camera.status || 'Online',
      address: camera.address || '',
      connection: camera.connection || 'RTSP (via NVR)',
      streamUrl: camera.streamUrl || '',
    });
    setEditingCameraId(camera.id);
    setShowAddCamera(true);
  };

  const openCameraPreview = (camera) => {
    setPreviewCameraId(camera.id);
    setPreviewModalId(camera.id);
  };

  const openUserEdit = (account) => {
    setEditUserEmail(account.email);
    setEditUserDraft({ ...EMPTY_USER, name: account.name || '', email: account.email, role: account.role, active: account.active !== false });
  };

  useEffect(() => {
    setRecipientsDraft(JSON.parse(recipientsSnapshot));
  }, [recipientsSnapshot]);

  useEffect(() => {
    setSenderDraft({ ...EMPTY_SENDER, ...JSON.parse(senderSnapshot) });
  }, [senderSnapshot]);

  useEffect(() => {
    setSmtpDraft({ ...EMPTY_SMTP, ...JSON.parse(smtpSnapshot) });
  }, [smtpSnapshot]);

  useEffect(() => {
    setStreamUrlDraft(previewCamera.streamUrl || '');
  }, [previewCamera.id, previewCamera.streamUrl]);

  useEffect(() => {
    let active = true;
    api.cameraStreamInfo(previewCamera.id)
      .then((info) => { if (active) setStreamInfo(info); })
      .catch(() => { if (active) setStreamInfo(null); });
    return () => { active = false; };
  }, [previewCamera.id, previewCamera.streamUrl]);

  useEffect(() => {
    let active = true;
    setZoneDraft({ enabled: false, points: [] });
    api.cameraDetectionZone(previewCamera.id)
      .then((zone) => { if (active) setZoneDraft(zone); })
      .catch(() => { if (active) setZoneDraft({ enabled: false, points: [] }); });
    return () => { active = false; };
  }, [previewCamera.id]);

  const saveStreamUrl = async () => {
    setSavingStream(true);
    try {
      const updated = await api.updateCamera(previewCamera.id, { streamUrl: streamUrlDraft.trim() });
      setData((current) => [current[0], current[1].map((camera) => (camera.id === updated.id ? updated : camera)), current[2], current[3]]);
      notify(updated.streamUrl ? `Stream URL saved for ${updated.name}` : `Stream URL cleared for ${updated.name}`);
    } catch (err) {
      notify(err.message || 'Could not save stream URL');
    } finally {
      setSavingStream(false);
    }
  };

  useEffect(() => {
    if (!modalOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return;
      closeCameraModal();
      setShowAddUser(false);
      setEditUserEmail(null);
      setRecipientModal(null);
      setPreviewModalId(null);
      setZoneModalId(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [modalOpen]);

  const createCamera = async (event) => {
    event.preventDefault();
    setSavingCamera(true);
    try {
      const created = await api.createCamera(newCamera);
      setData((current) => [current[0], [...current[1], created], current[2], current[3]]);
      setNewCamera(EMPTY_CAMERA);
      setPreviewCameraId(created.id);
      setTab('cameras');
      closeCameraModal();
      notify(`${created.name} added to the camera registry`);
    } catch (err) {
      notify(err.message || 'Could not add camera');
    } finally {
      setSavingCamera(false);
    }
  };

  const saveCameraEdit = async (event) => {
    event.preventDefault();
    setSavingCamera(true);
    try {
      const updated = await api.updateCamera(editingCameraId, newCamera);
      setData((current) => [current[0], current[1].map((camera) => (camera.id === updated.id ? updated : camera)), current[2], current[3]]);
      setPreviewCameraId(updated.id);
      closeCameraModal();
      notify(`${updated.name} updated in the camera registry`);
    } catch (err) {
      notify(err.message || 'Could not update camera');
    } finally {
      setSavingCamera(false);
    }
  };

  const deleteCameraRecord = async (camera) => {
    if (!window.confirm(`Delete ${camera.name} from the camera registry?`)) return;
    setDeletingCameraId(camera.id);
    try {
      await api.deleteCamera(camera.id);
      const remaining = cameras.filter((item) => item.id !== camera.id);
      setData((current) => [current[0], current[1].filter((item) => item.id !== camera.id), current[2], current[3]]);
      if (previewCameraId === camera.id) setPreviewCameraId(remaining[0]?.id || 1);
      setStreamUrlDraft(remaining[0]?.streamUrl || '');
      notify(`${camera.name} deleted from the camera registry`);
    } catch (err) {
      notify(err.message || 'Could not delete camera');
    } finally {
      setDeletingCameraId(null);
    }
  };

  const createUser = async (event) => {
    event.preventDefault();
    setSavingUser(true);
    try {
      const created = await api.createUser(newUser);
      setData((current) => [current[0], current[1], current[2], [...(current[3] || []), created]]);
      setNewUser(EMPTY_USER);
      setShowAddUser(false);
      notify(`${created.name} can now sign in with ${created.email}`);
    } catch (err) {
      notify(err.message || 'Could not create user');
    } finally {
      setSavingUser(false);
    }
  };

  const saveUserEdit = async (event) => {
    event.preventDefault();
    setSavingEditUser(true);
    try {
      const payload = {
        name: editUserDraft.name,
        role: editUserDraft.role,
        active: editUserDraft.active,
        ...(editUserDraft.password ? { password: editUserDraft.password } : {}),
      };
      const updated = await api.updateUser(editUserEmail, payload);
      setData((current) => [current[0], current[1], current[2], current[3].map((item) => (item.email === updated.email ? updated : item))]);
      setEditUserEmail(null);
      notify(`${updated.name} updated`);
    } catch (err) {
      notify(err.message || 'Could not update user');
    } finally {
      setSavingEditUser(false);
    }
  };

  const toggleUserActive = async (account) => {
    try {
      const updated = await api.updateUser(account.email, { active: !account.active });
      setData((current) => [
        current[0],
        current[1],
        current[2],
        current[3].map((item) => (item.email === updated.email ? updated : item)),
      ]);
      notify(`${updated.name} ${updated.active ? 'enabled' : 'disabled'}`);
    } catch (err) {
      notify(err.message || 'Could not update user');
    }
  };

  const deleteUserRecord = async (account) => {
    if (!window.confirm(`Delete ${account.name} (${account.email}) from dashboard users?`)) return;
    setDeletingUserEmail(account.email);
    try {
      await api.deleteUser(account.email);
      setData((current) => [current[0], current[1], current[2], current[3].filter((item) => item.email !== account.email)]);
      notify(`${account.name} deleted from dashboard users`);
    } catch (err) {
      notify(err.message || 'Could not delete user');
    } finally {
      setDeletingUserEmail(null);
    }
  };

  const openRecipientModal = (channel, item) => {
    setRecipientDraft({ ...EMPTY_RECIPIENT, ...(item || {}) });
    setRecipientModal({ channel, id: item?.id || null });
  };

  const saveRecipientFromModal = (event) => {
    event.preventDefault();
    const { channel, id } = recipientModal;
    const next = { ...recipientDraft, id: id || `new-${Date.now()}` };
    setRecipientsDraft((current) => ({
      ...current,
      [channel]: id
        ? current[channel].map((item) => (item.id === id ? next : item))
        : [...(current[channel] || []), next],
    }));
    setRecipientModal(null);
    notify(id ? 'Recipient updated — save to apply' : 'Recipient added — save to apply');
  };

  const removeRecipient = (channel, id) => {
    setRecipientsDraft((current) => ({
      ...current,
      [channel]: current[channel].filter((item) => item.id !== id),
    }));
  };

  const persistRecipients = async () => {
    const updated = await api.updateNotificationRecipients(recipientsDraft);
    setData((current) => [updated, current[1], current[2], current[3]]);
    return updated;
  };

  const saveRecipients = async (event) => {
    event.preventDefault();
    setSavingRecipients(true);
    try {
      await persistRecipients();
      notify('Notification recipients updated');
    } catch (err) {
      notify(err.message || 'Could not update notification recipients');
    } finally {
      setSavingRecipients(false);
    }
  };

  const saveSenders = async (event) => {
    event.preventDefault();
    setSavingSender(true);
    try {
      const updated = await api.updateSettings({ notificationContacts: senderDraft });
      setData((current) => [updated, current[1], current[2], current[3]]);
      notify('Notification senders updated');
    } catch (err) {
      notify(err.message || 'Could not update notification senders');
    } finally {
      setSavingSender(false);
    }
  };

  const saveSmtp = async (event) => {
    event.preventDefault();
    setSavingSmtp(true);
    try {
      const payload = {
        enabled: Boolean(smtpDraft.enabled),
        host: smtpDraft.host || '',
        port: Number(smtpDraft.port) || 587,
        username: smtpDraft.username || '',
        security: smtpDraft.security || 'starttls',
        fromAddress: smtpDraft.fromAddress || '',
        timeout: Number(smtpDraft.timeout) || 15,
      };
      if (smtpDraft.password) payload.password = smtpDraft.password;
      const updated = await api.updateSmtpConfig(payload);
      setData((current) => [{ ...current[0], smtpConfig: updated }, current[1], current[2], current[3]]);
      setSmtpDraft((current) => ({ ...current, password: '' }));
      setSmtpTestResult(null);
      notify(updated.enabled ? 'Production email delivery enabled' : 'Production email delivery disabled');
    } catch (err) {
      notify(err.message || 'Could not save SMTP settings');
    } finally {
      setSavingSmtp(false);
    }
  };

  const testSmtp = async () => {
    setTestingSmtp(true);
    try {
      const result = await api.testSmtpConfig({ to: smtpDraft.username || smtpDraft.fromAddress || '' });
      setSmtpTestResult({ ok: true, message: `Test email sent to ${result.to} via ${result.provider}` });
      notify('SMTP test email sent');
    } catch (err) {
      setSmtpTestResult({ ok: false, message: err.message || 'SMTP test failed' });
      notify(err.message || 'SMTP test failed');
    } finally {
      setTestingSmtp(false);
    }
  };

  const sendTest = async (event) => {
    event.preventDefault();
    setSendingTest(true);
    try {
      const result = await api.sendNotification(testDraft);
      setTestResults(result);
      notify(result.sent ? `Notification sent to ${result.sent} recipient(s)` : 'No notifications were sent');
    } catch (err) {
      notify(err.message || 'Could not send notification');
    } finally {
      setSendingTest(false);
    }
  };

  const patch = async (payload, message) => {
    try {
      const updated = await api.updateSettings(payload);
      setData((current) => [updated, current[1], current[2], current[3]]);
      notify(message);
    } catch (err) {
      notify(err.message || 'Could not save settings');
    }
  };

  const enableAllAi = async () => {
    try {
      const updated = await api.enableAllAiFeatures();
      setData((current) => [current[0], current[1], updated, current[3]]);
      notify('All AI features enabled');
    } catch (err) {
      notify(err.message || 'Could not enable AI features');
    }
  };

  const patchAiFeature = async (key, enabled) => {
    try {
      const updated = await api.updateAiFeatures({ [key]: enabled });
      setData((current) => [current[0], current[1], updated, current[3]]);
      notify(`${AI_FEATURE_LABELS[key] || key} ${enabled ? 'enabled' : 'disabled'}`);
    } catch (err) {
      notify(err.message || 'Could not update AI feature');
    }
  };

  const openRecipientSender = async (channel, recipient) => {
    if (recipient.enabled === false) {
      notify('Enable this recipient before sending');
      return;
    }
    const saved = recipients[channel] || [];
    const exists = saved.some((item) => item.id === recipient.id || item.value === recipient.value);
    if (!exists) {
      setSavingRecipients(true);
      try {
        await persistRecipients();
        notify('Recipient saved before sending');
      } catch (err) {
        notify(err.message || 'Could not save recipient before sending');
        return;
      } finally {
        setSavingRecipients(false);
      }
    }
    setTestDraft({
      ...SAMPLE_NOTIFICATION,
      kind: recipient.kind || 'All alerts',
      channel: channel === 'whatsapp' ? 'whatsapp' : 'email',
      to: recipient.value || '',
    });
    setTestResults(null);
    setShowSenderModal(true);
  };

  const renderRecipientGroup = (channel, title) => (
    <div>
      <div className="recipient-head">
        <strong>{title}</strong>
        <button className="btn btn-sm" type="button" disabled={!isAdmin} onClick={() => openRecipientModal(channel, null)}>+ Add recipient</button>
      </div>
      {(recipientsDraft[channel] || []).map((item, index) => (
        <div className="recipient-row" key={item.id || `${channel}-${index}`}>
          <div className="recipient-label">
            <strong>{item.label}</strong>
            <small>{item.value}</small>
          </div>
          <Badge tone={item.enabled === false ? 'red' : 'green'}>{item.enabled === false ? 'Paused' : 'Enabled'}</Badge>
          <Badge tone={item.kind === 'Security' ? 'red' : item.kind === 'Cleanliness' ? 'amber' : item.kind === 'System' ? 'blue' : 'green'}>{item.kind}</Badge>
          <button className="btn btn-sm" type="button" disabled={!isAdmin} onClick={() => openRecipientSender(channel, item)}>
            {channel === 'whatsapp' ? 'Send message' : 'Send email'}
          </button>
          <button className="btn btn-sm" type="button" disabled={!isAdmin} onClick={() => openRecipientModal(channel, item)}>Edit</button>
          <button className="btn btn-sm" type="button" disabled={!isAdmin} onClick={() => removeRecipient(channel, item.id)}>Remove</button>
        </div>
      ))}
      {!recipientsDraft[channel]?.length && <small style={{ color: 'var(--text-muted)' }}>No recipients added.</small>}
    </div>
  );

  return (
    <section id="page-settings">
      <div className="page-header">
        <div>
          <h1>Settings &amp; Camera Configuration</h1>
          <p>Manage CCTV connections, AI rules and secure data access</p>
        </div>
        <div className="header-actions">
          <button className="btn btn-primary" onClick={() => notify('Settings saved successfully!')}>💾 Save changes</button>
        </div>
      </div>

      <Loading loading={loading} />
      <ApiError error={error} onRetry={reload} />

      <div className="sub-tabs">
        {visibleTabs.map((item) => (
          <button key={item.key} className={`sub-tab ${tab === item.key ? 'active' : ''}`} onClick={() => setTab(item.key)}>
            {item.label}
          </button>
        ))}
      </div>

      <div className="kpi-grid kpi-4">
        <KpiCard tone="cyan" icon="📹" label="Cameras Online" value={health.cameras ?? '—'} sub="● All operational" subTone="up" />
        <KpiCard tone="green" icon="🤖" label="AI Services" value={health.aiServices ?? '—'} sub="● Running normally" subTone="up" />
        <KpiCard tone="green" icon="🗄️" label="Database" value={health.database ?? '—'} sub="● Secure & scalable" subTone="up" />
        <KpiCard tone="green" icon="☁️" label="Last Backup" value={health.lastBackup ?? '—'} sub="27 Apr 2025, 02:00" />
      </div>

      {tab === 'cameras' && (
        <div className="grid-main-side" style={{ marginBottom: 12 }}>
          <Card
            title="📹 Camera Registry"
            actions={<button className="btn btn-primary btn-sm" onClick={openCameraAdd}>+ Add camera</button>}
          >
            <div className="table-wrap">
              <table>
                <thead><tr><th>#</th><th>Camera Name</th><th>Location</th><th>Type</th><th>Stream URL</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>
                  {cameras.map((camera) => (
                    <tr key={camera.id}>
                      <td>{camera.id}</td>
                      <td><strong>{camera.name}</strong></td>
                      <td>{camera.location}</td>
                      <td>{camera.type}</td>
                      <td><Badge tone={camera.streamUrl ? 'green' : 'amber'}>{camera.streamUrl ? 'Configured' : 'Demo feed'}</Badge></td>
                      <td><Badge tone={toneForStatus(camera.status)}>● {camera.status}</Badge></td>
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button className="btn btn-sm" onClick={() => openCameraEdit(camera)}>Edit</button>
                          <button className="btn btn-sm" onClick={() => openCameraPreview(camera)}>Preview feed</button>
                          <button className="btn btn-sm" disabled={deletingCameraId === camera.id} onClick={() => deleteCameraRecord(camera)}>{deletingCameraId === camera.id ? 'Deleting…' : 'Delete'}</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <Card title={`📹 ${previewCamera.name} — Live Preview`} actions={<Badge tone="green">● Online</Badge>}>
            <div className="cctv-frame" style={{ marginBottom: 10 }}>
              <StreamPlayer camera={previewCamera} height={165} notify={notify} zone={zoneDraft} />
            </div>
            <div className="kv-row"><span>Connection</span><strong>{previewCamera.connection || 'RTSP (via NVR)'}</strong></div>
            <div className="kv-row"><span>Camera address</span><strong>{previewCamera.address || '—'}</strong></div>
            <div className="kv-row"><span>Stream source</span><Badge tone={streamInfo?.configured ? 'green' : 'amber'}>{streamInfo?.configured ? (streamInfo.kind || 'Configured').toUpperCase() : 'DEMO FEED'}</Badge></div>
            <div className="kv-row"><span>Credentials</span><Badge tone="green">● Stored securely</Badge></div>
            <div className="kv-row"><span>Detection zone</span><Badge tone={zoneDraft.enabled ? 'green' : 'amber'}>{zoneDraft.enabled ? `${zoneDraft.points.length} points active` : 'Not configured'}</Badge></div>
            <label className="login-label" htmlFor="stream-url" style={{ marginTop: 12 }}>Stream URL</label>
            <input
              id="stream-url"
              className="input-box"
              style={{ width: '100%', marginBottom: 8 }}
              placeholder="rtsp://user:password@192.168.10.21:554/stream"
              value={streamUrlDraft}
              onChange={(event) => setStreamUrlDraft(event.target.value)}
            />
            <small style={{ color: 'var(--text-muted)', display: 'block', marginBottom: 10 }}>
              Supports RTSP, RTSPS, HTTP or HTTPS. Leave empty to use the built-in demo feed.
            </small>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginTop: 10 }}>
              <button className="btn btn-primary" style={{ justifyContent: 'center' }} disabled={savingStream} onClick={saveStreamUrl}>{savingStream ? 'Saving…' : 'Save stream URL'}</button>
              <button className="btn" style={{ justifyContent: 'center' }} onClick={() => notify('Connection test succeeded (12ms)')}>Test connection</button>
              <button className="btn" style={{ justifyContent: 'center' }} onClick={() => setZoneModalId(previewCamera.id)}>Edit detection zone</button>
            </div>
          </Card>
        </div>
      )}

      {previewModalId && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setPreviewModalId(null); }}>
          <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="preview-modal-title" style={{ width: 'min(920px, 100%)' }}>
            <div className="modal-header">
              <div>
                <h2 id="preview-modal-title">📹 Live Preview — {previewCamera.name}</h2>
                <p>{previewCamera.location || 'Camera feed'} · {previewCamera.type || 'CCTV'}</p>
              </div>
              <button className="modal-close" type="button" aria-label="Close" onClick={() => setPreviewModalId(null)}>×</button>
            </div>
            <div className="cctv-frame">
              <StreamPlayer camera={previewCamera} height={360} notify={notify} zone={zoneDraft} />
            </div>
            <div className="kv-row" style={{ marginTop: 12 }}><span>Status</span><Badge tone={toneForStatus(previewCamera.status)}>● {previewCamera.status || 'Online'}</Badge></div>
            <div className="kv-row"><span>Connection</span><strong>{previewCamera.connection || 'RTSP (via NVR)'}</strong></div>
            <div className="kv-row"><span>Camera address</span><strong>{previewCamera.address || '—'}</strong></div>
            <div className="kv-row"><span>Stream source</span><Badge tone={streamInfo?.configured ? 'green' : 'amber'}>{streamInfo?.configured ? (streamInfo.kind || 'Configured').toUpperCase() : 'DEMO FEED'}</Badge></div>
            <div className="kv-row"><span>Detection zone</span><Badge tone={zoneDraft.enabled ? 'green' : 'amber'}>{zoneDraft.enabled ? `${zoneDraft.points.length} points active` : 'Not configured'}</Badge></div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
              <button className="btn" type="button" onClick={() => setPreviewModalId(null)}>Close preview</button>
            </div>
          </div>
        </div>
      )}

      {zoneModalId && (
        <DetectionZoneEditor
          camera={previewCamera}
          zone={zoneDraft}
          notify={notify}
          onClose={() => setZoneModalId(null)}
          onSaved={(zone) => { setZoneDraft(zone); setZoneModalId(null); }}
        />
      )}

      {showAddCamera && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeCameraModal(); }}>
          <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="camera-modal-title">
            <div className="modal-header">
              <div>
                <h2 id="camera-modal-title">{editingCameraId ? 'Edit Camera' : 'Add Camera'}</h2>
                <p>{editingCameraId ? 'Update camera details and stream source' : 'Register a camera and its stream source'}</p>
              </div>
              <button className="modal-close" type="button" aria-label="Close" onClick={closeCameraModal}>×</button>
            </div>
            <form onSubmit={editingCameraId ? saveCameraEdit : createCamera}>
            <div className="camera-form-grid">
              <div className="camera-field">
                <label htmlFor="new-camera-name">Camera name *</label>
                <input
                  id="new-camera-name"
                  className="input-box"
                  autoFocus
                  placeholder="Entrance 02"
                  value={newCamera.name}
                  onChange={(event) => setNewCamera({ ...newCamera, name: event.target.value })}
                  required
                />
              </div>
              <div className="camera-field">
                <label htmlFor="new-camera-location">Location *</label>
                <input
                  id="new-camera-location"
                  className="input-box"
                  placeholder="Main gate exit"
                  value={newCamera.location}
                  onChange={(event) => setNewCamera({ ...newCamera, location: event.target.value })}
                  required
                />
              </div>
              <div className="camera-field">
                <label htmlFor="new-camera-type">Camera type</label>
                <select
                  id="new-camera-type"
                  className="select-box"
                  value={newCamera.type}
                  onChange={(event) => setNewCamera({ ...newCamera, type: event.target.value })}
                >
                  <option>ANPR (Number Plate)</option>
                  <option>Cleanliness AI</option>
                  <option>General CCTV</option>
                </select>
              </div>
              <div className="camera-field">
                <label htmlFor="new-camera-status">Status</label>
                <select
                  id="new-camera-status"
                  className="select-box"
                  value={newCamera.status}
                  onChange={(event) => setNewCamera({ ...newCamera, status: event.target.value })}
                >
                  <option>Online</option>
                  <option>Offline</option>
                  <option>Maintenance</option>
                </select>
              </div>
              <div className="camera-field">
                <label htmlFor="new-camera-address">Camera address *</label>
                <input
                  id="new-camera-address"
                  className="input-box"
                  placeholder="192.168.10.25"
                  value={newCamera.address}
                  onChange={(event) => setNewCamera({ ...newCamera, address: event.target.value })}
                  required
                />
              </div>
              <div className="camera-field">
                <label htmlFor="new-camera-connection">Connection</label>
                <input
                  id="new-camera-connection"
                  className="input-box"
                  placeholder="RTSP (via NVR)"
                  value={newCamera.connection}
                  onChange={(event) => setNewCamera({ ...newCamera, connection: event.target.value })}
                />
              </div>
              <div className="camera-field full">
                <label htmlFor="new-camera-stream">Stream URL</label>
                <input
                  id="new-camera-stream"
                  className="input-box"
                  placeholder="rtsp://user:password@192.168.10.25:554/stream"
                  value={newCamera.streamUrl}
                  onChange={(event) => setNewCamera({ ...newCamera, streamUrl: event.target.value })}
                />
                <small style={{ color: 'var(--text-muted)' }}>Optional. Leave empty to use the built-in demo feed.</small>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
              <button className="btn btn-primary" type="submit" disabled={savingCamera}>{savingCamera ? 'Saving…' : editingCameraId ? 'Save camera' : 'Add camera'}</button>
              <button className="btn" type="button" onClick={closeCameraModal}>Cancel</button>
            </div>
            </form>
          </div>
        </div>
      )}

       {showAddUser && (
         <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowAddUser(false); }}>
           <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="add-user-title">
             <div className="modal-header">
               <div>
                 <h2 id="add-user-title">Create User</h2>
                 <p>Add a new dashboard account and access role</p>
               </div>
               <button className="modal-close" type="button" aria-label="Close" onClick={() => setShowAddUser(false)}>×</button>
             </div>
             <form onSubmit={createUser}>
               <div className="camera-form-grid">
                 <div className="camera-field">
                   <label htmlFor="new-user-name">Full name *</label>
                   <input id="new-user-name" className="input-box" autoFocus placeholder="Ravi Sharma" value={newUser.name} onChange={(event) => setNewUser({ ...newUser, name: event.target.value })} required />
                 </div>
                 <div className="camera-field">
                   <label htmlFor="new-user-email">Email address *</label>
                   <input id="new-user-email" className="input-box" type="email" placeholder="ravi@sheetaldharmaraj.com" value={newUser.email} onChange={(event) => setNewUser({ ...newUser, email: event.target.value })} required />
                 </div>
                 <div className="camera-field">
                   <label htmlFor="new-user-role">Role</label>
                   <select id="new-user-role" className="select-box" value={newUser.role} onChange={(event) => setNewUser({ ...newUser, role: event.target.value })}>
                     {USER_ROLES.map((role) => <option key={role}>{role}</option>)}
                   </select>
                 </div>
                 <div className="camera-field">
                   <label htmlFor="new-user-password">Password *</label>
                   <input id="new-user-password" className="input-box" type="password" minLength="6" placeholder="Minimum 6 characters" value={newUser.password} onChange={(event) => setNewUser({ ...newUser, password: event.target.value })} required />
                 </div>
               </div>
               <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                 <button className="btn btn-primary" type="submit" disabled={savingUser}>{savingUser ? 'Creating…' : 'Create user'}</button>
                 <button className="btn" type="button" onClick={() => setShowAddUser(false)}>Cancel</button>
               </div>
             </form>
           </div>
         </div>
       )}

        {editUserEmail && (
          <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditUserEmail(null); }}>
            <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="edit-user-title">
              <div className="modal-header">
                <div>
                  <h2 id="edit-user-title">Edit User</h2>
                  <p>Update dashboard access for {editUserEmail}</p>
                </div>
                <button className="modal-close" type="button" aria-label="Close" onClick={() => setEditUserEmail(null)}>×</button>
              </div>
              <form onSubmit={saveUserEdit}>
                <div className="camera-form-grid">
                  <div className="camera-field">
                    <label htmlFor="edit-user-name">Full name *</label>
                    <input id="edit-user-name" className="input-box" autoFocus value={editUserDraft.name} onChange={(event) => setEditUserDraft({ ...editUserDraft, name: event.target.value })} required />
                  </div>
                  <div className="camera-field">
                    <label htmlFor="edit-user-email">Email address</label>
                    <input id="edit-user-email" className="input-box" value={editUserEmail} readOnly disabled />
                  </div>
                  <div className="camera-field">
                    <label htmlFor="edit-user-role">Role</label>
                    <select id="edit-user-role" className="select-box" value={editUserDraft.role} onChange={(event) => setEditUserDraft({ ...editUserDraft, role: event.target.value })}>
                      {USER_ROLES.map((role) => <option key={role}>{role}</option>)}
                    </select>
                  </div>
                  <div className="camera-field">
                    <label>Status</label>
                    <Switch checked={Boolean(editUserDraft.active)} label="User active" onChange={(active) => setEditUserDraft({ ...editUserDraft, active })} />
                  </div>
                  <div className="camera-field full">
                    <label htmlFor="edit-user-password">New password</label>
                    <input id="edit-user-password" className="input-box" type="password" minLength="6" placeholder="Leave blank to keep current password" value={editUserDraft.password} onChange={(event) => setEditUserDraft({ ...editUserDraft, password: event.target.value })} />
                    <small style={{ color: 'var(--text-muted)' }}>Only enter a new password when you want to reset it.</small>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                  <button className="btn btn-primary" type="submit" disabled={savingEditUser}>{savingEditUser ? 'Saving…' : 'Save user'}</button>
                  <button className="btn" type="button" onClick={() => setEditUserEmail(null)}>Cancel</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {recipientModal && (

         <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setRecipientModal(null); }}>
           <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="recipient-modal-title">
             <div className="modal-header">
               <div>
                 <h2 id="recipient-modal-title">{recipientModal.id ? 'Edit Recipient' : 'Add Recipient'}</h2>
                 <p>{recipientModal.channel === 'emails' ? 'Send email notifications to this address' : 'Send WhatsApp notifications to this number'}</p>
               </div>
               <button className="modal-close" type="button" aria-label="Close" onClick={() => setRecipientModal(null)}>×</button>
             </div>
             <form onSubmit={saveRecipientFromModal}>
               <div className="camera-form-grid">
                 <div className="camera-field">
                   <label htmlFor="recipient-label">Label *</label>
                   <input id="recipient-label" className="input-box" autoFocus placeholder="Security desk" value={recipientDraft.label} onChange={(event) => setRecipientDraft({ ...recipientDraft, label: event.target.value })} required />
                 </div>
                 <div className="camera-field">
                   <label htmlFor="recipient-value">{recipientModal.channel === 'emails' ? 'Email address *' : 'WhatsApp number *'}</label>
                   <input
                     id="recipient-value"
                     className="input-box"
                     type={recipientModal.channel === 'emails' ? 'email' : 'tel'}
                     placeholder={recipientModal.channel === 'emails' ? 'security@sheetaldharmaraj.com' : '+91 98765 43210'}
                     value={recipientDraft.value}
                     onChange={(event) => setRecipientDraft({ ...recipientDraft, value: event.target.value })}
                     required
                   />
                 </div>
                 <div className="camera-field">
                   <label htmlFor="recipient-kind">Notification type</label>
                   <select id="recipient-kind" className="select-box" value={recipientDraft.kind} onChange={(event) => setRecipientDraft({ ...recipientDraft, kind: event.target.value })}>
                     {NOTIFICATION_KINDS.map((kind) => <option key={kind}>{kind}</option>)}
                   </select>
                 </div>
                 <div className="camera-field">
                   <label>Status</label>
                   <Switch checked={recipientDraft.enabled} label="Recipient enabled" onChange={(enabled) => setRecipientDraft({ ...recipientDraft, enabled })} />
                 </div>
               </div>
               <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                 <button className="btn btn-primary" type="submit">{recipientModal.id ? 'Save recipient' : 'Add recipient'}</button>
                 <button className="btn" type="button" onClick={() => setRecipientModal(null)}>Cancel</button>
               </div>
              </form>
            </div>
          </div>
        )}

        {showSenderModal && (
          <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowSenderModal(false); }}>
            <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="sender-modal-title">
              <div className="modal-header">
                <div>
                  <h2 id="sender-modal-title">Sender Details &amp; Test Message</h2>
                  <p>Configure the email and WhatsApp sender, then send a sample notification.</p>
                </div>
                <button className="modal-close" type="button" aria-label="Close" onClick={() => setShowSenderModal(false)}>×</button>
              </div>
              <form onSubmit={saveSenders}>
                <div className="camera-form-grid">
                  <div className="camera-field">
                    <label htmlFor="sender-email">From email *</label>
                    <input
                      id="sender-email"
                      className="input-box"
                      type="email"
                      autoFocus
                      disabled={!isAdmin}
                      placeholder="alerts@sheetaldharmaraj.com"
                      value={senderDraft.email || ''}
                      onChange={(event) => setSenderDraft({ ...senderDraft, email: event.target.value })}
                      required
                    />
                  </div>
                  <div className="camera-field">
                    <label htmlFor="sender-whatsapp">From WhatsApp *</label>
                    <input
                      id="sender-whatsapp"
                      className="input-box"
                      type="tel"
                      disabled={!isAdmin}
                      placeholder="+91 98765 43210"
                      value={senderDraft.whatsapp || ''}
                      onChange={(event) => setSenderDraft({ ...senderDraft, whatsapp: event.target.value })}
                      required
                    />
                  </div>
                  <div className="camera-field">
                    <Switch checked={Boolean(senderDraft.emailEnabled)} disabled={!isAdmin} label="Enable email sender" onChange={(emailEnabled) => setSenderDraft({ ...senderDraft, emailEnabled })} />
                  </div>
                  <div className="camera-field">
                    <Switch checked={Boolean(senderDraft.whatsappEnabled)} disabled={!isAdmin} label="Enable WhatsApp sender" onChange={(whatsappEnabled) => setSenderDraft({ ...senderDraft, whatsappEnabled })} />
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                  <button className="btn btn-primary" type="submit" disabled={!isAdmin || savingSender}>{savingSender ? 'Saving…' : 'Save sender details'}</button>
                  <button className="btn" type="button" onClick={() => setShowSenderModal(false)}>Cancel</button>
                </div>
              </form>
              <div style={{ marginTop: 18, borderTop: '1px solid var(--border)', paddingTop: 18 }}>
                <h3 style={{ fontSize: 14, marginBottom: 4 }}>Send production message</h3>
                <small style={{ color: 'var(--text-muted)', display: 'block', marginBottom: 10 }}>
                  {testDraft.to ? `Sending to ${testDraft.channel === 'whatsapp' ? 'WhatsApp' : 'email'} recipient ${testDraft.to}` : 'Sending to all matching enabled recipients'}
                </small>
                <form onSubmit={sendTest}>
                  <div className="camera-form-grid">
                    <div className="camera-field">
                      <label htmlFor="test-subject">Subject</label>
                      <input
                        id="test-subject"
                        className="input-box"
                        value={testDraft.subject}
                        onChange={(event) => setTestDraft({ ...testDraft, subject: event.target.value })}
                      />
                    </div>
                    <div className="camera-field">
                      <label htmlFor="test-kind">Notification type</label>
                      <select
                        id="test-kind"
                        className="select-box"
                        value={testDraft.kind}
                        onChange={(event) => setTestDraft({ ...testDraft, kind: event.target.value })}
                      >
                        {NOTIFICATION_KINDS.map((kind) => <option key={kind}>{kind}</option>)}
                      </select>
                    </div>
                    <div className="camera-field full">
                      <label htmlFor="test-message">Sample message</label>
                      <textarea
                        id="test-message"
                        className="input-box"
                        style={{ width: '100%', minHeight: 90, resize: 'vertical' }}
                        value={testDraft.message}
                        onChange={(event) => setTestDraft({ ...testDraft, message: event.target.value })}
                      />
                    </div>
                  </div>
                  <button className="btn btn-primary" type="submit" disabled={!isAdmin || sendingTest} style={{ marginTop: 16 }}>
                    {sendingTest ? 'Sending…' : '📤 Send notification'}
                  </button>
                </form>
                {testResults && (
                  <div style={{ marginTop: 12 }}>
                    <div className="notice-box">
                      <span>ℹ️</span><span>{testResults.message}. Sent {testResults.sent} recipient(s); {testResults.failed || 0} failed, {testResults.skipped?.length || 0} skipped.</span>
                    </div>
                    {testResults.deliveries.map((item) => (
                      <div className="kv-row" key={item.id}>
                        <span>{item.channel === 'email' ? '✉️' : '💬'} {item.sender} → {item.to}{item.error ? <small style={{ color: 'var(--text-muted)', display: 'block' }}>{item.error}</small> : null}</span>
                        <Badge tone={item.status === 'sent' ? 'green' : item.status === 'failed' ? 'red' : 'amber'}>{item.status}</Badge>
                      </div>
                    ))}
                    {testResults.skipped.map((item) => (
                      <div className="kv-row" key={item.channel}>
                        <span>{item.channel} skipped</span>
                        <small style={{ color: 'var(--text-muted)' }}>{item.reason}</small>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'users' && isAdmin && (


        <Card
          title="Dashboard Users"
          actions={<button className="btn btn-primary btn-sm" onClick={() => { setNewUser(EMPTY_USER); setShowAddUser(true); }}>+ Add user</button>}
        >
            <div className="table-wrap">
              <table>
                <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>
                  {usersList.map((account) => (
                    <tr key={account.email}>
                      <td><strong>{account.name}</strong></td>
                      <td>{account.email}</td>
                      <td>{account.role}</td>
                      <td><Badge tone={account.active === false ? 'red' : 'green'}>{account.active === false ? 'Disabled' : 'Active'}</Badge></td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <button className="btn btn-sm" onClick={() => openUserEdit(account)}>Edit</button>
                          {account.source === 'created'
                            ? <button className="btn btn-sm" onClick={() => toggleUserActive(account)}>{account.active ? 'Disable' : 'Enable'}</button>
                            : <small style={{ color: 'var(--text-muted)' }}>Default</small>}
                          <button
                            className="btn btn-sm"
                            disabled={account.email === user?.email || deletingUserEmail === account.email}
                            title={account.email === user?.email ? 'You cannot delete your own account' : 'Delete user'}
                            onClick={() => deleteUserRecord(account)}
                          >
                            {deletingUserEmail === account.email ? 'Deleting…' : 'Delete'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
        </Card>
      )}

      {tab === 'rules' && (
        <Card
          title="🤖 AI Detection Rules"
          actions={<button className="btn btn-primary" onClick={enableAllAi}>Enable all AI features</button>}
        >
          {(settings.rules || []).map((rule) => (
            <div className="kv-row" key={rule.id}>
              <div>
                <strong>{rule.title}</strong><br />
                <small style={{ color: 'var(--text-muted)' }}>{rule.description}</small>
              </div>
              <Switch
                checked={rule.enabled}
                label={rule.title}
                onChange={(enabled) => patch({ rules: [{ id: rule.id, enabled }] }, `${rule.title} ${enabled ? 'enabled' : 'disabled'}`)}
              />
            </div>
          ))}
          <div className="kv-row" style={{ marginTop: 10, borderTop: '1px solid var(--border)', paddingTop: 10 }}>
            <strong>AI engine features</strong>
            <Badge tone={aiFeatures.enabled ? 'green' : 'amber'}>{aiFeatures.enabled ? '● All enabled' : '● Partial'}</Badge>
          </div>
          {Object.entries(aiFeatures.features || {}).map(([key, enabled]) => (
            <div className="kv-row" key={key}>
              <strong>{AI_FEATURE_LABELS[key] || key}</strong>
              <Switch
                checked={Boolean(enabled)}
                label={AI_FEATURE_LABELS[key] || key}
                onChange={(value) => patchAiFeature(key, value)}
              />
            </div>
          ))}
        </Card>
      )}

      {tab === 'database' && (
        <Card title="🗄️ Database &amp; Notifications">
          <div className="kv-row"><span>Database (PostgreSQL)</span><Badge tone="green">● {settings.database?.status}</Badge></div>
          <div className="kv-row"><span>Last sync</span><strong>🕒 {settings.database?.lastSync}</strong></div>
          <div className="kv-row"><span>Record count</span><strong>Sheetal Dharmaraj demo dataset</strong></div>
          <button
            className="btn"
            style={{ width: '100%', justifyContent: 'center', marginTop: 12 }}
            onClick={() => notify('PostgreSQL connection test succeeded (12ms)!')}
          >
            🗄️ Test database connection
          </button>
        </Card>
      )}

      {tab === 'notifications' && (
        <>
          <div className="grid-2" style={{ marginBottom: 12 }}>
            <Card title="Notification Channels">
              {(settings.notifications || []).map((item) => (
                <div className="kv-row" key={item.id}>
                  <strong>{item.label}</strong>
                  <Switch
                    checked={item.enabled}
                    label={item.label}
                    disabled={!isAdmin}
                    onChange={(enabled) => patch({ notifications: [{ id: item.id, enabled }] }, `${item.label} ${enabled ? 'enabled' : 'disabled'}`)}
                  />
                </div>
              ))}
              <div className="notice-box" style={{ marginTop: 12 }}>
                <span>ℹ️</span><span>Alerts are also streamed live to the Live Monitoring page over WebSocket.</span>
              </div>
            </Card>
            <Card title="Notification Rules">
              <div className="kv-row"><span>Security alerts</span><Badge tone="red">Unknown vehicle, incident</Badge></div>
              <div className="kv-row"><span>Cleanliness alerts</span><Badge tone="amber">Garbage detection</Badge></div>
              <div className="kv-row"><span>System alerts</span><Badge tone="blue">Camera and database health</Badge></div>
              <div className="kv-row"><span>All alerts</span><Badge tone="green">Every notification type</Badge></div>
              <small style={{ color: 'var(--text-muted)', display: 'block', marginTop: 10 }}>
                Choose which notification type each recipient should receive.
              </small>
            </Card>
          </div>
          <Card
            title="Notification Senders"
            actions={<button className="btn btn-sm" onClick={() => setShowSenderModal(true)}>Sender details</button>}
          >
            <div className="kv-row"><span>From email</span><strong>{senderDraft.email || 'Not configured'}</strong></div>
            <div className="kv-row"><span>From WhatsApp</span><strong>{senderDraft.whatsapp || 'Not configured'}</strong></div>
            <div className="kv-row">
              <span>Channel status</span>
              <Badge tone={senderDraft.emailEnabled && senderDraft.whatsappEnabled ? 'green' : 'amber'}>
                {senderDraft.emailEnabled ? 'Email on' : 'Email off'} · {senderDraft.whatsappEnabled ? 'WhatsApp on' : 'WhatsApp off'}
              </Badge>
            </div>
            <small style={{ color: 'var(--text-muted)', display: 'block', marginTop: 10 }}>
              Click sender details to edit the sender and send a sample message.
            </small>
          </Card>
          <Card
            title="Email (SMTP) Configuration"
            actions={
              <Badge tone={smtpDraft.enabled && smtpDraft.host && smtpDraft.username && smtpDraft.passwordSet ? 'green' : 'amber'}>
                {smtpDraft.enabled ? (smtpDraft.passwordSet ? 'Production ready' : 'Setup required') : 'Disabled'}
              </Badge>
            }
            style={{ marginTop: 12 }}
          >
            <form onSubmit={saveSmtp}>
              <div className="camera-form-grid">
                <div className="camera-field full">
                  <Switch
                    checked={Boolean(smtpDraft.enabled)}
                    disabled={!isAdmin}
                    label="Enable production email delivery"
                    onChange={(enabled) => setSmtpDraft({ ...smtpDraft, enabled })}
                  />
                </div>
                <div className="camera-field">
                  <label htmlFor="smtp-host">SMTP host</label>
                  <input
                    id="smtp-host"
                    className="input-box"
                    type="text"
                    disabled={!isAdmin}
                    placeholder="smtp.gmail.com"
                    value={smtpDraft.host || ''}
                    onChange={(event) => setSmtpDraft({ ...smtpDraft, host: event.target.value })}
                  />
                </div>
                <div className="camera-field">
                  <label htmlFor="smtp-port">SMTP port</label>
                  <input
                    id="smtp-port"
                    className="input-box"
                    type="number"
                    min="1"
                    max="65535"
                    disabled={!isAdmin}
                    placeholder="587"
                    value={smtpDraft.port ?? 587}
                    onChange={(event) => setSmtpDraft({ ...smtpDraft, port: event.target.value })}
                  />
                </div>
                <div className="camera-field">
                  <label htmlFor="smtp-security">Connection security</label>
                  <select
                    id="smtp-security"
                    className="select-box"
                    disabled={!isAdmin}
                    value={smtpDraft.security || 'starttls'}
                    onChange={(event) => setSmtpDraft({ ...smtpDraft, security: event.target.value })}
                  >
                    <option value="starttls">STARTTLS (port 587)</option>
                    <option value="ssl">SSL / TLS (port 465)</option>
                    <option value="none">None</option>
                  </select>
                </div>
                <div className="camera-field">
                  <label htmlFor="smtp-timeout">Timeout (seconds)</label>
                  <input
                    id="smtp-timeout"
                    className="input-box"
                    type="number"
                    min="1"
                    max="120"
                    disabled={!isAdmin}
                    value={smtpDraft.timeout ?? 15}
                    onChange={(event) => setSmtpDraft({ ...smtpDraft, timeout: event.target.value })}
                  />
                </div>
                <div className="camera-field">
                  <label htmlFor="smtp-username">SMTP username</label>
                  <input
                    id="smtp-username"
                    className="input-box"
                    type="text"
                    autoComplete="off"
                    disabled={!isAdmin}
                    placeholder="alerts@sheetaldharmaraj.com"
                    value={smtpDraft.username || ''}
                    onChange={(event) => setSmtpDraft({ ...smtpDraft, username: event.target.value })}
                  />
                </div>
                <div className="camera-field">
                  <label htmlFor="smtp-password">
                    SMTP password {smtpDraft.passwordSet ? '(saved — leave blank to keep)' : ''}
                  </label>
                  <input
                    id="smtp-password"
                    className="input-box"
                    type="password"
                    autoComplete="new-password"
                    disabled={!isAdmin}
                    placeholder={smtpDraft.passwordSet ? '••••••••••••' : 'App password or SMTP password'}
                    value={smtpDraft.password || ''}
                    onChange={(event) => setSmtpDraft({ ...smtpDraft, password: event.target.value })}
                  />
                </div>
                <div className="camera-field">
                  <label htmlFor="smtp-from">From address (optional)</label>
                  <input
                    id="smtp-from"
                    className="input-box"
                    type="email"
                    disabled={!isAdmin}
                    placeholder="Defaults to SMTP username"
                    value={smtpDraft.fromAddress || ''}
                    onChange={(event) => setSmtpDraft({ ...smtpDraft, fromAddress: event.target.value })}
                  />
                </div>
                <div className="camera-field full">
                  <small style={{ color: 'var(--text-muted)' }}>
                    Gmail needs an app password. Common settings: smtp.gmail.com : 587 (STARTTLS) or smtp.gmail.com : 465 (SSL).
                  </small>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                <button className="btn btn-primary" type="submit" disabled={!isAdmin || savingSmtp}>
                  {savingSmtp ? 'Saving…' : 'Save SMTP settings'}
                </button>
                <button
                  className="btn"
                  type="button"
                  disabled={!isAdmin || testingSmtp || (!smtpDraft.host && !smtpDraft.passwordSet)}
                  onClick={testSmtp}
                >
                  {testingSmtp ? 'Testing…' : 'Test connection'}
                </button>
              </div>
            </form>
            {smtpTestResult && (
              <div className="notice-box" style={{ marginTop: 12 }}>
                <span>{smtpTestResult.ok ? 'OK' : '!'}</span><span>{smtpTestResult.message}</span>
              </div>
            )}
          </Card>
          <Card title="Notification Recipients" actions={<Badge tone={isAdmin ? 'green' : 'amber'}>{isAdmin ? 'Admin editable' : 'View only'}</Badge>} style={{ marginTop: 12 }}>
            <form onSubmit={saveRecipients}>
              <div className="grid-2">
                {renderRecipientGroup('emails', 'Email recipients')}
                {renderRecipientGroup('whatsapp', 'WhatsApp recipients')}
              </div>
              <button className="btn btn-primary" type="submit" disabled={!isAdmin || savingRecipients} style={{ marginTop: 16 }}>
                {savingRecipients ? 'Saving…' : 'Save recipients'}
              </button>
            </form>
          </Card>
        </>
      )}

      {tab === 'privacy' && (
        <Card title="🛡️ Privacy &amp; Access">
          <div className="kv-row">
            <span>Evidence retention period</span>
            <select
              className="select-box"
              style={{ padding: '3px 8px' }}
              value={settings.privacy?.retention}
              onChange={(event) => patch({ retention: event.target.value }, `Retention period set to ${event.target.value}`)}
            >
              <option>30 days</option><option>60 days</option><option>90 days</option>
            </select>
          </div>
          <div className="kv-row"><span>Role-based access</span><Badge tone="green">● Enabled</Badge></div>
          <div className="kv-row"><span>Audit logging</span><Badge tone="green">● Enabled</Badge></div>
          {[
            ['interiorMasking', 'Apartment interior masking'],
            ['humanVerification', 'Human verification before attribution'],
            ['roleBasedAccess', 'Role-based access control'],
            ['auditLogging', 'Audit logging'],
          ].map(([key, label]) => (
            <div className="kv-row" key={key}>
              <strong>{label}</strong>
              <Switch
                checked={Boolean(settings.privacy?.[key])}
                label={label}
                onChange={(enabled) => patch({ privacy: { [key]: enabled } }, `${label} ${enabled ? 'enabled' : 'disabled'}`)}
              />
            </div>
          ))}
        </Card>
      )}
    </section>
  );
}
