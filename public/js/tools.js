// Definisi semua alat gambar.
// Setiap alat: { name, cat, n (jumlah titik), icon (path SVG 24x24), build(g, P, d, c) }
//   g = Geo (perekam primitif), P = titik piksel [{x,y,i,p,t}], d = objek gambar, c = konteks chart
import { dir } from './geo.js';
import { FA } from './faicons.js';

const LV = ['#787b86', '#f23645', '#ff9800', '#4caf50', '#089981', '#00bcd4', '#2962ff', '#9c27b0', '#e91e63', '#673ab7', '#795548'];
const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};
// warna isi: ikuti pengaturan "Latar belakang" di dialog pengaturan gambar
export const fillOf = (d, a = 0.15) => !fillOnOf(d) ? 'rgba(0,0,0,0)' : d.style.fill || rgba(d.style.color, a);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const fmtN = (v, k = 3) => (Math.round(v * 10 ** k) / 10 ** k).toString();
const pct = (a, b) => ((b - a) / a) * 100;

// label titik pola (kotak berwarna seperti TradingView) — warna/ukuran/tebal/miring dari pengaturan "Label"
const patFont = d => `${opt(d, 'labelItalic') ? 'italic ' : ''}${opt(d, 'labelBold') ? 'bold ' : ''}${opt(d, 'fontSize')}px system-ui`;
function labelPoints(g, P, labels, d) {
  P.forEach((p, k) => {
    if (!labels[k]) return;
    const up = k > 0 ? p.y <= P[k - 1].y : P[1] ? p.y <= P[1].y : true;
    g.text(p.x, p.y + (up ? -14 : 14), labels[k], { align: 'center', color: opt(d, 'labelColor'), bg: d.style.color, font: patFont(d), dash: [] });
  });
}
function ratioLabel(g, a, b, v, d) {
  if (!isFinite(v)) return;
  const m = mid(a, b);
  g.text(m.x, m.y, fmtN(v), { align: 'center', color: d ? opt(d, 'labelColor') : '#fff', bg: d ? d.style.color : 'rgba(80,80,90,.85)', font: d ? patFont(d) : '11px system-ui', dash: [] });
}
function priceTag(g, x, y, s, color, align = 'left') {
  g.text(x, y, s, { align, color, font: '11px system-ui', base: 'bottom' });
}

// ---------- Fibonacci helper ----------
const FIB_RET = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618, 2.618, 3.618, 4.236];
const FIB_EXT = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618, 2.618];

export function defaultLevels(vals) { return vals.map((v, k) => ({ v, on: true, color: LV[k % LV.length] })); }
function fibLevels(g, c, xs, x1, levels, priceOf, d) {
  const ext = d.opt?.extend || (d.extend ? 'right' : 'none');
  const x0 = ext === 'left' || ext === 'both' ? 0 : xs, xe = ext === 'right' || ext === 'both' ? c.plot.w : x1;
  let prevY = null;
  const showBg = d.style.fillOn !== false;
  levels.filter(l => l.on).sort((a, b) => a.v - b.v).forEach(l => {
    const p = priceOf(l.v), y = c.py(p), col = l.color;
    g.seg({ x: x0, y }, { x: xe, y }, { color: col, dash: [] });
    if (prevY !== null && showBg) g.area([{ x: x0, y: prevY }, { x: xe, y: prevY }, { x: xe, y }, { x: x0, y }], rgba(col, 0.12));
    if (d.opt?.labels !== false) priceTag(g, xs + 4, y, `${l.v} (${c.fmt(p)})`, col);
    prevY = y;
  });
}

// ---------- Ikon (path SVG sederhana) ----------
const I = {
  trend: 'M4 20L20 4 M4 20m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0 M20 4m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
  ray: 'M5 19L21 3 M5 19m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0 M12 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
  info: 'M4 20L16 8 M17 3h5v5h-5z M4 20m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
  ext: 'M2 22L22 2 M8 16m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0 M16 8m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
  angle: 'M3 20H21 M3 20L17 6 M10 20a7 7 0 0 0 -2 -5',
  hline: 'M2 12H22 M12 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
  hray: 'M6 12H22 M6 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
  vline: 'M12 2V22 M12 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
  cross: 'M12 2V22 M2 12H22',
  channel: 'M3 15L15 3 M9 21L21 9 M3 15m-1.5 0a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0 M21 9m-1.5 0a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0',
  regr: 'M3 13L21 5 M3 19L21 11 M3 7L21 -1 M3 7V19 M21 5V11',
  flat: 'M3 18L21 10 M3 5H21',
  disjoint: 'M3 6L21 12 M3 18L21 12 M3 6m-1.5 0a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0',
  pitchfork: 'M3 18L12 12 M12 12L22 6 M8 6L22 2 M14 20L22 12 M8 6L14 20',
  fibret: 'M3 4H21 M3 9H21 M3 13H21 M3 17H21 M3 21H21',
  fibext: 'M3 20L9 6L13 14 M13 4H22 M13 10H22 M13 16H22',
  fibchan: 'M3 12L12 3 M6 18L18 6 M10 22L22 10',
  fibtime: 'M3 3V21 M7 3V21 M10 3V21 M15 3V21 M22 3V21',
  fan: 'M3 21L21 3 M3 21L21 9 M3 21L21 15 M3 21L15 3',
  circles: 'M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0 M12 12m-6 0a6 6 0 1 0 12 0a6 6 0 1 0 -12 0 M12 12m-9.5 0a9.5 9.5 0 1 0 19 0a9.5 9.5 0 1 0 -19 0',
  spiral: 'M12 12a2 2 0 0 1 2 2a4 4 0 0 1 -4 4a6 6 0 0 1 -6 -6a8 8 0 0 1 8 -8a9 9 0 0 1 9 9',
  arcs: 'M3 20a9 9 0 0 1 18 0 M7 20a5 5 0 0 1 10 0 M3 20H21',
  wedge: 'M3 20L21 4 M3 20L21 16 M14 10a10 10 0 0 1 0 8 M9 14a5 5 0 0 1 0 4',
  pitchfan: 'M3 20L21 4 M3 20L21 10 M3 20L21 16 M21 4V16',
  gannbox: 'M3 3H21V21H3Z M3 9H21 M3 15H21 M9 3V21 M15 3V21',
  gannfix: 'M3 3H21V21H3Z M3 21L21 3 M3 3L21 21 M12 3V21 M3 12H21',
  gannsq: 'M3 3H21V21H3Z M3 21L21 9 M3 21L15 3 M3 21L21 3',
  gannfan: 'M3 21L21 3 M3 21L21 11 M3 21L11 3 M3 21L21 16 M3 21L16 3',
  xabcd: 'M2 18L7 4L11 14L16 7L22 20 M2 18L11 14 M11 14L22 20',
  cypher: 'M2 16L7 4L11 12L16 3L22 20 M2 16L11 12',
  hs: 'M2 20L5 12L8 16L12 4L16 16L19 12L22 20 M5 17H19',
  abcd: 'M3 20L9 5L15 14L21 3',
  triangle: 'M3 4L21 11L3 20Z M3 4L8 18L12 7L16 14',
  drives: 'M2 20L5 14L8 17L12 9L15 12L19 4L22 7',
  ew5: 'M2 20L6 12L9 15L15 4L18 9L22 2',
  ewabc: 'M3 4L10 18L14 11L21 20',
  ewtri: 'M2 6L7 18L11 9L15 16L18 11L22 14',
  ewwxy: 'M3 4L9 16L14 8L21 20',
  ewwxyxz: 'M2 4L6 14L9 8L13 17L16 11L22 21',
  cycles: 'M3 3V21 M8 3V21 M13 3V21 M18 3V21',
  timecyc: 'M2 18a4 4 0 0 1 8 0a4 4 0 0 1 8 0a3 3 0 0 1 4 0',
  sine: 'M2 12C5 2 8 2 11 12S17 22 22 12',
  measure: 'M3 17L17 3L21 7L7 21Z M7 13L9 15 M10 10L12 12 M13 7L15 9',
  long: 'M3 3H21V11H3Z M3 11H21V17H3Z M3 11H21',
  short: 'M3 7H21V13H3Z M3 13H21V21H3Z',
  prange: 'M12 3V21 M8 7L12 3L16 7 M8 17L12 21L16 17 M4 3H20 M4 21H20',
  drange: 'M3 12H21 M7 8L3 12L7 16 M17 8L21 12L17 16 M3 4V20 M21 4V20',
  dprange: 'M3 3H21V21H3Z M12 6V18 M6 12H18',
  rect: 'M3 6H21V18H3Z',
  ellipse: 'M12 12m-9 0a9 6 0 1 0 18 0a9 6 0 1 0 -18 0',
  arrow: 'M4 20L20 4 M12 4H20V12',
  text: 'M5 5H19 M12 5V20 M9 20H15',
  callout: 'M3 4H21V15H12L7 20V15H3Z',
};

// ---------- Derajat gelombang Elliott (notasi label seperti TradingView) ----------
export const EW_DEGREES = [
  ['Supermilenium', 2, 'R'], ['Milenium', 1, 'R'], ['Submilenium', 0, 'R'], ['Supercycle Besar', 2, 'R'], ['Supercycle', 1, 'R'], ['Siklus', 0, 'R'],
  ['Primer', 2, '1'], ['Menengah', 1, '1'], ['Minor', 0, '1'], ['Menit', 2, 'r'], ['Minuette', 1, 'r'], ['Subminuette', 0, 'r'],
  ['Mikro', 2, '1'], ['Submikro', 1, '1'], ['Amat kecil', 0, '1'],
];
const ROMAN = ['0', 'I', 'II', 'III', 'IV', 'V'];
function ewLabel(lbl, deg) {
  const [, br, cs] = EW_DEGREES.find(x => x[0] === deg) || EW_DEGREES[7];
  let t = lbl;
  if (/^\d$/.test(lbl)) t = cs === 'R' ? ROMAN[+lbl] : cs === 'r' ? ROMAN[+lbl].toLowerCase() : lbl;
  else t = cs === 'r' ? lbl.toLowerCase() : lbl;
  return br === 2 ? `((${t}))` : br === 1 ? `(${t})` : t;
}
function ewave(labels) {
  return (g, P, d) => {
    if (opt(d, 'waveOn')) g.poly(P);
    P.forEach((p, k) => {
      const up = k > 0 ? p.y <= P[k - 1].y : P[1] ? p.y <= P[1].y : true;
      g.text(p.x, p.y + (up ? -12 : 12), ewLabel(labels[k], opt(d, 'degree')), { align: 'center', color: d.style.color, font: `${opt(d, 'fontSize')}px system-ui`, dash: [] });
    });
  };
}
const UI_PAT = [['patLabel'], ['line', 'Batas'], ['fillC']], UI_PAT2 = [['patLabel'], ['line', 'Batas']];
const UI_EW = [['color', 'Warna'], ['waveLine'], ['degree']];

// ---------- Pola gelombang generik ----------
function wave(labels) {
  return (g, P, d) => {
    g.poly(P);
    labelPoints(g, P, labels, d);
  };
}

export const CATEGORIES = [
  ['favorit', 'Favorit'],
  ['peralatan', 'Peralatan'],
  ['tren', 'Peralatan Tren'],
  ['fib', 'Gann dan Fibonacci'],
  ['motif', 'Motif'],
  ['proyeksi', 'Proyeksi dan pengukuran'],
  ['bentuk', 'Bentuk-bentuk geometris'],
  ['teks', 'Anotasi'],
  ['visual', 'Visual'],
];

// Alat utilitas (bukan gambar) untuk tab "Peralatan" — ditangani di app.js
export const UTILITIES = [
  { id: 'measure', name: 'Pengukuran', icon: I.measure, kind: 'tool' },
  { id: 'eraser', name: 'Penghapus', icon: 'M7 21H21 M4 15L14 5L20 11L12 19H8Z M9 10L15 16', kind: 'tool' },
  { id: 'angle', name: 'Penggaris sudut', icon: 'M4 20H20L4 4Z M4 14a6 6 0 0 1 6 6 M8 20V18 M12 20V18 M16 20V18', kind: 'toggle' },
  { id: 'stay', name: 'Tetap menggambar', icon: 'M4 20L15 9L19 13L8 24 M15 9L18 6L22 10L19 13 M13 17h6v6h-6z', kind: 'toggle' },
  { id: 'hide', name: 'Sembunyikan gambar', icon: 'M2 12C5 6 9 4 12 4S19 6 22 12C19 18 15 20 12 20S5 18 2 12Z M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0', kind: 'toggle' },
  { id: 'lock', name: 'Kunci seluruh gambar', icon: 'M6 11H18V21H6Z M8 11V7a4 4 0 0 1 8 0', kind: 'toggle' },
  { id: 'magnet', name: 'Magnet', icon: 'M6 3V12a6 6 0 0 0 12 0V3H14V12a2 2 0 0 1 -4 0V3Z', kind: 'magnet' },
  { id: 'clear', name: 'Hapus gambar', icon: 'M4 6H20 M9 6V3H15V6 M6 6L7 21H17L18 6', kind: 'action' },
  { id: 'zoomin', name: 'Perbesar', icon: 'M10 10m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0 M21 21L15 15 M10 7V13 M7 10H13', kind: 'tool' },
  { id: 'zoomout', name: 'Perkecil', icon: 'M10 10m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0 M21 21L15 15 M7 10H13', kind: 'action' },
];

// ---------- Level kanal paralel & pitchfork ----------
export const CH_LV = [
  { v: -0.25, on: false }, { v: 0, on: true }, { v: 0.25, on: false }, { v: 0.5, on: true, dash: [5, 5] },
  { v: 0.75, on: false }, { v: 1, on: true }, { v: 1.25, on: false },
];
export const PF_LV = [
  { v: 0.25, on: false, color: '#ffb74d' }, { v: 0.382, on: false, color: '#81c784' }, { v: 0.5, on: true, color: '#089981' },
  { v: 0.618, on: false, color: '#089981' }, { v: 0.75, on: false, color: '#00bcd4' }, { v: 1, on: true, color: '#2962ff' },
  { v: 1.5, on: false, color: '#9c27b0' }, { v: 1.75, on: false, color: '#e91e63' }, { v: 2, on: false, color: '#f06292' },
];
export const levelsOf = (d, def) => d.opt?.levels || def.map(l => ({ ...l }));
const chOffset = (a, b, c3) => { const t = b.x !== a.x ? (c3.x - a.x) / (b.x - a.x) : 0; return c3.y - (a.y + (b.y - a.y) * t); };
function extSeg(s, e, ext) {
  const dv = dir(s, e); if (!dv) return [s, e];
  return [ext === 'left' || ext === 'both' ? { x: s.x - dv.x * 1e5, y: s.y - dv.y * 1e5 } : s, ext === 'right' || ext === 'both' ? { x: e.x + dv.x * 1e5, y: e.y + dv.y * 1e5 } : e];
}
// dua garis (Puncak/Dasar Datar, Kanal Disjoin) + latar + label harga
function twoLines(g, [a, b], [a2, b2], d, c) {
  const ext = opt(d, 'extend');
  const [s1, e1] = extSeg(a, b, ext), [s2, e2] = extSeg(a2, b2, ext);
  g.area([s1, e1, e2, s2], fillOf(d, 0.1));
  g.seg(s1, e1).seg(s2, e2);
  if (opt(d, 'priceLabels')) [a, b, a2, b2].forEach((p, k) => g.text(p.x + (k % 2 ? 6 : -6), p.y, c.fmt(p.p), { align: k % 2 ? 'left' : 'right', color: '#fff', bg: d.style.color, font: '11px system-ui' }));
}

// ---------- Statistik garis (pilihan ganda seperti TradingView) ----------
export const STAT_ITEMS = [
  ['price', 'Rentang harga'], ['pct', 'Perubahan persen'], ['pips', 'Perubahan dalam pip'], ['bars', 'Rentang bar'],
  ['time', 'Rentang tanggal/waktu'], ['dist', 'Jarak'], ['angle', 'Sudut'],
];
const STAT_MODE = { hidden: [], compact: ['price', 'pct'], values: ['price', 'pct', 'bars', 'time'], full: STAT_ITEMS.map(x => x[0]) };
export function statSet(d) {
  const it = d.opt?.statItems;
  if (it) return new Set(it);
  if (TOOLS[d.tool].statDef) return new Set(TOOLS[d.tool].statDef);
  return new Set(STAT_MODE[opt(d, 'stats')] || []);
}

// ---------- Visibilitas per satuan timeframe ----------
export const VIS_UNITS = [['seconds', 'Detik', 59], ['minutes', 'Menit', 59], ['hours', 'Jam', 24], ['days', 'Hari', 366], ['weeks', 'Minggu', 52], ['months', 'Bulan', 12]];
export function tfUnit(ms) {
  const s = ms / 1000;
  if (s < 60) return ['seconds', s];
  if (s < 3600) return ['minutes', s / 60];
  if (s < 86400) return ['hours', s / 3600];
  if (s < 604800) return ['days', s / 86400];
  if (s < 28 * 86400) return ['weeks', s / 604800];
  return ['months', Math.max(1, Math.round(s / (30 * 86400)))];
}
// mendukung format lama { minutes: false, ... } dan baru { minutes: { on, min, max } }
export function visEntry(vis, u) {
  let v = vis?.[u];
  if (v === undefined && u === 'months') v = vis?.weeks;
  if (v === undefined && u === 'seconds') v = vis?.minutes;
  const max = VIS_UNITS.find(x => x[0] === u)[2];
  if (v == null || typeof v === 'boolean') return { on: v !== false, min: 1, max };
  return { on: v.on !== false, min: v.min ?? 1, max: v.max ?? max };
}
export function visAllows(vis, ms) {
  if (!vis) return true;
  const [u, n] = tfUnit(ms), v = visEntry(vis, u);
  return v.on && n >= v.min - 1e-9 && n <= v.max + 1e-9;
}

// ---------- Gann & Fibonacci (seperti TradingView): level default, label, latar ----------
const lvl = arr => arr.map(([v, color, on = true]) => ({ v, on, color }));
export const FIB24 = lvl([[0, '#787b86'], [0.236, '#f23645'], [0.382, '#ff9800'], [0.5, '#4caf50'], [0.618, '#089981'], [0.786, '#00bcd4'], [1, '#787b86'], [1.618, '#2962ff'],
  [2.618, '#f23645'], [3.618, '#9c27b0'], [4.236, '#e91e63'], [1.272, '#ffb74d', false], [1.414, '#f7525f', false], [2.272, '#ffb74d', false], [2.414, '#81c784', false],
  [2, '#4db6ac', false], [3, '#4dd0e1', false], [3.272, '#9598a1', false], [3.414, '#5b9cf6', false], [4, '#f7525f', false], [4.272, '#ba68c8', false],
  [4.414, '#f06292', false], [4.618, '#ffb74d', false], [4.764, '#4db6ac', false]]);
const GANN7 = lvl([[0, '#787b86'], [0.25, '#ff9800'], [0.382, '#00bcd4'], [0.5, '#4caf50'], [0.618, '#089981'], [0.75, '#2962ff'], [1, '#787b86']]);
const FIB_C11 = lvl([[0.236, '#f23645'], [0.382, '#ff9800'], [0.5, '#089981'], [0.618, '#4caf50'], [0.786, '#00bcd4'], [1, '#787b86'], [1.618, '#2962ff'], [2.618, '#f23645'], [3.618, '#2962ff'], [4.236, '#e91e63'], [4.618, '#f23645']]);
const GANN_SQ_LV = {
  levels: lvl([[0, '#787b86'], [1, '#ff9800'], [2, '#00bcd4'], [3, '#4caf50'], [4, '#089981'], [5, '#787b86']]),
  fans: lvl([['8x1', '#b39ddb', false], ['5x1', '#f7525f', false], ['4x1', '#9598a1', false], ['3x1', '#ffb74d', false], ['2x1', '#00bcd4'], ['1x1', '#4caf50'], ['1x2', '#089981'],
    ['1x3', '#80cbc4', false], ['1x4', '#5b9cf6', false], ['1x5', '#b39ddb', false], ['1x8', '#d1c4e9', false]]),
  arcs: lvl([['1x0', '#ff9800'], ['1x1', '#ff9800'], ['1.5x0', '#ff9800'], ['2x0', '#00bcd4'], ['2x1', '#00bcd4'], ['3x0', '#4caf50'], ['3x1', '#4caf50'], ['4x0', '#089981'], ['4x1', '#089981'], ['5x0', '#2962ff'], ['5x1', '#2962ff']]),
};
const FIB_DEF = { trendOn: true, trendColor: '#787b86', trendDash: [4, 4], fillAlpha: 0.15 };
const UI_FIB = [['trend'], ['levelLine'], ['extend'], ['levels', 'levels'], ['oneColor'], ['fill'], ['reverse'], ['prices'], ['levelsFmt'], ['labelPos', true], ['fontSize'], ['log']];
const UI_GSQ = [['sec', 'LEVEL-LEVEL'], ['levels', 'levels'], ['sec', 'KIPAS'], ['levels', 'fans', 2, 'text'], ['sec', 'BUSUR-BUSUR'], ['levels', 'arcs', 2, 'text'], ['oneColor'], ['fill'], ['reverse']];

export const lvKey = k => k === 'levels' ? 'levels' : 'lv_' + k;
export function lvOf(d, key) {
  const def = (TOOLS[d.tool].lvDef?.[key] || []).map(l => ({ ...l })), have = d.opt?.[lvKey(key)];
  if (!have) return def;
  // gambar lama (sebelum pembaruan) hanya menyimpan sebagian level: lengkapi dengan level default (mati)
  const missing = def.filter(x => !have.some(h => String(h.v) === String(x.v))).map(x => ({ ...x, on: false }));
  return missing.length && have.length < def.length ? [...have, ...missing] : have;
}
const numV = v => typeof v === 'number' ? v : parseFloat(v);
const onLv = (d, key) => lvOf(d, key).filter(l => l.on).sort((a, b) => numV(a.v) - numV(b.v) || 0);
const lc = (d, l) => opt(d, 'oneColor') ? (d.opt?.oneColorVal || d.style.color) : (l.color || d.style.color);
export const fillOnOf = d => d.style.fillOn ?? (TOOLS[d.tool].defOpt?.fillOn !== false);
const fillA = d => fillOnOf(d) ? opt(d, 'fillAlpha') : 0;
function trendLine(g, P, d) {
  if (!opt(d, 'trendOn')) return;
  for (let k = 1; k < P.length; k++) g.seg(P[k - 1], P[k], { color: opt(d, 'trendColor'), dash: opt(d, 'trendDash'), width: 1 });
}
// label level: "0.618(108.250)" / "61.8%" + posisi Kiri/Tengah/Kanan & Atas/Tengah/Bawah
function lvLabel(g, c, d, v, p, x, y, col) {
  const parts = [];
  if (opt(d, 'showLevels')) parts.push(opt(d, 'levelFmt') === 'pct' ? `${+(v * 100).toFixed(1)}%` : String(v));
  if (opt(d, 'showPrices')) parts.push(`(${c.fmt(p)})`);
  if (!parts.length || d.opt?.labels === false) return;
  const H = opt(d, 'labelH'), V = opt(d, 'labelV');
  let align = H === 'left' ? 'right' : H === 'center' ? 'center' : 'left';
  if (align === 'right' && x < 70) { align = 'left'; x = Math.max(x, 0) + 4; }
  g.text(x, y, parts.join(''), { align, color: col, font: `${opt(d, 'fontSize')}px system-ui`, base: V === 'top' ? 'bottom' : V === 'bottom' ? 'top' : 'middle', dash: [] });
}
// level harga horizontal (Fib Retracement / Ekstensi)
function fibHLevels(g, c, d, xs, xe, priceOf) {
  const ext = opt(d, 'extend');
  const x0 = ext === 'left' || ext === 'both' ? 0 : xs, x1 = ext === 'right' || ext === 'both' ? c.plot.w : xe;
  const lv = onLv(d, 'levels'), fa = fillA(d), H = opt(d, 'labelH');
  lv.forEach((l, k) => {
    if (!k || !fa) return;
    const y0 = c.py(priceOf(lv[k - 1].v)), y = c.py(priceOf(l.v));
    g.area([{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y }, { x: x0, y }], rgba(lc(d, l), fa));
  });
  lv.forEach(l => {
    const p = priceOf(l.v), y = c.py(p), col = lc(d, l);
    g.seg({ x: x0, y }, { x: x1, y }, { color: col });
    lvLabel(g, c, d, l.v, p, H === 'left' ? x0 - 4 : H === 'center' ? (x0 + x1) / 2 : x1 + 4, y, col);
  });
}
// garis waktu vertikal (Fib Zona Waktu / Waktu Berbasis Tren)
function timeLines(g, c, d, lv, xOf) {
  const fa = fillA(d), H = opt(d, 'labelH'), V = opt(d, 'labelV'), h = c.plot.h;
  lv.forEach((l, k) => {
    if (!k || !fa) return;
    const x0 = xOf(lv[k - 1].v), x = xOf(l.v);
    g.area([{ x: x0, y: 0 }, { x, y: 0 }, { x, y: h }, { x: x0, y: h }], rgba(lc(d, l), fa));
  });
  lv.forEach(l => {
    const x = xOf(l.v), col = lc(d, l);
    g.vline(x, { color: col });
    if (opt(d, 'labelOn')) g.text(x + (H === 'left' ? -4 : H === 'center' ? 0 : 4), V === 'top' ? 12 : V === 'middle' ? h / 2 : h - 12, String(l.v),
      { align: H === 'left' ? 'right' : H === 'center' ? 'center' : 'left', color: col, font: '11px system-ui' });
  });
}
// sinar kipas dari titik a + latar antar sinar
function fanRays(g, a, items, d, fa) {
  const far = p => { const dv = dir(a, p); return dv ? { x: a.x + dv.x * 1e5, y: a.y + dv.y * 1e5 } : p; };
  items.forEach((o, k) => { if (k && fa) g.area([a, far(items[k - 1].p), far(o.p)], rgba(lc(d, o.l), fa)); });
  items.forEach(o => g.seg(a, far(o.p), { color: lc(d, o.l) }));
}
function ellPts(cen, rx, ry, t0, t1, n = 72) {
  const out = [];
  for (let k = 0; k <= n; k++) { const t = t0 + (t1 - t0) * k / n; out.push({ x: cen.x + rx * Math.cos(t), y: cen.y + ry * Math.sin(t) }); }
  return out;
}
// lingkaran/busur bertingkat + latar di antaranya
function rings(g, d, lv, ptsOf, fa, center) {
  let prev = center ? [center] : null;
  lv.forEach(l => {
    const pts = ptsOf(numV(l.v)), col = lc(d, l);
    if (fa && prev) g.area([...prev, ...pts.slice().reverse()], rgba(col, fa));
    g.poly(pts, { color: col });
    prev = pts;
  });
}
// Kotak Gann Paten: tinggi kotak mengikuti lebar (persegi di layar saat digambar)
function squareConstrain(pts, c) {
  if (!c || pts.length < 2) return;
  const bars = Math.abs(c.tToI(pts[1].t) - c.tToI(pts[0].t));
  const ppx = Math.abs(c.yp(0) - c.yp(1));
  pts[1].p = pts[0].p + (pts[1].p >= pts[0].p ? 1 : -1) * bars * c.spacing * ppx;
}
const parseRatio = s => { const [p, q] = String(s).split(/[x/]/).map(Number); return [p || 0, q || 0]; };
// Kotak Gann Paten & Persegi Gann: level grid 0–5, kipas NxM, busur NxM
function gannSquare(free) {
  return (g, [a, b], d, c) => {
    if (!b) return;
    let o = a, ux = b.x - a.x, uy = b.y - a.y;
    if (opt(d, 'reverse')) { o = { x: a.x, y: b.y }; uy = -uy; }
    const P = (fx, fy) => ({ x: o.x + ux * fx, y: o.y + uy * fy });
    const fa = fillA(d);
    let prev = [P(0, 0)];
    onLv(d, 'arcs').map(l => { const [p, q] = parseRatio(l.v); return { l, r: Math.hypot(p, q) / 5 }; }).sort((x, y) => x.r - y.r).forEach(o2 => {
      const pts = [];
      for (let k = 0; k <= 36; k++) { const t = (k / 36) * Math.PI / 2; pts.push(P(o2.r * Math.cos(t), o2.r * Math.sin(t))); }
      if (fa) g.area([...prev, ...pts.slice().reverse()], rgba(lc(d, o2.l), fa));
      g.poly(pts, { color: lc(d, o2.l) });
      prev = pts;
    });
    for (const l of onLv(d, 'levels')) { const f = numV(l.v) / 5; g.seg(P(f, 0), P(f, 1), { color: lc(d, l) }).seg(P(0, f), P(1, f), { color: lc(d, l) }); }
    for (const l of onLv(d, 'fans')) { const [p, q] = parseRatio(l.v), s = p / (q || 1); g.seg(P(0, 0), s >= 1 ? P(1 / s, 1) : P(1, s), { color: lc(d, l) }); }
    g.poly([P(0, 0), P(1, 0), P(1, 1), P(0, 1), P(0, 0)], { color: '#787b86', width: 1 });
    if (free && opt(d, 'rangeOn')) {
      // seperti TradingView: jumlah bar di sudut atas, selisih harga & rasio harga/bar di sudut bawah
      const bars = Math.abs(Math.round(b.i - a.i)), dp = b.p - a.p;
      const o2 = { font: `${opt(d, 'rangeItalic') ? 'italic ' : ''}${opt(d, 'rangeBold') ? 'bold ' : ''}${opt(d, 'fontSize')}px system-ui`, dash: [] };
      const xl = Math.min(a.x, b.x), xr = Math.max(a.x, b.x), yt = Math.min(a.y, b.y), yb = Math.max(a.y, b.y);
      g.text(xr + 4, yt - 8, String(bars), { ...o2 });
      g.text(xl - 4, yb + 10, c.fmt(dp), { ...o2, align: 'right' });
      g.text(xr + 4, yb + 10, bars ? String(+(Math.abs(dp) / bars).toPrecision(6)) : '–', { ...o2 });
    }
  };
}

// ---------- Proyeksi & Pengukuran (seperti TradingView) ----------
const hexRgb = h => { const m = /^#([0-9a-f]{6})$/i.exec(h || ''); if (!m) return [41, 98, 255]; const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const fmtVol = v => { const a = Math.abs(v); return a >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : a >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : a >= 1e3 ? (v / 1e3).toFixed(2) + 'K' : (+v.toFixed(2)).toString(); };
const fmtThou = (v, k = 0) => v.toLocaleString('id-ID', { minimumFractionDigits: k, maximumFractionDigits: k });
const CCY = ['Bawaan', 'USD', 'EUR', 'AUD', 'GBP', 'NZD', 'CAD', 'CHF', 'HKD', 'JPY', 'NOK', 'RUB', 'SEK', 'SGD', 'TRY', 'ZAR', 'BTC', 'ETH', 'MYR', 'KRW', 'USDT', 'INR'].map(x => [x === 'Bawaan' ? 'default' : x, x]);
const POS_STATS = [['ticks', 'Offset harga TP/SL (tick)'], ['pct', 'Persentase'], ['pips', 'Pip'], ['amount', 'Jumlah'], ['pnl', 'PnL terbuka'], ['qty', 'Kuantitas'], ['rr', 'Rasio risk/reward']];
const POS_SPEC = {
  tabs: ['input', 'corak', 'visibilitas'], statItems: POS_STATS, statDef: POS_STATS.map(x => x[0]),
  defOpt: { acct: 1000, ccy: 'default', lot: 1, risk: 25, riskUnit: 'pct', lev: 1, qtyPrec: 'default', stopFill: '#f23645', tgtFill: '#089981', textColor: '#ffffff', fontSize: 12, priceLabels: true, compact: false, alwaysStats: false },
  inputUi: [['numSel', 'acct', 'Ukuran akun', 'ccy', CCY], ['num', 'lot', 'Ukuran lot'], ['numSel', 'risk', 'Risiko', 'riskUnit', [['pct', '%'], ['amt', 'Jumlah']]], ['ptPrice', 0, 'Harga entri'], ['num', 'lev', 'Leverage'],
    ['sec', 'LEVEL PROFIT'], ['ptTick', 1, 'Tick'], ['ptPrice', 1, 'Harga'], ['sec', 'LEVEL STOP'], ['ptTick', 2, 'Tick'], ['ptPrice', 2, 'Harga'],
    ['selO', 'qtyPrec', 'KUANTITAS presisi', [['default', 'Bawaan'], ['0', 'Bilangan bulat'], ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(k => [String(k), `${k} desimal`])]]],
  ui: [['line', 'Garis'], ['oc', 'stopFill', 'Warna stop'], ['oc', 'tgtFill', 'Warna target'], ['textRow', 'Teks'], ['chk', 'priceLabels', 'Label harga'], ['sec', 'INFO'], ['statsMulti'],
    ['chk', 'compact', 'Mode statistik ringkas'], ['chk', 'alwaysStats', 'Selalu tampilkan statistik']],
};
// ---------- Profil volume (FRVP / AVP) ----------
const VP_DEF = { layout: 'rows', rowSize: 24, volMode: 'updown', vaPct: 70, extendRight: false, profileOn: true, valuesOn: false, valuesCol: '#131722', widthPct: 30,
  upCol: '#26c6da', dnCol: '#f06292', vaUpCol: '#26c6da', vaDnCol: '#f06292', vahOn: false, vahCol: '#131722', valOn: false, valCol: '#131722', pocOn: true, pocCol: '#131722',
  devPocOn: false, devPocCol: '#787b86', devVaOn: false, devVaCol: '#4dd0e1', boxOn: true, boxCol: '#2962ff' };
const VP_INPUT = [['selO', 'layout', 'Layout Baris', [['rows', 'Jumlah Baris'], ['ticks', 'Tick Per Baris']]], ['num', 'rowSize', 'Besar Baris'],
  ['selO', 'volMode', 'Volume', [['updown', 'Naik/Turun'], ['total', 'Total'], ['delta', 'Delta']]], ['num', 'vaPct', 'Volume Area Nilai']];
const VP_UI = [['chk', 'profileOn', 'Profil Volume'], ['oc', 'valuesCol', 'Nilai', 'valuesOn'], ['numO', 'widthPct', 'Lebar (% dari Kotak)'], ['selO', 'place', 'Penempatan', [['left', 'Kiri'], ['right', 'Kanan']]],
  ['oc', 'upCol', 'Volume Naik'], ['oc', 'dnCol', 'Volume Turun'], ['oc', 'vaUpCol', 'Area Nilai Naik'], ['oc', 'vaDnCol', 'Area Nilai Turun'],
  ['oc', 'vahCol', 'VAH', 'vahOn'], ['oc', 'valCol', 'VAL', 'valOn'], ['oc', 'pocCol', 'POC', 'pocOn'], ['oc', 'devPocCol', 'POC Berjalan', 'devPocOn'], ['oc', 'devVaCol', 'VA Berjalan', 'devVaOn'], ['oc', 'boxCol', 'Kotak Histogram', 'boxOn']];
function vaRange(tot, poc, pctV) {
  const all = tot.reduce((s2, v) => s2 + v, 0);
  let va = tot[poc], lo = poc, hi = poc;
  while (va < all * pctV && (lo > 0 || hi < tot.length - 1)) {
    const nl = lo > 0 ? tot[lo - 1] : -1, nh = hi < tot.length - 1 ? tot[hi + 1] : -1;
    if (nh >= nl) va += tot[++hi]; else va += tot[--lo];
  }
  return [lo, hi];
}
function volProfile(g, c, d, i0, i1, x0, x1) {
  const bars = c.bars(i0, i1);
  if (opt(d, 'extendRight')) x1 = Math.max(x1, c.plot.w);
  if (!bars.length) return;
  let lo = Infinity, hi = -Infinity;
  for (const k of bars) { lo = Math.min(lo, k.l); hi = Math.max(hi, k.h); }
  const rows = Math.max(1, Math.min(500, opt(d, 'layout') === 'ticks' ? Math.ceil((hi - lo) / (Math.max(1, opt(d, 'rowSize')) * c.tick)) : Math.round(opt(d, 'rowSize')) || 24));
  const step = (hi - lo) / rows || 1, up = new Array(rows).fill(0), dn = new Array(rows).fill(0);
  const mode = opt(d, 'volMode'), vaP = opt(d, 'vaPct') / 100, dev = opt(d, 'devPocOn') || opt(d, 'devVaOn');
  const dPoc = [], dVah = [], dVal = [];
  const rowY = r => c.py(lo + r * step);
  for (const k of bars) {
    const r0 = Math.max(0, Math.floor((k.l - lo) / step)), r1 = Math.min(rows - 1, Math.floor((k.h - lo) / step));
    const share = (k.v || 1) / (r1 - r0 + 1);
    for (let r = r0; r <= r1; r++) (k.c >= k.o ? up : dn)[r] += share;
    if (dev) {
      const t = up.map((v, r) => v + dn[r]), p = t.indexOf(Math.max(...t)), [l2, h2] = vaRange(t, p, vaP), x = c.ix(k.i);
      dPoc.push({ x, y: rowY(p + 0.5) }); dVah.push({ x, y: rowY(h2 + 1) }); dVal.push({ x, y: rowY(l2) });
    }
  }
  const tot = up.map((v, r) => v + dn[r]);
  const size = mode === 'delta' ? up.map((v, r) => Math.abs(v - dn[r])) : tot;
  const max = Math.max(...size) || 1, poc = tot.indexOf(Math.max(...tot)), [vl, vh] = vaRange(tot, poc, vaP);
  const yT = rowY(rows), yB = rowY(0);
  if (opt(d, 'boxOn')) g.area([{ x: x0, y: yT }, { x: x1, y: yT }, { x: x1, y: yB }, { x: x0, y: yB }], rgba(opt(d, 'boxCol'), 0.06));
  if (opt(d, 'profileOn')) {
    const W = Math.max(20, (x1 - x0) * opt(d, 'widthPct') / 100), right = opt(d, 'place') === 'right', sx = right ? -1 : 1, bx = right ? x1 : x0;
    const bar = (from, w, y0, y1, col) => w > 0 && g.area([{ x: bx + sx * from, y: y0 }, { x: bx + sx * (from + w), y: y0 }, { x: bx + sx * (from + w), y: y1 }, { x: bx + sx * from, y: y1 }], col);
    for (let r = 0; r < rows; r++) {
      const y0 = rowY(r + 1) + 1, y1 = rowY(r) - 1, inVA = r >= vl && r <= vh, al = inVA ? 0.75 : 0.35;
      const cu = rgba(opt(d, inVA ? 'vaUpCol' : 'upCol'), al), cd = rgba(opt(d, inVA ? 'vaDnCol' : 'dnCol'), al);
      if (mode === 'updown') { const wu = (up[r] / max) * W, wd = (dn[r] / max) * W; bar(0, wu, y0, y1, cu); bar(wu, wd, y0, y1, cd); }
      else if (mode === 'total') bar(0, (tot[r] / max) * W, y0, y1, cu);
      else bar(0, (size[r] / max) * W, y0, y1, up[r] >= dn[r] ? cu : cd);
      if (opt(d, 'valuesOn')) g.text(bx + sx * ((size[r] / max) * W + 4), (y0 + y1) / 2, fmtVol(mode === 'delta' ? up[r] - dn[r] : tot[r]), { align: right ? 'right' : 'left', color: opt(d, 'valuesCol'), font: '9px system-ui', dash: [] });
    }
  }
  const lineAt = (y, key) => { g.seg({ x: x0, y }, { x: x1, y }, { color: opt(d, key), width: 1, dash: [] }); if (opt(d, 'axisLabels')) g.text(c.plot.w - 2, y, c.fmt(c.yp(y)), { align: 'right', color: '#fff', bg: opt(d, key), font: '10px system-ui', dash: [] }); };
  if (opt(d, 'vahOn')) lineAt(rowY(vh + 1), 'vahCol');
  if (opt(d, 'valOn')) lineAt(rowY(vl), 'valCol');
  if (opt(d, 'pocOn')) lineAt(rowY(poc + 0.5), 'pocCol');
  if (opt(d, 'devPocOn') && dPoc.length > 1) g.poly(dPoc, { color: opt(d, 'devPocCol'), width: 1 });
  if (opt(d, 'devVaOn') && dVah.length > 1) { g.poly(dVah, { color: opt(d, 'devVaCol'), width: 1 }); g.poly(dVal, { color: opt(d, 'devVaCol'), width: 1 }); }
}
// ---------- Rentang harga / tanggal ----------
const RANGE_STATS = {
  price: [['price', 'Rentang harga'], ['pct', 'Perubahan persentase'], ['ticks', 'Perubahan pip/tick']],
  date: [['bars', 'Rentang bar'], ['time', 'Rentang tanggal/waktu'], ['vol', 'Volume']],
};
RANGE_STATS.both = [...RANGE_STATS.price, ...RANGE_STATS.date];
const RANGE_UI = both => [['line', 'Garis'], ...(both ? [['oc', 'borderCol', 'Batas', 'borderOn']] : []), ['fillC'], ...(both ? [] : [['extend']]), ['sec', 'INFO'], ['statsMulti'],
  ['textRow', 'Label', 'labelColor'], ['oc', 'labelBg', 'Latar Belakang Label', 'labelBgOn']];
function rangeTool(price, date) {
  return (g, [a, b], d, c) => {
    if (!b) return;
    let x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
    const ext = opt(d, 'extend');
    if (price && !date) { if (ext === 'left' || ext === 'both') x0 = -1e5; if (ext === 'right' || ext === 'both') x1 = 1e5; }
    if (date && !price) { if (ext === 'left' || ext === 'both') y0 = -1e5; if (ext === 'right' || ext === 'both') y1 = 1e5; }
    const rect = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
    g.area(rect, fillOf(d, 0.2));
    if (opt(d, 'borderOn')) g.poly([...rect, rect[0]], { color: opt(d, 'borderCol'), width: 1, dash: [] });
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    if (price) {
      if (!date) g.seg({ x: x0, y: a.y }, { x: x1, y: a.y }).seg({ x: x0, y: b.y }, { x: x1, y: b.y });
      g.seg({ x: mx, y: a.y }, { x: mx, y: b.y }).arrowHead({ x: mx, y: a.y }, { x: mx, y: b.y }, 8, { dash: [] });
    }
    if (date) {
      if (!price) g.seg({ x: a.x, y: y0 }, { x: a.x, y: y1 }).seg({ x: b.x, y: y0 }, { x: b.x, y: y1 });
      g.seg({ x: a.x, y: my }, { x: b.x, y: my }).arrowHead({ x: a.x, y: my }, { x: b.x, y: my }, 8, { dash: [] });
    }
    const st = statSet(d), dp = b.p - a.p, bars = Math.round(b.i - a.i);
    const l1 = [], l2 = [], l3 = [];
    if (price && st.has('price')) l1.push(c.fmt(dp));
    if (price && st.has('pct')) l1.push(`(${pct(a.p, b.p).toFixed(2)}%)`);
    if (price && st.has('ticks')) l1.push(fmtThou(dp / c.tick / 10, 1));
    if (date && st.has('bars')) l2.push(`${bars} bar`);
    if (date && st.has('time')) l2.push(c.dur(bars));
    if (date && st.has('vol')) l3.push(`Vol ${fmtVol(c.bars(Math.min(a.i, b.i), Math.max(a.i, b.i)).reduce((s2, k) => s2 + (k.v || 0), 0))}`);
    const lines = [l1.join(' '), l2.join(', '), l3.join('')].filter(Boolean);
    const below = !price || b.y >= a.y, fs = opt(d, 'fontSize') + 4;
    const by = below ? Math.max(a.y, b.y) + 14 : Math.min(a.y, b.y) - 14 - (lines.length - 1) * fs;
    lines.forEach((t, k) => g.text((a.x + b.x) / 2, by + k * fs, t, { align: 'center', color: opt(d, 'labelColor'), bg: opt(d, 'labelBgOn') ? opt(d, 'labelBg') : undefined, font: `${opt(d, 'fontSize')}px system-ui`, dash: [] }));
  };
}

// ujung garis (Kuas, Jalur, Kurva): biasa / panah di kiri & kanan
function lineEnds(g, P, d) {
  if (P.length < 2) return;
  const ah = 8 + d.style.width * 2;
  if (opt(d, 'rightEnd') === 'arrow') g.arrowHead(P[P.length - 2], P[P.length - 1], ah, { dash: [] });
  if (opt(d, 'leftEnd') === 'arrow') g.arrowHead(P[1], P[0], ah, { dash: [] });
}
// perpanjang kurva searah garis singgung di ujungnya
function curveExt(g, P, d) {
  const ext = opt(d, 'extend');
  if ((ext === 'left' || ext === 'both') && P.length > 1) g.ray(P[0], { x: 2 * P[0].x - P[1].x, y: 2 * P[0].y - P[1].y });
  if ((ext === 'right' || ext === 'both') && P.length > 1) { const n = P.length; g.ray(P[n - 1], { x: 2 * P[n - 1].x - P[n - 2].x, y: 2 * P[n - 1].y - P[n - 2].y }); }
}

// ---------- Font teks gambar: bawaan + font tambahan (public/fonts) ----------
export const FONTS = [['', 'Bawaan', 'system-ui, sans-serif'], ['alegreya', 'Alegreya Sans SC Black', '"Alegreya Sans SC Black", system-ui, sans-serif'], ['jmh', 'JMH Typewriter', '"JMH Typewriter", monospace']];
export const fontFam = ts => (FONTS.find(f => f[0] === (ts?.font || '')) || FONTS[0])[2];
// ---------- Anotasi: kotak teks (warna/ukuran/B/I, latar, batas, pembungkus teks) ----------
const UI_TXTBOX = [['oc', 'bg', 'Latar', 'bgOn'], ['oc', 'bd', 'Batas', 'bdOn'], ['chk', 'wrap', 'Pembungkus Teks']];
const txtFont = d => { const ts = d.textStyle || {}; return `${ts.italic ? 'italic ' : ''}${ts.bold ? 'bold ' : ''}${ts.size || opt(d, 'fontSize') || 14}px ${fontFam(ts)}`; };
const labelFont = d => `${opt(d, 'labelItalic') ? 'italic ' : ''}${opt(d, 'labelBold') ? 'bold ' : ''}${opt(d, 'fontSize')}px system-ui`;
function wrapLines(text, size, maxW) {
  const cw = size * 0.56, maxC = Math.max(4, Math.floor(maxW / cw)), out = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const w of para.split(' ')) {
      if ((line + ' ' + w).trim().length > maxC && line) { out.push(line); line = w; } else line = (line + ' ' + w).trim();
    }
    out.push(line);
  }
  return out;
}
// menggambar kotak teks; mengembalikan batas kotak {x0,y0,x1,y1}
function textBox(g, d, x, y, o = {}) {
  const ts = d.textStyle || {}, size = ts.size || opt(d, 'fontSize') || 14, font = o.font || txtFont(d);
  const empty = !d.text && !o.lines;
  let lines = o.lines || (d.text ? (opt(d, 'wrap') ? wrapLines(d.text, size, 220) : d.text.split('\n')) : ['Tambahkan teks']);
  const lh = size + 4, pad = o.pad ?? 4, cwk = ts.font === 'jmh' ? 0.62 : 0.56, w = Math.max(...lines.map(l => l.length)) * size * cwk + pad * 2, h = lines.length * lh + pad * 2 - 4;
  const x0 = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x, y0 = o.valign === 'bottom' ? y - h : o.valign === 'middle' ? y - h / 2 : y;
  const r = { x0, y0, x1: x0 + w, y1: y0 + h };
  const rect = [{ x: x0, y: y0 }, { x: x0 + w, y: y0 }, { x: x0 + w, y: y0 + h }, { x: x0, y: y0 + h }];
  const bg = o.bg ?? (opt(d, 'bgOn') ? opt(d, 'bg') : null), bd = o.border ?? (opt(d, 'bdOn') ? opt(d, 'bd') : null);
  if (o.measure) return r;
  if (bg || o.hit) g.area(rect, bg || 'rgba(0,0,0,0)', { hitFill: true });
  if (bd) g.poly([...rect, rect[0]], { color: bd, width: 1, dash: [] });
  const col = o.color || ts.color || d.style.color;
  lines.forEach((l, k) => g.text(x0 + pad, y0 + pad + k * lh + size / 2, l, { color: empty ? rgba(/^#/.test(col) ? col : '#787b86', 0.55) : col, font, dash: [] }));
  return r;
}
function linkCard(g, a, d, ico, label) {
  const link = opt(d, 'link') || '';
  const short = link.replace(/^https?:\/\/(www\.)?/, '').slice(0, 28) + (link.length > 34 ? '…' : '');
  const lines = [`${ico}  ${label}`, short || 'Tambahkan tautan'];
  textBox(g, d, a.x, a.y, { align: 'left', valign: 'bottom', lines, color: '#131722', font: '12px system-ui', bg: '#ffffff', border: '#d1d4dc', pad: 8, hit: true });
  g.circle(a, 3, { fill: '#2962ff' });
}

// ---------- Visual: Emoji, Stiker, Ikon ----------
export const VISUAL = {
  emoji: [
    ['Senyuman & Orang', '😀', '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😊 😇 🥰 😍 🤩 😘 😗 😚 😙 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🤫 🤔 🤐 🤨 😐 😑 😶 😏 😒 🙄 😬 😌 😔 😪 🤤 😴 😷 🤒 🤕 🤢 🤮 🥵 🥶 😵 🤯 🤠 🥳 😎 🤓 🧐 😕 😟 🙁 😮 😯 😲 😳 🥺 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 👿 💀 ☠️ 💩 🤡 👹 👺 👻 👽 🤖 😺 😸 😹 😻 😼 😽 🙀 😿 😾 👋 🤚 ✋ 🖖 👌 🤏 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 👐 🤲 🙏 💪 🧠 👀 👁️'],
    ['Hewan & Alam', '🐶', '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐔 🐧 🐦 🦅 🦉 🐺 🐗 🐴 🦄 🐝 🐛 🦋 🐌 🐞 🐜 🐢 🐍 🦎 🐙 🦑 🦀 🐠 🐟 🐬 🐳 🐋 🦈 🐊 🐅 🐆 🦓 🐘 🦏 🐪 🦒 🐃 🐂 🐄 🐎 🐑 🐐 🦌 🐕 🐈 🐓 🦃 🕊️ 🐇 🐁 🐿️ 🌵 🎄 🌲 🌳 🌴 🌱 🌿 ☘️ 🍀 🍁 🍂 🍃 🌷 🌹 🌺 🌸 🌼 🌻 🌞 🌝 🌛 🌚 🌕 🌙 🌎 🪐 ⭐ 🌟 ✨ ⚡ 🔥 🌈 ☀️ ⛅ ☁️ 🌧️ ⛈️ ❄️ ☃️ 💨 💧 🌊'],
    ['Makanan & Minuman', '🍔', '🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🥑 🍆 🥔 🥕 🌽 🌶️ 🥦 🍄 🥜 🍞 🥐 🥖 🧀 🥚 🍳 🥞 🥓 🍗 🍖 🌭 🍔 🍟 🍕 🥪 🌮 🌯 🥗 🍝 🍜 🍲 🍛 🍣 🍱 🍤 🍙 🍚 🍘 🍥 🍢 🍡 🍧 🍨 🍦 🥧 🍰 🎂 🍮 🍭 🍬 🍫 🍿 🍩 🍪 🥛 ☕ 🍵 🥤 🍶 🍺 🍻 🥂 🍷 🥃 🍸 🍹 🍾'],
    ['Aktivitas', '⚽', '⚽ 🏀 🏈 ⚾ 🎾 🏐 🏉 🎱 🏓 🏸 🥅 🏒 🏑 🏏 ⛳ 🏹 🎣 🥊 🥋 ⛸️ 🎿 🏂 🏋️ 🤸 ⛹️ 🤺 🏇 🧘 🏄 🏊 🚴 🏆 🥇 🥈 🥉 🏅 🎖️ 🎗️ 🎫 🎟️ 🎪 🎭 🎨 🎬 🎤 🎧 🎼 🎹 🥁 🎷 🎺 🎸 🎻 🎲 ♟️ 🎯 🎳 🎮 🎰 🧩'],
    ['Perjalanan & Tempat', '🚀', '🚗 🚕 🚙 🚌 🏎️ 🚓 🚑 🚒 🚚 🚜 🏍️ 🚲 🛴 🚨 🚔 🚍 🚘 🚖 🚡 🚠 🚃 🚋 🚝 🚄 🚅 🚂 ✈️ 🛫 🛬 🚁 🚀 🛸 🛰️ ⛵ 🚤 🛳️ 🚢 ⚓ ⛽ 🚧 🚦 🗺️ 🗿 🗽 🗼 🏰 🏯 🏟️ 🎡 🎢 🎠 ⛲ 🏖️ 🏝️ 🌋 ⛰️ 🏔️ 🏕️ 🏠 🏡 🏢 🏬 🏦 🏥 🏛️ ⛪ 🕌 🌃 🏙️ 🌄 🌅 🌆 🌇 🌉'],
    ['Objek', '💡', '⌚ 📱 💻 ⌨️ 🖥️ 🖨️ 🖱️ 💾 💿 📷 📹 🎥 📞 ☎️ 📺 📻 🎙️ ⏱️ ⏰ ⌛ ⏳ 📡 🔋 🔌 💡 🔦 🕯️ 🧯 💸 💵 💴 💶 💷 💰 💳 💎 ⚖️ 🔧 🔨 ⚒️ 🛠️ ⛏️ 🔩 ⚙️ 🧲 🔫 💣 🔪 🛡️ 🔮 📿 💈 🔭 🔬 💊 💉 🧬 🌡️ 🧹 🧺 🧻 🚽 🛁 🔑 🗝️ 🚪 🛋️ 🛏️ 🖼️ 🛍️ 🛒 🎁 🎈 🎏 🎀 🎊 🎉 ✉️ 📩 📦 📜 📃 📄 📑 📊 📈 📉 📆 📅 🗑️ 📇 🗃️ 📋 📁 📂 📰 📓 📔 📒 📕 📗 📘 📙 📚 📖 🔖 🔗 📎 📐 📏 📌 📍 ✂️ 🖊️ ✒️ 🖌️ 🖍️ 📝 ✏️ 🔍 🔎 🔏 🔐 🔒 🔓'],
    ['Simbol', '❤️', '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💟 ☮️ ✝️ ☪️ 🕉️ ☸️ ✡️ ☯️ ♈ ♉ ♊ ♋ ♌ ♍ ♎ ♏ ♐ ♑ ♒ ♓ ⛎ 🆔 ⚛️ ☢️ ☣️ 📴 📳 🈶 🆚 💮 🉐 ㊙️ ㊗️ 🅰️ 🅱️ 🆎 🆑 🅾️ 🆘 ❌ ⭕ 🛑 ⛔ 📛 🚫 💯 💢 ♨️ 🚷 🚯 🚳 🚱 🔞 📵 🚭 ❗ ❕ ❓ ❔ ‼️ ⁉️ 🔅 🔆 〽️ ⚠️ 🚸 🔱 ⚜️ 🔰 ♻️ ✅ 💹 ❇️ ✳️ ❎ 🌐 💠 Ⓜ️ 🌀 💤 🏧 🚾 ♿ 🅿️ 🆗 🆙 🆒 🆕 🆓 🔟 🔢 #️⃣ *️⃣ ▶️ ⏸️ ⏯️ ⏹️ ⏺️ ⏭️ ⏮️ ⏩ ⏪ ⏫ ⏬ ◀️ 🔼 🔽 ➡️ ⬅️ ⬆️ ⬇️ ↗️ ↘️ ↙️ ↖️ ↕️ ↔️ ↪️ ↩️ ⤴️ ⤵️ 🔀 🔁 🔂 🔄 🔃 ➕ ➖ ➗ ✖️ 💲 💱 ™️ ©️ ®️ 〰️ ➰ ➿ 🔚 🔙 🔛 🔝 🔜 ✔️ ☑️ 🔘 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪ 🟥 🟧 🟨 🟩 🟦 🟪 ⬛ ⬜ 🔶 🔷 🔸 🔹 🔺 🔻 💭 🗯️ 💬 🔔 🔕 📣 📢'],
    ['Bendera', '🏁', '🏁 🚩 🎌 🏴 🏳️ 🏳️‍🌈 🏴‍☠️ 🇮🇩 🇺🇸 🇬🇧 🇪🇺 🇯🇵 🇨🇳 🇰🇷 🇸🇬 🇲🇾 🇹🇭 🇻🇳 🇵🇭 🇮🇳 🇦🇺 🇳🇿 🇨🇦 🇨🇭 🇩🇪 🇫🇷 🇮🇹 🇪🇸 🇳🇱 🇸🇪 🇳🇴 🇩🇰 🇷🇺 🇹🇷 🇸🇦 🇦🇪 🇿🇦 🇧🇷 🇲🇽 🇭🇰'],
  ],
  sticker: [
    ['Pasar', '🚀', [['🚀 TO THE MOON', '#2962ff'], ['🐂 BULL', '#089981'], ['🐻 BEAR', '#f23645'], ['💎 HODL', '#9c27b0'], ['📈 PUMP', '#089981'], ['📉 DUMP', '#f23645'], ['😱 FOMO', '#e91e63'], ['☀️ GM', '#ff9800'],
      ['🙌 WAGMI', '#00bcd4'], ['💀 REKT', '#434651'], ['🐋 WHALE', '#1848cc'], ['🔥 HOT', '#f57c00']]],
    ['Trading', '✅', [['BUY', '#089981'], ['SELL', '#f23645'], ['LONG', '#089981'], ['SHORT', '#f23645'], ['✅ TP', '#4caf50'], ['❌ SL', '#f23645'], ['⏳ WAIT', '#787b86'], ['🎯 TARGET', '#673ab7'],
      ['⚠️ RISK', '#ff9800'], ['💰 PROFIT', '#388e3c'], ['🔁 RETEST', '#0097a7'], ['🧲 LIKUIDITAS', '#c2185b']]],
  ],
  icon: [
    ['Senyuman & Orang', '☺', '☺ ☹ ☻ ♀ ♂ ⚲ ✋ ✌ ☝ ✍'],
    ['Simbol & Bendera', '⚑', '⚐ ⚑ ♥ ★ ☆ ✖ ⏻ ✔ ✘ ✚ ━ ✱ ❗ ❓ ℹ ⊕ ⊖ ⊗ ⊙ ◉ ○ ● ◆ ◇ ■ □ ▲ △ ▼ ▽ ♠ ♣ ♦ ♪ ♫ ⚠ ☢ ☣ ⚛ ∞ ✓ ✗'],
    ['Alam', '☾', '☀ ☁ ☂ ☃ ☄ ☾ ☽ ⚡ ❄ ✿ ❀ ❁ ✾ ☘ ⚘ ♨'],
    ['Mata Uang', '$', '€ £ $ ₹ ¥ ₽ ₿ ₩ ₺ ₫ ₱ ₦ ¢ ₴ ₸ Rp'],
    ['Objek', '⚙', '⚙ ⌂ ⌕ ⏰ ✈ ✏ ⚓ ⚒ ⚔ ⚖ ⚗ ✂ ✉ ☎ ⌛ ⌚ ⏳ ⚿ ☕ ♛ ♚ ⚐ ✎ ✐'],
    ['Tanda Panah', '➜', '← → ↑ ↓ ↔ ↕ ‹ › « » ⇦ ⇨ ⇧ ⇩ ⬅ ➡ ⬆ ⬇ ▶ ◀ ⤴ ⤵ ↩ ↪ ↻ ↺ ➜ ➤ ➔ ⟵ ⟶ ⇄ ⇅ ⤢ ⤡'],
  ],
};
const VIS_SIZES = [16, 20, 24, 28, 32, 40, 48, 56, 64, 80, 96, 128].map(v => [v, v + 'px']);
function glyphBox(g, a, s) { const r = [{ x: a.x - s / 2, y: a.y - s / 2 }, { x: a.x + s / 2, y: a.y - s / 2 }, { x: a.x + s / 2, y: a.y + s / 2 }, { x: a.x - s / 2, y: a.y + s / 2 }]; g.area(r, 'rgba(0,0,0,0)'); }

export const TOOLS = {
  // ===================== PERALATAN TREN =====================
  trendline: { name: 'Garis Tren', cat: 'tren', n: 2, icon: I.trend, line: true, build: lineTool },
  ray: { name: 'Sinar', cat: 'tren', n: 2, icon: I.ray, line: true, defOpt: { extend: 'right' }, build: lineTool },
  infoline: { name: 'Garis Info', cat: 'tren', n: 2, icon: I.info, line: true, defOpt: { stats: 'full', alwaysStats: true }, build: lineTool },
  extended: { name: 'Garis Perpanjangan', cat: 'tren', n: 2, icon: I.ext, line: true, defOpt: { extend: 'both' }, build: lineTool },
  trendangle: {
    name: 'Sudut Tren', cat: 'tren', n: 2, icon: I.angle, angleTool: true,
    build(g, P, d, c) {
      const [a, b] = P;
      if (!b) return;
      lineTool(g, P, d, c);
      const len = Math.max(30, Math.hypot(b.x - a.x, b.y - a.y) * 0.4);
      g.seg(a, { x: a.x + len * Math.sign(b.x - a.x || 1), y: a.y }, { dash: [4, 4] });
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const base = b.x >= a.x ? 0 : Math.PI;
      g.arc(a, len * 0.6, Math.min(base, ang), Math.max(base, ang));
      const deg = (Math.atan2(a.y - b.y, Math.abs(b.x - a.x)) * 180) / Math.PI;
      g.text(a.x + len * 0.7 * Math.sign(b.x - a.x || 1), a.y - 10, `${deg.toFixed(1)}°`, { font: '11px system-ui' });
    },
  },
  hline: { name: 'Garis Horizontal', cat: 'tren', n: 1, icon: I.hline, defOpt: { priceLabels: true }, build: (g, [a]) => g.hline(a.y) },
  hray: { name: 'Sinar Horizontal', cat: 'tren', n: 1, icon: I.hray, defOpt: { priceLabels: true }, build: (g, [a]) => g.hline(a.y, a.x) },
  vline: { name: 'Garis Vertikal', cat: 'tren', n: 1, icon: I.vline, defOpt: { timeLabel: true }, build: (g, [a]) => g.vline(a.x) },
  crossline: { name: 'Garis Persilangan', cat: 'tren', n: 1, icon: I.cross, defOpt: { priceLabels: true, timeLabel: true }, build: (g, [a]) => g.vline(a.x).hline(a.y) },
  parallel: {
    name: 'Kanal Paralel', cat: 'tren', n: 3, icon: I.channel, chLevels: CH_LV,
    build(g, [a, b, c3], d, c) {
      if (!c3) return g.seg(a, b);
      const off = chOffset(a, b, c3);
      const ext = opt(d, 'extend');
      const L = v => extSeg({ x: a.x, y: a.y + off * v }, { x: b.x, y: b.y + off * v }, ext);
      const lv = levelsOf(d, CH_LV);
      const on = lv.filter(l => l.on).map(l => l.v);
      if (on.length > 1 && d.style.fillOn !== false) {
        const [s0, e0] = L(Math.min(...on)), [s1, e1] = L(Math.max(...on));
        g.area([s0, e0, e1, s1], fillOf(d, 0.1));
      }
      lv.filter(l => l.on).forEach(l => { const [s, e] = L(l.v); g.seg(s, e, { color: l.color || d.style.color, dash: l.dash || undefined }); });
      if (opt(d, 'priceLabels')) [a, b].forEach(p => g.text(p.x, p.y - 10, c.fmt(p.p), { align: 'center', color: '#fff', bg: d.style.color, font: '11px system-ui' }));
    },
  },
  regression: {
    name: 'Tren Regresi', cat: 'tren', n: 2, icon: I.regr,
    build(g, [a, b], d, c) {
      const pts = c.closes(Math.min(a.i, b.i), Math.max(a.i, b.i));
      if (pts.length < 2) return g.seg(a, b, { dash: [4, 4] });
      const n = pts.length;
      let sx = 0, sy = 0, sxx = 0, sxy = 0;
      for (const p of pts) { sx += p.i; sy += p.c; sxx += p.i * p.i; sxy += p.i * p.c; }
      const den = n * sxx - sx * sx || 1;
      const m = (n * sxy - sx * sy) / den, k = (sy - m * sx) / n;
      let dev = 0;
      for (const p of pts) dev += (p.c - (m * p.i + k)) ** 2;
      dev = Math.sqrt(dev / n) * 2;
      const i0 = pts[0].i, i1 = pts[n - 1].i;
      const P = (i, off) => ({ x: c.ix(i), y: c.py(m * i + k + off) });
      g.area([P(i0, dev), P(i1, dev), P(i1, 0), P(i0, 0)], rgba('#2962ff', 0.1));
      g.area([P(i0, 0), P(i1, 0), P(i1, -dev), P(i0, -dev)], rgba('#f23645', 0.1));
      g.seg(P(i0, 0), P(i1, 0), { color: '#f23645' });
      g.seg(P(i0, dev), P(i1, dev)).seg(P(i0, -dev), P(i1, -dev));
      g.seg(a, P(i0, 0), { dash: [2, 3], width: 1 }).seg(b, P(i1, 0), { dash: [2, 3], width: 1 });
    },
  },
  flattop: {
    name: 'Puncak/Dasar Datar', cat: 'tren', n: 3, icon: I.flat,
    build(g, [a, b, c3], d, c) {
      if (!c3) return g.seg(a, b);
      twoLines(g, [a, b], [{ x: a.x, y: c3.y, p: c3.p }, { x: b.x, y: c3.y, p: c3.p }], d, c);
    },
  },
  disjoint: {
    name: 'Kanal Disjoin', cat: 'tren', n: 3, icon: I.disjoint,
    build(g, [a, b, c3], d, c) {
      if (!c3) return g.seg(a, b);
      twoLines(g, [a, b], [{ x: a.x, y: c3.y, p: c3.p }, { x: b.x, y: c3.y - (b.y - a.y), p: c3.p - (b.p - a.p) }], d, c);
    },
  },
  pitchfork: { name: 'Pitchfork', cat: 'tren', n: 3, icon: I.pitchfork, pf: 'std', build: pitchfork('std') },
  schiff: { name: 'Pitchfork Schiff', cat: 'tren', n: 3, icon: I.pitchfork, pf: 'schiff', build: pitchfork('schiff') },
  modschiff: { name: 'Pitchfork Schiff Termodifikasi', cat: 'tren', n: 3, icon: I.pitchfork, pf: 'mod', build: pitchfork('mod') },
  insidepf: { name: 'Pitchfork Dalam', cat: 'tren', n: 3, icon: I.pitchfork, pf: 'inside', build: pitchfork('inside') },

  // ===================== GANN & FIBONACCI =====================
  fibret: {
    name: 'Fib Retracement', cat: 'fib', n: 2, icon: I.fibret, ui: UI_FIB, lvDef: { levels: FIB24 }, defOpt: FIB_DEF,
    build(g, [a, b], d, c) {
      trendLine(g, [a, b], d);
      const [p0, p1] = opt(d, 'reverse') ? [b.p, a.p] : [a.p, b.p];
      fibHLevels(g, c, d, Math.min(a.x, b.x), Math.max(a.x, b.x), lv => p1 + (p0 - p1) * lv);
    },
  },
  fibext: {
    name: 'Fib Ekstensi Berbasis Tren', cat: 'fib', n: 3, icon: I.fibext, ui: UI_FIB, lvDef: { levels: FIB24 }, defOpt: FIB_DEF,
    build(g, [a, b, c3], d, c) {
      trendLine(g, c3 ? [a, b, c3] : [a, b], d);
      if (!c3) return;
      const r = opt(d, 'reverse') ? -1 : 1;
      fibHLevels(g, c, d, Math.min(b.x, c3.x), Math.max(b.x, c3.x) + 40, lv => c3.p + (b.p - a.p) * lv * r);
    },
  },
  fibchannel: {
    name: 'Fib Kanal', cat: 'fib', n: 3, icon: I.fibchan, lvDef: { levels: FIB24 }, defOpt: { ...FIB_DEF, trendOn: false },
    ui: [['levelLine'], ['extend'], ['levels', 'levels'], ['oneColor'], ['fill'], ['prices'], ['levelsFmt'], ['labelPos', false], ['fontSize']],
    build(g, [a, b, c3], d, c) {
      if (!c3) return g.seg(a, b);
      const off = chOffset(a, b, c3), ext = opt(d, 'extend'), fa = fillA(d);
      const L = v => extSeg({ x: a.x, y: a.y + off * v }, { x: b.x, y: b.y + off * v }, ext);
      const lv = onLv(d, 'levels');
      lv.forEach((l, k) => {
        const [s, e] = L(l.v);
        if (k && fa) { const [s0, e0] = L(lv[k - 1].v); g.area([s0, e0, e, s], rgba(lc(d, l), fa)); }
      });
      lv.forEach(l => {
        const [s, e] = L(l.v), col = lc(d, l);
        g.seg(s, e, { color: col });
        const pp = { x: a.x, y: a.y + off * l.v };
        lvLabel(g, c, d, l.v, c.yp(pp.y), opt(d, 'labelH') === 'right' ? b.x + 4 : opt(d, 'labelH') === 'center' ? (a.x + b.x) / 2 : a.x - 4, pp.y + (opt(d, 'labelH') === 'right' ? b.y - a.y : opt(d, 'labelH') === 'center' ? (b.y - a.y) / 2 : 0), col);
      });
    },
  },
  fibtimezone: {
    name: 'Fib Zona Waktu', cat: 'fib', n: 2, icon: I.fibtime, defOpt: { ...FIB_DEF, fillOn: false, labelH: 'right', labelV: 'bottom' },
    lvDef: { levels: [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89].map(v => ({ v, on: true, color: '#2962ff' })) },
    ui: [['levels', 'levels', 1], ['oneColor'], ['fill'], ['vLabel']],
    build(g, [a, b], d, c) {
      if (!b) return;
      g.seg(a, b, { dash: [4, 4], color: '#787b86', width: 1 });
      const step = b.i - a.i;
      if (Math.abs(step) < 1e-6) return;
      timeLines(g, c, d, onLv(d, 'levels'), v => c.ix(a.i + step * v));
    },
  },
  fibfan: {
    name: 'Fib Kipas Resisten Kecepatan', cat: 'fib', n: 2, icon: I.fan, lvDef: { price: GANN7, time: GANN7 }, defOpt: { ...FIB_DEF, fillAlpha: 0.15 },
    ui: [['sec', 'LEVEL HARGA'], ['levels', 'price'], ['chk', 'labelLeft', 'Label Kiri'], ['chk', 'labelRight', 'Label Kanan'], ['sec', 'LEVEL WAKTU'], ['levels', 'time'],
      ['chk', 'labelTop', 'Label Teratas'], ['chk', 'labelBottom', 'Label Dasar'], ['oneColor'], ['fill'], ['grid'], ['reverse']],
    build(g, [a, b], d, c) {
      if (!b) return;
      if (opt(d, 'reverse')) [a, b] = [{ ...a, y: b.y }, { ...b, y: a.y }];
      const fa = fillA(d), font = `${opt(d, 'fontSize') - 1}px system-ui`;
      const py = v => b.y + (a.y - b.y) * v, tx = v => b.x + (a.x - b.x) * v;
      const P = onLv(d, 'price'), T = onLv(d, 'time');
      if (opt(d, 'gridOn')) {
        for (const l of P) g.seg({ x: a.x, y: py(l.v) }, { x: b.x, y: py(l.v) }, { color: opt(d, 'gridColor'), width: 1, dash: [] });
        for (const l of T) g.seg({ x: tx(l.v), y: a.y }, { x: tx(l.v), y: b.y }, { color: opt(d, 'gridColor'), width: 1, dash: [] });
      }
      fanRays(g, a, P.map(l => ({ l, p: { x: b.x, y: py(l.v) } })), d, fa);
      fanRays(g, a, T.map(l => ({ l, p: { x: tx(l.v), y: b.y } })), d, fa);
      const top = Math.min(a.y, b.y), bot = Math.max(a.y, b.y);
      for (const l of P) {
        if (opt(d, 'labelLeft')) g.text(Math.min(a.x, b.x) - 4, py(l.v), String(l.v), { align: 'right', color: lc(d, l), font });
        if (opt(d, 'labelRight')) g.text(Math.max(a.x, b.x) + 4, py(l.v), String(l.v), { color: lc(d, l), font });
      }
      for (const l of T) {
        if (opt(d, 'labelTop')) g.text(tx(l.v), top - 9, String(l.v), { align: 'center', color: lc(d, l), font });
        if (opt(d, 'labelBottom')) g.text(tx(l.v), bot + 9, String(l.v), { align: 'center', color: lc(d, l), font });
      }
    },
  },
  fibtrendtime: {
    name: 'Fib Waktu Berbasis Tren', cat: 'fib', n: 3, icon: I.fibtime, defOpt: { ...FIB_DEF, labelH: 'right', labelV: 'bottom', fillAlpha: 0.15 },
    lvDef: { levels: lvl([[0, '#787b86'], [0.382, '#f23645'], [0.5, '#81c784', false], [0.618, '#4caf50'], [1, '#089981'], [1.382, '#00bcd4'], [1.618, '#787b86'], [2, '#2962ff'], [2.382, '#e91e63'], [2.618, '#9c27b0'], [3, '#673ab7'], [3.618, '#2962ff', false], [4.236, '#e91e63', false]]) },
    ui: [['trend'], ['levels', 'levels', 1], ['oneColor'], ['fill'], ['vLabel']],
    build(g, [a, b, c3], d, c) {
      trendLine(g, c3 ? [a, b, c3] : [a, b], d);
      if (!c3) return;
      const step = b.i - a.i;
      timeLines(g, c, d, onLv(d, 'levels'), v => c.ix(c3.i + step * v));
    },
  },
  fibcircles: {
    name: 'Fib Lingkaran', cat: 'fib', n: 2, icon: I.circles, lvDef: { levels: FIB_C11 }, defOpt: { ...FIB_DEF, fillAlpha: 0.15 },
    ui: [['trend'], ['levels', 'levels', 1], ['oneColor'], ['fill'], ['chk', 'showLevels', 'Level-Level']],
    build(g, [a, b], d, c) {
      trendLine(g, [a, b], d);
      if (!b) return;
      const cen = mid(a, b);
      let rx = Math.SQRT2 * Math.abs(b.x - a.x) / 2, ry = Math.SQRT2 * Math.abs(b.y - a.y) / 2;
      if (rx < 3 || ry < 3) rx = ry = Math.hypot(b.x - a.x, b.y - a.y) / 2;
      const lv = onLv(d, 'levels');
      rings(g, d, lv, v => ellPts(cen, rx * v, ry * v, 0, Math.PI * 2), fillA(d));
      if (opt(d, 'showLevels')) lv.forEach(l => g.text(cen.x, cen.y + ry * l.v - 7, String(l.v), { align: 'center', color: lc(d, l), font: '10px system-ui' }));
    },
  },
  fibspiral: {
    name: 'Fib Spiral', cat: 'fib', n: 2, icon: I.spiral, ui: [['line', 'Garis'], ['chk', 'ccw', 'Berlawanan arah jarum jam']],
    build(g, [a, b], d) {
      if (!b) return;
      const R = Math.hypot(b.x - a.x, b.y - a.y), a0 = Math.atan2(b.y - a.y, b.x - a.x), phi = 1.6180339887, sg = opt(d, 'ccw') ? 1 : -1;
      const pts = [];
      for (let th = -6 * Math.PI; th <= 2 * Math.PI; th += 0.05) {
        const r = R * phi ** ((2 * th) / Math.PI);
        if (r > 1e5) break;
        pts.push({ x: a.x + r * Math.cos(a0 + sg * th), y: a.y + r * Math.sin(a0 + sg * th) });
      }
      g.seg(a, b, { dash: [4, 4], width: 1 });
      g.poly(pts);
    },
  },
  fibarcs: {
    name: 'Fib Busur Resisten Kecepatan', cat: 'fib', n: 2, icon: I.arcs, lvDef: { levels: FIB_C11 }, defOpt: { ...FIB_DEF, fillAlpha: 0.15, showLevels: true, fullCircle: false },
    ui: [['trend'], ['levels', 'levels', 1], ['oneColor'], ['fill'], ['chk', 'showLevels', 'Level-Level'], ['chk', 'fullCircle', 'Lingkaran Penuh']],
    build(g, [a, b], d, c) {
      trendLine(g, [a, b], d);
      if (!b) return;
      const R = Math.hypot(b.x - a.x, b.y - a.y), down = b.y >= a.y;
      const [t0, t1] = opt(d, 'fullCircle') ? [0, Math.PI * 2] : down ? [0, Math.PI] : [Math.PI, Math.PI * 2];
      const lv = onLv(d, 'levels');
      rings(g, d, lv, v => ellPts(a, R * v, R * v, t0, t1), fillA(d));
      if (opt(d, 'showLevels')) lv.forEach(l => g.text(a.x, a.y + (down ? 1 : -1) * R * l.v - (down ? 7 : -7), String(l.v), { align: 'center', color: lc(d, l), font: '10px system-ui' }));
    },
  },
  fibwedge: {
    name: 'Fib Baji', cat: 'fib', n: 3, icon: I.wedge, tabs: ['corak', 'visibilitas'], defOpt: { ...FIB_DEF, fillAlpha: 0.15, trendDash: [] },
    lvDef: { levels: lvl([[0.236, '#f23645'], [0.382, '#ff9800'], [0.5, '#4caf50'], [0.618, '#089981'], [0.786, '#00bcd4'], [1, '#787b86'], [1.618, '#2962ff', false], [2.618, '#f23645', false], [3.618, '#9c27b0', false], [4.236, '#e91e63', false], [4.618, '#e91e63', false]]) },
    ui: [['trend', 'Garis Tren'], ['levels', 'levels', 1], ['oneColor'], ['fill', 'Latar Belakang'], ['chk', 'showLevels', 'Level-Level']],
    build(g, [a, b, c3], d) {
      if (!c3) return trendLine(g, [a, b], d);
      const R = Math.hypot(b.x - a.x, b.y - a.y);
      let lo = Math.atan2(b.y - a.y, b.x - a.x), hi = Math.atan2(c3.y - a.y, c3.x - a.x);
      let span = hi - lo; while (span > Math.PI) span -= 2 * Math.PI; while (span < -Math.PI) span += 2 * Math.PI;
      hi = lo + span;
      if (opt(d, 'trendOn')) {
        const o = { color: opt(d, 'trendColor'), dash: opt(d, 'trendDash') };
        g.seg(a, b, o).seg(a, { x: a.x + R * Math.cos(hi), y: a.y + R * Math.sin(hi) }, o);
      }
      const lv = onLv(d, 'levels'), am = (lo + hi) / 2;
      rings(g, d, lv, v => ellPts(a, R * v, R * v, lo, hi), fillA(d), a);
      if (opt(d, 'showLevels')) lv.forEach(l => g.text(a.x + (R * l.v - 8) * Math.cos(am), a.y + (R * l.v - 8) * Math.sin(am), String(l.v), { align: 'center', color: lc(d, l), font: '10px system-ui' }));
    },
  },
  pitchfan: {
    name: 'Pitchfan', cat: 'fib', n: 3, icon: I.pitchfan, lvDef: { levels: PF_LV }, defOpt: { fillAlpha: 0.2 },
    ui: [['median'], ['levels', 'levels', 1], ['oneColor'], ['fill']],
    build(g, [a, b, c3], d) {
      const one = opt(d, 'oneColor') ? (d.opt?.oneColorVal || d.style.color) : null, med = one || opt(d, 'medianColor');
      if (!c3) return g.seg(a, b, { color: med });
      const m = mid(b, c3), h = { x: (c3.x - b.x) / 2, y: (c3.y - b.y) / 2 };
      const at = v => ({ x: m.x + h.x * v, y: m.y + h.y * v });
      const far = p => { const dv = dir(a, p); return dv ? { x: a.x + dv.x * 1e5, y: a.y + dv.y * 1e5 } : p; };
      const lv = onLv(d, 'levels'), fa = fillA(d);
      if (fa) { let prev = 0; for (const l of lv) { for (const s of [1, -1]) g.area([a, far(at(prev * s)), far(at(l.v * s))], rgba(lc(d, l), fa)); prev = l.v; } }
      g.seg(b, c3, { color: med });
      g.seg(a, far(m), { color: med });
      for (const l of lv) for (const s of [1, -1]) g.seg(a, far(at(l.v * s)), { color: lc(d, l) });
    },
  },
  gannbox: {
    name: 'Kotak Gann', cat: 'fib', n: 2, icon: I.gannbox, lvDef: { price: GANN7, time: GANN7 },
    defOpt: { fillPriceOn: true, fillPrice: 0.15, fillTimeOn: true, fillTime: 0.15, anglesOn: false, angleColor: '#787b86' },
    ui: [['sec', 'LEVEL HARGA'], ['levels', 'price'], ['chk', 'labelLeft', 'Label Kiri'], ['chk', 'labelRight', 'Label Kanan'], ['fillX', 'fillPrice'],
      ['sec', 'LEVEL WAKTU'], ['levels', 'time'], ['chk', 'labelTop', 'Label Teratas'], ['chk', 'labelBottom', 'Label Dasar'], ['fillX', 'fillTime'],
      ['oneColor'], ['angles'], ['reverse']],
    build(g, [a, b], d, c) {
      if (!b) return;
      if (opt(d, 'reverse')) [a, b] = [{ ...a, y: b.y }, { ...b, y: a.y }];
      const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
      const py = v => a.y + (b.y - a.y) * v, tx = v => a.x + (b.x - a.x) * v, font = '10px system-ui';
      const P = onLv(d, 'price'), T = onLv(d, 'time');
      const fp = opt(d, 'fillPriceOn') ? opt(d, 'fillPrice') : 0, ft = opt(d, 'fillTimeOn') ? opt(d, 'fillTime') : 0;
      P.forEach((l, k) => { if (k && fp) g.area([{ x: x0, y: py(P[k - 1].v) }, { x: x1, y: py(P[k - 1].v) }, { x: x1, y: py(l.v) }, { x: x0, y: py(l.v) }], rgba(lc(d, l), fp)); });
      T.forEach((l, k) => { if (k && ft) g.area([{ x: tx(T[k - 1].v), y: y0 }, { x: tx(l.v), y: y0 }, { x: tx(l.v), y: y1 }, { x: tx(T[k - 1].v), y: y1 }], rgba(lc(d, l), ft)); });
      for (const l of P) {
        g.seg({ x: x0, y: py(l.v) }, { x: x1, y: py(l.v) }, { color: lc(d, l) });
        if (opt(d, 'labelLeft')) g.text(x0 - 4, py(l.v), String(l.v), { align: 'right', color: lc(d, l), font });
        if (opt(d, 'labelRight')) g.text(x1 + 4, py(l.v), String(l.v), { color: lc(d, l), font });
      }
      for (const l of T) {
        g.seg({ x: tx(l.v), y: y0 }, { x: tx(l.v), y: y1 }, { color: lc(d, l) });
        if (opt(d, 'labelTop')) g.text(tx(l.v), y0 - 9, String(l.v), { align: 'center', color: lc(d, l), font });
        if (opt(d, 'labelBottom')) g.text(tx(l.v), y1 + 9, String(l.v), { align: 'center', color: lc(d, l), font });
      }
      if (opt(d, 'anglesOn')) {
        const o = { color: opt(d, 'angleColor'), width: 1 };
        g.seg(a, b, o).seg({ x: a.x, y: b.y }, { x: b.x, y: a.y }, o);
        for (const l of P) if (l.v > 0 && l.v < 1) g.seg(a, { x: b.x, y: py(l.v) }, o);
      }
    },
  },
  gannfixed: {
    name: 'Kotak Gann Paten', cat: 'fib', n: 2, icon: I.gannfix, lvDef: GANN_SQ_LV, defOpt: { fillAlpha: 0.2 },
    ui: UI_GSQ, constrain: squareConstrain, build: gannSquare(false),
  },
  gannsquare: {
    name: 'Persegi Gann', cat: 'fib', n: 2, icon: I.gannsq, lvDef: GANN_SQ_LV, defOpt: { fillAlpha: 0.2, rangeOn: true },
    ui: [...UI_GSQ, ['ratio'], ['rangeRatio']], build: gannSquare(true),
  },
  gannfan: {
    name: 'Kipas Gann', cat: 'fib', n: 2, icon: I.gannfan, defOpt: { fillAlpha: 0.2, labelOn: true },
    lvDef: { levels: lvl([['1/8', '#ff9800'], ['1/4', '#089981'], ['1/3', '#4caf50'], ['1/2', '#089981'], ['1/1', '#00bcd4'], ['2/1', '#2962ff'], ['3/1', '#9c27b0'], ['4/1', '#e91e63'], ['8/1', '#f23645']]) },
    ui: [['levels', 'levels', 1, 'text'], ['oneColor'], ['fill'], ['chk', 'labelOn', 'Label']],
    build(g, [a, b], d) {
      if (!b) return;
      const dx = b.x - a.x, dy = b.y - a.y, fa = fillA(d);
      // urutkan dari yang paling curam (8/1) agar latar berurutan
      const lv = onLv(d, 'levels').map(l => { const [p, t] = String(l.v).split('/').map(Number); return { l, r: (p || 1) / (t || 1) }; }).sort((x, y) => y.r - x.r);
      const end = r => { const e = { x: a.x + dx * Math.min(1, 1 / r), y: a.y + dy * Math.min(1, r) }; const dv = dir(a, e); return dv ? { x: a.x + dv.x * 1e5, y: a.y + dv.y * 1e5 } : e; };
      lv.forEach((o, k) => { if (k && fa) g.area([a, end(lv[k - 1].r), end(o.r)], rgba(lc(d, o.l), fa)); });
      lv.forEach(o => {
        const e = { x: a.x + dx * Math.min(1, 1 / o.r), y: a.y + dy * Math.min(1, o.r) };
        g.seg(a, end(o.r), { color: lc(d, o.l) });
        if (opt(d, 'labelOn')) g.text(e.x + 4, e.y, String(o.l.v), { color: lc(d, o.l), font: '10px system-ui' });
      });
    },
  },

  // ===================== MOTIF / POLA =====================
  xabcd: {
    name: 'Motif XABCD', cat: 'motif', n: 5, icon: I.xabcd, ui: UI_PAT,
    build(g, P, d) {
      const [X, A, B, C, D] = P;
      if (B) g.area([X, A, B], fillOf(d, 0.15));
      if (D) g.area([B, C, D], fillOf(d, 0.15));
      g.poly(P);
      if (B) g.seg(X, B, { dash: [4, 4] });
      if (C) g.seg(A, C, { dash: [4, 4] });
      if (D) { g.seg(B, D, { dash: [4, 4] }); g.seg(X, D, { dash: [4, 4] }); }
      if (B) ratioLabel(g, X, B, Math.abs((B.p - A.p) / (A.p - X.p)), d);
      if (C) ratioLabel(g, A, C, Math.abs((C.p - B.p) / (B.p - A.p)), d);
      if (D) { ratioLabel(g, B, D, Math.abs((D.p - C.p) / (C.p - B.p)), d); ratioLabel(g, X, D, Math.abs((D.p - A.p) / (A.p - X.p)), d); }
      labelPoints(g, P, ['X', 'A', 'B', 'C', 'D'], d);
    },
  },
  cypher: {
    name: 'Motif Cypher', cat: 'motif', n: 5, icon: I.cypher, ui: UI_PAT,
    build(g, P, d) {
      const [X, A, B, C, D] = P;
      if (B) g.area([X, A, B], fillOf(d, 0.15));
      if (D) g.area([B, C, D], fillOf(d, 0.15));
      g.poly(P);
      if (B) g.seg(X, B, { dash: [4, 4] });
      if (C) g.seg(X, C, { dash: [4, 4] });
      if (D) g.seg(B, D, { dash: [4, 4] });
      if (B) ratioLabel(g, X, B, Math.abs((B.p - A.p) / (A.p - X.p)), d);
      if (C) ratioLabel(g, X, C, Math.abs((C.p - X.p) / (A.p - X.p)), d);
      if (D) ratioLabel(g, B, D, Math.abs((C.p - D.p) / (C.p - X.p)), d);
      labelPoints(g, P, ['X', 'A', 'B', 'C', 'D'], d);
    },
  },
  headshoulders: {
    name: 'Head dan Shoulder', cat: 'motif', n: 7, icon: I.hs, ui: UI_PAT,
    build(g, P, d) {
      if (P[4]) {
        g.area([P[2], P[3], P[4]], fillOf(d, 0.2));
        g.line(P[2], P[4], { dash: [2, 3] });
      }
      g.poly(P);
      labelPoints(g, P, ['', 'Left Shoulder', '', 'Head', '', 'Right Shoulder', ''], d);
    },
  },
  abcd: {
    name: 'Motif ABCD', cat: 'motif', n: 4, icon: I.abcd, ui: UI_PAT2,
    build(g, P, d) {
      const [A, B, C, D] = P;
      g.poly(P);
      if (C) { g.seg(A, C, { dash: [2, 3] }); ratioLabel(g, A, C, Math.abs((C.p - B.p) / (B.p - A.p)), d); }
      if (D) { g.seg(B, D, { dash: [2, 3] }); ratioLabel(g, B, D, Math.abs((D.p - C.p) / (C.p - B.p)), d); }
      labelPoints(g, P, ['A', 'B', 'C', 'D'], d);
    },
  },
  trianglepat: {
    name: 'Motif Segitiga', cat: 'motif', n: 4, icon: I.triangle, ui: UI_PAT,
    build(g, P, d) {
      const [A, B, C, D] = P;
      g.poly(P);
      if (C && !D) g.seg(A, C, { dash: [2, 3] });
      if (D) {
        // dua garis (A–C dan B–D) diperpanjang sampai bertemu di puncak segitiga
        const den = (C.x - A.x) * (D.y - B.y) - (C.y - A.y) * (D.x - B.x);
        const t = den ? ((B.x - A.x) * (D.y - B.y) - (B.y - A.y) * (D.x - B.x)) / den : -1;
        const apex = { x: A.x + (C.x - A.x) * t, y: A.y + (C.y - A.y) * t };
        if (t > 1 && apex.x > Math.max(C.x, D.x) && t < 50) {
          g.area([A, apex, B], fillOf(d, 0.15));
          g.seg(A, apex, { dash: [2, 3] }).seg(B, apex, { dash: [2, 3] });
        } else {
          g.area([A, B, D, C], fillOf(d, 0.15));
          g.seg(A, C, { dash: [2, 3] }).seg(B, D, { dash: [2, 3] });
        }
      }
      labelPoints(g, P, ['A', 'B', 'C', 'D'], d);
    },
  },
  threedrives: {
    name: 'Three Drives Pattern', cat: 'motif', n: 7, icon: I.drives, ui: UI_PAT2,
    build(g, P, d) {
      g.poly(P);
      if (P[3]) { g.seg(P[1], P[3], { dash: [2, 3] }); ratioLabel(g, P[1], P[3], Math.abs((P[3].p - P[2].p) / (P[1].p - P[2].p)), d); }
      if (P[5]) { g.seg(P[3], P[5], { dash: [2, 3] }); ratioLabel(g, P[3], P[5], Math.abs((P[5].p - P[4].p) / (P[3].p - P[4].p)), d); }
    },
  },
  ewimpulse: { name: 'Gelombang Impulse Elliott (1·2·3·4·5)', cat: 'motif', n: 6, icon: I.ew5, ui: UI_EW, build: ewave(['0', '1', '2', '3', '4', '5']) },
  ewcorrect: { name: 'Gelombang Koreksi Elliott (A·B·C)', cat: 'motif', n: 4, icon: I.ewabc, ui: UI_EW, build: ewave(['0', 'A', 'B', 'C']) },
  ewtriangle: { name: 'Gelombang Segitiga Elliott (A·B·C·D·E)', cat: 'motif', n: 6, icon: I.ewtri, ui: UI_EW, build: ewave(['0', 'A', 'B', 'C', 'D', 'E']) },
  ewdouble: { name: 'Gelombang Kombo Dobel Elliott (W·X·Y)', cat: 'motif', n: 4, icon: I.ewwxy, ui: UI_EW, build: ewave(['0', 'W', 'X', 'Y']) },
  ewtriple: { name: 'Gelombang Kombo Tripel Elliott (W·X·Y·X·Z)', cat: 'motif', n: 6, icon: I.ewwxyxz, ui: UI_EW, build: ewave(['0', 'W', 'X', 'Y', 'X', 'Z']) },
  cyclelines: {
    name: 'Garis Siklus', cat: 'motif', n: 2, icon: I.cycles, ui: [['line', 'Garis']],
    build(g, [a, b], d, c) {
      if (!b) return g.vline(a.x);
      g.seg(a, b, { dash: [2, 3], width: 1 });
      const s = Math.abs(b.i - a.i);
      if (s < 0.5) return g.vline(a.x);
      const kMax = Math.ceil((c.xi(c.plot.w) - a.i) / s) + 1;
      for (let k = 0; k <= Math.min(kMax, 2000); k++) g.vline(c.ix(a.i + s * k));
    },
  },
  timecycles: {
    name: 'Siklus Waktu', cat: 'motif', n: 2, icon: I.timecyc, ui: [['line', 'Garis'], ['fillC']],
    build(g, [a, b], d, c) {
      if (!b) return;
      const s = Math.abs(b.i - a.i);
      if (s < 0.5) return;
      const r = (c.ix(a.i + s) - c.ix(a.i)) / 2;
      // setengah lingkaran berulang ke kiri dan ke kanan dari titik pertama
      const kMin = Math.floor((c.xi(0) - a.i) / s) - 1, kMax = Math.ceil((c.xi(c.plot.w) - a.i) / s) + 1;
      for (let k = Math.max(kMin, -2000); k <= Math.min(kMax, 2000); k++) {
        const cx = c.ix(a.i + s * k) + r;
        g.arc({ x: cx, y: a.y }, r, Math.PI, Math.PI * 2, { fill: fillOf(d, 0.3) });
      }
    },
  },
  sine: {
    name: 'Garis Sinus', cat: 'motif', n: 2, icon: I.sine, ui: [['line', 'Garis']],
    build(g, [a, b], d, c) {
      if (!b) return;
      const half = b.x - a.x;
      if (Math.abs(half) < 2) return g.seg(a, b);
      const amp = (a.y - b.y) / 2, cy = (a.y + b.y) / 2;
      const pts = [];
      for (let x = 0; x <= c.plot.w; x += 3) pts.push({ x, y: cy + amp * Math.cos((Math.PI * (x - a.x)) / half) });
      g.poly(pts);
    },
  },

  // ===================== PROYEKSI & PENGUKURAN =====================
  measure: {
    name: 'Pengukuran', cat: 'proyeksi', n: 2, icon: I.measure, temp: true,
    build(g, [a, b], d, c) { measureBox(g, a, b, c, true, true); },
  },
  longpos: { name: 'Posisi Pembelian', cat: 'proyeksi', n: 3, icon: I.long, ...POS_SPEC, build: position(1), constrain: posConstrain },
  shortpos: { name: 'Posisi Penjualan', cat: 'proyeksi', n: 3, icon: I.short, ...POS_SPEC, build: position(-1), constrain: posConstrain },
  forecast: {
    name: 'Prediksi Posisi', cat: 'proyeksi', n: 2, icon: 'M4 18C8 6 14 6 20 10 M4 18m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0 M20 10m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
    defOpt: { srcText: '#ffffff', srcBg: '#2962ff', srcBorder: '#2962ff', tgtText: '#ffffff', tgtBg: '#2962ff', tgtBorder: '#2962ff', okText: '#ffffff', okBg: '#4caf50', failText: '#ffffff', failBg: '#f23645' },
    ui: [['line', 'Garis'], ['oc', 'srcText', 'Teks sumber'], ['oc', 'srcBg', 'Latar sumber'], ['oc', 'srcBorder', 'Batas sumber'], ['oc', 'tgtText', 'Teks target'], ['oc', 'tgtBg', 'Latar target'],
      ['oc', 'tgtBorder', 'Batas target'], ['oc', 'okText', 'Teks sukses'], ['oc', 'okBg', 'Latar sukses'], ['oc', 'failText', 'Teks gagal'], ['oc', 'failBg', 'Latar gagal']],
    build(g, [a, b], d, c) {
      if (!b) return;
      // garis lengkung dari sumber ke target
      const ctrl = { x: a.x + (b.x - a.x) * 0.75, y: a.y };
      g.poly(quad(a, ctrl, b));
      const box = (p, lines, bg, fg, bd, up) => lines.forEach((t, k) => g.text(p.x, p.y + (up ? -14 - (lines.length - 1 - k) * 18 : 14 + k * 18), t, { align: 'center', color: fg, bg, font: k ? '10px system-ui' : '11px system-ui', dash: [] }));
      const up = b.y < a.y;
      box(a, [c.fmt(a.p), c.date(a.t)], opt(d, 'srcBg'), opt(d, 'srcText'), opt(d, 'srcBorder'), !up);
      const dp = b.p - a.p, bars = Math.round(b.i - a.i);
      box(b, [`${c.fmt(dp)} (${pct(a.p, b.p).toFixed(2)}%) dalam ${c.dur(bars)}`, `${c.fmt(b.p)}  ${c.date(b.t)}`], opt(d, 'tgtBg'), opt(d, 'tgtText'), opt(d, 'tgtBorder'), up);
      // status: sukses bila harga menyentuh target sebelum waktu target
      const hit = c.bars(a.i + 1, Math.min(b.i, c.lastIndex())).some(k => dp >= 0 ? k.h >= b.p : k.l <= b.p);
      const over = c.lastIndex() >= b.i;
      if (hit || over) g.text(b.x, b.y + (up ? 18 : 50), hit ? '✓ SUKSES' : '✕ GAGAL', { align: 'center', color: opt(d, hit ? 'okText' : 'failText'), bg: opt(d, hit ? 'okBg' : 'failBg'), font: 'bold 10px system-ui', dash: [] });
    },
  },
  barspattern: {
    name: 'Motif Bar', cat: 'proyeksi', n: 2, icon: 'M5 4V14 M3 6H5 M5 12H7 M11 8V20 M9 10H11 M11 17H13 M17 3V13 M15 5H17 M17 11H19', tabs: ['corak', 'visibilitas'],
    defOpt: { mode: 'hl', mirror: false, flip: false },
    ui: [['color', 'Warna'], ['selO', 'mode', 'Mode', [['hl', 'Bar HL'], ['oc', 'Bar OC'], ['c', 'Garis - Penutupan'], ['o', 'Garis - Pembukaan'], ['h', 'Garis - Tertinggi'], ['l', 'Garis - Terendah'], ['hl2', 'Garis - HL/2']]],
      ['chk', 'mirror', 'Dicerminkan'], ['chk', 'flip', 'Membalik']],
    onCreate(d, c) {
      const i0 = Math.round(c.tToI(d.points[0].t)), i1 = Math.round(c.tToI(d.points[1].t));
      d.opt = { ...(d.opt || {}), src: { t0: c.iToT(Math.min(i0, i1)), t1: c.iToT(Math.max(i0, i1)), p0: d.points[0].p } };
    },
    build(g, [a, b], d, c) {
      if (!b) return g.seg(a, { x: a.x, y: a.y });
      const src = d.opt?.src;
      const s0 = src ? c.tToI(src.t0) : Math.min(a.i, b.i), s1 = src ? c.tToI(src.t1) : Math.max(a.i, b.i);
      let bars = c.bars(s0, s1);
      if (!bars.length) return g.seg(a, b, { dash: [3, 3] });
      if (opt(d, 'flip')) bars = bars.slice().reverse();
      const base = src ? src.p0 : a.p, mir = opt(d, 'mirror');
      const P = v => c.py(a.p + (mir ? base - v : v - base));
      const x0 = a.i, mode = opt(d, 'mode'), w = Math.max(2, c.ix(1) - c.ix(0)) * 0.35;
      if (['hl', 'oc'].includes(mode)) bars.forEach((k, j) => {
        const x = c.ix(x0 + j);
        if (mode === 'hl') g.seg({ x, y: P(k.h) }, { x, y: P(k.l) }, { width: 1, dash: [] });
        else g.seg({ x, y: P(k.o) }, { x, y: P(k.c) }, { width: 1, dash: [] });
        g.seg({ x: x - w, y: P(k.o) }, { x, y: P(k.o) }, { width: 1, dash: [] }).seg({ x, y: P(k.c) }, { x: x + w, y: P(k.c) }, { width: 1, dash: [] });
      });
      else g.poly(bars.map((k, j) => ({ x: c.ix(x0 + j), y: P(mode === 'hl2' ? (k.h + k.l) / 2 : k[mode]) })));
    },
  },
  ghostfeed: {
    name: 'Ghost Feed', cat: 'proyeksi', n: 2, icon: 'M6 6V16 M4 9H8V14H4Z M12 4V18 M10 7H14V13H10Z M18 8V20 M16 11H20V17H16Z', tabs: ['input', 'corak', 'koordinat', 'visibilitas'],
    defOpt: { avgHL: 0, variance: 50, upCol: '#b2dfdb', dnCol: '#faa1a4', bordersOn: true, upBorder: '#089981', dnBorder: '#f23645', wickOn: true, wickCol: '#787b86', transp: 0.5 },
    inputUi: [['num', 'avgHL', 'Rata-Rata HL dalam mintick'], ['num', 'variance', 'Varian']],
    ui: [['oc2', 'upCol', 'dnCol', 'Candle'], ['oc2', 'upBorder', 'dnBorder', 'Batas-Batas', 'bordersOn'], ['oc', 'wickCol', 'Sumbu', 'wickOn'], ['rangeO', 'transp', 'Transparansi']],
    build(g, [a, b], d, c) {
      if (!b) return;
      const i0 = Math.round(Math.min(a.i, b.i)), i1 = Math.round(Math.max(a.i, b.i)), n = i1 - i0;
      g.seg(a, b, { dash: [3, 3], width: 1, color: '#787b86' });
      if (n < 1 || n > 3000) return;
      const [pa, pb] = a.i <= b.i ? [a.p, b.p] : [b.p, a.p];
      let hl = opt(d, 'avgHL') * c.tick;
      if (!hl) { const rb = c.bars(c.lastIndex() - 50, c.lastIndex()); hl = rb.reduce((s2, k) => s2 + k.h - k.l, 0) / (rb.length || 1) || Math.abs(pb - pa) / n; }
      const vr = opt(d, 'variance') / 100, al = 1 - opt(d, 'transp');
      let seed = Math.round(Math.abs(a.p * 1000 + b.p * 7 + a.i * 13 + b.i)) % 2147483647 || 1;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      let prev = pa;
      const bw = Math.max(1, (c.ix(1) - c.ix(0)) * 0.35);
      for (let j = 1; j <= n; j++) {
        const trend = pa + (pb - pa) * (j / n);
        const cl = j === n ? pb : trend + (rnd() - 0.5) * hl * 2 * vr;
        const o = prev, hi = Math.max(o, cl) + rnd() * hl * 0.5 * vr, lo = Math.min(o, cl) - rnd() * hl * 0.5 * vr;
        const x = c.ix(i0 + j), upb = cl >= o;
        if (opt(d, 'wickOn')) g.seg({ x, y: c.py(hi) }, { x, y: c.py(lo) }, { color: opt(d, 'wickCol'), width: 1, dash: [] });
        g.area([{ x: x - bw, y: c.py(o) }, { x: x + bw, y: c.py(o) }, { x: x + bw, y: c.py(cl) }, { x: x - bw, y: c.py(cl) }], rgba(opt(d, upb ? 'upCol' : 'dnCol'), al),
          opt(d, 'bordersOn') ? { stroke: true, color: opt(d, upb ? 'upBorder' : 'dnBorder'), width: 1, dash: [] } : {});
        prev = cl;
      }
    },
  },
  sector: {
    name: 'Sektor', cat: 'proyeksi', n: 3, icon: 'M4 20L12 4A16 16 0 0 1 20 20Z', tabs: ['corak', 'visibilitas'],
    defOpt: { fill1: '#bbd9fb', fill2: '#e1bee7', fillAlpha: 0.6 },
    ui: [['oc2', 'fill1', 'fill2', 'Latar'], ['line', 'Batas']],
    build(g, [a, b, c3], d) {
      if (!c3) return g.seg(a, b);
      const R = Math.hypot(b.x - a.x, b.y - a.y);
      let t0 = Math.atan2(b.y - a.y, b.x - a.x), t1 = Math.atan2(c3.y - a.y, c3.x - a.x), sp = t1 - t0;
      while (sp > Math.PI) sp -= 2 * Math.PI; while (sp < -Math.PI) sp += 2 * Math.PI;
      const N = 24, c1 = hexRgb(opt(d, 'fill1')), c2 = hexRgb(opt(d, 'fill2')), al = opt(d, 'fillAlpha');
      for (let k = 0; k < N; k++) {
        const u = k / N, v = (k + 1) / N, m = (k + 0.5) / N;
        const col = `rgba(${c1.map((x, j) => Math.round(x + (c2[j] - x) * m)).join(',')},${al})`;
        g.area([a, { x: a.x + R * Math.cos(t0 + sp * u), y: a.y + R * Math.sin(t0 + sp * u) }, { x: a.x + R * Math.cos(t0 + sp * v), y: a.y + R * Math.sin(t0 + sp * v) }], col);
      }
      g.poly([a, ...ellPts(a, R, R, t0, t0 + sp, 48), a]);
    },
  },
  avwap: {
    name: 'VWAP Terjangkar', cat: 'proyeksi', n: 1, icon: 'M3 18C8 16 10 8 14 9S19 6 21 5 M3 18m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', tabs: ['input', 'corak', 'visibilitas'],
    defOpt: { bandMode: 'std', b1On: true, b1: 1, b2On: false, b2: 2, b3On: false, b3: 3, src: 'hlc3', vwapCol: '#2962ff', lo1On: true, lo1: '#4caf50', up1On: true, up1: '#4caf50', bg1On: true, bg1: '#4caf50',
      lo2On: true, lo2: '#808000', up2On: true, up2: '#808000', lo3On: true, lo3: '#00897b', up3On: true, up3: '#00897b', priceLabel: true },
    inputUi: [['sec', 'PENGATURAN PITA'], ['selO', 'bandMode', 'Mode Perhitungan Pita', [['std', 'Standar Deviasi'], ['pct', 'Persentase']]], ['bandRow', 1], ['bandRow', 2], ['bandRow', 3],
      ['selO', 'src', 'Sumber', [['hlc3', '(H + L + C)/3'], ['hl2', '(H + L)/2'], ['ohlc4', '(O + H + L + C)/4'], ['close', 'Penutupan'], ['open', 'Pembukaan'], ['high', 'Tertinggi'], ['low', 'Terendah']]]],
    ui: [['oc', 'vwapCol', 'VWAP'], ['oc', 'lo1', 'Pita Bawah', 'lo1On'], ['oc', 'up1', 'Pita Atas', 'up1On'], ['oc', 'bg1', 'Latar belakang #1', 'bg1On'], ['oc', 'lo2', 'Pita bawah #2', 'lo2On'], ['oc', 'up2', 'Pita atas #2', 'up2On'],
      ['oc', 'lo3', 'Pita bawah #3', 'lo3On'], ['oc', 'up3', 'Pita atas #3', 'up3On'], ['chk', 'priceLabel', 'Label Harga']],
    build(g, [a], d, c) {
      const bars = c.bars(a.i, c.lastIndex());
      if (bars.length < 2) return g.seg(a, { x: a.x + 1, y: a.y });
      const srcF = { hlc3: k => (k.h + k.l + k.c) / 3, hl2: k => (k.h + k.l) / 2, ohlc4: k => (k.o + k.h + k.l + k.c) / 4, close: k => k.c, open: k => k.o, high: k => k.h, low: k => k.l }[opt(d, 'src')] || (k => (k.h + k.l + k.c) / 3);
      let pv = 0, vol = 0, pv2 = 0;
      const rows = bars.map(k => { const tp = srcF(k), w = k.v || 1; pv += tp * w; vol += w; pv2 += tp * tp * w; const m = pv / vol; return { x: c.ix(k.i), m, sd: Math.sqrt(Math.max(0, pv2 / vol - m * m)) }; });
      const pctM = opt(d, 'bandMode') === 'pct';
      const band = (k, s) => rows.map(r => ({ x: r.x, y: c.py(r.m + s * (pctM ? r.m * k / 100 : r.sd * k)) }));
      for (const n of [3, 2, 1]) {
        if (!opt(d, `b${n}On`)) continue;
        const k = opt(d, `b${n}`), lo = band(k, -1), up = band(k, 1);
        if (n === 1 && opt(d, 'bg1On')) g.area([...up, ...lo.slice().reverse()], rgba(opt(d, 'bg1'), 0.08));
        if (opt(d, `lo${n}On`)) g.poly(lo, { color: opt(d, `lo${n}`), width: 1 });
        if (opt(d, `up${n}On`)) g.poly(up, { color: opt(d, `up${n}`), width: 1 });
      }
      const mid2 = rows.map(r => ({ x: r.x, y: c.py(r.m) }));
      g.poly(mid2, { color: opt(d, 'vwapCol') });
      const l = rows[rows.length - 1];
      if (opt(d, 'priceLabel')) g.text(l.x + 6, c.py(l.m), c.fmt(l.m), { color: '#fff', bg: opt(d, 'vwapCol'), font: '11px system-ui', dash: [] });
    },
  },
  volprofile: {
    name: 'Profil Volume Rentang Tetap', dlgName: 'FRVP', cat: 'proyeksi', n: 2, icon: 'M3 3V21 M3 5H10 M3 8H15 M3 11H21 M3 14H13 M3 17H8 M3 20H5', tabs: ['input', 'corak', 'koordinat', 'visibilitas'],
    defOpt: { ...VP_DEF, place: 'left' }, inputUi: [...VP_INPUT, ['chk', 'extendRight', 'Perpanjang Kanan']], ui: VP_UI,
    build(g, [a, b], d, c) {
      if (!b) return;
      const i0 = Math.round(Math.min(a.i, b.i)), i1 = Math.round(Math.max(a.i, b.i));
      volProfile(g, c, d, i0, i1, c.ix(i0), c.ix(i1));
    },
  },
  anchoredvp: {
    name: 'Profil Volume Terjangkar', dlgName: 'AVP', cat: 'proyeksi', n: 1, icon: 'M21 3V21 M21 5H14 M21 8H9 M21 11H3 M21 14H11 M21 17H16 M21 20H19 M5 18m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', tabs: ['input', 'corak', 'koordinat', 'visibilitas'],
    defOpt: { ...VP_DEF, place: 'right', axisLabels: true }, inputUi: VP_INPUT, ui: [...VP_UI, ['chk', 'axisLabels', 'Label pada skala harga']],
    build(g, [a], d, c) {
      const i0 = Math.round(a.i), i1 = c.lastIndex();
      g.hline(a.y, -1e5, 1e5, { color: '#131722', width: 1, dash: [] });
      if (i1 > i0) volProfile(g, c, d, i0, i1, a.x, c.plot.w);
    },
  },
  pricerange: {
    name: 'Rentang Harga', cat: 'proyeksi', n: 2, icon: I.prange, tabs: ['corak', 'teks', 'koordinat', 'visibilitas'], ui: RANGE_UI(false), statItems: RANGE_STATS.price, statDef: ['price', 'pct', 'ticks'], defOpt: { labelColor: '#131722', fontSize: 12, borderOn: false },
    build: rangeTool(true, false),
  },
  daterange: {
    name: 'Rentang Tanggal', cat: 'proyeksi', n: 2, icon: I.drange, tabs: ['corak', 'teks', 'koordinat', 'visibilitas'], ui: RANGE_UI(false), statItems: RANGE_STATS.date, statDef: ['bars', 'time', 'vol'], defOpt: { labelColor: '#131722', fontSize: 12, borderOn: false },
    build: rangeTool(false, true),
  },
  dateprice: {
    name: 'Rentang Tanggal dan Harga', cat: 'proyeksi', n: 2, icon: I.dprange, tabs: ['corak', 'teks', 'koordinat', 'visibilitas'], ui: RANGE_UI(true), statItems: RANGE_STATS.both, statDef: ['price', 'pct', 'ticks', 'bars', 'time', 'vol'], defOpt: { labelColor: '#131722', fontSize: 12, borderOn: false },
    build: rangeTool(true, true),
  },

  // ===================== BENTUK-BENTUK GEOMETRIS (urutan seperti TradingView) =====================
  brush: {
    name: 'Kuas', cat: 'bentuk', n: 0, freehand: true, icon: 'M3 21c3 0 4-2 4-4s2-3 4-1-1 5-8 5Z M11 15L20 4', tabs: ['corak', 'visibilitas'],
    defOpt: { fillOn: false }, ui: [['lineEnds', 'Garis'], ['fillC']],
    build: (g, P, d) => { if (P.length > 2 && fillOnOf(d)) g.area(P, fillOf(d, 0.2)); g.poly(P); lineEnds(g, P, d); },
  },
  highlighter: {
    name: 'Penanda', cat: 'bentuk', n: 0, freehand: true, icon: 'M4 20H12 M7 16L15 4L20 8L12 20Z', tabs: ['corak', 'visibilitas'],
    defStyle: { color: '#f7525f', width: 2, dash: [] }, defOpt: { hlWidth: 20 },
    ui: [['color', 'Garis'], ['selO', 'hlWidth', 'Ketebalan', [5, 10, 15, 20, 25, 30, 40, 50].map(v => [v, v + 'px'])]],
    build: (g, P, d) => g.poly(P, { width: +opt(d, 'hlWidth'), color: rgba(d.style.color, 0.35), dash: [] }),
  },
  arrowmarker: {
    name: 'Penanda Panah', cat: 'bentuk', n: 2, tabs: ['corak', 'teks', 'koordinat', 'visibilitas'], icon: 'M4 20L15 9 M10 6H18V14Z', ui: [['color', 'Warna']],
    build(g, [a, b], d) {
      if (!b) return;
      const dv = dir(a, b); if (!dv) return;
      const L = Math.hypot(b.x - a.x, b.y - a.y), nx = -dv.y, ny = dv.x;
      const head = Math.min(L * 0.45, 40), hw = Math.max(8, head * 0.55), sw = hw * 0.4, tw = 1.5;
      const base = { x: b.x - dv.x * head, y: b.y - dv.y * head };
      const P = (p, k) => ({ x: p.x + nx * k, y: p.y + ny * k });
      g.area([P(a, tw), P(base, sw), P(base, hw), b, P(base, -hw), P(base, -sw), P(a, -tw)], d.style.color);
    },
  },
  arrow: { name: 'Panah', cat: 'bentuk', n: 2, icon: I.arrow, line: true, defOpt: { rightEnd: 'arrow' }, build: lineTool },
  arrowup: {
    name: 'Tanda panah ke atas', cat: 'bentuk', n: 1, tabs: ['corak', 'teks', 'koordinat', 'visibilitas'], icon: 'M12 20V5 M6 11L12 5L18 11', ui: [['color', 'Panah']],
    defStyle: { color: '#089981', width: 2, dash: [] },
    build: (g, [a], d) => g.area([{ x: a.x, y: a.y }, { x: a.x + 11, y: a.y + 13 }, { x: a.x + 5, y: a.y + 13 }, { x: a.x + 5, y: a.y + 28 }, { x: a.x - 5, y: a.y + 28 }, { x: a.x - 5, y: a.y + 13 }, { x: a.x - 11, y: a.y + 13 }], d.style.color),
  },
  arrowdown: {
    name: 'Tanda panah ke bawah', cat: 'bentuk', n: 1, tabs: ['corak', 'teks', 'koordinat', 'visibilitas'], icon: 'M12 4V19 M6 13L12 19L18 13', ui: [['color', 'Panah']],
    defStyle: { color: '#f23645', width: 2, dash: [] },
    build: (g, [a], d) => g.area([{ x: a.x, y: a.y }, { x: a.x + 11, y: a.y - 13 }, { x: a.x + 5, y: a.y - 13 }, { x: a.x + 5, y: a.y - 28 }, { x: a.x - 5, y: a.y - 28 }, { x: a.x - 5, y: a.y - 13 }, { x: a.x - 11, y: a.y - 13 }], d.style.color),
  },
  rect: {
    name: 'Persegi', cat: 'bentuk', n: 2, tabs: ['corak', 'teks', 'koordinat', 'visibilitas'], icon: I.rect, defOpt: { midOn: false, midCol: '#9c27b0', midDash: [4, 4] },
    ui: [['extend'], ['line', 'Batas'], ['midLine'], ['fillC']],
    build(g, [a, b], d) {
      if (!b) return;
      const ext = opt(d, 'extend');
      const x0 = ext === 'left' || ext === 'both' ? -1e5 : Math.min(a.x, b.x), x1 = ext === 'right' || ext === 'both' ? 1e5 : Math.max(a.x, b.x);
      const pts = [{ x: x0, y: a.y }, { x: x1, y: a.y }, { x: x1, y: b.y }, { x: x0, y: b.y }];
      g.area(pts, fillOf(d, 0.15)).poly([...pts, pts[0]]);
      if (opt(d, 'midOn')) g.seg({ x: x0, y: (a.y + b.y) / 2 }, { x: x1, y: (a.y + b.y) / 2 }, { color: opt(d, 'midCol'), dash: opt(d, 'midDash'), width: 1 });
    },
  },
  rotrect: {
    name: 'Persegi Terputar', cat: 'bentuk', n: 3, tabs: ['corak', 'teks', 'koordinat', 'visibilitas'], icon: 'M3 12L12 3L21 12L12 21Z', ui: [['line', 'Batas'], ['fillC']],
    build(g, [a, b, c3], d) {
      if (!c3) return b && g.seg(a, b);
      const dv = dir(a, b); if (!dv) return;
      const nx = -dv.y, ny = dv.x, off = (c3.x - a.x) * nx + (c3.y - a.y) * ny;
      const pts = [a, b, { x: b.x + nx * off, y: b.y + ny * off }, { x: a.x + nx * off, y: a.y + ny * off }];
      g.area(pts, fillOf(d, 0.15)).poly([...pts, a]);
    },
  },
  path: {
    name: 'Jalur', cat: 'bentuk', n: Infinity, icon: 'M3 20L8 10L14 14L21 4 M18 4H21V7', tabs: ['corak', 'visibilitas'], defOpt: { rightEnd: 'arrow' },
    ui: [['lineEnds', 'Garis']],
    build: (g, P, d) => { g.poly(P); lineEnds(g, P, d); },
  },
  circle: {
    name: 'Lingkaran', cat: 'bentuk', n: 2, tabs: ['corak', 'teks', 'koordinat', 'visibilitas'], icon: 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0', ui: [['line', 'Batas'], ['fillC']],
    build: (g, [a, b], d) => b && g.circle(a, Math.hypot(b.x - a.x, b.y - a.y), { fill: fillOf(d, 0.15) }),
  },
  ellipse: {
    name: 'Elips', cat: 'bentuk', n: 2, icon: I.ellipse, tabs: ['corak', 'teks', 'visibilitas'], ui: [['line', 'Batas'], ['fillC']],
    build: (g, [a, b], d) => b && g.ellipse(mid(a, b), (b.x - a.x) / 2, (b.y - a.y) / 2, 0, { fill: fillOf(d, 0.15) }),
  },
  polyline: {
    name: 'Polyline', cat: 'bentuk', n: Infinity, icon: 'M3 18L8 6L16 9L21 19Z', tabs: ['corak', 'visibilitas'], ui: [['line', 'Batas'], ['fillC']],
    build: (g, P, d) => P.length > 2 ? g.area(P, fillOf(d, 0.12)).poly([...P, P[0]]) : g.poly(P),
  },
  triangle: {
    name: 'Segitiga', cat: 'bentuk', n: 3, icon: 'M12 3L22 20H2Z', tabs: ['corak', 'koordinat', 'visibilitas'], ui: [['line', 'Batas'], ['fillC']],
    build: (g, P, d) => P.length < 3 ? g.seg(P[0], P[1] || P[0]) : g.area(P, fillOf(d, 0.15)).poly([...P, P[0]]),
  },
  arcshape: {
    name: 'Busur', cat: 'bentuk', n: 3, icon: 'M3 18Q12 0 21 18', tabs: ['corak', 'visibilitas'], ui: [['line', 'Batas'], ['fillC']],
    build: (g, P, d) => P.length < 3 ? g.seg(P[0], P[1] || P[0]) : g.poly(quad(P[0], ctrlThrough(P[0], P[2], P[1]), P[2]), { fill: fillOf(d, 0.12), close: true }),
  },
  curve: {
    name: 'Kurva', cat: 'bentuk', n: 3, icon: 'M3 18Q8 2 21 12', tabs: ['corak', 'koordinat', 'visibilitas'], defOpt: { fillOn: false },
    ui: [['lineEnds', 'Garis'], ['extend'], ['fillC']],
    build(g, P, d) {
      if (P.length < 3) return g.seg(P[0], P[1] || P[0]);
      const pts = quad(P[0], P[2], P[1]);
      if (fillOnOf(d)) g.area(pts, fillOf(d, 0.15));
      g.poly(pts); curveExt(g, pts, d); lineEnds(g, pts, d);
    },
  },
  doublecurve: {
    name: 'Lengkungan ganda', cat: 'bentuk', n: 4, icon: 'M2 12C6 0 10 0 12 12S18 24 22 12', tabs: ['corak', 'koordinat', 'visibilitas'], defOpt: { fillOn: false },
    ui: [['lineEnds', 'Garis'], ['extend'], ['fillC']],
    build(g, P, d) {
      if (P.length < 4) return g.poly(P);
      const pts = cubic(P[0], P[2], P[3], P[1]);
      if (fillOnOf(d)) g.area(pts, fillOf(d, 0.15));
      g.poly(pts); curveExt(g, pts, d); lineEnds(g, pts, d);
    },
  },
  // ===================== ANOTASI (urutan seperti TradingView) =====================
  text: {
    name: 'Teks', cat: 'teks', n: 1, icon: I.text, ownText: true, editTab: 'teks', tabs: ['teks', 'visibilitas'], teksUi: UI_TXTBOX,
    defStyle: { color: '#2962ff', width: 2, dash: [] },
    build(g, [a], d) { textBox(g, d, a.x, a.y, { align: 'left', valign: 'top', hit: true }); },
  },
  anchoredtext: {
    name: 'Teks Terjangkar', cat: 'teks', n: 1, icon: 'M5 5H17 M11 5V17 M15 17L20 19L18 14', ownText: true, editTab: 'teks', tabs: ['teks', 'visibilitas'], teksUi: UI_TXTBOX,
    defStyle: { color: '#2962ff', width: 2, dash: [] },
    onCreate(d, c) { const P = c.toPx(d.points[0]); d.points = [{ fx: P.x / c.plot.w, fy: P.y / c.plot.h }]; },
    build(g, [a], d) { textBox(g, d, a.x, a.y, { align: 'left', valign: 'top', hit: true }); },
  },
  callout: {
    name: 'Catatan', cat: 'teks', n: 2, icon: 'M7 3H17V11H13L12 14L11 11H7Z M12 14V21', ownText: true, editTab: 'teks', tabs: ['corak', 'teks', 'koordinat', 'visibilitas'],
    defStyle: { color: '#131722', width: 1, dash: [] }, defOpt: { lblBgOn: true, lblBg: '#ffffff', lblBdOn: false, lblBd: '#787b86', lineCol: '#131722' },
    ui: [['oc', 'lblBg', 'Latar Belakang Label', 'lblBgOn'], ['oc', 'lblBd', 'Batas Label', 'lblBdOn'], ['oc', 'lineCol', 'Warna Garis']],
    build(g, [a, b], d) {
      if (!b) return;
      g.seg(a, b, { color: opt(d, 'lineCol'), width: 1, dash: [] }); g.circle(a, 3, { fill: opt(d, 'lineCol') });
      textBox(g, d, b.x, b.y, { align: 'center', valign: 'bottom', bg: opt(d, 'lblBgOn') && opt(d, 'lblBg'), border: opt(d, 'lblBdOn') && opt(d, 'lblBd'), hit: true });
    },
  },
  pricenote: {
    name: 'Catatan Harga', cat: 'teks', n: 2, icon: 'M3 20L14 9 M14 5H21V12H14Z', ownText: true, tabs: ['corak', 'teks', 'koordinat', 'visibilitas'], teksAlign: true,
    defOpt: { lblColor: '#ffffff', lblBgOn: true, lblBg: '#2962ff', lblBdOn: true, lblBd: '#2962ff', lineCol: '#2962ff', fontSize: 12 },
    ui: [['labelFont', 'Teks Label', 'lblColor'], ['oc', 'lblBg', 'Latar Belakang Label', 'lblBgOn'], ['oc', 'lblBd', 'Batas Label', 'lblBdOn'], ['oc', 'lineCol', 'Warna Garis']],
    build(g, [a, b], d, c) {
      if (!b) return;
      g.seg(a, b, { color: opt(d, 'lineCol'), width: 1, dash: [] }); g.circle(a, 3, { fill: opt(d, 'lineCol') });
      const r = textBox(g, d, b.x, b.y, { align: 'center', valign: 'bottom', lines: [c.fmt(a.p)], color: opt(d, 'lblColor'), font: labelFont(d), bg: opt(d, 'lblBgOn') && opt(d, 'lblBg'), border: opt(d, 'lblBdOn') && opt(d, 'lblBd'), hit: true });
      if (d.text) textBox(g, d, b.x, (d.textStyle?.valign === 'middle' ? r.y1 + 4 : r.y0 - 4), { align: 'center', valign: d.textStyle?.valign === 'middle' ? 'top' : 'bottom' });
    },
  },
  pin: {
    name: 'Pin', cat: 'teks', n: 1, icon: 'M12 21C7 15 5 12 5 9a7 7 0 0 1 14 0c0 3-2 6-7 12Z M12 9m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', ownText: true, editTab: 'teks', tabs: ['corak', 'teks', 'koordinat', 'visibilitas'],
    ui: [['color', 'Label']],
    build(g, [a], d, c) {
      const R = 9, cy = a.y - 22;
      g.area([a, { x: a.x - R * 0.8, y: cy + R * 0.6 }, ...ellPts({ x: a.x, y: cy }, R, R, Math.PI * 0.8, Math.PI * 2.2, 20), { x: a.x + R * 0.8, y: cy + R * 0.6 }], d.style.color, { hitFill: true });
      g.circle({ x: a.x, y: cy }, 3.5, { fill: '#ffffff', stroke: false });
      if (d.text && (c.selected || opt(d, 'alwaysText'))) textBox(g, d, a.x, cy - R - 6, { align: 'center', valign: 'bottom', bg: '#ffffff', border: '#d1d4dc' });
    },
  },
  table: {
    name: 'Tabel', cat: 'teks', n: 2, icon: 'M3 4H21V20H3Z M3 9H21 M3 14H21 M9 4V20 M15 4V20', tabs: ['corak', 'visibilitas'], ownText: true,
    defOpt: { tblBg: '#ffffff', tblBd: '#d1d4dc', tblText: '#131722', fontSize: 14, tblAlign: 'left', rows: 2, cols: 3, cells: '' },
    ui: [['oc', 'tblBg', 'Latar'], ['oc', 'tblBd', 'Batas'], ['textRow', 'Teks', 'tblText'], ['selO', 'tblAlign', 'Perataan teks', [['left', 'Kiri'], ['center', 'Tengah'], ['right', 'Kanan']]],
      ['numO', 'rows', 'Baris'], ['numO', 'cols', 'Kolom'], ['areaO', 'cells', 'Isi sel (kolom dipisah |, baris per baris)']],
    build(g, [a, b], d) {
      if (!b) return;
      const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
      const R = Math.max(1, Math.min(30, Math.round(opt(d, 'rows')))), C = Math.max(1, Math.min(12, Math.round(opt(d, 'cols'))));
      const rect = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
      g.area(rect, opt(d, 'tblBg'), { hitFill: true });
      const bd = { color: opt(d, 'tblBd'), width: 1, dash: [] };
      g.poly([...rect, rect[0]], bd);
      for (let r = 1; r < R; r++) g.seg({ x: x0, y: y0 + (y1 - y0) * r / R }, { x: x1, y: y0 + (y1 - y0) * r / R }, bd);
      for (let k = 1; k < C; k++) g.seg({ x: x0 + (x1 - x0) * k / C, y: y0 }, { x: x0 + (x1 - x0) * k / C, y: y1 }, bd);
      const rows = String(opt(d, 'cells') || '').split('\n'), al = opt(d, 'tblAlign'), cw = (x1 - x0) / C, rh = (y1 - y0) / R;
      for (let r = 0; r < R; r++) {
        const cells = (rows[r] || '').split('|');
        for (let k = 0; k < C; k++) {
          const t = (cells[k] || '').trim(); if (!t) continue;
          const cx = x0 + cw * k + (al === 'left' ? 6 : al === 'center' ? cw / 2 : cw - 6);
          g.text(cx, y0 + rh * (r + 0.5), t, { align: al, color: opt(d, 'tblText'), font: `${opt(d, 'fontSize')}px system-ui`, dash: [] });
        }
      }
    },
  },
  labelbubble: {
    name: 'Label', cat: 'teks', n: 2, icon: 'M4 4H20V15H10L6 20V15H4Z', ownText: true, editTab: 'teks', tabs: ['teks', 'koordinat', 'visibilitas'], teksUi: UI_TXTBOX,
    defStyle: { color: '#ffffff', width: 1, dash: [] }, defOpt: { bgOn: true, bg: '#00bcd4', bdOn: true, bd: '#00897b' },
    build(g, [a, b], d) {
      if (!b) return;
      const r = textBox(g, d, b.x, b.y, { align: 'center', valign: 'middle', bg: opt(d, 'bgOn') && opt(d, 'bg'), border: opt(d, 'bdOn') && opt(d, 'bd'), pad: 10, hit: true, measure: true });
      const cx = Math.max(r.x0 + 8, Math.min(r.x1 - 8, (r.x0 + r.x1) / 2)), edgeY = a.y > r.y1 ? r.y1 : r.y0, w = Math.min(10, (r.x1 - r.x0) / 4);
      if (a.y > r.y1 || a.y < r.y0) g.area([{ x: cx - w, y: edgeY }, a, { x: cx + w, y: edgeY }], opt(d, 'bgOn') ? opt(d, 'bg') : 'rgba(0,0,0,0)', { stroke: !!opt(d, 'bdOn'), color: opt(d, 'bd'), width: 1, dash: [] });
      textBox(g, d, b.x, b.y, { align: 'center', valign: 'middle', pad: 10 });
    },
  },
  note: {
    name: 'Komentar', cat: 'teks', n: 1, icon: 'M4 4H20V16H9L4 20Z', ownText: true, editTab: 'teks', tabs: ['teks', 'koordinat', 'visibilitas'],
    defStyle: { color: '#ffffff', width: 1, dash: [] }, defOpt: { bg: '#2962ff', bd: '#2962ff', fontSize: 16 },
    teksUi: [['oc', 'bg', 'Latar'], ['oc', 'bd', 'Batas']], teksNoBI: true,
    build(g, [a], d) {
      const r = textBox(g, d, a.x, a.y - 4, { align: 'left', valign: 'bottom', bg: opt(d, 'bg'), border: opt(d, 'bd'), pad: 10, hit: true, dx: 0 });
      g.area([a, { x: a.x, y: r.y1 }, { x: a.x + 12, y: r.y1 }], opt(d, 'bg'), { stroke: false });
      textBox(g, d, a.x, a.y - 4, { align: 'left', valign: 'bottom', pad: 10 });
    },
  },
  pricelabel: {
    name: 'Label Harga', cat: 'teks', n: 1, icon: 'M3 8H15L21 12L15 16H3Z', ownText: true, tabs: ['corak', 'koordinat', 'visibilitas'],
    defOpt: { lblColor: '#ffffff', bg: '#2962ff', bd: '#2962ff', fontSize: 14 },
    ui: [['textRow', 'Teks', 'lblColor'], ['oc', 'bg', 'Latar'], ['oc', 'bd', 'Batas']],
    build(g, [a], d, c) {
      const r = textBox(g, d, a.x + 8, a.y - 10, { align: 'left', valign: 'bottom', lines: [c.fmt(a.p)], color: opt(d, 'lblColor'), font: `${opt(d, 'fontSize')}px system-ui`, bg: opt(d, 'bg'), border: opt(d, 'bd'), pad: 8, hit: true });
      g.area([a, { x: r.x0, y: r.y1 - 10 }, { x: r.x0 + 12, y: r.y1 }], opt(d, 'bg'), { stroke: false });
    },
  },
  signpost: {
    name: 'Signpost', cat: 'teks', n: 1, icon: 'M12 21V9 M12 6m-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0', ownText: true, editTab: 'teks', tabs: ['corak', 'teks', 'koordinat', 'visibilitas'],
    defOpt: { emojiOn: true, emoji: '🙂', pinCol: '#2962ff' }, ui: [['emojiPin']],
    build(g, [a], d) {
      const top = a.y - 46, R = 13;
      g.seg(a, { x: a.x, y: top + R }, { color: opt(d, 'pinCol'), width: 1, dash: [3, 3] });
      g.circle({ x: a.x, y: top }, R, { fill: opt(d, 'pinCol'), color: opt(d, 'pinCol'), hitFill: true });
      if (opt(d, 'emojiOn')) g.text(a.x, top + 1, opt(d, 'emoji'), { align: 'center', font: '15px system-ui', dash: [] });
      if (d.text) textBox(g, d, a.x, top - R - 4, { align: 'center', valign: 'bottom', bg: '#ffffff', border: '#d1d4dc' });
    },
  },
  flag: {
    name: 'Tanda Bendera', cat: 'teks', n: 1, icon: 'M5 21V3 M5 4H18L15 8L18 12H5', tabs: ['corak', 'koordinat', 'visibilitas'], ui: [['color', 'Bendera']],
    build(g, [a], d) {
      g.seg(a, { x: a.x, y: a.y - 30 }, { width: 2, dash: [] });
      g.area([{ x: a.x, y: a.y - 30 }, { x: a.x + 22, y: a.y - 30 }, { x: a.x + 16, y: a.y - 24 }, { x: a.x + 22, y: a.y - 18 }, { x: a.x, y: a.y - 18 }], d.style.color);
    },
  },
  image: {
    name: 'Gambar', cat: 'teks', n: 2, icon: 'M3 4H21V20H3Z M3 16L9 10L14 15L17 12L21 16 M16 8m-1.5 0a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0', editTab: 'corak', tabs: ['corak'],
    defOpt: { img: '', imgAlpha: 1 }, ui: [['imgPick'], ['rangeO', 'imgAlpha', 'Transparansi']],
    build(g, [a, b], d) {
      if (!b) return;
      const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
      if (opt(d, 'img')) g.img(x0, y0, w, h, opt(d, 'img'), { alpha: opt(d, 'imgAlpha') });
      else { const r = [{ x: x0, y: y0 }, { x: x0 + w, y: y0 }, { x: x0 + w, y: y0 + h }, { x: x0, y: y0 + h }]; g.area(r, 'rgba(120,123,134,.12)', { hitFill: true }).poly([...r, r[0]], { dash: [4, 4], width: 1 }); g.text(x0 + w / 2, y0 + h / 2, 'Pilih gambar', { align: 'center', font: '12px system-ui', dash: [] }); }
    },
  },
  post: {
    name: 'Post', cat: 'teks', n: 1, icon: 'M5 4L19 20 M19 4L5 20', editTab: 'corak', tabs: ['corak'], defOpt: { link: '' }, ui: [['linkIn', 'Masukkan tautan ke postingan X']],
    build: (g, [a], d) => linkCard(g, a, d, '𝕏', 'Post'),
  },
  idea: {
    name: 'Ide', cat: 'teks', n: 1, icon: 'M9 18H15 M10 21H14 M12 3a6 6 0 0 0-4 10.5V16h8v-2.5A6 6 0 0 0 12 3Z', editTab: 'corak', tabs: ['corak'], defOpt: { link: '' }, ui: [['linkIn', 'Masukkan tautan ke dalam ide']],
    build: (g, [a], d) => linkCard(g, a, d, '💡', 'Ide'),
  },
  // ===================== VISUAL =====================
  emoji: {
    name: 'Emoji', cat: 'visual', n: 1, picker: 'emoji', icon: 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0 M8 14s1.5 2 4 2 4-2 4-2 M9 9h.01 M15 9h.01', tabs: ['corak', 'koordinat', 'visibilitas'],
    defOpt: { glyph: '🙂', vsize: 40 }, ui: [['selO', 'vsize', 'Ukuran', VIS_SIZES], ['pickAgain', 'emoji']],
    build(g, [a], d) { const s = +opt(d, 'vsize'); glyphBox(g, a, s); g.text(a.x, a.y + s * 0.05, opt(d, 'glyph'), { align: 'center', font: `${s}px system-ui`, dash: [] }); },
  },
  sticker: {
    name: 'Stiker', cat: 'visual', n: 1, picker: 'sticker', icon: 'M5 3H15L21 9V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z M15 3V9H21', tabs: ['corak', 'koordinat', 'visibilitas'],
    defOpt: { glyph: '🚀 TO THE MOON|#2962ff', vsize: 20 }, ui: [['selO', 'vsize', 'Ukuran', VIS_SIZES], ['pickAgain', 'sticker']],
    build(g, [a], d) {
      const [txt, col] = String(opt(d, 'glyph')).split('|'), s = +opt(d, 'vsize');
      const w = [...txt].length * s * 0.78 + s * 1.6, h = s * 1.8;
      const r = [{ x: a.x - w / 2, y: a.y - h / 2 }, { x: a.x + w / 2, y: a.y - h / 2 }, { x: a.x + w / 2, y: a.y + h / 2 }, { x: a.x - w / 2, y: a.y + h / 2 }];
      g.area(r, col || '#2962ff').poly([...r, r[0]], { color: '#ffffff', width: Math.max(2, s / 8), dash: [] });
      g.text(a.x, a.y + 1, txt, { align: 'center', color: '#ffffff', font: `bold ${s}px system-ui`, dash: [] });
    },
  },
  iconmark: {
    name: 'Ikon', cat: 'visual', n: 1, picker: 'icon', icon: 'M12 21s-7-4.5-9-9.5C1.5 7.5 4 4 7.5 4c2 0 3.5 1 4.5 2.5C13 5 14.5 4 16.5 4 20 4 22.5 7.5 21 11.5 19 16.5 12 21 12 21Z', tabs: ['corak', 'koordinat', 'visibilitas'],
    defStyle: { color: '#131722', width: 2, dash: [] }, defOpt: { glyph: 'fa:s:star', vsize: 36 }, ui: [['color', 'Warna'], ['selO', 'vsize', 'Ukuran', VIS_SIZES], ['pickAgain', 'icon']],
    build(g, [a], d) {
      const s = +opt(d, 'vsize'), gl = String(opt(d, 'glyph'));
      glyphBox(g, a, s);
      const fa = gl.startsWith('fa:') && FA[gl.slice(3)];
      if (fa) g.path(a.x, a.y, s, fa[0], fa[1], fa[2], { color: d.style.color });
      else g.text(a.x, a.y + s * 0.05, gl + '\uFE0E', { align: 'center', color: d.style.color, font: `${s}px system-ui`, dash: [] });
    },
  },
};

function quad(a, c, b, n = 32) {
  const out = [];
  for (let k = 0; k <= n; k++) { const t = k / n, u = 1 - t; out.push({ x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y }); }
  return out;
}
function cubic(a, c1, c2, b, n = 48) {
  const out = [];
  for (let k = 0; k <= n; k++) { const t = k / n, u = 1 - t; out.push({ x: u ** 3 * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t ** 3 * b.x, y: u ** 3 * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t ** 3 * b.y }); }
  return out;
}
// titik kontrol agar kurva kuadrat melewati titik m di t=0.5
function ctrlThrough(a, b, m) { return { x: 2 * m.x - (a.x + b.x) / 2, y: 2 * m.y - (a.y + b.y) / 2 }; }

// ---------- Alat garis generik (Garis Tren, Sinar, Garis Info, Perpanjangan, Panah) ----------
export const opt = (d, k) => d.opt?.[k] ?? TOOLS[d.tool].defOpt?.[k] ?? OPT_DEF[k];
const OPT_DEF = { bgOn: false, bg: '#bbd9fb', bdOn: false, bd: '#9598a1', wrap: false, alwaysText: false, labelBgOn: true, labelBg: '#ffffff', borderCol: '#2962ff', textColor: '#ffffff', labelColor: '#ffffff', labelBold: false, labelItalic: false, waveOn: true, degree: 'Menengah', trendOn: true, trendColor: '#787b86', trendDash: [4, 4], showPrices: true, showLevels: true, levelFmt: 'value', labelH: 'left', labelV: 'middle', fontSize: 12, reverse: false, ccw: false, gridOn: true, gridColor: '#787b86', labelLeft: true, labelRight: true, labelTop: true, labelBottom: true, labelOn: true, fullCircle: false, rangeOn: false, rangeBold: false, rangeItalic: false, timeLabel: false, extendLines: false, medianColor: '#f23645', oneColor: false, fillAlpha: 0.2, extend: 'none', leftEnd: 'normal', rightEnd: 'normal', middle: false, priceLabels: false, stats: 'hidden', statsPos: 'right', alwaysStats: false };
function lineTool(g, P, d, c) {
  const [a, b] = P;
  if (!b) return;
  const ext = opt(d, 'extend'), dv = dir(a, b);
  let s = a, e = b;
  if (dv && (ext === 'left' || ext === 'both')) s = { x: a.x - dv.x * 1e5, y: a.y - dv.y * 1e5 };
  if (dv && (ext === 'right' || ext === 'both')) e = { x: b.x + dv.x * 1e5, y: b.y + dv.y * 1e5 };
  g.seg(s, e);
  const ah = 8 + d.style.width * 2;
  if (opt(d, 'rightEnd') === 'arrow') g.arrowHead(a, b, ah, { dash: [] });
  if (opt(d, 'leftEnd') === 'arrow') g.arrowHead(b, a, ah, { dash: [] });
  if (opt(d, 'middle')) g.circle(mid(a, b), 3 + d.style.width, { fill: d.style.color });
  if (opt(d, 'priceLabels')) {
    g.text(a.x, a.y + (a.y >= b.y ? 12 : -12), c.fmt(a.p), { align: 'center', color: '#fff', bg: d.style.color, font: '11px system-ui' });
    g.text(b.x, b.y + (b.y > a.y ? 12 : -12), c.fmt(b.p), { align: 'center', color: '#fff', bg: d.style.color, font: '11px system-ui' });
  }
  const st = statSet(d);
  if (st.size && (opt(d, 'alwaysStats') || c.selected)) {
    const dp = b.p - a.p, bars = Math.round(b.i - a.i);
    const ang = (Math.atan2(a.y - b.y, b.x - a.x) * 180) / Math.PI;
    const l1 = [], l2 = [], l3 = [];
    if (st.has('price')) l1.push(c.fmt(dp));
    if (st.has('pct')) l1.push(`(${pct(a.p, b.p).toFixed(2)}%)`);
    if (st.has('pips')) l1.push(`${(dp / c.pip).toFixed(1)} pip`);
    if (st.has('bars')) l2.push(`${bars} bar`);
    if (st.has('time')) l2.push(c.dur(bars));
    if (st.has('dist')) l3.push(`Jarak: ${Math.round(Math.hypot(b.x - a.x, b.y - a.y))} px`);
    if (st.has('angle')) l3.push(`∠ ${ang.toFixed(1)}°`);
    const lines = [l1.join(' '), l2.join(', '), l3.join('  ')].filter(Boolean);
    const pos = opt(d, 'statsPos'), anchor = pos === 'left' ? a : pos === 'center' ? mid(a, b) : b;
    const al = pos === 'left' ? 'right' : pos === 'center' ? 'center' : 'left', dx = pos === 'left' ? -12 : pos === 'center' ? 0 : 12;
    lines.forEach((t, k) => g.text(anchor.x + dx, anchor.y + (k - (lines.length - 1) / 2) * 20, t, { align: al, bg: 'rgba(30,34,45,.88)', color: '#fff', font: '11px system-ui' }));
  }
}

function posConstrain(pts) {
  if (pts[2]) pts[2].t = pts[0].t;
}
function position(side) {
  return (g, [a, b, s], d, c) => {
    if (!b) return g.seg(a, { x: a.x + 60, y: a.y });
    const x0 = a.x, x1 = Math.max(b.x, a.x + 40), tgt = b.y;
    const stopP = s ? s.p : a.p - (b.p - a.p), stop = c.py(stopP);
    g.area([{ x: x0, y: a.y }, { x: x1, y: a.y }, { x: x1, y: tgt }, { x: x0, y: tgt }], rgba(opt(d, 'tgtFill'), 0.22));
    g.area([{ x: x0, y: a.y }, { x: x1, y: a.y }, { x: x1, y: stop }, { x: x0, y: stop }], rgba(opt(d, 'stopFill'), 0.22));
    g.seg({ x: x0, y: a.y }, { x: x1, y: a.y });
    // perhitungan: ukuran akun × risiko → kuantitas, jumlah TP/SL, rasio risk/reward, PnL terbuka
    const tick = c.tick, lot = opt(d, 'lot') || 1, acct = opt(d, 'acct');
    const riskAmt = opt(d, 'riskUnit') === 'pct' ? acct * opt(d, 'risk') / 100 : opt(d, 'risk');
    const slDist = Math.abs(a.p - stopP), tpDist = Math.abs(b.p - a.p);
    let qty = slDist ? riskAmt / (slDist * lot) : 0;
    const prec = opt(d, 'qtyPrec');
    qty = prec === 'default' || prec === '0' ? Math.floor(qty) : Math.floor(qty * 10 ** +prec) / 10 ** +prec;
    const tpAmt = qty * lot * tpDist, slAmt = qty * lot * slDist, rr = slDist ? tpDist / slDist : Infinity;
    const last = c.bars(c.lastIndex(), c.lastIndex())[0];
    const pnl = last ? (last.c - a.p) * side * qty * lot : 0;
    const st = statSet(d), cmp = opt(d, 'compact'), font = `${opt(d, 'fontSize')}px system-ui`, fg = opt(d, 'textColor');
    const xm = (x0 + x1) / 2;
    if (opt(d, 'priceLabels')) [[a.y, a.p, d.style.color], [tgt, b.p, opt(d, 'tgtFill')], [stop, stopP, opt(d, 'stopFill')]].forEach(([y, p, col]) =>
      g.text(x1 + 4, y, c.fmt(p), { color: '#fff', bg: col, font: '10px system-ui', dash: [] }));
    if (!(opt(d, 'alwaysStats') || c.selected)) return;
    const lbl = (name, dist, p, amt) => {
      const parts = [];
      if (st.has('ticks') && !cmp) parts.push(fmtThou(dist / tick));
      if (st.has('pct')) parts.push(`(${fmtThou(Math.abs(pct(a.p, p)), 3)}%)`);
      if (st.has('pips') && !cmp) parts.push(fmtThou(dist / tick / 10, 1));
      let t = `${name}: ${parts.join(' ')}`;
      if (st.has('amount')) t += `${parts.length ? ',' : ''} Jumlah: ${fmtThou(amt, 2)}`;
      return t;
    };
    g.text(xm, tgt + (tgt < a.y ? -11 : 11), lbl('Target', tpDist, b.p, tpAmt), { align: 'center', color: fg, bg: opt(d, 'tgtFill'), font, dash: [] });
    g.text(xm, stop + (stop > a.y ? 11 : -11), lbl('Stop', slDist, stopP, slAmt), { align: 'center', color: fg, bg: opt(d, 'stopFill'), font, dash: [] });
    const m1 = [], m2 = [];
    if (st.has('pnl') && !cmp) m1.push(`Pembukaan PnL: ${fmtThou(pnl, 2)}`);
    if (st.has('qty')) m1.push(`Kuantitas: ${fmtThou(qty, prec === 'default' ? 0 : +prec)}`);
    if (st.has('rr')) m2.push(`Rasio risk/reward: ${isFinite(rr) ? +rr.toFixed(2) : '∞'}`);
    const mid2 = [m1.join(', '), m2.join('')].filter(Boolean);
    mid2.forEach((t, k) => g.text(xm, a.y + (tgt < a.y ? 1 : -1) * 0 + (k - (mid2.length - 1) / 2) * (opt(d, 'fontSize') + 6), t, { align: 'center', color: fg, bg: pnl >= 0 ? opt(d, 'tgtFill') : opt(d, 'stopFill'), font, dash: [] }));
  };
}
function measureBox(g, a, b, c, price, time) {
  const up = b.p >= a.p;
  const col = up ? '#2962ff' : '#f23645';
  const fill = up ? 'rgba(41,98,255,.15)' : 'rgba(242,54,69,.15)';
  g.area([a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }], fill);
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  if (price) g.seg({ x: mx, y: a.y }, { x: mx, y: b.y }, { color: col }).arrowHead({ x: mx, y: a.y }, { x: mx, y: b.y }, 8, { color: col });
  if (time) g.seg({ x: a.x, y: my }, { x: b.x, y: my }, { color: col }).arrowHead({ x: a.x, y: my }, { x: b.x, y: my }, 8, { color: col });
  const bars = Math.round(b.i - a.i);
  const parts = [];
  if (price) parts.push(`${c.fmt(b.p - a.p)} (${pct(a.p, b.p).toFixed(2)}%)`);
  if (time) parts.push(`${bars} bar, ${c.dur(bars)}`);
  const ty = up ? Math.min(a.y, b.y) - 14 : Math.max(a.y, b.y) + 14;
  g.text(mx, ty, parts.join('  ·  '), { align: 'center', color: '#fff', bg: col, font: '11px system-ui' });
}
// Geometri pitchfork seperti TradingView:
//  Original: median dari A melewati tengah B–C
//  Schiff: titik awal median = (x A, tengah harga A–B)
//  Schiff Termodifikasi: titik awal median = tengah A–B
//  Di Dalam: arah median = dari tengah A–B ke C, median mulai di tengah B–C
export function pfOrigin(kind, a, b, c3) {
  if (kind === 'schiff') return { x: a.x, y: (a.y + b.y) / 2 };
  if (kind === 'mod' || kind === 'inside') return mid(a, b);
  return a;
}
function pitchfork(kind) {
  return (g, [a, b, c3], d) => {
    const one = opt(d, 'oneColor') ? (d.opt?.oneColorVal || d.style.color) : null;
    const medCol = one || opt(d, 'medianColor');
    if (!c3) return g.seg(a, b, { color: medCol });
    const o = pfOrigin(kind, a, b, c3);
    const m = mid(b, c3);
    const dv = kind === 'inside' ? dir(o, c3) : dir(o, m);
    if (!dv) return;
    const back = opt(d, 'extendLines');
    const far = p => ({ x: p.x + dv.x * 1e5, y: p.y + dv.y * 1e5 });
    const near = p => back ? { x: p.x - dv.x * 1e5, y: p.y - dv.y * 1e5 } : p;
    const h = { x: (c3.x - b.x) / 2, y: (c3.y - b.y) / 2 };
    const at = v => ({ x: m.x + h.x * v, y: m.y + h.y * v });
    const fa = d.style.fillOn === false ? 0 : opt(d, 'fillAlpha');
    const lv = levelsOf(d, PF_LV).filter(l => l.on).sort((x, y) => x.v - y.v);
    // latar antar level (kedua sisi median)
    if (fa > 0) {
      let prev = 0;
      for (const l of lv) {
        const col = rgba(one || l.color, fa);
        for (const s of [1, -1]) {
          const p0 = at(prev * s), p1 = at(l.v * s);
          g.area([near(p0), far(p0), far(p1), near(p1)], col);
        }
        prev = l.v;
      }
    }
    // garis bantu (warna median): A–B dan B–C, lalu garis awal median
    if (kind !== 'std') g.seg(a, b, { color: medCol });
    g.seg(b, c3, { color: medCol });
    if (kind === 'inside') {
      g.seg(o, c3, { color: medCol });
      g.seg(back ? near(m) : m, far(m), { color: medCol });
    } else g.seg(back ? near(o) : o, far(o), { color: medCol });
    for (const l of lv) for (const s of [1, -1]) { const p = at(l.v * s); g.seg(near(p), far(p), { color: one || l.color }); }
  };
}

export const ALL_IDS = Object.keys(TOOLS);
export { rgba };
