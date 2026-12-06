export function BarChart({ labels = [], entries = [], exits = [], height = 135 }) {
  const max = Math.max(...entries, ...exits, 10);
  const width = 360;
  const padL = 26;
  const padB = 20;
  const chartHeight = height - padB - 10;
  const groupWidth = (width - padL) / Math.max(labels.length, 1);
  const bars = labels.map((label, index) => {
    const x = padL + index * groupWidth + 4;
    const barWidth = Math.max(5, (groupWidth - 10) / 2);
    const entryHeight = (entries[index] / max) * chartHeight;
    const exitHeight = (exits[index] / max) * chartHeight;
    return (
      <g key={label}>
        <rect x={x} y={10 + chartHeight - entryHeight} width={barWidth} height={entryHeight} rx="2" fill="#0d9488" />
        <rect x={x + barWidth + 2} y={10 + chartHeight - exitHeight} width={barWidth} height={exitHeight} rx="2" fill="#38bdf8" />
        <text x={x + barWidth} y={height - 4} textAnchor="middle" fill="var(--text-muted)" fontSize="9">{label}</text>
      </g>
    );
  });
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height}>
      <line x1={padL} y1={10 + chartHeight} x2={width} y2={10 + chartHeight} stroke="#cbd5e1" />
      {bars}
    </svg>
  );
}

function pointsFor(values) {
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = Math.max(max - min, 1);
  return values.map((value, index) => {
    const x = 40 + index * (270 / Math.max(values.length - 1, 1));
    const y = 20 + ((max - value) / span) * 85;
    return `${x},${y}`;
  }).join(' ');
}

export function LineChart({ labels = [], entries = [], exits = [], height = 145 }) {
  return (
    <svg viewBox={`0 0 340 ${height}`} width="100%" height={height}>
      <line x1="25" y1="120" x2="330" y2="120" stroke="#cbd5e1" />
      <polyline fill="none" stroke="#0d9488" strokeWidth="2.5" points={pointsFor(entries)} />
      <polyline fill="none" stroke="#38bdf8" strokeWidth="2.5" points={pointsFor(exits)} />
      <g fill="var(--text-muted)" fontSize="9" textAnchor="middle">
        {labels.map((label, index) => (
          <text key={label} x={40 + index * (270 / Math.max(labels.length - 1, 1))} y={height - 10}>{label}</text>
        ))}
      </g>
    </svg>
  );
}

export function DonutChart({ data = [], total, label = 'Incidents', height = 115 }) {
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const sum = total || data.reduce((acc, item) => acc + item.value, 0) || 1;
  let offset = 0;
  const segments = data.map((item) => {
    const length = (item.value / sum) * circumference;
    const segment = (
      <circle
        key={item.label}
        cx="60"
        cy="60"
        r={radius}
        fill="none"
        stroke={item.color}
        strokeWidth="18"
        strokeDasharray={`${length} ${circumference}`}
        strokeDashoffset={-offset}
        transform="rotate(-90 60 60)"
      />
    );
    offset += length;
    return segment;
  });
  return (
    <svg viewBox="0 0 120 120" width={height} height={height}>
      {segments}
      <text x="60" y="57" textAnchor="middle" fontSize="16" fontWeight="800" fill="var(--text-strong)">{sum}</text>
      <text x="60" y="71" textAnchor="middle" fontSize="9" fill="var(--text-muted)">{label}</text>
    </svg>
  );
}

export function OutcomeChart({ groups = [] }) {
  return (
    <svg viewBox="0 0 320 140" width="100%" height="140">
      <line x1="20" y1="110" x2="310" y2="110" stroke="#cbd5e1" />
      {groups.map((group, groupIndex) => {
        const startX = groupIndex === 0 ? 35 : 180;
        const total = group.values.reduce((acc, item) => acc + item.value, 0) || 1;
        return (
          <g key={group.label}>
            {group.values.map((item, index) => {
              const height = (item.value / total) * 60;
              const x = startX + index * 27;
              return (
                <g key={item.label}>
                  <rect x={x} y={110 - height} width="20" height={height} rx="3" fill={item.color} />
                  <text x={x + 10} y={104 - height} textAnchor="middle" fontSize="10" fontWeight="700">{item.value}</text>
                </g>
              );
            })}
            <text x={startX + 50} y="128" textAnchor="middle" fontSize="10" fontWeight="600" fill="var(--text-soft)">{group.label}</text>
          </g>
        );
      })}
    </svg>
  );
}
