import { useState } from 'react';
import { api } from '../api.jsx';
import { LeafIcon, ShieldIcon } from '../components/Icons.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';

const DEMO_ACCOUNTS = [
  { email: 'admin@sheetaldharmaraj.com', password: 'admin123', name: 'Admin' },
  { email: 'security@sheetaldharmaraj.com', password: 'security123', name: 'Security' },
  { email: 'housekeeping@sheetaldharmaraj.com', password: 'clean123', name: 'Housekeeping' },
];

export default function Login({ onLogin, darkMode, onToggleTheme }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const result = await api.login(email.trim(), password);
      onLogin({
        ...result.user,
        accessToken: result.accessToken,
        expiresIn: result.expiresIn,
      }, remember);
    } catch (err) {
      setError(err.message || 'Sign in failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const useDemo = (demoEmail, demoPassword) => {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError('');
  };

  return (
    <div className="login-shell">
      <div className="login-hero">
        <div className="login-brand">
          <div className="login-brand-icon"><LeafIcon size={26} /></div>
          <div>
            <div className="login-brand-title">Sheetal Dharmaraj</div>
            <div className="login-brand-sub">A Better Community Together</div>
          </div>
        </div>
        <div className="login-hero-copy">
          <div className="login-eyebrow">Sheetal Dharmaraj Platform</div>
          <h1>Safer homes.<br />Cleaner communities.<br />Brighter tomorrows.</h1>
          <p>Monitor gates, review incidents, and track cleanliness from one secure operations dashboard.</p>
          <div className="login-hero-points">
            <span><ShieldIcon size={16} /> Role-based access</span>
            <span><ShieldIcon size={16} /> Live camera monitoring</span>
            <span><ShieldIcon size={16} /> AI-assisted detection</span>
          </div>
        </div>
        <div className="login-hero-footer">AI FOR A BETTER LIVING</div>
      </div>

      <div className="login-card-wrap">
        <div className="login-theme-toggle"><ThemeToggle darkMode={darkMode} onToggle={onToggleTheme} /></div>
        <form className="login-card" onSubmit={submit}>
          <div className="login-card-head">
            <div className="login-card-icon"><ShieldIcon size={22} /></div>
            <h2>Sign in</h2>
            <p>Access the Sheetal Dharmaraj operations dashboard</p>
          </div>

          <label className="login-label" htmlFor="login-email">Email address</label>
          <input
            id="login-email"
            className="login-input"
            type="email"
            autoComplete="username"
            placeholder="name@sheetaldharmaraj.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={busy}
            required
          />

          <label className="login-label" htmlFor="login-password">Password</label>
          <div className="login-password">
            <input
              id="login-password"
              className="login-input"
              type={visible ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={busy}
              required
            />
            <button type="button" onClick={() => setVisible((value) => !value)}>{visible ? 'Hide' : 'Show'}</button>
          </div>

          <div className="login-options">
            <label><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} /> Remember me</label>
            <span className="login-help">Need access? Contact the society manager.</span>
          </div>

          {error && <div className="login-error">{error}</div>}

          <button className="login-submit" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>

          <div className="login-demo">
            <div className="login-demo-title">Demo accounts</div>
            {DEMO_ACCOUNTS.map((account) => (
              <button key={account.email} type="button" onClick={() => useDemo(account.email, account.password)}>
                <strong>{account.name}</strong>
                <small>{account.email} · {account.password}</small>
              </button>
            ))}
          </div>
        </form>
      </div>
    </div>
  );
}
