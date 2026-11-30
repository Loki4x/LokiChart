// Toolbar mengambang untuk gambar terpilih + dialog pengaturan gambar (Corak / Teks / Koordinat / Visibilitas)
import { FA } from './faicons.js';
import { TOOLS, opt, defaultLevels, rgba, CH_LV, PF_LV, levelsOf, STAT_ITEMS, statSet, VIS_UNITS, visEntry, lvOf, lvKey, fillOnOf, EW_DEGREES, FONTS } from './tools.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clone = o => JSON.parse(JSON.stringify(o));
const icon = d => `<svg class="i" viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const IC = {
  drag: 'M9 5h.01 M15 5h.01 M9 12h.01 M15 12h.01 M9 19h.01 M15 19h.01',
  tpl: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M17.5 14v7 M14 17.5h7',
  pen: 'M4 17L15 6L18 9L7 20H4Z M13 8L16 11',
  text: 'M6 5H18 M12 5V17',
  set: 'M12 2L20.7 7V17L12 22L3.3 17V7Z M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
  alarm: 'M12 13m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0 M12 9V13L14 15 M5 3L2 6 M19 3L22 6 M19 19h4 M21 17v4',
  lock: 'M6 11H18V21H6Z M8 11V7a4 4 0 0 1 8 0', unlock: 'M6 11H18V21H6Z M8 11V7a4 4 0 0 1 7.5 -2',
  hide: 'M3 3L21 21 M10.6 10.6a3 3 0 0 0 4.2 4.2 M9.9 5.1A9.7 9.7 0 0 1 12 5c4 0 7.5 2.5 10 7a17 17 0 0 1 -3 4 M6.6 6.6C4.6 8 3.2 9.8 2 12c2.5 4.5 6 7 10 7c1.6 0 3.1 -.4 4.4 -1.1',
  angle: 'M4 20H20L4 4Z M4 14a6 6 0 0 1 6 6 M8 20V18 M12 20V18 M16 20V18',
  trash: 'M4 6H20 M9 6V3H15V6 M6 6L7 21H17L18 6', more: 'M5 12h.01 M12 12h.01 M19 12h.01',
  close: 'M6 6L18 18 M18 6L6 18', edit: 'M4 20h4L19 9l-4-4L4 16z',
};
const PALETTE = [
  '#ffffff', '#d1d4dc', '#b2b5be', '#9598a1', '#787b86', '#5d606b', '#434651', '#2a2e39', '#131722', '#000000',
  '#f23645', '#ff9800', '#ffeb3b', '#4caf50', '#089981', '#00bcd4', '#2962ff', '#673ab7', '#9c27b0', '#e91e63',
  '#fccbcd', '#ffe0b2', '#fff9c4', '#c8e6c9', '#ace5dc', '#b2ebf2', '#bbd9fb', '#d1c4e9', '#e1bee7', '#f8bbd0',
  '#f7525f', '#ffb74d', '#fff176', '#81c784', '#42bda8', '#4dd0e1', '#5b9cf6', '#9575cd', '#ba68c8', '#f06292',
  '#b22833', '#f57c00', '#fbc02d', '#388e3c', '#056656', '#0097a7', '#1848cc', '#512da8', '#7b1fa2', '#c2185b',
];
const DASHES = [['solid', [], 'Garis lurus'], ['dash', [6, 4], 'Putus-putus'], ['dot', [1, 3], 'Titik-titik']];
const dashKey = d => !d?.length ? 'solid' : d[0] > 2 ? 'dash' : 'dot';
const dashSvg = k => `<svg class="i" viewBox="0 0 24 24"><path d="M3 12H21" stroke-dasharray="${k === 'solid' ? '' : k === 'dash' ? '4 3' : '1 3'}"/></svg>`;
const LINE_TOOLS = t => !!TOOLS[t]?.line;
const ALERTABLE = t => LINE_TOOLS(t) || ['hline', 'hray', 'pricelabel'].includes(t);
const FILL_TOOLS = ['rect', 'ellipse', 'circle', 'triangle', 'rotrect', 'polyline', 'arcshape', 'parallel', 'flattop', 'disjoint', 'pitchfork', 'schiff', 'modschiff', 'insidepf', 'xabcd', 'cypher', 'headshoulders', 'trianglepat', 'timecycles', 'fibret', 'fibext', 'gannsquare', 'gannbox'];

export function initDrawUI(ctx) {
  // ctx: { chart(), pane(), state, save, toast, addLineAlert(d), onChange() }
  const bar = $('#drawBar');
  let manualPos = null, popover = null;

  function closePop() { popover?.remove(); popover = null; document.querySelectorAll('.selbtn.open').forEach(b => b.classList.remove('open')); }
  // letakkan popover tepat di bawah tombol tarik-turun, rata kiri, dan tandai tombol terbuka
  function dropUnder(btn) {
    if (!popover) return;
    btn.classList.add('open');
    const r = btn.getBoundingClientRect(), w = Math.max(popover.offsetWidth, r.width), h = popover.offsetHeight;
    popover.style.minWidth = r.width + 'px';
    let x = Math.min(r.left, innerWidth - w - 8), y = r.bottom + 4;
    if (y + h > innerHeight - 8) y = Math.max(8, r.top - h - 4);
    popover.style.left = Math.max(8, x) + 'px'; popover.style.top = y + 'px';
  }
  function openPop(anchor, html, onClick, cls = '') {
    closePop();
    popover = document.createElement('div');
    popover.className = 'menu dpop ' + cls; popover.innerHTML = html;
    document.body.appendChild(popover);
    const r = anchor.getBoundingClientRect(), w = popover.offsetWidth, h = popover.offsetHeight;
    let x = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8), y = r.bottom + 6;
    if (y + h > innerHeight - 8) y = Math.max(8, r.top - h - 6);
    popover.style.left = x + 'px'; popover.style.top = y + 'px';
    popover.addEventListener('click', e => onClick(e));
    popover.addEventListener('input', e => onClick(e));
  }
  document.addEventListener('pointerdown', e => { if (popover && !popover.contains(e.target) && !bar.contains(e.target) && !e.target.closest('.selbtn.open')) closePop(); }, true);

  function colorPop(anchor, current, alpha, onPick) {
    const html = `<div class="pal">${PALETTE.map(c => `<span data-c="${c}" class="${c === current ? 'on' : ''}" style="background:${c}"></span>`).join('')}</div>
      <label class="pal-row">+ Warna khusus <input type="color" data-custom value="${/^#[0-9a-f]{6}$/i.test(current) ? current : '#2962ff'}"></label>
      ${alpha != null ? `<label class="pal-row">Opasitas <input type="range" min="0" max="100" value="${Math.round(alpha * 100)}" data-alpha><b>${Math.round(alpha * 100)}%</b></label>` : ''}`;
    openPop(anchor, html, e => {
      const c = e.target.closest('[data-c]');
      if (c && e.type === 'click') { onPick({ color: c.dataset.c }); popover.querySelectorAll('[data-c]').forEach(x => x.classList.toggle('on', x === c)); }
      if (e.target.matches('[data-custom]') && e.type === 'input') onPick({ color: e.target.value });
      if (e.target.matches('[data-alpha]') && e.type === 'input') { e.target.nextElementSibling.textContent = e.target.value + '%'; onPick({ alpha: e.target.value / 100 }); }
    }, 'wide');
  }

  function edit(fn, remember = false) {
    const c = ctx.chart(), d = c.selected; if (!d) return;
    c.snapshot(); fn(d); c.commit();
    if (remember) { ctx.state.styleDefaults[d.tool] = { ...d.style }; ctx.save(); }
    render(d);
  }

  function render(d) {
    if (!d || ctx.chart().hidden) { bar.classList.add('hidden'); closePop(); manualPos = null; return; }
    const t = TOOLS[d.tool];
    const tcol = d.textStyle?.color || d.style.color;
    bar.innerHTML = `
      <span class="db-drag" data-a="drag" title="Geser toolbar">${icon(IC.drag)}</span>
      <button class="icon-btn" data-a="tpl" title="Template">${icon(IC.tpl)}</button>
      <button class="icon-btn ul" data-a="color" title="Warna garis">${icon(IC.pen)}<i style="background:${d.style.color}"></i></button>
      <button class="icon-btn ul" data-a="tcolor" title="Teks">${icon(IC.text)}<i style="background:${tcol}"></i></button>
      <button class="icon-btn w" data-a="width" title="Ketebalan garis"><svg class="i" viewBox="0 0 24 24"><path d="M3 12H10" stroke-width="${Math.min(4, d.style.width)}"/></svg>${d.style.width}px</button>
      <button class="icon-btn" data-a="dash" title="Gaya garis">${dashSvg(dashKey(d.style.dash))}</button>
      <button class="icon-btn" data-a="settings" title="Pengaturan">${icon(IC.set)}</button>
      ${ALERTABLE(d.tool) ? `<button class="icon-btn" data-a="alert" title="Tambah peringatan pada gambar">${icon(IC.alarm)}</button>` : ''}
      <button class="icon-btn ${d.locked ? 'on' : ''}" data-a="lock" title="${d.locked ? 'Buka kunci' : 'Kunci'}">${icon(d.locked ? IC.lock : IC.unlock)}</button>
      ${t.freehand || t.n === 1 ? '' : `<button class="icon-btn ${ctx.chart().angleSnap ? 'on dark' : ''}" data-a="angle" title="Penggaris sudut (menempel ke kelipatan 15°)">${icon(IC.angle)}</button>`}
      <button class="icon-btn" data-a="hide" title="Sembunyikan">${icon(IC.hide)}</button>
      <button class="icon-btn" data-a="delete" title="Hapus">${icon(IC.trash)}</button>
      <button class="icon-btn" data-a="more" title="Lainnya">${icon(IC.more)}</button>`;
    bar.classList.remove('hidden');
    position(d);
  }

  function position(d) {
    if (bar.classList.contains('hidden')) return;
    const p = ctx.pane(), wrap = $('#chartWrap');
    const W = wrap.clientWidth, bw = bar.offsetWidth, bh = bar.offsetHeight;
    if (manualPos) { bar.style.left = Math.min(Math.max(4, manualPos.x), W - bw - 4) + 'px'; bar.style.top = Math.max(4, manualPos.y) + 'px'; return; }
    const b = p.chart.boundsOf(d);
    const ox = p.el.offsetLeft, oy = p.el.offsetTop, pw = p.el.clientWidth, ph = p.el.clientHeight;
    const x = Math.min(Math.max(8, (b.x0 + b.x1) / 2 - bw / 2), pw - bw - 8);
    let y = b.y0 - bh - 24; if (y < 8) y = Math.min(b.y1 + 24, ph - bh - 8);
    bar.style.left = ox + Math.max(4, x) + 'px'; bar.style.top = oy + Math.max(4, y) + 'px';
  }

  // geser toolbar dengan pegangan ⋮⋮
  bar.addEventListener('pointerdown', e => {
    if (!e.target.closest('[data-a=drag]')) return;
    e.preventDefault();
    const r = bar.getBoundingClientRect(), wr = $('#chartWrap').getBoundingClientRect();
    const dx = e.clientX - r.left, dy = e.clientY - r.top;
    const mv = ev => { manualPos = { x: ev.clientX - wr.left - dx, y: ev.clientY - wr.top - dy }; position(ctx.chart().selected); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });

  bar.addEventListener('click', e => {
    const btn = e.target.closest('[data-a]'); if (!btn) return;
    const a = btn.dataset.a, c = ctx.chart(), d = c.selected; if (!d || a === 'drag') return;
    switch (a) {
      case 'color': {
        const alpha = d.style.alpha ?? 1;
        return colorPop(btn, d.style.color, alpha, v => edit(x => { if (v.color) x.style.color = v.color; if (v.alpha != null) x.style.alpha = v.alpha; }, true));
      }
      case 'tcolor': {
        const has = !!d.text || TOOLS[d.tool].needsText;
        return openPop(btn, `${has ? '' : `<button class="mi" data-v="add">Tambah teks…</button>`}
          <div class="pal">${PALETTE.map(col => `<span data-c="${col}" style="background:${col}"></span>`).join('')}</div>
          <div class="mh">Ukuran</div><div class="chips">${[10, 12, 14, 16, 20, 24, 28].map(sz => `<button data-sz="${sz}" class="${(d.textStyle?.size || 13) === sz ? 'on' : ''}">${sz}</button>`).join('')}</div>
          <button class="mi" data-v="edit">Ubah teks…</button>`, ev => {
          if (ev.type !== 'click') return;
          const col = ev.target.closest('[data-c]'), sz = ev.target.closest('[data-sz]'), v = ev.target.closest('[data-v]')?.dataset.v;
          if (col) edit(x => { x.textStyle = { ...(x.textStyle || {}), color: col.dataset.c }; });
          if (sz) edit(x => { x.textStyle = { ...(x.textStyle || {}), size: +sz.dataset.sz }; });
          if (v) { closePop(); openSettings(d, 'teks'); }
        }, 'wide');
      }
      case 'width':
        return openPop(btn, [1, 2, 3, 4].map(w => `<button class="mi ${d.style.width === w ? 'on' : ''}" data-w="${w}"><svg class="i" viewBox="0 0 24 24"><path d="M3 12H21" stroke-width="${w}"/></svg> ${w}px</button>`).join(''),
          ev => { const w = ev.target.closest('[data-w]'); if (w && ev.type === 'click') { closePop(); edit(x => { x.style.width = +w.dataset.w; }, true); } });
      case 'dash':
        return openPop(btn, DASHES.map(([k, , n]) => `<button class="mi ${dashKey(d.style.dash) === k ? 'on' : ''}" data-k="${k}">${dashSvg(k)} ${n}</button>`).join(''),
          ev => { const k = ev.target.closest('[data-k]'); if (k && ev.type === 'click') { closePop(); edit(x => { x.style.dash = DASHES.find(q => q[0] === k.dataset.k)[1]; }, true); } });
      case 'tpl': return templateMenu(btn, d, () => render(d));
      case 'settings': closePop(); return openSettings(d);
      case 'alert': closePop(); return ctx.addLineAlert(d);
      case 'lock': return edit(x => { x.locked = !x.locked; });
      case 'angle': { ctx.setAngleSnap(!c.angleSnap); return render(c.selected); }
      case 'hide': { closePop(); c.snapshot(); d.hidden = true; c.selected = null; c.commit(); ctx.onSelect(null); ctx.toast('Gambar disembunyikan — tampilkan lagi lewat Pohon Objek'); return; }
      case 'delete': closePop(); return c.removeDrawing(d);
      case 'more':
        return openPop(btn, `<button class="mi" data-v="copy">Salin</button><button class="mi" data-v="clone">Klon</button><button class="mi" data-v="front">Bawa ke depan</button><button class="mi" data-v="back">Kirim ke belakang</button>
          <button class="mi" data-v="settings">Pengaturan…</button><button class="mi" data-v="delete">Hapus</button>`, ev => {
          const v = ev.target.closest('[data-v]')?.dataset.v; if (!v || ev.type !== 'click') return;
          closePop();
          if (v === 'copy') ctx.copyDrawing(d);
          if (v === 'clone') c.cloneDrawing(d);
          if (v === 'front' || v === 'back') { c.snapshot(); c.drawings = c.drawings.filter(x => x !== d); v === 'front' ? c.drawings.push(d) : c.drawings.unshift(d); c.commit(); }
          if (v === 'settings') openSettings(d);
          if (v === 'delete') c.removeDrawing(d);
        });
    }
  });

  // ---------- Template ----------
  function snapshotOf(d) { return { style: clone(d.style), opt: clone(d.opt || {}), textStyle: clone(d.textStyle || {}) }; }
  function applyTpl(d, tp) { d.style = clone(tp.style); d.opt = clone(tp.opt || {}); if (tp.textStyle) d.textStyle = clone(tp.textStyle); }
  function templateMenu(anchor, d, after) {
    const st = ctx.state; st.templates ||= {};
    const list = st.templates[d.tool] || [];
    openPop(anchor, `<button class="mi" data-v="save">Simpan Sebagai…</button>
      <button class="mi" data-v="reset">Terapkan Pengaturan Awal</button>
      <button class="mi" data-v="default">Jadikan default untuk gambar baru</button>
      ${list.length ? '<div class="mh">Template tersimpan</div>' : ''}
      ${list.map((t, k) => `<button class="mi" data-v="apply" data-k="${k}">${esc(t.name)}<span class="x" data-del="${k}">✕</span></button>`).join('')}`, ev => {
      if (ev.type !== 'click') return;
      const del = ev.target.closest('[data-del]');
      if (del) { list.splice(+del.dataset.del, 1); st.templates[d.tool] = list; ctx.save(); closePop(); return; }
      const b = ev.target.closest('[data-v]'); if (!b) return;
      closePop();
      const c = ctx.chart();
      if (b.dataset.v === 'save') {
        const name = prompt('Nama template:', `${TOOLS[d.tool].name} ${list.length + 1}`);
        if (name) { list.push({ name, ...snapshotOf(d) }); st.templates[d.tool] = list; ctx.save(); ctx.toast('Template disimpan'); }
      } else if (b.dataset.v === 'default') {
        const s = snapshotOf(d); st.styleDefaults[d.tool] = s.style; st.extraDefaults ||= {}; st.extraDefaults[d.tool] = { opt: s.opt, textStyle: s.textStyle }; ctx.save(); ctx.applyDefaults(); ctx.toast('Dijadikan default untuk gambar baru');
      } else if (b.dataset.v === 'reset') {
        c.snapshot(); d.style = { ...(TOOLS[d.tool].defStyle || { color: '#2962ff', width: 2, dash: [] }) }; d.opt = {}; d.textStyle = {}; c.commit();
        delete st.styleDefaults[d.tool]; if (st.extraDefaults) delete st.extraDefaults[d.tool]; ctx.save(); ctx.applyDefaults();
      } else if (b.dataset.v === 'apply') { c.snapshot(); applyTpl(d, list[+b.dataset.k]); c.commit(); }
      after?.();
    });
  }

  // ---------- Dialog pengaturan (seperti TradingView) ----------
  const dlg = $('#drawSettings');
  let orig = null, cur = null, tab = 'corak';
  const PF_IDS = ['pitchfork', 'schiff', 'modschiff', 'insidepf'];
  const ALL_TABS = ['corak', 'teks', 'koordinat', 'visibilitas'];
  const TAB_NAMES = { input: 'Input', corak: 'Corak', teks: 'Teks', koordinat: 'Koordinat', visibilitas: 'Visibilitas' };
  // isi dialog per jenis alat (mengikuti video Peralatan Tren)
  function specOf(id) {
    const t = TOOLS[id];
    if (t.ui || t.tabs) return { kind: 'spec', tabs: t.tabs || ['corak', 'koordinat', 'visibilitas'] };
    if (PF_IDS.includes(id)) return { kind: 'pf', tabs: ['corak', 'koordinat', 'visibilitas'] };
    if (id === 'parallel') return { kind: 'channel', tabs: ALL_TABS };
    if (id === 'flattop' || id === 'disjoint') return { kind: 'flat', tabs: ['corak', 'teks', 'visibilitas'] };
    if (id === 'hline' || id === 'hray') return { kind: 'hline', tabs: ALL_TABS };
    if (id === 'vline') return { kind: 'vline', tabs: ALL_TABS };
    if (id === 'crossline') return { kind: 'cross', tabs: ['corak', 'koordinat', 'visibilitas'] };
    if (t.angleTool) return { kind: 'angle', tabs: ['corak', 'koordinat', 'visibilitas'] };
    if (t.line) return { kind: 'line', tabs: ALL_TABS };
    return { kind: 'generic', tabs: ALL_TABS };
  }
  function openSettings(d, startTab = 'corak') {
    const c = ctx.chart();
    orig = clone(d); cur = d;
    const tabs = specOf(d.tool).tabs;
    tab = tabs.includes(startTab) ? startTab : tabs[0];
    c.snapshot();
    renderSettings();
    dlg.classList.remove('hidden');
  }
  function swatch(key, color, alpha) { return `<button class="swatch" data-sw="${key}" style="--c:${color};--a:${alpha ?? 1}"><i></i></button>`; }
  function sel(key, value, options) { return `<select data-f="${key}">${options.map(([v, l]) => `<option value="${v}" ${String(v) === String(value) ? 'selected' : ''}>${l}</option>`).join('')}</select>`; }
  function chk(key, on, label) { return `<label class="chk"><input type="checkbox" data-f="${key}" ${on ? 'checked' : ''}> ${label}</label>`; }
  const row = (label, ctl) => `<div class="frow"><span>${label}</span><div class="fctl">${ctl}</div></div>`;
  const lineRow = (d, label = 'Garis') => row(label, `${swatch('line', d.style.color, d.style.alpha)}${sel('dash', dashKey(d.style.dash), DASHES.map(([k, , n]) => [k, n]))}${sel('width', d.style.width, [1, 2, 3, 4].map(w => [w, w + 'px']))}`);
  const EXT_OPTS = [['none', 'Jangan perpanjang'], ['left', 'Perpanjang ke kiri'], ['right', 'Perpanjang ke kanan'], ['both', 'Perpanjang ke dua arah']];
  // tombol tarik-turun bergaya TradingView (teks + panah yang berbalik saat terbuka)
  const CHEV = '<svg class="chev" viewBox="0 0 24 24"><path d="M6 9L12 15L18 9"/></svg>';
  const ddBtn = (x, text) => `<button class="selbtn dd" data-x="${x}"><span>${esc(text)}</span>${CHEV}</button>`;
  const extBtn = d => ddBtn('extpop', EXT_NAME[opt(d, 'extend')] || EXT_NAME.none);
  const extRow = d => row('Perpanjang', extBtn(d));
  const fillRow = (d, extra = '') => {
    const fc = d.style.fill || rgba(d.style.color, 0.15);
    return `<div class="frow"><span>${chk('fillOn', fillOnOf(d), 'Latar')}</span><div class="fctl">${extra || swatch('fill', fc.startsWith('rgba') ? d.style.color : fc, d.style.fill ? undefined : 0.15)}</div></div>`;
  };
  function statsLabel(d) {
    const st = statSet(d);
    if (!st.size) return 'Tersembunyi';
    const names = (TOOLS[d.tool].statItems || STAT_ITEMS).filter(([k]) => st.has(k)).map(x => x[1]);
    return names.length <= 2 ? names.join(', ') : `${names.length} dipilih`;
  }
  const statsBlock = d => `<div class="fsec">INFO</div>
    ${row('Statistik', ddBtn('stats', statsLabel(d)))}
    ${row('Posisi statistik', sel('statsPos', opt(d, 'statsPos'), [['left', 'Kiri'], ['center', 'Tengah'], ['right', 'Kanan']]))}
    ${chk('alwaysStats', opt(d, 'alwaysStats'), 'Selalu tampilkan statistik')}`;
  function levelRows(d, def, withDash) {
    const lv = levelsOf(d, def);
    return `<div class="lvlist">${lv.map((l, k) => `<div class="lvrow"><input type="checkbox" data-lv-on="${k}" ${l.on ? 'checked' : ''}>
      <input type="number" step="any" inputmode="decimal" data-lv-v="${k}" value="${l.v}">${swatch('lv' + k, l.color || d.style.color)}
      ${withDash ? `<select data-lv-dash="${k}">${DASHES.map(([dk, , n]) => `<option value="${dk}" ${dashKey(l.dash) === dk ? 'selected' : ''}>${n}</option>`).join('')}</select>` : ''}</div>`).join('')}</div>`;
  }
  const defLevels = d => d.tool === 'parallel' ? CH_LV : PF_IDS.includes(d.tool) ? PF_LV : defaultLevels(TOOLS[d.tool].fib);

  // ---------- dialog berbasis spesifikasi (Gann & Fibonacci) ----------
  const EXT_NAME = { none: 'Jangan perpanjang', left: 'Perpanjang ke kiri', right: 'Perpanjang ke kanan', both: 'Perpanjang ke dua arah' };
  function groupRows(d, key, cols, text) {
    const lv = lvOf(d, key);
    return `<div class="glv c${cols}">${lv.map((l, k) => `<div class="lvrow"><input type="checkbox" data-g-on="${k}" data-lk="${key}" ${l.on ? 'checked' : ''}>
      <input type="${text ? 'text' : 'number'}" ${text ? '' : 'step="any" inputmode="decimal"'} data-g-v="${k}" data-lk="${key}" value="${esc(l.v)}" class="${l.on ? '' : 'off'}">${swatch(`g:${key}:${k}`, l.color || d.style.color, l.on ? 1 : 0.45)}</div>`).join('')}</div>`;
  }
  const alphaRow = (key, label, onKey, onVal) => {
    const v = Math.round(opt(cur, key) * 100);
    return `<div class="frow"><span>${chk(onKey, onVal, label)}</span><div class="fctl"><input type="range" min="0" max="100" value="${v}" data-f="${key}" class="alpha"><b class="pv">${v}%</b></div></div>`;
  };
  function specBody(d) { return specItems(d, TOOLS[d.tool].ui); }
  function specItems(d, list) {
    const dashSel = (key, val) => sel(key, dashKey(val), DASHES.map(([k, , n]) => [k, n]));
    return (list || []).map(([k, a1, a2, a3, a4]) => {
      switch (k) {
        case 'trend': return `<div class="frow"><span>${chk('trendOn', opt(d, 'trendOn'), a1 || 'Garis tren')}</span><div class="fctl">${swatch('trend', opt(d, 'trendColor'))}${dashSel('trendDash', opt(d, 'trendDash'))}</div></div>`;
        case 'levelLine': return row('Garis Level', dashSel('dash', d.style.dash) + sel('width', d.style.width, [1, 2, 3, 4].map(w => [w, w + 'px'])));
        case 'line': return lineRow(d, a1);
        case 'median': return row('Median', swatch('median', opt(d, 'medianColor')) + dashSel('dash', d.style.dash));
        case 'extend': return row('Perpanjang', extBtn(d));
        case 'levels': return groupRows(d, a1, a2 || 2, a3 === 'text');
        case 'sec': return `<div class="fsec">${a1}</div>`;
        case 'oneColor': return `<div class="frow"><span>${chk('oneColor', opt(d, 'oneColor'), 'Gunakan satu warna')}</span><div class="fctl">${swatch('one', d.opt?.oneColorVal || d.style.color)}</div></div>`;
        case 'fill': return alphaRow('fillAlpha', a1 || 'Latar', 'fillOn', fillOnOf(d));
        case 'fillX': return alphaRow(a1, 'Latar', a1 + 'On', opt(d, a1 + 'On'));
        case 'reverse': return chk('reverse', opt(d, 'reverse'), 'Membalik');
        case 'prices': return chk('showPrices', opt(d, 'showPrices'), 'Harga');
        case 'levelsFmt': return `<div class="frow"><span>${chk('showLevels', opt(d, 'showLevels'), 'Level-Level')}</span><div class="fctl">${sel('levelFmt', opt(d, 'levelFmt'), [['value', 'Nilai'], ['pct', 'Persen']])}</div></div>`;
        case 'labelPos': return row('Label', sel('labelH', opt(d, 'labelH'), [['left', 'Kiri'], ['center', 'Tengah'], ['right', 'Kanan']]) + (a1 ? sel('labelV', opt(d, 'labelV'), [['top', 'Atas'], ['middle', 'Tengah'], ['bottom', 'Bawah']]) : ''));
        case 'vLabel': return `<div class="frow"><span>${chk('labelOn', opt(d, 'labelOn'), 'Label')}</span><div class="fctl">${sel('labelH', opt(d, 'labelH'), [['left', 'Kiri'], ['center', 'Tengah'], ['right', 'Kanan']])}${sel('labelV', opt(d, 'labelV'), [['top', 'Atas'], ['middle', 'Tengah'], ['bottom', 'Dasar']])}</div></div>`;
        case 'fontSize': return row('Ukuran Font', sel('fontSize', opt(d, 'fontSize'), [8, 10, 11, 12, 14, 16, 18, 20, 22, 24].map(v => [v, v])));
        case 'log': return `<label class="chk dis"><input type="checkbox" disabled> Level fib berbasis skala log</label>`;
        case 'chk': return chk(a1, opt(d, a1), a2);
        case 'color': return row(a1, swatch('line', d.style.color, d.style.alpha));
        case 'pickAgain': { const gl = String(opt(d, 'glyph')), fa = gl.startsWith('fa:') && FA[gl.slice(3)]; return row('Pilihan', `<span class="vcur">${fa ? `<svg viewBox="0 0 ${fa[0]} ${fa[1]}" class="fa"><path d="${fa[2]}"/></svg>` : esc(gl.split('|')[0])}</span><button class="ghost" data-x="repick" data-kind="${a1}">Ganti…</button>`); }
        case 'labelFont': return row(a1, `${swatch('o:' + a2, opt(d, a2))}${sel('fontSize', opt(d, 'fontSize'), [8, 10, 11, 12, 14, 16, 18, 20, 22, 24, 28, 32, 40].map(v => [v, v]))}<button class="tbtn ${opt(d, 'labelBold') ? 'on' : ''}" data-ob="labelBold"><b>B</b></button><button class="tbtn ${opt(d, 'labelItalic') ? 'on' : ''}" data-ob="labelItalic"><i>I</i></button>`);
        case 'areaO': return `<div class="fsec">${a2.toUpperCase()}</div><textarea data-f="${a1}" rows="4" placeholder="Kolom1 | Kolom2 | Kolom3">${esc(opt(d, a1))}</textarea>`;
        case 'emojiPin': return `<div class="frow"><span>${chk('emojiOn', opt(d, 'emojiOn'), 'Pin emoji')}</span><div class="fctl">${sel('emoji', opt(d, 'emoji'), ['🙂', '😀', '😎', '🤔', '😱', '🚀', '📈', '📉', '💰', '⚠️', '✅', '❌', '⭐', '🔥', '🎯', '📌', '🐂', '🐻'].map(e => [e, e]))}${swatch('o:pinCol', opt(d, 'pinCol'))}</div></div>`;
        case 'imgPick': {
          const src = opt(d, 'img');
          return `<label class="imgpick">${src ? `<img src="${src}" alt="">` : '<b>Pilih gambar</b><small>JPG, PNG atau WEBP<br>Ukuran maks 2MB</small>'}<input type="file" accept="image/png,image/jpeg,image/webp" data-img hidden></label>`;
        }
        case 'linkIn': return `<p class="note">${a1}</p><input type="url" data-f="link" value="${esc(opt(d, 'link'))}" placeholder="https://" class="linkin">${opt(d, 'link') ? '<button class="ghost" data-x="openlink">Buka tautan ↗</button>' : ''}`;
        case 'lineEnds': return row(a1, `${swatch('line', d.style.color, d.style.alpha)}${dashSel('dash', d.style.dash)}${sel('width', d.style.width, [1, 2, 3, 4].map(w => [w, w + 'px']))}${sel('leftEnd', opt(d, 'leftEnd'), [['normal', 'Kiri: biasa'], ['arrow', 'Kiri: panah']])}${sel('rightEnd', opt(d, 'rightEnd'), [['normal', 'Kanan: biasa'], ['arrow', 'Kanan: panah']])}`);
        case 'midLine': return `<div class="frow"><span>${chk('midOn', opt(d, 'midOn'), 'Garis tengah')}</span><div class="fctl">${swatch('o:midCol', opt(d, 'midCol'))}${dashSel('midDash', opt(d, 'midDash'))}</div></div>`;
        case 'oc': return a3 ? `<div class="frow"><span>${chk(a3, opt(d, a3), a2)}</span><div class="fctl">${swatch('o:' + a1, opt(d, a1))}</div></div>` : row(a2, swatch('o:' + a1, opt(d, a1)));
        case 'oc2': { const sw = swatch('o:' + a1, opt(d, a1)) + swatch('o:' + a2, opt(d, a2)); return a4 ? `<div class="frow"><span>${chk(a4, opt(d, a4), a3)}</span><div class="fctl">${sw}</div></div>` : row(a3, sw); }
        case 'selO': return row(a2, sel(a1, opt(d, a1), a3));
        case 'numO': return row(a2, `<input type="number" step="any" inputmode="decimal" data-f="${a1}" value="${opt(d, a1)}" class="num">`);
        case 'rangeO': { const v = Math.round(opt(d, a1) * 100); return row(a2, `<input type="range" min="0" max="100" value="${v}" data-f="${a1}" class="alpha"><b class="pv">${v}%</b>`); }
        case 'statsMulti': return row('Statistik', ddBtn('stats', statsLabel(d)));
        case 'textRow': return row(a1, swatch('o:' + (a2 || 'textColor'), opt(d, a2 || 'textColor')) + sel('fontSize', opt(d, 'fontSize'), [8, 10, 11, 12, 14, 16, 18, 20, 22, 24, 28, 32, 40].map(v => [v, v])));
        case 'waveLine': return `<div class="frow"><span>${chk('waveOn', opt(d, 'waveOn'), 'Gelombang')}</span><div class="fctl">${dashSel('dash', d.style.dash)}${sel('width', d.style.width, [1, 2, 3, 4].map(w => [w, w + 'px']))}</div></div>`;
        case 'degree': return row('Derajat', sel('degree', opt(d, 'degree'), EW_DEGREES.map(x => [x[0], x[0]])));
        case 'patLabel': return row('Label', `${swatch('label', opt(d, 'labelColor'))}${sel('fontSize', opt(d, 'fontSize'), [8, 10, 11, 12, 14, 16, 18, 20, 22, 24, 28, 32, 40].map(v => [v, v]))}<button class="tbtn ${opt(d, 'labelBold') ? 'on' : ''}" data-ob="labelBold"><b>B</b></button><button class="tbtn ${opt(d, 'labelItalic') ? 'on' : ''}" data-ob="labelItalic"><i>I</i></button>`);
        case 'fillC': return fillRow(d);
        case 'grid': return `<div class="frow"><span>${chk('gridOn', opt(d, 'gridOn'), 'Grid')}</span><div class="fctl">${swatch('grid', opt(d, 'gridColor'))}</div></div>`;
        case 'angles': return `<div class="frow"><span>${chk('anglesOn', opt(d, 'anglesOn'), 'Sudut-Sudut')}</span><div class="fctl">${swatch('angle', opt(d, 'angleColor'))}</div></div>`;
        case 'ratio': {
          const c = ctx.chart(), [p0, p1] = d.points, bars = p1 ? Math.abs(c.tToI(p1.t) - c.tToI(p0.t)) : 0;
          return row('Rasio Harga/Bar', `<input type="number" step="any" inputmode="decimal" data-ratio value="${bars ? +(Math.abs(p1.p - p0.p) / bars).toPrecision(6) : ''}">`);
        }
        case 'rangeRatio': return `<div class="frow"><span>${chk('rangeOn', opt(d, 'rangeOn'), 'Rentang dan rasio')}</span><div class="fctl">${sel('fontSize', opt(d, 'fontSize'), [8, 10, 11, 12, 14, 16, 18, 20, 22, 24].map(v => [v, v]))}<button class="tbtn ${opt(d, 'rangeBold') ? 'on' : ''}" data-ob="rangeBold"><b>B</b></button><button class="tbtn ${opt(d, 'rangeItalic') ? 'on' : ''}" data-ob="rangeItalic"><i>I</i></button></div></div>`;
      }
      return '';
    }).join('');
  }
  // tab Input (Posisi, Ghost Feed, VWAP, Profil Volume)
  function inputBody(d) {
    const c = ctx.chart(), t = TOOLS[d.tool], tick = 10 ** -c.digits;
    const num = (key, val, step = 'any') => `<input type="number" step="${step}" inputmode="decimal" data-f="${key}" value="${val}" class="num">`;
    return (t.inputUi || []).map(([k, a1, a2, a3, a4]) => {
      switch (k) {
        case 'sec': return `<div class="fsec">${a1}</div>`;
        case 'num': return row(a2, num(a1, opt(d, a1)));
        case 'numSel': return row(a2, num(a1, opt(d, a1)) + sel(a3, opt(d, a3), a4));
        case 'selO': return row(a2, sel(a1, opt(d, a1), a3));
        case 'chk': return chk(a1, opt(d, a1), a2);
        case 'ptPrice': return d.points[a1] ? row(a2, `<input type="number" step="any" inputmode="decimal" data-pp="${a1}" value="${+d.points[a1].p.toFixed(c.digits)}" class="num">`) : '';
        case 'ptTick': return d.points[a1] ? row(a2, `<input type="number" step="1" inputmode="numeric" data-ptick="${a1}" value="${Math.round(Math.abs(d.points[a1].p - d.points[0].p) / tick)}" class="num">`) : '';
        case 'bandRow': return `<div class="frow"><span>${chk(`b${a1}On`, opt(d, `b${a1}On`), `Pengganda Pita #${a1}`)}</span><div class="fctl">${num(`b${a1}`, opt(d, `b${a1}`))}</div></div>`;
      }
      return '';
    }).join('');
  }
  function corakBody(d, kind) {
    const t = TOOLS[d.tool];
    if (kind === 'spec') return specBody(d);
    switch (kind) {
      case 'line':
        return lineRow(d) + row('Ujung garis', sel('leftEnd', opt(d, 'leftEnd'), [['normal', 'Kiri: biasa'], ['arrow', 'Kiri: panah']]) + sel('rightEnd', opt(d, 'rightEnd'), [['normal', 'Kanan: biasa'], ['arrow', 'Kanan: panah']]))
          + extRow(d) + chk('middle', opt(d, 'middle'), 'Titik tengah') + chk('priceLabels', opt(d, 'priceLabels'), 'Label harga') + statsBlock(d);
      case 'angle':
        return lineRow(d) + extRow(d) + chk('priceLabels', opt(d, 'priceLabels'), 'Label harga') + statsBlock(d);
      case 'hline':
        return lineRow(d) + chk('priceLabels', opt(d, 'priceLabels'), 'Label harga');
      case 'vline':
        return lineRow(d) + chk('timeLabel', opt(d, 'timeLabel'), 'Label waktu');
      case 'cross':
        return lineRow(d) + chk('priceLabels', opt(d, 'priceLabels'), 'Label harga') + chk('timeLabel', opt(d, 'timeLabel'), 'Label waktu');
      case 'channel':
        return levelRows(d, CH_LV, true) + extRow(d) + chk('priceLabels', opt(d, 'priceLabels'), 'Label harga') + fillRow(d);
      case 'flat':
        return lineRow(d) + extRow(d) + chk('priceLabels', opt(d, 'priceLabels'), 'Label harga') + fillRow(d);
      case 'pf': {
        const one = opt(d, 'oneColor'), fa = Math.round(opt(d, 'fillAlpha') * 100);
        return chk('extendLines', opt(d, 'extendLines'), 'Perpanjang garis')
          + row('Median', `${swatch('median', opt(d, 'medianColor'))}${sel('dash', dashKey(d.style.dash), DASHES.map(([k, , n]) => [k, n]))}${sel('width', d.style.width, [1, 2, 3, 4].map(w => [w, w + 'px']))}`)
          + levelRows(d, PF_LV, false)
          + `<div class="frow"><span>${chk('oneColor', one, 'Gunakan satu warna')}</span><div class="fctl">${swatch('one', d.opt?.oneColorVal || d.style.color)}</div></div>`
          + fillRow(d, `<input type="range" min="0" max="100" value="${fa}" data-f="fillAlpha"><b class="pv">${fa}%</b>`)
          + row('Corak', sel('pfkind', d.tool, [['pitchfork', 'Original'], ['schiff', 'Schiff'], ['modschiff', 'Schiff Termodifikasi'], ['insidepf', 'Di Dalam']]));
      }
      default: {
        let body = lineRow(d);
        if (t.fib) body += row('Perpanjang', extBtn(d));
        if (FILL_TOOLS.includes(d.tool)) body += fillRow(d);
        if (t.fib) {
          const lv = d.opt?.levels || defaultLevels(t.fib);
          body += chk('labels', d.opt?.labels !== false, 'Tampilkan label level') + `<div class="fsec">LEVEL</div><div class="levels">${lv.map((l, k) =>
            `<div class="lvl"><input type="checkbox" data-lv-on="${k}" ${l.on ? 'checked' : ''}><input type="number" step="any" inputmode="decimal" data-lv-v="${k}" value="${l.v}">${swatch('lv' + k, l.color)}</div>`).join('')}</div>`;
        }
        return body;
      }
    }
  }
  function teksBody(d, kind) {
    const t = TOOLS[d.tool], ts = d.textStyle || {};
    const defSize = ts.size || (t.ownText ? opt(d, 'fontSize') || 14 : 13);
    let body = `<div class="frow"><div class="fctl left">${swatch('text', ts.color || d.style.color)}${sel('tsize', defSize, [8, 10, 11, 12, 13, 14, 16, 18, 20, 22, 24, 28, 32, 40].map(v => [v, v]))}
        ${t.teksNoBI ? '' : `<button class="tbtn ${ts.bold ? 'on' : ''}" data-tb="bold"><b>B</b></button><button class="tbtn ${ts.italic ? 'on' : ''}" data-tb="italic"><i>I</i></button>`}</div></div>
      ${row('Font', `<select data-f="tfont" class="fontsel">${FONTS.map(([k, n, fam]) => `<option value="${k}" ${(ts.font || '') === k ? 'selected' : ''} style='font-family:${fam}'>${n}</option>`).join('')}</select>`)}
      <textarea data-f="text" rows="3" placeholder="Tambahkan teks" style='font-family:${FONTS.find(f => f[0] === (ts.font || ''))?.[2] || 'inherit'}'>${esc(d.text || '')}</textarea>`;
    if (t.teksUi) body += specItems(d, t.teksUi);
    if (t.teksAlign) body += row('Perataan teks', sel('valign', ts.valign || 'top', [['top', 'Teratas'], ['middle', 'Tengah']]));
    else if (!t.needsText && !t.ownText) {
      const defH = kind === 'vline' ? 'right' : 'center';
      body += row('Penjajaran teks', sel('valign', ts.valign || 'top', [['top', 'Atas'], ['middle', 'Tengah'], ['bottom', 'Bawah']]) + sel('halign', ts.halign || defH, [['left', 'Kiri'], ['center', 'Tengah'], ['right', 'Kanan']]));
      if (kind === 'vline') body += row('Orientasi teks', sel('orient', ts.orient || 'horizontal', [['horizontal', 'Horizontal'], ['vertical', 'Vertikal']]));
    }
    return body;
  }
  function koordinatBody(d, kind) {
    const c = ctx.chart(), t = TOOLS[d.tool];
    if (t.freehand) return '<p class="note">Koordinat tidak tersedia untuk gambar bebas.</p>';
    const bar = p => Math.round(c.tToI(p.t));
    const price = (k, p) => `<input type="number" step="any" inputmode="decimal" data-pp="${k}" value="${+p.p.toFixed(c.digits)}" title="Harga">`;
    const barIn = (k, p) => `<input type="number" step="1" inputmode="numeric" data-pb="${k}" value="${bar(p)}" title="Bar">`;
    let pts = d.points.map((p, k) => [k, p]);
    let extra = '';
    if (kind === 'channel' && d.points[2]) {
      pts = pts.slice(0, 2);
      extra = row('Offset harga', `<input type="number" step="any" inputmode="decimal" data-choff value="${+channelOffset(d).toFixed(c.digits)}">`);
    }
    return pts.map(([k, p]) => {
      if (kind === 'hline') return row(`#${k + 1} (Harga)`, price(k, p));
      if (kind === 'vline') return row(`#${k + 1} (Bar)`, barIn(k, p));
      return row(`#${k + 1} (Harga, bar)`, price(k, p) + barIn(k, p));
    }).join('') + extra;
  }
  // selisih harga antara titik ke-3 dan garis #1–#2 pada bar titik ke-3
  function channelOffset(d) {
    const c = ctx.chart(), [a, b, e] = d.points;
    const ia = c.tToI(a.t), ib = c.tToI(b.t), ie = c.tToI(e.t);
    const base = ib === ia ? a.p : a.p + (b.p - a.p) * (ie - ia) / (ib - ia);
    return e.p - base;
  }
  function visBody(d) {
    const extraVis = (k, n) => `<div class="visrow"><label class="chk"><input type="checkbox" data-f="visx_${k}" ${d.vis?.[k] !== false ? 'checked' : ''}> ${n}</label></div>`;
    return `<div class="vislist">${extraVis('ticks', 'Tick')}${VIS_UNITS.map(([u, n, max]) => {
      const v = visEntry(d.vis, u);
      return `<div class="visrow" data-u="${u}"><label class="chk"><input type="checkbox" data-vu-on="${u}" ${v.on ? 'checked' : ''}> ${n}</label>
        <input type="number" min="1" max="${max}" data-vu-min="${u}" value="${v.min}">
        <div class="dual"><i style="left:${(v.min - 1) / (max - 1) * 100}%;right:${100 - (v.max - 1) / (max - 1) * 100}%"></i>
          <input type="range" min="1" max="${max}" data-vu-lo="${u}" value="${v.min}"><input type="range" min="1" max="${max}" data-vu-hi="${u}" value="${v.max}"></div>
        <input type="number" min="1" max="${max}" data-vu-max="${u}" value="${v.max}"></div>`;
    }).join('')}${extraVis('ranges', 'Ranges')}</div>`;
  }

  function renderSettings() {
    const d = cur, t = TOOLS[d.tool], sp = specOf(d.tool);
    if (!sp.tabs.includes(tab)) tab = sp.tabs[0];
    const body = tab === 'input' ? inputBody(d) : tab === 'corak' ? corakBody(d, sp.kind) : tab === 'teks' ? teksBody(d, sp.kind) : tab === 'koordinat' ? koordinatBody(d, sp.kind) : visBody(d);
    const scroll = dlg.querySelector('.ds-body')?.scrollTop || 0;
    dlg.querySelector('.ds-box').innerHTML = `
      <div class="panel-head"><h2><span>${esc(d.name || t.dlgName || t.name)}</span> <button class="icon-btn sm" data-x="rename" title="Ganti nama">${icon(IC.edit)}</button></h2><button class="icon-btn" data-x="cancel" title="Tutup">${icon(IC.close)}</button></div>
      <div class="dtabs">${sp.tabs.map(k => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${TAB_NAMES[k]}</button>`).join('')}</div>
      <div class="ds-body">${body}</div>
      <div class="ds-foot"><button class="ghost" data-x="tpl">Template ▾</button><span class="spacer"></span><button class="ghost" data-x="cancel">Batal</button><button class="primary" data-x="ok">Ok</button></div>`;
    dlg.querySelector('.ds-body').scrollTop = scroll;
    enhanceSelects(dlg.querySelector('.ds-box'));
  }
  function live(fn) { fn(cur); ctx.chart().invalidate(); }
  // ganti <select> bawaan dengan tombol tarik-turun bergaya TradingView (select asli tetap dipakai untuk nilainya)
  const DASH_KEYS = ['solid', 'dash', 'dot'];
  const optLabel = o => DASH_KEYS.includes(o.value) && o.parentElement.querySelectorAll('option').length === 3 ? `${dashSvg(o.value)}<span>${esc(o.textContent)}</span>` : `<span>${esc(o.textContent)}</span>`;
  function enhanceSelects(root) {
    root.querySelectorAll('select').forEach((sl, k) => {
      if (sl.dataset.enh) return;
      sl.dataset.enh = '1'; sl.classList.add('sel-hidden');
      const o = sl.options[sl.selectedIndex] || sl.options[0];
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'selbtn dd sm'; b.dataset.dsel = String(k);
      b.innerHTML = `${o ? optLabel(o) : ''}${CHEV}`;
      if (sl.style.fontFamily) b.style.fontFamily = sl.style.fontFamily;
      if (o?.getAttribute('style')) b.querySelector('span')?.setAttribute('style', o.getAttribute('style'));
      sl.after(b); b._sel = sl;
    });
  }
  function openSelect(b) {
    const sl = b._sel;
    openPop(b, [...sl.options].map(o => `<button class="mi opt ${o.selected ? 'on' : ''}" data-v="${esc(o.value)}" ${o.getAttribute('style') ? `style="${esc(o.getAttribute('style'))}"` : ''}>${optLabel(o)}</button>`).join(''), ev => {
      if (ev.type !== 'click') return;
      const it = ev.target.closest('[data-v]'); if (!it) return;
      sl.value = it.dataset.v;
      closePop();
      sl.dispatchEvent(new Event('change', { bubbles: true }));
      // tombol mungkin sudah dirender ulang; perbarui bila masih ada
      if (b.isConnected) { const o = sl.options[sl.selectedIndex]; b.innerHTML = `${optLabel(o)}${CHEV}`; if (o.getAttribute('style')) b.querySelector('span').setAttribute('style', o.getAttribute('style')); }
    }, 'ddpop list');
    dropUnder(b);
    popover.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  }
  dlg.addEventListener('click', e => {
    if (e.target === dlg) return finish(false);
    const tb = e.target.closest('[data-tab]'); if (tb) { tab = tb.dataset.tab; dlg.querySelector('.ds-body').scrollTop = 0; return renderSettings(); }
    const xb = e.target.closest('[data-x]'), x = xb?.dataset.x;
    if (x === 'cancel') return finish(false);
    if (x === 'ok') return finish(true);
    if (x === 'rename') { const n = prompt('Nama gambar:', cur.name || TOOLS[cur.tool].name); if (n != null) { live(d => { d.name = n || undefined; }); renderSettings(); } return; }
    if (x === 'tpl') return templateMenu(xb, cur, renderSettings);
    if (x === 'repick') return ctx.openVisualPicker(xb.dataset.kind, glyph => { live(d => { d.opt ||= {}; d.opt.glyph = glyph; }); renderSettings(); });
    if (x === 'openlink') { const u = opt(cur, 'link'); if (u) window.open(/^https?:/i.test(u) ? u : 'https://' + u, '_blank', 'noopener'); return; }
    if (x === 'stats') {
      const st = statSet(cur);
      openPop(xb, (TOOLS[cur.tool].statItems || STAT_ITEMS).map(([k, n]) => `<label class="mi chk"><input type="checkbox" data-st="${k}" ${st.has(k) ? 'checked' : ''}> ${n}</label>`).join(''), ev => {
        if (ev.type !== 'input' || !ev.target.matches('[data-st]')) return;
        live(d => { d.opt ||= {}; d.opt.statItems = [...popover.querySelectorAll('[data-st]')].filter(i => i.checked).map(i => i.dataset.st); delete d.opt.stats; });
        xb.querySelector('span').textContent = statsLabel(cur);
      }, 'ddpop');
      return dropUnder(xb);
    }
    const dsb = e.target.closest('[data-dsel]');
    if (dsb) { if (dsb.classList.contains('open')) return closePop(); return openSelect(dsb); }
    if ((x === 'extpop' || x === 'stats') && xb.classList.contains('open')) return closePop();
    if (x === 'extpop') {
      const ex = opt(cur, 'extend'), L = ex === 'left' || ex === 'both', R = ex === 'right' || ex === 'both';
      openPop(xb, `<label class="mi chk"><input type="checkbox" data-ex="l" ${L ? 'checked' : ''}> Perpanjang garis kekiri</label><label class="mi chk"><input type="checkbox" data-ex="r" ${R ? 'checked' : ''}> Perpanjang garis kekanan</label>`, ev => {
        if (ev.type !== 'input' || !ev.target.matches('[data-ex]')) return;
        const l = popover.querySelector('[data-ex=l]').checked, r = popover.querySelector('[data-ex=r]').checked;
        live(d => { d.opt ||= {}; d.opt.extend = l && r ? 'both' : l ? 'left' : r ? 'right' : 'none'; });
        xb.querySelector('span').textContent = EXT_NAME[opt(cur, 'extend')];
      }, 'ddpop');
      return dropUnder(xb);
    }
    const ob = e.target.closest('[data-ob]');
    if (ob) { live(d => { d.opt ||= {}; d.opt[ob.dataset.ob] = !opt(d, ob.dataset.ob); }); return renderSettings(); }
    const bold = e.target.closest('[data-tb]');
    if (bold) { live(d => { d.textStyle = { ...(d.textStyle || {}), [bold.dataset.tb]: !d.textStyle?.[bold.dataset.tb] }; }); return renderSettings(); }
    const sw = e.target.closest('[data-sw]');
    if (sw) {
      const k = sw.dataset.sw;
      const lvAt = d => { d.opt ||= {}; d.opt.levels ||= clone(defLevels(d)); return d.opt.levels[+k.slice(2)]; };
      const OPTC = { trend: 'trendColor', grid: 'gridColor', angle: 'angleColor', label: 'labelColor' };
      const gk = k.startsWith('g:') ? k.split(':') : null;
      const curCol = k.startsWith('o:') ? opt(cur, k.slice(2)) : gk ? (lvOf(cur, gk[1])[+gk[2]].color || cur.style.color) : OPTC[k] ? opt(cur, OPTC[k]) : k === 'line' ? cur.style.color : k === 'text' ? (cur.textStyle?.color || cur.style.color) : k === 'fill' ? (cur.style.fill || cur.style.color)
        : k === 'median' ? opt(cur, 'medianColor') : k === 'one' ? (cur.opt?.oneColorVal || cur.style.color) : (levelsOf(cur, defLevels(cur))[+k.slice(2)].color || cur.style.color);
      colorPop(sw, curCol, k === 'line' ? (cur.style.alpha ?? 1) : null, v => {
        live(d => {
          d.opt ||= {};
          if (k === 'line') { if (v.color) d.style.color = v.color; if (v.alpha != null) d.style.alpha = v.alpha; }
          else if (k === 'text') d.textStyle = { ...(d.textStyle || {}), color: v.color };
          else if (k === 'fill') { d.style.fill = rgba(v.color, 0.2); d.style.fillOn = true; }
          else if (k.startsWith('o:')) d.opt[k.slice(2)] = v.color;
          else if (gk) { const lv = d.opt[lvKey(gk[1])] ||= lvOf(d, gk[1]); lv[+gk[2]].color = v.color; }
          else if (OPTC[k]) d.opt[OPTC[k]] = v.color;
          else if (k === 'median') d.opt.medianColor = v.color;
          else if (k === 'one') { d.opt.oneColorVal = v.color; d.opt.oneColor = true; }
          else lvAt(d).color = v.color;
        });
        renderSettings();
      });
    }
  });
  dlg.addEventListener('input', e => onField(e.target, e.type));
  dlg.addEventListener('change', e => onField(e.target, e.type));
  function onField(el, type) {
    const f = el.dataset.f, c = ctx.chart();
    if (el.dataset.img != null) { if (type === 'change' && el.files?.[0]) loadImage(el.files[0]); return; }
    if (el.dataset.vuOn || el.dataset.vuMin || el.dataset.vuMax || el.dataset.vuLo || el.dataset.vuHi) return onVis(el, type);
    if (f === 'pfkind') {
      if (type !== 'change') return;
      live(d => { if (!d.name || d.name === TOOLS[d.tool].name) delete d.name; d.tool = el.value; });
      return renderSettings();
    }
    live(d => {
      d.opt ||= {};
      if (f === 'dash') d.style.dash = DASHES.find(q => q[0] === el.value)[1];
      else if (f === 'width') d.style.width = +el.value;
      else if (['leftEnd', 'rightEnd', 'extend', 'stats', 'statsPos'].includes(f)) d.opt[f] = el.value;
      else if (['middle', 'priceLabels', 'timeLabel', 'alwaysStats', 'labels', 'extendLines', 'oneColor'].includes(f)) d.opt[f] = el.checked;
      else if (f === 'trendDash' || f === 'midDash') d.opt[f] = DASHES.find(q => q[0] === el.value)[1];
      else if (['levelFmt', 'labelH', 'labelV', 'degree'].includes(f)) d.opt[f] = el.value;
      else if (f === 'fontSize') d.opt.fontSize = +el.value;
      else if (f === 'fillPrice' || f === 'fillTime') { d.opt[f] = el.value / 100; d.opt[f + 'On'] = true; const b = el.nextElementSibling; if (b) b.textContent = el.value + '%'; }
      else if (el.dataset.gOn != null || el.dataset.gV != null) {
        const key = el.dataset.lk, lv = d.opt[lvKey(key)] ||= lvOf(d, key);
        if (el.dataset.gOn != null) { lv[+el.dataset.gOn].on = el.checked; const row = el.closest('.lvrow'); row?.querySelector('[data-g-v]')?.classList.toggle('off', !el.checked); row?.querySelector('.swatch')?.style.setProperty('--a', el.checked ? 1 : 0.45); }
        else if (el.type === 'text') { if (el.value.trim()) lv[+el.dataset.gV].v = el.value.trim(); }
        else { const v = parseFloat(el.value); if (isFinite(v)) lv[+el.dataset.gV].v = v; }
      } else if (el.dataset.ratio != null) {
        const v = parseFloat(el.value), [p0, p1] = d.points;
        if (isFinite(v) && v > 0 && p1) { const bars = Math.abs(c.tToI(p1.t) - c.tToI(p0.t)); p1.p = p0.p + (p1.p >= p0.p ? 1 : -1) * v * bars; }
      }
      else if (el.type === 'checkbox' && f && !['fillOn'].includes(f) && !f.startsWith('vis')) d.opt[f] = el.checked;
      else if (f === 'fillAlpha') { d.opt.fillAlpha = el.value / 100; d.style.fillOn = true; const b = el.nextElementSibling; if (b) b.textContent = el.value + '%'; }
      else if (f === 'fillOn') d.style.fillOn = el.checked;
      else if (f?.startsWith('visx_')) d.vis = { ...(d.vis || {}), [f.slice(5)]: el.checked };
      else if (f === 'text') d.text = el.value;
      else if (f === 'tsize') d.textStyle = { ...(d.textStyle || {}), size: +el.value };
      else if (f === 'tfont') { d.textStyle = { ...(d.textStyle || {}), font: el.value || undefined }; const fam = FONTS.find(x => x[0] === el.value)?.[2]; const ta = dlg.querySelector('textarea[data-f=text]'); if (ta) ta.style.fontFamily = fam || 'inherit'; el.style.fontFamily = fam || 'inherit'; }
      else if (['valign', 'halign', 'orient'].includes(f)) d.textStyle = { ...(d.textStyle || {}), [f]: el.value };
      else if (el.dataset.lvOn != null || el.dataset.lvV != null || el.dataset.lvDash != null) {
        d.opt.levels ||= clone(defLevels(d));
        if (el.dataset.lvOn != null) d.opt.levels[+el.dataset.lvOn].on = el.checked;
        else if (el.dataset.lvDash != null) d.opt.levels[+el.dataset.lvDash].dash = DASHES.find(q => q[0] === el.value)[1];
        else { const v = parseFloat(el.value); if (isFinite(v)) d.opt.levels[+el.dataset.lvV].v = v; }
      } else if (el.dataset.pp != null) { const v = parseFloat(el.value); if (isFinite(v)) d.points[+el.dataset.pp].p = v; }
      else if (el.dataset.pb != null) { const v = parseInt(el.value, 10); if (isFinite(v)) d.points[+el.dataset.pb].t = c.iToT(v); }
      else if (el.dataset.choff != null) { const v = parseFloat(el.value); if (isFinite(v)) d.points[2].p += v - channelOffset(d); }
      else if (el.dataset.ptick != null) {
        const k = +el.dataset.ptick, v = parseFloat(el.value), tick = 10 ** -c.digits, p0 = d.points[0].p, cur2 = d.points[k].p;
        const side = cur2 !== p0 ? Math.sign(cur2 - p0) : (k === 1 ? 1 : -1) * (d.tool === 'shortpos' ? -1 : 1);
        if (isFinite(v)) d.points[k].p = p0 + side * Math.abs(v) * tick;
      }
      else if (f && el.type === 'number') { const v = parseFloat(el.value); if (isFinite(v)) d.opt[f] = v; }
      else if (f && el.type === 'range') { d.opt[f] = el.value / 100; const b = el.nextElementSibling; if (b) b.textContent = el.value + '%'; }
      else if (f && el.tagName === 'SELECT') d.opt[f] = el.value;
      else if (f && (el.tagName === 'TEXTAREA' || el.type === 'url' || el.type === 'text')) d.opt[f] = el.value;
    });
    if (type === 'change' && tab === 'input' && (el.dataset.pp != null || el.dataset.ptick != null)) renderSettings();
  }
  // alat "Gambar": perkecil gambar (maks 1024px) agar muat di penyimpanan
  function loadImage(file) {
    if (file.size > 2 * 1024 * 1024) { ctx.toast('Ukuran gambar maksimal 2MB'); return; }
    const fr = new FileReader();
    fr.onload = () => {
      const im = new Image();
      im.onload = () => {
        const k = Math.min(1, 1024 / Math.max(im.width, im.height)), cv = document.createElement('canvas');
        cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k);
        cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
        const url = cv.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.85);
        live(d => {
          d.opt ||= {}; d.opt.img = url;
          // sesuaikan tinggi kotak dengan rasio gambar
          const c = ctx.chart(), [a, b] = d.points;
          if (a && b && a.t != null) { const A = c.toPx(a), B = c.toPx(b), w = Math.abs(B.x - A.x) || 160, h = w * cv.height / cv.width; b.p = c.yp(A.y + (B.y >= A.y ? 1 : -1) * h); }
        });
        renderSettings();
      };
      im.src = fr.result;
    };
    fr.readAsDataURL(file);
  }
  // baris visibilitas: centang + angka min + slider ganda + angka maks
  function onVis(el, type) {
    const u = el.dataset.vuOn || el.dataset.vuMin || el.dataset.vuMax || el.dataset.vuLo || el.dataset.vuHi;
    const max = VIS_UNITS.find(x => x[0] === u)[2];
    const rowEl = el.closest('.visrow');
    const q = s => rowEl.querySelector(s);
    live(d => {
      d.vis ||= {};
      const v = visEntry(d.vis, u);
      if (el.dataset.vuOn) v.on = el.checked;
      else {
        const n = Math.max(1, Math.min(max, parseInt(el.value, 10) || 1));
        if (el.dataset.vuMin || el.dataset.vuLo) { v.min = n; if (v.max < n) v.max = n; }
        else { v.max = n; if (v.min > n) v.min = n; }
        if (type === 'change' || el.type === 'range') {
          q('[data-vu-min]').value = v.min; q('[data-vu-max]').value = v.max;
          q('[data-vu-lo]').value = v.min; q('[data-vu-hi]').value = v.max;
          const bar = q('.dual i'); bar.style.left = (v.min - 1) / (max - 1) * 100 + '%'; bar.style.right = 100 - (v.max - 1) / (max - 1) * 100 + '%';
        }
      }
      // simpan semua satuan dalam format baru agar format lama tidak tercampur
      d.vis = { ticks: d.vis.ticks, ranges: d.vis.ranges, ...Object.fromEntries(VIS_UNITS.map(([k]) => [k, k === u ? v : visEntry(d.vis, k)])) };
    });
  }
  function finish(ok) {
    const c = ctx.chart();
    dlg.classList.add('hidden'); closePop();
    if (!cur) return;
    if (!ok) {
      Object.keys(cur).forEach(k => delete cur[k]); Object.assign(cur, orig);
      c.history.pop(); c.invalidate();
    } else c.commit();
    render(c.selected); cur = null;
  }

  return { render, position, openSettings, isOpen: () => !dlg.classList.contains('hidden'), reset: () => { manualPos = null; } };
}
