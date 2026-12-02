// Editor Pine ("Skrip saya"): daftar skrip pribadi, editor kode dengan pewarnaan sintaks,
// kompilasi + uji di chart aktif, simpan lokal (dan ke akun bila mode cloud).
import { INDICATORS, registerScript, unregisterScript, defaultParams } from './indicators.js';
import { compile, run, TEMPLATE, PineError } from './pine.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---- pewarnaan sintaks sederhana
const HL_KW = /^(if|else|for|to|by|in|while|var|varip|type|method|and|or|not|switch|break|continue|true|false|na|int|float|bool|color|string|series|simple|const)$/;
function highlight(code) {
  let out = '';
  const re = /(\/\/[^\n]*)|("(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?)|(#[0-9a-fA-F]{6,8}\b)|(\b\d+\.?\d*(?:[eE][+-]?\d+)?\b)|([A-Za-z_][\w]*(?:\.[A-Za-z_]\w*)*)(\s*\()?|([\s\S])/g;
  let m;
  while ((m = re.exec(code))) {
    if (m[1]) out += `<i class="pc">${esc(m[1])}</i>`;
    else if (m[2]) out += `<i class="ps">${esc(m[2])}</i>`;
    else if (m[3]) out += `<i class="pn">${esc(m[3])}</i>`;
    else if (m[4]) out += `<i class="pn">${esc(m[4])}</i>`;
    else if (m[5]) {
      const w = m[5];
      if (HL_KW.test(w)) out += `<i class="pk">${w}</i>`;
      else if (m[6]) out += `<i class="pf">${w}</i>${esc(m[6])}`;
      else if (/^(open|high|low|close|volume|hl2|hlc3|ohlc4|hlcc4|time|bar_index)$/.test(w) || /^(color|shape|location|plot|hline|size|barstate|syminfo|timeframe|math)\./.test(w)) out += `<i class="pv">${w}</i>`;
      else out += w;
    } else out += esc(m[7]);
  }
  return out + '\n';
}

export function initPineUI(ctx) {
  const { state, save, toast, act, allPanes, uid, owner, cloud } = ctx;
  state.scripts ||= [];
  for (const sc of state.scripts) registerScript(sc);

  const ed = document.getElementById('pineEditor');
  const ta = ed.querySelector('textarea'), pre = ed.querySelector('pre'), gut = ed.querySelector('.pe-gutter');
  const titleBtn = ed.querySelector('[data-pe="title"]'), cons = ed.querySelector('.pe-console');
  let cur = null, dirty = false;

  // ---- sinkron ke akun (Supabase) bila tersedia
  async function pull() {
    const sb = cloud(); if (!sb) return;
    try {
      const { data, error } = await sb.from('user_scripts').select('id,name,code,updated_at');
      if (error) return;
      let changed = false;
      for (const r of data || []) {
        const loc = state.scripts.find(s => s.id === r.id), t = Date.parse(r.updated_at);
        if (!loc) { state.scripts.push({ id: r.id, name: r.name, code: r.code, updated: t }); changed = true; }
        else if (t > (loc.updated || 0)) { Object.assign(loc, { name: r.name, code: r.code, updated: t }); changed = true; }
      }
      // skrip lokal yang belum ada di akun → unggah
      for (const s of state.scripts) if (!(data || []).some(r => r.id === s.id)) push(s);
      if (changed) { for (const s of state.scripts) registerScript(s); save(); refreshCharts(); ctx.onChange?.(); }
    } catch { /* offline */ }
  }
  async function push(s) {
    const sb = cloud(); if (!sb) return;
    try { await sb.from('user_scripts').upsert({ user_id: ctx.userId?.(), id: s.id, name: s.name, code: s.code, updated_at: new Date(s.updated || Date.now()).toISOString() }); } catch { /* */ }
  }
  async function remove(id) {
    const sb = cloud(); if (!sb) return;
    try { await sb.from('user_scripts').delete().eq('id', id); } catch { /* */ }
  }

  function refreshCharts() { for (const p of allPanes()) p.chart?.invalidate(); }

  // ---- editor
  function lineCount() { return ta.value.split('\n').length; }
  function paint() {
    pre.innerHTML = highlight(ta.value);
    const n = lineCount();
    if (gut.childElementCount !== n) gut.innerHTML = Array.from({ length: n }, (_, k) => `<div>${k + 1}</div>`).join('');
    syncScroll();
  }
  function syncScroll() { pre.style.transform = `translate(${-ta.scrollLeft}px, ${-ta.scrollTop}px)`; gut.style.transform = `translateY(${-ta.scrollTop}px)`; }
  function markErr(line) {
    [...gut.children].forEach((d, k) => d.classList.toggle('err', k + 1 === line));
  }
  function setConsole(kind, msg) {
    cons.className = 'pe-console ' + kind; cons.innerHTML = msg;
  }

  function open(id) {
    cur = id ? state.scripts.find(s => s.id === id) : null;
    const code = cur ? cur.code : TEMPLATE(owner());
    ta.value = code; dirty = !cur;
    titleBtn.querySelector('span').textContent = cur ? cur.name : 'Skrip Tanpa Judul';
    ed.classList.remove('hidden');
    paint(); markErr(0);
    setConsole('', cur ? `Ketuk <b>Simpan</b> untuk menerapkan perubahan. ${onChart() ? 'Skrip ini ada di chart.' : ''}` : 'Tulis kode Pine Script, lalu ketuk <b>Tambahkan ke chart</b>.');
    updateAddBtn();
    setTimeout(() => ta.focus(), 50);
  }
  function close() {
    if (dirty && ta.value !== (cur?.code ?? TEMPLATE(owner())) && !confirm('Perubahan belum disimpan. Tutup editor?')) return;
    ed.classList.add('hidden'); ctx.onChange?.();
  }
  const onChart = () => cur && act()?.cfg.studies.some(s => s.type === 'pine_' + cur.id);
  function updateAddBtn() { ed.querySelector('[data-pe="add"]').textContent = onChart() ? 'Perbarui di chart' : 'Tambahkan ke chart'; }

  // kompilasi + uji pada candle chart aktif; kembalikan true bila sukses
  function check(code) {
    try {
      const prog = compile(code);
      const c = act()?.chart?.candles || [];
      let r = null;
      const ch = act()?.chart;
      if (c.length) r = run(prog, c, defaultParamsOf(prog), { tfMs: ch.tfMs, tick: 10 ** -(ch.digits ?? 2), symbol: ch.symbol, broker: ch.broker, fg: ch.theme?.text, bg: ch.cs?.bg || ch.theme?.bg });
      markErr(0);
      const parts = [];
      if (r) { if (r.lines.length) parts.push(`${r.lines.length} plot`); if (r.hist.length) parts.push(`${r.hist.length} histogram`); if (r.levels.length) parts.push(`${r.levels.length} hline`); if (r.bands.length) parts.push(`${r.bands.length} fill`); if (r.marks.length) parts.push(`${r.marks.length} penanda`); if (r.bg) parts.push('bgcolor'); if (r.objs) parts.push(`${r.objs.lines.length + r.objs.boxes.length + r.objs.labels.length} objek`); if (r.tables) parts.push(`${r.tables.length} tabel`); if (r.candles) parts.push('plotcandle'); }
      const warn = r?.warnings?.length ? `<br><span class="w">⚠ ${r.warnings.map(esc).join(', ')}</span>` : '';
      const S = r?.strategy, f2 = v => isFinite(v) ? (+v).toFixed(2) : '—';
      const strat = S ? `<br>📈 Strategi: laba bersih ${f2(S.net)} (${f2(S.netPct)}%), ${S.trades} transaksi, menang ${f2(S.winRate)}%, profit factor ${f2(S.pf)}, drawdown maks ${f2(S.maxDD)}` : '';
      const pend = r?.pending?.length ? `<br><span class="w">⏳ Memuat data ${r.pending.map(esc).join(', ')} — hasil diperbarui otomatis</span>` : '';
      setConsole('ok', `✓ Kompilasi berhasil — “${esc(prog.meta.title)}” (${prog.meta.overlay ? 'di chart utama' : 'pane terpisah'}${parts.length ? ', ' + parts.join(', ') : ''})${prog.params.length ? `, ${prog.params.length} input` : ''}${warn}${strat}${pend}`);
      return prog;
    } catch (e) {
      const line = e instanceof PineError ? e.line : 0;
      markErr(line);
      setConsole('err', `✕ ${line ? `Baris ${line}: ` : ''}${esc(e.message)}`);
      if (line) scrollToLine(line);
      return null;
    }
  }
  const defaultParamsOf = prog => Object.fromEntries(prog.params.map(p => [p.key, p.def]));
  function scrollToLine(line) {
    const lh = parseFloat(getComputedStyle(ta).lineHeight) || 20;
    const y = (line - 1) * lh;
    if (y < ta.scrollTop || y > ta.scrollTop + ta.clientHeight - lh * 2) { ta.scrollTop = Math.max(0, y - ta.clientHeight / 3); syncScroll(); }
  }

  function doSave(silent) {
    const code = ta.value;
    const prog = check(code);
    const title = prog?.meta.title;
    if (!cur) {
      let name = titleBtn.querySelector('span').textContent;
      if (name === 'Skrip Tanpa Judul' && title) name = title;
      cur = { id: uid(), name, code, updated: Date.now() };
      state.scripts.push(cur);
    } else Object.assign(cur, { code, updated: Date.now() });
    titleBtn.querySelector('span').textContent = cur.name;
    registerScript(cur); save(); push(cur); dirty = false;
    refreshCharts();
    if (!silent) toast(prog ? 'Skrip disimpan' : 'Skrip disimpan (masih ada error)');
    return prog;
  }
  function addToChart() {
    const prog = doSave(true); if (!prog) return toast('Perbaiki error dulu');
    const p = act(), type = 'pine_' + cur.id;
    if (!p.cfg.studies.some(s => s.type === type)) {
      p.cfg.studies.push({ id: uid(), type, params: defaultParams(type) });
      save(); toast(`${cur.name} ditambahkan ke chart`);
    } else {
      // input baru / yang dihapus disesuaikan, nilai lama dipertahankan
      for (const s of p.cfg.studies) if (s.type === type) s.params = { ...defaultParams(type), ...Object.fromEntries(Object.entries(s.params).filter(([k]) => INDICATORS[type].params.some(q => q.key === k))) };
      save(); toast('Chart diperbarui');
    }
    p.chart.invalidate(); updateAddBtn();
  }
  function rename() {
    const nm = prompt('Nama skrip:', titleBtn.querySelector('span').textContent);
    if (!nm || !nm.trim()) return;
    titleBtn.querySelector('span').textContent = nm.trim();
    if (cur) { cur.name = nm.trim(); cur.updated = Date.now(); registerScript(cur); save(); push(cur); refreshCharts(); }
  }
  function del(id) {
    const s = state.scripts.find(x => x.id === id); if (!s) return false;
    if (!confirm(`Hapus skrip "${s.name}"? Indikator ini juga dihapus dari semua chart.`)) return false;
    state.scripts = state.scripts.filter(x => x !== s);
    // hapus di tempat (array yang sama dipakai chart)
    for (const p of state.panes) { const L = p.studies || []; for (let k = L.length - 1; k >= 0; k--) if (L[k].type === 'pine_' + id) L.splice(k, 1); }
    unregisterScript(id); save(); remove(id); refreshCharts();
    return true;
  }

  ed.addEventListener('click', e => {
    const a = e.target.closest('[data-pe]')?.dataset.pe; if (!a) return;
    if (a === 'close') close();
    if (a === 'save') doSave();
    if (a === 'add') addToChart();
    if (a === 'title') ctx.popMenu(titleBtn, `<button class="mi" data-v="rename">Ubah nama…</button><button class="mi" data-v="new">Skrip baru</button><button class="mi" data-v="tpl">Contoh: RSI dengan zona</button><button class="mi" data-v="tpl2">Contoh: MA cross + sinyal</button>${cur ? '<button class="mi danger" data-v="del">Hapus skrip</button>' : ''}`, v => {
      if (v === 'rename') rename();
      if (v === 'new') { if (!dirty || confirm('Buang perubahan yang belum disimpan?')) open(null); }
      if (v === 'tpl' || v === 'tpl2') { ta.value = EXAMPLES[v]; dirty = true; paint(); check(ta.value); }
      if (v === 'del' && cur && del(cur.id)) { dirty = false; ed.classList.add('hidden'); ctx.onChange?.(); }
    });
    if (a === 'help') setConsole('', HELP);
  });
  ta.addEventListener('input', () => { dirty = true; paint(); });
  ta.addEventListener('scroll', syncScroll);
  ta.addEventListener('keydown', e => {
    if (e.key === 'Tab') { e.preventDefault(); insert('    '); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const s = ta.selectionStart, ls = ta.value.lastIndexOf('\n', s - 1) + 1, line = ta.value.slice(ls, s);
      let ind = line.match(/^ */)[0];
      if (/(=>\s*|^\s*(if|else|for|while|switch)\b.*)$/.test(line.replace(/\/\/.*$/, '').trimEnd() || ' ') && !/^\s*$/.test(line)) ind += '    ';
      insert('\n' + ind);
    } else if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); doSave(); }
  });
  function insert(txt) {
    const s = ta.selectionStart, en = ta.selectionEnd;
    ta.setRangeText(txt, s, en, 'end'); dirty = true; paint();
  }
  // tombol bantu ketik untuk HP
  ed.querySelector('.pe-keys').addEventListener('click', e => {
    const k = e.target.closest('[data-k]')?.dataset.k; if (!k) return;
    e.preventDefault(); ta.focus();
    if (k === 'tab') insert('    ');
    else if (k === '()' || k === '[]' || k === '""') { const s = ta.selectionStart; insert(k); ta.setSelectionRange(s + 1, s + 1); }
    else insert(k);
  });
  ed.querySelector('.pe-keys').addEventListener('pointerdown', e => e.preventDefault());

  return {
    open, del, pull,
    list: () => state.scripts,
    isOnChart: id => act()?.cfg.studies.some(s => s.type === 'pine_' + id),
  };
}

const EXAMPLES = {
  tpl: `//@version=6
indicator("RSI dengan zona", "RSI+", overlay=false)
len = input.int(14, "Panjang", minval=1)
src = input.source(close, "Sumber")
atas = input.int(70, "Overbought")
bawah = input.int(30, "Oversold")

r = ta.rsi(src, len)
warna = r > atas ? color.red : r < bawah ? color.green : color.purple
plot(r, "RSI", color=warna, linewidth=2)
h1 = hline(atas, "Atas", color=color.red)
h2 = hline(bawah, "Bawah", color=color.green)
fill(h1, h2, color=color.new(color.purple, 92))
bgcolor(r > atas ? color.new(color.red, 88) : r < bawah ? color.new(color.green, 88) : na)
`,
  tpl2: `//@version=6
indicator("MA Cross + sinyal", "MA X", overlay=true)
cepat = input.int(9, "MA cepat")
lambat = input.int(21, "MA lambat")

f = ta.ema(close, cepat)
s = ta.sma(close, lambat)
p1 = plot(f, "Cepat", color=color.blue, linewidth=2)
p2 = plot(s, "Lambat", color=color.orange, linewidth=2)
fill(p1, p2, color = f > s ? color.new(color.green, 85) : color.new(color.red, 85))

beli = ta.crossover(f, s)
jual = ta.crossunder(f, s)
plotshape(beli, "Beli", style=shape.triangleup, location=location.belowbar, color=color.green, text="Beli")
plotshape(jual, "Jual", style=shape.triangledown, location=location.abovebar, color=color.red, text="Jual")
`,
};

const HELP = `<b>Yang didukung</b> (subset Pine Script v5/v6):<br>
indicator(), input.* (otomatis jadi pengaturan), var, :=, if / else, for, for…in, while, switch, fungsi &amp; <code>method</code> sendiri, <code>type</code> (UDT) + <code>.new()</code>, tuple, riwayat <code>close[1]</code>,
array.*, line / box / label (+ setter), time() + sesi, timeframe.change, math.*, ta.* (sma, ema, rsi, macd, bb, atr, pivothigh/low, supertrend, …), color.*, str.*,
plot, hline, fill, bgcolor, plotshape, plotchar, plotarrow, plotcandle, plotbar, barcolor.<br>
<b>Juga:</b> strategy() + strategy.entry/order/exit/close/cancel (backtest, ringkasan di chart), request.security / security_lower_tf (timeframe lain &amp; simbol lain),
table, map, matrix, linefill, polyline, chart.point, enum + input.enum, sintaks v4 (study, security, rsi(), tickerid …).<br>
<b>Belum didukung:</b> import library, request.financial/economic/dividends, ticker.renko/kagi.`;
