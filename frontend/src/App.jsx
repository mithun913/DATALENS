import { useState, useCallback, useRef, useEffect, createContext, useContext } from "react";
import { motion, AnimatePresence } from "framer-motion";
import toast, { Toaster } from "react-hot-toast";
import axios from "axios";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell, RadarChart, Radar, PolarGrid,
  PolarAngleAxis, PieChart, Pie, ScatterChart, Scatter,
  ZAxis, Legend, ReferenceLine,
} from "recharts";

const API = import.meta.env.VITE_API_URL || "https://data-q9p8.onrender.com";

// ── Design Tokens ─────────────────────────────────────────────────────────────
const DARK = {
  bg:        "#080f1e",
  surface:   "#0d1829",
  card:      "#101f35",
  cardHover: "#132440",
  border:    "#1a3050",
  borderSub: "#152845",
  text:      "#dde6f0",
  textSub:   "#8fadc8",
  muted:     "#4a6580",
  accent:    "#29b6f6",
  accentDim: "#0a3a54",
  green:     "#2dd4a0",
  yellow:    "#f5c842",
  red:       "#f06070",
  purple:    "#9d7fea",
  orange:    "#f59e42",
  pink:      "#e879a0",
  teal:      "#22d3ee",
  mono:      "'IBM Plex Mono', monospace",
  sans:      "'Syne', sans-serif",
  body:      "'DM Sans', sans-serif",
  isDark:    true,
};

const LIGHT = {
  bg:        "#fafbfc",
  surface:   "#ffffff",
  card:      "#f8f9fa",
  cardHover: "#f0f3f8",
  border:    "#d0d8e5",
  borderSub: "#e2e8f0",
  text:      "#0f1419",
  textSub:   "#424c5a",
  muted:     "#6b7584",
  accent:    "#0066cc",
  accentDim: "#e6f2ff",
  green:     "#1b7f30",
  yellow:    "#a67000",
  red:       "#d32f2f",
  purple:    "#5e4a96",
  orange:    "#b85c0d",
  pink:      "#9d3f66",
  teal:      "#0878a4",
  mono:      "'IBM Plex Mono', monospace",
  sans:      "'Syne', sans-serif",
  body:      "'DM Sans', sans-serif",
  isDark:    false,
};

// ── Theme Context ──────────────────────────────────────────────────────────────
const ThemeCtx = createContext(DARK);
const useC = () => useContext(ThemeCtx);

// ── History helpers ────────────────────────────────────────────────────────────
const HIST_KEY = 'datalens_history';
const SETTINGS_KEY = 'datalens_settings';

const DEFAULT_SETTINGS = {
  isDark: false,
  showRadar: true,
  previewRows: 5,
  decimals: 3,
};

function loadHistory() {
  try { return JSON.parse(localStorage.getItem(HIST_KEY) || '[]'); } catch { return []; }
}
function saveToHistory(result, prev) {
  const entry = {
    id: Date.now(),
    filename:  result.filename,
    rows:      result.rows,
    columns:   result.columns,
    score:     result.quality.overall_score,
    target:    result.target_column,
    verdict:   result.diagnosis.verdict_type,
    ts:        new Date().toISOString(),
  };
  const updated = [entry, ...prev].slice(0, 30);
  localStorage.setItem(HIST_KEY, JSON.stringify(updated));
  return updated;
}
function deleteFromHistory(id, history) {
  const updated = history.filter(h => h.id !== id);
  localStorage.setItem(HIST_KEY, JSON.stringify(updated));
  return updated;
}
function loadSettings() {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') }; }
  catch { return DEFAULT_SETTINGS; }
}
function saveSettings(s) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
}

// ── Animated counter hook ────────────────────────────────────────────────────
function useCountUp(target, duration = 1200) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (target == null) return;
    const start = Date.now();
    const t = Number(target);
    if (!isFinite(t)) { setValue(t); return; }
    const frame = () => {
      const elapsed = Date.now() - start;
      const progress = Math.min(elapsed / duration, 1);
      const ease = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(t * ease * 10) / 10);
      if (progress < 1) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }, [target, duration]);
  return value;
}

// ── Global CSS ────────────────────────────────────────────────────────────────
const GLOBAL_CSS = (C) => `
  @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=Syne:wght@600;700;800&family=DM+Sans:wght@300;400;500;600&display=swap');
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');

  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  html { scroll-behavior: smooth; }

  body {
    background: ${C.bg};
    color: ${C.text};
    font-family: ${C.body};
    min-height: 100vh;
    -webkit-font-smoothing: antialiased;
  }

  ::-webkit-scrollbar { width: 5px; height: 5px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: ${C.border}; border-radius: 99px; }

  /* Upload */
  .drop-zone {
    border: 1.5px dashed ${C.border};
    border-radius: 24px;
    padding: 72px 40px;
    text-align: center;
    cursor: pointer;
    transition: all 0.35s cubic-bezier(0.4,0,0.2,1);
    background: linear-gradient(135deg, ${C.surface} 0%, ${C.card} 100%);
    position: relative;
    overflow: hidden;
  }
  .drop-zone::before {
    content: '';
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse at 50% 0%, ${C.accent}0a 0%, transparent 70%);
    pointer-events: none;
    transition: opacity 0.35s;
    opacity: 0;
  }
  .drop-zone:hover::before, .drop-zone.active::before { opacity: 1; }
  .drop-zone:hover, .drop-zone.active {
    border-color: ${C.accent};
    background: linear-gradient(135deg, ${C.card} 0%, ${C.cardHover} 100%);
    box-shadow: 0 0 60px ${C.accent}15, inset 0 1px 0 ${C.accent}20;
    transform: translateY(-2px);
  }
  .drop-zone input { position: absolute; inset: 0; opacity: 0; cursor: pointer; width: 100%; height: 100%; }

  /* Cards */
  .card {
    background: linear-gradient(135deg, ${C.card} 0%, ${C.surface} 100%);
    border: 1px solid ${C.borderSub};
    border-radius: 16px;
    padding: 22px;
    transition: border-color 0.25s, box-shadow 0.25s, transform 0.25s;
    backdrop-filter: blur(4px);
  }
  .card:hover { border-color: ${C.border}; box-shadow: 0 4px 24px ${C.isDark ? "#00000030" : "#00000010"}; }

  .card-sm {
    background: linear-gradient(135deg, ${C.card} 0%, ${C.surface} 100%);
    border: 1px solid ${C.borderSub};
    border-radius: 12px;
    padding: 16px;
    transition: border-color 0.2s, box-shadow 0.2s;
  }
  .card-sm:hover { border-color: ${C.border}40; box-shadow: 0 2px 12px ${C.isDark ? "#00000020" : "#00000008"}; }

  /* Tabs */
  .tab-bar {
    display: flex;
    gap: 4px;
    background: ${C.surface};
    border: 1px solid ${C.borderSub};
    border-radius: 12px;
    padding: 4px;
    flex-wrap: wrap;
  }
  .tab {
    padding: 8px 18px;
    border-radius: 8px;
    font-family: ${C.mono};
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    border: none;
    background: transparent;
    color: ${C.muted};
    letter-spacing: 0.04em;
    transition: all 0.15s;
    white-space: nowrap;
  }
  .tab:hover { color: ${C.text}; background: ${C.card}; }
  .tab.active { background: ${C.accentDim}; color: ${C.accent}; }

  /* Badges */
  .badge {
    display: inline-flex; align-items: center; gap: 4px;
    padding: 3px 10px;
    border-radius: 999px;
    font-size: 11px;
    font-family: ${C.mono};
    font-weight: 600;
    letter-spacing: 0.04em;
    white-space: nowrap;
  }

  /* Finding cards */
  .finding {
    border-radius: 12px;
    padding: 16px 18px;
    border-left: 3px solid transparent;
    background: ${C.surface};
    border: 1px solid ${C.borderSub};
    transition: transform 0.15s;
  }
  .finding:hover { transform: translateX(2px); }
  .finding.good   { border-left-color: ${C.green};  background: ${C.green}08; }
  .finding.warning{ border-left-color: ${C.yellow}; background: ${C.yellow}08; }
  .finding.bad    { border-left-color: ${C.red};    background: ${C.red}08; }
  .finding.info   { border-left-color: ${C.accent}; background: ${C.accent}08; }

  /* Column health card */
  .col-card {
    background: ${C.card};
    border: 1px solid ${C.borderSub};
    border-radius: 12px;
    padding: 16px;
    cursor: pointer;
    transition: all 0.15s;
  }
  .col-card:hover { border-color: ${C.accent}40; background: ${C.cardHover}; transform: translateY(-1px); }

  /* Heatmap cell */
  .hm-cell {
    display: flex; align-items: center; justify-content: center;
    font-family: ${C.mono};
    font-size: 9px;
    cursor: default;
    transition: opacity 0.15s;
    border-radius: 2px;
  }
  .hm-cell:hover { opacity: 0.8; outline: 1px solid white; }

  /* Progress bar */
  .pbar { height: 6px; background: ${C.borderSub}; border-radius: 999px; overflow: hidden; }
  .pbar-fill { height: 100%; border-radius: 999px; transition: width 1.2s cubic-bezier(0.4,0,0.2,1); }

  /* Spinner */
  .spinner {
    width: 48px; height: 48px;
    border: 3px solid ${C.border};
    border-top-color: ${C.accent};
    border-right-color: ${C.purple}30;
    border-radius: 50%;
    animation: spin 0.8s cubic-bezier(0.4,0,0.2,1) infinite;
  }
  .spinner-ring {
    width: 72px; height: 72px;
    border: 2px solid ${C.border}20;
    border-top-color: ${C.accent}40;
    border-radius: 50%;
    animation: spin 1.6s linear infinite reverse;
    position: absolute;
  }
  @keyframes spin { to { transform: rotate(360deg); } }

  /* Pulse */
  @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.5} }
  .pulse { animation: pulse 2s ease infinite; }

  /* Gradient heading */
  .gradient-text {
    background: linear-gradient(135deg, ${C.accent} 0%, ${C.purple} 50%, ${C.pink} 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    background-clip: text;
  }

  /* Glow button */
  .btn-glow {
    background: linear-gradient(135deg, ${C.accent}20, ${C.purple}20);
    border: 1px solid ${C.accent}40;
    color: ${C.accent};
    padding: 10px 22px;
    border-radius: 10px;
    cursor: pointer;
    font-family: ${C.mono};
    font-size: 12px;
    transition: all 0.25s;
    letter-spacing: 0.04em;
  }
  .btn-glow:hover {
    background: linear-gradient(135deg, ${C.accent}30, ${C.purple}30);
    box-shadow: 0 0 20px ${C.accent}25;
    transform: translateY(-1px);
  }

  /* Animations */
  .fade-up { animation: fadeUp 0.5s cubic-bezier(0.4,0,0.2,1) forwards; }
  @keyframes fadeUp {
    from { opacity: 0; transform: translateY(18px); }
    to   { opacity: 1; transform: none; }
  }
  .stagger-1 { animation-delay: 0.06s; opacity: 0; }
  .stagger-2 { animation-delay: 0.12s; opacity: 0; }
  .stagger-3 { animation-delay: 0.18s; opacity: 0; }
  .stagger-4 { animation-delay: 0.24s; opacity: 0; }

  /* Table */
  .tbl-wrap { overflow-x: auto; border-radius: 10px; border: 1px solid ${C.borderSub}; }
  table { width: 100%; border-collapse: collapse; font-family: ${C.mono}; font-size: 12px; }
  th {
    background: ${C.isDark ? "#080f1e" : C.surface}; color: ${C.muted};
    padding: 10px 14px; text-align: left;
    font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase;
    border-bottom: 1px solid ${C.borderSub}; white-space: nowrap;
  }
  td {
    padding: 9px 14px;
    border-bottom: 1px solid ${C.isDark ? "#0d1e30" : C.borderSub};
    white-space: nowrap; max-width: 200px;
    overflow: hidden; text-overflow: ellipsis;
  }
  tr:last-child td { border-bottom: none; }
  tr:hover td { background: ${C.isDark ? "#0f1e2f" : C.cardHover}; }

  /* Tooltip */
  .tt { background: ${C.isDark ? "#060e1c" : C.surface}; border: 1px solid ${C.border}; border-radius: 8px; padding: 8px 12px; font-family: ${C.mono}; font-size: 12px; }

  /* Verdict banner */
  .verdict-good    { background: ${C.green}15;  border: 1px solid ${C.green}40;  border-radius: 16px; }
  .verdict-warning { background: ${C.yellow}12; border: 1px solid ${C.yellow}40; border-radius: 16px; }
  .verdict-bad     { background: ${C.red}12;    border: 1px solid ${C.red}40;    border-radius: 16px; }

  /* Settings toggle */
  .toggle-track {
    width: 44px; height: 24px; border-radius: 999px; cursor: pointer;
    background: ${C.borderSub}; border: 1px solid ${C.border};
    position: relative; transition: background 0.2s;
    flex-shrink: 0;
  }
  .toggle-track.on { background: ${C.accent}; border-color: ${C.accent}; }
  .toggle-thumb {
    position: absolute; top: 2px; left: 2px;
    width: 18px; height: 18px; border-radius: 50%;
    background: white; transition: transform 0.2s cubic-bezier(0.4,0,0.2,1);
    box-shadow: 0 1px 4px rgba(0,0,0,0.25);
  }
  .toggle-track.on .toggle-thumb { transform: translateX(20px); }
`;

// ── Helpers ───────────────────────────────────────────────────────────────────
const scoreColor   = (s, C) => s >= 80 ? C.green : s >= 55 ? C.yellow : C.red;
const riskColor    = (r, C) => ({ low: C.green, medium: C.yellow, high: C.red, unknown: C.muted })[r] || C.muted;
const riskLabel    = r => ({ low: "Low", medium: "Med", high: "High", unknown: "N/A" })[r] || "—";
const findingColor = (t, C) => ({ good: C.green, warning: C.yellow, bad: C.red, info: C.accent })[t] || C.muted;
const findingIcon  = t => ({ good: "✓", warning: "!", bad: "×", info: "i" })[t] || "•";
const fmt          = v => v == null ? "—" : typeof v === "number" ? v.toLocaleString() : v;
const fmtPct       = v => v == null ? "—" : `${v}%`;
const fmtNum       = v => v == null ? "—" : Number.isInteger(v) ? v.toLocaleString() : parseFloat(v).toFixed(3);

// ── Shared tooltip ────────────────────────────────────────────────────────────
function ChartTip({ active, payload, label, valueLabel = "Value", valueSuffix = "" }) {
  const C = useC();
  if (!active || !payload?.length) return null;
  return (
    <div className="tt">
      <div style={{ color: C.textSub, marginBottom: 4, fontSize: 11 }}>{label}</div>
      <div style={{ color: C.accent }}>{valueLabel}: {fmtNum(payload[0].value)}{valueSuffix}</div>
    </div>
  );
}

// ── Section divider ───────────────────────────────────────────────────────────
function Section({ label, icon, children, style }) {
  const C = useC();
  return (
    <div style={{ marginBottom: 32, ...style }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
        <span style={{ fontSize: 15 }}>{icon}</span>
        <span style={{ fontFamily: C.mono, fontSize: 11, fontWeight: 600, color: C.muted, letterSpacing: "0.1em", textTransform: "uppercase" }}>
          {label}
        </span>
        <div style={{ flex: 1, height: 1, background: C.borderSub }} />
      </div>
      {children}
    </div>
  );
}

// ── Score gauge SVG ───────────────────────────────────────────────────────────
function ScoreGauge({ score, size = 120 }) {
  const C = useC();
  const color = scoreColor(score, C);
  const r = size / 2 - 10;
  const circ = 2 * Math.PI * r;
  const dash = (score / 100) * circ;
  const center = size / 2;
  return (
    <div style={{ position: "relative", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={center} cy={center} r={r} fill="none" stroke="#0a1928" strokeWidth={8} />
        <circle cx={center} cy={center} r={r} fill="none" stroke={color} strokeWidth={8}
          strokeDasharray={`${dash} ${circ}`} strokeLinecap="round"
          style={{ transition: "stroke-dasharray 1.4s cubic-bezier(0.4,0,0.2,1)" }} />
      </svg>
      <div style={{ position: "absolute", textAlign: "center" }}>
        <div style={{ fontFamily: C.mono, fontSize: size > 100 ? 28 : 20, fontWeight: 600, color, lineHeight: 1 }}>{score}</div>
        <div style={{ fontFamily: C.mono, fontSize: 9, color: C.muted, marginTop: 1, letterSpacing: "0.1em" }}>/100</div>
      </div>
    </div>
  );
}

// ── Mini radar for score components ──────────────────────────────────────────
function ScoreRadar({ scores }) {
  const C = useC();
  const data = [
    { subject: "Missing", value: scores.missing },
    { subject: "Dupes",   value: scores.duplicates },
    { subject: "Types",   value: scores.type_consistency },
  ];
  return (
    <RadarChart cx={80} cy={75} outerRadius={55} width={160} height={150} data={data}>
      <PolarGrid stroke={C.borderSub} />
      <PolarAngleAxis dataKey="subject" tick={{ fill: C.muted, fontSize: 10, fontFamily: C.mono }} />
      <Radar dataKey="value" stroke={C.accent} fill={C.accent} fillOpacity={0.18} dot={{ fill: C.accent, r: 3 }} />
    </RadarChart>
  );
}

// ── Correlation heatmap ───────────────────────────────────────────────────────
function CorrHeatmap({ correlation }) {
  const C = useC();
  const { columns, matrix } = correlation;
  if (!columns.length) return <div style={{ color: C.muted, fontFamily: C.mono, fontSize: 12, padding: 20 }}>Need ≥2 numeric columns.</div>;

  const n = columns.length;
  const cellSize = Math.min(52, Math.floor(560 / n));
  const fontSize = cellSize < 36 ? 8 : 10;

  const corrMap = {};
  matrix.forEach(({ row, col, value }) => { corrMap[`${row}||${col}`] = value; });

  const heatColor = (v) => {
    if (v == null) return C.surface;
    const abs = Math.abs(v);
    if (v === 1) return "#1a3a6a";
    if (v > 0.9) return `rgba(240,96,112,${abs})`;
    if (v > 0.7) return `rgba(240,96,112,${abs * 0.7})`;
    if (v > 0)   return `rgba(41,182,246,${abs * 0.5})`;
    if (v < -0.7) return `rgba(157,127,234,${Math.abs(v) * 0.7})`;
    if (v < 0)   return `rgba(157,127,234,${Math.abs(v) * 0.4})`;
    return "#0f1a28";
  };

  const [tooltip, setTooltip] = useState(null);

  return (
    <div style={{ overflowX: "auto" }}>
      <div style={{ display: "flex", gap: 0 }}>
        {/* Y-axis labels */}
        <div style={{ display: "flex", flexDirection: "column", paddingTop: cellSize + 4 }}>
          {columns.map(c => (
            <div key={c} style={{ height: cellSize, display: "flex", alignItems: "center", justifyContent: "flex-end", paddingRight: 6 }}>
              <span style={{ fontFamily: C.mono, fontSize: 9, color: C.muted, whiteSpace: "nowrap", maxWidth: 80, overflow: "hidden", textOverflow: "ellipsis" }}>{c}</span>
            </div>
          ))}
        </div>
        {/* Grid */}
        <div>
          {/* X-axis labels */}
          <div style={{ display: "flex" }}>
            {columns.map(c => (
              <div key={c} style={{ width: cellSize, height: cellSize, display: "flex", alignItems: "flex-end", justifyContent: "center", paddingBottom: 4 }}>
                <span style={{ fontFamily: C.mono, fontSize: 9, color: C.muted, writingMode: "vertical-rl", transform: "rotate(180deg)", maxHeight: cellSize - 6, overflow: "hidden" }}>{c}</span>
              </div>
            ))}
          </div>
          {columns.map(rowC => (
            <div key={rowC} style={{ display: "flex" }}>
              {columns.map(colC => {
                const v = corrMap[`${rowC}||${colC}`];
                const isActive = tooltip && tooltip.row === rowC && tooltip.col === colC;
                return (
                  <div key={colC}
                    className="hm-cell"
                    style={{ width: cellSize, height: cellSize, background: heatColor(v), outline: isActive ? `1px solid ${C.accent}` : undefined }}
                    onMouseEnter={() => setTooltip({ row: rowC, col: colC, val: v })}
                    onMouseLeave={() => setTooltip(null)}
                  >
                    {cellSize > 30 && v != null && <span style={{ color: "rgba(255,255,255,0.8)", fontSize }}>{v?.toFixed(2)}</span>}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      {tooltip && (
        <div style={{ marginTop: 10, fontFamily: C.mono, fontSize: 12, color: C.textSub }}>
          <span style={{ color: C.text }}>{tooltip.row}</span> × <span style={{ color: C.text }}>{tooltip.col}</span>
          {" → "}
          <span style={{ color: tooltip.val > 0.7 ? C.red : tooltip.val < -0.5 ? C.purple : C.accent, fontWeight: 600 }}>
            r = {tooltip.val?.toFixed(4) ?? "—"}
          </span>
        </div>
      )}
      {/* Legend */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
        {[
          { color: C.red,    label: "Strong positive (>0.7)" },
          { color: C.accent, label: "Weak positive" },
          { color: "#0f1a28",label: "~0" },
          { color: C.purple, label: "Negative" },
        ].map(({ color, label }) => (
          <div key={label} style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <div style={{ width: 12, height: 12, borderRadius: 3, background: color, border: `1px solid ${C.border}` }} />
            <span style={{ fontFamily: C.mono, fontSize: 10, color: C.muted }}>{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Column detail card ────────────────────────────────────────────────────────
function ColumnCard({ col, expanded, onClick }) {
  const C = useC();
  const health = col.completeness_pct >= 95 && col.outlier_pct < 5 ? "good"
    : col.completeness_pct < 70 || col.outlier_pct > 15 ? "bad" : "warning";
  const hc = { good: C.green, warning: C.yellow, bad: C.red }[health];

  return (
    <div className="col-card" onClick={onClick} style={{ borderLeft: `3px solid ${hc}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
        <div>
          <div style={{ fontFamily: C.mono, fontSize: 13, fontWeight: 600, color: C.text }}>{col.column}</div>
          <div style={{ fontFamily: C.mono, fontSize: 10, color: C.muted, marginTop: 2 }}>{col.dtype}</div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
          <span className="badge" style={{ background: hc + "20", color: hc }}>{fmtPct(col.completeness_pct)} complete</span>
          {col.is_numeric && <span className="badge" style={{ background: C.accentDim, color: C.accent }}>numeric</span>}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))", gap: 8 }}>
        <StatPill label="Missing" value={fmtPct(100 - col.completeness_pct)} color={col.completeness_pct < 80 ? C.red : C.muted} />
        <StatPill label="Unique" value={fmt(col.n_unique)} color={C.textSub} />
        <StatPill label="Cardinality" value={fmtPct(col.cardinality_pct)} color={col.cardinality_pct > 80 ? C.yellow : C.muted} />
        {col.is_numeric && <>
          <StatPill label="Mean" value={fmtNum(col.mean)} color={C.textSub} />
          <StatPill label="Std" value={fmtNum(col.std)} color={C.textSub} />
          <StatPill label="Outliers" value={fmtPct(col.outlier_pct)} color={col.outlier_pct > 10 ? C.red : col.outlier_pct > 5 ? C.yellow : C.muted} />
        </>}
      </div>

      {expanded && col.is_numeric && (
        <div style={{ marginTop: 14, paddingTop: 14, borderTop: `1px solid ${C.borderSub}`, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))", gap: 10 }}>
          <StatPill label="Min" value={fmtNum(col.min)} color={C.textSub} />
          <StatPill label="Q1" value={fmtNum(col.q1)} color={C.textSub} />
          <StatPill label="Median" value={fmtNum(col.median)} color={C.textSub} />
          <StatPill label="Q3" value={fmtNum(col.q3)} color={C.textSub} />
          <StatPill label="Max" value={fmtNum(col.max)} color={C.textSub} />
          <StatPill label="Skewness" value={fmtNum(col.skewness)}
            color={Math.abs(col.skewness || 0) > 2 ? C.red : Math.abs(col.skewness || 0) > 1 ? C.yellow : C.muted} />
          <StatPill label="Kurtosis" value={fmtNum(col.kurtosis)} color={C.muted} />
          <StatPill label="Zeros" value={fmt(col.zero_count)} color={C.muted} />
          <StatPill label="Negatives" value={fmt(col.negative_count)} color={C.muted} />
        </div>
      )}

      {expanded && !col.is_numeric && col.top_values.length > 0 && (
        <div style={{ marginTop: 14, paddingTop: 14, borderTop: `1px solid ${C.borderSub}` }}>
          <div style={{ fontFamily: C.mono, fontSize: 10, color: C.muted, marginBottom: 8, letterSpacing: "0.08em" }}>TOP VALUES</div>
          {col.top_values.map(tv => (
            <div key={tv.value} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
              <div style={{ fontFamily: C.mono, fontSize: 11, color: C.text, minWidth: 100, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{tv.value}</div>
              <div style={{ flex: 1 }}>
                <div className="pbar"><div className="pbar-fill" style={{ width: `${tv.pct}%`, background: C.accent }} /></div>
              </div>
              <div style={{ fontFamily: C.mono, fontSize: 11, color: C.muted, minWidth: 40, textAlign: "right" }}>{tv.pct}%</div>
            </div>
          ))}
        </div>
      )}

      <div style={{ fontFamily: C.mono, fontSize: 10, color: C.muted, marginTop: 10, textAlign: "right" }}>
        {expanded ? "▲ collapse" : "▼ expand"}
      </div>
    </div>
  );
}

function StatPill({ label, value, color }) {
  const C = useC();
  return (
    <div style={{ background: C.surface, borderRadius: 8, padding: "8px 10px", border: `1px solid ${C.borderSub}` }}>
      <div style={{ fontFamily: C.mono, fontSize: 9, color: C.muted, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 3 }}>{label}</div>
      <div style={{ fontFamily: C.mono, fontSize: 13, fontWeight: 600, color: color || C.text }}>{value}</div>
    </div>
  );
}

// ── Traffic light panel ───────────────────────────────────────────────────────
function RiskCard({ label, riskLevel, details, extra }) {
  const C = useC();
  const color = riskColor(riskLevel, C);
  return (
    <div className="card" style={{ flex: "1 1 200px", borderLeft: `3px solid ${color}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{label}</div>
        <span className="badge" style={{ background: color + "20", color }}>{riskLabel(riskLevel)}</span>
      </div>
      <div style={{ display: "flex", gap: 4, marginBottom: 10 }}>
        {["low", "medium", "high"].map(l => (
          <div key={l} style={{ flex: 1, height: 3, borderRadius: 999, background: riskLevel === l ? riskColor(l, C) : C.borderSub, transition: "background 0.3s" }} />
        ))}
      </div>
      <div style={{ fontFamily: C.mono, fontSize: 11, color: C.muted }}>{details}</div>
      {extra}
    </div>
  );
}

// ── Tabs ──────────────────────────────────────────────────────────────────────
const TABS = [
  { id: "overview",     label: "Overview" },
  { id: "diagnosis",    label: "Diagnosis" },
  { id: "columns",      label: "Columns" },
  { id: "correlations", label: "Correlations" },
  { id: "distributions",label: "Distributions" },
  { id: "preview",      label: "Data Preview" },
  { id: "history",      label: "History" },
  { id: "settings",     label: "Settings" },
  { id: "about",        label: "About Us" },
];

// ── Tab: Overview ─────────────────────────────────────────────────────────────
function TabOverview({ r }) {
  const C = useC();
  const radarData = [
    { subject: "Completeness", value: r.quality.component_scores.missing },
    { subject: "No Dupes",     value: r.quality.component_scores.duplicates },
    { subject: "Type Safety",  value: r.quality.component_scores.type_consistency },
    { subject: "No Outliers",  value: Math.max(0, 100 - r.noise.overall_outlier_pct * 5) },
    { subject: "Balance",      value: r.imbalance.risk_level === "low" ? 95 : r.imbalance.risk_level === "medium" ? 55 : 20 },
    { subject: "No Leakage",   value: r.leakage.risk_level === "low" ? 95 : 20 },
  ];

  const dtypes = r.dtype_breakdown.chart_data.filter(d => d.count > 0);
  const DTYPE_COLORS = [C.accent, C.purple, C.green, C.yellow, C.orange];

  return (
    <div>
      {/* KPI row */}
      <Section label="Key Metrics" icon="◈">
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "stretch" }}>
          {/* Score + Benchmark */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 150 }}>
            <div className="card fade-up stagger-1" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
              <div style={{ fontFamily: C.mono, fontSize: 10, color: C.muted, letterSpacing: "0.1em", textTransform: "uppercase" }}>Quality Score</div>
              <ScoreGauge score={r.quality.overall_score} />
              <span className="badge" style={{ background: scoreColor(r.quality.overall_score, C) + "20", color: scoreColor(r.quality.overall_score, C) }}>
                {r.quality.overall_score >= 90 ? "Pristine" : r.quality.overall_score >= 80 ? "Excellent" : r.quality.overall_score >= 65 ? "Good" : r.quality.overall_score >= 50 ? "Needs Work" : r.quality.overall_score >= 35 ? "Poor" : "Critical"}
              </span>
            </div>

            {/* Score Benchmark Table */}
            <div className="card fade-up stagger-2" style={{ padding: "14px 16px", minWidth: 220 }}>
              <div style={{ fontFamily: C.mono, fontSize: 10, color: C.muted, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 10 }}>Score Benchmark</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                {[
                  { min: 90, max: 100, grade: "S", label: "Pristine",    color: "#22d3ee", tip: "Production-ready, no issues" },
                  { min: 80, max: 89,  grade: "A", label: "Excellent",   color: "#2dd4a0", tip: "Minor imperfections only" },
                  { min: 65, max: 79,  grade: "B", label: "Good",        color: "#29b6f6", tip: "Light cleanup recommended" },
                  { min: 50, max: 64,  grade: "C", label: "Needs Work",  color: "#f5c842", tip: "Moderate issues present" },
                  { min: 35, max: 49,  grade: "D", label: "Poor",        color: "#f59e42", tip: "Significant problems" },
                  { min: 0,  max: 34,  grade: "F", label: "Critical",    color: "#f06070", tip: "Major rework required" },
                ].map(({ min, max, grade, label, color, tip }) => {
                  const isActive = r.quality.overall_score >= min && r.quality.overall_score <= max;
                  return (
                    <div key={grade} style={{
                      display: "flex", alignItems: "center", gap: 8,
                      padding: "6px 8px", borderRadius: 8,
                      background: isActive ? color + "18" : "transparent",
                      border: isActive ? `1px solid ${color}50` : "1px solid transparent",
                      transition: "all 0.2s",
                      position: "relative"
                    }}>
                      {/* Active indicator arrow */}
                      {isActive && (
                        <div style={{
                          position: "absolute", left: -10,
                          color, fontSize: 12, fontWeight: 800,
                          lineHeight: 1
                        }}>▶</div>
                      )}
                      {/* Grade badge */}
                      <span style={{
                        fontFamily: C.mono, fontWeight: 800, fontSize: 12,
                        color: isActive ? color : C.muted,
                        width: 16, textAlign: "center", flexShrink: 0
                      }}>{grade}</span>
                      {/* Range */}
                      <span style={{
                        fontFamily: C.mono, fontSize: 10,
                        color: isActive ? color + "cc" : C.muted,
                        width: 48, flexShrink: 0
                      }}>{min}–{max}</span>
                      {/* Label */}
                      <span style={{
                        fontSize: 11, fontWeight: isActive ? 700 : 400,
                        color: isActive ? C.text : C.textSub,
                        flex: 1
                      }}>{label}</span>
                      {/* You are here */}
                      {isActive && (
                        <span style={{
                          fontFamily: C.mono, fontSize: 9, fontWeight: 700,
                          color, background: color + "22",
                          padding: "2px 6px", borderRadius: 999,
                          whiteSpace: "nowrap"
                        }}>← you</span>
                      )}
                    </div>
                  );
                })}
              </div>
              <div style={{
                marginTop: 10, paddingTop: 10, borderTop: `1px solid ${C.borderSub}`,
                fontFamily: C.mono, fontSize: 10, color: C.muted, lineHeight: 1.55
              }}>
                Your score: <span style={{ color: scoreColor(r.quality.overall_score, C), fontWeight: 700 }}>{r.quality.overall_score}/100</span>
              </div>
            </div>
          </div>

          {/* Stats grid */}
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 12, minWidth: 260 }}>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              {[
                { label: "Rows",       value: r.rows.toLocaleString(),                             color: C.text },
                { label: "Columns",    value: r.columns,                                           color: C.text },
                { label: "Missing",    value: fmtPct(r.quality.missing_rate_pct),                  color: r.quality.missing_rate_pct > 10 ? C.red : C.green },
                { label: "Duplicates", value: r.quality.duplicate_rows,                            color: r.quality.duplicate_rows > 0 ? C.yellow : C.green },
                { label: "Outliers",   value: fmtPct(r.noise.overall_outlier_pct),                 color: r.noise.risk_level === "high" ? C.red : C.green },
                { label: "Memory",     value: `${r.memory_info.total_kb < 1024 ? r.memory_info.total_kb + " KB" : r.memory_info.total_mb + " MB"}`, color: C.textSub },
              ].map(({ label, value, color }) => (
                <div key={label} className="card-sm fade-up stagger-2" style={{ flex: "1 1 90px" }}>
                  <div style={{ fontFamily: C.mono, fontSize: 9, color: C.muted, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 6 }}>{label}</div>
                  <div style={{ fontFamily: C.mono, fontSize: 24, fontWeight: 700, color, lineHeight: 1 }}>{value}</div>
                </div>
              ))}
            </div>

            {/* Component scores bars */}
            <div className="card fade-up stagger-3">
              <div style={{ fontFamily: C.mono, fontSize: 10, color: C.muted, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 12 }}>Score Components</div>
              {[
                { label: "Missing Values",    val: r.quality.component_scores.missing },
                { label: "No Duplicates",     val: r.quality.component_scores.duplicates },
                { label: "Type Consistency",  val: r.quality.component_scores.type_consistency },
              ].map(({ label, val }) => (
                <div key={label} style={{ marginBottom: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4, fontSize: 12 }}>
                    <span style={{ color: C.textSub }}>{label}</span>
                    <span style={{ fontFamily: C.mono, color: scoreColor(val, C) }}>{val}</span>
                  </div>
                  <div className="pbar"><div className="pbar-fill" style={{ width: `${val}%`, background: scoreColor(val, C) }} /></div>
                </div>
              ))}
            </div>
          </div>

          {/* Radar */}
          <div className="card fade-up stagger-4" style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minWidth: 180 }}>
            <div style={{ fontFamily: C.mono, fontSize: 10, color: C.muted, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 4 }}>Health Radar</div>
            <RadarChart cx={90} cy={85} outerRadius={65} width={180} height={175} data={radarData}>
              <PolarGrid stroke={C.borderSub} />
              <PolarAngleAxis dataKey="subject" tick={{ fill: C.muted, fontSize: 9, fontFamily: C.mono }} />
              <Radar dataKey="value" stroke={C.accent} fill={C.accent} fillOpacity={0.15} dot={{ fill: C.accent, r: 2.5 }} />
            </RadarChart>
          </div>
        </div>
      </Section>

      {/* Risk signals */}
      <Section label="Risk Signals" icon="⚑">
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
          <RiskCard label="Leakage Risk" riskLevel={r.leakage.risk_level}
            details={r.leakage.leaky_features?.length ? `${r.leakage.leaky_features.length} leaky feature(s)` : r.leakage.reason || "No leakage detected"} />
          <RiskCard label="Class Imbalance" riskLevel={r.imbalance.risk_level}
            details={r.imbalance.minority_class_pct != null ? `Minority: ${r.imbalance.minority_class_pct}%` : r.imbalance.reason || "—"} />
          <RiskCard label="Outlier Noise" riskLevel={r.noise.risk_level}
            details={`${r.noise.overall_outlier_pct}% via IQR method`} />
          <RiskCard label="Skewness" riskLevel={r.skewness.filter(s => s.severity === "high").length > 0 ? "high" : r.skewness.filter(s => s.severity === "medium").length > 0 ? "medium" : "low"}
            details={`${r.skewness.filter(s => s.severity !== "low").length} skewed column(s)`} />
        </div>
      </Section>

      {/* Data type breakdown */}
      <Section label="Column Type Breakdown" icon="▦">
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "stretch" }}>
          <div className="card" style={{ flex: "0 0 auto" }}>
            <ResponsiveContainer width={220} height={180}>
              <PieChart>
                <Pie data={dtypes} dataKey="count" nameKey="type" cx="50%" cy="50%"
                  outerRadius={70} innerRadius={35}
                  label={({ type, count }) => `${type}: ${count}`}
                  labelLine={false}>
                  {dtypes.map((_, i) => <Cell key={i} fill={DTYPE_COLORS[i % DTYPE_COLORS.length]} />)}
                </Pie>
                <Tooltip content={({ active, payload }) => active && payload?.length ? <div className="tt"><div style={{ color: C.accent }}>{payload[0].name}: {payload[0].value}</div></div> : null} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="card" style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10, justifyContent: "center" }}>
            {dtypes.map((d, i) => (
              <div key={d.type} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ width: 10, height: 10, borderRadius: 3, background: DTYPE_COLORS[i % DTYPE_COLORS.length], flexShrink: 0 }} />
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 3, fontSize: 12 }}>
                    <span style={{ color: C.text }}>{d.type}</span>
                    <span style={{ fontFamily: C.mono, color: DTYPE_COLORS[i % DTYPE_COLORS.length] }}>{d.count}</span>
                  </div>
                  <div className="pbar">
                    <div className="pbar-fill" style={{ width: `${(d.count / r.columns) * 100}%`, background: DTYPE_COLORS[i % DTYPE_COLORS.length] }} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Section>

      {/* Missing values chart */}
      <Section label="Missing Values per Column" icon="□">
        {(() => {
          const data = r.quality.missing_per_column.filter(d => d.missing_pct > 0);
          if (!data.length) return (
            <div className="card" style={{ textAlign: "center", padding: 32, fontFamily: C.mono, fontSize: 13, color: C.green }}>
              No missing values found in any column
            </div>
          );
          return (
            <div className="card">
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={data} margin={{ top: 4, right: 4, left: -15, bottom: 50 }}>
                  <CartesianGrid vertical={false} stroke={C.borderSub} />
                  <XAxis dataKey="column" tick={{ fill: C.muted, fontSize: 10, fontFamily: C.mono }}
                    angle={-35} textAnchor="end" interval={0} axisLine={{ stroke: C.borderSub }} tickLine={false} />
                  <YAxis tick={{ fill: C.muted, fontSize: 10, fontFamily: C.mono }}
                    axisLine={false} tickLine={false} tickFormatter={v => `${v}%`} />
                  <Tooltip content={({ active, payload, label }) =>
                    active && payload?.length ? <div className="tt"><div style={{ color: C.muted, marginBottom: 4 }}>{label}</div><div style={{ color: C.accent }}>{payload[0].value}% missing ({r.quality.missing_per_column.find(c => c.column === label)?.missing_count} rows)</div></div> : null} />
                  <Bar dataKey="missing_pct" radius={[4, 4, 0, 0]}>
                    {data.map((d, i) => <Cell key={i} fill={d.missing_pct > 30 ? C.red : d.missing_pct > 10 ? C.yellow : C.accent} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          );
        })()}
      </Section>

      {/* Class distribution if applicable */}
      {r.imbalance.class_distribution?.length > 0 && (
        <Section label="Class Distribution" icon="◉">
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "stretch" }}>
            <div className="card" style={{ flex: "0 0 auto" }}>
              <ResponsiveContainer width={200} height={200}>
                <PieChart>
                  <Pie data={r.imbalance.class_distribution} dataKey="count" nameKey="class"
                    cx="50%" cy="50%" outerRadius={80} innerRadius={40}>
                    {r.imbalance.class_distribution.map((_, i) => (
                      <Cell key={i} fill={[C.accent, C.red, C.yellow, C.green, C.purple][i % 5]} />
                    ))}
                  </Pie>
                  <Tooltip content={({ active, payload }) => active && payload?.length ? <div className="tt"><div style={{ color: C.accent }}>{payload[0].name}: {payload[0].value} rows</div></div> : null} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div style={{ flex: 1, display: "flex", flexWrap: "wrap", gap: 10 }}>
              {r.imbalance.class_distribution.map((d, i) => (
                <div key={d.class} className="card-sm" style={{ flex: "1 1 100px", borderLeft: `3px solid ${[C.accent, C.red, C.yellow, C.green, C.purple][i % 5]}` }}>
                  <div style={{ fontFamily: C.mono, fontSize: 11, color: C.muted, marginBottom: 4 }}>{d.class}</div>
                  <div style={{ fontFamily: C.mono, fontSize: 24, fontWeight: 700, color: d.pct < 15 ? C.red : C.green }}>{d.pct}%</div>
                  <div style={{ fontFamily: C.mono, fontSize: 10, color: C.muted, marginTop: 3 }}>{d.count.toLocaleString()} rows</div>
                </div>
              ))}
            </div>
          </div>
        </Section>
      )}
    </div>
  );
}

// ── Tab: Diagnosis ────────────────────────────────────────────────────────────
function TabDiagnosis({ r }) {
  const C = useC();
  const d = r.diagnosis;
  const verdictClass = `verdict-${d.verdict_type}`;
  const verdictColor = { good: C.green, warning: C.yellow, bad: C.red }[d.verdict_type] || C.muted;

  return (
    <div>
      {/* Verdict banner */}
      <div className={`${verdictClass} fade-up`} style={{ padding: "20px 24px", marginBottom: 28, display: "flex", gap: 16, alignItems: "flex-start" }}>
        <div style={{ fontSize: 28, flexShrink: 0 }}>
          {d.verdict_type === "good" ? "●" : d.verdict_type === "warning" ? "▲" : "✕"}
        </div>
        <div>
          <div style={{ fontFamily: C.sans, fontSize: 15, fontWeight: 700, color: verdictColor, marginBottom: 6 }}>
            Overall Verdict
          </div>
          <div style={{ fontSize: 14, color: C.text, lineHeight: 1.6 }}>{d.verdict}</div>
          <div style={{ display: "flex", gap: 12, marginTop: 10, flexWrap: "wrap" }}>
            <span className="badge" style={{ background: C.green + "20", color: C.green }}> {d.n_good} good</span>
            <span className="badge" style={{ background: C.yellow + "20", color: C.yellow }}> {d.n_warning} warnings</span>
            <span className="badge" style={{ background: C.red + "20", color: C.red }}> {d.n_bad} issues</span>
          </div>
        </div>
      </div>

      {/* Findings */}
      <Section label="Findings" icon="●">
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {d.findings.map((f, i) => (
            <div key={i} className={`finding ${f.type} fade-up`} style={{ animationDelay: `${i * 0.04}s`, opacity: 0 }}>
              <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                <span style={{
                  width: 22, height: 22, borderRadius: "50%", flexShrink: 0,
                  background: findingColor(f.type, C) + "25", color: findingColor(f.type, C),
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontFamily: C.mono, fontSize: 11, fontWeight: 700, marginTop: 1
                }}>{findingIcon(f.type)}</span>
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 5, flexWrap: "wrap" }}>
                    <span className="badge" style={{ background: findingColor(f.type, C) + "20", color: findingColor(f.type, C), fontSize: 9 }}>{f.category}</span>
                    <span style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{f.title}</span>
                  </div>
                  <p style={{ fontSize: 13, color: C.textSub, lineHeight: 1.65 }}>{f.body}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </Section>

      {/* Recommendations */}
      {d.recommendations.length > 0 && (
        <Section label="Action Plan" icon="→">
          <div className="card">
            <ol style={{ paddingLeft: 20, display: "flex", flexDirection: "column", gap: 12 }}>
              {d.recommendations.map((rec, i) => (
                <li key={i} style={{ fontSize: 13, color: C.text, lineHeight: 1.65 }}>
                  <span style={{ color: C.textSub }}>{rec}</span>
                </li>
              ))}
            </ol>
          </div>
        </Section>
      )}
    </div>
  );
}

// ── Tab: Columns ──────────────────────────────────────────────────────────────
function TabColumns({ r }) {
  const C = useC();
  const [expanded, setExpanded] = useState(null);
  const [filter, setFilter] = useState("all");

  const filtered = r.column_stats.filter(c => {
    if (filter === "numeric") return c.is_numeric;
    if (filter === "categorical") return !c.is_numeric;
    if (filter === "issues") return c.completeness_pct < 90 || c.outlier_pct > 5 || c.n_unique === 1;
    return true;
  });

  return (
    <div>
      <div style={{ display: "flex", gap: 10, marginBottom: 20, alignItems: "center", flexWrap: "wrap" }}>
        <div className="tab-bar" style={{ flex: "0 0 auto" }}>
          {[
            { id: "all", label: `All (${r.column_stats.length})` },
            { id: "numeric", label: `Numeric (${r.column_stats.filter(c => c.is_numeric).length})` },
            { id: "categorical", label: `Categorical (${r.column_stats.filter(c => !c.is_numeric).length})` },
            { id: "issues", label: `Issues (${r.column_stats.filter(c => c.completeness_pct < 90 || c.outlier_pct > 5 || c.n_unique === 1).length})` },
          ].map(t => (
            <button key={t.id} className={`tab ${filter === t.id ? "active" : ""}`} onClick={() => setFilter(t.id)}>{t.label}</button>
          ))}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))", gap: 12 }}>
        {filtered.map(col => (
          <ColumnCard key={col.column} col={col}
            expanded={expanded === col.column}
            onClick={() => setExpanded(expanded === col.column ? null : col.column)} />
        ))}
      </div>
    </div>
  );
}

// ── Tab: Correlations ─────────────────────────────────────────────────────────
function TabCorrelations({ r }) {
  const C = useC();
  const { columns, strong_pairs } = r.correlation;
  return (
    <div>
      <Section label="Pearson Correlation Heatmap" icon="🔥">
        <div className="card">
          <CorrHeatmap correlation={r.correlation} />
        </div>
      </Section>

      {strong_pairs.length > 0 && (
        <Section label={`Strong Pairs (|r| > 0.7) — ${strong_pairs.length} found`} icon="⚡">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 10 }}>
            {strong_pairs.map((pair, i) => {
              const absV = Math.abs(pair.correlation);
              const color = absV > 0.9 ? C.red : C.yellow;
              return (
                <div key={i} className="card-sm" style={{ borderLeft: `3px solid ${color}` }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                    <span className="badge" style={{ background: color + "20", color }}>{pair.strength}</span>
                    <span className="badge" style={{ background: (pair.direction === "positive" ? C.accent : C.purple) + "20", color: pair.direction === "positive" ? C.accent : C.purple }}>
                      {pair.direction}
                    </span>
                  </div>
                  <div style={{ fontFamily: C.mono, fontSize: 12, color: C.text, marginBottom: 4 }}>
                    {pair.feature_a} <span style={{ color: C.muted }}>×</span> {pair.feature_b}
                  </div>
                  <div style={{ fontFamily: C.mono, fontSize: 20, fontWeight: 700, color }}>
                    r = {pair.correlation}
                  </div>
                  {absV > 0.9 && (
                    <div style={{ marginTop: 8, fontSize: 12, color: C.muted, lineHeight: 1.5 }}>
                      Very high correlation — one may be redundant or derived from the other.
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Section>
      )}

      {strong_pairs.length === 0 && (
        <div className="card" style={{ textAlign: "center", padding: 32, fontFamily: C.mono, fontSize: 13, color: C.green }}>
          No strong correlations found between feature pairs (|r| ≤ 0.7)
        </div>
      )}

      {/* Correlation with target */}
      {r.target_column && (() => {
        const targetCorrs = r.correlation.matrix
          .filter(m => (m.row === r.target_column || m.col === r.target_column) && m.row !== m.col)
          .map(m => ({ column: m.row === r.target_column ? m.col : m.row, value: m.value }))
          .filter(m => m.value != null)
          .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));

        if (!targetCorrs.length) return null;
        return (
          <Section label={`Feature Correlation with Target: ${r.target_column}`} icon="◆">
            <div className="card">
              <ResponsiveContainer width="100%" height={Math.max(200, targetCorrs.length * 28 + 40)}>
                <BarChart data={targetCorrs} layout="vertical" margin={{ top: 4, right: 40, left: 10, bottom: 4 }}>
                  <CartesianGrid horizontal={false} stroke={C.borderSub} />
                  <XAxis type="number" domain={[-1, 1]} tick={{ fill: C.muted, fontSize: 10, fontFamily: C.mono }}
                    axisLine={false} tickLine={false} tickFormatter={v => v.toFixed(1)} />
                  <YAxis type="category" dataKey="column" width={120}
                    tick={{ fill: C.textSub, fontSize: 11, fontFamily: C.mono }} axisLine={false} tickLine={false} />
                  <Tooltip content={({ active, payload, label }) =>
                    active && payload?.length ? <div className="tt"><div style={{ color: C.muted }}>{label}</div><div style={{ color: C.accent }}>r = {payload[0].value?.toFixed(4)}</div></div> : null} />
                  <ReferenceLine x={0} stroke={C.border} strokeDasharray="3 3" />
                  <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                    {targetCorrs.map((d, i) => (
                      <Cell key={i} fill={d.value > 0.7 ? C.red : d.value > 0.4 ? C.yellow : d.value < -0.4 ? C.purple : C.accent} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Section>
        );
      })()}
    </div>
  );
}

// ── Tab: Distributions ────────────────────────────────────────────────────────
function TabDistributions({ r }) {
  const C = useC();
  const skewData = r.skewness.slice(0, 20);
  const outlierData = r.noise.column_stats.slice(0, 15);

  return (
    <div>
      {/* Skewness chart */}
      <Section label="Skewness by Column" icon="〜">
        {skewData.length === 0 ? (
          <div className="card" style={{ textAlign: "center", padding: 32, fontFamily: C.mono, fontSize: 13, color: C.muted }}>No numeric columns found.</div>
        ) : (
          <div className="card">
            <div style={{ fontSize: 13, color: C.muted, marginBottom: 16, lineHeight: 1.6 }}>
              Skewness measures distribution asymmetry. <span style={{ color: C.yellow }}>|skew| &gt; 1</span> is moderate, <span style={{ color: C.red }}>|skew| &gt; 2</span> is severe. Positive = right tail, Negative = left tail.
            </div>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={skewData} margin={{ top: 4, right: 10, left: -10, bottom: 60 }}>
                <CartesianGrid vertical={false} stroke={C.borderSub} />
                <XAxis dataKey="column" tick={{ fill: C.muted, fontSize: 10, fontFamily: C.mono }}
                  angle={-35} textAnchor="end" interval={0} axisLine={{ stroke: C.borderSub }} tickLine={false} />
                <YAxis tick={{ fill: C.muted, fontSize: 10, fontFamily: C.mono }} axisLine={false} tickLine={false} />
                <Tooltip content={({ active, payload, label }) =>
                  active && payload?.length ? <div className="tt">
                    <div style={{ color: C.muted, marginBottom: 4 }}>{label}</div>
                    <div style={{ color: C.accent }}>Skewness: {payload[0].value?.toFixed(3)}</div>
                    <div style={{ color: C.textSub, marginTop: 4, fontSize: 11 }}>{r.skewness.find(s => s.column === label)?.interpretation}</div>
                  </div> : null} />
                <ReferenceLine y={1} stroke={C.yellow} strokeDasharray="4 4" label={{ value: "mod", fill: C.yellow, fontSize: 10 }} />
                <ReferenceLine y={-1} stroke={C.yellow} strokeDasharray="4 4" />
                <ReferenceLine y={2} stroke={C.red} strokeDasharray="4 4" label={{ value: "severe", fill: C.red, fontSize: 10 }} />
                <ReferenceLine y={-2} stroke={C.red} strokeDasharray="4 4" />
                <Bar dataKey="skewness" radius={[4, 4, 0, 0]}>
                  {skewData.map((d, i) => (
                    <Cell key={i} fill={Math.abs(d.skewness) > 2 ? C.red : Math.abs(d.skewness) > 1 ? C.yellow : C.accent} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Section>

      {/* Skewness detail cards */}
      {skewData.filter(s => s.severity !== "low").length > 0 && (
        <Section label="Skewness Details" icon="📐">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 10 }}>
            {skewData.filter(s => s.severity !== "low").map(s => (
              <div key={s.column} className="card-sm" style={{ borderLeft: `3px solid ${s.severity === "high" ? C.red : C.yellow}` }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <span style={{ fontFamily: C.mono, fontSize: 13, fontWeight: 600, color: C.text }}>{s.column}</span>
                  <span className="badge" style={{ background: (s.severity === "high" ? C.red : C.yellow) + "20", color: s.severity === "high" ? C.red : C.yellow }}>
                    {s.direction}
                  </span>
                </div>
                <div style={{ display: "flex", gap: 12, marginBottom: 8 }}>
                  <div><div style={{ fontFamily: C.mono, fontSize: 9, color: C.muted }}>SKEWNESS</div><div style={{ fontFamily: C.mono, fontSize: 16, fontWeight: 700, color: s.severity === "high" ? C.red : C.yellow }}>{s.skewness?.toFixed(3)}</div></div>
                  <div><div style={{ fontFamily: C.mono, fontSize: 9, color: C.muted }}>KURTOSIS</div><div style={{ fontFamily: C.mono, fontSize: 16, fontWeight: 700, color: C.textSub }}>{s.kurtosis?.toFixed(3)}</div></div>
                </div>
                <p style={{ fontSize: 12, color: C.muted, lineHeight: 1.55 }}>{s.interpretation}</p>
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* Outlier horizontal bars */}
      {outlierData.length > 0 && (
        <Section label="Outlier Rate per Column (IQR method)" icon="◎">
          <div className="card">
            <div style={{ fontSize: 13, color: C.muted, marginBottom: 16, lineHeight: 1.6 }}>
              Values outside Q1−1.5×IQR and Q3+1.5×IQR fences are flagged. <span style={{ color: C.yellow }}>&gt;5%</span> is moderate concern, <span style={{ color: C.red }}>&gt;10%</span> is high.
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {outlierData.map(c => (
                <div key={c.column} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div style={{ width: 130, fontFamily: C.mono, fontSize: 11, color: C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flexShrink: 0 }}>{c.column}</div>
                  <div style={{ flex: 1 }}>
                    <div className="pbar">
                      <div className="pbar-fill" style={{ width: `${Math.min(c.outlier_pct * 3, 100)}%`, background: c.outlier_pct > 10 ? C.red : c.outlier_pct > 5 ? C.yellow : C.accent }} />
                    </div>
                  </div>
                  <div style={{ fontFamily: C.mono, fontSize: 11, color: c.outlier_pct > 10 ? C.red : c.outlier_pct > 5 ? C.yellow : C.muted, width: 60, textAlign: "right" }}>
                    {c.outlier_pct}% <span style={{ color: C.muted, fontSize: 9 }}>({c.outlier_count})</span>
                  </div>
                  <div style={{ fontFamily: C.mono, fontSize: 9, color: C.muted, width: 120, textAlign: "right" }}>
                    [{c.lower_fence} – {c.upper_fence}]
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Section>
      )}

      {/* Kurtosis scatter */}
      {skewData.length > 1 && (
        <Section label="Skewness vs Kurtosis" icon="⊙">
          <div className="card">
            <div style={{ fontSize: 13, color: C.muted, marginBottom: 10 }}>Ideal distributions cluster near (0, 0). Points far from center indicate heavy tails or extreme asymmetry.</div>
            <ResponsiveContainer width="100%" height={280}>
              <ScatterChart margin={{ top: 10, right: 10, left: -10, bottom: 10 }}>
                <CartesianGrid stroke={C.borderSub} />
                <XAxis type="number" dataKey="skewness" name="Skewness" tick={{ fill: C.muted, fontSize: 10, fontFamily: C.mono }} axisLine={false} label={{ value: "Skewness", position: "insideBottom", offset: -2, fill: C.muted, fontSize: 11 }} />
                <YAxis type="number" dataKey="kurtosis" name="Kurtosis" tick={{ fill: C.muted, fontSize: 10, fontFamily: C.mono }} axisLine={false} label={{ value: "Kurtosis", angle: -90, position: "insideLeft", fill: C.muted, fontSize: 11 }} />
                <ZAxis range={[40, 40]} />
                <Tooltip content={({ active, payload }) => active && payload?.length ? <div className="tt">
                  <div style={{ color: C.text, fontWeight: 600 }}>{payload[0]?.payload?.column}</div>
                  <div style={{ color: C.accent }}>Skew: {payload[0]?.payload?.skewness?.toFixed(3)}</div>
                  <div style={{ color: C.purple }}>Kurt: {payload[0]?.payload?.kurtosis?.toFixed(3)}</div>
                </div> : null} />
                <ReferenceLine x={0} stroke={C.border} strokeDasharray="4 4" />
                <ReferenceLine y={0} stroke={C.border} strokeDasharray="4 4" />
                <Scatter data={skewData} fill={C.accent} fillOpacity={0.7} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </Section>
      )}
    </div>
  );
}

// ── Tab: Preview ──────────────────────────────────────────────────────────────
function TabPreview({ r }) {
  const C = useC();
  const [search, setSearch] = useState("");
  const filtered = r.column_stats.filter(c =>
    !search || c.column.toLowerCase().includes(search.toLowerCase())
  );
  return (
    <div>
      <Section label={`First 5 Rows · ${r.rows.toLocaleString()} total · ${r.columns} columns`} icon="▤">
        <div className="tbl-wrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                {r.column_names.map(c => <th key={c}>{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {r.preview.map((row, i) => (
                <tr key={i}>
                  <td style={{ color: C.muted }}>{i + 1}</td>
                  {r.column_names.map(c => (
                    <td key={c} style={{ color: row[c] === null ? C.red + "90" : C.text }}>
                      {row[c] === null ? <span style={{ color: C.red, opacity: 0.6, fontStyle: "italic" }}>null</span> : String(row[c])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section label="Column Summary Table" icon="☰">
        <div style={{ marginBottom: 16 }}>
          <input type="text" placeholder="Search columns..." value={search} onChange={e => setSearch(e.target.value)}
            style={{ width: "100%", background: C.card, border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 12px", color: C.text, fontFamily: C.mono, fontSize: 12 }} />
        </div>
        <div className="tbl-wrap">
          <table>
            <thead>
              <tr>
                <th>Column</th><th>Type</th><th>Complete %</th><th>Unique</th>
                <th>Mean</th><th>Std</th><th>Min</th><th>Max</th><th>Outliers %</th><th>Skewness</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(c => (
                <tr key={c.column}>
                  <td style={{ fontWeight: 600, color: C.text }}>{c.column}</td>
                  <td><span className="badge" style={{ background: c.is_numeric ? C.accentDim : C.borderSub, color: c.is_numeric ? C.accent : C.muted }}>{c.dtype}</span></td>
                  <td style={{ color: c.completeness_pct < 80 ? C.red : c.completeness_pct < 95 ? C.yellow : C.green }}>{c.completeness_pct}%</td>
                  <td style={{ color: C.textSub }}>{c.n_unique}</td>
                  <td style={{ color: C.muted }}>{fmtNum(c.mean)}</td>
                  <td style={{ color: C.muted }}>{fmtNum(c.std)}</td>
                  <td style={{ color: C.muted }}>{fmtNum(c.min)}</td>
                  <td style={{ color: C.muted }}>{fmtNum(c.max)}</td>
                  <td style={{ color: c.outlier_pct > 10 ? C.red : c.outlier_pct > 5 ? C.yellow : C.muted }}>{fmtPct(c.outlier_pct)}</td>
                  <td style={{ color: Math.abs(c.skewness || 0) > 2 ? C.red : Math.abs(c.skewness || 0) > 1 ? C.yellow : C.muted }}>{fmtNum(c.skewness)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}

// ── Export helper ─────────────────────────────────────────────────────────────
function exportJSON(data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `datalens-${data.filename.replace(/\.csv$/, "")}-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

// ── Tab: History ──────────────────────────────────────────────────────────────
function TabHistory({ history, onLoad, onDelete }) {
  const C = useC();
  const [deletePreview, setDeletePreview] = useState(null);

  const handleDelete = (item) => {
    setDeletePreview(item);
  };

  const confirmDelete = () => {
    if (deletePreview) {
      onDelete(deletePreview.id);
      setDeletePreview(null);
      toast.success("History deleted");
    }
  };

  if (!history.length) return <div style={{ color: C.muted, padding: 40, textAlign: "center" }}>No analysis history yet.</div>;

  return (
    <>
      <Section label="Recent Uploads" icon="↺">
        <div className="tbl-wrap">
          <table>
            <thead>
              <tr><th>Date</th><th>Filename</th><th>Rows</th><th>Cols</th><th>Score</th><th>Verdict</th><th></th></tr>
            </thead>
            <tbody>
              {history.map(h => (
                <tr key={h.id} style={{ cursor: "pointer" }}>
                  <td style={{ color: C.muted }} onClick={() => onLoad(h)}>{new Date(h.ts).toLocaleString()}</td>
                  <td style={{ color: C.text, fontWeight: 500 }} onClick={() => onLoad(h)}>{h.filename}</td>
                  <td style={{ color: C.textSub }} onClick={() => onLoad(h)}>{fmt(h.rows)}</td>
                  <td style={{ color: C.textSub }} onClick={() => onLoad(h)}>{h.columns}</td>
                  <td style={{ color: scoreColor(h.score, C) }} onClick={() => onLoad(h)}>{h.score}</td>
                  <td style={{ color: h.verdict === "bad" ? C.red : h.verdict === "warning" ? C.yellow : C.green }} onClick={() => onLoad(h)}>{h.verdict}</td>
                  <td style={{ textAlign: "center", cursor: "pointer" }} onClick={(e) => { e.stopPropagation(); handleDelete(h); }}>
                    <span style={{ color: C.red, fontSize: 16, hover: "opacity: 0.8" }}>🗑</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {/* Delete Preview Modal */}
      {deletePreview && (
        <div style={{
          position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)",
          display: "flex", alignItems: "center", justifyContent: "center", zIndex: 9999
        }} onClick={() => setDeletePreview(null)}>
          <div style={{
            background: C.surface, border: `1px solid ${C.border}`, borderRadius: 16,
            padding: 32, maxWidth: 400, boxShadow: "0 20px 60px rgba(0,0,0,0.3)"
          }} onClick={(e) => e.stopPropagation()}>
            <div style={{ fontSize: 24, marginBottom: 16 }}>🗑 Delete History</div>
            <div style={{ marginBottom: 24, paddingBottom: 16, borderBottom: `1px solid ${C.borderSub}` }}>
              <div style={{ padding: "12px 16px", background: C.card, borderRadius: 12, border: `1px solid ${C.borderSub}` }}>
                <div style={{ color: C.muted, fontSize: 12, marginBottom: 8 }}>Date</div>
                <div style={{ color: C.text, fontWeight: 500, marginBottom: 16 }}>{new Date(deletePreview.ts).toLocaleString()}</div>

                <div style={{ color: C.muted, fontSize: 12, marginBottom: 8 }}>Filename</div>
                <div style={{ color: C.text, fontWeight: 500, marginBottom: 16 }}>{deletePreview.filename}</div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, fontSize: 13 }}>
                  <div>
                    <div style={{ color: C.muted, marginBottom: 4 }}>Rows</div>
                    <div style={{ color: C.text, fontWeight: 500 }}>{fmt(deletePreview.rows)}</div>
                  </div>
                  <div>
                    <div style={{ color: C.muted, marginBottom: 4 }}>Columns</div>
                    <div style={{ color: C.text, fontWeight: 500 }}>{deletePreview.columns}</div>
                  </div>
                  <div>
                    <div style={{ color: C.muted, marginBottom: 4 }}>Score</div>
                    <div style={{ color: scoreColor(deletePreview.score, C), fontWeight: 500 }}>{deletePreview.score}</div>
                  </div>
                  <div>
                    <div style={{ color: C.muted, marginBottom: 4 }}>Verdict</div>
                    <div style={{ color: deletePreview.verdict === "bad" ? C.red : deletePreview.verdict === "warning" ? C.yellow : C.green, fontWeight: 500 }}>{deletePreview.verdict}</div>
                  </div>
                </div>
              </div>
            </div>

            <div style={{ color: C.textSub, fontSize: 13, marginBottom: 20 }}>Are you sure you want to delete this history entry? This action cannot be undone.</div>

            <div style={{ display: "flex", gap: 12 }}>
              <button style={{
                flex: 1, padding: "10px 16px", background: C.card, border: `1px solid ${C.border}`,
                borderRadius: 8, color: C.text, cursor: "pointer", fontSize: 13, fontWeight: 600,
                transition: "all 0.2s"
              }} onClick={() => setDeletePreview(null)}>
                Cancel
              </button>
              <button style={{
                flex: 1, padding: "10px 16px", background: C.red, border: "none",
                borderRadius: 8, color: "white", cursor: "pointer", fontSize: 13, fontWeight: 600,
                transition: "all 0.2s"
              }} onClick={confirmDelete}>
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ── Tab: Settings ─────────────────────────────────────────────────────────────
function TabSettings({ settings, setSettings, toggleTheme }) {
  const C = useC();
  return (
    <div style={{ maxWidth: 600 }}>
      <Section label="Preferences" icon="⚙">
        <div style={{ background: C.card, borderRadius: 12, border: `1px solid ${C.borderSub}`, padding: "20px 24px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 600, color: C.text, marginBottom: 4 }}>Color Theme</div>
              <div style={{ fontSize: 13, color: C.muted }}>Switch between Light and Dark mode.</div>
            </div>
            <div className={`toggle-track ${settings.isDark ? "on" : ""}`} onClick={() => {
              toggleTheme();
            }}>
              <div className="toggle-thumb" />
            </div>
          </div>
          <div style={{ width: "100%", height: 1, background: C.borderSub, marginBottom: 24 }} />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 600, color: C.text, marginBottom: 4 }}>Preview Rows</div>
              <div style={{ fontSize: 13, color: C.muted }}>Number of rows to show in Preview tab.</div>
            </div>
            <input type="number" 
              value={settings.previewRows} 
              onChange={e => setSettings(s => ({ ...s, previewRows: Number(e.target.value) }))}
              style={{ background: C.surface, color: C.text, border: `1px solid ${C.border}`, borderRadius: 6, padding: "6px 12px", width: 80, fontFamily: C.mono }} 
            />
          </div>
        </div>
      </Section>
    </div>
  );
}

// ── Tab: About Us ──────────────────────────────────────────────────────────────
function TabAbout() {
  const C = useC();
  return (
    <div>
      <Section label="About Dataset Quality Analyzer" icon="ℹ">
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, marginBottom: 20 }}>
          <div style={{ padding: 24, background: C.card, borderRadius: 12, border: `1px solid ${C.borderSub}` }}>
            <div style={{ fontSize: 18, fontWeight: 700, color: C.text, marginBottom: 12 }}>What is DataLens?</div>
            <div style={{ fontSize: 14, color: C.textSub, lineHeight: 1.8 }}>
              DataLens is a comprehensive dataset quality analysis tool designed to help data scientists and analysts quickly identify and understand data quality issues. Upload any CSV file and get an instant, in-depth quality assessment with actionable insights.
            </div>
            <div style={{ marginTop: 16, padding: 12, background: C.surface, borderRadius: 8, borderLeft: `3px solid ${C.accent}` }}>
              <div style={{ fontSize: 12, color: C.muted, marginBottom: 4 }}>KEY BENEFIT</div>
              <div style={{ fontSize: 13, color: C.text, fontWeight: 600 }}>Save hours of manual data profiling with AI-powered analysis</div>
            </div>
          </div>

          <div style={{ padding: 24, background: C.card, borderRadius: 12, border: `1px solid ${C.borderSub}` }}>
            <div style={{ fontSize: 18, fontWeight: 700, color: C.text, marginBottom: 12 }}>Why Use DataLens?</div>
            <ul style={{ paddingLeft: 0, display: "flex", flexDirection: "column", gap: 10 }}>
              {[
                "🚀 Instant analysis in seconds",
                "📊 Comprehensive quality metrics",
                "🔍 Deep insights into data patterns",
                "✅ Actionable recommendations",
                "💾 Full analysis history tracking",
              ].map((item, i) => (
                <li key={i} style={{ fontSize: 13, color: C.text, lineHeight: 1.6, listStyle: "none" }}>
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div style={{ padding: 24, background: C.card, borderRadius: 12, border: `1px solid ${C.borderSub}`, marginBottom: 20 }}>
          <div style={{ fontSize: 18, fontWeight: 700, color: C.text, marginBottom: 16 }}>Key Features</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 16 }}>
            {[
              { icon: "✓", title: "Quality Score", desc: "Comprehensive quality metrics" },
              { icon: "⚠", title: "Issue Detection", desc: "Identify data problems" },
              { icon: "📊", title: "Correlations", desc: "Analyze relationships" },
              { icon: "📈", title: "Distributions", desc: "Visualize patterns" },
              { icon: "🎯", title: "Diagnosis", desc: "Root cause analysis" },
              { icon: "🛠", title: "Action Plan", desc: "Fix recommendations" },
              { icon: "💿", title: "Data Preview", desc: "Sample your data" },
              { icon: "📝", title: "Full History", desc: "Track changes over time" },
            ].map((f, i) => (
              <div key={i} style={{ padding: 16, background: C.surface, borderRadius: 8, border: `1px solid ${C.borderSub}`, textAlign: "center" }}>
                <div style={{ fontSize: 28, marginBottom: 8 }}>{f.icon}</div>
                <div style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 4 }}>{f.title}</div>
                <div style={{ fontSize: 11, color: C.muted }}>{f.desc}</div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
          <div style={{ padding: 24, background: C.card, borderRadius: 12, border: `1px solid ${C.borderSub}` }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: C.text, marginBottom: 14 }}>Analysis Provided</div>
            <ul style={{ paddingLeft: 0, display: "flex", flexDirection: "column", gap: 10 }}>
              {[
                "Quality Score: Overall assessment",
                "Missing Values: Completeness check",
                "Correlations: Feature dependencies",
                "Leakage Risk: Data leakage detection",
                "Class Imbalance: Balance analysis",
                "Outlier Detection: Anomaly identification",
                "Skewness: Distribution patterns",
                "Fix Plan: Actionable recommendations",
              ].map((item, i) => (
                <li key={i} style={{ fontSize: 12, color: C.textSub, lineHeight: 1.6, listStyle: "none" }}>
                  <span style={{ color: C.accent, fontWeight: 700, marginRight: 8 }}>✓</span> {item}
                </li>
              ))}
            </ul>
          </div>

          <div style={{ padding: 24, background: C.card, borderRadius: 12, border: `1px solid ${C.borderSub}` }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: C.text, marginBottom: 14 }}>Getting Started</div>
            <ol style={{ paddingLeft: 0, display: "flex", flexDirection: "column", gap: 12 }}>
              {[
                { step: "1", action: "Upload CSV", desc: "Any size, any schema" },
                { step: "2", action: "Wait for Analysis", desc: "Usually takes seconds" },
                { step: "3", action: "Review Metrics", desc: "Explore quality insights" },
                { step: "4", action: "Take Action", desc: "Implement recommendations" },
              ].map((item, i) => (
                <li key={i} style={{ fontSize: 12, listStyle: "none", display: "flex", gap: 12 }}>
                  <span style={{ background: C.accent, color: C.bg, width: 24, height: 24, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 700, flexShrink: 0 }}>
                    {item.step}
                  </span>
                  <div>
                    <div style={{ color: C.text, fontWeight: 600 }}>{item.action}</div>
                    <div style={{ color: C.muted, marginTop: 2 }}>{item.desc}</div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div style={{ marginTop: 20, padding: 20, background: C.accentDim, borderRadius: 12, border: `1px solid ${C.accent}40` }}>
          <div style={{ fontSize: 14, color: C.accent, lineHeight: 1.7 }}>
            <span style={{ fontWeight: 700, fontSize: 15 }}>💡 Pro Tip:</span> Save your analyses to History to track dataset quality over time, identify trends, and measure improvements across multiple data profiling sessions.
          </div>
        </div>
      </Section>
    </div>
  );
}

// ── Main App ──────────────────────────────────────────────────────────────────
export default function DataLens() {
  const [settings, setSettings] = useState(loadSettings);
  const [history, setHistory]   = useState(loadHistory);
  const theme = settings.isDark ? DARK : LIGHT;

  const [dragging, setDragging] = useState(false);
  const [loading, setLoading]   = useState(false);
  const [loadStep, setLoadStep] = useState(0);
  const [error, setError]       = useState(null);
  const [result, setResult]     = useState(null);
  const [tab, setTab]           = useState("overview");
  const fileRef = useRef();

  useEffect(() => saveSettings(settings), [settings]);

  const LOAD_STEPS = ["Reading file", "Scoring quality", "Computing correlations", "Running diagnosis", "Finalizing"];

  const handleFile = useCallback(async (file) => {
    if (!file) return;
    if (!file.name.endsWith(".csv")) {
      toast.error("Only .csv files are supported.");
      setError("Only .csv files are supported.");
      return;
    }
    setError(null); setResult(null); setLoading(true); setTab("overview"); setLoadStep(0);
    const form = new FormData();
    form.append("file", file);
    let step = 0;
    const stepInterval = setInterval(() => {
      step = Math.min(step + 1, LOAD_STEPS.length - 2);
      setLoadStep(step);
    }, 600);
    try {
      const { data } = await axios.post(`${API}/upload`, form);
      clearInterval(stepInterval);
      setLoadStep(LOAD_STEPS.length - 1);
      setTimeout(() => { 
        setResult(data); 
        setLoading(false); 
        setHistory(prev => saveToHistory(data, prev));
      }, 300);
      toast.success(`Analyzed ${data.rows.toLocaleString()} rows · Score: ${data.quality.overall_score}`);
    } catch (e) {
      clearInterval(stepInterval);
      const msg = e?.response?.data?.detail || "Upload failed — is the backend running on port 8000?";
      setError(msg);
      toast.error(msg);
      setLoading(false);
    }
  }, []);

  const onDrop = useCallback((e) => {
    e.preventDefault(); setDragging(false);
    handleFile(e.dataTransfer.files[0]);
  }, [handleFile]);

  return (
    <ThemeCtx.Provider value={theme}>
      <style>{GLOBAL_CSS(theme)}</style>
      <Toaster position="top-right" toastOptions={{
        style: { background: theme.card, color: theme.text, border: `1px solid ${theme.border}`, fontFamily: theme.mono, fontSize: 12 },
        success: { iconTheme: { primary: theme.green, secondary: theme.card } },
        error:   { iconTheme: { primary: theme.red,   secondary: theme.card } },
      }} />

      <div style={{ minHeight: "100vh", background: theme.bg }}>
        {/* Nav */}
        <nav style={{
          borderBottom: `1px solid ${theme.borderSub}`, padding: "0 28px", height: 58,
          display: "flex", alignItems: "center", justifyContent: "space-between",
          background: theme.isDark ? "rgba(13,24,41,0.85)" : "rgba(255,255,255,0.85)", position: "sticky", top: 0, zIndex: 100,
          backdropFilter: "blur(16px)",
          boxShadow: theme.isDark ? "0 1px 0 rgba(255,255,255,0.04), 0 4px 24px rgba(0,0,0,0.3)" : "0 1px 0 rgba(0,0,0,0.05), 0 4px 20px rgba(0,0,0,0.05)",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }} onClick={() => { setResult(null); setError(null); setTab("overview"); }}>
            <div style={{
              width: 32, height: 32, borderRadius: 10,
              background: `linear-gradient(135deg, ${theme.accent}, ${theme.purple})`,
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 16, flexShrink: 0, boxShadow: `0 0 16px ${theme.accent}40`,
              color: "#fff"
            }}>◈</div>
            <span style={{ color: theme.text, fontFamily: theme.sans, fontWeight: 800, fontSize: 17, letterSpacing: "0.01em" }}>DataLens</span>
          </div>
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            {result && (
              <div style={{ fontFamily: theme.mono, fontSize: 11, color: theme.muted }}>
                <span style={{ color: theme.text }}>{result.filename}</span>
                {" · "}{result.rows.toLocaleString()} rows
                {" · "}{result.columns} cols
              </div>
            )}
            {result && (
              <button className="btn-glow" onClick={() => { exportJSON(result); toast.success("Report exported!"); }}>↓ Export JSON</button>
            )}
            {result && (
              <button onClick={() => { setResult(null); setError(null); }}
                style={{ background: "transparent", border: `1px solid ${theme.border}`, color: theme.muted,
                  padding: "7px 16px", borderRadius: 8, cursor: "pointer", fontFamily: theme.mono,
                  fontSize: 11, transition: "all 0.2s" }}
                onMouseEnter={e => { e.target.style.borderColor = theme.accent; e.target.style.color = theme.text; }}
                onMouseLeave={e => { e.target.style.borderColor = theme.border; e.target.style.color = theme.muted; }}
              >← New Upload</button>
            )}
          </div>
        </nav>

        <div style={{ maxWidth: 1160, margin: "0 auto", padding: "40px 20px 80px" }}>

          {/* History & Settings tabs - always visible */}
          {!result && !loading && (
            <div style={{ marginBottom: 28, display: "flex", gap: 8, alignItems: "center" }}>
              {(tab === "history" || tab === "settings" || tab === "about" || tab === "leaderboard") && (
                <button style={{
                  padding: "8px 14px", background: theme.card, border: `1px solid ${theme.border}`,
                  borderRadius: 8, color: theme.text, cursor: "pointer", fontSize: 13, fontWeight: 600,
                  fontFamily: theme.mono, display: "flex", alignItems: "center", gap: 6,
                  transition: "all 0.2s"
                }} onClick={() => setTab("overview")}>
                  ← Back
                </button>
              )}
              <div className="tab-bar fade-up" style={{ display: "flex", gap: 4, flex: 1 }}>
                {TABS.filter(t => t.id === "history" || t.id === "settings" || t.id === "about" || t.id === "leaderboard").map(t => (
                  <button key={t.id} className={`tab ${tab === t.id ? "active" : ""}`} onClick={() => setTab(t.id)}>
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* History/Settings/About/Leaderboard content */}
          {!result && !loading && (tab === "history" || tab === "settings" || tab === "about" || tab === "leaderboard") && (
            <AnimatePresence mode="wait">
              <motion.div key={tab} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }}>
                {tab === "history"     && <TabHistory history={history} onLoad={h => toast("History loading requires original CSV.")} onDelete={(id) => setHistory(deleteFromHistory(id, history))} />}
                {tab === "settings"    && <TabSettings settings={settings} setSettings={setSettings} toggleTheme={() => setSettings(s => ({...s, isDark: !s.isDark}))} />}
                {tab === "about"       && <TabAbout />}
                {tab === "leaderboard" && <TabLeaderboard history={history} />}
              </motion.div>
            </AnimatePresence>
          )}

          {/* Upload */}
          {!result && !loading && tab !== "history" && tab !== "settings" && tab !== "about" && tab !== "leaderboard" && (
            <div className="fade-up">
              <div style={{ textAlign: "center", marginBottom: 48 }}>
                <div style={{ display: "inline-flex", alignItems: "center", gap: 8, marginBottom: 20,
                  background: `${theme.accent}10`, border: `1px solid ${theme.accent}25`,
                  borderRadius: 999, padding: "6px 16px", cursor: "pointer" }} onClick={() => setTab("settings")}>
                  <span style={{ width: 6, height: 6, borderRadius: "50%", background: theme.green, display: "inline-block" }} className="pulse" />
                  <span style={{ fontFamily: theme.mono, fontSize: 11, color: theme.accent }}>Dataset Quality Analyzer</span>
                </div>
                <h1 style={{ fontFamily: theme.sans, fontSize: 46, fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 1.1, marginBottom: 16 }}>
                  <span className="gradient-text">Dataset Quality</span> Analyzer
                </h1>
                <p style={{ color: theme.textSub, fontSize: 15, maxWidth: 540, margin: "0 auto", lineHeight: 1.75 }}>
                  Upload a CSV and get a deep analysis — quality score, leakage risks, imbalance warnings, outliers, distributions, correlations, and plain-English explanations of every issue.
                </p>
              </div>

              <div
                className={`drop-zone ${dragging ? "active" : ""}`}
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
                onClick={() => fileRef.current?.click()}
              >
                <input ref={fileRef} type="file" accept=".csv" style={{ display: "none" }}
                  onChange={e => { handleFile(e.target.files[0]); e.target.value = ""; }} />
                <div style={{ fontSize: 48, marginBottom: 18, color: theme.text }}>↓</div>
                <div style={{ fontFamily: theme.sans, fontSize: 20, color: theme.text, fontWeight: 700, marginBottom: 8 }}>Drop your CSV here</div>
                <div style={{ color: theme.muted, fontSize: 14, marginBottom: 28 }}>or click to browse — any size, any schema</div>
                <div style={{ display: "flex", justifyContent: "center", gap: 20, flexWrap: "wrap",
                  borderTop: `1px solid ${theme.borderSub}`, paddingTop: 22 }}>
                  {["Quality Score", "Missing Values", "Correlations", "Leakage Risk", "Class Imbalance", "IQR Outliers", "Skewness", "Diagnosis & Fix Plan"].map(f => (
                    <span key={f} style={{ fontFamily: theme.mono, fontSize: 11, color: theme.muted, display: "flex", alignItems: "center", gap: 4 }}>
                      <span style={{ color: theme.accent }}>•</span> {f}
                    </span>
                  ))}
                </div>
              </div>

              {error && (
                <div className="fade-up" style={{ marginTop: 16, padding: "14px 18px",
                  background: `${theme.red}08`, border: `1px solid ${theme.red}40`,
                  borderRadius: 12, color: theme.red, fontFamily: theme.mono, fontSize: 13, display: "flex", gap: 10, alignItems: "center" }}>
                  <span style={{ fontSize: 16 }}>✕</span> {error}
                </div>
              )}
            </div>
          )}

          {/* Loading */}
          {loading && (
            <div className="fade-up" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 28, marginTop: 100 }}>
              <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <div className="spinner-ring" />
                <div className="spinner" />
              </div>
              <div style={{ textAlign: "center" }}>
                <div style={{ fontFamily: theme.mono, color: theme.text, fontSize: 14, fontWeight: 600, marginBottom: 8 }}>
                  {LOAD_STEPS[loadStep]}…
                </div>
                <div style={{ fontFamily: theme.mono, color: theme.muted, fontSize: 11 }}>
                  Step {loadStep + 1} of {LOAD_STEPS.length}
                </div>
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                {LOAD_STEPS.map((_, i) => (
                  <div key={i} style={{
                    width: i <= loadStep ? 24 : 8, height: 4, borderRadius: 999,
                    background: i <= loadStep ? theme.accent : theme.border,
                    transition: "all 0.4s cubic-bezier(0.4,0,0.2,1)"
                  }} />
                ))}
              </div>
            </div>
          )}

          {/* Results */}
          {result && (
            <div>
              {/* Tab bar */}
              <div className="tab-bar fade-up" style={{ marginBottom: 28, display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 4 }}>
                <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                  {TABS.filter(t => t.id !== "history" && t.id !== "settings" && t.id !== "about" && t.id !== "leaderboard").map(t => (
                    <button key={t.id} className={`tab ${tab === t.id ? "active" : ""}`} onClick={() => setTab(t.id)}>
                      {t.label}
                      {t.id === "diagnosis" && result && result.diagnosis.n_bad > 0 && (
                        <span style={{ marginLeft: 5, background: theme.red + "30", color: theme.red, borderRadius: 999, padding: "0 5px", fontSize: 9 }}>{result.diagnosis.n_bad}</span>
                      )}
                    </button>
                  ))}
                </div>
                <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginLeft: "auto" }}>
                  {TABS.filter(t => t.id === "leaderboard" || t.id === "history" || t.id === "settings").map(t => (
                    <button key={t.id} className={`tab ${tab === t.id ? "active" : ""}`} onClick={() => setTab(t.id)}>
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Tab content */}
              <AnimatePresence mode="wait">
                <motion.div key={tab}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
                >
                  {tab === "overview"      && <TabOverview r={result} />}
                  {tab === "diagnosis"     && <TabDiagnosis r={result} />}
                  {tab === "columns"       && <TabColumns r={result} />}
                  {tab === "correlations"  && <TabCorrelations r={result} />}
                  {tab === "distributions" && <TabDistributions r={result} />}
                  {tab === "preview"       && <TabPreview r={result} />}
                  {tab === "leaderboard"   && <TabLeaderboard history={history} />}
                  {tab === "history"       && <TabHistory history={history} onLoad={h => { toast("History loading requires original CSV.") }} onDelete={(id) => setHistory(deleteFromHistory(id, history))} />}
                  {tab === "settings"      && <TabSettings settings={settings} setSettings={setSettings} toggleTheme={() => setSettings(s => ({...s, isDark: !s.isDark}))} />}
                </motion.div>
              </AnimatePresence>
            </div>
          )}

        </div>

        {/* Footer */}
        <div style={{ textAlign: "center", padding: "16px 0 32px",
          fontFamily: theme.mono, fontSize: 11, color: theme.muted,
          borderTop: `1px solid ${theme.borderSub}` }}>
          DataLens · Dataset Quality Analyzer · Built with FastAPI + React
        </div>
      </div>
    </ThemeCtx.Provider>
  );
}
