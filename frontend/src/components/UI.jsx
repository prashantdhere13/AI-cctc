export function Badge({ tone = 'gray', children, dot = false }) {
  return (
    <span className={`badge badge-${tone}`}>
      {dot && <span className="dot-live" />}
      {children}
    </span>
  );
}

export function toneForStatus(status) {
  const value = String(status || '').toLowerCase();
  if (['entered', 'exited', 'resolved', 'clean', 'online', 'operational', 'connected', 'active', 'ready', 'allowed', 'verified'].includes(value)) return 'green';
  if (['under review', 'review pending', 'unknown', 'inside', 'inactive', 'medium'].includes(value)) return 'amber';
  if (['open', 'high', 'offline', 'not found'].includes(value)) return 'red';
  if (['visitor', 'resident'].includes(value)) return 'blue';
  return 'gray';
}

export function KpiCard({ tone = 'cyan', icon, label, value, sub, subTone }) {
  return (
    <div className={`kpi-card ${tone}`}>
      <div className={`kpi-icon ${tone}`}>{icon}</div>
      <div>
        <div className="kpi-label">{label}</div>
        <div className="kpi-value">{value}</div>
        {sub && <div className={`kpi-sub ${subTone || ''}`}>{sub}</div>}
      </div>
    </div>
  );
}

export function Card({ title, actions, children, style, className = '' }) {
  return (
    <div className={`card ${className}`} style={style}>
      {(title || actions) && (
        <div className="card-header">
          <div className="card-title">{title}</div>
          {actions}
        </div>
      )}
      {children}
    </div>
  );
}

export function CameraHeader({ title, time, badge = 'LIVE' }) {
  return (
    <div style={{ background: '#0f294a', color: '#fff', padding: '7px 12px', display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
      <strong>{title}</strong>
      <span><span className="dot-live" /> {badge} &nbsp; {time}</span>
    </div>
  );
}

export function Switch({ checked, onChange, label, disabled = false }) {
  return (
    <label className="switch" title={label}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <span className="slider" />
    </label>
  );
}

export function EmptyRow({ columns, text = 'No matching records' }) {
  return <tr className="empty-row"><td colSpan={columns}>{text}</td></tr>;
}
