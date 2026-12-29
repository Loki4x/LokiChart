import { Chart, THEMES, DEFAULT_CS } from './chart.js';
import { TOOLS, CATEGORIES, UTILITIES, VISUAL } from './tools.js';
import { initDraggable } from './draggable.js';
import { SYMBOLS as SYMBOL_LIST } from './data/symbols.js';
import { FA, FA_CATS } from './faicons.js';
import { symIconHtml as renderSymIcon } from './symicons.js';
import { INDICATORS, defaultParams, indicatorLabel, technicalRating, setPineData } from './indicators.js';
import { ds, isNative, loadCreds, saveCreds, mtAccounts, metaapiAccounts } from './datasource.js';
import { bridgeUrl } from './data/bridge.js';
import { requireLogin, logout, auth, isAdmin, client as sbClient, callFn } from './auth.js';
import { notify, askNotifyPermission, shareImage, bgDispatch } from './native.js';
import { Overview, drawGauge } from './overview.js';
import { Explore, MenuPage } from './pages.js';
import { initDrawUI } from './drawui.js';
import { initSettings } from './settings.js';
import { initStudyUI } from './studyui.js';
import { initPaper } from './paper.js';
import { initPineUI } from './pineui.js';
import { tfMs, tfName, TF_GROUPS, ALL_TFS, parseTf } from './data/timeframes.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const uid = () => Math.random().toString(36).slice(2, 10);
const icon = d => `<svg class="i" viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const BROKERS = { oanda: 'OANDA', binance: 'Binance' };
// akun MetaTrader (MetaApi) tampil sebagai broker sendiri: 'mt_<id>' → nama akun
// simbol CFD (forex, logam, indeks, energi) juga ditawarkan untuk setiap akun MetaTrader; nama di broker dicari otomatis
function addMtSymbols() {
  SYMBOLS = SYMBOLS.filter(x => !x.broker.startsWith('mt_') || BROKERS[x.broker]);
  for (const b of Object.keys(BROKERS).filter(k => k.startsWith('mt_'))) {
    for (const x of SYMBOLS.filter(y => y.broker === 'oanda')) if (!symInfo(x.symbol, b)) SYMBOLS.push({ ...x, broker: b, code: null });
    for (const cs of state.customSymbols || []) if (cs.broker === b && !symInfo(cs.symbol, b)) SYMBOLS.push(cs);
  }
}
function syncMtBrokers(cloudList) {
  for (const k of Object.keys(BROKERS)) if (k.startsWith('mt_')) delete BROKERS[k];
  const list = cloudList || (ds.mode === 'cloud' ? [] : mtAccounts(loadCreds()).map(a => ({ id: a.id, name: a.label || a.name })));
  for (const a of list) BROKERS['mt_' + a.id] = a.name;
}
syncMtBrokers();
// interval: lihat data/timeframes.js (label = kode interval, mis. 45m, 4h, 1D, 1M)
const TF_SHORT = new Proxy({}, { get: (_, k) => String(k) });
const TFS = () => [...new Set([...state.tfFav, ...ALL_TFS, ...state.customTfs])].map(v => [v, tfName(v)]);
const TYPES = [['candles', 'Candle'], ['hollow', 'Candle kosong'], ['heikin', 'Heikin Ashi'], ['bars', 'Bar'], ['line', 'Garis'], ['area', 'Area']];
const IC = {
  cursor: 'M5 3L19 12L12 13.5L9 20Z', undo: 'M9 14L4 9L9 4 M4 9H15a5 5 0 0 1 0 10H11', redo: 'M15 14L20 9L15 4 M20 9H9a5 5 0 0 0 0 10H13',
  share: 'M12 15V3 M8 7L12 3L16 7 M5 12V20H19V12', full: 'M4 9V4H9 M15 4H20V9 M20 15V20H15 M9 20H4V15',
  close: 'M6 6L18 18 M18 6L6 18', back: 'M15 5L8 12L15 19', search: 'M10 10m-6.5 0a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0 -13 0 M20 20L15 15',
  all: 'M4 4h6v6h-6z M14 4h6v6h-6z M4 14h6v6h-6z M14 14h6v6h-6z', trash: 'M4 6H20 M9 6V3H15V6 M6 6L7 21H17L18 6',
  lock: 'M6 11H18V21H6Z M8 11V7a4 4 0 0 1 8 0', unlock: 'M6 11H18V21H6Z M8 11V7a4 4 0 0 1 7.5 -2',
  gear: 'M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0 M12 2V5 M12 19V22 M2 12H5 M19 12H22 M4.9 4.9L7 7 M17 17L19.1 19.1 M4.9 19.1L7 17 M17 7L19.1 4.9',
  pen: 'M4 20L4.5 16.5L16 5L19 8L7.5 19.5Z M14 7L17 10', ind: 'M3 17L9 11L13 15L21 7 M15 7H21V13',
  layout: 'M4 4H20V20H4Z M12 4V20 M4 12H20', bell: 'M12 13m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0 M12 9V13L14 15 M5 3L2 6 M19 3L22 6',
  candle: 'M8 3V7 M8 17V21 M6 7H10V17H6Z M16 6V9 M16 15V18 M14 9H18V15H14Z', replay: 'M11 18L3 12L11 6Z M21 18L13 12L21 6Z',
  layers: 'M12 3L22 8L12 13L2 8Z M2 12L12 17L22 12 M2 16L12 21L22 16', more: 'M5 12h.01 M12 12h.01 M19 12h.01',
  eye: 'M2 12C5 6 9 4 12 4S19 6 22 12C19 18 15 20 12 20S5 18 2 12Z M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
  eyeoff: 'M3 3L21 21 M10.6 10.6a3 3 0 0 0 4.2 4.2 M9.9 5.1A9.7 9.7 0 0 1 12 5c4 0 7.5 2.5 10 7a17 17 0 0 1 -3 4 M6.6 6.6C4.6 8 3.2 9.8 2 12c2.5 4.5 6 7 10 7c1.6 0 3.1 -.4 4.4 -1.1',
  play: 'M7 4L20 12L7 20Z', pause: 'M7 4V20 M17 4V20', step: 'M5 4L15 12L5 20Z M19 4V20', start: 'M12 3V21 M4 12H10',
  star: 'M12 3L14.8 8.8L21 9.6L16.5 14L17.6 20.2L12 17.2L6.4 20.2L7.5 14L3 9.6L9.2 8.8Z', tpl: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M17.5 14v7 M14 17.5h7',
  chart: 'M3 20V4 M3 20H21 M7 16L11 11L14 14L20 7', list: 'M8 6H20 M8 12H20 M8 18H20 M4 6h.01 M4 12h.01 M4 18h.01',
  compass: 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0 M15.5 8.5L13.5 13.5L8.5 15.5L10.5 10.5Z', menu: 'M4 6H20 M4 12H20 M4 18H20',
  save: 'M12 3V15 M7 10L12 15L17 10 M5 19H19', open: 'M3 7H10L12 9H21V19H3Z', plus: 'M12 5V19 M5 12H19', info: 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0 M12 11V16 M12 8h.01',
  gauge: 'M4 16a8 8 0 0 1 16 0 M12 16L16 10', help: 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0 M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5V14 M12 17h.01',
  code: 'M8 7L3 12L8 17 M16 7L21 12L16 17 M14 4L10 20',
  alarmBig: 'M12 13m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0 M12 9V13L14 15 M5 3L2 6 M19 3L22 6 M18 18h5 M20.5 15.5v5',
};

// ---------- State ----------
const saved = JSON.parse(localStorage.getItem('ac:state') || '{}');
const defStudies = () => [{ id: uid(), type: 'volume', params: defaultParams('volume') }];
const state = {
  layout: '1', active: 0, theme: 'light', page: 'chart',
  panes: [{ symbol: 'XAUUSD', broker: 'oanda', tf: '5m', chartType: 'candles', studies: defStudies() }],
  favorites: [],
  watchlist: [['XAUUSD', 'oanda'], ['XAGUSD', 'oanda'], ['EURUSD', 'oanda'], ['GBPUSD', 'oanda'], ['USDJPY', 'oanda'], ['GBPJPY', 'oanda'], ['AUDUSD', 'oanda'], ['US30', 'oanda'], ['NAS100', 'oanda'], ['BTCUSDT', 'binance']],
  tfFav: ['1m', '5m', '15m', '30m', '1h', '4h', '1D'], customTfs: [],
  magnet: 'off', panelTab: 'tren', styleDefaults: {}, extraDefaults: {}, templates: {}, recent: [],
  sync: { symbol: false, interval: false, crosshair: true, time: false }, cs: {}, indFav: [], indTemplates: [], layouts: [], rail: false, keepAwake: false,
  ...saved,
};
if (state.layout === '3') state.layout = '3l';
if (!state.favMigrated) {
  if (JSON.stringify(state.favorites) === JSON.stringify(['trendline', 'vline', 'fibret', 'fibcircles', 'gannbox', 'gannfan'])) state.favorites = [];
  state.favMigrated = true;
}
// sekali saja: simbol dari server yang sudah dihapus (Deriv, FOREX.com) dipindah ke OANDA; yang tidak ada di OANDA dibuang
if (!state.brokerCleanup) {
  const OANDA_OK = s => SYMBOL_LIST.some(x => x.symbol === s && x.oanda);
  const fix = ([sym, b]) => b === 'oanda' || b === 'binance' ? [sym, b] : OANDA_OK(sym) ? [sym, 'oanda'] : null;
  const seen = new Set();
  state.watchlist = state.watchlist.map(fix).filter(x => x && !seen.has(x.join('|')) && seen.add(x.join('|')));
  for (const p of state.panes) if (p.broker !== 'oanda' && p.broker !== 'binance') { if (OANDA_OK(p.symbol)) p.broker = 'oanda'; else { p.symbol = 'XAUUSD'; p.broker = 'oanda'; } }
  state.brokerCleanup = true;
}
if (saved.symbol) { state.panes[0] = { ...state.panes[0], symbol: saved.symbol, broker: saved.broker || 'oanda', tf: saved.tf || '5m' }; }
['symbol', 'broker', 'tf', 'chartType', 'indicators', 'ovOpen'].forEach(k => delete state[k]);
const save = () => localStorage.setItem('ac:state', JSON.stringify(state));
let clipDrawing = JSON.parse(localStorage.getItem('ac:clip') || 'null');
let SYMBOLS = [];
const symInfo = (s, b) => SYMBOLS.find(x => x.symbol === s && (!b || x.broker === b));
const LAYOUTS = { 1: ['1'], 2: ['2h', '2v'], 3: ['3c', '3r', '3l', '3t'], 4: ['4', '4c', '4r', '4l'], 6: ['6', '6v'], 8: ['8'] };
const LAYOUT_N = Object.fromEntries(Object.entries(LAYOUTS).flatMap(([n, ls]) => ls.map(l => [l, +n])));

function toast(msg, ms = 2200) {
  const el = $('#toast'); el.textContent = msg; el.classList.remove('hidden');
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(toast.t); clearTimeout(toast.h);
  toast.t = setTimeout(() => { el.classList.remove('show'); toast.h = setTimeout(() => el.classList.add('hidden'), 320); }, ms);
}
const fmtP = (v, dg) => v == null || !isFinite(v) ? '—' : Number(v).toLocaleString('id-ID', { minimumFractionDigits: dg, maximumFractionDigits: dg });
function symIconHtml(s) {
  return renderSymIcon(s, symInfo(s));
}

// =====================================================================
// Halaman
// =====================================================================
const TAB_ICONS = { watch: IC.list, chart: IC.chart, explore: IC.compass, menu: IC.menu };
document.querySelectorAll('#tabbar button').forEach(b => { b.querySelector('span').innerHTML = icon(TAB_ICONS[b.dataset.page]); });
$('#tabbar').onclick = e => { const b = e.target.closest('[data-page]'); if (b) showPage(b.dataset.page); };
// garis bawah tab yang meluncur ke tab aktif
function placeTabLine() {
  const bar = $('#tabbar'), b = bar.querySelector('button.on'); let ul = $('#tabLine');
  if (!ul) { ul = document.createElement('i'); ul.id = 'tabLine'; bar.appendChild(ul); }
  if (!b) return;
  const r = b.getBoundingClientRect(), pr = bar.getBoundingClientRect();
  ul.style.width = Math.min(48, r.width * 0.5) + 'px';
  ul.style.transform = `translateX(${r.left - pr.left + r.width / 2 - Math.min(48, r.width * 0.5) / 2}px)`;
}
addEventListener('resize', () => placeTabLine());
function showPage(p) {
  state.page = p; save();
  document.querySelectorAll('.page').forEach(x => x.classList.toggle('on', x.id === 'pg-' + p));
  document.querySelectorAll('#tabbar button').forEach(b => b.classList.toggle('on', b.dataset.page === p));
  placeTabLine();
  if (p === 'chart') requestAnimationFrame(() => panes.forEach(x => x.chart.resize()));
  if (p === 'watch') { renderWatchlist(); showOverview(); }
  if (p === 'explore') explore.show($('#exBroker').value);
  if (p === 'menu') menuPage.render();
}

// =====================================================================
// Pane chart
// =====================================================================
const G = { stay: false, hidden: false, lockAll: false, hideStudies: false };
let panes = [];
const act = () => panes[state.active] || panes[0];
const chart = () => act()?.chart;

const isExness = b => b === 'mt_exness';
const lastAlertAt = {};
const lastQuoteAt = {};
class Pane {
  constructor(idx) {
    this.idx = idx;
    this.el = document.createElement('div'); this.el.className = 'pane';
    this.el.innerHTML = `<div class="chart"></div><div class="legend"></div><button class="go-latest hidden" title="Ke bar terbaru">»</button>`;
    $('#charts').appendChild(this.el);
    this.legend = this.el.querySelector('.legend');
    this.chart = new Chart(this.el.querySelector('.chart'));
    const c = this.chart;
    applyChartLook(c);
    Object.assign(c, { magnet: state.magnet, styleDefaults: state.styleDefaults, extraDefaults: state.extraDefaults, stay: G.stay, hidden: G.hidden, lockAll: G.lockAll, hideStudies: G.hideStudies, angleSnap: !!state.angleSnap, legendCollapsed: !!state.legendCollapsed, replayFollow: !!state.replayFollow });
    this.el.addEventListener('pointerdown', () => setActive(this.idx), true);
    this.el.querySelector('.go-latest').onclick = () => c.goLatest();
    this.legend.addEventListener('click', e => { const t = e.target.closest('.t'); if (t) { setActive(this.idx); symbolMenu(this, t); } });
    c.on('crosshair', info => {
      this.hover = info; this.updateLegend();
      if (state.sync.crosshair) for (const p of panes) if (p !== this) { p.chart.extCross = info ? info.t : null; p.chart.invalidate(); }
    });
    c.canvas.addEventListener('pointerleave', () => { this.hover = null; this.updateLegend(); for (const p of panes) if (p !== this) { p.chart.extCross = null; p.chart.invalidate(); } });
    c.on('view', () => {
      if (!state.sync.time || this.idx !== state.active) return;
      const t = c.iToT(c.scroll);
      for (const p of panes) if (p !== this && p.chart.candles.length) { p.chart.scroll = p.chart.tToI(t); p.chart.spacing = c.spacing; p.chart.invalidate(); }
    });
    c.on('select', d => { if (this.idx === state.active) onSelect(d); });
    c.on('tool', () => { renderRail(); renderToolGrid(); renderReplayBar(); renderDrawMode(); });
    c.on('toolset', () => { if (this.idx === state.active) { renderRail(); renderToolGrid(); renderDrawMode(); } });
    c.on('drawings', list => {
      localStorage.setItem(`ac:drawings:${this.cfg.symbol}`, JSON.stringify(list.filter(d => !TOOLS[d.tool].temp)));
      for (const p of panes) if (p !== this && p.cfg.symbol === this.cfg.symbol) p.chart.setDrawings(JSON.parse(JSON.stringify(list)));
      if (!$('#treePanel').classList.contains('hidden')) renderTree();
    });
    c.on('study', ({ id, rect }) => { setActive(this.idx); studyUI.show(this, id, rect); });
    c.on('legendcollapse', v => { state.legendCollapsed = v; save(); for (const p of panes) { p.chart.legendCollapsed = v; p.chart.invalidate(); } });
    c.on('dbltap', () => { setActive(this.idx); openChartSettings(); });
    c.on('editnew', d => { setActive(this.idx); c.selected = d; onSelect(d); c.invalidate(); drawUI.openSettings(d, TOOLS[d.tool].editTab); });
    c.on('dbldraw', d => { setActive(this.idx); c.selected = d; onSelect(d); c.invalidate(); drawUI.openSettings(d); });
    c.on('drawstep', st => { if (this.idx === state.active) renderStep(st); });
    c.on('alertmove', al => { const a = alerts.find(x => x.id === al.id); if (a) { a.price = al.price; a.active = true; saveAlerts(); toast(`Peringatan dipindah ke ${c.fmt(al.price)}`); } });
    c.on('alertclick', al => editAlert(alerts.find(x => x.id === al.id)));
    c.on('replay', r => { if (this.idx === state.active) { if (r) paper.onBar(); renderReplayBar(); } });
    c.on('replaycut', () => { if (this.idx === state.active) startFromSelection(); });
    c.on('needmore', () => this.loadMore());
  }
  get cfg() { return state.panes[this.idx]; }
  destroy() { clearInterval(this.timer); this.el.remove(); }
  async load() {
    const seq = this.seq = (this.seq || 0) + 1;
    clearInterval(this.timer);
    const c = this.chart, cfg = this.cfg;
    if (c.replay) c.stopReplay();
    c.chartType = cfg.chartType; c.studies = cfg.studies; c.loadingText = null; c.symbol = cfg.symbol; c.broker = cfg.broker;
    c.setData([], {});
    c.setDrawings(JSON.parse(localStorage.getItem(`ac:drawings:${cfg.symbol}`) || '[]'));
    syncAlerts(); this.updateLegend();
    try {
      const d = await ds.candles(cfg.broker, cfg.symbol, cfg.tf, isExness(cfg.broker) ? 800 : 1500);
      if (seq !== this.seq) return;
      c.setData(d.candles, { tfMs: tfMs(cfg.tf), digits: d.digits });
      this.source = d.source;
      if (this.idx === state.active) setSource(d.source);
      this.updateLegend();
      this.timer = setInterval(() => this.poll(), isExness(cfg.broker) ? 5000 : 2000);
    } catch (e) {
      c.loadingText = 'Gagal memuat data'; c.invalidate();
      toast('Gagal memuat data: ' + e.message, 5000);
    }
  }
  async loadMore() {
    const seq = this.seq, cfg = this.cfg, c = this.chart, first = c.candles[0];
    if (!first) { c.loadingMore = false; return; }
    try {
      const d = await ds.candles(cfg.broker, cfg.symbol, cfg.tf, isExness(cfg.broker) ? 800 : 1500, first.t);
      if (seq !== this.seq) return;
      c.prependData(d.candles);
    } catch (e) {
      c.loadingMore = false; c.noMore = true;
      toast('Gagal memuat riwayat: ' + e.message, 4000);
    }
  }
  async poll() {
    const seq = this.seq, cfg = this.cfg;
    if (document.hidden && isExness(cfg.broker)) return;
    try {
      const d = await ds.candles(cfg.broker, cfg.symbol, cfg.tf, 3);
      if (seq !== this.seq) return;
      this.chart.updateLast(d.candles);
      if (!this.hover) this.updateLegend();
      checkAlerts(cfg.symbol, cfg.broker, d.candles.at(-1)?.c);
      this.el.querySelector('.go-latest').classList.toggle('hidden', this.chart.scroll >= this.chart.candles.length - 3);
    } catch { /* abaikan kegagalan sementara */ }
  }
  updateLegend() {
    const cfg = this.cfg, info = symInfo(cfg.symbol, cfg.broker), cs = state.cs;
    this.chart.watermarkText = `${cfg.symbol}, ${TF_SHORT[cfg.tf]}`;
    const c = this.hover || this.chart.candles.at(-1);
    const prev = this.hover ? this.hover.prev : this.chart.candles.at(-2);
    const name = `<span class="t" title="Pengaturan simbol">${cs.legendTitle === 'symbol' ? cfg.symbol : info?.desc || cfg.symbol} · ${TF_SHORT[cfg.tf]} · ${BROKERS[cfg.broker]}</span>`;
    if (!c) this.legend.innerHTML = name;
    else {
      const cls = c.c >= c.o ? 'up' : 'down', f = v => this.chart.fmt(v);
      const ch = prev ? c.c - prev.c : 0, chp = prev ? (ch / prev.c) * 100 : 0;
      this.legend.innerHTML = name + (cs.legend !== false ? `
        <span>O<span class="v ${cls}"> ${f(c.o)}</span></span><span>H<span class="v ${cls}"> ${f(c.h)}</span></span>
        <span>L<span class="v ${cls}"> ${f(c.l)}</span></span><span>C<span class="v ${cls}"> ${f(c.c)}</span></span>` : '') +
        (cs.legendChange !== false ? `<span class="v ${ch >= 0 ? 'up' : 'down'}">${ch >= 0 ? '+' : ''}${f(ch)} (${ch >= 0 ? '+' : ''}${chp.toFixed(2)}%)</span>` : '') +
        (cs.legendVolume ? `<span>Vol <span class="v">${Math.round(c.v || 0).toLocaleString('id-ID')}</span></span>` : '');
    }
    const top = this.legend.offsetTop + this.legend.offsetHeight + 10;
    if (top !== this.chart.legendTop) { this.chart.legendTop = top; this.chart.invalidate(); }
  }
}
function applyChartLook(c) { c.theme = THEMES[state.theme]; c.cs = { ...DEFAULT_CS, ...state.cs }; c.invalidate(); }

function buildPanes() {
  const n = LAYOUT_N[state.layout] || 1;
  while (state.panes.length < n) state.panes.push({ ...JSON.parse(JSON.stringify(state.panes[state.panes.length - 1])), studies: defStudies() });
  while (panes.length > n) panes.pop().destroy();
  const fresh = [];
  while (panes.length < n) { const p = new Pane(panes.length); panes.push(p); fresh.push(p); }
  if (state.active >= n) state.active = 0;
  $('#charts').className = 'l' + state.layout;
  $('#app').classList.toggle('multi', n > 1);
  panes.forEach((p, k) => p.el.classList.toggle('active', k === state.active));
  fresh.forEach(p => p.load());
  requestAnimationFrame(() => panes.forEach(p => p.chart.resize()));
}
function setActive(k) {
  if (k === state.active) return;
  const prev = act();
  prev.chart.setTool(null); prev.chart.selected = null; prev.chart.invalidate(); onSelect(null);
  state.active = k; save();
  panes.forEach((p, i) => p.el.classList.toggle('active', i === k));
  renderHeader(); renderRail(); renderToolGrid(); renderReplayBar(); renderDrawMode();
  setSource(act().source || 'demo');
  if (!$('#treePanel').classList.contains('hidden')) renderTree();
}
function remember(cfg) {
  state.recent = [{ symbol: cfg.symbol, broker: cfg.broker, tf: cfg.tf }, ...state.recent.filter(r => !(r.symbol === cfg.symbol && r.broker === cfg.broker))].slice(0, 12);
}
function loadActive(keepRecent) {
  const c = act().cfg;
  if (keepRecent) { const r = state.recent.find(x => x.symbol === c.symbol && x.broker === c.broker); if (r) r.tf = c.tf; else remember(c); }
  else remember(c);
  save(); renderHeader(); act().load();
}
function setSymbol(symbol, broker, tf, opts = {}) {
  const targets = state.sync.symbol ? panes : [act()];
  for (const p of targets) { p.cfg.symbol = symbol; p.cfg.broker = broker; if (tf && p === act()) p.cfg.tf = tf; if (p !== act()) p.load(); }
  loadActive(opts.keepRecent);
}
function setTf(tf) {
  const targets = state.sync.interval ? panes : [act()];
  for (const p of targets) { p.cfg.tf = tf; if (p !== act()) p.load(); }
  loadActive();
}

// ---------- Header (toolbar bawah kiri) ----------
function setSource(src) {
  const b = $('#srcBadge');
  b.className = 'src-badge ' + src;
  b.textContent = src === 'live' ? '● LIVE' : 'DATA DEMO';
  b.title = src === 'live' ? 'Data langsung dari broker' : 'Akun broker belum diisi — data sintetis, bukan harga asli. Ketuk untuk mengisi.';
}
$('#srcBadge').onclick = () => openBroker();
function renderHeader() {
  const cfg = act().cfg;
  symWheel?.render();
  renderTfWheelBtn();
  document.title = `${cfg.symbol} · ${BROKERS[cfg.broker]} — LokiChart`;
  renderWatchlist();
}
// ---------- Roda (geser atas/bawah) untuk interval favorit & simbol terakhir di kiri bawah ----------
const wrapIdx = (i, n) => ((i % n) + n) % n;
function makeWheel({ btn, list, current, same, short, long, apply, tap }) {
  // list(): daftar item; current(): item aktif; short/long: label tombol & label roda
  let st = null, timer = null;
  const idxOf = (l, x) => Math.max(0, l.findIndex(y => same(y, x)));
  const render = sel => {
    const l = list(), cur = sel ?? current(), n = l.length, i = idxOf(l, cur);
    btn.innerHTML = n > 1 ? `<span class="w-side">${short(l[wrapIdx(i - 1, n)])}</span><span class="w-cur">${short(cur)}</span><span class="w-side">${short(l[wrapIdx(i + 1, n)])}</span>` : `<span class="w-cur">${short(cur)}</span>`;
  };
  const show = sel => {
    const l = list(), n = l.length, i = idxOf(l, sel), rows = [];
    const k = Math.min(3, Math.floor((n - 1) / 2));
    for (let d = -k; d <= k; d++) rows.push(`<div class="tw-i d${Math.abs(d)}">${long(l[wrapIdx(i + d, n)])}</div>`);
    $('#tfWheel').innerHTML = rows.join(''); $('#tfWheel').classList.remove('hidden');
  };
  const go = (x, now) => { clearTimeout(timer); const f = () => { if (!same(x, current())) apply(x); }; if (now) f(); else timer = setTimeout(f, 350); };
  btn.style.touchAction = 'none';
  btn.addEventListener('pointerdown', e => { const l = list(); st = { y: e.clientY, l, i: idxOf(l, current()), sel: current(), moved: false }; btn.setPointerCapture?.(e.pointerId); });
  btn.addEventListener('pointermove', e => {
    if (!st) return;
    const dy = e.clientY - st.y;
    if (!st.moved && Math.abs(dy) < 8) return;
    st.moved = true;
    if (st.l.length < 2) return;
    const sel = st.l[wrapIdx(st.i + Math.round(-dy / 22), st.l.length)]; // geser ke atas = item berikutnya
    if (!same(sel, st.sel)) { st.sel = sel; try { navigator.vibrate?.(8); } catch { /* */ } go(sel); }
    render(sel); show(sel);
  });
  btn.addEventListener('pointerup', () => {
    if (!st) return;
    const s0 = st; st = null;
    if (!s0.moved) return setTimeout(tap, 60); // tunggu klik bawaan sentuhan lewat dulu
    go(s0.sel, true);
    setTimeout(() => $('#tfWheel').classList.add('hidden'), 450);
  });
  btn.addEventListener('pointercancel', () => { st = null; $('#tfWheel').classList.add('hidden'); render(); });
  return { render };
}
// interval favorit
const tfWheel = makeWheel({
  btn: $('#tfBtn'),
  list: () => { const cur = act().cfg.tf, l = [...state.tfFav]; if (!l.includes(cur)) l.push(cur); return l.sort((a, b) => tfMs(a) - tfMs(b)); },
  current: () => act().cfg.tf, same: (a, b) => a === b, short: x => x, long: x => tfName(x),
  apply: tf => { if (chart().replay || chart().tool === 'replay') replayChangeTf(tf); else setTf(tf); },
  tap: () => { togglePanel('tfPanel'); renderTfPanel(); },
});
function renderTfWheelBtn() { tfWheel.render(); }
// simbol terakhir (urutan tidak berubah saat berpindah lewat roda)
const symWheel = makeWheel({
  btn: $('#symbolBtn'),
  // daftar dari Daftar Pantau; interval = interval terakhir yang dipakai untuk simbol itu (atau interval sekarang)
  list: () => {
    const c = act().cfg;
    const tfOf = (sym, b) => state.recent.find(r => r.symbol === sym && r.broker === b)?.tf || c.tf;
    const l = state.watchlist.map(([sym, b]) => ({ symbol: sym, broker: b, tf: sym === c.symbol && b === c.broker ? c.tf : tfOf(sym, b) }));
    if (!l.some(r => r.symbol === c.symbol && r.broker === c.broker)) l.unshift({ symbol: c.symbol, broker: c.broker, tf: c.tf });
    return l;
  },
  current: () => ({ symbol: act().cfg.symbol, broker: act().cfg.broker, tf: act().cfg.tf }),
  same: (a, b) => a.symbol === b.symbol && a.broker === b.broker,
  short: x => `${x.symbol}`, long: x => `${x.symbol} <small>${BROKERS[x.broker]} · ${x.tf}</small>`,
  apply: x => setSymbol(x.symbol, x.broker, x.tf, { keepRecent: true }),
  tap: () => openSearch(),
});

// ---------- Panel Interval & Rentang tanggal ----------
const RANGES = [['1D', '1D', '1m', 1], ['5H', '5H', '5m', 5], ['1Bln', '1Bln', '30m', 31], ['3Bln', '3Bln', '1h', 92], ['6Bln', '6Bln', '2h', 183], ['YTD', 'YTD', '1D', 'ytd'], ['1T', '1T', '1D', 365], ['5T', '5T', '1W', 1826], ['ALL', 'Semua', '1M', 'all']];
function renderTfPanel() {
  const cur = act().cfg.tf;
  const tile = tf => `<button class="tf-tile ${tf === cur ? 'on' : ''}" data-tf="${tf}">${tf}${state.tfFav.includes(tf) ? '<span class="star fav">★</span>' : ''}</button>`;
  const groups = TF_GROUPS.map(([name, list]) => [name, [...list, ...state.customTfs.filter(c => { const p = parseTf(c); return p && ({ DETIK: 's', MENIT: 'm', JAM: 'h' }[name] === p.unit || (name === 'HARI' && 'DWM'.includes(p.unit))) && !list.includes(c); })]]);
  $('#tfBody').innerHTML = `<div class="tf-row">${RANGES.map(([k, l]) => `<button class="tf-tile" data-range="${k}">${l}</button>`).join('')}</div>
    <h2 class="tf-h">Interval</h2>
    <div class="tf-sec">FAVORIT</div><div class="tf-row">${state.tfFav.map(tile).join('') || '<span class="note">Tekan lama sebuah interval untuk menjadikannya favorit.</span>'}</div>
    ${groups.map(([n, l]) => `<div class="tf-sec">${n}</div><div class="tf-row">${l.map(tile).join('')}</div>`).join('')}
    <button class="primary block" data-custom="1">Tambah interval khusus</button>`;
}
$('#closeTf').onclick = () => togglePanel('tfPanel', false);
let tfLong = null, tfLongDone = false;
$('#tfBody').addEventListener('pointerdown', e => {
  const t = e.target.closest('[data-tf]'); if (!t) return;
  clearTimeout(tfLong); tfLongDone = false;
  tfLong = setTimeout(() => {
    tfLongDone = true; const tf = t.dataset.tf, on = state.tfFav.includes(tf);
    try { navigator.vibrate?.(15); } catch { /* */ }
    popMenu(t, `<div class="mh">${tfName(tf)}</div><button class="mi" data-v="fav">${on ? '☆ Hapus dari favorit' : '★ Tambahkan ke favorit'}</button>${state.customTfs.includes(tf) ? '<button class="mi" data-v="del">Hapus interval khusus</button>' : ''}`, v => {
      if (v === 'fav') state.tfFav = on ? state.tfFav.filter(x => x !== tf) : [...state.tfFav, tf].sort((a, b) => tfMs(a) - tfMs(b));
      if (v === 'del') { state.customTfs = state.customTfs.filter(x => x !== tf); state.tfFav = state.tfFav.filter(x => x !== tf); }
      save(); renderTfPanel();
    });
  }, 500);
});
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('#tfBody').addEventListener(ev, () => clearTimeout(tfLong));
$('#tfBody').addEventListener('contextmenu', e => e.preventDefault());
$('#tfBody').addEventListener('click', e => {
  if (tfLongDone) { tfLongDone = false; return; }
  const t = e.target.closest('[data-tf]');
  if (t) { if (chart().replay || chart().tool === 'replay') replayChangeTf(t.dataset.tf); else setTf(t.dataset.tf); renderTfPanel(); togglePanel('tfPanel', false); return; }
  const r = e.target.closest('[data-range]'); if (r) return selectRange(r.dataset.range);
  if (e.target.closest('[data-custom]')) {
    formCancel = null;
    openForm('Tambah interval khusus', [
      { key: 'n', label: 'Angka', type: 'number', value: 7, min: 1, max: 999 },
      { key: 'u', label: 'Satuan', type: 'select', options: [['s', 'Detik'], ['m', 'Menit'], ['h', 'Jam'], ['D', 'Hari'], ['W', 'Minggu'], ['M', 'Bulan']], value: 'm' },
    ], v => {
      const tf = `${Math.round(v.n)}${v.u}`;
      if (!parseTf(tf)) { toast('Interval tidak valid'); return false; }
      if (!ALL_TFS.includes(tf) && !state.customTfs.includes(tf)) state.customTfs.push(tf);
      save(); renderTfPanel(); setTf(tf); togglePanel('tfPanel', false); toast(`Interval ${tf} ditambahkan`);
    });
  }
});
async function selectRange(k) {
  const [, , tf, days] = RANGES.find(r => r[0] === k);
  const p = act(), c = p.chart;
  if (c.replay || c.tool === 'replay') stopReplay();
  p.cfg.tf = tf; remember(p.cfg); save(); renderHeader(); renderTfPanel();
  await p.load();
  const n = c.candles.length; if (!n) return;
  const lastT = c.candles[n - 1].t;
  const from = days === 'all' ? -Infinity : days === 'ytd' ? Date.UTC(new Date(lastT).getUTCFullYear(), 0, 1) : lastT - days * 86400e3;
  let i0 = 0; while (i0 < n - 1 && c.candles[i0].t < from) i0++;
  const bars = n - i0 + 2;
  c.spacing = Math.max(0.4, Math.min(60, c.plot.w / bars));
  c.scroll = n - 1 + 2; c.autoScale = true; c.invalidate();
  togglePanel('tfPanel', false);
}

function setTheme(t) {
  state.theme = t; save();
  document.body.classList.toggle('dark', t === 'dark');
  for (const p of panes) applyChartLook(p.chart);
  document.querySelector('meta[name=theme-color]').content = t === 'dark' ? '#131722' : '#ffffff';
}

// ---------- Toolbar bawah ----------
const BB_ICONS = { draw: IC.pen, ind: IC.ind, layout: IC.layout, alert: IC.bell, type: IC.candle, replay: IC.replay, tree: IC.layers, more: IC.more, undo: IC.undo, redo: IC.redo, full: IC.full, share: IC.share };
document.querySelectorAll('[data-bb]').forEach(b => { b.innerHTML = icon(BB_ICONS[b.dataset.bb]); });
$('#bottombar').onclick = e => {
  const b = e.target.closest('[data-bb]'); if (!b) return;
  switch (b.dataset.bb) {
    case 'draw': togglePanel('drawPanel'); break;
    case 'ind': openIndicators(); break;
    case 'layout': togglePanel('layoutPanel'); renderLayoutPanel(); break;
    case 'alert': togglePanel('alertPanel'); renderAlerts(); askNotifyPermission(); break;
    case 'type': popMenu(b, '<div class="mh">Jenis chart</div>' + TYPES.map(([v, n]) => `<button class="mi ${act().cfg.chartType === v ? 'on' : ''}" data-v="${v}">${n}</button>`).join('') + '<button class="mi" data-v="settings">Pengaturan chart…</button>', v => {
      if (v === 'settings') return openChartSettings();
      act().cfg.chartType = chart().chartType = v; save(); chart().invalidate();
    }); break;
    case 'replay': replayToggle(); break;
    case 'tree': togglePanel('treePanel'); renderTree(); break;
    case 'more': togglePanel('hubPanel'); renderHub(); break;
    case 'undo': chart().undo(); break;
    case 'redo': chart().redo(); break;
    case 'full': toggleFull(); break;
    case 'share': doShare(); break;
  }
};
const PANELS = ['drawPanel', 'layoutPanel', 'tfPanel', 'treePanel', 'alertPanel', 'hubPanel'];
// buka/tutup panel dengan animasi meluncur (keluar 180 ms)
function hidePanelAnim(el) {
  if (el.classList.contains('hidden') || el.classList.contains('closing')) return;
  el.classList.add('closing');
  setTimeout(() => { el.classList.remove('closing'); el.classList.add('hidden'); }, 180);
}
function togglePanel(id, force) {
  const el = $('#' + id), open = force ?? (el.classList.contains('hidden') || el.classList.contains('closing'));
  for (const p of PANELS) {
    const L = ['drawPanel', 'layoutPanel', 'tfPanel'], left = L.includes(p) === L.includes(id);
    if (p !== id && left) $('#' + p).classList.add('hidden');
  }
  if (open) { el.classList.remove('closing', 'hidden'); if (id === 'drawPanel') { animTiles = true; renderToolGrid(); } }
  else hidePanelAnim(el);
  renderRail();
}
let animTiles = false;
// ketuk area kosong (di luar panel) → panel alat ditutup
document.addEventListener('pointerdown', e => {
  for (const id of ['drawPanel', 'layoutPanel', 'tfPanel']) {
    const el = $('#' + id);
    if (el.classList.contains('hidden') || el.contains(e.target)) continue;
    // tombol yang membuka panel ini menangani sendiri (toggle)
    if (e.target.closest('[data-bb], #rail, #tfBtn, #tfWheel, #symbolBtn, .menu, .dpop, .modal, #visualPicker, .vp-dim, #drawBar')) continue;
    togglePanel(id, false);
  }
}, true);
for (const [btn, pnl] of [['closeDraw', 'drawPanel'], ['closeLayout', 'layoutPanel'], ['closeTree', 'treePanel'], ['closeAlert', 'alertPanel'], ['closeHub', 'hubPanel']]) {
  $('#' + btn).innerHTML = icon(IC.close); $('#' + btn).onclick = () => togglePanel(pnl, false);
}
for (const id of ['closeInd', 'closeForm', 'closeSet']) $('#' + id).innerHTML = icon(IC.close);
$('#closeSearch').innerHTML = icon(IC.back);
document.querySelectorAll('.search-ico').forEach(e => { e.innerHTML = icon(IC.search); });
$('#wlSearch').innerHTML = icon(IC.search);

function toggleFull() {
  const on = !document.body.classList.contains('focus');
  document.body.classList.toggle('focus', on);
  try { on ? document.documentElement.requestFullscreen?.() : document.fullscreenElement && document.exitFullscreen(); } catch { /* */ }
  setTimeout(() => panes.forEach(p => p.chart.resize()), 120);
}
async function doShare() {
  const cfg = act().cfg;
  try {
    const r = await shareImage(chart().screenshot(), `LokiChart_${cfg.symbol}_${cfg.tf}_${Date.now()}.png`);
    if (r === 'downloaded') toast('Gambar chart disimpan');
  } catch (e) { toast('Gagal membagikan: ' + e.message); }
}

// ---------- Menu popup ----------
function popMenu(anchor, html, onClick) {
  const m = $('#popMenu');
  m.innerHTML = html; m.classList.remove('hidden');
  const r = anchor.getBoundingClientRect(), mw = m.offsetWidth, mh = m.offsetHeight;
  const x = Math.min(r.left, innerWidth - mw - 8);
  let y = r.bottom + 4; if (y + mh > innerHeight - 8) y = Math.max(8, r.top - mh - 4);
  m.style.left = Math.max(8, x) + 'px'; m.style.top = y + 'px';
  m.onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; if (!b.dataset.keep) m.classList.add('hidden'); onClick(b.dataset.v, b); };
}
document.addEventListener('pointerdown', e => { if (!e.target.closest('#popMenu') && !e.target.closest('.more') && !e.target.closest('[data-bb]') && !e.target.closest('#tfBtn') && !e.target.closest('#syncBtn') && !e.target.closest('#wlTitle')) $('#popMenu').classList.add('hidden'); });

// =====================================================================
// Rail opsional & panel alat gambar
// =====================================================================
const QUICK = ['trendline', 'hline', 'parallel', 'fibret', 'xabcd', 'longpos', 'rect', 'brush', 'text'];
const UT = id => UTILITIES.find(u => u.id === id).icon;
function applyRail() { $('#rail').classList.toggle('hidden', !state.rail); requestAnimationFrame(() => panes.forEach(p => p.chart.resize())); renderRail(); }
function renderRail() {
  const c = chart(); if (!c || !state.rail) return;
  $('#rail').innerHTML = `
    <button class="icon-btn ${!c.tool ? 'on' : ''}" data-act="cursor" title="Kursor">${icon(IC.cursor)}</button>
    ${QUICK.map(id => `<button class="icon-btn ${c.tool === id ? 'on' : ''}" data-tool="${id}" title="${TOOLS[id].name}">${icon(TOOLS[id].icon)}</button>`).join('')}
    <button class="icon-btn ${!$('#drawPanel').classList.contains('hidden') ? 'on' : ''}" data-act="panel" title="Semua alat gambar">${icon(IC.all)}</button>
    <div class="sep"></div>
    <button class="icon-btn ${c.tool === 'measure' ? 'on' : ''}" data-act="measure" title="Pengukuran">${icon(TOOLS.measure.icon)}</button>
    <button class="icon-btn ${state.magnet !== 'off' ? 'on' : ''}" data-act="magnet" title="Magnet">${icon(UT('magnet'))}<span class="badge">${{ off: '', weak: 'L', strong: 'K' }[state.magnet]}</span></button>
    <button class="icon-btn ${state.angleSnap ? 'on' : ''}" data-act="angle" title="Penggaris sudut">${icon('M4 20H20L4 4Z M4 14a6 6 0 0 1 6 6')}</button>
    <button class="icon-btn ${G.hidden ? 'on' : ''}" data-act="hide" title="Sembunyikan gambar">${icon(UT('hide'))}</button>
    <button class="icon-btn" data-act="clear" title="Hapus gambar">${icon(IC.trash)}</button>`;
}
$('#rail').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.tool) return selectTool(chart().tool === b.dataset.tool ? null : b.dataset.tool);
  runUtility(b.dataset.act);
};
function selectTool(id) {
  chart().setTool(id);
  renderRail(); renderToolGrid(); renderDrawMode();
  if (id && TOOLS[id] && !chart().tcur) {
    const t = TOOLS[id];
    toast(t.freehand ? `${t.name}: seret jari untuk menggambar` : t.n === Infinity ? `${t.name}: ketuk titik-titik, ketuk titik terakhir lagi untuk selesai` : `${t.name}: ketuk ${t.n} titik pada chart`, 2000);
  }
}
const allCharts = () => panes.map(p => p.chart);

// ---------- Mode menggambar: banner langkah & toolbar bawah khusus ----------
const MAG_IC = UTILITIES.find(u => u.id === 'magnet').icon;
const ANG_IC = 'M4 20H20L4 4Z M4 14a6 6 0 0 1 6 6';
function renderStep(st) {
  const b = $('#stepBanner');
  if (!st) { b.classList.add('hidden'); return; }
  b.querySelector('.sb-k').textContent = st.total ? `${st.k} dari ${st.total}` : `Titik ${Math.ceil(st.k / 2)}`;
  b.querySelector('.sb-t').textContent = st.text;
  b.classList.remove('hidden');
}
$('#stepCancel').innerHTML = icon(IC.trash);
$('#stepCancel').onclick = () => { selectTool(null); renderStep(null); };
function renderDrawMode() {
  const c = chart(), t = c?.tool && TOOLS[c.tool];
  $('#bottombar').classList.toggle('drawing', !!t);
  if (!t) { renderStep(null); return; }
  const q = k => document.querySelector(`[data-dm="${k}"]`);
  q('tool').innerHTML = icon(t.icon); q('tool').title = `${t.name} (ketuk untuk batal)`;
  q('magnet').innerHTML = icon(MAG_IC); q('magnet').classList.toggle('act', state.magnet !== 'off');
  q('stay').innerHTML = icon(UT('stay')); q('stay').classList.toggle('act', G.stay);
  q('angle').innerHTML = icon(ANG_IC); q('angle').classList.toggle('act', !!state.angleSnap);
  q('hide').innerHTML = icon(UT('hide')); q('hide').classList.toggle('act', G.hidden);
  q('tree').innerHTML = icon(IC.layers); q('full').innerHTML = icon(IC.full);
}
document.querySelector('.bb-draw').onclick = e => {
  const b = e.target.closest('[data-dm]'); if (!b) return;
  const k = b.dataset.dm;
  if (k === 'tool') { selectTool(null); return; }
  if (k === 'magnet') {
    const mi = (v, n) => `<button class="mi ${state.magnet === v ? 'on' : ''}" data-v="${v}">${icon(MAG_IC)} ${n}</button>`;
    return popMenu(b, mi('weak', 'Magnet Lemah') + mi('strong', 'Magnet Kuat') + mi('off', 'Magnet Mati'), v => { setMagnet(v); renderDrawMode(); });
  }
  if (k === 'stay') runUtility('stay');
  if (k === 'angle') runUtility('angle');
  if (k === 'hide') runUtility('hide');
  if (k === 'tree') { togglePanel('treePanel'); renderTree(); }
  if (k === 'full') toggleFull();
  renderDrawMode();
};
function setGlobal(key, val) { G[key] = val; for (const c of allCharts()) { c[key] = val; if (key === 'hidden') c.selected = null; c.invalidate(); } }
function runUtility(a) {
  const c = chart();
  switch (a) {
    case 'cursor': selectTool(null); break;
    case 'panel': togglePanel('drawPanel'); break;
    case 'measure': selectTool(c.tool === 'measure' ? null : 'measure'); break;
    case 'eraser': selectTool(c.tool === 'eraser' ? null : 'eraser'); break;
    case 'zoomin': selectTool(c.tool === 'zoomin' ? null : 'zoomin'); if (chart().tool) toast('Seret area pada chart untuk memperbesar'); break;
    case 'zoomout': c.zoomOut(); break;
    case 'angle': setAngleSnap(!state.angleSnap); break;
    case 'stay': setGlobal('stay', !G.stay); toast(G.stay ? 'Tetap menggambar: AKTIF' : 'Tetap menggambar: NONAKTIF'); break;
    case 'hide': setGlobal('hidden', !G.hidden); onSelect(null); break;
    case 'hidestudies': setGlobal('hideStudies', !G.hideStudies); break;
    case 'hideall': { const v = !(G.hidden && G.hideStudies); setGlobal('hidden', v); setGlobal('hideStudies', v); onSelect(null); break; }
    case 'lock': setGlobal('lockAll', !G.lockAll); toast(G.lockAll ? 'Semua gambar dikunci' : 'Kunci gambar dibuka'); break;
    case 'magnet': { const o = ['off', 'weak', 'strong']; setMagnet(o[(o.indexOf(state.magnet) + 1) % 3]); break; }
    case 'magnet-off': setMagnet('off'); break;
    case 'magnet-weak': setMagnet('weak'); break;
    case 'magnet-strong': setMagnet('strong'); break;
    case 'clear': if (c.drawings.length && confirm(`Hapus semua gambar (${c.drawings.length}) di ${act().cfg.symbol}?`)) c.clearDrawings(); break;
    case 'clearstudies': if (act().cfg.studies.length && confirm('Hapus semua indikator di chart ini?')) { act().cfg.studies.length = 0; save(); c.invalidate(); } break;
    case 'clearall': if (confirm('Hapus semua gambar dan indikator di chart ini?')) { c.clearDrawings(); act().cfg.studies.length = 0; save(); c.invalidate(); } break;
  }
  renderRail(); renderToolGrid(); renderDrawMode();
  if (!$('#treePanel').classList.contains('hidden')) renderTree();
}
// Penggaris sudut: saat diaktifkan, gambar yang sedang dipilih langsung diluruskan
function setAngleSnap(on) {
  state.angleSnap = on; save();
  for (const c of allCharts()) c.angleSnap = on;
  const c = chart(), d = c.selected;
  if (on && d && !TOOLS[d.tool].freehand && d.points.length > 1 && !d.locked) {
    c.snapshot();
    for (let k = 1; k < d.points.length; k++) {
      const px = c.toPx(d.points[k]);
      const np = c._angled(d.points[k - 1], px.x, px.y, d.tool);
      if (np) d.points[k] = np;
    }
    c._angleHint = null; c.commit(); drawUI.render(d);
  }
  toast(on ? 'Penggaris sudut AKTIF: garis diluruskan ke 0°, 15°, 30°, 45°, 90°…' : 'Penggaris sudut nonaktif');
  renderRail(); renderToolGrid(); renderDrawMode();
}
function setMagnet(m) {
  state.magnet = m; save();
  for (const c of allCharts()) c.magnet = m;
  toast({ off: 'Magnet: mati', weak: 'Magnet Lemah: menempel ke OHLC terdekat', strong: 'Magnet Kuat: selalu menempel ke OHLC' }[m]);
}
function renderToolTabs() {
  if (!CATEGORIES.some(([k]) => k === state.panelTab)) state.panelTab = state.panelTab === 'kuas' ? 'bentuk' : state.panelTab === 'volume' ? 'proyeksi' : 'tren';
  $('#toolTabs').innerHTML = CATEGORIES.map(([k, n]) => `<button data-k="${k}" class="${state.panelTab === k ? 'on' : ''}">${n}</button>`).join('');
}
$('#toolTabs').onclick = e => { const k = e.target.dataset.k; if (k) { state.panelTab = k; save(); renderToolTabs(); animTiles = true; renderToolGrid(); } };
$('#toolSearch').oninput = renderToolGrid;
const SUBMENU = {
  hide: [['hide', 'Sembunyikan gambar'], ['hidestudies', 'Sembunyikan indikator'], ['hideall', 'Sembunyikan semua']],
  magnet: [['magnet-off', 'Magnet mati'], ['magnet-weak', 'Magnet Lemah'], ['magnet-strong', 'Magnet Kuat']],
  clear: [['clear', 'Hapus gambar'], ['clearstudies', 'Hapus indikator'], ['clearall', 'Hapus semua']],
};
function utilOn(u) {
  const c = chart();
  return { measure: c.tool === 'measure', eraser: c.tool === 'eraser', zoomin: c.tool === 'zoomin', angle: !!state.angleSnap, stay: G.stay, hide: G.hidden, lock: G.lockAll, magnet: state.magnet !== 'off' }[u.id] || false;
}
function renderToolGrid() {
  const c = chart(); if (!c) return;
  const q = $('#toolSearch').value.trim().toLowerCase();
  let html;
  if (!q && state.panelTab === 'peralatan') {
    html = UTILITIES.map(u => {
      const name = u.id === 'magnet' ? { off: 'Magnet (Mati)', weak: 'Magnet Lemah', strong: 'Magnet Kuat' }[state.magnet] : u.id === 'lock' && G.lockAll ? 'Buka kunci gambar' : u.id === 'hide' && G.hidden ? 'Tampilkan gambar' : u.name;
      const dis = u.id === 'zoomout' && !c.zoomStack.length;
      return `<div class="tile ${utilOn(u) ? 'on' : ''} ${dis ? 'disabled' : ''} ${u.kind !== 'tool' ? 'flat' : ''}" data-util="${u.id}">
        ${icon(u.icon)}<span>${name}</span>${SUBMENU[u.id] ? `<span class="more" data-more="${u.id}">⋮</span>` : ''}</div>`;
    }).join('');
  } else {
    const ids = Object.keys(TOOLS).filter(id => {
      const t = TOOLS[id];
      if (t.temp) return false;
      if (q) return t.name.toLowerCase().includes(q);
      if (state.panelTab === 'favorit') return state.favorites.includes(id);
      return t.cat === state.panelTab;
    });
    html = ids.map((id, k) => `<div class="tile ${c.tool === id ? 'on' : ''} ${animTiles ? 'ani' : ''}" style="--i:${Math.min(k, 16)}" data-tool="${id}">
        ${state.favorites.includes(id) ? '<span class="star fav" title="Favorit">★</span>' : ''}
        ${icon(TOOLS[id].icon)}<span>${TOOLS[id].name}</span></div>`).join('') ||
      `<div class="empty">${state.panelTab === 'favorit' ? 'Belum ada favorit. Tekan lama (atau klik kanan) sebuah alat lalu pilih “Tambahkan ke favorit”.' : 'Tidak ada alat yang cocok.'}</div>`;
  }
  $('#toolGrid').innerHTML = html;
  animTiles = false;
}
// Favorit: tekan lama (sentuh) atau klik kanan pada alat
let favPressed = false, favTimer = null;
function favMenu(tile) {
  const id = tile.dataset.tool, on = state.favorites.includes(id);
  popMenu(tile, `<div class="mh">${TOOLS[id].name}</div><button class="mi" data-v="fav">${on ? '☆ Hapus dari favorit' : '★ Tambahkan ke favorit'}</button>`, () => {
    state.favorites = on ? state.favorites.filter(x => x !== id) : [...state.favorites, id];
    save(); renderToolGrid();
    toast(on ? `${TOOLS[id].name} dihapus dari Favorit` : `${TOOLS[id].name} ditambahkan ke Favorit`);
  });
}
$('#toolGrid').addEventListener('pointerdown', e => {
  const t = e.target.closest('.tile[data-tool]'); if (!t || e.button === 2) return;
  clearTimeout(favTimer);
  favTimer = setTimeout(() => { favPressed = true; try { navigator.vibrate?.(15); } catch { /* */ } favMenu(t); }, 500);
});
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('#toolGrid').addEventListener(ev, () => clearTimeout(favTimer));
$('#toolGrid').addEventListener('contextmenu', e => { const t = e.target.closest('.tile[data-tool]'); if (!t) return; e.preventDefault(); favMenu(t); });
$('#toolGrid').onclick = e => {
  const more = e.target.closest('[data-more]');
  if (more) {
    e.stopPropagation();
    const cur = { hide: G.hidden ? 'hide' : '', magnet: 'magnet-' + state.magnet, clear: '' }[more.dataset.more];
    return popMenu(more, SUBMENU[more.dataset.more].map(([v, n]) => `<button class="mi ${v === cur ? 'on' : ''}" data-v="${v}">${n}</button>`).join(''), v => runUtility(v));
  }
  if (favPressed) { favPressed = false; return; }
  const t = e.target.closest('.tile'); if (!t) return;
  if (t.dataset.util) {
    runUtility(t.dataset.util);
    if (['measure', 'eraser', 'zoomin'].includes(t.dataset.util) && chart().tool) togglePanel('drawPanel', false);
    return;
  }
  if (t.dataset.tool && TOOLS[t.dataset.tool].picker) {
    const id = t.dataset.tool;
    togglePanel('drawPanel', false);
    return openVisualPicker(TOOLS[id].picker, (kind, glyph) => {
      const tid = { emoji: 'emoji', sticker: 'sticker', icon: 'iconmark' }[kind];
      for (const c of allCharts()) c.nextOpt = { tool: tid, opt: { glyph } };
      selectTool(tid);
    });
  }
  if (t.dataset.tool) {
    selectTool(chart().tool === t.dataset.tool ? null : t.dataset.tool);
    if (chart().tool) togglePanel('drawPanel', false); // panel ditutup setelah alat dipilih
  }
};

// =====================================================================
// Gambar terpilih (toolbar + dialog pengaturan)
// =====================================================================
const drawUI = initDrawUI({
  chart, pane: act, state, save, toast,
  onSelect: d => onSelect(d),
  applyDefaults: () => { for (const c of allCharts()) { c.styleDefaults = state.styleDefaults; c.extraDefaults = state.extraDefaults; } },
  addLineAlert: d => editAlert(null, d),
  setAngleSnap: on => setAngleSnap(on),
  openVisualPicker: (kind, cb) => openVisualPicker(kind, (k, glyph) => cb(glyph), true),
  copyDrawing: d => { clipDrawing = { symbol: act().cfg.symbol, d: JSON.parse(JSON.stringify(d)) }; localStorage.setItem('ac:clip', JSON.stringify(clipDrawing)); toast('Gambar disalin — tempel lewat menu judul simbol'); },
});
// ---------- Panel Visual: Emoji / Stiker / Ikon (seperti TradingView) ----------
function openVisualPicker(kind, onPick, lockKind = false) {
  document.querySelector('#visualPicker')?.remove();
  const el = document.createElement('div');
  el.id = 'visualPicker'; el.className = 'vpick';
  document.querySelector('.vp-dim')?.remove();
  const dim = document.createElement('div'); dim.className = 'vp-dim';
  document.body.append(dim, el);
  const items = (k, sec) => k === 'sticker' ? sec[2].map(([t, col]) => `<button class="vst" data-g="${t}|${col}" style="--c:${col}">${t}</button>`).join('')
    : sec[2].split(' ').filter(Boolean).map(g => `<button class="vg ${k === 'icon' ? 'mono' : ''}" data-g="${g}">${k === 'icon' ? g + '︎' : g}</button>`).join('');
  const faSvg = id => { const f = FA[id]; return f ? `<svg viewBox="0 0 ${f[0]} ${f[1]}" class="fa"><path d="${f[2]}"/></svg>` : ''; };
  const tabsHtml = k => lockKind ? '' : `<div class="vp-tabs">${[['emoji', 'Emoji'], ['sticker', 'Stiker'], ['icon', 'Ikon']].map(([v, n]) => `<button data-k="${v}" class="${v === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
  function render(k) {
    kind = k;
    if (k === 'icon') {
      el.innerHTML = `<div class="vp-head">${FA_CATS.map((sec, i) => `<button data-jump="${i}">${faSvg(sec[1])}</button>`).join('')}<span class="spacer"></span><button data-x="close" class="vp-x">✕</button></div>
        <div class="vp-body">${FA_CATS.map((sec, i) => `<div class="vp-sec" data-sec="${i}">${sec[0].toUpperCase()}</div><div class="vp-grid icon">${sec[2].map(id => `<button class="vg" data-g="fa:${id}" title="${id.slice(2)}">${faSvg(id)}</button>`).join('')}</div>`).join('')}</div>${tabsHtml(k)}`;
      return;
    }
    const secs = VISUAL[k];
    el.innerHTML = `<div class="vp-head">${secs.map((sec, i) => `<button data-jump="${i}" class="${k === 'icon' ? 'mono' : ''}">${k === 'icon' ? sec[1] + '︎' : sec[1]}</button>`).join('')}<span class="spacer"></span><button data-x="close" class="vp-x">✕</button></div>
      <div class="vp-body">${secs.map((sec, i) => `<div class="vp-sec" data-sec="${i}">${sec[0].toUpperCase()}</div><div class="vp-grid ${k}">${items(k, sec)}</div>`).join('')}</div>
      ${lockKind ? '' : `<div class="vp-tabs">${[['emoji', 'Emoji'], ['sticker', 'Stiker'], ['icon', 'Ikon']].map(([v, n]) => `<button data-k="${v}" class="${v === k ? 'on' : ''}">${n}</button>`).join('')}</div>`}`;
  }
  render(kind);
  const close = () => { el.classList.add('out'); dim.classList.add('out'); setTimeout(() => { el.remove(); dim.remove(); }, 200); };
  // ketuk area abu-abu di luar panel → tutup
  dim.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); close(); });
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.x === 'close') return close();
    if (b.dataset.k) return render(b.dataset.k);
    if (b.dataset.jump != null) return el.querySelector(`[data-sec="${b.dataset.jump}"]`)?.scrollIntoView({ block: 'start' });
    if (b.dataset.g) { close(); onPick(kind, b.dataset.g); }
  });
}
function onSelect(d) {
  drawUI.reset(); drawUI.render(d);
  if (!$('#treePanel').classList.contains('hidden')) renderTree();
}
setInterval(() => { const c = chart(); if (c?.selected) drawUI.position(c.selected); }, 250);

// =====================================================================
// Layout & sinkronisasi
// =====================================================================
function layoutIcon(l) {
  const cells = { '1': [[1, 1, 1, 1]], '2h': [[1, 1, 1, 1], [2, 1, 1, 1]], '2v': [[1, 1, 1, 1], [1, 2, 1, 1]] };
  const tpl = { '1': '1fr/1fr', '2h': '1fr/1fr 1fr', '2v': '1fr 1fr/1fr', '3c': '1fr/1fr 1fr 1fr', '3r': '1fr 1fr 1fr/1fr', '3l': '1fr 1fr/1fr 1fr', '3t': '1fr 1fr/1fr 1fr', '4': '1fr 1fr/1fr 1fr', '4c': '1fr/repeat(4,1fr)', '4r': 'repeat(4,1fr)/1fr', '4l': 'repeat(3,1fr)/2fr 1fr', '6': '1fr 1fr/repeat(3,1fr)', '6v': 'repeat(3,1fr)/1fr 1fr', '8': '1fr 1fr/repeat(4,1fr)' }[l];
  const n = LAYOUT_N[l];
  const first = l === '3l' ? 'grid-row:span 2' : l === '3t' ? 'grid-column:span 2' : l === '4l' ? 'grid-row:span 3' : '';
  void cells;
  return `<button class="lg-btn ${state.layout === l ? 'on' : ''}" data-l="${l}" style="grid-template:${tpl}">${Array.from({ length: n }, (_, k) => `<i style="${k === 0 ? first : ''}"></i>`).join('')}</button>`;
}
function renderLayoutPanel() {
  $('#layoutGrid').innerHTML = Object.entries(LAYOUTS).map(([n, ls]) => `<h5>${n}</h5><div class="lg-row">${ls.map(layoutIcon).join('')}</div>`).join('');
}
$('#layoutGrid').onclick = e => {
  const b = e.target.closest('[data-l]'); if (!b) return;
  state.layout = b.dataset.l; save(); buildPanes(); renderHeader(); renderLayoutPanel();
};
$('#syncBtn').onclick = e => {
  const S = [['symbol', 'Simbol'], ['interval', 'Interval'], ['crosshair', 'Crosshair'], ['time', 'Waktu (geser bersama)']];
  const draw = () => '<div class="mh">Sinkronkan antar chart</div>' + S.map(([k, n]) => `<button class="mi" data-v="${k}" data-keep="1">${state.sync[k] ? '☑' : '☐'} ${n}</button>`).join('');
  popMenu(e.currentTarget, draw(), v => { state.sync[v] = !state.sync[v]; save(); $('#popMenu').innerHTML = draw(); });
};

// =====================================================================
// Pohon objek
// =====================================================================
function renderTree() {
  const p = act(), c = p.chart, cfg = p.cfg;
  const studies = cfg.studies.map(s => `<div class="tree-row ${s.hidden ? 'dim' : ''}" data-study="${s.id}">
      ${icon(IC.ind)}<span class="nm">${esc(indicatorLabel(s))}</span>
      <button class="icon-btn" data-t="seye" title="Tampil/sembunyi">${icon(s.hidden ? IC.eyeoff : IC.eye)}</button>
      <button class="icon-btn" data-t="sdel" title="Hapus">${icon(IC.trash)}</button></div>`).join('');
  const draws = c.drawings.slice().reverse().map(d => `<div class="tree-row ${d.hidden ? 'dim' : ''} ${c.selected === d ? 'on' : ''}" data-draw="${d.id}">
      ${icon(TOOLS[d.tool].icon)}<span class="nm">${esc(d.name || TOOLS[d.tool].name)}${d.text ? ': ' + esc(d.text) : ''}</span>
      <button class="icon-btn" data-t="deye" title="Tampil/sembunyi">${icon(d.hidden ? IC.eyeoff : IC.eye)}</button>
      <button class="icon-btn" data-t="dlock" title="Kunci">${icon(d.locked ? IC.lock : IC.unlock)}</button>
      <button class="icon-btn" data-t="ddel" title="Hapus">${icon(IC.trash)}</button></div>`).join('');
  $('#treeList').innerHTML = `<div class="tree-row">${icon(IC.candle)}<span class="nm"><b>${cfg.symbol} · ${BROKERS[cfg.broker]}, ${TF_SHORT[cfg.tf]}</b></span></div>
    ${studies}${draws || '<p class="note">Belum ada gambar</p>'}`;
}
$('#treeList').onclick = e => {
  const p = act(), c = p.chart, row = e.target.closest('.tree-row'); if (!row) return;
  const t = e.target.closest('[data-t]')?.dataset.t;
  if (row.dataset.study) {
    const s = p.cfg.studies.find(x => x.id === row.dataset.study);
    if (t === 'seye') s.hidden = !s.hidden;
    else if (t === 'sdel') p.cfg.studies.splice(p.cfg.studies.indexOf(s), 1);
    else return openStudySettings(p, s.id);
    save(); c.invalidate();
  } else if (row.dataset.draw) {
    const d = c.drawings.find(x => x.id === row.dataset.draw);
    if (t === 'deye') { c.snapshot(); d.hidden = !d.hidden; if (d.hidden && c.selected === d) { c.selected = null; onSelect(null); } c.commit(); }
    else if (t === 'dlock') { c.snapshot(); d.locked = !d.locked; c.commit(); }
    else if (t === 'ddel') c.removeDrawing(d);
    else if (!d.hidden) { c.selected = d; onSelect(d); c.invalidate(); }
  }
  renderTree();
};

// =====================================================================
// Indikator, metrik dan strategi
// =====================================================================
const IND_GROUPS = {
  tren: ['sma', 'ema', 'wma', 'bb', 'vwap', 'ichimoku', 'supertrend', 'pivots', 'structure'],
  osilator: ['rsi', 'macd', 'stoch', 'cci', 'adx'],
  volume: ['volume', 'obv', 'vwap'], volatilitas: ['atr', 'bb', 'supertrend'],
};
let indNav = 'teknikal', indChip = 'all';
function openIndicators() { $('#indModal').classList.remove('hidden'); $('#indSearch').value = ''; renderIndModal(); }
$('#closeInd').onclick = () => $('#indModal').classList.add('hidden');
$('#indModal').onclick = e => { if (e.target.id === 'indModal') $('#indModal').classList.add('hidden'); };
$('#indSearch').oninput = renderIndModal;
function renderIndModal() {
  const nav = [['PRIBADI', [['skrip', 'Skrip saya', IC.code], ['favorit', 'Favorit', IC.star], ['template', 'Template', IC.tpl], ['aktif', 'Di chart ini', IC.layers]]], ['BAWAAN', [['teknikal', 'Teknikal', IC.ind]]]];
  $('#indNav').innerHTML = nav.map(([h, items]) => `<h6>${h}</h6>` + items.map(([k, n, ic]) => `<button data-nav="${k}" class="${indNav === k ? 'on' : ''}">${icon(ic)}${n}</button>`).join('')).join('');
  const q = $('#indSearch').value.trim().toLowerCase(), cfg = act().cfg;
  $('#indChips').innerHTML = indNav === 'teknikal' && !q ? [['all', 'Seluruh'], ['tren', 'Tren'], ['osilator', 'Osilator'], ['volume', 'Volume'], ['volatilitas', 'Volatilitas']].map(([k, n]) => `<button data-chip="${k}" class="${indChip === k ? 'on' : ''}">${n}</button>`).join('') : '';
  const row = (k, d) => `<div class="ind-row" data-add="${k}"><button class="st ${state.indFav.includes(k) ? 'fav' : ''}" data-fav="${k}" title="Favorit">★</button>
    <div class="nm">${esc(d.name)}<small>${d.pane === 'sub' ? 'Pane terpisah' : 'Di chart utama'}</small></div><span class="tag">+ Tambah</span></div>`;
  let html = '';
  if (q || indNav === 'teknikal' || indNav === 'favorit') {
    html = Object.entries(INDICATORS).filter(([k, d]) => (!q || d.name.toLowerCase().includes(q)) && (q || indNav !== 'favorit' || state.indFav.includes(k)) && (q || indNav !== 'teknikal' || (!d.script && (indChip === 'all' || IND_GROUPS[indChip].includes(k))))).map(([k, d]) => row(k, d)).join('')
      || `<div class="empty">${indNav === 'favorit' ? 'Belum ada favorit. Ketuk ★ pada indikator.' : 'Tidak ditemukan.'}</div>`;
  } else if (indNav === 'skrip') {
    const list = pine.list();
    html = list.length ? `<button class="primary block pine-new" data-pnew="1">${icon(IC.plus)} Buat skrip</button>` + list.slice().sort((a, b) => (b.updated || 0) - (a.updated || 0)).map(sc => {
      const d = INDICATORS['pine_' + sc.id], on = pine.isOnChart(sc.id);
      return `<div class="ind-row" data-pid="${sc.id}"><div class="nm">${esc(sc.name)}<small>${d?.error ? '<span class="err">Error — buka untuk memperbaiki</span>' : d?.pane === 'main' ? 'Di chart utama' : 'Pane terpisah'}${on ? ' · di chart' : ''}</small></div>
        <span class="tag" data-pa="add">+ Tambah</span><button class="icon-btn" data-pa="edit" title="Edit kode">${icon(IC.code)}</button><button class="icon-btn" data-pa="del" title="Hapus">${icon(IC.trash)}</button></div>`;
    }).join('') : `<div class="empty-al pine-empty">${icon(IC.code)}<b>Belum ada skrip pribadi</b>Mulailah membuat indikator Anda sendiri dengan Pine Script — tulis kodenya, dan hasilnya langsung tampil di chart.<br><button class="primary" data-pnew="1">Buat skrip</button></div>`;
  } else if (indNav === 'aktif') {
    html = cfg.studies.filter(s => INDICATORS[s.type]).map(s => `<div class="ind-row" data-id="${s.id}"><div class="nm">${esc(indicatorLabel(s))}<small>${INDICATORS[s.type].pane === 'sub' ? 'Pane terpisah' : 'Di chart utama'}</small></div>
      <button class="icon-btn" data-a="eye" title="Tampil/sembunyi">${icon(s.hidden ? IC.eyeoff : IC.eye)}</button>
      <button class="icon-btn" data-a="set" title="Pengaturan">${icon(IC.gear)}</button>
      <button class="icon-btn" data-a="del" title="Hapus">${icon(IC.trash)}</button></div>`).join('') || '<div class="empty">Belum ada indikator di chart ini.</div>';
  } else if (indNav === 'template') {
    html = `<button class="primary block" data-tsave="1">Simpan indikator chart ini sebagai template</button>` + (state.indTemplates.map((t, k) => `<div class="ind-row" data-tpl="${k}"><div class="nm">${esc(t.name)}<small>${t.studies.map(s => INDICATORS[s.type]?.short).join(', ')}</small></div>
      <span class="tag">Terapkan</span><button class="icon-btn" data-tdel="${k}" title="Hapus">${icon(IC.trash)}</button></div>`).join('') || '<div class="empty">Belum ada template indikator.</div>');
  }
  $('#indList').innerHTML = html;
}
$('#indNav').onclick = e => { const b = e.target.closest('[data-nav]'); if (b) { indNav = b.dataset.nav; renderIndModal(); } };
$('#indChips').onclick = e => { const b = e.target.closest('[data-chip]'); if (b) { indChip = b.dataset.chip; renderIndModal(); } };
$('#indList').onclick = e => {
  const p = act(), cfg = p.cfg;
  const fav = e.target.closest('[data-fav]');
  if (fav) { const k = fav.dataset.fav; state.indFav = state.indFav.includes(k) ? state.indFav.filter(x => x !== k) : [...state.indFav, k]; save(); return renderIndModal(); }
  if (e.target.closest('[data-tsave]')) {
    if (!cfg.studies.length) return toast('Belum ada indikator di chart ini');
    const name = prompt('Nama template indikator:', `Template ${state.indTemplates.length + 1}`);
    if (name) { state.indTemplates.push({ name, studies: cfg.studies.map(s => ({ type: s.type, params: { ...s.params } })) }); save(); renderIndModal(); }
    return;
  }
  if (e.target.closest('[data-pnew]')) return pine.open(null);
  const prow = e.target.closest('[data-pid]');
  if (prow) {
    const id = prow.dataset.pid, pa = e.target.closest('[data-pa]')?.dataset.pa || 'edit';
    if (pa === 'edit') return pine.open(id);
    if (pa === 'del') { if (pine.del(id)) { renderIndModal(); } return; }
    const def = INDICATORS['pine_' + id];
    if (def?.error) { toast('Skrip masih error — buka editor untuk memperbaiki'); return pine.open(id); }
    cfg.studies.push({ id: uid(), type: 'pine_' + id, params: studyParams('pine_' + id) }); save(); p.chart.invalidate(); toast(`${def.name} ditambahkan`); return renderIndModal();
  }
  const tdel = e.target.closest('[data-tdel]'); if (tdel) { state.indTemplates.splice(+tdel.dataset.tdel, 1); save(); return renderIndModal(); }
  const tpl = e.target.closest('[data-tpl]');
  if (tpl) { cfg.studies = state.indTemplates[+tpl.dataset.tpl].studies.map(s => ({ id: uid(), type: s.type, params: { ...s.params } })); p.chart.studies = cfg.studies; save(); p.chart.invalidate(); toast('Template diterapkan'); return; }
  const add = e.target.closest('[data-add]');
  if (add) { cfg.studies.push({ id: uid(), type: add.dataset.add, params: studyParams(add.dataset.add) }); save(); p.chart.invalidate(); toast(`${INDICATORS[add.dataset.add].name} ditambahkan`); return; }
  const row = e.target.closest('[data-id]'), a = e.target.closest('[data-a]')?.dataset.a; if (!row || !a) return;
  const s = cfg.studies.find(x => x.id === row.dataset.id);
  if (a === 'eye') s.hidden = !s.hidden;
  if (a === 'del') cfg.studies.splice(cfg.studies.indexOf(s), 1);
  if (a === 'set') return openStudySettings(p, s.id);
  save(); p.chart.invalidate(); renderIndModal();
};
function openStudySettings(pane, id) { studyUI.open(pane, id); }
const studyParams = k => ({ ...defaultParams(k), ...(state.studyDefaults?.[k] || {}) });

// ---------- Form generik (dengan tab opsional) ----------
function openForm(title, fields, onSave, extra = [], onLive) {
  $('#formTitle').textContent = title;
  const tabs = [...new Set(fields.map(f => f.tab).filter(Boolean))];
  let tab = tabs[0];
  const fieldHtml = f => {
    const v = f.value ?? f.def, hid = f.tab && f.tab !== tab ? 'hidden' : '';
    if (f.type === 'bool') return `<label class="chk ${hid}" data-tab="${f.tab || ''}"><input type="checkbox" data-k="${f.key}" ${v ? 'checked' : ''}/> ${esc(f.label)}</label>`;
    if (f.type === 'select') return `<label class="${hid}" data-tab="${f.tab || ''}">${esc(f.label)}<select data-k="${f.key}">${f.options.map(o => { const [ov, ol] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(ov)}" ${String(ov) === String(v) ? 'selected' : ''}>${esc(ol)}</option>`; }).join('')}</select></label>`;
    if (f.type === 'color') return `<label class="${hid}" data-tab="${f.tab || ''}">${esc(f.label)}<input type="color" data-k="${f.key}" value="${esc(v)}"/></label>`;
    if (f.type === 'text') return `<label class="${hid}" data-tab="${f.tab || ''}">${esc(f.label)}<input data-k="${f.key}" value="${esc(v ?? '')}" placeholder="${esc(f.placeholder || '')}"/></label>`;
    if (f.type === 'heading') return `<div class="fsec ${hid}" data-tab="${f.tab || ''}">${esc(f.label)}</div>`;
    return `<label class="${hid}" data-tab="${f.tab || ''}">${esc(f.label)}<input type="number" inputmode="decimal" data-k="${f.key}" value="${v}" ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''} step="${f.step || 'any'}"/></label>`;
  };
  $('#formTabs').classList.toggle('hidden', !tabs.length);
  $('#formTabs').innerHTML = tabs.map(t => `<button data-ft="${t}" class="${t === tab ? 'on' : ''}">${t}</button>`).join('');
  $('#formTabs').onclick = e => {
    const b = e.target.closest('[data-ft]'); if (!b) return; tab = b.dataset.ft;
    $('#formTabs').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    $('#formBody').querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('hidden', !!x.dataset.tab && x.dataset.tab !== tab));
  };
  $('#formBody').innerHTML = fields.map(fieldHtml).join('');
  const read = () => {
    const vals = {};
    for (const f of fields) {
      if (f.type === 'heading') continue;
      const el = $('#formBody').querySelector(`[data-k="${f.key}"]`);
      let v = f.type === 'bool' ? el.checked : el.value;
      if (f.type === 'number') { v = parseFloat(String(v).replace(',', '.')); if (!isFinite(v)) v = f.def; if (f.min != null) v = Math.max(f.min, v); if (f.max != null) v = Math.min(f.max, v); }
      vals[f.key] = v;
    }
    return vals;
  };
  $('#formBody').oninput = $('#formBody').onchange = () => onLive?.(read());
  $('#formActions').innerHTML = extra.map(([n], k) => `<button class="ghost" data-x="${k}">${n}</button>`).join('') + '<span class="spacer"></span><button class="ghost" data-x="cancel">Batal</button><button class="primary" data-x="ok">Ok</button>';
  $('#formActions').onclick = e => {
    const x = e.target.closest('[data-x]')?.dataset.x; if (x == null) return;
    if (x === 'ok') { if (onSave(read()) === false) return; }
    else if (x === 'cancel') formCancel?.();
    else extra[+x][1]();
    $('#formModal').classList.add('hidden');
  };
  $('#formModal').classList.remove('hidden');
}
let formCancel = null;
$('#closeForm').onclick = () => { formCancel?.(); $('#formModal').classList.add('hidden'); };
$('#formModal').onclick = e => { if (e.target.id === 'formModal') { formCancel?.(); $('#formModal').classList.add('hidden'); } };

// ---------- Menu judul simbol (ketuk "Gold / U.S. Dollar · 5m · OANDA" di kiri atas) ----------
function copyText(t) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(t).catch(() => fallback());
  return fallback();
  function fallback() { const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); } catch { /* */ } a.remove(); }
}
function pasteDrawing() {
  const c = chart(), cfg = act().cfg;
  if (!clipDrawing) return toast('Belum ada gambar yang disalin');
  const d = JSON.parse(JSON.stringify(clipDrawing.d)); d.id = uid();
  const last = c.candles.at(-1);
  if (clipDrawing.symbol === cfg.symbol) d.points.forEach(p => { p.t += c.tfMs * 5; });
  else if (last) {
    // simbol berbeda: geser agar berada di sekitar harga & waktu terakhir
    const avgP = d.points.reduce((a, p) => a + p.p, 0) / d.points.length, maxT = Math.max(...d.points.map(p => p.t));
    const k = last.c / avgP;
    d.points.forEach(p => { p.p *= k; p.t += last.t - maxT; });
  }
  c.snapshot(); c.drawings.push(d); c.selected = d; c.commit(); onSelect(d);
  toast('Gambar ditempel');
}
function symbolMenu(pane, titleEl) {
  const c = pane.chart, cfg = pane.cfg, last = c.candles.at(-1);
  const price = last ? c.fmt(last.c) : '—';
  // bingkai di sekitar judul + tombol ⋯
  const bar = $('#symBar'), r = titleEl.getBoundingClientRect(), wr = $('#chartWrap').getBoundingClientRect();
  bar.innerHTML = `<span class="sbn">${titleEl.textContent}</span><button class="icon-btn" title="Lainnya">${icon(IC.more)}</button>`;
  bar.style.left = r.left - wr.left - 6 + 'px'; bar.style.top = r.top - wr.top - 5 + 'px';
  bar.classList.remove('hidden');
  const I = {
    alert: 'M12 13m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0 M12 9V13L14 15 M5 3L2 6 M19 3L22 6 M18 18h5 M20.5 15.5v5',
    ind: 'M3 20V14 M7 20V10 M11 20V13 M15 20V8 M19 6V12 M16 9H22', info: IC.info, layers: IC.layers, eye: IC.eye, eyeoff: IC.eyeoff, gear: 'M12 2L20.7 7V17L12 22L3.3 17V7Z M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
    copy: 'M8 8H20V20H8Z M4 16V4H16', paste: 'M8 4H6V21H18V4H16 M9 2H15V6H9Z',
  };
  const mi = (v, ic, t, sub = '') => `<button class="mi" data-v="${v}">${ic ? icon(ic) : '<span style="width:20px"></span>'}<span>${t}</span>${sub ? '<span class="x">›</span>' : ''}</button>`;
  const main = () => mi('alert', I.alert, `Tambahkan peringatan untuk ${cfg.symbol} pada ${price}…`) +
    mi('ind', I.ind, `Tambah Indikator/Strategi pada ${cfg.symbol}…`) + '<hr>' +
    mi('info', I.info, 'Info simbol…') + '<hr>' +
    mi('copy', I.copy, `Salin harga ${price}`) + mi('paste', I.paste, clipDrawing ? `Tempel gambar (${TOOLS[clipDrawing.d.tool]?.name || 'gambar'})` : 'Tempel') + '<hr>' +
    mi('order', I.layers, 'Urutan visual', 1) +
    mi('hide', c.hideSeries ? I.eye : I.eyeoff, c.hideSeries ? 'Tampilkan' : 'Sembunyikan') + '<hr>' +
    mi('settings', I.gear, 'Pengaturan…');
  const open = html => popMenu(bar, html, v => {
    if (v === 'order') return setTimeout(() => open(`<button class="mi" data-v="back">‹ Urutan visual</button><hr>` +
      `<button class="mi ${c.seriesOnTop ? 'on' : ''}" data-v="front">Bawa ke depan (di atas gambar)</button><button class="mi ${!c.seriesOnTop ? 'on' : ''}" data-v="behind">Kirim ke belakang (di bawah gambar)</button>`));
    if (v === 'back') return setTimeout(() => open(main()));
    bar.classList.add('hidden');
    if (v === 'alert') editAlert(null);
    if (v === 'ind') openIndicators();
    if (v === 'info') hubAction('detail');
    if (v === 'copy' && last) { copyText(c.fmt(last.c).replace(/\./g, '').replace(',', '.')); toast(`Harga ${price} disalin`); }
    if (v === 'paste') pasteDrawing();
    if (v === 'front' || v === 'behind') { c.seriesOnTop = v === 'front'; c.invalidate(); }
    if (v === 'hide') { c.hideSeries = !c.hideSeries; c.invalidate(); toast(c.hideSeries ? 'Seri harga disembunyikan' : 'Seri harga ditampilkan'); }
    if (v === 'settings') openChartSettings('simbol');
  });
  open(main());
  bar.querySelector('button').onclick = () => open(main());
}
document.addEventListener('pointerdown', e => {
  if (!e.target.closest('#symBar') && !e.target.closest('#popMenu')) $('#symBar').classList.add('hidden');
}, true);

// ---------- Pengaturan chart (dialog bermenu kiri; juga dibuka dengan ketuk 2x pada chart) ----------
const paper = initPaper({ chart, cfg: () => act().cfg, state, save, toast, onChange: () => renderReplayBar(), openForm: (...a) => { formCancel = null; openForm(...a); }, fmt: v => chart().fmt(v) });
$('#closePaper').onclick = () => $('#paperPanel').classList.add('hidden');
const pine = initPineUI({
  state, save, toast, act, uid, popMenu, allPanes: () => panes,
  userId: () => auth.user?.id,
  owner: () => (auth.user?.email || '').split('@')[0] || 'saya',
  cloud: () => ds.mode === 'cloud' && auth.user ? sbClient() : null,
  onChange: () => { if (!$('#indModal').classList.contains('hidden')) renderIndModal(); },
});
// data simbol/timeframe lain untuk request.security di skrip Pine
setPineData((b, s, tf) => ds.candles(b, s, tf, 1500), () => panes.forEach(p => p.chart.invalidate()));
const studyUI = initStudyUI({ pane: act, state, save, toast, popMenu, uid });
const chartSettings = initSettings({
  state, save, toast,
  apply: () => panes.forEach(p => { applyChartLook(p.chart); p.updateLegend(); }),
  chartType: () => act().cfg.chartType,
  setChartType: v => { act().cfg.chartType = chart().chartType = v; chart().invalidate(); save(); },
});
function openChartSettings(sec) { chartSettings.open(sec); }

// =====================================================================
// Peringatan (harga & garis gambar)
// =====================================================================
const COND = { cross: 'Melintasi', up: 'Melintasi ke atas', down: 'Melintasi ke bawah', above: 'Di atas', below: 'Di bawah' };
let alerts = JSON.parse(localStorage.getItem('ac:alerts') || '[]');
let alertLog = JSON.parse(localStorage.getItem('ac:alertlog') || '[]');
let alertTab = 'list';
const lastSeen = new Map();
function saveAlerts() {
  localStorage.setItem('ac:alerts', JSON.stringify(alerts)); localStorage.setItem('ac:alertlog', JSON.stringify(alertLog.slice(0, 200)));
  syncAlerts(); if (!$('#alertPanel').classList.contains('hidden')) renderAlerts();
  bgSync();
}
// Kirim peringatan aktif + kredensial ke pemeriksa latar belakang Android (setiap ~15 menit saat aplikasi ditutup)
function bgSync() {
  if (!isNative()) return;
  const payload = alerts.filter(a => a.active).map(a => {
    const info = symInfo(a.symbol, a.broker), o = { id: a.id, symbol: a.symbol, broker: a.broker, code: info?.code, cond: a.cond, price: a.price, repeat: !!a.repeat, msg: a.msg || '', active: true, digits: info?.digits ?? 2 };
    if (a.drawId) {
      const d = JSON.parse(localStorage.getItem(`ac:drawings:${a.symbol}`) || '[]').find(x => x.id === a.drawId);
      if (!d) return null;
      const [p0, p1] = d.points;
      o.line = { t0: p0.t, p0: p0.p, slope: p1 && p1.t !== p0.t && !['hline', 'hray', 'pricelabel'].includes(d.tool) ? (p1.p - p0.p) / (p1.t - p0.t) : 0 };
      o.label = a.drawName || 'garis';
    }
    return o;
  }).filter(Boolean);
  const last = {};
  for (const [k, p] of lastSeen) last[k] = { t: Date.now(), p };
  bgDispatch('sync', { alerts: payload, creds: loadCreds(), last });
}
// Ambil peringatan yang terpicu di latar belakang saat aplikasi dibuka lagi
async function bgPull() {
  const r = await bgDispatch('pull');
  const tr = r?.triggered || [];
  if (!tr.length) return;
  for (const t of tr) {
    const a = alerts.find(x => x.id === t.id);
    if (a && !a.repeat) { a.active = false; a.triggeredAt = t.at; }
    alertLog.unshift({ t: t.at, msg: t.msg + ' (latar belakang)', symbol: t.symbol, broker: t.broker });
  }
  saveAlerts();
  toast(`${tr.length} peringatan terpicu saat aplikasi ditutup — lihat Peringatan › Log`, 6000);
}
initDraggable();
window.addEventListener('lc-redraw', () => { for (const c of allCharts()) c.invalidate(); });
// muat font tambahan lebih awal; gambar ulang chart setelah font siap
if (document.fonts) {
  document.fonts.addEventListener?.('loadingdone', () => window.dispatchEvent(new Event('lc-redraw')));
  Promise.all(['12px "Alegreya Sans SC Black"', '12px "JMH Typewriter"'].map(f => document.fonts.load(f).catch(() => null))).then(() => window.dispatchEvent(new Event('lc-redraw')));
}
document.addEventListener('visibilitychange', () => { if (document.hidden) bgSync(); else bgPull(); });
function syncAlerts() {
  for (const p of panes) { p.chart.alerts = alerts.filter(a => !a.drawId && a.symbol === p.cfg.symbol && a.broker === p.cfg.broker); p.chart.invalidate(); }
}
function lineLevel(a) {
  const p = panes.find(x => x.cfg.symbol === a.symbol && x.chart.candles.length);
  const d = p?.chart.drawings.find(x => x.id === a.drawId);
  return d ? p.chart.lineValueAt(d, p.chart.tToI(Date.now())) : null;
}
function checkAlerts(symbol, broker, price) {
  if (price == null) return;
  const key = `${symbol}|${broker}`, prev = lastSeen.get(key);
  lastSeen.set(key, price);
  let changed = false;
  for (const a of alerts) {
    if (!a.active || a.symbol !== symbol || a.broker !== broker) continue;
    const lvl = a.drawId ? lineLevel(a) : a.price;
    if (lvl == null) continue;
    const pl = a.drawId ? a._prevLvl ?? lvl : lvl; a._prevLvl = lvl;
    const hit = {
      cross: prev != null && ((prev < pl && price >= lvl) || (prev > pl && price <= lvl)),
      up: prev != null && prev < pl && price >= lvl, down: prev != null && prev > pl && price <= lvl,
      above: price > lvl, below: price < lvl,
    }[a.cond];
    if (!hit) continue;
    a.active = !!a.repeat; a.triggeredAt = Date.now(); changed = true;
    const dg = symInfo(symbol)?.digits ?? 2;
    const what = a.drawId ? `${a.drawName || 'garis'} (${fmtP(lvl, dg)})` : fmtP(lvl, dg);
    const msg = `${symbol} ${COND[a.cond].toLowerCase()} ${what} — harga ${fmtP(price, dg)}${a.msg ? '. ' + a.msg : ''}`;
    alertLog.unshift({ t: Date.now(), msg, symbol, broker });
    toast('⏰ ' + msg, 8000); notify('⏰ Peringatan LokiChart', msg);
  }
  if (changed) saveAlerts();
}
$('#newAlert').onclick = () => editAlert(null);
$('#alertSearch').oninput = renderAlerts;
document.querySelector('#alertPanel .seg2').onclick = e => { const b = e.target.closest('[data-at]'); if (!b) return; alertTab = b.dataset.at; document.querySelectorAll('#alertPanel .seg2 button').forEach(x => x.classList.toggle('on', x === b)); renderAlerts(); };
function renderAlerts() {
  const q = $('#alertSearch').value.trim().toUpperCase();
  if (alertTab === 'log') {
    const l = alertLog.filter(x => !q || x.msg.toUpperCase().includes(q));
    $('#alertList').innerHTML = l.map(x => `<div class="tree-row"><span class="nm">${esc(x.msg)}<small>${new Date(x.t).toLocaleString('id-ID')}</small></span></div>`).join('') || `<div class="empty-al">${icon(IC.alarmBig)}<b>Log masih kosong</b>Peringatan yang terpicu akan tercatat di sini.</div>`;
    return;
  }
  const l = alerts.filter(a => !q || a.symbol.includes(q) || (a.msg || '').toUpperCase().includes(q));
  $('#alertList').innerHTML = l.slice().reverse().map(a => {
    const dg = symInfo(a.symbol)?.digits ?? 2;
    return `<div class="tree-row ${a.active ? '' : 'dim'}" data-id="${a.id}"><span class="nm"><b>${a.symbol}</b> · ${BROKERS[a.broker]}
      <small>${COND[a.cond]} ${a.drawId ? esc(a.drawName || 'garis gambar') : fmtP(a.price, dg)}${a.msg ? ' — ' + esc(a.msg) : ''} · ${a.active ? 'Aktif' : a.triggeredAt ? 'Terpicu' : 'Dijeda'}</small></span>
      <button class="icon-btn" data-a="toggle" title="Aktif/jeda">${icon(a.active ? IC.pause : IC.play)}</button>
      <button class="icon-btn" data-a="edit" title="Ubah">${icon(IC.gear)}</button>
      <button class="icon-btn" data-a="del" title="Hapus">${icon(IC.trash)}</button></div>`;
  }).join('') || `<div class="empty-al">${icon(IC.alarmBig)}<b>Belum ada peringatan di sini</b>Buat peringatan untuk menerima notifikasi saat pasar bergerak sesuai kriteria Anda.</div>`;
}
$('#alertList').onclick = e => {
  const row = e.target.closest('[data-id]'), a = e.target.closest('[data-a]')?.dataset.a; if (!row || !a) return;
  const al = alerts.find(x => x.id === row.dataset.id);
  if (a === 'del') alerts.splice(alerts.indexOf(al), 1);
  if (a === 'toggle') { al.active = !al.active; if (al.active) al.triggeredAt = null; }
  if (a === 'edit') return editAlert(al);
  saveAlerts();
};
function editAlert(al, drawing) {
  const cfg = act().cfg, last = chart().candles.at(-1)?.c;
  const d = drawing || (al?.drawId ? chart().drawings.find(x => x.id === al.drawId) : null);
  const isLine = !!(d || al?.drawId);
  const symOpts = SYMBOLS.map(s => [`${s.symbol}|${s.broker}`, `${s.symbol} · ${BROKERS[s.broker]}`]);
  const fields = [];
  if (!isLine) fields.push({ key: 'sym', label: 'Simbol', type: 'select', options: symOpts, value: al ? `${al.symbol}|${al.broker}` : `${cfg.symbol}|${cfg.broker}` });
  fields.push({ key: 'cond', label: 'Kondisi', type: 'select', options: Object.entries(COND).filter(([k]) => !isLine || ['cross', 'up', 'down'].includes(k)), value: al?.cond || 'cross' });
  if (!isLine) fields.push({ key: 'price', label: 'Harga', type: 'number', value: al?.price ?? last ?? 0, step: 'any' });
  fields.push({ key: 'repeat', label: 'Picu setiap kali (tidak hanya sekali)', type: 'bool', value: !!al?.repeat });
  fields.push({ key: 'msg', label: 'Pesan (opsional)', type: 'text', value: al?.msg || '' });
  formCancel = null;
  openForm(isLine ? `Peringatan: ${d ? (d.name || TOOLS[d.tool].name) : al.drawName}` : al ? 'Ubah peringatan' : 'Buat peringatan', fields, v => {
    const [symbol, broker] = isLine ? [al?.symbol || cfg.symbol, al?.broker || cfg.broker] : v.sym.split('|');
    const base = { symbol, broker, cond: v.cond, msg: v.msg, repeat: v.repeat, active: true, triggeredAt: null };
    if (isLine) Object.assign(base, { drawId: d?.id || al.drawId, drawName: d ? (d.name || TOOLS[d.tool].name) : al.drawName });
    else base.price = v.price;
    if (al) Object.assign(al, base); else alerts.push({ id: uid(), created: Date.now(), ...base });
    saveAlerts(); askNotifyPermission(); toast('Peringatan disimpan');
  }, al ? [['Hapus', () => { alerts.splice(alerts.indexOf(al), 1); saveAlerts(); }]] : []);
}
setInterval(async () => {
  const shown = new Set(panes.map(p => `${p.cfg.symbol}|${p.cfg.broker}`));
  const keys = [...new Set(alerts.filter(a => a.active).map(a => `${a.symbol}|${a.broker}`))].filter(k => !shown.has(k));
  const now = Date.now();
  for (const k of keys) {
    const [s, b] = k.split('|');
    if (isExness(b) && (document.hidden || now - (lastAlertAt[k] || 0) < 30000)) continue;
    lastAlertAt[k] = now;
    try { const d = await ds.candles(b, s, '1m', 2); checkAlerts(s, b, d.candles.at(-1)?.c); } catch { /* */ }
  }
}, 10000);

// =====================================================================
// Replay
// =====================================================================
let replayTimer = null, replaySpeed = 1;
const RP_IC = { pick: 'M4 4V20 M20 12H8 M12 8L8 12L12 16', rt: 'M5 4L15 12L5 20Z M19 4V20 M22 4V20' };
function replayToggle() {
  const c = chart();
  if (c.replay || c.tool === 'replay') return stopReplay();
  c.replaySel = null;
  c.setTool('replay');
  document.body.classList.add('replaying');
  toast('Geser garis biru ke bar awal, lalu ketuk ✂ atau ▶', 3000);
  renderReplayBar();
}
function stopReplay() {
  clearInterval(replayTimer); replayTimer = null;
  const c = chart();
  if (c.replay) paper.endSession();
  c.stopReplay(); c.replaySel = null;
  if (c.tool === 'replay') c.setTool(null);
  document.body.classList.remove('replaying');
  renderReplayBar();
}
function startFromSelection() {
  const c = chart();
  if (c.replaySel == null) return;
  const i = c.replaySel;
  c.setTool(null); c.startReplay(i);
  renderReplayBar();
}
function stepReplay() {
  if (!chart().replayStep(1)) { clearInterval(replayTimer); replayTimer = null; toast('Replay mencapai bar terakhir'); }
  renderReplayBar();
}
function setPlaying(on) {
  clearInterval(replayTimer); replayTimer = null;
  if (on) replayTimer = setInterval(stepReplay, 1000 / replaySpeed);
  renderReplayBar();
}
function renderReplayBar() {
  const c = chart(), bar = $('#replayBar'), sel = c?.tool === 'replay', on = !!(c?.replay || sel);
  bar.classList.toggle('hidden', !on);
  document.body.classList.toggle('replaying', on);
  $('#tradePanel').classList.toggle('hidden', !on || state.tradePanel === false);
  $('#tradePanel').classList.toggle('off', !c?.replay);
  $('#tradePanel .tp-qty').textContent = String(paper.units()).replace('.', ',');
  if (on !== renderReplayBar.lastOn) { renderReplayBar.lastOn = on; requestAnimationFrame(() => panes.forEach(p => p.chart.resize())); }
  if (!on) { clearInterval(replayTimer); replayTimer = null; return; }
  const cfg = act().cfg, playing = !!replayTimer;
  const btn = (r, ic, title, { act: a = false, dis = false } = {}) => `<button class="icon-btn ${a ? 'on' : ''}" data-r="${r}" title="${title}" ${dis ? 'disabled' : ''}>${icon(ic)}</button>`;
  bar.innerHTML = `${btn('pick', RP_IC.pick, 'Pilih bar awal', { act: sel })}
    ${btn('play', playing ? IC.pause : IC.play, sel ? 'Mulai replay dari garis biru' : playing ? 'Jeda' : 'Putar')}
    ${btn('step', IC.step, 'Maju 1 bar', { dis: sel })}
    <button class="rp-txt" data-r="speed" title="Kecepatan">${replaySpeed}x</button>
    <button class="rp-txt" data-r="tf" title="Interval">${TF_SHORT[cfg.tf]}</button>
    ${btn('rt', RP_IC.rt, 'Lompat ke waktu nyata (akhiri replay)', { dis: sel })}
    <span class="spacer"></span>
    ${c.replay ? paper.summaryChip() : ''}
    ${btn('set', 'M12 2L20.7 7V17L12 22L3.3 17V7Z M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0', 'Pengaturan replay')}
    ${btn('exit', IC.close, 'Tutup replay')}`;
}
// Ketukan andal: aksi dijalankan saat jari dilepas di tombol yang sama (tidak bergantung pada event klik)
function onTap(root, sel, handler) {
  let down = null;
  root.addEventListener('pointerdown', e => { down = e.target.closest(sel); });
  root.addEventListener('pointerup', e => {
    const b = e.target.closest(sel);
    if (b && b === down) { down = null; handler({ target: e.target, currentTarget: root }); }
  });
  root.addEventListener('pointercancel', () => { down = null; });
}
onTap($('#replayBar'), '[data-r], [data-p]', e => replayBarAction(e));
function replayBarAction(e) {
  if (e.target.closest('[data-p=panel]')) return paper.open();
  const b = e.target.closest('[data-r]'); if (!b || b.disabled) return;
  const r = b.dataset.r, c = chart();
  if (r === 'exit' || r === 'rt') return stopReplay();
  if (r === 'pick') {
    if (c.tool === 'replay') return;
    setPlaying(false);
    const idx = c.replay ? c.replay.idx : null;
    if (c.replay) { paper.endSession(); c.stopReplay(true); }
    c.replaySel = idx; c.setTool('replay');
    toast('Geser garis biru ke bar awal, lalu ketuk ✂ atau ▶', 2500);
    return renderReplayBar();
  }
  if (r === 'play') { if (c.tool === 'replay') return startFromSelection(); return setPlaying(!replayTimer); }
  if (r === 'step') return stepReplay();
  if (r === 'speed') return popMenu(b, '<div class="mh">Kecepatan</div>' + [0.5, 1, 2, 3, 5, 10, 25].map(v => `<button class="mi ${v === replaySpeed ? 'on' : ''}" data-v="${v}">${v}x</button>`).join(''), v => { replaySpeed = +v; setPlaying(!!replayTimer); });
  if (r === 'tf') return popMenu(b, '<div class="mh">Interval</div>' + TFS().map(([v, n]) => `<button class="mi ${act().cfg.tf === v ? 'on' : ''}" data-v="${v}">${v} <span class="x">${n}</span></button>`).join(''), v => replayChangeTf(v));
  if (r === 'set') return openForm('Pengaturan replay', [
    { key: 'speed', label: 'Kecepatan', type: 'select', options: [0.5, 1, 2, 3, 5, 10, 25].map(v => [v, v + 'x']), value: replaySpeed },
    { key: 'units', label: 'Jumlah per order (unit)', type: 'number', value: paper.units(), min: 0.0001, max: 1e9, step: 'any' },
    { key: 'start', label: 'Saldo awal paper trading', type: 'number', value: state.paperStart || 10000, min: 1, max: 1e12 },
    { key: 'panel', label: 'Tampilkan panel trading (Jual / Beli)', type: 'bool', value: state.tradePanel !== false },
    { key: 'follow', label: 'Geser otomatis mengikuti candle (saat candle keluar dari tepi kanan)', type: 'bool', value: !!state.replayFollow },
  ], v => { replaySpeed = +v.speed; state.paperUnits = v.units; state.paperStart = v.start; state.tradePanel = v.panel; state.replayFollow = v.follow; for (const x of allCharts()) x.replayFollow = v.follow; save(); setPlaying(!!replayTimer); });
}
// ganti interval saat replay: lanjutkan dari waktu yang sama
async function replayChangeTf(tf) {
  const c = chart(), p = act(), wasSel = c.tool === 'replay';
  const t = c.replay ? c.candles.at(-1)?.t : c.candles[c.replaySel]?.t;
  setPlaying(false);
  p.cfg.tf = tf; remember(p.cfg); save(); renderHeader();
  await p.load();
  if (t == null || !c.candles.length) return renderReplayBar();
  let i = c.candles.length - 1; while (i > 0 && c.candles[i].t > t) i--;
  c.replaySel = Math.max(10, i);
  if (wasSel) c.setTool('replay'); else { c.setTool(null); c.startReplay(c.replaySel); }
  renderReplayBar();
}
// panel trading mengambang (Jual · jumlah · Beli · Ratakan)
onTap($('#tradePanel'), '[data-t]', e => {
  const t = e.target.closest('[data-t]')?.dataset.t; if (!t) return;
  if (t === 'qty') return paper.setUnits();
  if (!chart().replay) return toast('Mulai replay dulu (tekan ▶)', 1500);
  if (t === 'buy') paper.order(1);
  if (t === 'sell') paper.order(-1);
  if (t === 'flat') paper.flatten();
});
(() => {
  const tp = $('#tradePanel');
  tp.querySelector('.tp-drag').addEventListener('pointerdown', e => {
    e.preventDefault();
    const r = tp.getBoundingClientRect(), wr = $('#chartWrap').getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    const mv = ev => { tp.style.left = Math.max(0, Math.min(wr.width - r.width, ev.clientX - wr.left - dx)) + 'px'; tp.style.top = Math.max(0, Math.min(wr.height - r.height, ev.clientY - wr.top - dy)) + 'px'; tp.style.right = 'auto'; tp.style.bottom = 'auto'; };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
})();

// =====================================================================
// Pusat analisis
// =====================================================================
function renderHub() {
  const b = (id, n, ic, dis) => `<button data-h="${id}" ${dis ? 'disabled' : ''}>${icon(ic)}${n}</button>`;
  $('#hubBody').innerHTML = `<div class="hub-grid">${b('layout', 'Setup layout', IC.layout)}${b('save', 'Simpan layout', IC.save)}${b('open', 'Buka layout', IC.open)}${b('new', 'Buat baru', IC.plus)}${b('settings', 'Pengaturan chart', IC.gear)}${b('share', 'Bagikan gambar', IC.share)}</div>
    <div class="hub-sec">Info</div>
    <div class="hub-grid">${b('detail', 'Detail simbol', IC.info)}${b('tech', 'Teknikal', IC.gauge)}${b('fund', 'Fundamental', IC.chart, true)}</div>
    <div class="hub-sec">Lainnya</div>
    <div class="hub-grid">${b('alerts', 'Peringatan', IC.bell)}${b('tree', 'Pohon objek', IC.layers)}${b('help', 'Bantuan', IC.help)}</div>`;
}
$('#hubBody').onclick = e => { const h = e.target.closest('[data-h]')?.dataset.h; if (h) hubAction(h, e.target.closest('[data-h]')); };
function hubAction(h, anchorEl) {
  const cfg = act().cfg;
  if (h === 'layout') { togglePanel('layoutPanel', true); renderLayoutPanel(); }
  if (h === 'save') {
    const name = prompt('Nama layout:', `Layout ${state.layouts.length + 1}`);
    if (name) { state.layouts = state.layouts.filter(l => l.name !== name); state.layouts.push({ name, layout: state.layout, panes: JSON.parse(JSON.stringify(state.panes)) }); save(); toast('Layout disimpan'); }
  }
  if (h === 'open') {
    if (!state.layouts.length) return toast('Belum ada layout tersimpan');
    popMenu(anchorEl, '<div class="mh">Layout tersimpan</div>' + state.layouts.map((l, k) => `<button class="mi" data-v="${k}">${esc(l.name)} <span class="x">${LAYOUT_N[l.layout]} chart</span></button>`).join(''), v => {
      const l = state.layouts[+v]; state.layout = l.layout; state.panes = JSON.parse(JSON.stringify(l.panes)); state.active = 0; save();
      panes.forEach(p => p.destroy()); panes = []; $('#charts').innerHTML = ''; buildPanes(); renderHeader();
    });
  }
  if (h === 'new' && confirm('Buat layout baru (1 chart, tanpa indikator)?')) {
    state.layout = '1'; state.panes = [{ symbol: cfg.symbol, broker: cfg.broker, tf: cfg.tf, chartType: 'candles', studies: defStudies() }]; state.active = 0; save();
    panes.forEach(p => p.destroy()); panes = []; $('#charts').innerHTML = ''; buildPanes(); renderHeader();
  }
  if (h === 'settings') openChartSettings();
  if (h === 'share') doShare();
  if (h === 'detail') {
    const s = symInfo(cfg.symbol, cfg.broker);
    openForm('Detail simbol', [{ type: 'heading', label: `${s.symbol} — ${s.desc}` }, { type: 'heading', label: `Broker: ${BROKERS[cfg.broker]} · Jenis: ${s.type} · Desimal: ${s.digits}` }, { type: 'heading', label: `Sumber data: ${act().source === 'live' ? 'LIVE dari broker' : 'DEMO (sintetis)'}` }], () => {});
  }
  if (h === 'tech') {
    const r = technicalRating(chart().candles);
    if (!r) return toast('Data belum cukup');
    openForm(`Teknikal · ${cfg.symbol} ${TF_SHORT[cfg.tf]}`, [{ type: 'heading', label: `Rata-rata bergerak: ${r.ma.buy} beli · ${r.ma.sell} jual · Osilator: ${r.osc.buy} beli · ${r.osc.sell} jual` }], () => {});
    const cv = document.createElement('canvas'); cv.style.width = '100%'; $('#formBody').prepend(cv); drawGauge(cv, r.score, r.label);
  }
  if (h === 'alerts') { togglePanel('alertPanel', true); renderAlerts(); }
  if (h === 'tree') { togglePanel('treePanel', true); renderTree(); }
  if (h === 'help') toast('Lihat README di repo GitHub LokiChart untuk panduan lengkap', 4000);
};

// =====================================================================
// Keyboard
// =====================================================================
document.addEventListener('keydown', e => {
  if (e.target.matches('input, textarea, select') || state.page !== 'chart') return;
  const c = chart();
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? c.redo() : c.undo(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); c.redo(); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && c.selected) c.removeDrawing(c.selected);
  else if (e.key === 'Escape') { selectTool(null); c.pending = null; c.selected = null; onSelect(null); c.invalidate(); }
  else if (e.altKey && e.key.toLowerCase() === 't') selectTool('trendline');
  else if (e.altKey && e.key.toLowerCase() === 'h') selectTool('hline');
  else if (e.altKey && e.key.toLowerCase() === 'f') selectTool('fibret');
  else if (e.altKey && e.key.toLowerCase() === 'a') editAlert(null);
  else if (c.replay && e.key === 'ArrowRight') stepReplay();
  else if (c.tool === 'replay' && e.key === 'Enter') startFromSelection();
  else if (/^[a-z]$/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && $('#searchModal').classList.contains('hidden')) {
    openSearch(); $('#symSearch').value = e.key.toUpperCase(); renderSymList(); e.preventDefault();
  }
});

// =====================================================================
// Daftar pantau & ikhtisar
// =====================================================================
let ovSel = null;
const overview = new Overview($('#overview'), {
  fmt: fmtP, iconHtml: s => symIconHtml(s), brokers: BROKERS,
  onOpenChart: () => { if (ovSel) setSymbol(ovSel[0], ovSel[1]); showPage('chart'); },
  onBack: () => $('#pg-watch').classList.remove('detail'),
});
function showOverview() {
  const [s, b] = ovSel || [act().cfg.symbol, act().cfg.broker];
  const q = quotes[`${s}|${b}`];
  overview.show(symInfo(s, b), b, q?.last);
}
const quotes = {};
async function refreshQuotes() {
  if (document.hidden) return;
  const now = Date.now();
  await Promise.all(state.watchlist.map(async ([s, b]) => {
    const k = `${s}|${b}`;
    if (isExness(b) && quotes[k] && (state.page !== 'watch' || now - (lastQuoteAt[k] || 0) < 45000)) return;
    try {
      const d = await ds.candles(b, s, '1D', 2);
      const [p, c] = d.candles.length > 1 ? d.candles.slice(-2) : [d.candles[0], d.candles[0]];
      quotes[k] = { last: c.c, prev: p.c, digits: d.digits };
      lastQuoteAt[k] = Date.now();
      checkAlerts(s, b, c.c);
    } catch { /* abaikan */ }
  }));
  renderWatchlist();
}
const lastWl = {};
function renderWatchlist() {
  const sel = ovSel || [act()?.cfg.symbol, act()?.cfg.broker];
  const flash = {};
  for (const [s, b] of state.watchlist) { const k = `${s}|${b}`, q = quotes[k]; if (q && lastWl[k] != null && q.last !== lastWl[k]) flash[k] = q.last > lastWl[k] ? 'fl-up' : 'fl-dn'; if (q) lastWl[k] = q.last; }
  $('#wlList').innerHTML = state.watchlist.map(([s, b]) => {
    const q = quotes[`${s}|${b}`], info = symInfo(s, b);
    const ch = q ? q.last - q.prev : null, chp = q ? (ch / q.prev) * 100 : null;
    const cls = ch == null ? '' : ch >= 0 ? 'up' : 'down';
    return `<div class="wl-row ${s === sel[0] && b === sel[1] ? 'on' : ''}" data-s="${s}" data-b="${b}">
      ${symIconHtml(s)}<div style="min-width:0"><b>${s}</b><small>${info?.desc || ''} · ${BROKERS[b]}</small></div>
      <div class="r"><b class="${flash[`${s}|${b}`] || ''}">${q ? fmtP(q.last, q.digits) : '—'}</b><small class="${cls}">${ch == null ? '' : `${ch >= 0 ? '+' : ''}${fmtP(ch, q.digits)} ${ch >= 0 ? '+' : ''}${chp.toFixed(2)}%`}</small></div></div>`;
  }).join('');
}
$('#wlList').onclick = e => {
  const r = e.target.closest('.wl-row'); if (!r) return;
  ovSel = [r.dataset.s, r.dataset.b];
  setSymbol(r.dataset.s, r.dataset.b);
  renderWatchlist(); showOverview();
  $('#pg-watch').classList.add('detail');
};
$('#wlList').oncontextmenu = e => {
  const r = e.target.closest('.wl-row'); if (!r) return;
  e.preventDefault();
  if (confirm(`Hapus ${r.dataset.s} (${BROKERS[r.dataset.b]}) dari daftar pantau?`)) { state.watchlist = state.watchlist.filter(([s, b]) => !(s === r.dataset.s && b === r.dataset.b)); save(); renderWatchlist(); }
};
$('#wlTitle').onclick = e => popMenu(e.currentTarget, '<button class="mi" data-v="add">Tambah simbol</button><button class="mi" data-v="sort">Urutkan A–Z</button><button class="mi" data-v="clear">Kosongkan daftar</button>', v => {
  if (v === 'add') openSearch();
  if (v === 'sort') { state.watchlist.sort((a, b) => a[0].localeCompare(b[0])); save(); renderWatchlist(); }
  if (v === 'clear' && confirm('Kosongkan daftar pantau?')) { state.watchlist = []; save(); renderWatchlist(); }
});
$('#wlAdd').onclick = $('#wlAdd2').onclick = $('#wlSearch').onclick = () => openSearch();

// =====================================================================
// Pencarian simbol
// =====================================================================
const SYM_BASE = [['all', 'Seluruh'], ['forex', 'Forex'], ['commodity', 'Komoditas'], ['crypto', 'Kripto'], ['index', 'Indeks']];
const isLiveBroker = b => Object.keys(brokerStatus).length ? brokerStatus[b] === 'live' : b === 'binance';
const symTabs = () => [
  ...SYM_BASE,
  ...['oanda', 'binance', ...Object.keys(BROKERS).filter(k => k.startsWith('mt_'))]
    .filter(isLiveBroker)
    .map(k => [k, BROKERS[k]]),
];
let symTab = 'all';
function openSearch() {
  $('#searchModal').classList.remove('hidden');
  $('#symSearch').value = '';
  renderSymList();
  setTimeout(() => $('#symSearch').focus(), 50);
  if (!Object.keys(brokerStatus).length) ds.status().then(st => { brokerStatus = st; renderSymList(); }).catch(() => {});
}
function renderSymList() {
  if (BROKERS[symTab] && !isLiveBroker(symTab)) symTab = 'all';
  $('#symTabs').innerHTML = symTabs().map(([k, n]) => `<button data-k="${k}" class="${symTab === k ? 'on' : ''}">${n}</button>`).join('');
  const q = $('#symSearch').value.trim().toUpperCase().replace(/[^A-Z0-9 ]/g, '');
  const row = s => {
    const inWl = state.watchlist.some(([a, b]) => a === s.symbol && b === s.broker);
    return `<div class="sym-row" data-s="${s.symbol}" data-b="${s.broker}">${symIconHtml(s.symbol)}<div><b>${s.symbol}</b><small>${s.desc}</small></div>
      <div class="r"><b>${BROKERS[s.broker]}</b><small>${s.type}</small></div>
      <button class="add" data-add="1" title="${inWl ? 'Hapus dari' : 'Tambah ke'} daftar pantau">${inWl ? '✓' : '+'}</button></div>`;
  };
  const list = SYMBOLS.filter(s => {
    if (!isLiveBroker(s.broker)) return false;
    if (BROKERS[symTab]) { if (s.broker !== symTab) return false; }
    else if (symTab !== 'all' && !s.type.includes(symTab)) return false;
    return !q || s.symbol.includes(q) || s.desc.toUpperCase().includes(q);
  });
  const recent = !q && symTab === 'all' ? state.recent.map(r => symInfo(r.symbol, r.broker)).filter(s => s && isLiveBroker(s.broker)) : [];
  // simbol Binance apa pun yang belum ada di daftar (spot "KODE", futures "KODE.P")
  const qq = q.replace(/\s/g, ''), base = qq.replace(/\.P$/, '');
  const extra = isLiveBroker('binance') && /^[A-Z0-9]{4,20}$/.test(base) && (symTab === 'all' || symTab === 'binance' || symTab === 'crypto')
    ? [[base, 'Spot'], [base + '.P', 'Futures (perpetual)']].filter(([n]) => !symInfo(n, 'binance'))
      .map(([n, k]) => `<div class="sym-row add-bn" data-bn="${n}">${symIconHtml(n)}<div><b>${n}</b><small>Tambahkan dari Binance ${k}</small></div><div class="r"><b>Binance</b><small>uji & tambahkan</small></div><span class="add">+</span></div>`).join('')
    : '';
  // nama simbol persis seperti di MT5 broker (mis. XAUUSDm, US30Cash, GOLD.r)
  const raw = $('#symSearch').value.trim();
  const mtB = Object.keys(BROKERS).filter(k => k.startsWith('mt_') && isLiveBroker(k) && (symTab === 'all' || symTab === k));
  const extraMt = /^[A-Za-z0-9._#-]{2,30}$/.test(raw) ? mtB.filter(b => !symInfo(raw, b)).map(b => `<div class="sym-row add-bn" data-mt="${b}" data-n="${esc(raw)}">${symIconHtml(raw.toUpperCase())}<div><b>${esc(raw)}</b><small>Tambahkan dari ${esc(BROKERS[b])} (nama simbol di MT5)</small></div><div class="r"><b>${esc(BROKERS[b])}</b><small>uji & tambahkan</small></div><span class="add">+</span></div>`).join('') : '';
  const anyLive = Object.keys(BROKERS).some(isLiveBroker);
  const emptyMsg = anyLive ? 'Simbol tidak ditemukan' : 'Belum ada broker live yang terhubung';
  $('#symList').innerHTML = (recent.length ? '<div class="sym-sec">Simbol terbaru</div>' + recent.map(row).join('') + '<div class="sym-sec">Semua simbol</div>' : '') + (list.map(row).join('') || (extra || extraMt ? '' : `<div class="empty">${emptyMsg}</div>`)) + (extra ? '<div class="sym-sec">Cari di Binance</div>' + extra : '') + (extraMt ? '<div class="sym-sec">Cari di akun MetaTrader</div>' + extraMt : '');
}
$('#symSearch').oninput = renderSymList;
$('#symTabs').onclick = e => { if (e.target.dataset.k) { symTab = e.target.dataset.k; renderSymList(); } };
async function addBinanceSymbol(name) {
  toast(`Memeriksa ${name} di Binance…`, 3000);
  try {
    const d = await ds.candles('binance', name, '1h', 2);
    if (!d.candles.length) throw new Error('tidak ada data');
    const fut = name.endsWith('.P'), code = fut ? name.slice(0, -2) : name;
    const info = { symbol: name, desc: `${code} · Binance ${fut ? 'Futures (perpetual)' : 'Spot'}`, type: fut ? 'perpetual crypto' : 'spot crypto', icon: 'crypto', broker: 'binance', digits: d.digits, code: fut ? 'F:' + code : code };
    state.customSymbols = [...(state.customSymbols || []).filter(x => x.symbol !== name), info];
    if (!symInfo(name, 'binance')) SYMBOLS.push(info);
    if (!state.watchlist.some(([a, b]) => a === name && b === 'binance')) state.watchlist.push([name, 'binance']);
    save(); toast(`${name} ditambahkan dari Binance`);
    return true;
  } catch (e) { toast(`${name} tidak ditemukan di Binance (${e.message})`, 5000); return false; }
}
async function addMtSymbol(name, b) {
  toast(`Memeriksa ${name} di ${BROKERS[b]}…`, 3000);
  try {
    const d = await ds.candles(b, name, '1h', 2);
    if (!d.candles.length) throw new Error('tidak ada data');
    const info = { symbol: name, desc: `${name} · ${BROKERS[b]}`, type: 'mt cfd', icon: 'fx', broker: b, digits: d.digits, code: name };
    state.customSymbols = [...(state.customSymbols || []).filter(x => !(x.symbol === name && x.broker === b)), info];
    if (!symInfo(name, b)) SYMBOLS.push(info);
    if (!state.watchlist.some(([a, x]) => a === name && x === b)) state.watchlist.push([name, b]);
    save(); toast(`${name} ditambahkan dari ${BROKERS[b]}`);
    return true;
  } catch (e) { toast(`${name}: ${e.message}`, 5000); return false; }
}
$('#symList').onclick = async e => {
  const mtr = e.target.closest('[data-mt]');
  if (mtr) { const n = mtr.dataset.n, b = mtr.dataset.mt; if (await addMtSymbol(n, b)) { $('#searchModal').classList.add('hidden'); setSymbol(n, b); renderWatchlist(); } return; }
  const bn = e.target.closest('[data-bn]');
  if (bn) { if (await addBinanceSymbol(bn.dataset.bn)) { $('#searchModal').classList.add('hidden'); setSymbol(bn.dataset.bn, 'binance'); renderWatchlist(); } return; }
  const r = e.target.closest('.sym-row'); if (!r) return;
  const { s, b } = r.dataset;
  if (e.target.closest('[data-add]')) {
    const has = state.watchlist.some(([x, y]) => x === s && y === b);
    state.watchlist = has ? state.watchlist.filter(([x, y]) => !(x === s && y === b)) : [...state.watchlist, [s, b]];
    save(); renderSymList(); refreshQuotes(); return;
  }
  $('#searchModal').classList.add('hidden');
  if (state.page === 'watch') { ovSel = [s, b]; showOverview(); renderWatchlist(); $('#pg-watch').classList.add('detail'); }
  setSymbol(s, b);
};
$('#closeSearch').onclick = () => $('#searchModal').classList.add('hidden');
$('#searchModal').onclick = e => { if (e.target.id === 'searchModal') $('#searchModal').classList.add('hidden'); };

// =====================================================================
// Akun broker
// =====================================================================
const F = ['oandaKey', 'oandaEnv'];
function openBroker() {
  if (ds.mode === 'cloud') return isAdmin() ? openAdmin('broker') : toast('Data broker diatur oleh admin', 2500);
  openBrokerLocal();
}
function openBrokerLocal() {
  const c = loadCreds(), server = ds.mode === 'server';
  const v = { oandaKey: c.oanda?.apiKey || '', oandaEnv: c.oanda?.env || 'practice' };
  for (const k of F) { $('#' + k).value = v[k]; $('#' + k).disabled = server; }
  $('#mtToken').value = c.metaapi?.token || '';
  mtDraft = (c.metaapi?.accounts || []).map(a => ({ ...a }));
  renderMtList();
  $('#brName').value = c.bridge?.name || ''; $('#brUrl').value = c.bridge?.url || ''; $('#brKey').value = c.bridge?.key || '';
  $('#setNote').innerHTML = server ? 'Versi web ini memakai server: kredensial diatur di file <code>.env</code> server, bukan di sini.' : 'Kredensial hanya disimpan di perangkat ini dan dikirim langsung ke server broker. Kosongkan untuk memakai data demo.';
  $('#setStatus').textContent = '';
  $('#settingsModal').classList.remove('hidden');
}
let mtDraft = [];
function renderMtList() {
  $('#mtList').innerHTML = mtDraft.map((a, k) => `<div class="mt-acc"><label class="chk"><input type="checkbox" data-mt-on="${k}" ${a.on !== false ? 'checked' : ''}></label>
    <div class="mt-info"><input data-mt-name="${k}" value="${esc(a.label || a.name)}" placeholder="Nama tampilan (mis. Pepperstone)"><small>${esc(a.server)} · ${esc(a.login)} · ${esc((a.platform || '').toUpperCase())} · ${esc(a.region)}${a.state && a.state !== 'DEPLOYED' ? ` · <b class="warn">${esc(a.state)}</b>` : ''}</small></div></div>`).join('')
    || '<p class="note">Belum ada akun. Tempel token lalu tekan "Muat akun MetaTrader".</p>';
}
$('#mtList').oninput = e => {
  const k = e.target.dataset.mtOn ?? e.target.dataset.mtName; if (k == null) return;
  if (e.target.dataset.mtOn != null) mtDraft[+k].on = e.target.checked; else mtDraft[+k].label = e.target.value.trim();
};
$('#mtLoad').onclick = async () => {
  const token = $('#mtToken').value.trim();
  if (!token) return toast('Tempel token API MetaApi dulu');
  $('#mtList').innerHTML = '<p class="note">Memuat akun…</p>';
  try {
    const list = await metaapiAccounts(token);
    const old = Object.fromEntries(mtDraft.map(a => [a.id, a]));
    mtDraft = list.map(a => ({ ...a, on: old[a.id]?.on ?? true, label: old[a.id]?.label || a.name }));
    renderMtList();
    if (!list.length) $('#mtList').innerHTML = '<p class="note">Token benar, tapi belum ada akun MetaTrader. Tambahkan akun di metaapi.cloud dulu.</p>';
  } catch (e) { $('#mtList').innerHTML = `<p class="note warn">${esc(e.message)}</p>`; }
};
$('#closeSet').onclick = () => $('#settingsModal').classList.add('hidden');
$('#settingsModal').onclick = e => { if (e.target.id === 'settingsModal') $('#settingsModal').classList.add('hidden'); };
$('#saveSet').onclick = async () => {
  const g = k => $('#' + k).value.trim();
  const prev = loadCreds(), mtTok = g('mtToken'), brUrl = bridgeUrl(g('brUrl'));
  saveCreds({ ...prev, oanda: ds.mode === 'server' ? prev.oanda : { apiKey: g('oandaKey'), env: g('oandaEnv') }, metaapi: mtTok ? { token: mtTok, accounts: mtDraft } : undefined,
    bridge: brUrl ? { url: brUrl, key: g('brKey'), name: g('brName') || 'MT5 VPS' } : undefined });
  syncMtBrokers(); addMtSymbols();
  $('#setStatus').textContent = 'Menguji koneksi…';
  brokerStatus = await ds.status();
  const out = [];
  for (const b of ['oanda', 'binance', ...Object.keys(BROKERS).filter(k => k.startsWith('mt_'))]) {
    const st = brokerStatus[b];
    if (b === 'binance') { try { await ds.candles('binance', 'BTCUSDT', '1h', 2); out.push('Binance: ✓ terhubung (data publik, tanpa akun)'); } catch (e) { out.push('Binance: ✗ ' + e.message); } continue; }
    if (st !== 'live') { out.push(`${BROKERS[b]}: demo (belum diisi)`); continue; }
    try { await ds.candles(b, 'EURUSD', '1h', 2); out.push(`${BROKERS[b]}: ✓ terhubung`); } catch (e) { out.push(`${BROKERS[b]}: ✗ ${e.message}`); }
  }
  $('#setStatus').textContent = out.join('\n');
  panes.forEach(p => p.load()); refreshQuotes(); menuPage.render(); bgSync();
};

// =====================================================================
// Dashboard admin (khusus admin): API key broker & pengguna
// =====================================================================
let adminTab = 'broker', adminCfg = null, adminMt = [];
async function openAdmin(tab = adminTab) {
  if (!isAdmin()) return toast('Khusus admin');
  adminTab = tab;
  $('#adminModal').classList.remove('hidden');
  await renderAdmin();
}
async function renderAdmin() {
  const body = $('#adminBody');
  $('#adminTabs').innerHTML = [['broker', 'Broker & API key'], ['users', 'Pengguna']].map(([k, n]) => `<button data-at="${k}" class="${adminTab === k ? 'on' : ''}">${n}</button>`).join('');
  body.innerHTML = '<p class="note">Memuat…</p>';
  if (adminTab === 'broker') {
    const { data, error } = await sbClient().from('broker_settings').select('value, updated_at').eq('key', 'brokers').maybeSingle();
    if (error) { body.innerHTML = `<p class="note warn">${esc(error.message)}</p>`; return; }
    adminCfg = data?.value || {}; adminMt = (adminCfg.metaapi?.accounts || []).map(a => ({ ...a }));
    body.innerHTML = `
      <p class="note">API key disimpan di server dan hanya terlihat oleh admin. Pengguna hanya menerima data chart.${data?.updated_at ? ` Terakhir diubah ${esc(new Date(data.updated_at).toLocaleString('id-ID'))}.` : ''}</p>
      <h3>OANDA</h3>
      <label>Token API<input id="adOanda" type="password" autocomplete="off" value="${esc(adminCfg.oanda?.apiKey || '')}"></label>
      <label>Akun<select id="adOandaEnv"><option value="practice">Practice (demo)</option><option value="live" ${adminCfg.oanda?.env === 'live' ? 'selected' : ''}>Live</option></select></label>
      <h3>MetaTrader (MetaApi)</h3>
      <label>Token API MetaApi<input id="adMt" type="password" autocomplete="off" value="${esc(adminCfg.metaapi?.token || '')}"></label>
      <button class="ghost" id="adMtLoad" type="button">Muat akun MetaTrader</button>
      <div id="adMtList" class="mt-list"></div>
      <h3>MT5 Bridge (VPS sendiri)</h3>
      <p class="note">Gratis: skrip kecil di PC/VPS Windows Anda yang menjalankan MetaTrader 5 (mis. akun demo OANDA). Panduan: folder <b>bridge/</b> di GitHub LokiChart.</p>
      <label>Nama tampilan<input id="adBrName" autocomplete="off" placeholder="mis. OANDA MT5" value="${esc(adminCfg.bridge?.name || '')}"></label>
      <label>Alamat bridge<input id="adBrUrl" autocomplete="off" inputmode="url" placeholder="http://IP-VPS:8765" value="${esc(adminCfg.bridge?.url || '')}"></label>
      <label>Kunci bridge<input id="adBrKey" type="password" autocomplete="off" value="${esc(adminCfg.bridge?.key || '')}"></label>
      <h3>Exness (Exness API)</h3>
      <p class="note">Data candle resmi dari akun trading Exness (demo pun bisa). Buat key di Personal Area Exness → <b>Key Management</b> dengan izin <b>Trading: Read-only</b>, pilih akun tradingnya, dan kosongkan Allowed IPs. Key hanya disimpan di server.</p>
      <label>Nama tampilan<input id="adExName" autocomplete="off" placeholder="Exness" value="${esc(adminCfg.exness?.name || '')}"></label>
      <label>API key (exnsk-…)<input id="adExKey" type="password" autocomplete="off" value="${esc(adminCfg.exness?.apiKey || '')}"></label>
      <label>Private key<input id="adExPriv" type="password" autocomplete="off" value="${esc(adminCfg.exness?.privateKey || '')}"></label>
      <label>Nomor akun trading<input id="adExAcc" autocomplete="off" inputmode="numeric" value="${esc(adminCfg.exness?.accountId || '')}"></label>
      <label>Gateway host (dari DNS widget Key Management)<input id="adExGw" autocomplete="off" inputmode="url" placeholder="https://…" value="${esc(adminCfg.exness?.gateway || '')}"></label>
      <h3>cTrader (Pepperstone, IC Markets, FxPro, …)</h3>
      <p class="note">Data candle dari akun cTrader lewat cTrader Open API (gratis, akun demo pun bisa). Daftarkan aplikasi di <b>openapi.ctrader.com</b>, lalu ambil access &amp; refresh token di <b>Playground</b>. Token diperbarui otomatis oleh server.</p>
      <label>Nama tampilan<input id="adCtName" autocomplete="off" placeholder="Pepperstone" value="${esc(adminCfg.ctrader?.name || '')}"></label>
      <label>Client ID<input id="adCtId" autocomplete="off" value="${esc(adminCfg.ctrader?.clientId || '')}"></label>
      <label>Client Secret<input id="adCtSecret" type="password" autocomplete="off" value="${esc(adminCfg.ctrader?.clientSecret || '')}"></label>
      <label>Access token<input id="adCtAt" type="password" autocomplete="off" value="${esc(adminCfg.ctrader?.accessToken || '')}"></label>
      <label>Refresh token<input id="adCtRt" type="password" autocomplete="off" value="${esc(adminCfg.ctrader?.refreshToken || '')}"></label>
      <label>Nomor akun cTrader (login)<input id="adCtAcc" autocomplete="off" inputmode="numeric" placeholder="mis. 5384312" value="${esc(adminCfg.ctrader?.account || '')}"></label>
      <label class="chk"><input type="checkbox" id="adShow"> Tampilkan isi API key</label>
      <button class="primary" id="adSave" type="button">Simpan &amp; uji koneksi</button>
      <pre id="adStatus" class="note"></pre>`;
    renderAdminMt();
  } else {
    const { data, error } = await sbClient().from('profiles').select('id,email,role,active,created_at,last_seen').order('created_at', { ascending: false });
    if (error) { body.innerHTML = `<p class="note warn">${esc(error.message)}</p>`; return; }
    const fmt = t => t ? new Date(t).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
    body.innerHTML = `<p class="note">${data.length} pengguna · ${data.filter(u => u.active).length} aktif</p>
      <div class="ad-users">${data.map(u => `<div class="ad-user ${u.active ? '' : 'off'}" data-id="${esc(u.id)}">
        <div class="mt-info"><b>${esc(u.email)}</b>${u.id === auth.user.id ? ' <small>(Anda)</small>' : ''}<small>${u.role === 'admin' ? 'Admin · ' : ''}Daftar ${esc(fmt(u.created_at))} · Terakhir aktif ${esc(fmt(u.last_seen))}</small></div>
        ${u.id === auth.user.id ? '' : `<button class="ghost" data-ua="active">${u.active ? 'Nonaktifkan' : 'Aktifkan'}</button><button class="ghost" data-ua="role">${u.role === 'admin' ? 'Cabut admin' : 'Jadikan admin'}</button>`}
      </div>`).join('')}</div>`;
    body._users = data;
  }
}
function renderAdminMt() {
  $('#adMtList').innerHTML = adminMt.map((a, k) => `<div class="mt-acc"><label class="chk"><input type="checkbox" data-am-on="${k}" ${a.on !== false ? 'checked' : ''}></label>
    <div class="mt-info"><input data-am-name="${k}" value="${esc(a.label || a.name)}" placeholder="Nama tampilan (mis. Pepperstone)"><small>${esc(a.server)} · ${esc(a.login)} · ${esc((a.platform || '').toUpperCase())} · ${esc(a.region)}</small></div></div>`).join('');
}
$('#adminTabs').onclick = e => { const t = e.target.closest('[data-at]')?.dataset.at; if (t) { adminTab = t; renderAdmin(); } };
$('#closeAdmin').onclick = () => $('#adminModal').classList.add('hidden');
$('#adminBody').addEventListener('input', e => {
  const k = e.target.dataset.amOn ?? e.target.dataset.amName;
  if (k != null) { if (e.target.dataset.amOn != null) adminMt[+k].on = e.target.checked; else adminMt[+k].label = e.target.value.trim(); }
  if (e.target.id === 'adShow') for (const id of ['adOanda', 'adMt', 'adBrKey', 'adExKey', 'adExPriv', 'adCtSecret', 'adCtAt', 'adCtRt']) $('#' + id).type = e.target.checked ? 'text' : 'password';
});
$('#adminBody').addEventListener('click', async e => {
  const id = e.target.id;
  if (id === 'adMtLoad') {
    const token = $('#adMt').value.trim(); if (!token) return toast('Isi token MetaApi dulu');
    $('#adMtList').innerHTML = '<p class="note">Memuat akun…</p>';
    try {
      const { accounts } = await callFn({ action: 'mt-accounts', token });
      const old = Object.fromEntries(adminMt.map(a => [a.id, a]));
      adminMt = accounts.map(a => ({ ...a, on: old[a.id]?.on ?? true, label: old[a.id]?.label || a.name }));
      renderAdminMt();
      if (!accounts.length) $('#adMtList').innerHTML = '<p class="note">Belum ada akun di MetaApi.</p>';
    } catch (err) { $('#adMtList').innerHTML = `<p class="note warn">${esc(err.message)}</p>`; }
  }
  if (id === 'adSave') {
    const oTok = $('#adOanda').value.trim(), mTok = $('#adMt').value.trim();
    const brUrl = bridgeUrl($('#adBrUrl').value), brKey = $('#adBrKey').value.trim(), brName = $('#adBrName').value.trim();
    const value = { oanda: oTok ? { apiKey: oTok, env: $('#adOandaEnv').value } : undefined, metaapi: mTok ? { token: mTok, accounts: adminMt } : undefined,
      bridge: brUrl ? { url: brUrl, key: brKey, name: brName || 'MT5 VPS' } : undefined,
      exness: $('#adExKey').value.trim() ? { name: $('#adExName').value.trim() || 'Exness', apiKey: $('#adExKey').value.trim(), privateKey: $('#adExPriv').value.trim(),
        accountId: $('#adExAcc').value.replace(/\D/g, ''), gateway: $('#adExGw').value.trim().replace(/\/+$/, '') } : undefined,
      ctrader: $('#adCtId').value.trim() ? { name: $('#adCtName').value.trim() || 'cTrader', clientId: $('#adCtId').value.trim(), clientSecret: $('#adCtSecret').value.trim(),
        accessToken: $('#adCtAt').value.trim(), refreshToken: $('#adCtRt').value.trim(), account: $('#adCtAcc').value.replace(/\D/g, '') } : undefined };
    const st = $('#adStatus'); st.textContent = 'Menyimpan…';
    const { error } = await sbClient().from('broker_settings').upsert({ key: 'brokers', value: JSON.parse(JSON.stringify(value)), updated_at: new Date().toISOString(), updated_by: auth.user.id });
    if (error) { st.textContent = 'Gagal menyimpan: ' + error.message; return; }
    st.textContent = 'Tersimpan. Menguji koneksi (server memakai pengaturan baru dalam ±30 detik)…';
    await new Promise(r => setTimeout(r, 1500));
    const info = await ds.cloudInfo(true).catch(() => null);
    if (info) { brokerStatus = info.brokers || brokerStatus; syncMtBrokers(info.mt); addMtSymbols(); }
    const out = [];
    for (const b of ['oanda', ...Object.keys(BROKERS).filter(k => k.startsWith('mt_'))]) {
      if (info?.brokers?.[b] !== 'live') { out.push(`${BROKERS[b]}: belum diisi`); continue; }
      try { await ds.candles(b, b === 'oanda' ? 'EURUSD' : 'EURUSD', '1h', 2); out.push(`${BROKERS[b]}: ✓ terhubung`); } catch (err) { out.push(`${BROKERS[b]}: ✗ ${err.message}`); }
    }
    st.textContent = out.join('\n');
    panes.forEach(p => p.load()); refreshQuotes(); menuPage.render();
  }
  const ua = e.target.closest('[data-ua]');
  if (ua) {
    const row = ua.closest('[data-id]'), u = $('#adminBody')._users.find(x => x.id === row.dataset.id);
    const patch = ua.dataset.ua === 'active' ? { active: !u.active } : { role: u.role === 'admin' ? 'user' : 'admin' };
    if (!confirm(`${ua.textContent} ${u.email}?`)) return;
    const { error } = await sbClient().from('profiles').update(patch).eq('id', u.id);
    if (error) return toast('Gagal: ' + error.message, 4000);
    renderAdmin();
  }
});

// =====================================================================
// Halaman Jelajahi & Menu
// =====================================================================
const explore = new Explore($('#exploreBody'), {
  symbols: () => SYMBOLS, fmt: fmtP, iconHtml: s => symIconHtml(s),
  open: (s, b) => { ovSel = [s, b]; setSymbol(s, b); showPage('watch'); $('#pg-watch').classList.add('detail'); },
});
$('#exBroker').onchange = e => explore.show(e.target.value);
let brokerStatus = {};
const menuPage = new MenuPage($('#menuBody'), {
  state, save, toast, setTheme, applyRail, openChartSettings, openBroker, openAdmin, logout,
  account: () => auth.user ? { email: auth.user.email, admin: isAdmin(), cloud: ds.mode === 'cloud' } : null,
  askNotify: async () => { await askNotifyPermission(); toast('Izin notifikasi diminta'); },
  status: () => Object.entries(brokerStatus).map(([k, v]) => `${BROKERS[k]}: ${v === 'live' ? 'LIVE' : 'demo'}`).join(' · ') || '›',
});

// =====================================================================
// Mulai
// =====================================================================
(async function init() {
  document.body.classList.toggle('dark', state.theme === 'dark');
  await requireLogin(); // wajib login sebelum memakai aplikasi
  await ds.init();
  if (ds.mode === 'cloud') { try { syncMtBrokers((await ds.cloudInfo()).mt); } catch { /* */ } pine.pull(); }
  try { SYMBOLS = await ds.symbols(); } catch { toast('Gagal memuat daftar simbol'); }
  for (const cs of state.customSymbols || []) if (!symInfo(cs.symbol, cs.broker)) SYMBOLS.push(cs);
  addMtSymbols();
  try { brokerStatus = await ds.status(); } catch { /* */ }
  const LIVE_FX_DEFAULT = ['XAUUSD', 'XAGUSD', 'EURUSD', 'GBPUSD', 'USDJPY', 'GBPJPY', 'AUDUSD', 'US30', 'NAS100'];
  const LIVE_EX_SHORT = ['XAUUSD', 'EURUSD', 'GBPUSD', 'NAS100'];
  const LIVE_BN_MIX = ['XAGUSDT.P', 'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT'];
  const LIVE_BN_DEFAULT = ['XAUUSDT.P', 'XAGUSDT.P', 'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'DOGEUSDT', 'BTCUSDT.P', 'ETHUSDT.P'];
  const liveFxBroker = () => {
    if (isLiveBroker('mt_exness')) return 'mt_exness';
    if (isLiveBroker('oanda')) return 'oanda';
    const mts = Object.keys(BROKERS).filter(k => k.startsWith('mt_') && isLiveBroker(k));
    return mts.find(k => k === 'mt_ctrader') || mts[0] || null;
  };
  const liveWatchlist = () => {
    const fx = liveFxBroker(), hasBn = isLiveBroker('binance');
    // Opsi 2: Exness ringkas (4 pair utama) + Binance agar beban awal REST Exness tetap ringan
    if (fx === 'mt_exness') {
      const out = LIVE_EX_SHORT.filter(s => symInfo(s, fx)).map(s => [s, fx]);
      if (hasBn) out.push(...LIVE_BN_MIX.filter(s => symInfo(s, 'binance')).map(s => [s, 'binance']));
      if (out.length) return out;
    }
    if (fx) {
      const out = LIVE_FX_DEFAULT.filter(s => symInfo(s, fx)).map(s => [s, fx]);
      if (hasBn && symInfo('BTCUSDT', 'binance')) out.push(['BTCUSDT', 'binance']);
      if (out.length) return out;
    }
    if (hasBn) return LIVE_BN_DEFAULT.filter(s => symInfo(s, 'binance')).map(s => [s, 'binance']);
    return state.watchlist;
  };
  const isOldCtraderDefault = () =>
    state.watchlist.length === 10 &&
    state.watchlist.slice(0, 9).every(([s, b], i) => s === LIVE_FX_DEFAULT[i] && b === 'mt_ctrader') &&
    state.watchlist[9]?.[0] === 'BTCUSDT' && state.watchlist[9]?.[1] === 'binance';
  const hasLiveStatus = Object.keys(brokerStatus).length > 0 && Object.keys(BROKERS).some(isLiveBroker);
  if (hasLiveStatus) {
    const fx = liveFxBroker();
    if (!saved.watchlist) {
      state.watchlist = liveWatchlist();
      state.wlLiveMigrated = true;
      state.wlOpt2Migrated = true;
      save();
    } else if (!state.wlLiveMigrated && !isLiveBroker('oanda') && state.watchlist.some(([, b]) => b === 'oanda')) {
      if (fx === 'mt_exness') {
        const custom = state.watchlist.filter(([s, b]) => b !== 'oanda' && isLiveBroker(b) && symInfo(s, b));
        const seen = new Set();
        state.watchlist = [...liveWatchlist(), ...custom].filter(([s, b]) => !seen.has(`${s}|${b}`) && seen.add(`${s}|${b}`));
      } else if (fx) {
        const seen = new Set();
        state.watchlist = state.watchlist.map(([s, b]) => (b === 'oanda' && symInfo(s, fx)) ? [s, fx] : [s, b])
          .filter(([s, b]) => isLiveBroker(b) && symInfo(s, b) && !seen.has(`${s}|${b}`) && seen.add(`${s}|${b}`));
        if (!state.watchlist.length) state.watchlist = liveWatchlist();
      } else {
        const keep = state.watchlist.filter(([s, b]) => isLiveBroker(b) && symInfo(s, b));
        state.watchlist = keep.length >= 3 ? keep : liveWatchlist();
      }
      state.wlLiveMigrated = true;
      state.wlOpt2Migrated = true;
      save();
    } else if (!state.wlOpt2Migrated) {
      if (fx === 'mt_exness' && isOldCtraderDefault()) {
        state.watchlist = liveWatchlist();
        state.panes.forEach(p => { if (p.broker === 'mt_ctrader' && p.symbol === 'XAUUSD') p.broker = 'mt_exness'; });
      }
      state.wlOpt2Migrated = true;
      save();
    }
    const liveDef = liveWatchlist()[0] || ['XAUUSD', 'oanda'];
    if (!saved.panes && !saved.symbol) {
      state.panes[0] = { ...state.panes[0], symbol: liveDef[0], broker: liveDef[1] };
      save();
    } else if (!isLiveBroker('oanda')) {
      let changed = false;
      state.panes.forEach(p => {
        if (p.broker === 'oanda') {
          if (fx && symInfo(p.symbol, fx)) p.broker = fx;
          else { p.symbol = liveDef[0]; p.broker = liveDef[1]; }
          changed = true;
        }
      });
      if (changed) save();
    }
  }
  const fallbackPane = liveWatchlist()[0] || ['XAUUSD', 'oanda'];
  state.panes.forEach(p => { if (!symInfo(p.symbol, p.broker)) { p.symbol = fallbackPane[0]; p.broker = fallbackPane[1]; } p.studies ||= defStudies(); p.chartType ||= 'candles'; });
  buildPanes();
  setTheme(state.theme);
  applyRail();
  renderToolTabs(); renderToolGrid(); renderHeader(); renderReplayBar(); renderDrawMode();
  if (!state.recent.length) remember(act().cfg);
  showPage('watch'); // aplikasi selalu dibuka di Daftar Pantau
  if (state.keepAwake) menuPage.setKeepAwake(true);
  refreshQuotes();
  setInterval(refreshQuotes, 15000);
  bgPull(); bgSync();
  window.lc = { get panes() { return panes; }, chart, state, act }; // untuk debugging dari konsol
})();
