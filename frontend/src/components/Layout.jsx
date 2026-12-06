import { useEffect, useState } from 'react';
import { BuildingIcon, LeafIcon, LocationIcon, NavIcon, ShieldIcon } from './Icons.jsx';
import ThemeToggle from './ThemeToggle.jsx';

export const NAV_ITEMS = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'live', label: 'Live Monitoring' },
  { key: 'vehicles', label: 'Vehicle Logs' },
  { key: 'incidents', label: 'Incidents' },
  { key: 'cleanliness', label: 'Cleanliness' },
  { key: 'reports', label: 'Reports' },
  { key: 'residents', label: 'Residents' },
  { key: 'settings', label: 'Settings' },
];

export function Sidebar({ page, onNavigate }) {
  return (
    <aside className="sidebar">
      <div className="brand-box">
        <div className="brand-leaf"><LeafIcon /></div>
        <div className="brand-title">Sheetal Dharmaraj</div>
        <div className="brand-sub">A Better Community Together</div>
      </div>
      <ul className="nav-list" id="sidebarNav">
        {NAV_ITEMS.map((item) => (
          <li
            key={item.key}
            className={`nav-item ${page === item.key ? 'active' : ''}`}
            data-page={item.key}
            onClick={() => onNavigate(item.key)}
          >
            <NavIcon name={item.key} />
            <span>{item.label}</span>
          </li>
        ))}
      </ul>
      <div className="sidebar-footer">
        <ShieldIcon />
        <span>Safer Homes<br />Cleaner Communities<br />Brighter Tomorrows</span>
      </div>
    </aside>
  );
}

export function Topbar({ user, onLogout, darkMode, onToggleTheme }) {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  const date = now.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
  const time = now.toLocaleTimeString('en-GB', { hour12: false });
  const displayName = user?.name || 'Admin';
  const displayRole = user?.role || 'Society Manager';
  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="topbar-logo"><BuildingIcon /></div>
        <div>
          <div className="app-title">SHEETAL DHARMARAJ <span>— Security &amp; Cleanliness</span></div>
          <div className="app-tagline">AI FOR A BETTER LIVING</div>
        </div>
      </div>
      <div className="topbar-right">
        <ThemeToggle darkMode={darkMode} onToggle={onToggleTheme} />
        <div className="society-loc">
          <LocationIcon />
          <div className="society-loc-text">
            <strong>Sheetal Dharmaraj</strong>
            <small>A Better Community Together</small>
          </div>
        </div>
        <div className="datetime-pill">{date} &nbsp;|&nbsp; {time}</div>
        <div className="admin-pill">
          <div className="admin-avatar">{displayName.charAt(0).toUpperCase()}</div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 12 }}>{displayName}</div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{displayRole}</div>
          </div>
          <button className="logout-button" onClick={onLogout}>Sign out</button>
        </div>
      </div>
    </header>
  );
}

export function StatusFooter() {
  return (
    <footer className="status-footer">
      <div className="footer-group">
        <span><span className="dot-live" /> Database connected</span>
        <span>|</span>
        <span>Live demo data · Sheetal Dharmaraj</span>
        <span>|</span>
        <span>🛡️ Role-based access</span>
        <span>|</span>
        <span>📄 Demo data (Sheetal Dharmaraj)</span>
      </div>
      <div className="footer-group">
        <span>AI for Cleaner Communities</span>
        <span>|</span>
        <span>A Better Tomorrow</span>
      </div>
    </footer>
  );
}
