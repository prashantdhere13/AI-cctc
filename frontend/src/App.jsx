import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.jsx';
import { Sidebar, StatusFooter, Topbar } from './components/Layout.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Live from './pages/Live.jsx';
import Vehicles from './pages/Vehicles.jsx';
import Incidents from './pages/Incidents.jsx';
import Cleanliness from './pages/Cleanliness.jsx';
import Reports from './pages/Reports.jsx';
import Residents from './pages/Residents.jsx';
import Settings from './pages/Settings.jsx';
import Login from './pages/Login.jsx';

const PAGES = {
  dashboard: Dashboard,
  live: Live,
  vehicles: Vehicles,
  incidents: Incidents,
  cleanliness: Cleanliness,
  reports: Reports,
  residents: Residents,
  settings: Settings,
};

const STORAGE_KEY = 'smartSocietyUser';
const THEME_KEY = 'smartSocietyTheme';

function storedTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved) return saved === 'dark';
  } catch {
    return false;
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches || false;
}

function storedUser() {
  try {
    const user = JSON.parse(localStorage.getItem(STORAGE_KEY) || sessionStorage.getItem(STORAGE_KEY) || 'null');
    return user?.accessToken ? user : null;
  } catch {
    return null;
  }
}

export default function App() {
  const [user, setUser] = useState(storedUser);
  const [darkMode, setDarkMode] = useState(storedTheme);
  const [page, setPage] = useState('dashboard');
  const [toast, setToast] = useState('');
  const timer = useRef(null);

  const notify = useCallback((message) => {
    setToast(message);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(''), 4000);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    document.documentElement.dataset.theme = darkMode ? 'dark' : 'light';
    try {
      localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {}
  }, [darkMode]);

  useEffect(() => {
    if (!user?.accessToken) return undefined;
    let active = true;
    api.me()
      .then((valid) => {
        if (active) setUser((current) => current?.accessToken ? { ...current, ...valid } : current);
      })
      .catch(() => {
        if (!active) return;
        localStorage.removeItem(STORAGE_KEY);
        sessionStorage.removeItem(STORAGE_KEY);
        setUser(null);
      });
    return () => { active = false; };
  }, []);

  const login = (account, remember) => {
    const target = remember ? localStorage : sessionStorage;
    const other = remember ? sessionStorage : localStorage;
    other.removeItem(STORAGE_KEY);
    target.setItem(STORAGE_KEY, JSON.stringify(account));
    setUser(account);
    setPage('dashboard');
  };

  const logout = () => {
    api.logout().catch(() => {});
    localStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    setUser(null);
  };

  const toggleTheme = () => setDarkMode((current) => !current);

  const navigate = (key) => {
    setPage(key);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (!user) return <Login onLogin={login} darkMode={darkMode} onToggleTheme={toggleTheme} />;

  const Page = PAGES[page] || Dashboard;
  const pageProps = { onNavigate: navigate, notify, user };

  return (
    <>
      <Sidebar page={page} onNavigate={navigate} />
      <div className="main-shell">
        <Topbar user={user} onLogout={logout} darkMode={darkMode} onToggleTheme={toggleTheme} />
        <main className="content">
          <Page {...pageProps} />
        </main>
        <StatusFooter />
      </div>
      {toast && <div className="toast">{toast}</div>}
    </>
  );
}
