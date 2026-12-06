export function GateScene({ plate = 'MH 02 AB 4821', color = '#e2e8f0', height = 210 }) {
  return (
    <svg
      viewBox="0 0 480 240"
      width="100%"
      height={height}
      preserveAspectRatio="xMidYMid slice"
      style={{ display: 'block', background: 'linear-gradient(#93c5fd 0%,#dbeafe 40%,#64748b 40%,#475569 100%)' }}
    >
      <rect x="20" y="15" width="75" height="90" fill="#cbd5e1" opacity="0.7" />
      <rect x="110" y="25" width="60" height="80" fill="#94a3b8" opacity="0.6" />
      <circle cx="40" cy="95" r="32" fill="#15803d" />
      <circle cx="380" cy="85" r="38" fill="#166534" />
      <rect x="335" y="70" width="115" height="95" rx="4" fill="#94a3b8" stroke="#64748b" />
      <text x="392" y="106" textAnchor="middle" fill="#1e293b" fontSize="11" fontWeight="700">Sheetal</text>
      <text x="392" y="120" textAnchor="middle" fill="#1e293b" fontSize="11" fontWeight="700">Dharmaraj</text>
      <text x="392" y="135" textAnchor="middle" fill="#334155" fontSize="6">A Better Community Together</text>
      <polygon points="100,240 165,110 315,110 380,240" fill="#334155" />
      <line x1="240" y1="110" x2="240" y2="240" stroke="#94a3b8" strokeDasharray="8 6" strokeWidth="2" />
      <rect x="165" y="120" width="150" height="88" rx="18" fill={color} stroke="#64748b" strokeWidth="2" />
      <rect x="182" y="132" width="116" height="28" rx="6" fill="#334155" />
      <rect x="172" y="166" width="24" height="12" rx="3" fill="#ef4444" />
      <rect x="284" y="166" width="24" height="12" rx="3" fill="#ef4444" />
      <rect x="202" y="176" width="76" height="22" rx="3" fill="#ffffff" stroke="#06b6d4" strokeWidth="3" />
      <text x="240" y="191" textAnchor="middle" fill="#0f172a" fontSize="9" fontWeight="800" fontFamily="monospace">{plate}</text>
      <rect x="178" y="205" width="24" height="14" rx="4" fill="#0f172a" />
      <rect x="278" y="205" width="24" height="14" rx="4" fill="#0f172a" />
    </svg>
  );
}

export function GarbageScene({ height = 140 }) {
  return (
    <svg
      viewBox="0 0 400 210"
      width="100%"
      height={height}
      preserveAspectRatio="xMidYMid slice"
      style={{ display: 'block', background: 'linear-gradient(#bae6fd 0%,#e0f2fe 50%,#166534 50%,#14532d 100%)' }}
    >
      <rect x="120" y="45" width="25" height="75" fill="#94a3b8" />
      <rect x="155" y="30" width="32" height="90" fill="#cbd5e1" />
      <circle cx="70" cy="145" r="55" fill="#15803d" />
      <circle cx="150" cy="155" r="50" fill="#166534" />
      <circle cx="230" cy="150" r="45" fill="#15803d" />
      <rect x="255" y="10" width="145" height="200" fill="#e2e8f0" stroke="#94a3b8" />
      <rect x="265" y="25" width="55" height="32" fill="#475569" />
      <rect x="330" y="25" width="55" height="32" fill="#475569" />
      <rect x="265" y="75" width="55" height="32" fill="#475569" />
      <rect x="330" y="75" width="55" height="32" fill="#475569" />
      <rect x="265" y="125" width="55" height="32" fill="#475569" />
      <rect x="330" y="125" width="55" height="32" fill="#475569" />
      <path d="M 275 35 Q 230 80 218 140" fill="none" stroke="#ef4444" strokeWidth="2.5" strokeDasharray="5 4" />
      <rect x="196" y="125" width="44" height="46" fill="rgba(239,68,68,0.12)" stroke="#ef4444" strokeWidth="2" strokeDasharray="4 3" />
      <path d="M212 135 L224 135 L230 164 Q218 168 206 164 Z" fill="#0f172a" />
      <rect x="320" y="180" width="70" height="22" rx="4" fill="rgba(15,23,42,0.8)" />
      <text x="355" y="195" textAnchor="middle" fill="#fff" fontSize="11" fontFamily="monospace">08:16:24</text>
    </svg>
  );
}

export function ParkingScene({ height = 175 }) {
  return (
    <svg
      viewBox="0 0 400 200"
      width="100%"
      height={height}
      preserveAspectRatio="xMidYMid slice"
      style={{ display: 'block', background: '#64748b' }}
    >
      <rect x="0" y="0" width="400" height="60" fill="#15803d" />
      <rect x="275" y="45" width="125" height="105" fill="#cbd5e1" />
      <text x="337" y="85" textAnchor="middle" fill="#1e293b" fontSize="12" fontWeight="800">VISITOR</text>
      <text x="337" y="100" textAnchor="middle" fill="#1e293b" fontSize="12" fontWeight="800">PARKING</text>
      <line x1="30" y1="180" x2="120" y2="70" stroke="#fff" strokeWidth="3" />
      <line x1="110" y1="180" x2="180" y2="70" stroke="#fff" strokeWidth="3" />
      <line x1="190" y1="180" x2="245" y2="70" stroke="#fff" strokeWidth="3" />
      <rect x="95" y="95" width="58" height="36" rx="8" fill="#e2e8f0" stroke="#334155" />
      <rect x="165" y="110" width="66" height="42" rx="8" fill="#475569" stroke="#1e293b" />
    </svg>
  );
}
