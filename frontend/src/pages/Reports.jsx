import { useEffect, useState } from 'react';
import { ApiError, api, Loading, useApi } from '../api.jsx';
import { BarChart, DonutChart, LineChart, OutcomeChart } from '../components/Charts.jsx';
import { Badge, Card, KpiCard, Switch } from '../components/UI.jsx';

const total = (items = []) => items.reduce((sum, item) => sum + item.value, 0);
const ADMIN_ROLES = ['Society Manager', 'Admin'];
const REPORT_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const REPORT_SECTIONS = [
  ['vehicleMovement', 'Vehicle movement summary'],
  ['securityIncidents', 'Security incidents overview'],
  ['cleanliness', 'Cleanliness activities report'],
  ['cameraUptime', 'Camera uptime status'],
];
const EMPTY_SCHEDULE = {
  enabled: true,
  name: 'Weekly Email Summary',
  frequency: 'Weekly',
  day: 'Monday',
  time: '08:00',
  audience: 'Committee Members',
  sections: { vehicleMovement: true, securityIncidents: true, cleanliness: true, cameraUptime: true },
};

export default function Reports({ notify, user }) {
  const reports = useApi(api.reports, [], 30000);
  const live = useApi(api.analyticsLive, [], 15000);
  const data = { ...(reports.data || {}), ...(live.data || {}) };
  const weekly = data.weeklyChart || {};
  const hourly = data.hourlyChart || {};
  const categories = data.incidentCategories || [];
  const outcomes = data.outcomes || {};
  const streams = data.streams || [];
  const summary = data.streamSummary || {};
  const isAdmin = ADMIN_ROLES.includes(user?.role);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [scheduleDraft, setScheduleDraft] = useState(EMPTY_SCHEDULE);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const scheduleSnapshot = JSON.stringify(data.reportSchedule || EMPTY_SCHEDULE);

  useEffect(() => {
    setScheduleDraft({ ...EMPTY_SCHEDULE, ...JSON.parse(scheduleSnapshot) });
  }, [scheduleSnapshot]);

  const saveSchedule = async (event) => {
    event.preventDefault();
    setSavingSchedule(true);
    try {
      const updated = await api.updateReportSchedule({
        enabled: Boolean(scheduleDraft.enabled),
        name: scheduleDraft.name,
        frequency: scheduleDraft.frequency,
        day: scheduleDraft.day,
        time: scheduleDraft.time,
        audience: scheduleDraft.audience,
        sections: scheduleDraft.sections,
      });
      const { display, ...stored } = updated;
      reports.setData((current) => ({ ...current, reportSchedule: stored, scheduledReports: [display] }));
      setShowScheduleModal(false);
      notify(`Report schedule saved: ${display.schedule}`);
    } catch (err) {
      notify(err.message || 'Could not save report schedule');
    } finally {
      setSavingSchedule(false);
    }
  };

  return (
    <section id="page-reports">
      <div className="page-header">
        <div>
          <h1>Reports &amp; Analytics</h1>
          <p>Insights from recorded activity and connected camera streams</p>
        </div>
        <div className="header-actions">
          <select className="select-box" defaultValue="live">
            <option value="live">Current recorded data</option>
          </select>
          <button className="btn" onClick={() => notify('Exporting PDF summary report...')}>📄 Export PDF</button>
          <button className="btn" onClick={() => notify('Exporting Excel workbook...')}>📊 Export Excel</button>
        </div>
      </div>

      <Loading loading={reports.loading || live.loading} />
      <ApiError error={reports.error || live.error} onRetry={() => { reports.reload(); live.reload(); }} />

      <div className="kpi-grid kpi-4">
        {(data.kpis || []).map((kpi) => (
          <KpiCard key={kpi.label} tone={kpi.tone} icon={kpi.icon || '📊'} label={kpi.label} value={kpi.value} sub={kpi.trend} />
        ))}
      </div>

      <div style={{ marginBottom: 12, marginTop: 12 }}>
        <Card
          title="Live Stream Analytics"
          actions={<Badge tone={summary.configured ? 'green' : 'amber'}>{summary.configured || 0} / {summary.cameras || 0} real sources</Badge>}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 12 }}>
            <div className="card" style={{ padding: 10, background: '#f8fafc' }}>
              <small style={{ color: 'var(--text-muted)' }}>Frames streamed</small>
              <div style={{ fontSize: 18, fontWeight: 800 }}>{summary.frames || 0}</div>
            </div>
            <div className="card" style={{ padding: 10, background: '#f8fafc' }}>
              <small style={{ color: 'var(--text-muted)' }}>Active viewers</small>
              <div style={{ fontSize: 18, fontWeight: 800 }}>{summary.viewers || 0}</div>
            </div>
            <div className="card" style={{ padding: 10, background: '#f8fafc' }}>
              <small style={{ color: 'var(--text-muted)' }}>Demo feeds</small>
              <div style={{ fontSize: 18, fontWeight: 800 }}>{summary.demo || 0}</div>
            </div>
            <div className="card" style={{ padding: 10, background: '#f8fafc' }}>
              <small style={{ color: 'var(--text-muted)' }}>Live alerts</small>
              <div style={{ fontSize: 18, fontWeight: 800 }}>{summary.alerts || 0}</div>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Camera</th><th>Source</th><th>Feed mode</th><th>Frames</th><th>Viewers</th></tr></thead>
              <tbody>
                {streams.map((stream) => (
                  <tr key={stream.id}>
                    <td><strong>{stream.name}</strong><br /><small style={{ color: 'var(--text-muted)' }}>{stream.location}</small></td>
                    <td>{stream.configured ? stream.url : stream.source}</td>
                    <td><Badge tone={stream.mode === 'live' ? 'green' : stream.mode === 'demo' ? 'amber' : 'gray'}>{stream.mode}</Badge></td>
                    <td>{stream.frames}</td>
                    <td>{stream.viewers}</td>
                  </tr>
                ))}
                {!streams.length && <tr><td colSpan="5" style={{ color: 'var(--text-muted)' }}>Waiting for stream data…</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <div className="grid-3" style={{ marginBottom: 12 }}>
        <Card title="Entries vs Exits (Last 7 Days)">
          <LineChart labels={weekly.labels} entries={weekly.entries} exits={weekly.exits} />
        </Card>
        <Card title="Vehicle Activity by Hour">
          <BarChart labels={hourly.labels} entries={hourly.entries} exits={hourly.exits} height={145} />
        </Card>
        <Card title="Incident Categories">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <DonutChart data={categories} />
            <div style={{ fontSize: 12, flex: 1 }}>
              {categories.map((item) => (
                <div className="kv-row" key={item.label}>
                  <span><span style={{ color: item.color }}>●</span> {item.label}</span>
                  <strong>{item.value}</strong>
                </div>
              ))}
              {!categories.length && <span style={{ color: 'var(--text-muted)' }}>No incidents recorded</span>}
            </div>
          </div>
        </Card>
      </div>

      <div className="grid-3" style={{ marginBottom: 12 }}>
        <Card title="Review Outcomes (AI vs Human)">
          <OutcomeChart
            groups={[
              { label: `AI-Flagged (${total(outcomes.ai)})`, values: outcomes.ai || [] },
              { label: `Human-Verified (${total(outcomes.human)})`, values: outcomes.human || [] },
            ]}
          />
        </Card>

        <Card title="Daily Summary Metrics">
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Vehicle (In/Out)</th><th>Incidents</th><th>Cleanliness</th><th>Uptime</th></tr></thead>
              <tbody>
                {(data.dailySummary || []).map((row) => (
                  <tr key={row.date}>
                    <td>{row.date}</td>
                    <td>{row.vehicles}</td>
                    <td>{row.incidents}</td>
                    <td>{row.cleanliness}</td>
                    <td><Badge tone="green">{row.uptime}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card
          title="Scheduled Reports"
          actions={
            <Badge tone={data.scheduledReports?.[0]?.enabled === false ? 'amber' : 'green'}>
              {data.scheduledReports?.[0]?.enabled === false ? 'Paused' : 'Active'}
            </Badge>
          }
        >
          {(data.scheduledReports || []).map((report) => (
            <div key={report.name}>
              <div style={{ background: '#f8fafc', padding: 10, borderRadius: 8, marginBottom: 10 }}>
                <strong>{report.name}</strong><br />
                <small style={{ color: 'var(--text-muted)' }}>{report.schedule} · Sent to {report.audience}</small>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-soft)', display: 'flex', flexDirection: 'column', gap: 5, marginBottom: 12 }}>
                {report.sections.map((section) => <div key={section}>✓ {section}</div>)}
              </div>
            </div>
          ))}
          <button
            className="btn"
            style={{ width: '100%', justifyContent: 'center' }}
            disabled={!isAdmin}
            onClick={() => setShowScheduleModal(true)}
          >
            📅 Edit Schedule
          </button>
        </Card>
      </div>

      <Card title="Generated Reports">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Report Name</th><th>Type</th><th>Date Range</th><th>Generated On</th><th>Generated By</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {(data.generatedReports || []).map((report) => (
                <tr key={report.name}>
                  <td><strong>{report.name}</strong></td>
                  <td>{report.type}</td>
                  <td>{report.range}</td>
                  <td>{report.generatedOn}</td>
                  <td>{report.generatedBy}</td>
                  <td><Badge tone="green">{report.status}</Badge></td>
                  <td><span className="link" onClick={() => notify(`Opening ${report.name}`)}>View</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {showScheduleModal && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowScheduleModal(false); }}>
          <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="schedule-modal-title">
            <div className="modal-header">
              <div>
                <h2 id="schedule-modal-title">Edit Report Schedule</h2>
                <p>Choose when the summary is generated and which sections it includes.</p>
              </div>
              <button className="modal-close" type="button" aria-label="Close" onClick={() => setShowScheduleModal(false)}>×</button>
            </div>
            <form onSubmit={saveSchedule}>
              <div className="camera-form-grid">
                <div className="camera-field full">
                  <Switch
                    checked={Boolean(scheduleDraft.enabled)}
                    label="Schedule active"
                    onChange={(enabled) => setScheduleDraft({ ...scheduleDraft, enabled })}
                  />
                </div>
                <div className="camera-field">
                  <label htmlFor="schedule-name">Report name</label>
                  <input
                    id="schedule-name"
                    className="input-box"
                    value={scheduleDraft.name || ''}
                    onChange={(event) => setScheduleDraft({ ...scheduleDraft, name: event.target.value })}
                    required
                  />
                </div>
                <div className="camera-field">
                  <label htmlFor="schedule-audience">Audience</label>
                  <input
                    id="schedule-audience"
                    className="input-box"
                    value={scheduleDraft.audience || ''}
                    onChange={(event) => setScheduleDraft({ ...scheduleDraft, audience: event.target.value })}
                    required
                  />
                </div>
                <div className="camera-field">
                  <label htmlFor="schedule-frequency">Frequency</label>
                  <select
                    id="schedule-frequency"
                    className="select-box"
                    value={scheduleDraft.frequency || 'Weekly'}
                    onChange={(event) => setScheduleDraft({ ...scheduleDraft, frequency: event.target.value })}
                  >
                    <option>Daily</option><option>Weekly</option><option>Monthly</option>
                  </select>
                </div>
                <div className="camera-field">
                  <label htmlFor="schedule-day">Day of week</label>
                  <select
                    id="schedule-day"
                    className="select-box"
                    disabled={scheduleDraft.frequency !== 'Weekly'}
                    value={scheduleDraft.day || 'Monday'}
                    onChange={(event) => setScheduleDraft({ ...scheduleDraft, day: event.target.value })}
                  >
                    {REPORT_DAYS.map((day) => <option key={day}>{day}</option>)}
                  </select>
                </div>
                <div className="camera-field">
                  <label htmlFor="schedule-time">Time</label>
                  <input
                    id="schedule-time"
                    className="input-box"
                    type="time"
                    value={scheduleDraft.time || '08:00'}
                    onChange={(event) => setScheduleDraft({ ...scheduleDraft, time: event.target.value })}
                    required
                  />
                </div>
                <div className="camera-field full">
                  <label>Included sections</label>
                  {REPORT_SECTIONS.map(([key, label]) => (
                    <div className="kv-row" key={key}>
                      <strong>{label}</strong>
                      <Switch
                        checked={Boolean(scheduleDraft.sections?.[key])}
                        label={label}
                        onChange={(enabled) => setScheduleDraft({
                          ...scheduleDraft,
                          sections: { ...scheduleDraft.sections, [key]: enabled },
                        })}
                      />
                    </div>
                  ))}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                <button className="btn btn-primary" type="submit" disabled={!isAdmin || savingSchedule}>
                  {savingSchedule ? 'Saving…' : 'Save schedule'}
                </button>
                <button className="btn" type="button" onClick={() => setShowScheduleModal(false)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
