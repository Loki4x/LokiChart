// Mesin chart berbasis Canvas: candle, sumbu, crosshair, zoom/geser, indikator, dan alat gambar.
import { Geo, render, hit, roundRect } from './geo.js';
import { TOOLS, visAllows, fontFam } from './tools.js';
import { INDICATORS, indicatorLabel } from './indicators.js';

const AXIS_W = 74, TIME_H = 26;
const isTouch = e => e.pointerType === 'touch' || e.pointerType === 'pen';
const uid = () => Math.random().toString(36).slice(2, 10);
const clone = o => JSON.parse(JSON.stringify(o));

export const THEMES = {
  light: { bg: '#ffffff', grid: '#f0f3fa', text: '#131722', axisText: '#363a45', up: '#089981', down: '#f23645', wick: null, cross: '#9598a1', crossBg: '#131722', line: '#2962ff' },
  dark: { bg: '#131722', grid: '#1e222d', text: '#d1d4dc', axisText: '#b2b5be', up: '#089981', down: '#f23645', wick: null, cross: '#758696', crossBg: '#363a45', line: '#2962ff' },
};

export const DEFAULT_CS = {
  upColor: '#089981', downColor: '#f23645', body: true, border: true, wick: true,
  upBorder: '#089981', downBorder: '#f23645', upWick: '#089981', downWick: '#f23645',
  prevClose: false, priceLine: true, countdown: true, grid: true, bg: '', legend: true,
  // Simbol
  precision: '', tz: 'local',
  // Skala dan garis
  lastLabel: true, prevDayClose: false, hiLo: false, time12: false,
  // Canvas
  gridV: true, gridH: true, gridColor: '', crossColor: '', crossStyle: 'dash', watermark: false,
  scaleText: '', scaleSize: 11, marginTop: 10, marginBottom: 8,
  // Peringatan
  alertColor: '#ff9800', alertsActiveOnly: false,
};
const _tzCache = new Map();
const _tzFmt = new Map();
function zoneOffset(tz, t) {
  if (!tz || tz === 'local') return -new Date(t).getTimezoneOffset() * 60000;
  if (tz === 'UTC') return 0;
  const k = tz + '|' + Math.floor(t / 3600e3);
  if (_tzCache.has(k)) return _tzCache.get(k);
  let f = _tzFmt.get(tz);
  if (!f) { try { f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }); } catch { f = null; } _tzFmt.set(tz, f); }
  if (!f) return 0;
  const p = Object.fromEntries(f.formatToParts(new Date(t)).map(x => [x.type, x.value]));
  const off = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) - Math.floor(t / 60000) * 60000;
  if (_tzCache.size > 5000) _tzCache.clear();
  _tzCache.set(k, off);
  return off;
}

export class Chart {
  constructor(el) {
    this.el = el;
    this.canvas = document.createElement('canvas');
    el.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.theme = THEMES.light;
    this.candles = [];
    this.tfMs = 300000;
    this.digits = 2;
    this.spacing = 8;
    this.scroll = 0; // indeks bar di tepi kanan area plot (float)
    this.rightMargin = 8; // bar kosong di kanan
    this.autoScale = true;
    this.pmin = 0; this.pmax = 1;
    this.chartType = 'candles';
    this.studies = []; // indikator aktif: [{ id, type, params, hidden }]
    this._cache = new Map();
    this.alerts = []; // [{ id, price, cond, active }]
    this.replay = null; // { full, idx }
    this.hideStudies = false;
    this.cs = { ...DEFAULT_CS }; // gaya chart (warna candle, latar, grid, dll.)
    this.extCross = null; // waktu crosshair dari chart lain (sinkronisasi)
    // gambar
    this.drawings = [];
    this.tool = null; // id alat aktif atau 'eraser' / 'zoomin'
    this.pending = null;
    this.selected = null;
    this.magnet = 'off'; // off | weak | strong
    this.hidden = false;
    this.lockAll = false;
    this.stay = false;
    this.zoomStack = [];
    this.history = []; this.future = [];
    this.cursor = null;
    this.pointers = new Map();
    this.listeners = {};
    this.dirty = true;

    this._bind();
    new ResizeObserver(() => this.resize()).observe(el);
    this.resize();
    const loop = now => { this._animate(now); if (this.dirty) { this.dirty = false; this.draw(); } requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    setInterval(() => this.invalidate(), 1000); // hitung mundur penutupan bar
  }

  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
  emit(ev, data) { (this.listeners[ev] || []).forEach(f => f(data)); }
  invalidate() { this.dirty = true; }
  // ---------- Animasi halus: candle berjalan, kedip harga, inersia geser ----------
  get reduceMotion() { return matchMedia('(prefers-reduced-motion: reduce)').matches; }
  _animate(now) {
    const la = this._liveAnim;
    if (la) { if (now - la.t0 >= 250) this._liveAnim = null; this.dirty = true; }
    if (this._flash && now - this._flash.t0 < 650) this.dirty = true;
    const m = this._mom;
    if (m) {
      const dt = Math.min(40, now - m.t); m.t = now;
      this.scroll -= (m.v * dt) / this.spacing;
      this._clampScroll(); this.emit('view');
      m.v *= Math.exp(-dt / 320);
      if (Math.abs(m.v) < 0.02 || this.drag) this._mom = null;
      this.dirty = true;
    }
  }
  _liveClose(last) {
    const la = this._liveAnim;
    if (!la || la.t !== last.t) return last.c;
    const t = Math.min(1, (performance.now() - la.t0) / 250), e = 1 - (1 - t) ** 3;
    return la.from + (la.to - la.from) * e;
  }

  resize() {
    const r = this.el.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.round(r.width * dpr), ch = Math.round(r.height * dpr);
    if (cw === this.canvas.width && ch === this.canvas.height && this.dpr === dpr && this.W === r.width && this.H === r.height) return;
    this.W = r.width; this.H = r.height; this.dpr = dpr;
    this.canvas.width = cw; this.canvas.height = ch;
    this.canvas.style.width = r.width + 'px'; this.canvas.style.height = r.height + 'px';
    this.invalidate();
  }
  get plot() { return { w: this.W - AXIS_W, h: this.layout().mainH }; }
  get timeY() { return this.H - TIME_H; }
  layout() {
    const subs = this.hideStudies ? [] : this.studies.filter(s => !s.hidden && INDICATORS[s.type]?.pane === 'sub' && this.visibleOnTf(s));
    const avail = this.H - TIME_H;
    const ph = subs.length ? Math.max(60, Math.min(avail * 0.24, (avail * 0.55) / subs.length)) : 0;
    const mainH = Math.max(80, avail - ph * subs.length);
    return { mainH, panes: subs.map((st, k) => ({ st, top: mainH + k * ph, h: ph })) };
  }
  studyResult(st) {
    const c = this.candles, last = c[c.length - 1];
    if (!last) return null;
    const def = INDICATORS[st.type]; if (!def) return null;
    const key = `${st.type}|${def.rev || 0}|${JSON.stringify(st.params)}|${st.lw || ''}|${c.length}|${c[0].t}|${last.t}|${last.c}|${last.h}|${last.l}|${this.tfMs}|${this.theme.bg}`;
    const hit = this._cache.get(st.id);
    if (hit && hit.key === key) return hit.r;
    // skrip berat: saat hanya candle terakhir yang bergerak, hitung ulang paling sering tiap 3 detik
    const base = `${st.type}|${def.rev || 0}|${JSON.stringify(st.params)}|${c.length}|${c[0].t}|${last.t}|${this.tfMs}|${this.theme.bg}`;
    const gap = hit ? Math.max(3000, (hit.dur || 0) * 4) : 3000;
    if (hit && hit.slow && hit.base === base && Date.now() - hit.at < gap) { clearTimeout(this._slowT); this._slowT = setTimeout(() => this.invalidate?.(), gap + 100); return hit.r; }
    let r = null;
    const t0 = performance.now();
    try { r = def.calc(c, st.params, { tfMs: this.tfMs, tick: 10 ** -this.digits, symbol: this.symbol, broker: this.broker, fg: this.theme.text, bg: this.cs?.bg || this.theme.bg }); } catch (e) { console.warn(e); }
    const dur = performance.now() - t0, slow = dur > 60;
    if (r && st.lw) for (const ln of r.lines || []) ln.width = st.lw * (ln.width && ln.width < 1.5 ? 0.75 : 1);
    this._cache.set(st.id, { key, r, base, slow, dur, at: Date.now() });
    return r;
  }
  _mainStudies() { return this.hideStudies ? [] : this.studies.filter(s => !s.hidden && INDICATORS[s.type]?.pane === 'main' && this.visibleOnTf(s)); }

  // ---------- Data ----------
  setData(candles, { tfMs, digits, keepView = false } = {}) {
    if (!keepView) { this.noMore = false; this.loadingMore = false; }
    const prevLen = this.candles.length;
    const atEnd = this.scroll >= prevLen - 1;
    this.candles = candles;
    if (tfMs) this.tfMs = tfMs;
    if (digits != null) this.digits = digits;
    if (!keepView) {
      this.scroll = candles.length - 1 + this.rightMargin;
      this.autoScale = true;
      this.zoomStack = [];
    } else if (atEnd) {
      this.scroll += candles.length - prevLen;
    }
    this.invalidate();
  }
  // tambahkan candle lama di depan (saat chart digeser ke kiri) tanpa menggeser tampilan
  prependData(older) {
    this.loadingMore = false;
    const first = this.candles[0];
    const add = first ? older.filter(c => c.t < first.t) : older;
    if (!add.length) { this.noMore = true; this.invalidate(); return 0; }
    this.candles = add.concat(this.candles);
    this.scroll += add.length;
    if (this.drag && this.drag.scroll != null) this.drag.scroll += add.length;
    this.zoomStack.forEach(z => { z.scroll += add.length; });
    this.invalidate();
    return add.length;
  }
  updateLast(bars) {
    // gabungkan bar terbaru (bar terakhir diperbarui / bar baru ditambahkan)
    if (this.replay) { // saat replay, data baru disimpan tanpa ditampilkan
      const f = this.replay.full;
      for (const b of bars) { const l = f[f.length - 1]; if (!l || b.t > l.t) f.push(b); else if (b.t === l.t) f[f.length - 1] = b; }
      return;
    }
    const c = this.candles;
    let added = 0;
    for (const b of bars) {
      const last = c[c.length - 1];
      if (!last || b.t > last.t) { c.push(b); added++; }
      else if (b.t === last.t) {
        if (b.c !== last.c && !this.reduceMotion) {
          const now = performance.now();
          this._liveAnim = { t: b.t, from: this._liveClose(last), to: b.c, t0: now };
          this._flash = { up: b.c > last.c, t0: now };
        }
        c[c.length - 1] = b;
      }
    }
    if (added && this.scroll >= c.length - 1 - added) this.scroll += added;
    this.invalidate();
  }

  // ---------- Konversi koordinat ----------
  ix(i) { return this.plot.w - (this.scroll - i) * this.spacing - this.spacing / 2; }
  xi(x) { return this.scroll - (this.plot.w - this.spacing / 2 - x) / this.spacing; }
  py(p) { return ((this.pmax - p) / (this.pmax - this.pmin)) * this.plot.h; }
  yp(y) { return this.pmax - (y / this.plot.h) * (this.pmax - this.pmin); }
  tToI(t) {
    const c = this.candles, n = c.length;
    if (!n) return 0;
    if (t >= c[n - 1].t) return n - 1 + (t - c[n - 1].t) / this.tfMs;
    if (t <= c[0].t) return (t - c[0].t) / this.tfMs;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m].t <= t) lo = m; else hi = m; }
    return lo + (t - c[lo].t) / (c[hi].t - c[lo].t);
  }
  iToT(i) {
    const c = this.candles, n = c.length;
    if (!n) return 0;
    if (i >= n - 1) return c[n - 1].t + (i - (n - 1)) * this.tfMs;
    if (i <= 0) return c[0].t + i * this.tfMs;
    const lo = Math.floor(i), f = i - lo;
    return c[lo].t + f * (c[lo + 1].t - c[lo].t);
  }
  toPx(pt) {
    // titik terjangkar di layar (Teks Terjangkar): fraksi lebar/tinggi area chart
    if (pt.fx != null) { const x = pt.fx * this.plot.w, y = pt.fy * this.plot.h; return { x, y, i: this.xi(x), p: this.yp(y), t: this.iToT(Math.round(this.xi(x))) }; }
    const i = this.tToI(pt.t); return { x: this.ix(i), y: this.py(pt.p), i, p: pt.p, t: pt.t };
  }

  get prec() { const v = this.cs?.precision; return v === '' || v == null ? this.digits : +v; }
  fmt(p) {
    return Number(p).toLocaleString('id-ID', { minimumFractionDigits: this.prec, maximumFractionDigits: this.prec });
  }
  tzOff(t) { return zoneOffset(this.cs?.tz, t); }
  _ft(t) { return fmtTime(t, this.tfMs, this.tzOff(t), this.cs?.time12); }
  dur(bars) {
    let s = Math.abs(bars) * this.tfMs / 1000, out = [];
    const u = [['mgg', 604800], ['h', 86400], ['j', 3600], ['m', 60]];
    for (const [n, v] of u) { const k = Math.floor(s / v); if (k) { out.push(k + n); s -= k * v; } if (out.length === 2) break; }
    return (bars < 0 ? '-' : '') + (out.join(' ') || '0m');
  }
  ctxApi() {
    return {
      fmt: p => this.fmt(p), dur: b => this.dur(b), plot: this.plot, tick: 10 ** -this.digits, date: t => this._ft(t), pip: 10 ** -Math.max(0, this.digits - 1),
      ix: i => this.ix(i), xi: x => this.xi(x), py: p => this.py(p), yp: y => this.yp(y),
      bars: (i0, i1) => {
        const a = Math.max(0, Math.ceil(i0)), b = Math.min(this.candles.length - 1, Math.floor(i1));
        return b >= a ? this.candles.slice(a, b + 1).map((c, k) => ({ ...c, i: a + k })) : [];
      },
      lastIndex: () => this.candles.length - 1,
      closes: (i0, i1) => {
        const out = [];
        for (let i = Math.max(0, Math.ceil(i0)); i <= Math.min(this.candles.length - 1, Math.floor(i1)); i++) out.push({ i, c: this.candles[i].c });
        return out;
      },
    };
  }

  // ---------- Viewport ----------
  visibleRange() {
    const from = Math.max(0, Math.floor(this.xi(0)));
    const to = Math.min(this.candles.length - 1, Math.ceil(this.xi(this.plot.w)));
    return [from, to];
  }
  _autoscale() {
    if (!this.autoScale || !this.candles.length) return;
    const [a, b] = this.visibleRange();
    let lo = Infinity, hi = -Infinity;
    const src = this._series();
    for (let i = a; i <= b; i++) { const c = src[i]; if (!c) continue; if (c.l < lo) lo = c.l; if (c.h > hi) hi = c.h; }
    for (const st of this._mainStudies()) {
      if (st.type === 'structure' || st.type === 'pivots') continue;
      const r = this.studyResult(st);
      for (const ln of r?.lines || []) for (let i = a; i <= b; i++) { const v = ln.v[i]; if (v != null) { if (v > hi) hi = v; if (v < lo) lo = v; } }
      for (const pc of r?.candles || []) for (let i = a; i <= b; i++) { if (pc.h[i] != null) { if (pc.h[i] > hi) hi = pc.h[i]; if (pc.l[i] < lo) lo = pc.l[i]; } }
    }
    if (!isFinite(lo)) return;
    const rng = (hi - lo) || hi * 0.001 || 1;
    const vol = this._mainStudies().some(s => s.type === 'volume');
    this.pmin = lo - rng * (this.cs.marginBottom ?? 8) / 100; this.pmax = hi + rng * (this.cs.marginTop ?? 10) / 100;
    this._visHiLo = { hi, lo };
    if (vol) this.pmin -= (hi - lo) * 0.22;
  }
  zoom(factor, anchorX = this.plot.w) {
    const i = this.xi(anchorX);
    this.spacing = Math.max(0.4, Math.min(60, this.spacing * factor));
    this.scroll = i + (this.plot.w - this.spacing / 2 - anchorX) / this.spacing;
    this._clampScroll();
    this.invalidate();
    this.emit('view');
  }
  _clampScroll() {
    const n = this.candles.length;
    const visBars = this.plot.w / this.spacing;
    this.scroll = Math.max(Math.min(visBars * 0.2, n), Math.min(n - 1 + visBars * 0.8, this.scroll));
  }
  goLatest() { this.scroll = this.candles.length - 1 + this.rightMargin; this.autoScale = true; this.invalidate(); }
  resetScale() { this.autoScale = true; this.invalidate(); }

  // ---------- Seri / indikator ----------
  _series() {
    if (this.chartType !== 'heikin') return this.candles;
    if (this._haSrc === this.candles && this._haLen === this.candles.length && this._haLast === this.candles.at(-1)) return this._ha;
    const out = [];
    this.candles.forEach((c, i) => {
      const cl = (c.o + c.h + c.l + c.c) / 4;
      const op = i ? (out[i - 1].o + out[i - 1].c) / 2 : (c.o + c.c) / 2;
      out.push({ t: c.t, o: op, c: cl, h: Math.max(c.h, op, cl), l: Math.min(c.l, op, cl), v: c.v });
    });
    this._ha = out; this._haSrc = this.candles; this._haLen = this.candles.length; this._haLast = this.candles.at(-1);
    return out;
  }

  // ---------- Gambar (drawings) ----------
  setDrawings(list) { this.drawings = list || []; this.selected = null; this.pending = null; this.history = []; this.future = []; this.invalidate(); }
  snapshot() { this.history.push(clone(this.drawings)); if (this.history.length > 100) this.history.shift(); this.future = []; }
  commit() { this.emit('drawings', this.drawings); this.invalidate(); }
  undo() { if (!this.history.length) return; this.future.push(clone(this.drawings)); this.drawings = this.history.pop(); this.selected = null; this.commit(); this.emit('select', null); }
  redo() { if (!this.future.length) return; this.history.push(clone(this.drawings)); this.drawings = this.future.pop(); this.selected = null; this.commit(); this.emit('select', null); }
  removeDrawing(d) { this.snapshot(); this.drawings = this.drawings.filter(x => x !== d); if (this.selected === d) { this.selected = null; this.emit('select', null); } this.commit(); }
  clearDrawings() { if (!this.drawings.length) return; this.snapshot(); this.drawings = []; this.selected = null; this.emit('select', null); this.commit(); }
  cloneDrawing(d) {
    this.snapshot();
    const n = clone(d); n.id = uid();
    n.points.forEach(p => { if (p.fx != null) { p.fx += 0.03; p.fy += 0.03; } else p.t += this.tfMs * 5; });
    this.drawings.push(n); this.selected = n; this.commit(); this.emit('select', n);
  }
  setTool(id) {
    this.tool = id; this.pending = null;
    if (id === 'replay' && this.replaySel == null && this.candles.length) this.replaySel = Math.max(10, Math.min(this.candles.length - 2, Math.round(this.xi(this.plot.w * 0.7))));
    this._tmoved = false;
    const precise = id && TOOLS[id] && !TOOLS[id].freehand && (this.touchMode ?? matchMedia('(pointer: coarse)').matches);
    this.tcur = precise ? (this.tcur || { x: this.plot.w / 2, y: this.plot.h / 2 }) : null;
    if (precise) this._tpoint();
    setTimeout(() => { this.emit('drawstep', this.drawStep()); this.emit('toolset', id); });
    if (id) { this.selected = null; this.emit('select', null); }
    this.canvas.style.cursor = id ? 'crosshair' : 'default';
    this.invalidate();
  }
  zoomOut() {
    const z = this.zoomStack.pop();
    if (z) Object.assign(this, z); else this.zoom(1 / 1.5, this.plot.w / 2);
    this.invalidate();
  }

  _geo(d) {
    const tool = TOOLS[d.tool];
    const g = new Geo(d.style);
    const P = d.points.map(p => this.toPx(p));
    const api = this.ctxApi();
    api.selected = this.selected === d || this.pending === d;
    try { tool.build(g, P, d, api); } catch (e) { console.warn(e); }
    // teks tambahan (tab "Teks" di pengaturan gambar)
    if (d.text && !tool.needsText && !tool.ownText && P.length) {
      const ts = d.textStyle || {};
      const font = `${ts.italic ? 'italic ' : ''}${ts.bold ? 'bold ' : ''}${ts.size || 13}px ${fontFam(ts)}`;
      let x, y, align = ts.halign || 'center';
      let rot = 0;
      const lh = (ts.size || 13) + 4, gap = (ts.size || 13) / 2 + 6;
      if (['hline', 'hray', 'vline'].includes(d.tool)) {
        const a = P[0], lines = d.text.split('\n'), va = ts.valign || 'top', ha = ts.halign || (d.tool === 'vline' ? 'right' : 'center');
        let bx, by, al, dxl = 0, dyl = lh;
        if (d.tool !== 'vline') {
          const x0 = d.tool === 'hray' ? a.x : 0, x1 = this.plot.w;
          bx = ha === 'left' ? x0 + 6 : ha === 'right' ? x1 - 6 : (x0 + x1) / 2; al = ha;
          by = a.y + (va === 'top' ? -gap - (lines.length - 1) * lh : va === 'bottom' ? gap : -(lines.length - 1) * lh / 2);
        } else if (ts.orient === 'vertical') {
          rot = -Math.PI / 2; dxl = lh; dyl = 0;
          by = va === 'top' ? 8 : va === 'bottom' ? this.plot.h - 8 : this.plot.h / 2; al = va === 'top' ? 'right' : va === 'bottom' ? 'left' : 'center';
          bx = a.x + (ha === 'left' ? -gap - (lines.length - 1) * lh : ha === 'right' ? gap : -(lines.length - 1) * lh / 2);
        } else {
          bx = a.x + (ha === 'left' ? -6 : ha === 'right' ? 6 : 0); al = ha === 'left' ? 'right' : ha === 'right' ? 'left' : 'center';
          by = va === 'top' ? 14 : va === 'bottom' ? this.plot.h - 14 - (lines.length - 1) * lh : this.plot.h / 2;
        }
        lines.forEach((line, k) => g.text(bx + k * dxl, by + k * dyl, line, { align: al, color: ts.color || d.style.color, font, dash: [], rot }));
        return { g, P };
      }
      if (tool.line && P[1]) {
        const [a, b] = P[0].x <= P[1].x ? [P[0], P[1]] : [P[1], P[0]];
        const t = align === 'left' ? 0 : align === 'right' ? 1 : 0.5;
        const inset = Math.min(6, (b.x - a.x) / 2);
        x = a.x + (b.x - a.x) * t + (align === 'left' ? inset : align === 'right' ? -inset : 0);
        y = a.y + (b.y - a.y) * t;
      } else {
        const xs = P.map(p => p.x), ys = P.map(p => p.y);
        x = align === 'left' ? Math.min(...xs) : align === 'right' ? Math.max(...xs) : (Math.min(...xs) + Math.max(...xs)) / 2;
        y = ts.valign === 'bottom' ? Math.max(...ys) : ts.valign === 'middle' ? (Math.min(...ys) + Math.max(...ys)) / 2 : Math.min(...ys);
      }
      const off = ts.valign === 'bottom' ? 14 : ts.valign === 'middle' ? 0 : -14;
      d.text.split('\n').forEach((line, k, arr) => g.text(x, y + off + (k - (ts.valign === 'bottom' ? 0 : arr.length - 1)) * ((ts.size || 13) + 4), line, { align, color: ts.color || d.style.color, font, dash: [] }));
    }
    return { g, P };
  }
  visibleOnTf(d) { return visAllows(d.vis, this.tfMs); }
  // nilai harga garis gambar pada indeks bar tertentu (untuk alarm pada garis)
  lineValueAt(d, i) {
    const [a, b] = d.points; if (!a) return null;
    if (['hline', 'hray', 'pricelabel'].includes(d.tool) || !b) return a.p;
    const ia = this.tToI(a.t), ib = this.tToI(b.t);
    if (Math.abs(ib - ia) < 1e-9) return null;
    return a.p + ((b.p - a.p) * (i - ia)) / (ib - ia);
  }
  _snap(x, y) {
    let i = Math.round(this.xi(x));
    let p = this.yp(y);
    if (this.magnet !== 'off' && this.candles[i]) {
      const c = this._series()[i];
      let best = null, bd = Infinity;
      for (const v of [c.o, c.h, c.l, c.c]) { const d = Math.abs(this.py(v) - y); if (d < bd) { bd = d; best = v; } }
      if (this.magnet === 'strong' || bd < 30) p = best;
    }
    return { t: this.iToT(i), p };
  }
  // Penggaris sudut: titik menempel ke kelipatan 15° relatif terhadap titik jangkar (dalam piksel layar)
  _angled(anchor, x, y, tool) {
    if (!this.angleSnap || !anchor || TOOLS[tool]?.freehand || TOOLS[tool]?.n === 1) return null;
    const a = this.toPx(anchor), dx = x - a.x, dy = y - a.y, len = Math.hypot(dx, dy);
    if (len < 4) return null;
    const step = Math.PI / 12, ang = Math.round(Math.atan2(dy, dx) / step) * step;
    const L = Math.abs(dx * Math.cos(ang) + dy * Math.sin(ang)) || len;
    const nx = a.x + Math.cos(ang) * L, ny = a.y + Math.sin(ang) * L;
    let deg = Math.round((-ang * 180) / Math.PI); if (deg <= -180) deg += 360;
    this._angleHint = { x: nx, y: ny, deg };
    return { t: this.iToT(this.xi(nx)), p: this.yp(ny) };
  }
  _scissorsPos() {
    const i = this.replaySel, k = this.candles[i];
    if (i == null || !k) return null;
    return { x: Math.round(this.ix(i) + this.spacing / 2) + 0.5, y: Math.min(this.plot.h - 40, Math.max(20, this.py(k.c))) };
  }
  _setReplaySel(x) {
    this.replaySel = Math.max(10, Math.min(this.candles.length - 2, Math.round(this.xi(x))));
    this.emit('replaysel', this.replaySel); this.invalidate();
  }
  // titik kursor presisi (dengan magnet & penggaris sudut)
  _tpoint() {
    const c = this.tcur; if (!c) return null;
    const pts = this.pending?.points;
    const anchor = pts && pts.length > 1 ? pts[pts.length - 2] : null;
    const pt = (anchor && this._angled(anchor, c.x, c.y, this.pending.tool)) || this._snap(c.x, c.y);
    this.tsnap = this.toPx(pt);
    return pt;
  }
  _tapPlace() {
    const tool = TOOLS[this.tool]; if (!tool) return;
    const pt = this._tpoint();
    this._tmoved = false;
    if (!this.pending) {
      this.pending = { id: uid(), tool: this.tool, points: [pt], style: { ...this.defaultStyle(this.tool) }, ...this.defaultExtras(this.tool) };
      if (tool.n === 1) this._finishPending(); else this.pending.points.push({ ...pt });
    } else {
      const pts = this.pending.points;
      if (tool.n === Infinity) {
        const prev = pts.length > 1 ? this.toPx(pts[pts.length - 2]) : null;
        if (prev && pts.length > 2 && Math.hypot(prev.x - this.tsnap.x, prev.y - this.tsnap.y) < 12) { pts.pop(); this._finishPending(); }
        else { pts[pts.length - 1] = pt; pts.push({ ...pt }); }
      } else {
        pts[pts.length - 1] = pt;
        if (pts.length >= tool.n) { tool.constrain?.(pts, this); this._finishPending(); }
        else { pts.push({ ...pt }); tool.constrain?.(pts, this); }
      }
    }
    this.emit('drawstep', this.drawStep());
  }
  // langkah petunjuk saat menggambar dengan sentuhan ("2 dari 4 · Ketuk untuk mengatur titik permulaan")
  drawStep() {
    const tool = TOOLS[this.tool];
    if (!tool || tool.freehand || !this.tcur) return null;
    const placed = this.pending ? this.pending.points.length - 1 : 0, n = tool.n, mv = !!this._tmoved;
    const last = n !== Infinity && placed === n - 1;
    let text;
    if (placed === 0) text = mv ? 'Ketuk untuk mengatur titik permulaan' : 'Gerakkan kursor ke titik permulaan';
    else if (last) text = mv ? 'Ketuk untuk menyelesaikan' : 'Gerakkan kursor ke titik terakhir';
    else text = mv ? 'Ketuk untuk mengatur titik berikutnya' : (n === Infinity ? 'Gerakkan kursor ke titik berikutnya (ketuk 2x di titik terakhir untuk selesai)' : 'Gerakkan kursor ke titik berikutnya');
    return { k: placed * 2 + (mv ? 2 : 1), total: n === Infinity ? null : n * 2, text };
  }
  _hitHandle(d, x, y, tol) {
    if (TOOLS[d.tool].freehand) return -1;
    const P = d.points.map(p => this.toPx(p));
    for (let k = 0; k < P.length; k++) if (Math.hypot(P[k].x - x, P[k].y - y) <= tol) return k;
    return -1;
  }
  _hitDrawing(x, y, tol) {
    if (this.hidden) return null;
    for (let k = this.drawings.length - 1; k >= 0; k--) {
      const d = this.drawings[k];
      if (d.hidden || !this.visibleOnTf(d)) continue;
      if (this._hitHandle(d, x, y, tol) >= 0) return d;
      if (hit(this._geo(d).g, { x, y }, tol)) return d;
    }
    return null;
  }
  _finishPending() {
    const d = this.pending; this.pending = null;
    const tool = TOOLS[d.tool];
    if (tool.needsText) {
      const s = window.prompt('Masukkan teks:', d.text || '');
      if (!s) { this.invalidate(); return; }
      d.text = s;
    }
    tool.onCreate?.(d, this);
    this.snapshot();
    this.drawings.push(d);
    if (!tool.temp) { this.selected = d; this.emit('select', d); }
    this.commit();
    if (!this.stay) { this.setTool(null); this.emit('tool', null); }
    if (tool.editTab) setTimeout(() => this.emit('editnew', d));
  }
  boundsOf(d) {
    const P = d.points.map(p => this.toPx(p));
    const xs = P.map(p => p.x), ys = P.map(p => p.y);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  }

  // ---------- Input ----------
  _bind() {
    const cv = this.canvas;
    cv.style.touchAction = 'none';
    cv.addEventListener('pointerdown', e => this._down(e));
    cv.addEventListener('pointermove', e => this._move(e));
    window.addEventListener('pointerup', e => this._up(e));
    window.addEventListener('pointercancel', e => this._up(e));
    cv.addEventListener('pointerleave', e => { if (!isTouch(e)) { this.cursor = null; this.invalidate(); } });
    cv.addEventListener('wheel', e => {
      e.preventDefault();
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left;
      if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        this.scroll += (e.deltaX || e.deltaY) / this.spacing; this._clampScroll(); this.invalidate();
      } else this.zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12, Math.min(x, this.plot.w));
    }, { passive: false });
    cv.addEventListener('dblclick', e => {
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (x > this.plot.w) this.resetScale();
      else if (y >= this.timeY) { this.spacing = 8; this.goLatest(); }
      else if (y > this.plot.h) { /* pane indikator */ }
      else if (this.pending && TOOLS[this.pending.tool].n === Infinity) {
        if (this.pending.points.length > 2) { this.pending.points.pop(); this._finishPending(); }
      } else {
        const d = this._hitDrawing(x, y, 6);
        if (d && TOOLS[d.tool].needsText) {
          const s = window.prompt('Ubah teks:', d.text || '');
          if (s != null) { this.snapshot(); d.text = s; this.commit(); }
        }
      }
    });
  }
  _pos(e) { const r = this.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

  _down(e) {
    const { x, y } = this._pos(e);
    this.canvas.setPointerCapture?.(e.pointerId);
    this.pointers.set(e.pointerId, { x, y });
    const tol = isTouch(e) ? 16 : 7;
    const touch = isTouch(e);
    if (!touch) this.cursor = { x, y, touch: false };
    else if (this.crossMode && this.pointers.size === 1) { this.crossMode = false; this.cursor = null; this.emit('crosshair', null); this._crossTapped = true; }
    else if (!this.crossMode) this.cursor = null;

    // hapus pengukuran sementara pada klik berikutnya
    const temps = this.drawings.filter(d => TOOLS[d.tool].temp);
    if (temps.length && !(this.pending && TOOLS[this.pending.tool].temp)) { this.drawings = this.drawings.filter(d => !TOOLS[d.tool].temp); this.commit(); }

    if (this.pointers.size === 2) { // pinch
      const [a, b] = [...this.pointers.values()];
      this.drag = { type: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y), spacing: this.spacing, cx: (a.x + b.x) / 2 };
      return;
    }
    const lh = (this._legendHits || []).find(r => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1);
    if (lh && !this.tool) {
      if (lh.id === '__collapse') { this.legendCollapsed = !this.legendCollapsed; this.emit('legendcollapse', this.legendCollapsed); this.invalidate(); return; }
      this.emit('study', { id: lh.id, rect: lh }); return;
    }
    if (this.tool === 'replay' && x < this.plot.w) {
      const sc = this._scissorsPos();
      if (sc && Math.hypot(x - sc.x, y - sc.y) <= (touch ? 26 : 16)) { this.drag = { type: 'cut' }; return; }
      this.drag = { type: 'replaysel' };
      this._setReplaySel(x);
      return;
    }
    if (y >= this.timeY) { this.drag = { type: 'time', x, spacing: this.spacing }; return; }
    if (y > this.plot.h) { this.drag = { type: 'pan', x, y, scroll: this.scroll, pmin: this.pmin, pmax: this.pmax, auto: true }; return; }
    if (x > this.plot.w) { this.drag = { type: 'price', y, pmin: this.pmin, pmax: this.pmax }; this.autoScale = false; return; }

    if (this.tool === 'zoomin') { this.drag = { type: 'zoomrect', x0: x, y0: y, x, y }; return; }
    if (this.tool === 'eraser') {
      const d = this._hitDrawing(x, y, tol);
      if (d) this.removeDrawing(d);
      return;
    }
    // Mode kursor presisi (sentuh): geser jari untuk memindahkan kursor, ketuk untuk menaruh titik
    if (touch && this.tool && TOOLS[this.tool] && !TOOLS[this.tool].freehand) {
      this.tcur ||= { x: this.plot.w / 2, y: this.plot.h / 2 };
      this.drag = { type: 'tcur', sx: x, sy: y, cx: this.tcur.x, cy: this.tcur.y, moved: false };
      return;
    }
    if (this.tool && TOOLS[this.tool]) {
      const pt = this._snap(x, y);
      const tool = TOOLS[this.tool];
      if (tool.freehand) {
        this.pending = { id: uid(), tool: this.tool, points: [{ t: this.iToT(this.xi(x)), p: this.yp(y) }], style: { ...this.defaultStyle(this.tool) }, ...this.defaultExtras(this.tool) };
        this.drag = { type: 'brush', lx: x, ly: y };
        return;
      }
      if (tool.n === Infinity && this.pending) {
        const pts = this.pending.points, prev = pts.length > 1 ? this.toPx(pts[pts.length - 2]) : null;
        if (prev && Math.hypot(prev.x - x, prev.y - y) < (isTouch(e) ? 18 : 8) && pts.length > 2) { pts.pop(); return this._finishPending(); }
        const ap = this._angled(pts[pts.length - 2], x, y, this.pending.tool) || pt;
        pts[pts.length - 1] = ap; pts.push({ ...ap }); this.invalidate(); return;
      }
      if (!this.pending) {
        this.pending = { id: uid(), tool: this.tool, points: [pt], style: { ...this.defaultStyle(this.tool) }, ...this.defaultExtras(this.tool) };
        if (tool.n === 1) return this._finishPending();
        this.pending.points.push({ ...pt });
        this.drag = { type: 'place', x, y, moved: false };
      } else {
        this.pending.points[this.pending.points.length - 1] = this._angled(this.pending.points[this.pending.points.length - 2], x, y, this.pending.tool) || pt;
        if (this.pending.points.length >= tool.n) { tool.constrain?.(this.pending.points, this); return this._finishPending(); }
        this.pending.points.push({ ...pt });
        tool.constrain?.(this.pending.points, this);
        this.drag = { type: 'place', x, y, moved: false };
      }
      this.invalidate();
      return;
    }
    // seleksi / geser gambar
    if (this.selected && !this.lockAll && !this.selected.locked) {
      const k = this._hitHandle(this.selected, x, y, tol + 3);
      if (k >= 0) { this.snapshot(); this.drag = { type: 'handle', d: this.selected, k }; return; }
    }
    const d = this._hitDrawing(x, y, tol);
    if (d) {
      if (this.selected !== d) { this.selected = d; this.emit('select', d); }
      if (!this.lockAll && !d.locked) {
        this.snapshot();
        const start = { i: this.xi(x), p: this.yp(y) };
        this.drag = { type: 'move', d, start, orig: clone(d.points), moved: false, sx: x, sy: y };
      }
      this.invalidate();
      return;
    }
    const al = this.alerts.find(a => Math.abs(this.py(a.price) - y) <= tol);
    if (al) { this.drag = { type: 'alert', al, moved: false }; return; }
    if (this.selected) { this.selected = null; this.emit('select', null); }
    this._mom = null;
    const pd = this.drag = { type: 'pan', x, y, scroll: this.scroll, pmin: this.pmin, pmax: this.pmax, auto: this.autoScale, moved: false, touch };
    // tekan lama (sentuh) -> tampilkan crosshair
    clearTimeout(this._lp);
    if (touch) this._lp = setTimeout(() => {
      if (this.drag !== pd || pd.moved || this.pointers.size !== 1) return;
      this.drag = { type: 'cross' }; this.crossMode = true;
      this.cursor = { x, y, touch: true };
      try { navigator.vibrate?.(15); } catch { /* */ }
      this.emit('crosshair', this._crossInfo(x)); this.invalidate();
    }, 450);
    this.invalidate();
  }

  _move(e) {
    const { x, y } = this._pos(e);
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x, y });
    const dr = this.drag;
    if (!isTouch(e) || dr?.type === 'cross') this.cursor = { x, y, touch: isTouch(e) };
    if (this.pending && (!dr || dr.type === 'place')) {
      if (dr) dr.moved ||= Math.hypot(x - dr.x, y - dr.y) > 8;
      if (!isTouch(e) || dr) {
        const pts = this.pending.points;
        pts[pts.length - 1] = this._angled(pts[pts.length - 2], x, y, this.pending.tool) || this._snap(x, y);
        TOOLS[this.pending.tool].constrain?.(pts, this);
      }
    }
    if (dr) {
      if (dr.type === 'tcur') {
        if (Math.hypot(x - dr.sx, y - dr.sy) > 6) { dr.moved = true; this._tmoved = true; }
        const w = this.plot.w, h = this.plot.h;
        this.tcur = { x: Math.max(0, Math.min(w - 1, dr.cx + x - dr.sx)), y: Math.max(0, Math.min(h - 1, dr.cy + y - dr.sy)) };
        const pt = this._tpoint();
        if (this.pending) { const pts = this.pending.points; pts[pts.length - 1] = pt; TOOLS[this.pending.tool].constrain?.(pts, this); }
        this.emit('drawstep', this.drawStep());
      } else if (dr.type === 'replaysel') {
        this._setReplaySel(x);
      } else if (dr.type === 'cross') {
        this.emit('crosshair', this._crossInfo(x));
      } else if (dr.type === 'brush' && this.pending) {
        if (Math.hypot(x - dr.lx, y - dr.ly) > 3) { this.pending.points.push({ t: this.iToT(this.xi(x)), p: this.yp(y) }); dr.lx = x; dr.ly = y; }
      } else if (dr.type === 'alert') {
        dr.al.price = this.yp(y); dr.moved = true;
      } else if (dr.type === 'pinch' && this.pointers.size >= 2) {
        const [a, b] = [...this.pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const target = dr.spacing * dist / dr.dist;
        this.zoom(target / this.spacing, dr.cx);
      } else if (dr.type === 'pan') {
        if (Math.hypot(x - dr.x, y - dr.y) > 8) { dr.moved = true; clearTimeout(this._lp); this._tip = null; }
        { const now = performance.now(); if (dr.lt) { const dt = Math.max(1, now - dr.lt), v = (x - dr.lx) / dt; dr.v = (dr.v ?? v) * 0.6 + v * 0.4; } dr.lt = now; dr.lx = x; }
        this.scroll = dr.scroll + (dr.x - x) / this.spacing;
        this._clampScroll();
        this.emit('view');
        if (!dr.auto) {
          const dp = ((y - dr.y) / this.plot.h) * (dr.pmax - dr.pmin);
          this.pmin = dr.pmin + dp; this.pmax = dr.pmax + dp;
        }
      } else if (dr.type === 'price') {
        const f = Math.exp((y - dr.y) / 150);
        const midp = (dr.pmin + dr.pmax) / 2, half = (dr.pmax - dr.pmin) / 2 * f;
        this.pmin = midp - half; this.pmax = midp + half;
      } else if (dr.type === 'time') {
        this.spacing = Math.max(0.4, Math.min(60, dr.spacing * Math.exp((x - dr.x) / 150)));
        this.scroll = this.scroll; this._clampScroll();
      } else if (dr.type === 'handle') {
        const anc = dr.d.points[dr.k - 1] || dr.d.points[dr.k + 1];
        dr.d.points[dr.k] = this._angled(anc, x, y, dr.d.tool) || this._snap(x, y);
        TOOLS[dr.d.tool].constrain?.(dr.d.points, this);
        this.emit('select', dr.d);
      } else if (dr.type === 'move') {
        const di = Math.round(this.xi(x) - dr.start.i), dp = this.yp(y) - dr.start.p;
        dr.moved = true;
        dr.d.points = dr.orig.map(p => p.fx != null ? { fx: p.fx + (x - dr.sx) / this.plot.w, fy: p.fy + (y - dr.sy) / this.plot.h } : { t: this.iToT(Math.round(this.tToI(p.t)) + di), p: p.p + dp });
        this.emit('select', dr.d);
      } else if (dr.type === 'zoomrect') { dr.x = x; dr.y = y; }
    }
    if (this.cursor) this.emit('crosshair', this._crossInfo(this.cursor.x));
    this.invalidate();
  }

  _up(e) {
    this.pointers.delete(e.pointerId);
    this._angleHint = null;
    const dr = this.drag;
    if (!dr) return;
    if (dr.type === 'pinch') { if (this.pointers.size < 2) this.drag = null; return; }
    this.drag = null;
    clearTimeout(this._lp);
    const up = this._pos(e);
    if (dr.type === 'cross') { this.invalidate(); return; }
    if (dr.type === 'cut') { this.emit('replaycut', this.replaySel); return; }
    if (dr.type === 'tcur') { if (!dr.moved) this._tapPlace(); this.invalidate(); return; }
    if (!this.tool && !dr.moved && (dr.type === 'pan' || dr.type === 'move' || dr.type === 'cross0')) {
      const hit = this._tipAt(up.x, up.y);
      const prev = this._tip;
      this._tip = hit ? { text: hit.text, x: (hit.x0 + hit.x1) / 2, y0: hit.y0, y1: hit.y1 } : null;
      if (hit || prev) this.invalidate();
    }
    // ketuk 2x (sentuh)
    if (isTouch(e) && ((dr.type === 'pan' && !dr.moved) || (dr.type === 'move' && !dr.moved))) {
      const now = Date.now(), lt = this._lastTap;
      if (lt && now - lt.t < 350 && Math.hypot(up.x - lt.x, up.y - lt.y) < 30 && !this._crossTapped) {
        this._lastTap = null;
        if (dr.type === 'move') { this.history.pop(); this.emit('dbldraw', dr.d); return; }
        this.emit('dbltap', up);
      } else this._lastTap = { t: now, x: up.x, y: up.y };
    }
    this._crossTapped = false;
    // inersia: setelah jari dilepas, chart melambat perlahan
    if (dr.type === 'pan' && dr.moved && dr.v && performance.now() - dr.lt < 80 && Math.abs(dr.v) > 0.25 && !this.reduceMotion) this._mom = { v: Math.max(-6, Math.min(6, dr.v)), t: performance.now() };
    if (dr.type === 'brush') { if (this.pending?.points.length > 1) this._finishPending(); else this.pending = null; this.invalidate(); return; }
    if (dr.type === 'alert') { if (dr.moved) this.emit('alertmove', dr.al); else this.emit('alertclick', dr.al); this.invalidate(); return; }
    if (dr.type === 'place' && dr.moved && this.pending && this.pending.points.length === 2 && TOOLS[this.pending.tool].n === 2) {
      this._finishPending();
    } else if (dr.type === 'handle' || (dr.type === 'move' && dr.moved)) {
      this.commit();
    } else if (dr.type === 'move' && !dr.moved) {
      this.history.pop();
    } else if (dr.type === 'zoomrect') {
      if (Math.abs(dr.x - dr.x0) > 10) {
        this.zoomStack.push({ spacing: this.spacing, scroll: this.scroll, pmin: this.pmin, pmax: this.pmax, autoScale: this.autoScale });
        const i0 = this.xi(Math.min(dr.x, dr.x0)), i1 = this.xi(Math.max(dr.x, dr.x0));
        const p0 = this.yp(Math.max(dr.y, dr.y0)), p1 = this.yp(Math.min(dr.y, dr.y0));
        this.spacing = Math.max(0.4, Math.min(60, this.plot.w / Math.max(1, i1 - i0)));
        this.scroll = i1 + 0.5;
        if (Math.abs(dr.y - dr.y0) > 10) { this.autoScale = false; this.pmin = p0; this.pmax = p1; }
      }
      if (!this.stay) { this.setTool(null); this.emit('tool', null); }
    }
    if (isTouch(e) && !this.pending) { /* biarkan crosshair terakhir */ }
    this.invalidate();
  }

  defaultExtras(tool) {
    const x = this.extraDefaults?.[tool], out = x ? JSON.parse(JSON.stringify(x)) : {};
    // pilihan dari panel Visual (emoji/stiker/ikon) untuk gambar berikutnya
    if (this.nextOpt?.tool === tool) out.opt = { ...(out.opt || {}), ...this.nextOpt.opt };
    return out;
  }
  defaultStyle(tool) {
    const s = this.styleDefaults?.[tool];
    return s || TOOLS[tool].defStyle || { color: '#2962ff', width: 2, dash: [] };
  }

  _crossInfo(x) {
    const i = Math.round(this.xi(x));
    const c = this.candles[i];
    return c ? { ...c, i, prev: this.candles[i - 1] } : null;
  }

  // ---------- Render ----------
  draw() {
    // candle berjalan: tampilkan harga penutupan yang sedang beranimasi, lalu kembalikan data asli
    const c = this.candles, last = c[c.length - 1];
    if (!this._liveAnim || !last) { this._drawFrame(); this._drawTip(); return; }
    const real = last, v = this._liveClose(last);
    c[c.length - 1] = { ...last, c: v, h: Math.max(last.h, v), l: Math.min(last.l, v) };
    try { this._drawFrame(); this._drawTip(); } finally { c[c.length - 1] = real; }
  }
  // tooltip dari skrip Pine (label / sel tabel): muncul saat diketuk, hilang saat ketuk di tempat lain
  _tipAt(x, y) { return (this._tipHits || []).slice().reverse().find(r => x >= r.x0 - 4 && x <= r.x1 + 4 && y >= r.y0 - 4 && y <= r.y1 + 4); }
  _drawTip() {
    const tp = this._tip; if (!tp || !this.candles.length) return;
    const { ctx } = this, dark = this.theme === THEMES.dark, pad = 8, lh = 15, maxW = Math.min(320, this.plot.w - 20);
    ctx.save(); ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); ctx.font = '12px system-ui';
    const L = [];
    for (const para of String(tp.text).split('\n')) {
      let cur = '';
      for (const w of para.split(' ')) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW - pad * 2 && cur) { L.push(cur); cur = w; } else cur = t; }
      L.push(cur);
    }
    const W = Math.min(maxW, Math.max(...L.map(t => ctx.measureText(t).width)) + pad * 2), H = L.length * lh + pad * 2 - 3;
    let x = Math.max(6, Math.min(this.plot.w - W - 6, tp.x - W / 2)), y = tp.y1 + 6;
    if (y + H > this.plot.h - 4) y = Math.max(4, tp.y0 - H - 6);
    ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = 8;
    ctx.fillStyle = dark ? '#2a2e39' : '#ffffff'; roundRect(ctx, x, y, W, H, 6); ctx.fill(); ctx.shadowBlur = 0;
    ctx.strokeStyle = dark ? '#434651' : '#d1d4dc'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = dark ? '#d1d4dc' : '#131722'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    L.forEach((t, k) => ctx.fillText(t, x + pad, y + pad + lh * k + lh / 2 - 2));
    ctx.restore();
  }
  _drawFrame() {
    const { ctx, dpr, theme: th } = this;
    const { w } = this.plot;
    const L = this.layout(), h = L.mainH, tY = this.timeY;
    this._legendHits = []; this._tipHits = [];
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = this.cs.bg || th.bg; ctx.fillRect(0, 0, this.W, this.H);
    if (!this.candles.length) {
      ctx.fillStyle = th.axisText; ctx.font = '14px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(this.loadingText || 'Memuat data…', w / 2, h / 2);
      return;
    }
    this._autoscale();
    const series = this._series();
    const [from, to] = this.visibleRange();
    const toFar = Math.ceil(this.xi(w)) + 1;
    if (!this.replay && !this.loadingMore && !this.noMore && this.xi(0) < 300 && this.candles.length < 30000) {
      this.loadingMore = true; setTimeout(() => this.emit('needmore'));
    }

    // grid + sumbu harga
    const step = niceStep((this.pmax - this.pmin) / Math.max(2, h / 34));
    ctx.font = '11px system-ui'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    const ticks = [];
    for (let p = Math.ceil(this.pmin / step) * step; p <= this.pmax; p += step) ticks.push(p);
    ctx.strokeStyle = this.cs.gridColor || th.grid; ctx.lineWidth = 1;
    const tLabels = this._timeTicks(from, to);
    if (this.cs.grid !== false) {
      ctx.beginPath();
      if (this.cs.gridH !== false) for (const p of ticks) { const y = Math.round(this.py(p)) + 0.5; ctx.moveTo(0, y); ctx.lineTo(w, y); }
      if (this.cs.gridV !== false) for (const t of tLabels) { const x = Math.round(t.x) + 0.5; ctx.moveTo(x, 0); ctx.lineTo(x, tY); }
      ctx.stroke();
    }
    if (this.cs.watermark && this.watermarkText) {
      ctx.save(); ctx.fillStyle = th === THEMES.dark ? 'rgba(255,255,255,.06)' : 'rgba(19,23,34,.06)';
      ctx.font = `bold ${Math.max(28, Math.min(90, w / 8))}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(this.watermarkText, w / 2, h / 2); ctx.restore();
    }

    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();

    // indikator overlay (di belakang candle: volume, pita)
    const mainSt = this._mainStudies();
    const py = v => this.py(v);
    for (const st of mainSt) {
      const r = this.studyResult(st); if (!r) continue;
      if (r.volume) this._drawVolume(r.volume, from, to, h);
      this._drawResult(r, from, toFar, py, { back: true });
    }

    // seri harga (saat memilih titik replay, bar setelah garis dibuat pudar)
    this._barCols = null;
    for (const st of mainSt) { const r = this.studyResult(st); if (r?.barColors) { this._barCols = this._barCols || []; r.barColors.forEach((c, k) => { if (c) this._barCols[k] = c; }); } }
    const cur0 = this.cursor;
    const fadeFrom = this.tool === 'replay' && this.replaySel != null ? this.replaySel + 1 : null;
    const drawSer = () => {
      if (this.hideSeries) return;
      if (fadeFrom != null && fadeFrom <= to) {
        this._drawSeries(series, from, Math.min(to, fadeFrom - 1));
        ctx.globalAlpha = 0.25; this._drawSeries(series, Math.max(from, fadeFrom), to); ctx.globalAlpha = 1;
      } else this._drawSeries(series, from, to);
    };
    if (!this.seriesOnTop) drawSer();

    for (const st of mainSt) { const r = this.studyResult(st); if (r) this._drawResult(r, from, toFar, py, { back: false }); }

    // garis harga terakhir
    const last = this.candles[this.candles.length - 1];
    const lastCol = last.c >= last.o ? this.cs.upColor : this.cs.downColor;
    const ly = Math.round(this.py(last.c)) + 0.5;
    if (this.cs.priceLine) {
      ctx.setLineDash([2, 3]); ctx.strokeStyle = lastCol; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, ly); ctx.lineTo(w, ly); ctx.stroke(); ctx.setLineDash([]);
    }

    // garis penutupan hari sebelumnya
    this._pdc = null;
    if (this.cs.prevDayClose && this.tfMs < 86400e3) {
      const n = this.candles.length, dayOf = t => Math.floor((t + this.tzOff(t)) / 86400e3), today = dayOf(last.t);
      for (let i = n - 1; i >= 0; i--) if (dayOf(this.candles[i].t) < today) { this._pdc = this.candles[i].c; break; }
      if (this._pdc != null) {
        const y = Math.round(this.py(this._pdc)) + 0.5;
        ctx.strokeStyle = '#9598a1'; ctx.setLineDash([6, 4]); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); ctx.setLineDash([]);
      }
    }
    // alarm
    const alertsShown = this.alerts.filter(a => a.active || !this.cs.alertsActiveOnly);
    for (const al of alertsShown) {
      const y = Math.round(this.py(al.price)) + 0.5;
      ctx.strokeStyle = al.active ? this.cs.alertColor || '#ff9800' : '#9598a1'; ctx.setLineDash([6, 4]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); ctx.setLineDash([]);
    }

    // paper trading (replay)
    if (this.paper) {
      for (const m of this.paper.marks) {
        const i = Math.round(this.tToI(m.t)); if (i < from - 1 || i > to + 1) continue;
        const x = this.ix(i), y = this.py(m.p);
        if (m.kind === 'in') {
          ctx.fillStyle = m.dir > 0 ? '#089981' : '#f23645'; ctx.beginPath();
          if (m.dir > 0) { ctx.moveTo(x, y + 4); ctx.lineTo(x - 6, y + 13); ctx.lineTo(x + 6, y + 13); }
          else { ctx.moveTo(x, y - 4); ctx.lineTo(x - 6, y - 13); ctx.lineTo(x + 6, y - 13); }
          ctx.fill();
        } else { ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fillStyle = m.win ? '#089981' : '#f23645'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke(); }
      }
      for (const ps of this.paper.positions) {
        const ln = (pr, col, dash) => { const y = Math.round(this.py(pr)) + 0.5; ctx.strokeStyle = col; ctx.setLineDash(dash); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); ctx.setLineDash([]); };
        ln(ps.entry, ps.dir > 0 ? '#2962ff' : '#9c27b0', []);
        if (ps.sl != null) ln(ps.sl, '#f23645', [6, 4]);
        if (ps.tp != null) ln(ps.tp, '#089981', [6, 4]);
        const y = this.py(ps.entry), txt = `${ps.dir > 0 ? 'LONG' : 'SHORT'} ${ps.units}  ${ps.pnl >= 0 ? '+' : ''}${ps.pnl.toFixed(2)}`;
        ctx.font = 'bold 11px system-ui'; const tw = ctx.measureText(txt).width + 14;
        ctx.fillStyle = ps.pnl >= 0 ? '#089981' : '#f23645'; roundRect(ctx, 8, y - 10, tw, 20, 4); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(txt, 15, y);
      }
    }
    // gambar
    if (!this.hidden) {
      for (const d of this.drawings) if (!d.hidden && this.visibleOnTf(d)) this._drawDrawing(d, d === this.selected);
    }
    if (this.seriesOnTop) drawSer();
    if (this.pending) this._drawDrawing(this.pending, true);

    // zoom rect
    if (this.drag?.type === 'zoomrect') {
      const r = this.drag;
      ctx.fillStyle = 'rgba(41,98,255,.12)'; ctx.strokeStyle = '#2962ff'; ctx.lineWidth = 1;
      ctx.fillRect(Math.min(r.x0, r.x), Math.min(r.y0, r.y), Math.abs(r.x - r.x0), Math.abs(r.y - r.y0));
      ctx.strokeRect(Math.min(r.x0, r.x), Math.min(r.y0, r.y), Math.abs(r.x - r.x0), Math.abs(r.y - r.y0));
    }
    // pemilihan titik awal replay
    const cur = this.cursor;
    if (this.tool === 'replay' && this.replaySel != null) {
      const i = this.replaySel, x = Math.round(this.ix(i) + this.spacing / 2) + 0.5, k = this.candles[i];
      ctx.strokeStyle = '#2962ff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      const sc = this._scissorsPos();
      if (sc) { // ikon gunting (ketuk untuk memotong chart & mulai replay)
        ctx.beginPath(); ctx.arc(sc.x, sc.y, 15, 0, Math.PI * 2);
        ctx.fillStyle = '#2962ff'; ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = '17px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('✂', sc.x, sc.y + 1);
      }
      ctx.beginPath(); ctx.arc(x, h - 12, 8, 0, Math.PI * 2); ctx.fillStyle = this.cs.bg || this.theme.bg; ctx.fill();
      ctx.strokeStyle = '#2962ff'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    // crosshair dari chart lain (sinkronisasi layout)
    if (this.extCross != null && !(cur && cur.x < w)) {
      const x = Math.round(this.ix(Math.round(this.tToI(this.extCross)))) + 0.5;
      ctx.strokeStyle = th.cross; ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); ctx.setLineDash([]);
    }
    // kursor presisi (mode sentuh saat menggambar)
    if (this.tcur && this.tool && TOOLS[this.tool]) {
      const sp = this.tsnap || this.tcur;
      ctx.strokeStyle = '#2962ff'; ctx.lineWidth = 1; ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(Math.round(sp.x) + 0.5, 0); ctx.lineTo(Math.round(sp.x) + 0.5, h); ctx.moveTo(0, Math.round(sp.y) + 0.5); ctx.lineTo(w, Math.round(sp.y) + 0.5); ctx.stroke();
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 4, 0, Math.PI * 2); ctx.fillStyle = '#2962ff'; ctx.fill();
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 9, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(41,98,255,.35)'; ctx.lineWidth = 2; ctx.stroke();
    }
    if (this._angleHint && (this.drag || this.pending)) {
      const hnt = this._angleHint, s2 = `${hnt.deg}°`;
      ctx.font = 'bold 12px system-ui'; const tw = ctx.measureText(s2).width + 12;
      ctx.fillStyle = '#131722'; roundRect(ctx, hnt.x + 12, hnt.y - 28, tw, 20, 4); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(s2, hnt.x + 18, hnt.y - 18);
    }
    ctx.restore();

    // legenda indikator utama
    let ly0 = this.legendTop || 34;
    const listed = this.hideStudies ? [] : this.studies.filter(s => INDICATORS[s.type] && (INDICATORS[s.type].pane === 'main' || s.hidden || !this.visibleOnTf(s)));
    if (this.studies.length && !this.legendCollapsed) {
      for (const st of listed) {
        const off = st.hidden || !this.visibleOnTf(st);
        this._legend(st, 10, ly0, off ? null : this.studyResult(st), off); ly0 += 20;
      }
    }
    if (this.studies.length) this._collapseBtn(10, ly0 + 2);

    // pane indikator
    for (const pn of L.panes) this._drawPane(pn, from, toFar, tLabels);

    // crosshair
    if (cur && cur.x < w && cur.y < tY) {
      const cx = Math.round(this.ix(Math.round(this.xi(cur.x)))) + 0.5, cy = Math.round(cur.y) + 0.5;
      ctx.strokeStyle = this.cs.crossColor || th.cross; ctx.setLineDash({ solid: [], dot: [1, 3] }[this.cs.crossStyle] || [4, 4]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, tY); ctx.moveTo(0, cy); ctx.lineTo(w, cy); ctx.stroke();
      ctx.setLineDash([]);
    }

    // area sumbu
    ctx.fillStyle = this.cs.bg || th.bg;
    ctx.fillRect(w, 0, AXIS_W, h); ctx.fillRect(0, tY, this.W, TIME_H);
    ctx.strokeStyle = th.grid; ctx.beginPath(); ctx.moveTo(w + 0.5, 0); ctx.lineTo(w + 0.5, tY); ctx.moveTo(0, tY + 0.5); ctx.lineTo(this.W, tY + 0.5); ctx.stroke();
    const fs = this.cs.scaleSize || 11;
    ctx.fillStyle = this.cs.scaleText || th.axisText; ctx.textAlign = 'left'; ctx.font = `${fs}px system-ui`; ctx.textBaseline = 'middle';
    for (const p of ticks) ctx.fillText(this.fmt(p), w + 8, this.py(p));
    ctx.textAlign = 'center';
    for (const t of tLabels) { ctx.font = `${t.bold ? 'bold ' : ''}${fs}px system-ui`; ctx.fillText(t.s, t.x, tY + 14); }
    for (const pn of L.panes) this._paneAxis(pn);

    // label harga terakhir + hitung mundur
    const remain = this.tfMs - ((Date.now() - last.t) % this.tfMs);
    const showCd = this.cs.countdown && !this.replay && remain > 0 && this.tfMs <= 86400000;
    if (this.cs.lastLabel !== false) {
      const fl = this._flash, ft = fl ? (performance.now() - fl.t0) / 650 : 1;
      if (ft < 1) { ctx.save(); ctx.globalAlpha = 0.45 * (1 - ft); ctx.fillStyle = fl.up ? '#089981' : '#f23645'; roundRect(ctx, this.plot.w - 3, ly - 13, AXIS_W + 4, showCd ? 38 : 26, 5); ctx.fill(); ctx.restore(); }
      this._axisLabel(ly, this.fmt(last.c), lastCol, '#fff', showCd ? fmtCountdown(remain) : null);
    }
    for (const al of this.alerts.filter(a => a.active || !this.cs.alertsActiveOnly)) this._axisLabel(this.py(al.price), '⏰ ' + this.fmt(al.price), al.active ? this.cs.alertColor || '#ff9800' : '#9598a1', '#fff');
    if (this.paper) for (const ps of this.paper.positions) {
      this._axisLabel(this.py(ps.entry), this.fmt(ps.entry), ps.dir > 0 ? '#2962ff' : '#9c27b0', '#fff');
      if (ps.sl != null) this._axisLabel(this.py(ps.sl), 'SL ' + this.fmt(ps.sl), '#f23645', '#fff');
      if (ps.tp != null) this._axisLabel(this.py(ps.tp), 'TP ' + this.fmt(ps.tp), '#089981', '#fff');
    }
    if (this.cs.hiLo && this._visHiLo) {
      this._axisLabel(this.py(this._visHiLo.hi), this.fmt(this._visHiLo.hi), '#787b86', '#fff');
      this._axisLabel(this.py(this._visHiLo.lo), this.fmt(this._visHiLo.lo), '#787b86', '#fff');
    }
    if (this._pdc != null) this._axisLabel(this.py(this._pdc), this.fmt(this._pdc), '#9598a1', '#fff');

    // label harga / waktu permanen (Garis horizontal, vertikal, persilangan)
    if (!this.hidden) for (const d of this.drawings) {
      if (d.hidden || !this.visibleOnTf(d) || d === this.selected || !['hline', 'hray', 'vline', 'crossline'].includes(d.tool)) continue;
      const p = d.points[0], P = this.toPx(p), o = d.opt || {}, def = TOOLS[d.tool].defOpt || {};
      if (d.tool !== 'vline' && (o.priceLabels ?? def.priceLabels)) this._axisLabel(P.y, this.fmt(p.p), d.style.color, '#fff');
      if ((d.tool === 'vline' || d.tool === 'crossline') && (o.timeLabel ?? def.timeLabel)) this._timeLabel(P.x, this._ft(p.t), d.style.color);
    }
    // label sumbu untuk gambar terpilih
    if (this.selected && !this.hidden) {
      const pts = this.selected.points;
      for (const p of pts) {
        if (p.fx != null) continue;
        const P = this.toPx(p);
        this._axisLabel(P.y, this.fmt(p.p), '#2962ff', '#fff');
        if (pts.length <= 2) this._timeLabel(P.x, this._ft(p.t), '#2962ff');
      }
    }
    if (cur && cur.x < w && cur.y < tY) {
      if (cur.y < h) this._axisLabel(cur.y, this.fmt(this.yp(cur.y)), th.crossBg, '#fff');
      else {
        const pn = L.panes.find(q => cur.y >= q.top && cur.y < q.top + q.h);
        if (pn?.map) this._axisLabel(cur.y, fmtNum(pn.map.inv(cur.y)), th.crossBg, '#fff');
      }
      const i = Math.round(this.xi(cur.x));
      this._timeLabel(this.ix(i), this._ft(this.iToT(i)), th.crossBg);
    }
    if (this.tool === 'replay' && this.replaySel != null && this.candles[this.replaySel]) {
      this._timeLabel(Math.round(this.ix(this.replaySel) + this.spacing / 2), 'Ulangi: ' + this._ft(this.candles[this.replaySel].t), '#2962ff');
    }
    if (this.tcur && this.tool && TOOLS[this.tool]) {
      const sp = this.tsnap || this.tcur, i = Math.round(this.xi(sp.x));
      this._axisLabel(sp.y, this.fmt(this.yp(sp.y)), '#2962ff', '#fff');
      this._timeLabel(this.ix(i), this._ft(this.iToT(i)), '#2962ff');
    }
    if (this.loadingMore && this.xi(0) < 30) {
      ctx.fillStyle = th.axisText; ctx.font = '11px system-ui'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText('Memuat riwayat…', 10, h - 12);
    }
    if (this.replay) {
      ctx.fillStyle = 'rgba(41,98,255,.9)'; ctx.font = 'bold 11px system-ui'; ctx.textAlign = 'right';
      ctx.fillText(`REPLAY · ${this._ft(last.t)}`, w - 8, h - 10);
    }
  }

  _drawVolume(vol, from, to, h) {
    const { ctx } = this;
    let vmax = 0; for (let i = from; i <= to; i++) vmax = Math.max(vmax, vol.v[i] || 0);
    if (!vmax) return;
    const bw = Math.max(1, this.spacing * 0.7);
    for (let i = from; i <= to; i++) {
      const vh = ((vol.v[i] || 0) / vmax) * h * 0.16;
      ctx.fillStyle = vol.colors[i]; ctx.fillRect(this.ix(i) - bw / 2, h - vh, bw, vh);
    }
    if (vol.ma) {
      ctx.strokeStyle = 'rgba(41,98,255,.6)'; ctx.lineWidth = 1; ctx.beginPath(); let st = false;
      for (let i = from; i <= to; i++) { const v = vol.ma[i]; if (v == null) { st = false; continue; } const X = this.ix(i), Y = h - (v / vmax) * h * 0.16; st ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); st = true; }
      ctx.stroke();
    }
  }

  _drawResult(r, from, to, py, { back }) {
    const { ctx } = this;
    const sp = this.spacing;
    if (back) {
      if (r.bg) {
        const H = this._bgH || this.plot.h, top = this._bgTop || 0, bw = sp + 0.6;
        for (let i = from; i <= to; i++) { const c = r.bg[i]; if (!c) continue; ctx.fillStyle = c; ctx.fillRect(this.ix(i) - sp / 2, top, bw, H); }
      }
      for (const bd of r.bands || []) {
        for (let i = Math.max(1, from); i <= to; i++) {
          const a0 = bd.a[i - 1], a1 = bd.a[i], b0 = bd.b[i - 1], b1 = bd.b[i];
          if (a0 == null || a1 == null || b0 == null || b1 == null) continue;
          const fc = bd.colors ? bd.colors[i] : bd.fill || (a1 >= b1 ? bd.fillUp : bd.fillDown);
          if (!fc) continue;
          ctx.fillStyle = fc;
          const x0 = this.ix(i - 1), x1 = this.ix(i);
          ctx.beginPath(); ctx.moveTo(x0, py(a0)); ctx.lineTo(x1, py(a1)); ctx.lineTo(x1, py(b1)); ctx.lineTo(x0, py(b0)); ctx.closePath(); ctx.fill();
        }
      }
      if (r.objs) this._drawObjs(r.objs, from, to, py, true);
      for (const bx of r.boxes || []) {
        if (bx.i1 < from || bx.i0 > to) continue;
        const x0 = this.ix(bx.i0) - sp / 2, x1 = this.ix(bx.i1), y0 = py(bx.top), y1 = py(bx.bot);
        ctx.fillStyle = bx.fill; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
        if (bx.stroke) { ctx.strokeStyle = bx.stroke; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0, y1 - y0); }
        if (bx.label) { ctx.fillStyle = bx.stroke || '#787b86'; ctx.font = '10px system-ui'; ctx.textAlign = 'right'; ctx.textBaseline = 'top'; ctx.fillText(bx.label, Math.min(x1, this.plot.w) - 4, y0 + 2); }
      }
      return;
    }
    for (const hs of r.hist || []) {
      const z = py(hs.base || 0), bw = Math.max(1, sp * (hs.cols ? 0.8 : 0.6));
      for (let i = from; i <= to; i++) { const v = hs.v[i]; if (v == null) continue; ctx.fillStyle = hs.colors[i]; const y = py(v); ctx.fillRect(this.ix(i) - bw / 2, Math.min(y, z), bw, Math.max(1, Math.abs(y - z))); }
    }
    for (const ln of r.lines || []) {
      if (ln.colors || ln.dots || ln.step) { this._drawLineX(ln, from, to, py); continue; }
      ctx.strokeStyle = ln.color; ctx.lineWidth = ln.width || 1.5; ctx.setLineDash(ln.dash || []);
      ctx.beginPath(); let st = false;
      for (let i = from; i <= to; i++) { const v = ln.v[i]; if (v == null) { if (!ln.bridge) st = false; continue; } const X = this.ix(i), Y = py(v); st ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); st = true; }
      ctx.stroke(); ctx.setLineDash([]);
    }
    for (const sg of r.segs || []) {
      if (sg.i1 < from || sg.i0 > to) continue;
      const x0 = this.ix(sg.i0), x1 = this.ix(sg.i1), y = Math.round(py(sg.p)) + 0.5;
      ctx.strokeStyle = sg.color; ctx.lineWidth = sg.width || 1; ctx.setLineDash(sg.dash || []);
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); ctx.setLineDash([]);
      if (sg.label) {
        ctx.fillStyle = sg.labelColor || sg.color; ctx.font = '10px system-ui'; ctx.textBaseline = 'bottom';
        if (sg.center) { ctx.textAlign = 'center'; ctx.fillText(sg.label, (x0 + x1) / 2, y - 2); }
        else { ctx.textAlign = 'right'; ctx.fillText(sg.label, Math.min(x1, this.plot.w) - 2, y - 1); }
      }
    }
    for (const pc of r.candles || []) this._drawPineCandles(pc, from, to, py);
    if (r.objs) this._drawObjs(r.objs, from, to, py, false);
    for (const m of r.marks || []) {
      if (m.i < from || m.i > to) continue;
      const x = this.ix(m.i), y = py(m.p) + (m.pos === 'above' ? -8 : m.pos === 'abs' ? 0 : 8);
      ctx.font = m.small ? `${m.fs || 9}px system-ui` : 'bold 10px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = m.pos === 'above' ? 'bottom' : m.pos === 'abs' ? 'middle' : 'top';
      if (!m.small) {
        const tw = ctx.measureText(m.text).width + 8, by = m.pos === 'above' ? y - 15 : y;
        ctx.fillStyle = m.color; roundRect(ctx, x - tw / 2, by, tw, 15, 3); ctx.fill();
        ctx.fillStyle = m.tc || '#fff'; ctx.fillText(m.text, x, m.pos === 'above' ? y - 2 : y + 2);
      } else { ctx.fillStyle = m.color; ctx.fillText(m.text, x, y); }
    }
    const area = this._area || { top: 0, h: this.plot.h };
    for (const t of r.tables || []) this._drawTable(t, area);
    if (r.strategy) this._drawStrat(r.strategy, area);
  }
  _drawPineCandles(pc, from, to, py) {
    const { ctx } = this, bw = Math.max(1, Math.floor(this.spacing * 0.7));
    for (let i = from; i <= to; i++) {
      const o = pc.o[i]; if (o == null || !pc.col[i]) continue;
      const x = Math.round(this.ix(i)), yo = py(o), yc = py(pc.c[i]), yh = py(pc.h[i]), yl = py(pc.l[i]);
      ctx.lineWidth = 1;
      if (pc.bar) {
        ctx.strokeStyle = pc.col[i]; ctx.beginPath(); ctx.moveTo(x + .5, yh); ctx.lineTo(x + .5, yl);
        ctx.moveTo(x - bw / 2, Math.round(yo) + .5); ctx.lineTo(x + .5, Math.round(yo) + .5); ctx.moveTo(x + .5, Math.round(yc) + .5); ctx.lineTo(x + bw / 2 + 1, Math.round(yc) + .5); ctx.stroke(); continue;
      }
      if (pc.wick[i]) { ctx.strokeStyle = pc.wick[i]; ctx.beginPath(); ctx.moveTo(x + .5, yh); ctx.lineTo(x + .5, yl); ctx.stroke(); }
      const top = Math.round(Math.min(yo, yc)), hg = Math.max(1, Math.round(Math.abs(yc - yo))), x0 = x - Math.floor(bw / 2);
      ctx.fillStyle = pc.col[i]; ctx.fillRect(x0, top, bw, hg);
      if (pc.border[i] && bw > 2) { ctx.strokeStyle = pc.border[i]; ctx.strokeRect(x0 + .5, top + .5, bw - 1, Math.max(0, hg - 1)); }
    }
  }
  // tabel Pine (posisi tetap di layar)
  _drawTable(t, area) {
    const { ctx } = this, W = this.plot.w, FS = { tiny: 8, small: 10, normal: 12, auto: 11, large: 15, huge: 20 }, pad = 4;
    const cell = new Map(t.cells.map(c => [`${c.c},${c.r}`, c]));
    const cw = new Array(t.cols).fill(0), rh = new Array(t.rows).fill(0);
    const fsOf = c => FS[c.size] || (+c.size > 0 ? +c.size : 12);
    for (const c of t.cells) {
      if (c.c >= t.cols || c.r >= t.rows) continue;
      ctx.font = `${fsOf(c)}px system-ui`;
      const L = String(c.text).split('\n'), tw = Math.max(0, ...L.map(x => ctx.measureText(x).width)) + pad * 2, th = L.length * (fsOf(c) + 3) + pad * 2 - 2;
      cw[c.c] = Math.max(cw[c.c], c.w ? c.w / 100 * W : tw); rh[c.r] = Math.max(rh[c.r], c.h ? c.h / 100 * area.h : th);
    }
    const used = (arr, k) => arr.some((v, j) => v > 0 && j >= k);
    const colW = cw.map((v, k) => v || (used(cw, k) ? 0 : 0)), rowH = rh.map(v => v);
    const TW = colW.reduce((a, b) => a + b, 0), TH = rowH.reduce((a, b) => a + b, 0); if (!TW || !TH) return;
    const m = 8, pos = t.pos;
    const x = /left/.test(pos) ? m : /right/.test(pos) ? W - TW - m : (W - TW) / 2;
    const y = /^top/.test(pos) ? area.top + m + (area.top ? 14 : 30) : /^bottom/.test(pos) ? area.top + area.h - TH - m : area.top + (area.h - TH) / 2;
    if (t.bg) { ctx.fillStyle = t.bg; ctx.fillRect(x, y, TW, TH); }
    const merged = new Map(); // sel induk → [c1, r1]
    const hidden = new Set();
    for (const [c0, r0, c1, r1] of t.merges || []) { merged.set(`${c0},${r0}`, [c1, r1]); for (let c = c0; c <= c1; c++) for (let r = r0; r <= r1; r++) if (c !== c0 || r !== r0) hidden.add(`${c},${r}`); }
    let yy = y;
    for (let r = 0; r < t.rows; r++) {
      let xx = x;
      for (let c = 0; c < t.cols; c++) {
        const k = `${c},${r}`, ce = cell.get(k);
        if (ce && !hidden.has(k)) {
          const mg = merged.get(k); let w = colW[c], h = rowH[r];
          if (mg) { w = colW.slice(c, mg[0] + 1).reduce((a, b) => a + b, 0); h = rowH.slice(r, mg[1] + 1).reduce((a, b) => a + b, 0); }
          if (ce.bg) { ctx.fillStyle = ce.bg; ctx.fillRect(xx, yy, w, h); }
          if (ce.tip) this._tipHits.push({ x0: xx, x1: xx + w, y0: yy, y1: yy + h, text: ce.tip });
          if (t.border && t.bw > 0) { ctx.strokeStyle = t.border; ctx.lineWidth = t.bw; ctx.strokeRect(xx + .5, yy + .5, w, h); }
          if (ce.text && ce.tc) {
            const fs = fsOf(ce); ctx.font = `${fs}px system-ui`; ctx.fillStyle = ce.tc;
            ctx.textAlign = ce.ha === 'left' ? 'left' : ce.ha === 'right' ? 'right' : 'center'; ctx.textBaseline = 'middle';
            const tx = ce.ha === 'left' ? xx + pad : ce.ha === 'right' ? xx + w - pad : xx + w / 2;
            const L = String(ce.text).split('\n'), lh = fs + 3, cy = ce.va === 'top' ? yy + pad + lh * L.length / 2 : ce.va === 'bottom' ? yy + h - pad - lh * L.length / 2 : yy + h / 2;
            L.forEach((s2, j) => ctx.fillText(s2, tx, cy + (j - (L.length - 1) / 2) * lh));
          }
        }
        xx += colW[c];
      }
      yy += rowH[r];
    }
    if (t.frame && t.fw > 0) { ctx.strokeStyle = t.frame; ctx.lineWidth = t.fw; ctx.strokeRect(x + .5, y + .5, TW, TH); }
  }
  _drawStrat(s, area) {
    const { ctx } = this, f2 = v => isFinite(v) ? (+v).toFixed(2) : '—';
    const txt = `Laba bersih ${s.net >= 0 ? '+' : ''}${f2(s.net)} (${f2(s.netPct)}%) · Transaksi ${s.trades} · Menang ${f2(s.winRate)}% · PF ${f2(s.pf)} · DD ${f2(s.maxDD)}${s.pos ? ` · Posisi ${+s.pos.toFixed(4)}` : ''}`;
    ctx.font = '11px system-ui'; const tw = ctx.measureText(txt).width + 14, y = area.top + area.h - 30;
    ctx.fillStyle = this.theme === THEMES.dark ? 'rgba(30,34,45,.9)' : 'rgba(255,255,255,.92)'; roundRect(ctx, 8, y, tw, 22, 4); ctx.fill();
    ctx.strokeStyle = s.net >= 0 ? '#089981' : '#f23645'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = s.net >= 0 ? '#089981' : '#f23645'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(txt, 15, y + 11);
  }

  // objek gambar dari skrip Pine: box (belakang), line & label (depan)
  _drawObjs(o, from, to, py, back) {
    const { ctx } = this, W = this.plot.w;
    const FS = { tiny: 9, small: 10, normal: 12, auto: 10, large: 15, huge: 20 };
    const dash = st => /dot/.test(st) ? [2, 3] : /dash/.test(st) ? [6, 4] : [];
    if (back) {
      for (const f of o.fills || []) {
        const seg = l => { let X1 = this.ix(l.x1), Y1 = py(l.y1), X2 = this.ix(l.x2), Y2 = py(l.y2); const k = X2 !== X1 ? (Y2 - Y1) / (X2 - X1) : 0;
          if ((l.ext === 'right' || l.ext === 'both') && X2 !== X1) { const xr = X2 >= X1 ? W : 0; Y2 = Y1 + k * (xr - X1); X2 = xr; }
          if ((l.ext === 'left' || l.ext === 'both') && X2 !== X1) { const xl = X2 >= X1 ? 0 : W; Y1 = Y1 + k * (xl - X1); X1 = xl; } return [X1, Y1, X2, Y2]; };
        const [a1, b1, a2, b2] = seg(f.a), [c1, d1, c2, d2] = seg(f.b);
        ctx.fillStyle = f.color; ctx.beginPath(); ctx.moveTo(a1, b1); ctx.lineTo(a2, b2); ctx.lineTo(c2, d2); ctx.lineTo(c1, d1); ctx.closePath(); ctx.fill();
      }
      for (const b of o.boxes) {
        const e = b.ext || 'none', xa = Math.min(b.x1, b.x2), xb = Math.max(b.x1, b.x2);
        if ((xb < from - 1 && e !== 'right' && e !== 'both') || (xa > to + 1 && e !== 'left' && e !== 'both')) continue;
        const x0 = e === 'left' || e === 'both' ? 0 : this.ix(xa), x1 = e === 'right' || e === 'both' ? W : this.ix(xb);
        const y0 = py(Math.max(b.top, b.bot)), y1 = py(Math.min(b.top, b.bot));
        if (b.bg) { ctx.fillStyle = b.bg; ctx.fillRect(x0, y0, x1 - x0, y1 - y0); }
        if (b.border && b.bw > 0) { ctx.strokeStyle = b.border; ctx.lineWidth = b.bw; ctx.setLineDash(dash(b.bs)); ctx.strokeRect(x0 + .5, y0 + .5, x1 - x0, y1 - y0); ctx.setLineDash([]); }
        if (b.text && b.tc) {
          const fs = FS[b.ts] || (+b.ts > 0 ? +b.ts : 10); ctx.font = `${fs}px system-ui`; ctx.fillStyle = b.tc;
          ctx.textAlign = b.ha === 'left' ? 'left' : b.ha === 'right' ? 'right' : 'center';
          ctx.textBaseline = b.va === 'top' ? 'top' : b.va === 'bottom' ? 'bottom' : 'middle';
          const tx = b.ha === 'left' ? x0 + 3 : b.ha === 'right' ? x1 - 3 : (Math.max(x0, 0) + Math.min(x1, W)) / 2;
          const ty = b.va === 'top' ? y0 + 2 : b.va === 'bottom' ? y1 - 2 : (y0 + y1) / 2;
          ctx.save(); ctx.beginPath(); ctx.rect(x0, y0 - 1, x1 - x0, y1 - y0 + 2); ctx.clip();
          b.text.split('\n').forEach((t, k, L) => ctx.fillText(t, tx, ty + (k - (L.length - 1) / 2) * (fs + 2)));
          ctx.restore();
        }
      }
      return;
    }
    for (const l of o.lines) {
      const e = l.ext || 'none', xa = Math.min(l.x1, l.x2), xb = Math.max(l.x1, l.x2);
      if ((xb < from - 1 && e !== 'right' && e !== 'both') || (xa > to + 1 && e !== 'left' && e !== 'both')) continue;
      let X1 = this.ix(l.x1), Y1 = py(l.y1), X2 = this.ix(l.x2), Y2 = py(l.y2);
      const k = X2 !== X1 ? (Y2 - Y1) / (X2 - X1) : 0;
      if ((e === 'right' || e === 'both') && X2 !== X1) { const xr = X2 >= X1 ? W : 0; Y2 = Y1 + k * (xr - X1); X2 = xr; }
      if ((e === 'left' || e === 'both') && X2 !== X1) { const xl = X2 >= X1 ? 0 : W; Y1 = Y1 + k * (xl - X1); X1 = xl; }
      if (X2 === X1 && e !== 'none') { const H = this._area?.h ?? this.plot.h, T = this._area?.top ?? 0, up = Y2 < Y1; if (e === 'both' || (e === 'right') === up) Y2 = up ? T : T + H; if (e === 'both' || (e === 'left') === up) Y1 = up ? T + H : T; }
      ctx.strokeStyle = l.color; ctx.lineWidth = l.width || 1; ctx.setLineDash(dash(l.style));
      ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(X2, Y2); ctx.stroke(); ctx.setLineDash([]);
      const head = (ax, ay, bx, by) => { const a = Math.atan2(ay - by, ax - bx), s = 7; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax - s * Math.cos(a - .45), ay - s * Math.sin(a - .45)); ctx.lineTo(ax - s * Math.cos(a + .45), ay - s * Math.sin(a + .45)); ctx.closePath(); ctx.fillStyle = l.color; ctx.fill(); };
      if (/arrow_right|arrow_both/.test(l.style)) head(X2, Y2, X1, Y1);
      if (/arrow_left|arrow_both/.test(l.style)) head(X1, Y1, X2, Y2);
    }
    for (const pl of o.polys || []) {
      const P = pl.pts.map(q => [this.ix(q.x), py(q.y)]);
      ctx.beginPath(); ctx.moveTo(P[0][0], P[0][1]);
      if (pl.curved && P.length > 2) {
        for (let k = 1; k < P.length - 1; k++) { const mx = (P[k][0] + P[k + 1][0]) / 2, my = (P[k][1] + P[k + 1][1]) / 2; ctx.quadraticCurveTo(P[k][0], P[k][1], mx, my); }
        ctx.lineTo(P[P.length - 1][0], P[P.length - 1][1]);
      } else for (let k = 1; k < P.length; k++) ctx.lineTo(P[k][0], P[k][1]);
      if (pl.closed) ctx.closePath();
      if (pl.fill) { ctx.fillStyle = pl.fill; ctx.fill(); }
      if (pl.color) { ctx.strokeStyle = pl.color; ctx.lineWidth = pl.width || 1; ctx.setLineDash(dash(pl.style)); ctx.stroke(); ctx.setLineDash([]); }
      if (pl.color && /arrow/.test(pl.style) && P.length > 1) {
        const [ax, ay] = P[P.length - 1], [bx, by] = P[P.length - 2], a = Math.atan2(ay - by, ax - bx);
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax - 7 * Math.cos(a - .45), ay - 7 * Math.sin(a - .45)); ctx.lineTo(ax - 7 * Math.cos(a + .45), ay - 7 * Math.sin(a + .45)); ctx.closePath(); ctx.fillStyle = pl.color; ctx.fill();
      }
    }
    const SHAPES = { style_triangleup: '▲', style_triangledown: '▼', style_arrowup: '⬆', style_arrowdown: '⬇', style_circle: '●', style_square: '■', style_diamond: '◆', style_cross: '✚', style_xcross: '✕', style_flag: '⚑' };
    for (const lb of o.labels) {
      if (lb.x < from - 2 || lb.x > to + 30) continue;
      const x = this.ix(lb.x), y = py(lb.y), st = lb.style, fs = FS[lb.size] || (+lb.size > 0 ? +lb.size : 12);
      if (SHAPES[st]) {
        ctx.font = `${fs}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = lb.color || lb.tc || this.theme.axisText;
        ctx.fillText(SHAPES[st], x, y);
        if (lb.tip) this._tipHits.push({ x0: x - fs, x1: x + fs, y0: y - fs, y1: y + fs, text: lb.tip });
        if (lb.text) { ctx.fillStyle = lb.tc || this.theme.axisText; ctx.font = `${Math.max(9, fs - 2)}px system-ui`; ctx.textBaseline = st.includes('down') ? 'bottom' : 'top'; ctx.fillText(lb.text, x, st.includes('down') ? y - fs * .7 : y + fs * .7); }
        continue;
      }
      if (!lb.text) { if (lb.tip) this._tipHits.push({ x0: x - 10, x1: x + 10, y0: y - 10, y1: y + 10, text: lb.tip }); continue; }
      ctx.font = `${fs}px system-ui`;
      const lines = lb.text.split('\n'), lh = fs + 3, tw = Math.max(...lines.map(t => ctx.measureText(t).width)) + 10, th = lines.length * lh + 4, gap = 5;
      let bx, by;
      if (st.includes('label_left')) { bx = x + gap; by = y - th / 2; }
      else if (st.includes('label_right')) { bx = x - gap - tw; by = y - th / 2; }
      else if (st.includes('label_up') || st.includes('lower')) { bx = x - tw / 2; by = y + gap; }
      else if (st.includes('label_center') || st === 'style_none' || st.includes('outline')) { bx = x - tw / 2; by = y - th / 2; }
      else { bx = x - tw / 2; by = y - gap - th; } // label_down (bawaan)
      if (lb.color && st !== 'style_none') {
        ctx.fillStyle = lb.color; roundRect(ctx, bx, by, tw, th, 3); ctx.fill();
        ctx.beginPath(); // ekor penunjuk
        if (st.includes('label_left')) { ctx.moveTo(x, y); ctx.lineTo(bx + 1, y - 4); ctx.lineTo(bx + 1, y + 4); }
        else if (st.includes('label_right')) { ctx.moveTo(x, y); ctx.lineTo(bx + tw - 1, y - 4); ctx.lineTo(bx + tw - 1, y + 4); }
        else if (st.includes('label_up')) { ctx.moveTo(x, y); ctx.lineTo(x - 4, by + 1); ctx.lineTo(x + 4, by + 1); }
        else if (st.includes('label_down')) { ctx.moveTo(x, y); ctx.lineTo(x - 4, by + th - 1); ctx.lineTo(x + 4, by + th - 1); }
        ctx.fill();
      }
      ctx.fillStyle = lb.tc || (lb.color ? '#ffffff' : this.theme.axisText);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      lines.forEach((t, k) => ctx.fillText(t, bx + tw / 2, by + 2 + lh * (k + .5)));
      if (lb.tip) this._tipHits.push({ x0: bx, x1: bx + tw, y0: by, y1: by + th, text: lb.tip });
    }
  }

  // garis dengan warna per bar / titik / tangga (dipakai skrip Pine)
  _drawLineX(ln, from, to, py) {
    const { ctx } = this, w = ln.width || 1.5;
    ctx.lineWidth = w; ctx.setLineDash([]);
    for (let i = from; i <= to; i++) {
      const v = ln.v[i]; if (v == null) continue;
      const col = (ln.colors && ln.colors[i]) || ln.color; if (!col) continue;
      const X = this.ix(i), Y = py(v);
      if (ln.dots) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(X, Y, Math.max(1.5, w), 0, Math.PI * 2); ctx.fill(); continue; }
      let j = i - 1; if (ln.bridge) while (j > 0 && j >= from - 50 && ln.v[j] == null) j--;
      const p = ln.v[j]; if (p == null || i === from) continue;
      ctx.strokeStyle = col; ctx.beginPath();
      const X0 = this.ix(j), Y0 = py(p);
      ctx.moveTo(X0, Y0);
      if (ln.step) { ctx.lineTo(X, Y0); }
      ctx.lineTo(X, Y); ctx.stroke();
    }
  }

  _collapseBtn(x, y) {
    const { ctx } = this, th = this.theme;
    ctx.strokeStyle = th.grid === '#f0f3fa' ? '#d1d4dc' : '#434651'; ctx.lineWidth = 1; ctx.fillStyle = this.cs.bg || th.bg;
    roundRect(ctx, x - 4, y, 26, 22, 4); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = th.axisText; ctx.lineWidth = 1.6; ctx.beginPath();
    const cx = x + 9, cy = y + 11, d = this.legendCollapsed ? 1 : -1;
    ctx.moveTo(cx - 5, cy - 2.5 * d); ctx.lineTo(cx, cy + 2.5 * d); ctx.lineTo(cx + 5, cy - 2.5 * d); ctx.stroke();
    if (this.legendCollapsed) { ctx.fillStyle = th.axisText; ctx.font = '11px system-ui'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(`${this.studies.length} indikator`, x + 28, cy); }
    this._legendHits.push({ x0: x - 4, x1: x + (this.legendCollapsed ? 100 : 22), y0: y, y1: y + 22, id: '__collapse' });
  }
  _legend(st, x, y, r, off = false) {
    const { ctx } = this, cs = this.cs;
    if (off) {
      ctx.font = '11px system-ui'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      const name = cs.studyInputs === false ? INDICATORS[st.type].short : indicatorLabel(st);
      ctx.fillStyle = 'rgba(149,152,161,.75)'; ctx.fillText(name, x, y);
      const w = ctx.measureText(name).width;
      // ikon mata dicoret
      const ex = x + w + 14; ctx.strokeStyle = 'rgba(149,152,161,.9)'; ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.ellipse(ex, y, 6, 3.6, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ex - 6, y + 5); ctx.lineTo(ex + 6, y - 5); ctx.stroke();
      this._legendHits.push({ x0: x - 4, x1: ex + 10, y0: y - 10, y1: y + 10, id: st.id });
      return;
    }
    const def = INDICATORS[st.type];
    const i = this.cursor && this.cursor.x < this.plot.w ? Math.round(this.xi(this.cursor.x)) : this.candles.length - 1;
    ctx.font = '11px system-ui'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const parts = [];
    if (cs.studyTitle !== false) parts.push([cs.studyInputs === false ? def.short : indicatorLabel(st), this.theme.axisText]);
    if (cs.studyValues !== false) {
      for (const ln of (r?.lines || []).slice(0, 5)) { const v = ln.v[i]; if (v != null) parts.push([def.pane === 'main' ? this.fmt(v) : fmtNum(v), ln.color]); }
      if (r?.hist?.[0]) { const v = r.hist[0].v[i]; if (v != null) parts.push([fmtNum(v), r.hist[0].colors[i]]); }
    }
    if (!parts.length) parts.push([def.short, this.theme.axisText]);
    const wTot = parts.reduce((a, [t]) => a + ctx.measureText(t).width + 8, 0);
    if (cs.legendBg) { ctx.fillStyle = this.theme === THEMES.dark ? 'rgba(19,23,34,.75)' : 'rgba(255,255,255,.8)'; roundRect(ctx, x - 4, y - 9, wTot + 2, 18, 4); ctx.fill(); }
    let xx = x;
    for (const [t, c] of parts) { ctx.fillStyle = c; ctx.fillText(t, xx, y); xx += ctx.measureText(t).width + 8; }
    this._legendHits.push({ x0: x - 4, x1: xx, y0: y - 10, y1: y + 10, id: st.id });
  }

  _drawPane(pn, from, to, tLabels) {
    const { ctx, theme: th } = this;
    const { w } = this.plot;
    const r = this.studyResult(pn.st);
    ctx.save(); ctx.beginPath(); ctx.rect(0, pn.top, w + AXIS_W, pn.h); ctx.clip();
    ctx.strokeStyle = th.grid; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, pn.top + 0.5); ctx.lineTo(this.W, pn.top + 0.5); ctx.stroke();
    if (!r) { ctx.restore(); return; }
    let lo = Infinity, hi = -Infinity;
    if (r.range) [lo, hi] = r.range;
    else {
      const acc = v => { if (v != null && isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } };
      for (const ln of r.lines || []) for (let i = from; i <= to; i++) acc(ln.v[i]);
      for (const hs of r.hist || []) { for (let i = from; i <= to; i++) acc(hs.v[i]); if (hs.base) acc(hs.base); }
      for (const pc of r.candles || []) for (let i = from; i <= to; i++) { acc(pc.h[i]); acc(pc.l[i]); }
      for (const lv of r.levels || []) acc(lv.p);
      if (!isFinite(lo)) { lo = 0; hi = 1; }
      const pad = (hi - lo) * 0.1 || 1; lo -= pad; hi += pad;
    }
    const top = pn.top + 6, hh = pn.h - 12;
    const map = v => top + ((hi - v) / (hi - lo)) * hh;
    map.inv = y => hi - ((y - top) / hh) * (hi - lo);
    pn.map = { f: map, inv: map.inv, lo, hi };
    if (r.zone) { ctx.fillStyle = 'rgba(126,87,194,.07)'; const y0 = map(r.zone[1]), y1 = map(r.zone[0]); ctx.fillRect(0, y0, w, y1 - y0); }
    for (const lv of r.levels || []) {
      const y = Math.round(map(lv.p)) + 0.5; ctx.strokeStyle = lv.color; ctx.setLineDash(lv.dash || []); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.beginPath(); ctx.rect(0, pn.top, w, pn.h); ctx.clip();
    this._bgTop = pn.top; this._bgH = pn.h;
    this._drawResult(r, from, to, map, { back: true });
    this._bgTop = this._bgH = 0;
    this._area = { top: pn.top, h: pn.h };
    this._drawResult(r, from, to, map, { back: false });
    this._area = null;
    ctx.restore();
    this._legend(pn.st, 10, pn.top + 12, r);
    pn.r = r;
  }
  _paneAxis(pn) {
    if (!pn.map) return;
    const { ctx } = this, { lo, hi, f } = pn.map;
    ctx.fillStyle = this.theme.axisText; ctx.font = '10px system-ui'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const st = niceStep((hi - lo) / Math.max(2, pn.h / 30));
    for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) { const y = f(v); if (y > pn.top + 6 && y < pn.top + pn.h - 4) ctx.fillText(fmtNum(v), this.plot.w + 8, y); }
    const n = this.candles.length - 1;
    for (const ln of (pn.r?.lines || []).slice(0, 2)) { const v = ln.v[n]; if (v != null) this._axisLabel(f(v), fmtNum(v), ln.color, '#fff'); }
  }

  _drawSeries(s, from, to) {
    const { ctx, theme: th } = this;
    const type = this.chartType;
    if (type === 'line' || type === 'area') {
      ctx.beginPath();
      for (let i = from; i <= to; i++) { const X = this.ix(i), Y = this.py(s[i].c); i === from ? ctx.moveTo(X, Y) : ctx.lineTo(X, Y); }
      ctx.strokeStyle = th.line; ctx.lineWidth = 2; ctx.stroke();
      if (type === 'area') {
        ctx.lineTo(this.ix(to), this.plot.h); ctx.lineTo(this.ix(from), this.plot.h); ctx.closePath();
        const gr = ctx.createLinearGradient(0, 0, 0, this.plot.h);
        gr.addColorStop(0, 'rgba(41,98,255,.35)'); gr.addColorStop(1, 'rgba(41,98,255,0)');
        ctx.fillStyle = gr; ctx.fill();
      }
      return;
    }
    const cs = this.cs;
    const bw = Math.max(1, Math.floor(this.spacing * 0.7));
    for (let i = from; i <= to; i++) {
      const c = s[i];
      const up = cs.prevClose && i > 0 ? c.c >= s[i - 1].c : c.c >= c.o;
      const bc = this._barCols?.[i];
      const body = bc || (up ? cs.upColor : cs.downColor), border = bc || (up ? cs.upBorder : cs.downBorder), wick = bc || (up ? cs.upWick : cs.downWick);
      const x = Math.round(this.ix(i));
      const yo = this.py(c.o), yc = this.py(c.c), yh = this.py(c.h), yl = this.py(c.l);
      ctx.lineWidth = 1;
      if (type === 'bars') {
        ctx.strokeStyle = body;
        ctx.beginPath();
        ctx.moveTo(x + 0.5, yh); ctx.lineTo(x + 0.5, yl);
        ctx.moveTo(x - bw / 2, Math.round(yo) + 0.5); ctx.lineTo(x + 0.5, Math.round(yo) + 0.5);
        ctx.moveTo(x + 0.5, Math.round(yc) + 0.5); ctx.lineTo(x + bw / 2 + 1, Math.round(yc) + 0.5);
        ctx.stroke(); continue;
      }
      if (cs.wick) { ctx.strokeStyle = wick; ctx.beginPath(); ctx.moveTo(x + 0.5, yh); ctx.lineTo(x + 0.5, yl); ctx.stroke(); }
      const top = Math.round(Math.min(yo, yc)), hgt = Math.max(1, Math.round(Math.abs(yc - yo)));
      const x0 = x - Math.floor(bw / 2);
      if (bw <= 2) { if (!cs.wick) { ctx.fillStyle = body; ctx.fillRect(x, top, 1, hgt); } continue; }
      if (type === 'hollow' && up) { ctx.fillStyle = this.cs.bg || th.bg; ctx.fillRect(x0, top, bw, hgt); ctx.strokeStyle = body; ctx.strokeRect(x0 + 0.5, top + 0.5, bw - 1, Math.max(0, hgt - 1)); continue; }
      if (cs.body) { ctx.fillStyle = body; ctx.fillRect(x0, top, bw, hgt); }
      if (cs.border) { ctx.strokeStyle = border; ctx.strokeRect(x0 + 0.5, top + 0.5, bw - 1, Math.max(0, hgt - 1)); }
    }
  }


  _drawDrawing(d, selected) {
    const ctx = this.ctx;
    const { g, P } = this._geo(d);
    render(ctx, g, selected);
    if (selected) {
      const tl = TOOLS[d.tool];
      for (const p of (tl.freehand ? [P[0], P[P.length - 1]] : P)) {
        ctx.beginPath(); ctx.arc(p.x, p.y, this.cursor?.touch ? 7 : 5, 0, Math.PI * 2);
        ctx.fillStyle = this.theme.bg; ctx.fill(); ctx.strokeStyle = '#2962ff'; ctx.lineWidth = 2; ctx.stroke();
      }
    }
  }

  _axisLabel(y, s, bg, fg, sub) {
    const { ctx } = this, x = this.plot.w + 1, hgt = sub ? 30 : 18;
    if (y < -20 || y > this.timeY + 10) return;
    ctx.fillStyle = bg; roundRect(ctx, x, y - 9, AXIS_W - 2, hgt, 2); ctx.fill();
    ctx.fillStyle = fg; ctx.font = 'bold 11px system-ui'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(s, x + 6, y);
    if (sub) { ctx.font = '10px system-ui'; ctx.fillText(sub, x + 6, y + 13); }
  }
  _timeLabel(x, s, bg) {
    const { ctx } = this;
    ctx.font = '11px system-ui';
    const tw = ctx.measureText(s).width + 12;
    ctx.fillStyle = bg; roundRect(ctx, x - tw / 2, this.timeY + 2, tw, 20, 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(s, x, this.timeY + 12);
  }
  _timeTicks(from, to) {
    const iv = [60e3, 300e3, 900e3, 1800e3, 3600e3, 7200e3, 10800e3, 21600e3, 43200e3, 86400e3, 2 * 86400e3, 7 * 86400e3, 30 * 86400e3, 91 * 86400e3, 365 * 86400e3];
    const interval = iv.find(v => (v / this.tfMs) * this.spacing >= 70) || iv[iv.length - 1];
    const out = [];
    let prevKey = null, prevDay = null, prevMonth = null, lastX = -1e9;
    const i0 = Math.floor(this.xi(0)), i1 = Math.ceil(this.xi(this.plot.w));
    for (let i = Math.max(i0, -1e5); i <= i1; i++) {
      const t = this.iToT(i), local = t + this.tzOff(t), dt = new Date(local);
      let key;
      if (interval >= 365 * 86400e3) key = dt.getUTCFullYear();
      else if (interval >= 30 * 86400e3) key = dt.getUTCFullYear() * 12 + Math.floor(dt.getUTCMonth() / (interval / (30 * 86400e3)));
      else key = Math.floor(local / interval);
      const day = Math.floor(local / 86400e3), month = dt.getUTCMonth();
      if (prevKey !== null && key !== prevKey) {
        const x = this.ix(i);
        if (x - lastX > 50) {
          let s, bold = false;
          if (prevMonth !== null && month !== prevMonth && interval >= 86400e3) { s = month === 0 ? String(dt.getUTCFullYear()) : BULAN[month]; bold = true; }
          else if (prevDay !== null && day !== prevDay) { s = String(dt.getUTCDate()); bold = interval < 86400e3; if (dt.getUTCDate() === 1) s = BULAN[month]; }
          else s = hm(dt, this.cs?.time12);
          out.push({ x, s, bold }); lastX = x;
        }
      }
      prevKey = key; prevDay = day; prevMonth = month;
    }
    return out;
  }

  // ---------- Replay ----------
  startReplay(i) {
    const full = this.replay ? this.replay.full : this.candles;
    this.replay = { full, idx: i };
    this.candles = full.slice(0, i + 1);
    // tampilan tidak dipindah: garis potong tetap di posisi layar yang sama
    this.emit('replay', this.replay); this.invalidate();
  }
  replayStep(n = 1) {
    const r = this.replay; if (!r) return false;
    if (r.idx >= r.full.length - 1) return false;
    r.idx = Math.min(r.full.length - 1, r.idx + n);
    this.candles = r.full.slice(0, r.idx + 1);
    // bawaan: tampilan diam. Opsi 'ikuti': geser hanya bila candle terbaru keluar dari tepi kanan (dan tidak sedang digeser jari)
    if (this.replayFollow && !this.drag) {
      const right = this.xi(this.plot.w) - 1;
      if (r.idx > right) this.scroll += r.idx - right;
    }
    this.emit('replay', r); this.invalidate();
    return true;
  }
  stopReplay(keepView = false) {
    if (!this.replay) return;
    this.candles = this.replay.full; this.replay = null;
    if (!keepView) this.goLatest();
    this.emit('replay', null); this.invalidate();
  }

  screenshot() { return this.canvas.toDataURL('image/png'); }
}

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const pad = n => String(n).padStart(2, '0');
function fmtNum(v) {
  const a = Math.abs(v);
  if (a >= 1e9) return (v / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) return (v / 1e6).toFixed(2) + 'M';
  if (a >= 1e4) return (v / 1e3).toFixed(1) + 'K';
  return v.toLocaleString('id-ID', { maximumFractionDigits: a >= 100 ? 1 : a >= 1 ? 2 : 5 });
}
function niceStep(raw) {
  const p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}
function fmtCountdown(ms) {
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return h ? `${pad(h)}:${pad(m)}:${pad(ss)}` : `${pad(m)}:${pad(ss)}`;
}
export function fmtTime(t, tfMs, off = -new Date(t).getTimezoneOffset() * 60000, h12 = false) {
  const d = new Date(t + off);
  const date = `${['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'][d.getUTCDay()]} ${d.getUTCDate()} ${BULAN[d.getUTCMonth()]} '${String(d.getUTCFullYear()).slice(2)}`;
  return tfMs >= 86400000 ? date : `${date} ${hm(d, h12)}`;
}
function hm(d, h12) {
  const h = d.getUTCHours(), m = pad(d.getUTCMinutes());
  return h12 ? `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}` : `${pad(h)}:${m}`;
}
