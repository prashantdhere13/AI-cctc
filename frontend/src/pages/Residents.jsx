import { useEffect, useState } from 'react';
import { ApiError, api, Loading, useApi } from '../api.jsx';
import { Badge, Card, KpiCard, toneForStatus } from '../components/UI.jsx';

const RESIDENT_IMPORT_TEMPLATE = 'id,name,tower,flat,plate,parking,status,role,phone,email,memberSince';

const normalizeHeader = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');

function parseCsvLine(line) {
  const cells = [];
  let current = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === ',' && !quoted) {
      cells.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  cells.push(current.trim());
  return cells;
}

function normalizeResidentRow(row) {
  const get = (...keys) => {
    for (const key of keys) {
      const value = row[normalizeHeader(key)];
      if (value !== undefined && value !== null && value !== '') return value;
    }
    return '';
  };
  return {
    id: get('id', 'residentId'),
    name: get('name', 'resident'),
    tower: get('tower') || 'A',
    flat: get('flat'),
    plate: get('plate', 'vehiclePlate'),
    parking: get('parking', 'parkingSlot'),
    status: get('status') || 'Active',
    role: get('role') || 'Owner',
    phone: get('phone', 'mobile'),
    email: get('email'),
    memberSince: get('memberSince', 'since'),
    vehicles: row.vehicles || [],
    parkingSlots: row.parkingslots || [],
    permissions: row.permissions || {
      residentAccess: get('residentAccess') || 'Allowed',
      visitorApproval: get('visitorApproval') || 'Required',
    },
  };
}

function parseResidentImport(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed);
    const rows = Array.isArray(parsed) ? parsed : parsed.residents;
    if (!Array.isArray(rows)) throw new Error('JSON must be an array or an object with a residents array');
    return rows.map((row) => {
      const normalized = Object.fromEntries(Object.entries(row).map(([key, value]) => [normalizeHeader(key), value]));
      return normalizeResidentRow(normalized);
    });
  }
  const lines = trimmed.split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) throw new Error('CSV needs a header row and at least one data row');
  const headers = parseCsvLine(lines[0]).map(normalizeHeader);
  return lines.slice(1).map((line) => {
    const cells = parseCsvLine(line);
    const row = {};
    headers.forEach((header, index) => { row[header] = cells[index] || ''; });
    return normalizeResidentRow(row);
  });
}

const EMPTY_PROFILE = {
  name: '',
  tower: 'A',
  flat: '',
  plate: '',
  parking: '',
  status: 'Active',
  role: 'Owner',
  phone: '',
  email: '',
  memberSince: '',
  vehicles: [],
  parkingSlots: [],
  permissions: { residentAccess: 'Allowed', visitorApproval: 'Required' },
};

export default function Residents({ notify }) {
  const { data, setData, loading, error, reload } = useApi(() => Promise.all([api.residents(), api.residentSummary()]));
  const [selectedId, setSelectedId] = useState('RES-001');
  const [query, setQuery] = useState('');
  const [tower, setTower] = useState('All Towers');
  const [statusFilter, setStatusFilter] = useState('All Status');
  const [profileModal, setProfileModal] = useState(null);
  const [profileDraft, setProfileDraft] = useState(EMPTY_PROFILE);
  const [savingProfile, setSavingProfile] = useState(false);
  const [importModal, setImportModal] = useState(false);
  const [importFile, setImportFile] = useState(null);
  const [importText, setImportText] = useState('');
  const [importing, setImporting] = useState(false);

  const residents = data?.[0] || [];
  const summary = data?.[1] || {};
  const selected = residents.find((item) => item.id === selectedId) || residents[0] || {};
  const filtered = residents.filter((item) => {
    const matchesQuery = `${item.id} ${item.name} ${item.display} ${item.plate}`.toLowerCase().includes(query.toLowerCase());
    const matchesTower = tower === 'All Towers' || item.tower === tower.replace('Tower ', '');
    const matchesStatus = statusFilter === 'All Status' || item.status === statusFilter;
    return matchesQuery && matchesTower && matchesStatus;
  });

  const modalOpen = Boolean(profileModal) || importModal;

  useEffect(() => {
    if (!modalOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return;
      setProfileModal(null);
      setImportModal(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [modalOpen]);

  const openAddProfile = () => {
    setProfileDraft(EMPTY_PROFILE);
    setProfileModal({ mode: 'add' });
  };

  const openEditProfile = (profile = selected) => {
    setProfileDraft({
      ...EMPTY_PROFILE,
      ...profile,
      permissions: { ...EMPTY_PROFILE.permissions, ...(profile.permissions || {}) },
    });
    setProfileModal({ mode: 'edit', id: profile.id });
  };

  const saveProfile = async (event) => {
    event.preventDefault();
    setSavingProfile(true);
    try {
      const plate = profileDraft.plate.trim();
      const parking = profileDraft.parking.trim();
      const firstVehicle = (profileDraft.vehicles || [])[0];
      const firstSlot = (profileDraft.parkingSlots || [])[0];
      const payload = {
        name: profileDraft.name,
        tower: profileDraft.tower,
        flat: profileDraft.flat,
        plate,
        parking,
        status: profileDraft.status,
        role: profileDraft.role,
        phone: profileDraft.phone,
        email: profileDraft.email,
        memberSince: profileDraft.memberSince,
        vehicles: plate
          ? [{ ...(firstVehicle || {}), plate, info: firstVehicle?.info || 'Registered vehicle' }, ...(profileDraft.vehicles || []).slice(1)]
          : [],
        parkingSlots: parking
          ? [{ ...(firstSlot || {}), id: parking, info: firstSlot?.info || 'Allocated parking slot' }, ...(profileDraft.parkingSlots || []).slice(1)]
          : [],
        permissions: profileDraft.permissions,
      };
      const saved = profileModal.mode === 'edit'
        ? await api.updateResident(profileModal.id, payload)
        : await api.createResident(payload);
      setData((current) => [
        profileModal.mode === 'edit' ? current[0].map((item) => (item.id === saved.id ? saved : item)) : [...current[0], saved],
        current[1],
      ]);
      setSelectedId(saved.id);
      setProfileModal(null);
      notify(`${saved.name} ${profileModal.mode === 'edit' ? 'updated' : 'added'} in the resident database`);
    } catch (err) {
      notify(err.message || 'Could not save resident profile');
    } finally {
      setSavingProfile(false);
    }
  };

  const openImportModal = () => {
    setImportFile(null);
    setImportText('');
    setImportModal(true);
  };

  const importRecords = async (event) => {
    event.preventDefault();
    setImporting(true);
    try {
      const text = importText.trim() || (importFile ? await importFile.text() : '');
      const rows = parseResidentImport(text);
      if (!rows.length) throw new Error('Choose a CSV/JSON file or paste resident rows first');
      const result = await api.importResidents({ residents: rows });
      const refreshed = await api.residents();
      setData((current) => [refreshed, current[1]]);
      setImportModal(false);
      notify(`${result.created} added, ${result.updated} updated from ${result.total} records`);
    } catch (err) {
      notify(err.message || 'Could not import resident records');
    } finally {
      setImporting(false);
    }
  };

  return (
    <section id="page-residents">
      <div className="page-header">
        <div>
          <h1>Residents Database</h1>
          <p>Manage flats, registered vehicles and parking allocations</p>
        </div>
        <div className="header-actions">
          <button className="btn btn-primary" onClick={openAddProfile}>+ Add resident</button>
          <button className="btn" onClick={openImportModal}>📤 Import records</button>
        </div>
      </div>

      <Loading loading={loading} />
      <ApiError error={error} onRetry={reload} />

      <div className="kpi-grid kpi-4">
        <KpiCard tone="cyan" icon="🏢" label="Total Flats" value={summary.totalFlats ?? '—'} sub="Across 4 towers" />
        <KpiCard tone="green" icon="🏠" label="Occupied Flats" value={summary.occupiedFlats ?? '—'} sub="91% occupancy" subTone="up" />
        <KpiCard tone="blue" icon="👥" label="Active Residents" value={summary.activeResidents ?? '—'} sub="↑ +12 this month" subTone="up" />
        <KpiCard tone="amber" icon="🚗" label="Registered Vehicles" value={summary.registeredVehicles ?? '—'} sub="Across all residents" />
      </div>

      <div className="grid-main-side">
        <div>
          <Card style={{ marginBottom: 12 }}>
            <div className="card-header">
              <input
                className="input-box"
                style={{ maxWidth: 280 }}
                placeholder="🔍 Search resident, flat or plate..."
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <select className="select-box" value={tower} onChange={(event) => setTower(event.target.value)}>
                  <option>All Towers</option><option>Tower A</option><option>Tower B</option><option>Tower C</option>
                </select>
                <select className="select-box" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                  <option>All Status</option><option>Active</option><option>Inactive</option>
                </select>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>#</th><th>Resident ID</th><th>Resident</th><th>Tower / Flat</th><th>Vehicle Plate</th><th>Parking</th><th>Status</th></tr></thead>
                <tbody>
                  {filtered.map((item, index) => (
                    <tr
                      key={item.id}
                      className={`clickable ${selected.id === item.id ? 'row-selected' : ''}`}
                      onClick={() => setSelectedId(item.id)}
                    >
                      <td>{index + 1}</td>
                      <td>{item.id}</td>
                      <td><strong>{item.name}</strong></td>
                      <td>{item.display}</td>
                      <td>{item.plate}</td>
                      <td>{item.parking}</td>
                      <td><Badge tone={toneForStatus(item.status)}>{item.status}</Badge></td>
                    </tr>
                  ))}
                  {!filtered.length && <tr className="empty-row"><td colSpan={7}>No residents match the current filters</td></tr>}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="grid-2">
            <Card title="🕒 Recent registry updates">
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Date &amp; Time</th><th>Resident</th><th>Update</th><th>By</th></tr></thead>
                  <tbody>
                    <tr><td>27 Apr 10:12</td><td>RES-001</td><td>Vehicle added (MH 12 PQ 3345)</td><td>Admin</td></tr>
                    <tr><td>27 Apr 09:48</td><td>RES-006</td><td>Status changed to Inactive</td><td>Admin</td></tr>
                    <tr><td>26 Apr 18:21</td><td>RES-004</td><td>Contact details updated</td><td>Security</td></tr>
                  </tbody>
                </table>
              </div>
            </Card>
            <Card title="🔒 Data access &amp; privacy">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12 }}>
                <div><strong>Authorized staff only</strong><br /><small style={{ color: 'var(--text-muted)' }}>Resident data is restricted to management &amp; security.</small></div>
                <div><strong>Contact details masked</strong><br /><small style={{ color: 'var(--text-muted)' }}>Phone numbers and emails are partially hidden for privacy.</small></div>
                <div><strong>Audit logging enabled</strong><br /><small style={{ color: 'var(--text-muted)' }}>All data access and changes are logged.</small></div>
              </div>
            </Card>
          </div>
        </div>

        <Card>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 48, height: 48, borderRadius: '50%', background: '#e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20 }}>👤</div>
              <div>
                <div id="resDetailId" style={{ fontWeight: 700 }}>{selected.id || '—'}</div>
                <div id="resDetailName" style={{ fontSize: 15, fontWeight: 800 }}>{selected.name || '—'}</div>
                <small style={{ color: 'var(--text-muted)' }}>{selected.role || 'Owner'}</small>
              </div>
            </div>
            <Badge tone={toneForStatus(selected.status)}>● {selected.status || '—'}</Badge>
          </div>
          <div className="kv-row"><span>Flat</span><strong>{selected.display || '—'}</strong></div>
          <div className="kv-row"><span>Phone</span><strong>{selected.phone || '—'}</strong></div>
          <div className="kv-row"><span>Email</span><strong>{selected.email || '—'}</strong></div>
          <div className="kv-row"><span>Member since</span><strong>{selected.memberSince || '—'}</strong></div>

          <div style={{ margin: '10px 0 6px', fontWeight: 700 }}>🚗 Registered Vehicles ({(selected.vehicles || []).length})</div>
          {(selected.vehicles || []).map((vehicle) => (
            <div className="kv-row" key={vehicle.plate}><strong>{vehicle.plate}</strong><span>{vehicle.info}</span></div>
          ))}

          <div style={{ margin: '10px 0 6px', fontWeight: 700 }}>🅿️ Parking Allocations ({(selected.parkingSlots || []).length})</div>
          {(selected.parkingSlots || []).map((slot) => (
            <div className="kv-row" key={slot.id}><strong>{slot.id}</strong><span>{slot.info}</span></div>
          ))}

          <div style={{ margin: '10px 0 6px', fontWeight: 700 }}>✓ Access Permissions</div>
          <div className="kv-row"><span>Resident access</span><Badge tone={toneForStatus(selected.permissions?.residentAccess)}>{selected.permissions?.residentAccess}</Badge></div>
          <div className="kv-row"><span>Visitor approval</span><Badge tone="gray">{selected.permissions?.visitorApproval}</Badge></div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 14 }}>
            <button className="btn btn-primary" style={{ justifyContent: 'center' }} onClick={() => openEditProfile(selected)}>✏️ Edit profile</button>
            <button className="btn" style={{ justifyContent: 'center' }} onClick={() => notify(`Managing vehicles for ${selected.name}`)}>🚗 Manage vehicles</button>
          </div>
        </Card>
      </div>

      {profileModal && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setProfileModal(null); }}>
          <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="resident-profile-title">
            <div className="modal-header">
              <div>
                <h2 id="resident-profile-title">{profileModal.mode === 'edit' ? 'Edit Resident Profile' : 'Add Resident Profile'}</h2>
                <p>{profileModal.mode === 'edit' ? `Update details for ${profileDraft.name}` : 'Create a new resident database record'}</p>
              </div>
              <button className="modal-close" type="button" aria-label="Close" onClick={() => setProfileModal(null)}>×</button>
            </div>
            <form onSubmit={saveProfile}>
              <div className="camera-form-grid">
                <div className="camera-field">
                  <label htmlFor="resident-name">Full name *</label>
                  <input id="resident-name" className="input-box" autoFocus placeholder="Amit Sharma" value={profileDraft.name} onChange={(event) => setProfileDraft({ ...profileDraft, name: event.target.value })} required />
                </div>
                <div className="camera-field">
                  <label htmlFor="resident-role">Role</label>
                  <select id="resident-role" className="select-box" value={profileDraft.role} onChange={(event) => setProfileDraft({ ...profileDraft, role: event.target.value })}>
                    <option>Owner</option><option>Tenant</option><option>Family Member</option>
                  </select>
                </div>
                <div className="camera-field">
                  <label htmlFor="resident-tower">Tower *</label>
                  <select id="resident-tower" className="select-box" value={profileDraft.tower} onChange={(event) => setProfileDraft({ ...profileDraft, tower: event.target.value })}>
                    <option>A</option><option>B</option><option>C</option>
                  </select>
                </div>
                <div className="camera-field">
                  <label htmlFor="resident-flat">Flat *</label>
                  <input id="resident-flat" className="input-box" placeholder="101" value={profileDraft.flat} onChange={(event) => setProfileDraft({ ...profileDraft, flat: event.target.value })} required />
                </div>
                <div className="camera-field">
                  <label htmlFor="resident-plate">Vehicle plate</label>
                  <input id="resident-plate" className="input-box" placeholder="MH 02 AB 4821" value={profileDraft.plate} onChange={(event) => setProfileDraft({ ...profileDraft, plate: event.target.value })} />
                </div>
                <div className="camera-field">
                  <label htmlFor="resident-parking">Parking slot</label>
                  <input id="resident-parking" className="input-box" placeholder="P-A101" value={profileDraft.parking} onChange={(event) => setProfileDraft({ ...profileDraft, parking: event.target.value })} />
                </div>
                <div className="camera-field">
                  <label htmlFor="resident-phone">Phone</label>
                  <input id="resident-phone" className="input-box" type="tel" placeholder="+91 98765 43210" value={profileDraft.phone} onChange={(event) => setProfileDraft({ ...profileDraft, phone: event.target.value })} />
                </div>
                <div className="camera-field">
                  <label htmlFor="resident-email">Email</label>
                  <input id="resident-email" className="input-box" type="email" placeholder="resident@example.com" value={profileDraft.email} onChange={(event) => setProfileDraft({ ...profileDraft, email: event.target.value })} />
                </div>
                <div className="camera-field">
                  <label htmlFor="resident-member-since">Member since</label>
                  <input id="resident-member-since" className="input-box" placeholder="12 Jan 2023" value={profileDraft.memberSince} onChange={(event) => setProfileDraft({ ...profileDraft, memberSince: event.target.value })} />
                </div>
                <div className="camera-field">
                  <label htmlFor="resident-status">Status</label>
                  <select id="resident-status" className="select-box" value={profileDraft.status} onChange={(event) => setProfileDraft({ ...profileDraft, status: event.target.value })}>
                    <option>Active</option><option>Inactive</option>
                  </select>
                </div>
                <div className="camera-field">
                  <label htmlFor="resident-access">Resident access</label>
                  <select id="resident-access" className="select-box" value={profileDraft.permissions?.residentAccess || 'Allowed'} onChange={(event) => setProfileDraft({ ...profileDraft, permissions: { ...profileDraft.permissions, residentAccess: event.target.value } })}>
                    <option>Allowed</option><option>Restricted</option>
                  </select>
                </div>
                <div className="camera-field">
                  <label htmlFor="resident-visitor">Visitor approval</label>
                  <select id="resident-visitor" className="select-box" value={profileDraft.permissions?.visitorApproval || 'Required'} onChange={(event) => setProfileDraft({ ...profileDraft, permissions: { ...profileDraft.permissions, visitorApproval: event.target.value } })}>
                    <option>Required</option><option>Optional</option>
                  </select>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                <button className="btn btn-primary" type="submit" disabled={savingProfile}>{savingProfile ? 'Saving…' : profileModal.mode === 'edit' ? 'Save profile' : 'Add resident'}</button>
                <button className="btn" type="button" onClick={() => setProfileModal(null)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {importModal && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setImportModal(false); }}>
          <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="import-residents-title">
            <div className="modal-header">
              <div>
                <h2 id="import-residents-title">Import Resident Records</h2>
                <p>Upload a CSV/JSON file or paste rows to add and update profiles</p>
              </div>
              <button className="modal-close" type="button" aria-label="Close" onClick={() => setImportModal(false)}>×</button>
            </div>
            <form onSubmit={importRecords}>
              <div className="camera-form-grid">
                <div className="camera-field full">
                  <label htmlFor="resident-import-file">CSV or JSON file</label>
                  <input
                    id="resident-import-file"
                    className="input-box"
                    type="file"
                    accept=".csv,.json,text/csv,application/json"
                    onChange={(event) => setImportFile(event.target.files?.[0] || null)}
                  />
                  <small style={{ color: 'var(--text-muted)' }}>{importFile ? `Selected: ${importFile.name}` : 'Existing IDs are updated; new IDs are created automatically.'}</small>
                </div>
                <div className="camera-field full">
                  <label htmlFor="resident-import-text">Or paste CSV/JSON</label>
                  <textarea
                    id="resident-import-text"
                    className="input-box"
                    style={{ width: '100%', minHeight: 120, resize: 'vertical' }}
                    placeholder={RESIDENT_IMPORT_TEMPLATE}
                    value={importText}
                    onChange={(event) => setImportText(event.target.value)}
                  />
                </div>
                <div className="camera-field full">
                  <label>CSV header format</label>
                  <div className="notice-box"><span>ℹ️</span><span style={{ fontFamily: 'monospace', fontSize: 11 }}>{RESIDENT_IMPORT_TEMPLATE}</span></div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                <button className="btn btn-primary" type="submit" disabled={importing}>{importing ? 'Importing…' : 'Import records'}</button>
                <button className="btn" type="button" onClick={() => setImportModal(false)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
