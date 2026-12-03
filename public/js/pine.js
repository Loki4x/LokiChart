// Penerjemah Pine Script (subset v5/v6) untuk indikator buatan sendiri.
// Mendukung: indicator()/study(), input.*, var/varip, :=, += -= *= /=, if/else, for..to..by, for..in, while, switch,
// ternary, fungsi & method buatan sendiri (=>), type (UDT) + .new(), field obj.x / obj.x := v, tuple [a, b] = f(),
// riwayat x[n], beberapa perintah dalam satu baris (a := 1, b := 2), array.*, line/box/label (dengan setter),
// time() + sesi, timeframe.change, na/nz, math.*, ta.*, color.*, str.*, plot, hline, fill, bgcolor, plotshape, plotchar.
// Hasil kompilasi dipakai sebagai indikator biasa (lihat indicators.js: lines/hist/levels/bands/marks/bg/objs).

// ---------------------------------------------------------------- Lexer
const KW = new Set(['if', 'else', 'for', 'to', 'by', 'while', 'var', 'varip', 'and', 'or', 'not', 'true', 'false', 'switch', 'break', 'continue', 'in', 'import', 'export', 'method', 'type', 'enum']);

export class PineError extends Error {
  constructor(msg, line) { super(msg); this.line = line; }
}

function lex(src) {
  const toks = [], lines = src.replace(/\r/g, '').split('\n');
  const indents = [0];
  let depth = 0; // ( [ — baris baru diabaikan di dalam kurung
  for (let ln = 0; ln < lines.length; ln++) {
    const raw = lines[ln].replace(/\t/g, '    ');
    const lineNo = ln + 1;
    const code = stripComment(raw);
    if (!code.trim()) continue;
    const ind = code.match(/^ */)[0].length;
    if (depth === 0) {
      const last = toks[toks.length - 1];
      const prevOp = last && last.t === 'op' && /^(\+|-|\*|\/|%|==|!=|<=|>=|<|>|and|or|\?|:|=|:=|,)$/.test(last.v);
      const top = indents[indents.length - 1];
      // baris lanjutan: baris sebelumnya diakhiri operator, atau indentasi bukan kelipatan 4 dari blok saat ini
      if (toks.length && last.t !== 'nl' && (prevOp || (ind > top && (ind - top) % 4 !== 0))) {
        /* lanjutan */
      } else {
        if (toks.length && last.t !== 'nl') toks.push({ t: 'nl', line: lineNo - 1 });
        if (ind > top) { indents.push(ind); toks.push({ t: 'indent', line: lineNo }); }
        while (ind < indents[indents.length - 1]) { indents.pop(); toks.push({ t: 'dedent', line: lineNo }); }
        if (ind !== indents[indents.length - 1]) throw new PineError('Indentasi tidak konsisten', lineNo);
      }
    }
    let i = ind;
    while (i < code.length) {
      const c = code[i];
      if (c === ' ') { i++; continue; }
      const rest = code.slice(i);
      let m;
      if (c === '.' && /[A-Za-z_]/.test(code[i + 1] || '')) { toks.push({ t: 'op', v: '.', line: lineNo }); i++; continue; }
      if ((m = rest.match(/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?/))) { toks.push({ t: 'color', v: m[0], line: lineNo }); i += m[0].length; continue; }
      if ((m = rest.match(/^(\d+\.?\d*([eE][+-]?\d+)?|\.\d+([eE][+-]?\d+)?)/))) { toks.push({ t: 'num', v: parseFloat(m[0]), line: lineNo }); i += m[0].length; continue; }
      if (c === '"' || c === "'") {
        let j = i + 1, s = '';
        while (j < code.length && code[j] !== c) { if (code[j] === '\\' && j + 1 < code.length) { j++; s += code[j] === 'n' ? '\n' : code[j] === 't' ? '\t' : code[j]; } else s += code[j]; j++; }
        if (j >= code.length) throw new PineError('String tidak ditutup', lineNo);
        toks.push({ t: 'str', v: s, line: lineNo }); i = j + 1; continue;
      }
      if ((m = rest.match(/^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*/))) {
        const w = m[0];
        if (w === 'and' || w === 'or' || w === 'not') toks.push({ t: 'op', v: w, line: lineNo });
        else if (KW.has(w)) toks.push({ t: 'kw', v: w, line: lineNo });
        else toks.push({ t: 'id', v: w, line: lineNo });
        i += w.length; continue;
      }
      if ((m = rest.match(/^(:=|=>|==|!=|<=|>=|\+=|-=|\*=|\/=|%=|[+\-*/%<>=?:,()[\]])/))) {
        const v = m[0];
        if (v === '(' || v === '[') depth++;
        if (v === ')' || v === ']') depth = Math.max(0, depth - 1);
        toks.push({ t: 'op', v, line: lineNo }); i += v.length; continue;
      }
      throw new PineError(`Karakter tidak dikenal "${c}"`, lineNo);
    }
  }
  if (toks.length && toks[toks.length - 1].t !== 'nl') toks.push({ t: 'nl', line: lines.length });
  while (indents.length > 1) { indents.pop(); toks.push({ t: 'dedent', line: lines.length }); }
  toks.push({ t: 'eof', line: lines.length });
  return toks;
}
function stripComment(s) {
  let q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") q = c;
    else if (c === '/' && s[i + 1] === '/') return s.slice(0, i);
  }
  return s;
}

// ---------------------------------------------------------------- Parser
let NID = 0;
function parse(toks) {
  let p = 0;
  const peek = (o = 0) => toks[p + o] || toks[toks.length - 1];
  const isOp = (k, v) => k && k.t === 'op' && k.v === v;
  const at = (t, v) => { const k = toks[p]; return k.t === t && (v === undefined || k.v === v); };
  const eat = (t, v) => { if (!at(t, v)) { const k = toks[p]; throw new PineError(`Diharapkan ${v || t}, ditemukan ${k.v ?? k.t}`, k.line); } return toks[p++]; };
  const opt = (t, v) => at(t, v) ? toks[p++] : null;
  const node = (k, line, o) => ({ k, line, id: ++NID, ...o });
  const skipNl = () => { while (at('nl')) p++; };

  // generic <T, U<V>> mulai di p (menunjuk '<'); kembalikan posisi sesudah '>' atau -1
  function genericEnd(q) {
    if (!isOp(toks[q], '<')) return -1;
    let d = 0;
    for (; q < toks.length; q++) {
      const k = toks[q];
      if (isOp(k, '<')) d++;
      else if (isOp(k, '>')) { d--; if (d === 0) return q + 1; }
      else if (k.t !== 'id' && !isOp(k, ',')) return -1;
    }
    return -1;
  }
  // awalan tipe: "Tipe nama" / "Tipe<..> nama"; kembalikan nama tipe bila dikonsumsi
  function skipType() {
    const t = toks[p];
    if (t.t !== 'id') return null;
    let q = p + 1;
    const g = genericEnd(q); if (g > 0) q = g;
    if (toks[q] && toks[q].t === 'op' && toks[q].v === '[' && toks[q + 1] && toks[q + 1].t === 'op' && toks[q + 1].v === ']') q += 2; // int[] a
    if (toks[q] && toks[q].t === 'id') { p = q; return t.v; }
    return null;
  }
  function skipTypes() { let ty = null, x; while ((x = skipType())) ty = x; return ty; }

  function stmtList() { const out = [stmt()]; while (opt('op', ',')) out.push(stmt()); return out; }
  function block() {
    skipNl(); eat('indent');
    const body = [];
    while (!at('dedent') && !at('eof')) { body.push(...stmtList()); skipNl(); }
    opt('dedent');
    return body;
  }
  function blockOrExpr() { return at('nl') ? block() : stmtList(); }

  function fnDef(isMethod) {
    const t = peek();
    const name = eat('id').v; eat('op', '(');
    const params = [];
    while (!at('op', ')')) {
      const ty = skipTypes();
      const pn = eat('id').v; let def = null;
      if (opt('op', '=')) def = expr();
      params.push({ n: pn, def, ty });
      if (!opt('op', ',')) break;
    }
    eat('op', ')'); eat('op', '=>');
    return node('fn', t.line, { name, params, body: blockOrExpr(), isMethod });
  }

  function stmt() {
    const t = peek();
    if (t.t === 'kw' && t.v === 'export') { p++; return stmt(); }
    if (t.t === 'kw' && t.v === 'import') throw new PineError('"import" library belum didukung — salin isi fungsi library yang dipakai langsung ke skrip ini', t.line);
    if (t.t === 'kw' && t.v === 'type') {
      p++; const name = eat('id').v; skipNl(); eat('indent');
      const fields = [];
      while (!at('dedent') && !at('eof')) {
        skipTypes(); const fn = eat('id').v; const def = opt('op', '=') ? expr() : null;
        fields.push({ n: fn, def }); skipNl();
      }
      opt('dedent');
      return node('type', t.line, { name, fields });
    }
    if (t.t === 'kw' && t.v === 'method') { p++; return fnDef(true); }
    if (t.t === 'kw' && t.v === 'enum') {
      p++; const name = eat('id').v; skipNl(); eat('indent');
      const fields = [];
      while (!at('dedent') && !at('eof')) { const fn = eat('id').v; const title = opt('op', '=') ? eat('str').v : fn; fields.push({ n: fn, title }); skipNl(); }
      opt('dedent');
      return node('enum', t.line, { name, fields });
    }
    if (t.t === 'kw' && t.v === 'if') return ifStmt();
    if (t.t === 'kw' && t.v === 'for') {
      p++;
      if (opt('op', '[')) {
        const a = eat('id').v; eat('op', ','); const b = eat('id').v; eat('op', ']'); eat('kw', 'in');
        const arr = expr(); return node('forin', t.line, { v1: a, v2: b, arr, body: block() });
      }
      const v = eat('id').v;
      if (opt('kw', 'in')) { const arr = expr(); return node('forin', t.line, { v2: v, arr, body: block() }); }
      eat('op', '='); const a = expr(); eat('kw', 'to'); const b = expr();
      const by = opt('kw', 'by') ? expr() : null;
      return node('for', t.line, { v, a, b, by, body: block() });
    }
    if (t.t === 'kw' && t.v === 'while') { p++; const c = expr(); return node('while', t.line, { c, body: block() }); }
    if (t.t === 'kw' && (t.v === 'break' || t.v === 'continue')) { p++; return node(t.v, t.line); }
    // fungsi buatan sendiri: nama(a, b) =>
    if (t.t === 'id' && isOp(peek(1), '(') && isFuncDef()) return fnDef(false);
    // deklarasi: [var] [tipe] nama = expr
    const save = p; let isVar = null;
    if (t.t === 'kw' && (t.v === 'var' || t.v === 'varip')) { isVar = t.v; p++; }
    const ty = skipTypes();
    if (at('id') && isOp(peek(1), '=')) {
      const n = eat('id').v; eat('op', '=');
      return node('decl', t.line, { n, isVar, e: valueExpr() });
    }
    if (isVar || ty) throw new PineError('Deklarasi variabel tidak valid', t.line);
    p = save;
    // tuple: [a, b] = f()
    if (at('op', '[') && isTupleDecl()) {
      eat('op', '['); const ns = [];
      while (!at('op', ']')) { ns.push(eat('id').v); if (!opt('op', ',')) break; }
      eat('op', ']'); eat('op', '=');
      return node('tdecl', t.line, { ns, e: valueExpr() });
    }
    // penugasan ulang (termasuk field: obj.x := v)
    if (at('id') && peek(1).t === 'op' && /^(:=|\+=|-=|\*=|\/=|%=)$/.test(peek(1).v)) {
      const n = eat('id').v, op = eat('op').v;
      return node('assign', t.line, { n, op, e: valueExpr() });
    }
    return node('expr', t.line, { e: valueExpr() });
  }
  function isFuncDef() {
    let q = p + 2, d = 1;
    while (toks[q] && d > 0) { if (isOp(toks[q], '(')) d++; else if (isOp(toks[q], ')')) d--; q++; }
    return isOp(toks[q], '=>');
  }
  function isTupleDecl() {
    let q = p + 1;
    while (toks[q] && !isOp(toks[q], ']')) { if (toks[q].t === 'nl') return false; q++; }
    return isOp(toks[q + 1], '=');
  }
  function valueExpr() {
    if (at('kw', 'if')) return ifStmt();
    if (at('kw', 'switch')) return switchExpr();
    return expr();
  }
  function ifStmt() {
    const t = eat('kw', 'if'); const c = expr();
    const body = block(); let els = null;
    let q = p; while (toks[q] && toks[q].t === 'nl') q++;
    if (toks[q] && toks[q].t === 'kw' && toks[q].v === 'else') p = q;
    if (opt('kw', 'else')) els = at('kw', 'if') ? [ifStmt()] : block();
    return node('if', t.line, { c, body, els });
  }
  function switchExpr() {
    const t = eat('kw', 'switch');
    const subj = at('nl') ? null : expr();
    skipNl(); eat('indent');
    const cases = [];
    while (!at('dedent') && !at('eof')) {
      let cond = null;
      if (!at('op', '=>')) cond = expr();
      eat('op', '=>');
      cases.push({ cond, body: blockOrExpr() });
      skipNl();
    }
    opt('dedent');
    return node('switch', t.line, { subj, cases });
  }

  function expr() { return ternary(); }
  function ternary() {
    const c = orE();
    if (at('op', '?')) { const t = eat('op', '?'); const a = ternary(); eat('op', ':'); const b = ternary(); return node('tern', t.line, { c, a, b }); }
    return c;
  }
  const bin = (next, ops) => () => {
    let l = next();
    while (at('op') && ops.includes(peek().v)) { const t = toks[p++]; l = node('bin', t.line, { op: t.v, l, r: next() }); }
    return l;
  };
  const unary = () => {
    if (at('op', 'not')) { const t = toks[p++]; return node('un', t.line, { op: 'not', e: unary() }); }
    if (at('op', '-') || at('op', '+')) { const t = toks[p++]; return node('un', t.line, { op: t.v, e: unary() }); }
    return postfix();
  };
  const mul = bin(unary, ['*', '/', '%']);
  const add = bin(mul, ['+', '-']);
  const cmp = bin(add, ['<', '>', '<=', '>=']);
  const eq = bin(cmp, ['==', '!=']);
  const andE = bin(eq, ['and']);
  const orE = bin(andE, ['or']);
  function args() {
    eat('op', '('); const list = [], named = {};
    while (!at('op', ')')) {
      if ((at('id') || at('kw', 'type')) && isOp(peek(1), '=')) { const k = toks[p++].v; eat('op', '='); named[k] = expr(); }
      else list.push(expr());
      if (!opt('op', ',')) break;
    }
    eat('op', ')');
    return { args: list, named };
  }
  function postfix() {
    let e = primary();
    for (;;) {
      if (at('op', '(') && e.k === 'id') { const t = peek(); e = node('call', t.line, { f: e.v, ...args() }); }
      else if (at('op', '[')) { const t = eat('op', '['); const i = expr(); eat('op', ']'); e = node('idx', t.line, { e, i }); }
      else if (at('op', '.')) {
        const t = eat('op', '.'); const path = eat('id').v;
        if (at('op', '(')) e = node('mcall', t.line, { recv: e, path, ...args() });
        else e = node('field', t.line, { e, path });
      } else break;
    }
    return e;
  }
  function primary() {
    const t = peek();
    if (t.t === 'num') { p++; return node('lit', t.line, { v: t.v }); }
    if (t.t === 'str') { p++; return node('lit', t.line, { v: t.v }); }
    if (t.t === 'color') { p++; return node('lit', t.line, { v: hexColor(t.v) }); }
    if (t.t === 'kw' && (t.v === 'true' || t.v === 'false')) { p++; return node('lit', t.line, { v: t.v === 'true' }); }
    if (t.t === 'id') {
      p++;
      const g = genericEnd(p); if (g > 0 && isOp(toks[g], '(')) p = g; // array.new<OB>(…)
      return node('id', t.line, { v: t.v });
    }
    if (t.t === 'op' && t.v === '(') { p++; const e = expr(); eat('op', ')'); return e; }
    if (t.t === 'op' && t.v === '[') {
      p++; const items = [];
      while (!at('op', ']')) { items.push(expr()); if (!opt('op', ',')) break; }
      eat('op', ']'); return node('tuple', t.line, { items });
    }
    if (t.t === 'kw' && t.v === 'if') return ifStmt();
    if (t.t === 'kw' && t.v === 'switch') return switchExpr();
    throw new PineError(`Ekspresi tidak valid di "${t.v ?? t.t}"`, t.line);
  }

  const body = [];
  skipNl();
  while (!at('eof')) {
    if (at('dedent') || at('indent')) throw new PineError('Indentasi tidak terduga', peek().line);
    body.push(...stmtList()); skipNl();
  }
  return body;
}

// ---------------------------------------------------------------- Warna
function hexColor(h) {
  const n = h.slice(1);
  const r = parseInt(n.slice(0, 2), 16), g = parseInt(n.slice(2, 4), 16), b = parseInt(n.slice(4, 6), 16);
  const a = n.length === 8 ? parseInt(n.slice(6, 8), 16) / 255 : 1;
  return { r, g, b, a };
}
const C = (hex, t = 0) => ({ ...hexColor(hex), a: 1 - t / 100 });
const COLORS = {
  red: '#F23645', green: '#089981', blue: '#2962FF', orange: '#FF9800', yellow: '#FFEB3B', purple: '#9C27B0', teal: '#089981', aqua: '#00BCD4',
  lime: '#00E676', gray: '#787B86', silver: '#B2B5BE', white: '#FFFFFF', black: '#363A45', navy: '#311B92', fuchsia: '#E040FB', maroon: '#880E4F', olive: '#808000',
};
export const isColor = v => v && typeof v === 'object' && 'r' in v && 'a' in v;
export const cssColor = c => isColor(c) ? `rgba(${c.r},${c.g},${c.b},${+Math.max(0, Math.min(1, c.a)).toFixed(3)})` : (typeof c === 'string' ? c : null);
const visible = c => isColor(c) && c.a > 0.001;

// ---------------------------------------------------------------- Waktu & sesi
const DAY = 864e5;
const fmtCache = new Map(), offCache = new Map();
function tzOffset(tz, t) { // menit, waktu lokal = UTC + offset
  if (!tz || /^(UTC|GMT|Etc\/UTC)$/i.test(tz)) return 0;
  const m = /^(?:UTC|GMT)\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?$/i.exec(tz);
  if (m) return (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + +(m[3] || 0));
  const key = tz + '|' + Math.floor(t / 36e5);
  if (offCache.has(key)) return offCache.get(key);
  let off = 0;
  try {
    let f = fmtCache.get(tz);
    if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }); fmtCache.set(tz, f); }
    const P = Object.fromEntries(f.formatToParts(new Date(t)).map(x => [x.type, x.value]));
    off = Math.round((Date.UTC(+P.year, +P.month - 1, +P.day, +P.hour % 24, +P.minute) - Math.floor(t / 6e4) * 6e4) / 6e4);
  } catch { off = 0; }
  if (offCache.size > 5000) offCache.clear();
  offCache.set(key, off);
  return off;
}
const localDate = (t, tz) => new Date(t + tzOffset(tz, t) * 6e4); // pakai getUTC*
function inSession(t, sess, tz) {
  const [ranges, days] = String(sess).split(':');
  const d = localDate(t, tz), lm = d.getUTCHours() * 60 + d.getUTCMinutes();
  if (days && !days.includes(String(d.getUTCDay() + 1))) return false;
  for (const r of ranges.split(',')) {
    const m = /^(\d{2})(\d{2})-(\d{2})(\d{2})$/.exec(r.trim()); if (!m) continue;
    const s = +m[1] * 60 + +m[2], e = +m[3] * 60 + +m[4];
    if (e > s ? lm >= s && lm < e : lm >= s || lm < e) return true;
  }
  return false;
}
// kunci periode untuk timeframe ('D', 'W', 'M', '60', '1D', '4H' …)
function periodKey(t, tf, tz) {
  const s = String(tf || '').toUpperCase();
  const m = /^(\d*)([SDWMH]?)$/.exec(s); if (!m) return Math.floor(t / DAY);
  const n = +(m[1] || 1), u = m[2];
  const lt = t + tzOffset(tz, t) * 6e4;
  if (u === 'D') return Math.floor(lt / DAY / n);
  if (u === 'W') return Math.floor((lt + 3 * DAY) / (7 * DAY) / n);
  if (u === 'M') { const d = new Date(lt); return Math.floor((d.getUTCFullYear() * 12 + d.getUTCMonth()) / n); }
  if (u === 'H') return Math.floor(lt / 36e5 / n);
  if (u === 'S') return Math.floor(lt / 1e3 / n);
  return Math.floor(lt / 6e4 / n);
}
function periodStart(t, tf, tz) {
  const s = String(tf || '').toUpperCase(), off = tzOffset(tz, t) * 6e4, lt = t + off;
  const m = /^(\d*)([SDWMH]?)$/.exec(s); const n = +(m?.[1] || 1), u = m?.[2] || '';
  let st;
  if (u === 'D') st = Math.floor(lt / (DAY * n)) * DAY * n;
  else if (u === 'W') st = Math.floor((lt + 3 * DAY) / (7 * DAY)) * 7 * DAY - 3 * DAY;
  else if (u === 'M') { const d = new Date(lt); st = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); }
  else if (u === 'H') st = Math.floor(lt / (36e5 * n)) * 36e5 * n;
  else st = Math.floor(lt / (6e4 * n)) * 6e4 * n;
  return st - off;
}

// ---------------------------------------------------------------- Runtime
const na = v => v == null || (typeof v === 'number' && !isFinite(v));
const num = v => na(v) || typeof v === 'object' ? NaN : +v;
const SRC_NAMES = ['open', 'high', 'low', 'close', 'hl2', 'hlc3', 'ohlc4', 'hlcc4', 'volume'];
const isInputFn = f => f === 'input' || f.startsWith('input.');
// nama konstanta yang cukup dikembalikan sebagai teks (mis. currency.USD → "USD")
const CONST_NS = new Set(['currency', 'session', 'barmerge', 'scale', 'adjustment', 'alert', 'position', 'font', 'text', 'extend', 'xloc', 'yloc', 'order', 'shape', 'size',
  'location', 'display', 'format', 'plot', 'hline', 'label', 'line', 'dayofweek', 'backadjustment', 'settlement_as_close', 'splits', 'dividends', 'earnings', 'box', 'table', 'linefill', 'polyline', 'line_style']);
// Pine v3/v4: variabel tanpa namespace
const NS_FN = /^(array|map|matrix|line|box|label|table|str|math|ta|color|request|input|strategy|chart|polyline|linefill|ticker|timeframe|runtime|log|plot|hline|shape|location|size|position|text|xloc|yloc|extend|display|barmerge|order|currency|session|font|format|scale|alert|barstate|syminfo|dayofweek)$/;
const V4VARS = { vwap: 'ta.vwap', obv: 'ta.obv', accdist: 'ta.accdist', pvt: 'ta.pvt', wad: 'ta.wad', iii: 'ta.iii', nvi: 'ta.nvi', pvi: 'ta.pvi', wvad: 'ta.wvad', tr: 'ta.tr' };
// Pine v3/v4: fungsi tanpa namespace → nama v5
const V4ALIAS = {};
for (const f of ['sma', 'ema', 'rma', 'wma', 'vwma', 'hma', 'swma', 'alma', 'rsi', 'macd', 'bb', 'bbw', 'atr', 'stdev', 'variance', 'dev', 'highest', 'lowest', 'highestbars', 'lowestbars',
  'change', 'mom', 'roc', 'cci', 'mfi', 'cmo', 'tsi', 'wpr', 'stoch', 'dmi', 'supertrend', 'linreg', 'crossover', 'crossunder', 'cross', 'cum', 'valuewhen', 'barssince', 'pivothigh', 'pivotlow',
  'rising', 'falling', 'sar', 'percentrank', 'correlation', 'median', 'mode', 'range', 'kc', 'kcw', 'cog', 'percentile_linear_interpolation', 'percentile_nearest_rank']) V4ALIAS[f] = 'ta.' + f;
for (const f of ['abs', 'max', 'min', 'avg', 'round', 'floor', 'ceil', 'sqrt', 'log', 'log10', 'pow', 'exp', 'sign', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sum', 'todegrees', 'toradians']) V4ALIAS[f] = 'math.' + f;
Object.assign(V4ALIAS, { tostring: 'str.tostring', tonumber: 'str.tonumber', security: 'request.security', study: 'indicator', 'ta.sum': 'math.sum', vwap: 'ta.vwap', tr: 'ta.tr', heikinashi: 'ticker.heikinashi', tickerid: 'ticker.new' });

class Break { }
class Continue { }

// Analisis statis: meta indicator() & daftar input
function scanMeta(ast, enums = {}) {
  const meta = { title: 'Skrip saya', short: '', overlay: false, inputs: [], strategy: false, max: {} };
  const constVal = e => {
    if (!e) return undefined;
    if (e.k === 'lit') return e.v;
    if (e.k === 'un' && e.op === '-' && e.e.k === 'lit') return -e.e.v;
    if (e.k === 'id' && SRC_NAMES.includes(e.v)) return e.v;
    if (e.k === 'id' && e.v.startsWith('color.') && COLORS[e.v.slice(6)]) return C(COLORS[e.v.slice(6)]);
    if (e.k === 'id' && e.v.startsWith('input.')) return e.v; // v4: type=input.integer
    if (e.k === 'id' && e.v.startsWith('strategy.')) return e.v;
    if (e.k === 'id' && e.v.includes('.') && enums[e.v.split('.')[0]]) { const [en, f] = e.v.split('.'); return { enumName: en, n: f }; }
    if (e.k === 'id' && /^(red|green|blue|orange|yellow|purple|teal|aqua|lime|gray|silver|white|black|navy|fuchsia|maroon|olive)$/.test(e.v)) return C(COLORS[e.v]);
    if (e.k === 'call' && e.f === 'color.new') { const c = constVal(e.args[0]), t = constVal(e.args[1]); return isColor(c) && typeof t === 'number' ? { ...c, a: 1 - t / 100 } : undefined; }
    if (e.k === 'call' && e.f === 'color.rgb') { const v = e.args.map(constVal); return v.slice(0, 3).every(x => typeof x === 'number') ? { r: v[0], g: v[1], b: v[2], a: 1 - (v[3] ?? 0) / 100 } : undefined; }
    if (e.k === 'tuple') return e.items.map(constVal);
    if (e.k === 'id' && Object.hasOwn(consts, e.v)) return consts[e.v];
    return undefined;
  };
  // konstanta tingkat atas (mis. "var default_transparency = 60") yang tidak pernah diubah
  const consts = {}, reassigned = new Set();
  const scanAssign = n => { if (!n || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach(scanAssign); if (n.k === 'assign' && typeof n.n === 'string') reassigned.add(n.n); for (const k in n) if (k !== 'k') scanAssign(n[k]); };
  scanAssign(ast);
  for (const st of ast) if (st.k === 'decl' && typeof st.n === 'string' && st.e && !reassigned.has(st.n) && !(st.e.k === 'call' && isInputFn(st.e.f))) { const v = constVal(st.e); if (v !== undefined) consts[st.n] = v; }
  const visit = n => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(visit);
    if (n.k === 'decl' && n.e?.k === 'call' && isInputFn(n.e.f)) n.e._var = n.n;
    if (n.k === 'call') {
      if (n.f === 'indicator' || n.f === 'study' || n.f === 'strategy' || n.f === 'library') {
        meta.title = constVal(n.args[0] ?? n.named.title) ?? meta.title;
        meta.short = constVal(n.args[1] ?? n.named.shorttitle) ?? '';
        meta.overlay = !!(constVal(n.args[2] ?? n.named.overlay) ?? false);
        meta.strategy = n.f === 'strategy';
        for (const k of ['lines', 'labels', 'boxes', 'polylines']) { const v = constVal(n.named[`max_${k}_count`]); if (typeof v === 'number') meta.max[k] = v; }
        if (n.named.timeframe) meta.mtf = true;
        if (meta.strategy) for (const k of ['initial_capital', 'default_qty_type', 'default_qty_value', 'pyramiding', 'process_orders_on_close', 'commission_type', 'commission_value', 'currency']) { const v = constVal(n.named[k]); if (v !== undefined) meta[k] = v; }
      }
      if (isInputFn(n.f)) {
        let kind = n.f === 'input' ? 'auto' : n.f.slice(6);
        const vtype = constVal(n.named.type);
        if (kind === 'auto' && typeof vtype === 'string') kind = { 'input.integer': 'int', 'input.float': 'float', 'input.bool': 'bool', 'input.source': 'source', 'input.color': 'color', 'input.string': 'string', 'input.session': 'session', 'input.resolution': 'timeframe' }[vtype] || 'auto';
        const def = constVal(n.args[0] ?? n.named.defval);
        const title = constVal(n.args[1] ?? n.named.title);
        meta.inputs.push({ id: n.id, kind, def, dyn: (n.args[0] ?? n.named.defval) !== undefined && def === undefined, title: typeof title === 'string' ? title : '', name: n._var, inline: constVal(n.named.inline), group: constVal(n.named.group),
          minval: constVal(n.named.minval), maxval: constVal(n.named.maxval), step: constVal(n.named.step), options: constVal(n.named.options) });
      }
    }
    for (const k of Object.keys(n)) if (k !== 'k' && k !== 'line' && k !== 'id' && k !== '_var') visit(n[k]);
  };
  visit(ast);
  return meta;
}

const KIND_LBL = { bool: 'tampilkan', string: 'teks', session: 'sesi', color: 'warna', int: 'nilai', float: 'nilai', source: 'sumber', timeframe: 'timeframe' };
export function compile(code) {
  const ast = parse(lex(code));
  const enums = {};
  for (const st of ast) if (st.k === 'enum') enums[st.name] = st.fields;
  const meta = scanMeta(ast, enums);
  // parameter untuk dialog pengaturan indikator
  const params = meta.inputs.map((inp, k) => {
    const key = 'in' + k;
    let kind = inp.kind;
    if (inp.def && inp.def.enumName && enums[inp.def.enumName]) {
      const F = enums[inp.def.enumName], opts = Array.isArray(inp.options) ? inp.options.filter(o => o?.enumName).map(o => F.find(f => f.n === o.n)).filter(Boolean) : F;
      return { key, label: inp.title || inp.name || `Input ${k + 1}`, group: typeof inp.group === 'string' ? inp.group : undefined, type: 'select', def: F.find(f => f.n === inp.def.n)?.title, options: opts.map(f => f.title), enumName: inp.def.enumName };
    }
    if (inp.dyn) return { key, label: inp.title || inp.name || `Input ${k + 1}`, type: 'number', def: null, dyn: true };
    if (kind === 'auto') kind = SRC_NAMES.includes(inp.def) ? 'source' : typeof inp.def === 'boolean' ? 'bool' : isColor(inp.def) ? 'color' : typeof inp.def === 'string' ? 'string' : 'float';
    const label = inp.title || (inp.inline ? `${inp.inline} · ${KIND_LBL[kind] || kind}` : inp.name || `Input ${k + 1}`);
    const base = { key, label, group: typeof inp.group === 'string' ? inp.group : undefined };
    if (kind === 'source') return { ...base, type: 'select', def: inp.def || 'close', options: SRC_NAMES.slice(0, 8) };
    if (kind === 'bool') return { ...base, type: 'bool', def: !!inp.def };
    if (kind === 'color') return { ...base, type: 'color', def: cssHex(inp.def) || '#2962ff', alpha: isColor(inp.def) ? inp.def.a : 1 };
    if (Array.isArray(inp.options) && inp.options.length) return { ...base, type: 'select', def: inp.def ?? inp.options[0], options: inp.options, num: kind === 'int' || kind === 'float' };
    if (kind === 'string' || kind === 'text_area' || kind === 'symbol' || kind === 'timeframe' || kind === 'session') return { ...base, type: 'text', def: inp.def ?? '' };
    const isInt = kind === 'int';
    return { ...base, type: 'number', def: typeof inp.def === 'number' ? inp.def : 0, min: inp.minval ?? (isInt ? -1e9 : -1e9), max: inp.maxval ?? 1e9, step: inp.step ?? (isInt ? 1 : 0.1) };
  });
  const inputKey = Object.fromEntries(meta.inputs.map((inp, k) => [inp.id, 'in' + k]));
  return { ast, meta, params, inputKey };
}
function cssHex(c) {
  if (!isColor(c)) return null;
  const h = x => Math.round(x).toString(16).padStart(2, '0');
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`;
}

const LINE_ARGS = ['x1', 'y1', 'x2', 'y2', 'xloc', 'extend', 'color', 'style', 'width'];
const BOX_ARGS = ['left', 'top', 'right', 'bottom', 'border_color', 'border_width', 'border_style', 'extend', 'xloc', 'bgcolor', 'text', 'text_size', 'text_color', 'text_halign', 'text_valign', 'text_wrap', 'text_font_family'];
const LABEL_ARGS = ['x', 'y', 'text', 'xloc', 'yloc', 'color', 'style', 'textcolor', 'size', 'textalign', 'tooltip', 'text_font_family'];

// Menjalankan skrip pada daftar candle, menghasilkan objek hasil indikator
export function run(prog, candles, params = {}, ctx = {}) {
  const n = candles.length;
  const { ast, inputKey } = prog;
  const paramByKey = Object.fromEntries(prog.params.map(p => [p.key, p]));
  const tz = ctx.tz || 'UTC';
  const tfMs = ctx.tfMs || (n > 1 ? candles[1].t - candles[0].t : 60e3);
  const tick = ctx.tick || 0.01;
  const vars = new Map(); // nama → { hist: [], isVar }
  const fns = new Map(), types = new Map();
  const state = new Map(); // status per pemanggilan ta.* (berdasarkan jalur pemanggilan)
  const exprHist = new Map(); // riwayat ekspresi umum untuk x[n]
  const plots = [], plotById = new Map(), hlines = [], fills = [], bgs = new Map(), marks = [], warn = new Set();
  const objs = { line: [], box: [], label: [], linefill: [], polyline: [] }, alive = { line: 0, box: 0, label: 0, linefill: 0, polyline: 0 }, oldest = { line: 0, box: 0, label: 0, linefill: 0, polyline: 0 };
  const maxObj = { line: prog.meta.max.lines ?? 50, box: prog.meta.max.boxes ?? 50, label: prog.meta.max.labels ?? 50, linefill: 50, polyline: prog.meta.max.polylines ?? 50 };
  const tables = [], capture = new Map(), pendingData = new Set(), pcById = new Map(), pcs = [], barCols = new Array(n).fill(null);
  let i = 0, path = '';
  let steps = 0, curLine = 0;
  const t0 = Date.now();
  const enums = new Map();
  const tickStep = line => {
    curLine = line;
    if (++steps % 200000 === 0 && Date.now() - t0 > 8000) throw new PineError('Skrip terlalu berat untuk perangkat ini (lebih dari 8 detik)', line);
  };

  const bar = k => candles[k];
  const tfStr = tfMs >= 30 * DAY ? 'M' : tfMs >= 7 * DAY ? 'W' : tfMs >= DAY ? (tfMs === DAY ? 'D' : `${Math.round(tfMs / DAY)}D`) : String(Math.max(1, Math.round(tfMs / 6e4)));
  const builtinSeries = (name, k) => {
    const c = bar(k); if (!c) return NaN;
    switch (name) {
      case 'open': return c.o; case 'high': return c.h; case 'low': return c.l; case 'close': return c.c;
      case 'volume': return c.v ?? NaN; case 'hl2': return (c.h + c.l) / 2; case 'hlc3': return (c.h + c.l + c.c) / 3;
      case 'ohlc4': return (c.o + c.h + c.l + c.c) / 4; case 'hlcc4': return (c.h + c.l + 2 * c.c) / 4;
      case 'time': return c.t; case 'time_close': return c.t + tfMs; case 'bar_index': return k;
      case 'year': return localDate(c.t, tz).getUTCFullYear(); case 'month': return localDate(c.t, tz).getUTCMonth() + 1;
      case 'dayofmonth': return localDate(c.t, tz).getUTCDate(); case 'dayofweek': return localDate(c.t, tz).getUTCDay() + 1;
      case 'hour': return localDate(c.t, tz).getUTCHours(); case 'minute': return localDate(c.t, tz).getUTCMinutes();
      case 'ta.tr': { const p = bar(k - 1); return p ? Math.max(c.h - c.l, Math.abs(c.h - p.c), Math.abs(c.l - p.c)) : c.h - c.l; }
      case 'ta.obv': case 'ta.accdist': case 'ta.pvt': case 'ta.wad': case 'ta.iii': case 'ta.nvi': case 'ta.pvi': case 'ta.vwap': case 'ta.wvad':
        return SER(name.slice(3))[k];
    }
    if (V4VARS[name]) return builtinSeries(V4VARS[name], k);
    return undefined;
  };
  const serCache = {};
  function SER(nm) {
    if (serCache[nm]) return serCache[nm];
    const out = new Array(n).fill(NaN); let acc = 0, pv = 0, vv = 0, day = null;
    for (let k = 0; k < n; k++) {
      const c = candles[k], p = candles[k - 1], v = c.v || 0;
      if (nm === 'obv') { acc += !p ? 0 : c.c > p.c ? v : c.c < p.c ? -v : 0; out[k] = acc; }
      else if (nm === 'accdist') { acc += c.h === c.l ? 0 : ((2 * c.c - c.l - c.h) / (c.h - c.l)) * v; out[k] = acc; }
      else if (nm === 'pvt') { acc += p ? ((c.c - p.c) / p.c) * v : 0; out[k] = acc; }
      else if (nm === 'wad') { if (p) { const trh = Math.max(c.h, p.c), trl = Math.min(c.l, p.c); acc += c.c > p.c ? c.c - trl : c.c < p.c ? c.c - trh : 0; } out[k] = acc; }
      else if (nm === 'iii') out[k] = c.h === c.l || !v ? 0 : (2 * c.c - c.h - c.l) / ((c.h - c.l) * v);
      else if (nm === 'wvad') out[k] = c.h === c.l ? 0 : ((c.c - c.o) / (c.h - c.l)) * v;
      else if (nm === 'nvi' || nm === 'pvi') { if (!p) acc = 1000; else if (nm === 'nvi' ? v < (p.v || 0) : v > (p.v || 0)) acc = acc + ((c.c - p.c) / p.c) * acc; out[k] = acc; }
      else if (nm === 'vwap') { const d = periodKey(c.t, 'D', tz); if (d !== day) { day = d; pv = 0; vv = 0; } const w = v || 1; pv += ((c.h + c.l + c.c) / 3) * w; vv += w; out[k] = pv / vv; }
    }
    return (serCache[nm] = out);
  }
  const CONST = {
    na: NaN, 'math.pi': Math.PI, 'math.e': Math.E, 'barstate.islast': () => i === n - 1, 'barstate.isfirst': () => i === 0,
    'barstate.isconfirmed': () => i < n - 1, 'barstate.isrealtime': () => i === n - 1, 'barstate.isnew': true, 'barstate.ishistory': () => i < n - 1, 'barstate.islastconfirmedhistory': () => i === n - 2,
    last_bar_index: n - 1, last_bar_time: n ? candles[n - 1].t : NaN,
    'timeframe.period': tfStr, 'timeframe.isintraday': tfMs < DAY, 'timeframe.isdaily': tfMs >= DAY && tfMs < 7 * DAY, 'timeframe.isweekly': tfMs >= 7 * DAY && tfMs < 28 * DAY,
    'timeframe.ismonthly': tfMs >= 28 * DAY, 'timeframe.isdwm': tfMs >= DAY, 'timeframe.isminutes': tfMs < DAY && tfMs >= 6e4, 'timeframe.isseconds': tfMs < 6e4,
    'timeframe.multiplier': tfMs >= DAY ? Math.max(1, Math.round(tfMs / DAY)) : Math.max(1, Math.round(tfMs / 6e4)),
    'syminfo.mintick': tick, 'syminfo.ticker': ctx.symbol || '', 'syminfo.tickerid': ctx.symbol || '', 'syminfo.timezone': tz, 'syminfo.pointvalue': 1,
    'box.all': () => ({ _k: 'array', a: objs.box.filter(o => !o.del) }), 'line.all': () => ({ _k: 'array', a: objs.line.filter(o => !o.del) }), 'label.all': () => ({ _k: 'array', a: objs.label.filter(o => !o.del) }),
  };
  for (const [k, h] of Object.entries(COLORS)) CONST['color.' + k] = C(h);
  const asCol = (v, d) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? hexColor(v) : C(d);
  CONST['chart.fg_color'] = asCol(ctx.fg, '#131722'); CONST['chart.bg_color'] = asCol(ctx.bg, '#ffffff');
  CONST['chart.left_visible_bar_time'] = n ? candles[0].t : NaN; CONST['chart.right_visible_bar_time'] = n ? candles[n - 1].t : NaN;
  CONST['chart.is_standard'] = true; CONST['chart.is_heikinashi'] = false;
  for (const k of ['style_line', 'style_linebr', 'style_stepline', 'style_histogram', 'style_columns', 'style_circles', 'style_cross', 'style_area', 'style_areabr', 'style_stepline_diamond']) CONST['plot.' + k] = k.slice(6);
  for (const k of ['style_solid', 'style_dashed', 'style_dotted']) CONST['hline.' + k] = k.slice(6);
  for (const k of ['abovebar', 'belowbar', 'top', 'bottom', 'absolute']) CONST['location.' + k] = k;
  for (const k of ['triangleup', 'triangledown', 'arrowup', 'arrowdown', 'circle', 'cross', 'xcross', 'diamond', 'square', 'flag', 'labelup', 'labeldown']) CONST['shape.' + k] = k;
  for (const k of ['tiny', 'small', 'normal', 'large', 'huge', 'auto']) CONST['size.' + k] = k;
  for (const k of ['style_label_up', 'style_label_down', 'style_label_left', 'style_label_right', 'style_label_center', 'style_label_lower_left', 'style_label_lower_right', 'style_label_upper_left', 'style_label_upper_right',
    'style_none', 'style_text_outline', 'style_triangleup', 'style_triangledown', 'style_arrowup', 'style_arrowdown', 'style_circle', 'style_square', 'style_diamond', 'style_cross', 'style_xcross', 'style_flag']) CONST['label.' + k] = k;
  for (const k of ['style_solid', 'style_dashed', 'style_dotted', 'style_arrow_left', 'style_arrow_right', 'style_arrow_both']) CONST['line.' + k] = k;
  for (const k of ['none', 'left', 'right', 'both']) CONST['extend.' + k] = k;
  for (const k of ['align_left', 'align_center', 'align_right', 'align_top', 'align_bottom', 'wrap_auto', 'wrap_none']) CONST['text.' + k] = k.split('_')[1];
  for (const [k, v] of Object.entries({ all: 15, none: 0, pane: 1, data_window: 2, status_line: 4, price_scale: 8 })) CONST['display.' + k] = v;
  ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].forEach((d, k) => { CONST['dayofweek.' + d] = k + 1; });
  CONST['xloc.bar_index'] = 'bar_index'; CONST['xloc.bar_time'] = 'bar_time';
  CONST['yloc.price'] = 'price'; CONST['yloc.abovebar'] = 'abovebar'; CONST['yloc.belowbar'] = 'belowbar';
  CONST['format.price'] = 'price'; CONST['format.percent'] = 'percent'; CONST['format.volume'] = 'volume'; CONST['format.mintick'] = 'mintick'; CONST['format.inherit'] = 'inherit';
  CONST['order.ascending'] = 'asc'; CONST['order.descending'] = 'desc';
  CONST['math.phi'] = 1.618033988749895; CONST['math.rphi'] = 0.618033988749895;
  for (const k of Object.keys(COLORS)) CONST[k] = C(COLORS[k]); // v3/v4: red, green, …
  CONST.timenow = Date.now(); CONST['timeframe.main_period'] = tfStr;
  CONST['syminfo.tickerid'] = ctx.symbol ? `${String(ctx.broker || '').toUpperCase() || 'LOKI'}:${ctx.symbol}` : '';
  CONST['syminfo.root'] = ctx.symbol || ''; CONST['syminfo.prefix'] = String(ctx.broker || '').toUpperCase(); CONST['syminfo.description'] = ctx.symbol || '';
  CONST['syminfo.currency'] = /USDT$/.test(ctx.symbol || '') ? 'USDT' : (ctx.symbol || '').slice(-3) || 'USD'; CONST['syminfo.basecurrency'] = (ctx.symbol || '').slice(0, 3);
  CONST['syminfo.type'] = ctx.broker === 'binance' ? 'crypto' : 'forex'; CONST['syminfo.session'] = 'regular'; CONST['syminfo.volumetype'] = 'base';
  CONST['session.ismarket'] = true; CONST['session.ispremarket'] = false; CONST['session.ispostmarket'] = false;
  CONST['session.isfirstbar'] = () => !bar(i - 1) || periodKey(bar(i).t, 'D', tz) !== periodKey(bar(i - 1).t, 'D', tz);
  CONST['session.islastbar'] = () => !bar(i + 1) ? false : periodKey(bar(i).t, 'D', tz) !== periodKey(bar(i + 1).t, 'D', tz);
  CONST['session.isfirstbar_regular'] = CONST['session.isfirstbar']; CONST['session.islastbar_regular'] = CONST['session.islastbar'];
  CONST.time_tradingday = () => periodStart(bar(i).t, 'D', tz);
  CONST['barstate.isfirst'] = () => i === 0;
  CONST['font.family_default'] = 'default'; CONST['font.family_monospace'] = 'mono';
  for (const k of ['integer', 'float', 'bool', 'source', 'color', 'string', 'session', 'resolution', 'symbol']) CONST['input.' + k] = 'input.' + k;

  const field = (o, f) => { if (o && o._k === 'udt') { const v = o.f[f]; return v === undefined ? NaN : v; } return NaN; };
  const getVar = (name, k, line) => {
    const v = vars.get(name);
    if (v) return k < 0 ? NaN : v.hist[k] === undefined ? NaN : v.hist[k];
    if (name.includes('.')) {
      const segs = name.split('.');
      if (vars.has(segs[0])) { let o = getVar(segs[0], k, line); for (let s = 1; s < segs.length; s++) o = field(o, segs[s]); return o; }
    }
    const b = builtinSeries(name, k);
    if (b !== undefined) return b;
    if (name in CONST) { const c = CONST[name]; return typeof c === 'function' ? c() : c; }
    if (fns.has(name)) return name;
    if (name.includes('.')) {
      const dot = name.indexOf('.'), ns = name.slice(0, dot), rest = name.slice(dot + 1);
      if (enums.has(ns)) { const ev = enums.get(ns).get(rest); if (ev) return ev; }
      if (ns === 'strategy') return stratVar(rest, line);
      if (CONST_NS.has(ns)) return rest;
    }
    const v4 = { tickerid: 'syminfo.tickerid', ticker: 'syminfo.ticker', period: 'timeframe.period', interval: 'timeframe.multiplier', isintraday: 'timeframe.isintraday', isdaily: 'timeframe.isdaily',
      isweekly: 'timeframe.isweekly', ismonthly: 'timeframe.ismonthly', isdwm: 'timeframe.isdwm', isseconds: 'timeframe.isseconds', isminutes: 'timeframe.isminutes', mintick: 'syminfo.mintick' }[name];
    if (v4 && v4 in CONST) { const c = CONST[v4]; return typeof c === 'function' ? c() : c; }
    throw new PineError(`Variabel "${name}" tidak dikenal`, line);
  };
  const st = (node, init) => {
    const key = path + '/' + node.id;
    let s = state.get(key);
    if (!s) { s = init(); state.set(key, s); }
    return s;
  };
  // jendela riwayat nilai argumen (per pemanggilan), diperbarui sekali per bar
  const win = (s, v, len) => {
    if (s.at !== i) { s.at = i; (s.h ||= []).push(v); if (s.h.length > Math.max(len, 1) + 600) s.h.splice(0, s.h.length - len - 1); }
    else s.h[s.h.length - 1] = v;
    return s.h;
  };

  // ---- evaluasi
  function evalNode(e) {
    tickStep(e.line);
    switch (e.k) {
      case 'lit': return e.v;
      case 'id': return getVar(e.v, i, e.line);
      case 'tuple': return e.items.map(evalNode);
      case 'un': { const v = evalNode(e.e); return e.op === 'not' ? !truthy(v) : e.op === '-' ? -num(v) : num(v); }
      case 'bin': {
        if (e.op === 'and') return truthy(evalNode(e.l)) && truthy(evalNode(e.r));
        if (e.op === 'or') return truthy(evalNode(e.l)) || truthy(evalNode(e.r));
        const a = evalNode(e.l), b = evalNode(e.r);
        switch (e.op) {
          case '+': return typeof a === 'string' || typeof b === 'string' ? `${na(a) ? 'NaN' : a}${na(b) ? 'NaN' : b}` : num(a) + num(b);
          case '-': return num(a) - num(b); case '*': return num(a) * num(b);
          case '/': return num(b) === 0 ? NaN : num(a) / num(b); case '%': return num(a) % num(b);
          case '<': return num(a) < num(b); case '>': return num(a) > num(b); case '<=': return num(a) <= num(b); case '>=': return num(a) >= num(b);
          case '==': return eqv(a, b); case '!=': return !eqv(a, b);
        }
        break;
      }
      case 'tern': return truthy(evalNode(e.c)) ? evalNode(e.a) : evalNode(e.b);
      case 'idx': {
        const off = Math.round(num(evalNode(e.i)));
        if (!(off >= 0)) return NaN;
        if (e.e.k === 'id') {
          const nm = e.e.v, base = nm.split('.')[0];
          if (vars.has(nm) || vars.has(base) || builtinSeries(nm, 0) !== undefined) return getVar(nm, i - off, e.line);
        }
        // ekspresi umum: simpan riwayatnya
        const key = path + '/' + e.id;
        let h = exprHist.get(key); if (!h) { h = []; exprHist.set(key, h); }
        h[i] = evalNode(e.e);
        const v = h[i - off]; return v === undefined ? NaN : v;
      }
      case 'field': { let o = evalNode(e.e); for (const s of e.path.split('.')) o = field(o, s); return o; }
      case 'mcall': {
        const segs = e.path.split('.'); let o = evalNode(e.recv);
        for (const s of segs.slice(0, -1)) o = field(o, s);
        return methodCall(o, segs[segs.length - 1], e);
      }
      case 'call': return call(e);
      case 'if': return execIf(e);
      case 'switch': return execSwitch(e);
    }
    throw new PineError('Ekspresi tidak didukung', e.line);
  }
  const truthy = v => !(v === false || v == null || (typeof v === 'number' && (v === 0 || !isFinite(v))));
  const eqv = (a, b) => isColor(a) && isColor(b) ? cssColor(a) === cssColor(b) : (na(a) && na(b) && typeof a !== 'object' && typeof b !== 'object' ? false : a === b);

  function execBody(body) { let last = NaN; for (const s of body) last = exec(s); return last; }
  function execIf(e) {
    if (truthy(evalNode(e.c))) return execBody(e.body);
    if (e.els) return execBody(e.els);
    return NaN;
  }
  function execSwitch(e) {
    const subj = e.subj ? evalNode(e.subj) : undefined;
    for (const c of e.cases) {
      if (!c.cond || (e.subj ? eqv(evalNode(c.cond), subj) : truthy(evalNode(c.cond)))) return execBody(c.body);
    }
    return NaN;
  }
  function setVar(name, v, line, decl = false) {
    let s = vars.get(name);
    if (!s) {
      if (!decl) throw new PineError(`Variabel "${name}" belum dideklarasikan`, line);
      s = { hist: [] }; vars.set(name, s);
    }
    s.hist[i] = v;
    return s;
  }
  function assignField(name, op, v, line) {
    const segs = name.split('.'); let o = getVar(segs[0], i, line);
    for (const s of segs.slice(1, -1)) o = field(o, s);
    if (!o || o._k !== 'udt') return NaN; // objek na: diabaikan
    const f = segs[segs.length - 1], cur = o.f[f];
    const nv = combine(op, cur, v); o.f[f] = nv; return nv;
  }
  const combine = (op, cur, v) => op === ':=' ? v : op === '+=' ? (typeof cur === 'string' ? cur + v : num(cur) + num(v)) : op === '-=' ? num(cur) - num(v) : op === '*=' ? num(cur) * num(v) : op === '/=' ? num(cur) / num(v) : num(cur) % num(v);
  function loopBody(body) {
    try { return { v: execBody(body) }; } catch (err) { if (err instanceof Break) return { brk: true }; if (err instanceof Continue) return {}; throw err; }
  }
  function exec(s) {
    tickStep(s.line);
    switch (s.k) {
      case 'decl': {
        const ex = vars.get(s.n);
        if (s.isVar && ex && ex.inited) return ex.hist[i];
        const v = evalNode(s.e);
        const sv = setVar(s.n, v, s.line, true);
        if (s.isVar) { sv.isVar = true; sv.inited = true; }
        return v;
      }
      case 'tdecl': {
        let v = evalNode(s.e);
        if (!Array.isArray(v)) { if (na(v)) v = []; else throw new PineError('Sisi kanan bukan tuple', s.line); }
        s.ns.forEach((nm, k) => { if (nm !== '_') setVar(nm, v[k] === undefined ? NaN : v[k], s.line, true); });
        return v;
      }
      case 'assign': {
        const v = evalNode(s.e);
        if (!vars.has(s.n) && s.n.includes('.') && vars.has(s.n.split('.')[0])) return assignField(s.n, s.op, v, s.line);
        const nv = s.op === ':=' ? v : combine(s.op, getVar(s.n, i, s.line), v);
        setVar(s.n, nv, s.line);
        return nv;
      }
      case 'expr': return evalNode(s.e);
      case 'if': return execIf(s);
      case 'fn': fns.set(s.name, s); return NaN;
      case 'type': types.set(s.name, s.fields); return NaN;
      case 'enum': if (!enums.has(s.name)) enums.set(s.name, new Map(s.fields.map(f => [f.n, { _k: 'enum', _t: s.name, n: f.n, title: f.title }]))); return NaN;
      case 'for': {
        const a = num(evalNode(s.a)), b = num(evalNode(s.b));
        if (!isFinite(a) || !isFinite(b)) return NaN;
        let step = s.by ? Math.abs(num(evalNode(s.by))) : 1; if (!(step > 0)) step = 1;
        const dir = b >= a ? 1 : -1; let last = NaN, guard = 0;
        for (let x = a; dir > 0 ? x <= b : x >= b; x += step * dir) {
          if (++guard > 100000) throw new PineError('Loop terlalu panjang', s.line);
          setVar(s.v, x, s.line, true);
          const r = loopBody(s.body); if (r.brk) break; if ('v' in r) last = r.v;
        }
        return last;
      }
      case 'forin': {
        const arr = evalNode(s.arr);
        if (!arr || arr._k !== 'array') throw new PineError('"for ... in" membutuhkan array', s.line);
        const items = arr.a.slice(); let last = NaN;
        for (let k = 0; k < items.length; k++) {
          if (s.v1) setVar(s.v1, k, s.line, true);
          setVar(s.v2, items[k], s.line, true);
          const r = loopBody(s.body); if (r.brk) break; if ('v' in r) last = r.v;
        }
        return last;
      }
      case 'while': {
        let last = NaN, guard = 0;
        while (truthy(evalNode(s.c))) {
          if (++guard > 100000) throw new PineError('Loop terlalu panjang', s.line);
          const r = loopBody(s.body); if (r.brk) break; if ('v' in r) last = r.v;
        }
        return last;
      }
      case 'break': throw new Break();
      case 'continue': throw new Continue();
    }
    return NaN;
  }

  // ---- fungsi & method buatan sendiri
  const fnSlots = new Map();
  function callUser(fd, vals, e) {
    const savedPath = path;
    path = path + '/' + e.id;
    fd._locals ||= [...new Set([...fd.params.map(p => p.n), ...collectDecls(fd.body)])];
    const L = fd._locals;
    let byPath = fnSlots.get(fd); if (!byPath) { byPath = new Map(); fnSlots.set(fd, byPath); }
    let svs = byPath.get(path);
    if (!svs) { svs = L.map(nm => { const key = '§' + path + '/' + nm; let sv = vars.get(key); if (!sv) { sv = { hist: [] }; vars.set(key, sv); } return sv; }); byPath.set(path, svs); }
    const saved = new Array(L.length);
    for (let k = 0; k < L.length; k++) { saved[k] = vars.get(L[k]); vars.set(L[k], svs[k]); }
    for (let k = 0; k < fd.params.length; k++) svs[k].hist[i] = vals[k];
    try { return execBody(fd.body); }
    finally { path = savedPath; for (let k = 0; k < L.length; k++) saved[k] ? vars.set(L[k], saved[k]) : vars.delete(L[k]); }
  }
  const userArgs = (fd, e, pre = []) => fd.params.map((p, k) => {
    if (k < pre.length) return pre[k];
    const j = k - pre.length;
    return e.named[p.n] !== undefined ? evalNode(e.named[p.n]) : e.args[j] !== undefined ? evalNode(e.args[j]) : p.def ? evalNode(p.def) : NaN;
  });
  const evalNamed = e => Object.fromEntries(Object.entries(e.named).map(([k, v]) => [k, evalNode(v)]));
  const PRIM = new Set(['int', 'float', 'bool', 'string', 'color', 'series', 'simple', 'const']);
  function methodCall(recv, m, e) {
    const fd = fns.get(m);
    if (fd && fd.isMethod) {
      const ty = fd.params[0]?.ty, rt = recv?._k === 'udt' ? recv._t : recv?._k;
      if (!ty || PRIM.has(ty) || !rt || ty === rt) return callUser(fd, userArgs(fd, e, [recv]), e);
    }
    if (recv == null || (typeof recv === 'number' && isNaN(recv))) return NaN; // objek na → tidak melakukan apa-apa
    if (recv._k === 'udt') {
      if (m === 'copy') return { ...recv, f: { ...recv.f } };
      throw new PineError(`Method "${m}" tidak dikenal untuk tipe ${recv._t}`, e.line);
    }
    if (!recv._k) {
      const ns = typeof recv === 'string' ? 'str' : isColor(recv) ? 'color' : typeof recv === 'number' ? 'math' : null;
      if (ns) return call({ ...e, f: `${ns}.${m}`, args: [{ k: 'lit', v: recv }, ...e.args] });
      throw new PineError(`Method "${m}" tidak dikenal`, e.line);
    }
    return objFn(`${recv._k}.${m}`, [recv, ...e.args.map(evalNode)], evalNamed(e), e.line);
  }
  function construct(tn, e) {
    const fields = types.get(tn), o = { _k: 'udt', _t: tn, f: {} };
    fields.forEach((fd, k) => {
      const v = e.named[fd.n] !== undefined ? evalNode(e.named[fd.n]) : e.args[k] !== undefined ? evalNode(e.args[k]) : fd.def ? evalNode(fd.def) : NaN;
      o.f[fd.n] = v;
    });
    return o;
  }

  // ---- objek gambar & array
  const colOr = (v, def) => v === undefined ? def : visible(v) ? cssColor(v) : null;
  function mkObj(kind, props) {
    const o = { _k: kind, ...props, del: false, born: i };
    objs[kind].push(o); alive[kind]++;
    while (alive[kind] > maxObj[kind]) { // hapus yang paling lama (seperti TradingView)
      const L = objs[kind]; while (oldest[kind] < L.length && L[oldest[kind]].del) oldest[kind]++;
      if (oldest[kind] >= L.length) break;
      L[oldest[kind]].del = true; alive[kind]--;
    }
    return o;
  }
  const delObj = o => { if (o && !o.del && o._k in alive) { o.del = true; alive[o._k]--; } return NaN; };
  const P = (names, a, nm) => { const o = {}; names.forEach((k, j) => { if (a[j] !== undefined) o[k] = a[j]; }); return Object.assign(o, nm); };
  function arrIdx(A, k, line) {
    let j = Math.trunc(num(k)); if (j < 0) j += A.a.length;
    if (!(j >= 0 && j < A.a.length)) throw new PineError(`Indeks array ${Math.trunc(num(k))} di luar batas (ukuran ${A.a.length})`, line);
    return j;
  }
  function objFn(f, a, nm, line) {
    const [kind, m] = [f.slice(0, f.indexOf('.')), f.slice(f.indexOf('.') + 1)];
    // ---- konstruktor
    if (f === 'line.new' && (isPt(a[0]) || isPt(nm.first_point))) {
      const o = P(['first_point', 'second_point', 'xloc', 'extend', 'color', 'style', 'width'], a, nm), xl = o.xloc || 'bar_index';
      const [x1, l1] = ptX(o.first_point, xl), [x2] = ptX(o.second_point, l1);
      return mkObj('line', { x1: num(x1), y1: num(o.first_point.f.price), x2: num(x2), y2: num(o.second_point?.f.price), xloc: l1, extend: o.extend || 'none', color: colOr(o.color, '#2962ff'), style: o.style || 'style_solid', width: num(o.width ?? 1) || 1 });
    }
    if (f === 'box.new' && (isPt(a[0]) || isPt(nm.top_left))) {
      const o = P(['top_left', 'bottom_right', ...BOX_ARGS.slice(4)], a, nm), xl = o.xloc || 'bar_index';
      const [x1, l1] = ptX(o.top_left, xl), [x2] = ptX(o.bottom_right, l1);
      return objFn('box.new', [x1, o.top_left.f.price, x2, o.bottom_right?.f.price], { ...nm, ...Object.fromEntries(BOX_ARGS.slice(4).filter(k => o[k] !== undefined).map(k => [k, o[k]])), xloc: l1 }, line);
    }
    if (f === 'label.new' && (isPt(a[0]) || isPt(nm.point))) {
      const o = P(['point', ...LABEL_ARGS.slice(2)], a, nm), [x, l1] = ptX(o.point, o.xloc || 'bar_index');
      return objFn('label.new', [x, o.point.f.price], { ...Object.fromEntries(LABEL_ARGS.slice(2).filter(k => o[k] !== undefined).map(k => [k, o[k]])), xloc: l1 }, line);
    }
    if (f === 'table.new') {
      const o = P(['position', 'columns', 'rows', 'bgcolor', 'frame_color', 'frame_width', 'border_color', 'border_width'], a, nm);
      const t = { _k: 'table', pos: String(o.position || 'top_right'), cols: Math.max(1, Math.trunc(num(o.columns)) || 1), rows: Math.max(1, Math.trunc(num(o.rows)) || 1),
        bg: colOr(o.bgcolor, null), frame: colOr(o.frame_color, null), fw: num(o.frame_width ?? 0) || 0, border: colOr(o.border_color, null), bw: num(o.border_width ?? 0) || 0, cells: new Map(), merges: [] };
      tables.push(t); return t;
    }
    if (kind === 'map' && m.startsWith('new')) return { _k: 'map', m: new Map() };
    if (kind === 'matrix' && m.startsWith('new')) {
      const r = Math.max(0, Math.trunc(num(a[0] ?? nm.rows ?? 0)) || 0), c = Math.max(0, Math.trunc(num(a[1] ?? nm.columns ?? 0)) || 0), init = a[2] ?? nm.initial_value;
      return { _k: 'matrix', d: Array.from({ length: r }, () => Array.from({ length: c }, () => init === undefined ? NaN : init)) };
    }
    if (f === 'linefill.new') { const o = P(['line1', 'line2', 'color'], a, nm); return mkObj('linefill', { l1: o.line1, l2: o.line2, color: colOr(o.color, null) }); }
    if (f === 'polyline.new') {
      const o = P(['points', 'curved', 'closed', 'xloc', 'line_color', 'fill_color', 'line_style', 'line_width'], a, nm);
      const pts = (o.points?._k === 'array' ? o.points.a : []).filter(isPt).map(q => ({ ...q.f }));
      return mkObj('polyline', { pts, curved: truthy(o.curved), closed: truthy(o.closed), xloc: o.xloc || 'bar_index', color: colOr(o.line_color, '#2962ff'), fill: colOr(o.fill_color, null), style: o.line_style || 'style_solid', width: num(o.line_width ?? 1) || 1 });
    }
    if (f === 'line.new') {
      const o = P(LINE_ARGS, a, nm);
      return mkObj('line', { x1: num(o.x1), y1: num(o.y1), x2: num(o.x2), y2: num(o.y2), xloc: o.xloc || 'bar_index', extend: o.extend || 'none', color: colOr(o.color, '#2962ff'), style: o.style || 'style_solid', width: num(o.width ?? 1) || 1 });
    }
    if (f === 'box.new') {
      const o = P(BOX_ARGS, a, nm);
      return mkObj('box', { left: num(o.left), top: num(o.top), right: num(o.right), bottom: num(o.bottom), xloc: o.xloc || 'bar_index', extend: o.extend || 'none',
        border_color: colOr(o.border_color, '#2962ff'), border_width: num(o.border_width ?? 1), border_style: o.border_style || 'style_solid', bgcolor: colOr(o.bgcolor, '#2962ff'),
        text: o.text ? String(o.text) : '', text_size: o.text_size || 'auto', text_color: colOr(o.text_color, '#000000'), text_halign: o.text_halign || 'center', text_valign: o.text_valign || 'center' });
    }
    if (f === 'label.new') {
      const o = P(LABEL_ARGS, a, nm);
      return mkObj('label', { x: num(o.x), y: num(o.y), text: o.text == null || na(o.text) ? '' : String(o.text), xloc: o.xloc || 'bar_index', yloc: o.yloc || 'price', color: colOr(o.color, '#2962ff'),
        style: o.style || 'style_label_down', textcolor: colOr(o.textcolor, null), size: o.size || 'normal', textalign: o.textalign || 'center', tooltip: o.tooltip == null || na(o.tooltip) ? '' : String(o.tooltip) });
    }
    if (kind === 'array' && m.startsWith('new')) {
      const size = Math.max(0, Math.trunc(num(a[0] ?? nm.size ?? 0)) || 0), init = a[1] ?? nm.initial_value;
      return { _k: 'array', a: Array.from({ length: size }, () => init === undefined ? NaN : init) };
    }
    if (f === 'array.from') return { _k: 'array', a: [...a] };
    const o = a[0];
    if (o == null || typeof o !== 'object' || o._k !== kind) {
      if (kind === 'array') throw new PineError(`${f}: array bernilai na`, line);
      if (m === 'copy') return NaN;
      return NaN; // objek na → diabaikan
    }
    const v = a[1], w = a[2];
    if (kind === 'line') {
      switch (m) {
        case 'delete': return delObj(o);
        case 'copy': return mkObj('line', { ...o, _k: undefined, del: undefined });
        case 'set_x1': o.x1 = num(v); return NaN; case 'set_x2': o.x2 = num(v); return NaN;
        case 'set_y1': o.y1 = num(v); return NaN; case 'set_y2': o.y2 = num(v); return NaN;
        case 'set_xy1': o.x1 = num(v); o.y1 = num(w); return NaN; case 'set_xy2': o.x2 = num(v); o.y2 = num(w); return NaN;
        case 'set_color': o.color = colOr(v, null); return NaN; case 'set_width': o.width = num(v); return NaN;
        case 'set_style': o.style = v; return NaN; case 'set_extend': o.extend = v; return NaN;
        case 'set_xloc': o.x1 = num(v); o.x2 = num(w); o.xloc = a[3]; return NaN;
        case 'get_x1': return o.x1; case 'get_x2': return o.x2; case 'get_y1': return o.y1; case 'get_y2': return o.y2;
        case 'set_first_point': if (isPt(v)) { [o.x1] = ptX(v, o.xloc); o.y1 = num(v.f.price); } return NaN;
        case 'set_second_point': if (isPt(v)) { [o.x2] = ptX(v, o.xloc); o.y2 = num(v.f.price); } return NaN;
        case 'get_price': { const x = num(v); return o.x2 === o.x1 ? o.y1 : o.y1 + (o.y2 - o.y1) * (x - o.x1) / (o.x2 - o.x1); }
      }
    }
    if (kind === 'box') {
      switch (m) {
        case 'delete': return delObj(o);
        case 'copy': return mkObj('box', { ...o, _k: undefined, del: undefined });
        case 'set_left': o.left = num(v); return NaN; case 'set_right': o.right = num(v); return NaN;
        case 'set_top': o.top = num(v); return NaN; case 'set_bottom': o.bottom = num(v); return NaN;
        case 'set_lefttop': o.left = num(v); o.top = num(w); return NaN; case 'set_rightbottom': o.right = num(v); o.bottom = num(w); return NaN;
        case 'set_top_left_point': if (isPt(v)) { [o.left] = ptX(v, o.xloc); o.top = num(v.f.price); } return NaN;
        case 'set_bottom_right_point': if (isPt(v)) { [o.right] = ptX(v, o.xloc); o.bottom = num(v.f.price); } return NaN;
        case 'set_bgcolor': o.bgcolor = colOr(v, null); return NaN; case 'set_border_color': o.border_color = colOr(v, null); return NaN;
        case 'set_border_width': o.border_width = num(v); return NaN; case 'set_border_style': o.border_style = v; return NaN;
        case 'set_extend': o.extend = v; return NaN; case 'set_text': o.text = v == null || na(v) ? '' : String(v); return NaN;
        case 'set_text_color': o.text_color = colOr(v, null); return NaN; case 'set_text_size': o.text_size = v; return NaN;
        case 'set_text_halign': o.text_halign = v; return NaN; case 'set_text_valign': o.text_valign = v; return NaN;
        case 'set_text_wrap': case 'set_text_font_family': return NaN;
        case 'set_xloc': o.left = num(v); o.right = num(w); o.xloc = a[3]; return NaN;
        case 'get_left': return o.left; case 'get_right': return o.right; case 'get_top': return o.top; case 'get_bottom': return o.bottom;
      }
    }
    if (kind === 'label') {
      switch (m) {
        case 'delete': return delObj(o);
        case 'copy': return mkObj('label', { ...o, _k: undefined, del: undefined });
        case 'set_x': o.x = num(v); return NaN; case 'set_y': o.y = num(v); return NaN; case 'set_xy': o.x = num(v); o.y = num(w); return NaN;
        case 'set_text': o.text = v == null || na(v) ? '' : String(v); return NaN;
        case 'set_color': o.color = colOr(v, null); return NaN; case 'set_textcolor': o.textcolor = colOr(v, null); return NaN;
        case 'set_style': o.style = v; return NaN; case 'set_size': o.size = v; return NaN; case 'set_textalign': o.textalign = v; return NaN;
        case 'set_yloc': o.yloc = v; return NaN; case 'set_xloc': o.x = num(v); o.xloc = w; return NaN;
        case 'set_point': if (isPt(v)) { [o.x] = ptX(v, o.xloc); o.y = num(v.f.price); } return NaN;
        case 'set_tooltip': o.tooltip = v == null || na(v) ? '' : String(v); return NaN;
        case 'set_text_font_family': return NaN;
        case 'get_x': return o.x; case 'get_y': return o.y; case 'get_text': return o.text;
      }
    }
    if (kind === 'linefill') {
      switch (m) {
        case 'delete': return delObj(o); case 'set_color': o.color = colOr(v, null); return NaN;
        case 'get_line1': return o.l1; case 'get_line2': return o.l2;
      }
    }
    if (kind === 'polyline') { if (m === 'delete') return delObj(o); }
    if (kind === 'table') {
      const cell = (c, r) => { const k = `${Math.trunc(num(c))},${Math.trunc(num(r))}`; let x = o.cells.get(k); if (!x) { x = { text: '', tc: '#000000', bg: null, ha: 'center', va: 'center', size: 'normal', w: 0, h: 0 }; o.cells.set(k, x); } return x; };
      if (m === 'cell') {
        const q = P(['table_id', 'column', 'row', 'text', 'width', 'height', 'text_color', 'text_halign', 'text_valign', 'text_size', 'bgcolor', 'tooltip', 'text_font_family'], a, nm);
        const c = Math.trunc(num(q.column)), r = Math.trunc(num(q.row));
        if (!(c >= 0 && c < o.cols && r >= 0 && r < o.rows)) throw new PineError(`table.cell: kolom/baris (${c}, ${r}) di luar ukuran tabel ${o.cols}×${o.rows}`, line);
        o.cells.set(`${c},${r}`, { text: q.text == null || na(q.text) ? '' : String(q.text), tc: colOr(q.text_color, '#000000'), bg: colOr(q.bgcolor, null), ha: q.text_halign || 'center', va: q.text_valign || 'center', size: q.text_size || 'normal', w: num(q.width ?? 0) || 0, h: num(q.height ?? 0) || 0, tip: q.tooltip == null || na(q.tooltip) ? '' : String(q.tooltip) });
        return NaN;
      }
      if (m.startsWith('cell_set_')) {
        const x = cell(v, w), val = a[3], prop = m.slice(9);
        const map = { text: ['text', val == null || na(val) ? '' : String(val)], bgcolor: ['bg', colOr(val, null)], text_color: ['tc', colOr(val, null)], text_size: ['size', val], text_halign: ['ha', val], text_valign: ['va', val], width: ['w', num(val)], height: ['h', num(val)], tooltip: ['tip', val == null || na(val) ? '' : String(val)] }[prop];
        if (map) x[map[0]] = map[1]; return NaN;
      }
      switch (m) {
        case 'delete': o.del = true; return NaN;
        case 'clear': { const c0 = num(v), r0 = num(w), c1 = num(a[3] ?? v), r1 = num(a[4] ?? w); for (let c = c0; c <= c1; c++) for (let r = r0; r <= r1; r++) o.cells.delete(`${c},${r}`); return NaN; }
        case 'merge_cells': o.merges.push([num(v), num(w), num(a[3]), num(a[4])]); return NaN;
        case 'set_position': o.pos = String(v); return NaN; case 'set_bgcolor': o.bg = colOr(v, null); return NaN;
        case 'set_frame_color': o.frame = colOr(v, null); return NaN; case 'set_frame_width': o.fw = num(v); return NaN;
        case 'set_border_color': o.border = colOr(v, null); return NaN; case 'set_border_width': o.bw = num(v); return NaN;
      }
      return NaN;
    }
    if (kind === 'map') {
      const M = o.m, key = v && typeof v === 'object' && v._k === 'enum' ? v : v;
      switch (m) {
        case 'put': { const old = M.has(key) ? M.get(key) : NaN; M.set(key, w); return old; }
        case 'get': return M.has(key) ? M.get(key) : NaN;
        case 'contains': return M.has(key);
        case 'remove': { const old = M.has(key) ? M.get(key) : NaN; M.delete(key); return old; }
        case 'size': return M.size; case 'clear': M.clear(); return NaN;
        case 'keys': return { _k: 'array', a: [...M.keys()] }; case 'values': return { _k: 'array', a: [...M.values()] };
        case 'copy': return { _k: 'map', m: new Map(M) };
        case 'put_all': if (v?._k === 'map') for (const [k2, v2] of v.m) M.set(k2, v2); return NaN;
      }
    }
    if (kind === 'matrix') {
      const D = o.d, R = () => D.length, Cc = () => D[0]?.length || 0;
      const chk = (r, c) => { r = Math.trunc(num(r)); c = Math.trunc(num(c)); if (!(r >= 0 && r < R() && c >= 0 && c < Cc())) throw new PineError(`Indeks matrix (${r}, ${c}) di luar batas ${R()}×${Cc()}`, line); return [r, c]; };
      const all = () => D.flat().map(num).filter(isFinite);
      switch (m) {
        case 'get': { const [r, c] = chk(v, w); return D[r][c]; }
        case 'set': { const [r, c] = chk(v, w); D[r][c] = a[3]; return NaN; }
        case 'rows': return R(); case 'columns': return Cc(); case 'elements_count': return R() * Cc();
        case 'row': return { _k: 'array', a: (D[Math.trunc(num(v))] || []).slice() };
        case 'col': return { _k: 'array', a: D.map(rw => rw[Math.trunc(num(v))]) };
        case 'add_row': { const r = v === undefined ? R() : Math.trunc(num(v)); const vals = w?._k === 'array' ? w.a.slice() : new Array(Cc()).fill(NaN); D.splice(r, 0, vals); return NaN; }
        case 'add_col': { const c = v === undefined ? Cc() : Math.trunc(num(v)); D.forEach((rw, k) => rw.splice(c, 0, w?._k === 'array' ? w.a[k] : NaN)); return NaN; }
        case 'remove_row': { const r = v === undefined ? R() - 1 : Math.trunc(num(v)); return { _k: 'array', a: D.splice(r, 1)[0] || [] }; }
        case 'remove_col': { const c = v === undefined ? Cc() - 1 : Math.trunc(num(v)); return { _k: 'array', a: D.map(rw => rw.splice(c, 1)[0]) }; }
        case 'fill': for (const rw of D) rw.fill(v); return NaN;
        case 'copy': return { _k: 'matrix', d: D.map(rw => rw.slice()) };
        case 'sum': { if (v?._k === 'matrix') return { _k: 'matrix', d: D.map((rw, r) => rw.map((x, c) => num(x) + num(v.d[r]?.[c]))) }; return { _k: 'matrix', d: D.map(rw => rw.map(x => num(x) + num(v))) }; }
        case 'avg': { const x = all(); return x.length ? x.reduce((p, q) => p + q, 0) / x.length : NaN; }
        case 'max': { const x = all(); return x.length ? Math.max(...x) : NaN; } case 'min': { const x = all(); return x.length ? Math.min(...x) : NaN; }
        case 'transpose': return { _k: 'matrix', d: Array.from({ length: Cc() }, (_, c) => D.map(rw => rw[c])) };
        case 'reshape': { const fl = D.flat(), r = Math.trunc(num(v)), c = Math.trunc(num(w)); o.d = Array.from({ length: r }, (_, k) => fl.slice(k * c, k * c + c)); return NaN; }
        case 'swap_rows': { const r1 = Math.trunc(num(v)), r2 = Math.trunc(num(w)); [D[r1], D[r2]] = [D[r2], D[r1]]; return NaN; }
        case 'sort': { const c = Math.trunc(num(v ?? 0)), d = a[2] === 'desc' ? -1 : 1; D.sort((x, y) => d * (num(x[c]) - num(y[c]))); return NaN; }
        case 'mult': { if (v?._k === 'matrix') { const B = v.d; return { _k: 'matrix', d: D.map(rw => (B[0] || []).map((_, c) => rw.reduce((sm, x, k) => sm + num(x) * num(B[k]?.[c]), 0))) }; } return { _k: 'matrix', d: D.map(rw => rw.map(x => num(x) * num(v))) }; }
        case 'is_square': return R() === Cc();
      }
    }
    if (kind === 'array') {
      const A = o.a, nums = () => A.map(num).filter(x => isFinite(x));
      switch (m) {
        case 'size': return A.length;
        case 'get': return A[arrIdx(o, v, line)];
        case 'set': A[arrIdx(o, v, line)] = w; return NaN;
        case 'push': A.push(v); return NaN;
        case 'unshift': A.unshift(v); return NaN;
        case 'insert': A.splice(Math.trunc(num(v)), 0, w); return NaN;
        case 'pop': return A.length ? A.pop() : NaN;
        case 'shift': return A.length ? A.shift() : NaN;
        case 'remove': { const j = arrIdx(o, v, line); return A.splice(j, 1)[0]; }
        case 'clear': A.length = 0; return NaN;
        case 'first': return A.length ? A[0] : NaN; case 'last': return A.length ? A[A.length - 1] : NaN;
        case 'includes': return A.some(x => eqv(x, v));
        case 'indexof': return A.findIndex(x => eqv(x, v));
        case 'lastindexof': { for (let k = A.length - 1; k >= 0; k--) if (eqv(A[k], v)) return k; return -1; }
        case 'max': { const s = nums().sort((x, y) => y - x); return s.length ? s[Math.trunc(num(v ?? 0)) || 0] ?? NaN : NaN; }
        case 'min': { const s = nums().sort((x, y) => x - y); return s.length ? s[Math.trunc(num(v ?? 0)) || 0] ?? NaN : NaN; }
        case 'sum': return nums().reduce((x, y) => x + y, 0);
        case 'avg': { const s = nums(); return s.length ? s.reduce((x, y) => x + y, 0) / s.length : NaN; }
        case 'median': { const s = nums().sort((x, y) => x - y); if (!s.length) return NaN; const h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; }
        case 'stdev': case 'variance': { const s = nums(); if (!s.length) return NaN; const mu = s.reduce((x, y) => x + y, 0) / s.length; const vr = s.reduce((x, y) => x + (y - mu) ** 2, 0) / s.length; return m === 'stdev' ? Math.sqrt(vr) : vr; }
        case 'range': { const s = nums(); return s.length ? Math.max(...s) - Math.min(...s) : NaN; }
        case 'abs': return { _k: 'array', a: A.map(x => Math.abs(num(x))) };
        case 'sort': { const d = v === 'desc' ? -1 : 1; A.sort((x, y) => typeof x === 'string' ? d * String(x).localeCompare(y) : d * (num(x) - num(y))); return NaN; }
        case 'reverse': A.reverse(); return NaN;
        case 'copy': return { _k: 'array', a: A.slice() };
        case 'slice': return { _k: 'array', a: A.slice(Math.trunc(num(v)), w === undefined ? undefined : Math.trunc(num(w))) };
        case 'concat': if (w === undefined && v?._k === 'array') { A.push(...v.a); return o; } return o;
        case 'join': return A.map(x => typeof x === 'number' ? String(+x.toFixed(8)) : String(x)).join(v ?? ',');
        case 'fill': { const s = Math.trunc(num(w ?? 0)) || 0, e2 = a[3] === undefined ? A.length : Math.trunc(num(a[3])); for (let k = s; k < e2 && k < A.length; k++) A[k] = v; return NaN; }
        case 'every': return A.every(truthy); case 'some': return A.some(truthy);
      }
    }
    throw new PineError(`${f} belum didukung`, line);
  }

  // ---- fungsi bawaan
  function call(e) {
    const f = !fns.has(e.f) && V4ALIAS[e.f] ? V4ALIAS[e.f] : e.f, line = e.line;
    const A = k => e.args[k] !== undefined ? evalNode(e.args[k]) : undefined;
    const N = (name, k, def) => e.named[name] !== undefined ? evalNode(e.named[name]) : k >= 0 && e.args[k] !== undefined ? evalNode(e.args[k]) : def;
    if (fns.has(f)) { const fd = fns.get(f); return callUser(fd, userArgs(fd, e), e); }
    // obj.method(...) / Tipe.new(...)
    if (e._f !== f) { e._f = f; const d = f.lastIndexOf('.'); e._dot = d; if (d > 0) { e._base = f.slice(0, d); e._m = f.slice(d + 1); e._b0 = f.slice(0, f.indexOf('.')); } }
    const dot = e._dot;
    if (dot > 0) {
      const base = e._base, m = e._m, b0 = e._b0;
      if (vars.has(b0)) return methodCall(getVar(base, i, line), m, e);
      if (fns.get(m)?.isMethod && !NS_FN.test(b0)) return methodCall(getVar(base, i, line), m, e);
      if (types.has(base)) {
        if (m === 'new') return construct(base, e);
        if (m === 'copy') { const o = A(0); return o?._k === 'udt' ? { ...o, f: { ...o.f } } : NaN; }
      }
    }
    // input
    if (isInputFn(f)) {
      const key = inputKey[e.id], pr = paramByKey[key]; let v = params[key];
      if (v === undefined || v === null || pr?.dyn) v = A(0) ?? (e.named.defval ? evalNode(e.named.defval) : NaN);
      if (pr?.enumName) {
        if (v && v._k === 'enum') return v;
        const E = enums.get(pr.enumName); if (!E) return NaN;
        for (const ev of E.values()) if (ev.title === v || ev.n === v) return ev;
        return E.values().next().value;
      }
      if (f === 'input.source' || (f === 'input' && typeof v === 'string' && SRC_NAMES.includes(v) && pr?.type === 'select')) return typeof v === 'string' ? getVar(v, i, line) : v;
      if (pr?.type === 'color') return typeof v === 'string' ? (/^#[0-9a-f]{6}$/i.test(v) ? { ...hexColor(v), a: pr.alpha ?? 1 } : C('#2962ff')) : v;
      if (f === 'input.int' || (pr?.num && typeof v === 'string')) return f === 'input.int' ? Math.round(num(v)) : num(v);
      if (pr?.type === 'number') return num(v);
      return v;
    }
    if (/^(line|box|label|array|table|map|matrix|linefill|polyline)\./.test(f)) return objFn(f, e.args.map(evalNode), evalNamed(e), line);
    if (f.startsWith('chart.point.')) return pointFn(f.slice(12), e.args.map(evalNode), evalNamed(e));
    if (f.startsWith('strategy')) return stratCall(f, e, line);
    if (f === 'request.security' || f === 'request.security_lower_tf') return security(e, f, line);
    switch (f) {
      case 'indicator': case 'study': case 'strategy': case 'library': return NaN;
      case 'na': return na(A(0));
      case 'nz': { const v = A(0); return na(v) ? (A(1) ?? 0) : v; }
      case 'fixnan': { const s = st(e, () => ({})); const v = A(0); if (!na(v)) s.v = v; return s.v ?? NaN; }
      case 'int': { const v = num(A(0)); return isFinite(v) ? Math.trunc(v) : NaN; }
      case 'float': return num(A(0));
      case 'bool': return truthy(A(0));
      case 'color': { const v = A(0); return isColor(v) ? v : NaN; }
      case 'string': case 'str': return A(0);
      case 'line': case 'box': case 'label': case 'array': return A(0) ?? NaN;
      case 'max_bars_back': return NaN;
      // ---- waktu
      case 'time': case 'time_close': {
        const tf = A(0), sess = A(1), tzz = A(2) ?? tz, t = bar(i).t;
        let r = !tf || tf === tfStr ? t : periodStart(t, tf, tzz);
        if (f === 'time_close') r += tfMs;
        if (sess !== undefined && !na(sess) && sess !== '' && !inSession(t, sess, tzz)) return NaN;
        return r;
      }
      case 'timeframe.change': { const tf = A(0), c = bar(i), p = bar(i - 1); return !!p && periodKey(c.t, tf, tz) !== periodKey(p.t, tf, tz); }
      case 'timeframe.in_seconds': return (A(0) ? tfSeconds(A(0)) : tfMs / 1e3);
      case 'year': case 'month': case 'dayofmonth': case 'dayofweek': case 'hour': case 'minute': case 'second': case 'weekofyear': {
        const t = num(A(0) ?? bar(i).t), d = localDate(t, A(1) ?? tz);
        return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, dayofmonth: d.getUTCDate(), dayofweek: d.getUTCDay() + 1, hour: d.getUTCHours(), minute: d.getUTCMinutes(), second: d.getUTCSeconds(),
          weekofyear: Math.ceil(((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / DAY + new Date(Date.UTC(d.getUTCFullYear(), 0, 1)).getUTCDay() + 1) / 7) }[f];
      }
      case 'timestamp': {
        const v = e.args.map(evalNode); let tzz = tz;
        if (typeof v[0] === 'string' && v.length > 1) tzz = v.shift();
        if (typeof v[0] === 'string') return Date.parse(v[0]);
        const t = Date.UTC(v[0], (v[1] || 1) - 1, v[2] || 1, v[3] || 0, v[4] || 0, v[5] || 0); return t - tzOffset(tzz, t) * 6e4;
      }
      // ---- string
      case 'str.tostring': {
        const v = A(0), fmt = A(1);
        if (typeof v !== 'number') return isColor(v) ? cssColor(v) : String(v);
        if (!isFinite(v)) return 'NaN';
        if (fmt === 'mintick' || fmt === 'price') { const d = Math.max(0, Math.round(-Math.log10(tick))); return v.toFixed(d); }
        if (fmt === 'percent') return v.toFixed(2) + '%';
        if (fmt === 'volume') return Math.abs(v) >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : Math.abs(v) >= 1e3 ? (v / 1e3).toFixed(2) + 'K' : String(+v.toFixed(2));
        if (typeof fmt === 'string' && /#|0/.test(fmt)) { const d = (fmt.split('.')[1] || '').replace(/[^#0]/g, '').length; return (+v.toFixed(d)).toString(); }
        return String(+v.toFixed(8));
      }
      case 'str.format': {
        const tpl = String(A(0)); const args = e.args.slice(1).map(evalNode);
        return tpl.replace(/\{(\d+)(?:,\s*(\w+)(?:,\s*([^}]*))?)?\}/g, (_, k, ty, spec) => {
          const v = args[+k];
          if (ty === 'date' || ty === 'time') return fmtTime(num(v), spec || 'yyyy-MM-dd HH:mm', tz);
          if (typeof v !== 'number') return isColor(v) ? cssColor(v) : na(v) ? 'NaN' : String(v);
          if (!isFinite(v)) return 'NaN';
          if (ty === 'number') {
            if (spec === 'integer') return Math.round(v).toLocaleString('en-US');
            if (spec === 'percent') return (v * 100).toFixed(0) + '%';
            if (spec === 'currency') return '$' + v.toFixed(2);
            if (spec) {
              const pct = spec.includes('%'), fr = (spec.split('.')[1] || '').replace(/[^#0]/g, ''), mn = (fr.match(/0/g) || []).length, x = pct ? v * 100 : v;
              let r = x.toFixed(fr.length); if (fr.length > mn) r = r.replace(new RegExp(`0{0,${fr.length - mn}}$`), '').replace(/\.$/, '');
              if (spec.split('.')[0].includes(',')) { const [ip, dp] = r.split('.'); r = (+ip).toLocaleString('en-US') + (dp ? '.' + dp : ''); }
              return r + (pct ? '%' : '');
            }
            return String(+v.toFixed(3));
          }
          return String(+v.toFixed(6));
        });
      }
      case 'str.length': return String(A(0)).length;
      case 'str.contains': return String(A(0)).includes(String(A(1)));
      case 'str.startswith': return String(A(0)).startsWith(String(A(1)));
      case 'str.endswith': return String(A(0)).endsWith(String(A(1)));
      case 'str.upper': return String(A(0)).toUpperCase();
      case 'str.lower': return String(A(0)).toLowerCase();
      case 'str.replace_all': return String(A(0)).split(String(A(1))).join(String(A(2)));
      case 'str.substring': return String(A(0)).substring(num(A(1)), A(2) === undefined ? undefined : num(A(2)));
      case 'str.tonumber': { const v = parseFloat(A(0)); return isFinite(v) ? v : NaN; }
      case 'str.split': return { _k: 'array', a: String(A(0)).split(String(A(1))) };
      // ---- warna
      case 'color.new': { const c = A(0), t = num(A(1) ?? 0); return isColor(c) ? { ...c, a: Math.max(0, Math.min(1, 1 - t / 100)) } : c; }
      case 'color.rgb': return { r: num(A(0)), g: num(A(1)), b: num(A(2)), a: 1 - num(A(3) ?? 0) / 100 };
      case 'color.r': return A(0)?.r ?? NaN; case 'color.g': return A(0)?.g ?? NaN; case 'color.b': return A(0)?.b ?? NaN; case 'color.t': { const c = A(0); return isColor(c) ? 100 - c.a * 100 : NaN; }
      case 'color.from_gradient': {
        const v = num(A(0)), lo = num(A(1)), hi = num(A(2)), c0 = A(3), c1 = A(4);
        if (!isColor(c0) || !isColor(c1)) return NaN;
        const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo || 1)));
        return { r: Math.round(c0.r + (c1.r - c0.r) * t), g: Math.round(c0.g + (c1.g - c0.g) * t), b: Math.round(c0.b + (c1.b - c0.b) * t), a: c0.a + (c1.a - c0.a) * t };
      }
      // ---- math
      case 'math.abs': return Math.abs(num(A(0)));
      case 'math.max': return Math.max(...e.args.map(a => num(evalNode(a))));
      case 'math.min': return Math.min(...e.args.map(a => num(evalNode(a))));
      case 'math.avg': { const v = e.args.map(a => num(evalNode(a))); return v.reduce((x, y) => x + y, 0) / v.length; }
      case 'math.round': { const v = num(A(0)), pr = A(1); return pr == null ? Math.round(v) : Math.round(v * 10 ** pr) / 10 ** pr; }
      case 'math.round_to_mintick': return Math.round(num(A(0)) / tick) * tick;
      case 'math.floor': return Math.floor(num(A(0)));
      case 'math.ceil': return Math.ceil(num(A(0)));
      case 'math.sqrt': return Math.sqrt(num(A(0)));
      case 'math.pow': return Math.pow(num(A(0)), num(A(1)));
      case 'math.log': return Math.log(num(A(0)));
      case 'math.log10': return Math.log10(num(A(0)));
      case 'math.exp': return Math.exp(num(A(0)));
      case 'math.sign': return Math.sign(num(A(0)));
      case 'math.sin': return Math.sin(num(A(0))); case 'math.cos': return Math.cos(num(A(0))); case 'math.tan': return Math.tan(num(A(0)));
      case 'math.asin': return Math.asin(num(A(0))); case 'math.acos': return Math.acos(num(A(0))); case 'math.atan': return Math.atan(num(A(0)));
      case 'math.todegrees': return num(A(0)) * 180 / Math.PI; case 'math.toradians': return num(A(0)) * Math.PI / 180;
      case 'math.random': { const lo = num(A(0) ?? 0), hi = num(A(1) ?? 1); return lo + Math.random() * (hi - lo); }
      case 'math.sum': { const len = Math.round(num(A(1))); const h = win(st(e, () => ({})), num(A(0)), len); return h.length < len ? NaN : sumLast(h, len); }
      // ---- ta
      case 'ta.sma': { const len = Math.round(num(A(1))); const h = win(st(e, () => ({})), num(A(0)), len); return h.length < len ? NaN : sumLast(h, len) / len; }
      case 'ta.ema': { const v = num(A(0)), len = num(A(1)); const s = st(e, () => ({ cnt: 0, sum: 0 })); return emaStep(s, v, 2 / (len + 1), len, i); }
      case 'ta.rma': { const v = num(A(0)), len = num(A(1)); const s = st(e, () => ({ cnt: 0, sum: 0 })); return emaStep(s, v, 1 / len, len, i); }
      case 'ta.wma': { const len = Math.round(num(A(1))); const h = win(st(e, () => ({})), num(A(0)), len); return wmaLast(h, len); }
      case 'ta.hma': {
        const v = num(A(0)), len = Math.round(num(A(1))); const s = st(e, () => ({ a: {}, b: {}, c: {} }));
        const w1 = wmaLast(win(s.a, v, Math.round(len / 2)), Math.round(len / 2)), w2 = wmaLast(win(s.b, v, len), len);
        const q = Math.round(Math.sqrt(len)); return wmaLast(win(s.c, 2 * w1 - w2, q), q);
      }
      case 'ta.vwma': {
        const len = Math.round(num(A(1))), s = st(e, () => ({ a: {}, b: {} })), vol = bar(i).v ?? 1;
        const pv = win(s.a, num(A(0)) * vol, len), vv = win(s.b, vol, len);
        return pv.length < len ? NaN : sumLast(pv, len) / sumLast(vv, len);
      }
      case 'ta.stdev': case 'ta.variance': case 'ta.dev': {
        const len = Math.round(num(A(1))); const h = win(st(e, () => ({})), num(A(0)), len); if (h.length < len) return NaN;
        const w = h.slice(-len), mu = w.reduce((x, y) => x + y, 0) / len;
        if (f === 'ta.dev') return w.reduce((x, y) => x + Math.abs(y - mu), 0) / len;
        const vr = w.reduce((x, y) => x + (y - mu) ** 2, 0) / len; return f === 'ta.stdev' ? Math.sqrt(vr) : vr;
      }
      case 'ta.highest': case 'ta.lowest': {
        const one = e.args.length === 1; const len = Math.round(num(one ? A(0) : A(1)));
        const v = one ? (f === 'ta.highest' ? bar(i).h : bar(i).l) : num(A(0));
        const h = win(st(e, () => ({})), v, len); if (h.length < len) return NaN;
        const w = h.slice(-len); return f === 'ta.highest' ? Math.max(...w) : Math.min(...w);
      }
      case 'ta.highestbars': case 'ta.lowestbars': {
        const one = e.args.length === 1; const len = Math.round(num(one ? A(0) : A(1)));
        const v = one ? (f === 'ta.highestbars' ? bar(i).h : bar(i).l) : num(A(0));
        const h = win(st(e, () => ({})), v, len); if (h.length < len) return NaN;
        const w = h.slice(-len); const t = f === 'ta.highestbars' ? Math.max(...w) : Math.min(...w); return w.lastIndexOf(t) - (len - 1);
      }
      case 'ta.change': { const len = Math.round(num(A(1) ?? 1)); const h = win(st(e, () => ({})), A(0), len + 1); if (h.length <= len) return NaN; const a = h[h.length - 1], b = h[h.length - 1 - len]; return typeof a === 'boolean' ? a !== b : num(a) - num(b); }
      case 'ta.mom': { const len = Math.round(num(A(1))); const h = win(st(e, () => ({})), num(A(0)), len + 1); return h.length <= len ? NaN : h[h.length - 1] - h[h.length - 1 - len]; }
      case 'ta.roc': { const len = Math.round(num(A(1))); const h = win(st(e, () => ({})), num(A(0)), len + 1); if (h.length <= len) return NaN; const p = h[h.length - 1 - len]; return 100 * (h[h.length - 1] - p) / p; }
      case 'ta.rsi': {
        const v = num(A(0)), len = num(A(1)); const s = st(e, () => ({ up: { cnt: 0, sum: 0 }, dn: { cnt: 0, sum: 0 }, prev: NaN }));
        if (s.at !== i) { s.at = i; s.p0 = s.prev; s.prev = v; }
        const ch = v - s.p0; if (!isFinite(ch)) return NaN;
        const u = emaStep(s.up, Math.max(ch, 0), 1 / len, len, i), d = emaStep(s.dn, Math.max(-ch, 0), 1 / len, len, i);
        return na(u) || na(d) ? NaN : d === 0 ? 100 : u === 0 ? 0 : 100 - 100 / (1 + u / d);
      }
      case 'ta.macd': {
        const v = num(A(0)), fl = num(A(1)), sl = num(A(2)), sg = num(A(3)); const s = st(e, () => ({ f: { cnt: 0, sum: 0 }, s: { cnt: 0, sum: 0 }, g: { cnt: 0, sum: 0 } }));
        const m = emaStep(s.f, v, 2 / (fl + 1), fl, i) - emaStep(s.s, v, 2 / (sl + 1), sl, i);
        const sig = na(m) ? NaN : emaStep(s.g, m, 2 / (sg + 1), sg, i); return [m, sig, m - sig];
      }
      case 'ta.bb': {
        const len = Math.round(num(A(1))), mult = num(A(2)); const h = win(st(e, () => ({})), num(A(0)), len); if (h.length < len) return [NaN, NaN, NaN];
        const w = h.slice(-len), mu = w.reduce((x, y) => x + y, 0) / len, sd = Math.sqrt(w.reduce((x, y) => x + (y - mu) ** 2, 0) / len);
        return [mu, mu + mult * sd, mu - mult * sd];
      }
      case 'ta.atr': { const len = num(A(0)); const s = st(e, () => ({ cnt: 0, sum: 0 })); return emaStep(s, builtinSeries('ta.tr', i), 1 / len, len, i); }
      case 'ta.tr': return builtinSeries('ta.tr', i);
      case 'ta.cum': { const s = st(e, () => ({ v: 0 })); if (s.at !== i) { s.at = i; s.base = s.v; } s.v = s.base + (na(A(0)) ? 0 : num(A(0))); return s.v; }
      case 'ta.crossover': case 'ta.crossunder': case 'ta.cross': {
        const a = num(A(0)), b = num(A(1)); const s = st(e, () => ({}));
        if (s.at !== i) { s.at = i; s.pa = s.a; s.pb = s.b; } s.a = a; s.b = b;
        const up = s.pa <= s.pb && a > b, dn = s.pa >= s.pb && a < b;
        return f === 'ta.crossover' ? up : f === 'ta.crossunder' ? dn : up || dn;
      }
      case 'ta.rising': case 'ta.falling': {
        const len = Math.round(num(A(1))); const h = win(st(e, () => ({})), num(A(0)), len + 1); if (h.length <= len) return false;
        const cur = h[h.length - 1]; for (let k = 2; k <= len + 1; k++) { const o = h[h.length - k]; if (f === 'ta.rising' ? !(cur > o) : !(cur < o)) return false; } return true;
      }
      case 'ta.barssince': { const s = st(e, () => ({ last: null })); if (truthy(A(0))) s.last = i; return s.last == null ? NaN : i - s.last; }
      case 'ta.valuewhen': {
        const c = truthy(A(0)), v = A(1), occ = Math.round(num(A(2) ?? 0)); const s = st(e, () => ({ list: [] }));
        if (s.at !== i) { s.at = i; if (c) s.list.push(v); if (s.list.length > 200) s.list.shift(); }
        const k = s.list.length - 1 - occ; return k >= 0 ? s.list[k] : NaN;
      }
      case 'ta.pivothigh': case 'ta.pivotlow': {
        const hi = f === 'ta.pivothigh'; const three = e.args.length === 3;
        const src = three ? num(A(0)) : (hi ? bar(i).h : bar(i).l), L = Math.round(num(three ? A(1) : A(0))), R = Math.round(num(three ? A(2) : A(1)));
        const h = win(st(e, () => ({})), src, L + R + 1); if (h.length < L + R + 1) return NaN;
        const w = h.slice(-(L + R + 1)), c = w[L];
        for (let k = 0; k < w.length; k++) if (k !== L && (hi ? w[k] >= c && (k > L || w[k] > c) : w[k] <= c && (k > L || w[k] < c))) return NaN;
        return c;
      }
      case 'ta.stoch': {
        const len = Math.round(num(A(3))); const s = st(e, () => ({ h: {}, l: {} }));
        const hh = win(s.h, num(A(1)), len), ll = win(s.l, num(A(2)), len); if (hh.length < len) return NaN;
        const H = Math.max(...hh.slice(-len)), Lo = Math.min(...ll.slice(-len)); return 100 * (num(A(0)) - Lo) / (H - Lo || NaN);
      }
      case 'ta.cci': {
        const len = Math.round(num(A(1))); const h = win(st(e, () => ({})), num(A(0)), len); if (h.length < len) return NaN;
        const w = h.slice(-len), mu = w.reduce((x, y) => x + y, 0) / len, d = w.reduce((x, y) => x + Math.abs(y - mu), 0) / len;
        return (w[len - 1] - mu) / (0.015 * d);
      }
      case 'ta.mfi': {
        const len = Math.round(num(A(1))); const s = st(e, () => ({ p: {}, n: {}, prev: NaN }));
        const v = num(A(0)), vol = bar(i).v ?? 0; if (s.at2 !== i) { s.at2 = i; s.p0 = s.prev; s.prev = v; }
        const ch = v - s.p0; const pos = win(s.p, ch > 0 ? v * vol : 0, len), neg = win(s.n, ch < 0 ? v * vol : 0, len);
        if (pos.length < len) return NaN; const Pp = sumLast(pos, len), Ng = sumLast(neg, len); return Ng === 0 ? 100 : 100 - 100 / (1 + Pp / Ng);
      }
      case 'ta.linreg': {
        const len = Math.round(num(A(1))), off = Math.round(num(A(2) ?? 0)); const h = win(st(e, () => ({})), num(A(0)), len); if (h.length < len) return NaN;
        const w = h.slice(-len); let sx = 0, sy = 0, sxx = 0, sxy = 0;
        for (let k = 0; k < len; k++) { sx += k; sy += w[k]; sxx += k * k; sxy += k * w[k]; }
        const slope = (len * sxy - sx * sy) / (len * sxx - sx * sx), icp = (sy - slope * sx) / len; return icp + slope * (len - 1 - off);
      }
      case 'ta.vwap': {
        const v = num(A(0)), vol = bar(i).v || 1, d = periodKey(bar(i).t, 'D', tz); const s = st(e, () => ({}));
        if (s.at !== i) { s.at = i; if (s.day !== d) { s.day = d; s.pv0 = 0; s.v0 = 0; } else { s.pv0 = s.pv; s.v0 = s.vv; } }
        s.pv = s.pv0 + v * vol; s.vv = s.v0 + vol; return s.pv / s.vv;
      }
      case 'ta.dmi': {
        const len = num(A(0)), sm = num(A(1)); const s = st(e, () => ({ tr: { cnt: 0, sum: 0 }, p: { cnt: 0, sum: 0 }, m: { cnt: 0, sum: 0 }, a: { cnt: 0, sum: 0 } }));
        const c = bar(i), pv = bar(i - 1); const upm = pv ? c.h - pv.h : 0, dnm = pv ? pv.l - c.l : 0;
        const tr = emaStep(s.tr, builtinSeries('ta.tr', i), 1 / len, len, i);
        const pdi = 100 * emaStep(s.p, upm > dnm && upm > 0 ? upm : 0, 1 / len, len, i) / tr, mdi = 100 * emaStep(s.m, dnm > upm && dnm > 0 ? dnm : 0, 1 / len, len, i) / tr;
        const dx = 100 * Math.abs(pdi - mdi) / (pdi + mdi || NaN); return [pdi, mdi, na(dx) ? NaN : emaStep(s.a, dx, 1 / sm, sm, i)];
      }
      case 'ta.supertrend': {
        const fac = num(A(0)), len = num(A(1)); const s = st(e, () => ({ atr: { cnt: 0, sum: 0 }, up: NaN, dn: NaN, dir: 1, st: NaN }));
        const c = bar(i), atr = emaStep(s.atr, builtinSeries('ta.tr', i), 1 / len, len, i), mid = (c.h + c.l) / 2;
        if (s.at !== i) { s.at = i; s.pup = s.up; s.pdn = s.dn; s.pdir = s.dir; s.pst = s.st; }
        let up = mid - fac * atr, dn = mid + fac * atr; const pc = bar(i - 1)?.c;
        if (!na(s.pup) && pc > s.pup) up = Math.max(up, s.pup); if (!na(s.pdn) && pc < s.pdn) dn = Math.min(dn, s.pdn);
        let dir = s.pdir; if (na(atr)) dir = 1; else if (s.pst === s.pdn) dir = c.c > dn ? -1 : 1; else dir = c.c < up ? 1 : -1;
        s.up = up; s.dn = dn; s.dir = dir; s.st = dir === -1 ? up : dn; return [s.st, dir];
      }
      // ---- keluaran
      case 'plot': {
        const v = N('series', 0), col = N('color', 2), style = N('style', -1, 'line');
        const key = e.id;
        let pl = plotById.get(key);
        if (!pl) { pl = { title: N('title', 1, 'Plot'), v: new Array(n).fill(null), colors: new Array(n).fill(null), width: num(N('linewidth', 3, 1)), style: String(style), offset: Math.round(num(N('offset', -1, 0))) || 0, display: N('display', -1, 'all'), showLast: num(N('show_last', -1, NaN)), base: num(N('histbase', -1, 0)) || 0, joinNa: !!truthy(N('join', -1, false)) }; plotById.set(key, pl); plots.push(pl); }
        const x = num(v), tr = num(N('transp', -1, NaN));
        pl.v[i] = isFinite(x) ? x : null; pl.colors[i] = col === undefined ? (isFinite(tr) ? `rgba(41,98,255,${1 - tr / 100})` : '#2962ff') : (visible(col) ? cssColor(isFinite(tr) && isColor(col) ? { ...col, a: col.a * (1 - tr / 100) } : col) : null);
        return key;
      }
      case 'hline': {
        if (i === 0) hlines.push({ p: num(N('price', 0)), title: N('title', 1, ''), color: cssColor(N('color', 2)) || '#787b86', style: N('linestyle', 3, 'dashed'), width: num(N('linewidth', 4, 1)), id: e.id });
        return 'h' + e.id;
      }
      case 'fill': {
        const a = N('plot1', 0) ?? N('hline1', 0), b = N('plot2', 1) ?? N('hline2', 1);
        let col = N('color', 2); const tr = num(N('transp', -1, NaN));
        const tc = N('top_color', -1), bc = N('bottom_color', -1);
        if (isColor(tc) && isColor(bc)) col = { r: Math.round((tc.r + bc.r) / 2), g: Math.round((tc.g + bc.g) / 2), b: Math.round((tc.b + bc.b) / 2), a: (tc.a + bc.a) / 2 };
        else if (isColor(tc) || isColor(bc)) col = isColor(tc) ? tc : bc;
        if (isColor(col) && isFinite(tr)) col = { ...col, a: col.a * (1 - tr / 100) };
        let fl = fills.find(x => x.id === e.id);
        if (!fl) { fl = { id: e.id, a, b, colors: new Array(n).fill(null) }; fills.push(fl); }
        fl.colors[i] = visible(col) ? cssColor(col) : null; return NaN;
      }
      case 'bgcolor': {
        let c = N('color', 0); const tr = num(N('transp', -1, NaN)), off = Math.round(num(N('offset', 1, 0))) || 0;
        if (isColor(c) && isFinite(tr)) c = { ...c, a: c.a * (1 - tr / 100) };
        if (visible(c) && i + off >= 0 && i + off < n) bgs.set(i + off, cssColor(c)); return NaN;
      }
      case 'plotshape': case 'plotchar': {
        const v = N('series', 0); if (!truthy(v) || na(v)) return NaN;
        const loc = N('location', -1, 'abovebar'), colv = N('color', -1), col = colv === undefined ? '#2962ff' : visible(colv) ? cssColor(colv) : null;
        if (!col) return NaN;
        const shape = N('style', -1, f === 'plotchar' ? null : 'xcross'), text = N('text', -1, '');
        const ch = f === 'plotchar' ? (N('char', -1, '★')) : ({ triangleup: '▲', triangledown: '▼', arrowup: '↑', arrowdown: '↓', circle: '●', cross: '✚', xcross: '✕', diamond: '◆', square: '■', flag: '⚑', labelup: '▲', labeldown: '▼' }[shape] || '●');
        const c = bar(i), above = loc === 'abovebar' || loc === 'top';
        const p = loc === 'absolute' ? num(v) : above ? c.h : c.l;
        const sz = N('size', -1, 'auto'), fs = { tiny: 9, small: 11, normal: 14, large: 18, huge: 24 }[sz];
        const tcol = N('textcolor', -1);
        marks.push({ i: i + (Math.round(num(N('offset', -1, 0))) || 0), p, text: text ? `${ch} ${text}` : ch, color: col, tc: visible(tcol) ? cssColor(tcol) : undefined, pos: loc === 'absolute' ? 'abs' : above ? 'above' : 'below', small: !text, fs });
        return NaN;
      }
      case 'alertcondition': case 'alert': case 'log.info': case 'log.warning': case 'log.error': return NaN;
    }
    const r2 = call2(f, e, A, N, line);
    if (r2 !== NOTFOUND) return r2;
    if (f.startsWith('request.')) throw new PineError(`${f} (data fundamental/ekonomi) belum didukung`, line);
    throw new PineError(`Fungsi "${f}" tidak dikenal atau belum didukung`, line);
  }
  function tfSeconds(tf) {
    const m = /^(\d*)([SDWMH]?)$/i.exec(String(tf)); if (!m) return tfMs / 1e3;
    const k = +(m[1] || 1), u = m[2].toUpperCase();
    return k * ({ S: 1, H: 3600, D: 86400, W: 604800, M: 2629800 }[u] || 60);
  }

  // =============================================================== tambahan: ta.*, keluaran lain, v4
  const NOTFOUND = Symbol('nf');
  const winOf = (e, v, len) => win(st(e, () => ({})), v, len);
  function call2(f, e, A, N, line) {
    switch (f) {
      case 'iff': return truthy(A(0)) ? A(1) : A(2);
      case 'runtime.error': throw new PineError(String(A(0)), line);
      case 'timeframe.from_seconds': { const sec = num(A(0)); return sec % 2592000 === 0 ? `${sec / 2592000}M` : sec % 604800 === 0 ? `${sec / 604800}W` : sec % 86400 === 0 ? `${sec / 86400}D` : sec >= 60 ? String(Math.round(sec / 60)) : `${sec}S`; }
      case 'ticker.new': return `${A(0)}:${A(1)}`;
      case 'ticker.modify': return A(0);
      case 'ticker.standard': return String(A(0) ?? CONST['syminfo.tickerid']).replace('#HA', '');
      case 'ticker.heikinashi': return String(A(0) ?? CONST['syminfo.tickerid']) + '#HA';
      case 'ticker.renko': case 'ticker.kagi': case 'ticker.linebreak': case 'ticker.pointfigure': case 'ticker.inherit': throw new PineError(`${f} belum didukung`, line);
      case 'str.pos': { const k = String(A(0)).indexOf(String(A(1))); return k < 0 ? NaN : k; }
      case 'str.match': { try { const m = new RegExp(String(A(1))).exec(String(A(0))); return m ? m[0] : ''; } catch { return ''; } }
      case 'str.repeat': return Array(Math.max(0, Math.trunc(num(A(1))) || 0)).fill(String(A(0))).join(A(2) ?? '');
      case 'str.trim': return String(A(0)).trim();
      case 'str.format_time': return fmtTime(num(A(0) ?? bar(i).t), A(1) ?? "yyyy-MM-dd'T'HH:mm:ssZ", A(2) ?? tz);
      // ---- ta tambahan
      case 'ta.alma': {
        const len = Math.round(num(A(1))), off = num(N('offset', 2, 0.85)), sig = num(N('sigma', 3, 6)); const h = winOf(e, num(A(0)), len); if (h.length < len) return NaN;
        const m = off * (len - 1), sd = len / sig; let s = 0, ws = 0;
        for (let k = 0; k < len; k++) { const w = Math.exp(-((k - m) ** 2) / (2 * sd * sd)); s += h[h.length - len + k] * w; ws += w; } return s / ws;
      }
      case 'ta.swma': { const h = winOf(e, num(A(0)), 4); if (h.length < 4) return NaN; const w = h.slice(-4); return (w[0] + 2 * w[1] + 2 * w[2] + w[3]) / 6; }
      case 'ta.wpr': { const len = Math.round(num(A(0))); const s = st(e, () => ({ h: {}, l: {} })); const hh = win(s.h, bar(i).h, len), ll = win(s.l, bar(i).l, len); if (hh.length < len) return NaN; const H = Math.max(...hh.slice(-len)), L = Math.min(...ll.slice(-len)); return H === L ? NaN : 100 * (bar(i).c - H) / (H - L); }
      case 'ta.range': { const len = Math.round(num(A(1))); const h = winOf(e, num(A(0)), len); if (h.length < len) return NaN; const w = h.slice(-len); return Math.max(...w) - Math.min(...w); }
      case 'ta.median': case 'ta.mode': case 'ta.percentile_linear_interpolation': case 'ta.percentile_nearest_rank': case 'ta.percentrank': {
        const len = Math.round(num(A(1))); const h = winOf(e, num(A(0)), len + (f === 'ta.percentrank' ? 1 : 0)); if (h.length < len) return NaN;
        if (f === 'ta.percentrank') { if (h.length <= len) return NaN; const cur = h[h.length - 1], prev = h.slice(-len - 1, -1); return 100 * prev.filter(x => x <= cur).length / len; }
        const w = h.slice(-len).filter(x => isFinite(x)).sort((a, b) => a - b); if (!w.length) return NaN;
        if (f === 'ta.median') { const m = w.length >> 1; return w.length % 2 ? w[m] : (w[m - 1] + w[m]) / 2; }
        if (f === 'ta.mode') { const cnt = new Map(); let best = w[0], bc = 0; for (const x of w) { const c = (cnt.get(x) || 0) + 1; cnt.set(x, c); if (c > bc || (c === bc && x < best)) { bc = c; best = x; } } return best; }
        const pct = num(A(2));
        if (f === 'ta.percentile_nearest_rank') return w[Math.max(0, Math.ceil(pct / 100 * w.length) - 1)];
        const pos = (w.length - 1) * pct / 100, lo = Math.floor(pos); return w[lo] + (w[Math.min(w.length - 1, lo + 1)] - w[lo]) * (pos - lo);
      }
      case 'ta.correlation': {
        const len = Math.round(num(A(2))); const s = st(e, () => ({ a: {}, b: {} })); const x = win(s.a, num(A(0)), len), y = win(s.b, num(A(1)), len); if (x.length < len) return NaN;
        const X = x.slice(-len), Y = y.slice(-len), mx = X.reduce((p, q) => p + q, 0) / len, my = Y.reduce((p, q) => p + q, 0) / len;
        let sxy = 0, sxx = 0, syy = 0; for (let k = 0; k < len; k++) { sxy += (X[k] - mx) * (Y[k] - my); sxx += (X[k] - mx) ** 2; syy += (Y[k] - my) ** 2; }
        return sxy / Math.sqrt(sxx * syy);
      }
      case 'ta.cog': { const len = Math.round(num(A(1))); const h = winOf(e, num(A(0)), len); if (h.length < len) return NaN; let nu = 0, de = 0; for (let k = 0; k < len; k++) { const v = h[h.length - 1 - k]; nu += v * (k + 1); de += v; } return -nu / de; }
      case 'ta.cmo': {
        const len = Math.round(num(A(1))); const s = st(e, () => ({ u: {}, d: {} })); if (s.at3 !== i) { s.at3 = i; s.p0 = s.prev; s.prev = num(A(0)); }
        const ch = num(A(0)) - s.p0; const u = win(s.u, ch > 0 ? ch : 0, len), d = win(s.d, ch < 0 ? -ch : 0, len); if (u.length < len || !isFinite(ch)) return NaN;
        const su = sumLast(u, len), sdn = sumLast(d, len); return 100 * (su - sdn) / (su + sdn);
      }
      case 'ta.tsi': {
        const v = num(A(0)), sh = num(A(1)), lg = num(A(2)); const s = st(e, () => ({ a: { cnt: 0, sum: 0 }, b: { cnt: 0, sum: 0 }, c: { cnt: 0, sum: 0 }, d: { cnt: 0, sum: 0 } }));
        if (s.at3 !== i) { s.at3 = i; s.p0 = s.prev; s.prev = v; } const pc = v - s.p0; if (!isFinite(pc)) return NaN;
        const n1 = emaStep(s.b, emaStep(s.a, pc, 2 / (lg + 1), lg, i), 2 / (sh + 1), sh, i), d1 = emaStep(s.d, emaStep(s.c, Math.abs(pc), 2 / (lg + 1), lg, i), 2 / (sh + 1), sh, i);
        return n1 / d1;
      }
      case 'ta.rci': {
        const len = Math.round(num(A(1))); const h = winOf(e, num(A(0)), len); if (h.length < len) return NaN; const w = h.slice(-len);
        const rank = w.map((v, k) => ({ v, k })).sort((a, b) => b.v - a.v); let d = 0; rank.forEach((r, j) => { d += ((len - 1 - r.k) - j) ** 2; });
        return (1 - 6 * d / (len * (len * len - 1))) * 100;
      }
      case 'ta.max': case 'ta.min': { const s = st(e, () => ({ v: NaN })); if (s.at !== i) { s.at = i; s.v0 = s.v; } const v = num(A(0)); s.v = isFinite(s.v0) ? (f === 'ta.max' ? Math.max(s.v0, v) : Math.min(s.v0, v)) : v; return s.v; }
      case 'ta.kc': case 'ta.kcw': {
        const len = num(A(1)), mult = num(A(2)), useTR = A(3) ?? true; const s = st(e, () => ({ a: { cnt: 0, sum: 0 }, b: { cnt: 0, sum: 0 } }));
        const mid = emaStep(s.a, num(A(0)), 2 / (len + 1), len, i), rg = emaStep(s.b, truthy(useTR) ? builtinSeries('ta.tr', i) : bar(i).h - bar(i).l, 2 / (len + 1), len, i);
        const up = mid + rg * mult, lo = mid - rg * mult; return f === 'ta.kc' ? [mid, up, lo] : (up - lo) / mid;
      }
      case 'ta.bbw': {
        const len = Math.round(num(A(1))), mult = num(A(2)); const h = winOf(e, num(A(0)), len); if (h.length < len) return NaN;
        const w = h.slice(-len), mu = w.reduce((x, y) => x + y, 0) / len, sd = Math.sqrt(w.reduce((x, y) => x + (y - mu) ** 2, 0) / len); return (2 * mult * sd) / mu * 100;
      }
      case 'ta.sar': {
        const start = num(A(0)), inc = num(A(1)), mx = num(A(2)); const s = st(e, () => ({}));
        if (s.at !== i) { s.at = i; s.P = { ...(s.cur || {}) }; } const P = s.P, c = bar(i), p = bar(i - 1);
        let r;
        if (!p) r = { sar: NaN, long: true, ep: c.h, af: start, first: true };
        else if (P.first) { const long = c.c > p.c; r = { long, sar: long ? p.l : p.h, ep: long ? c.h : c.l, af: start }; }
        else {
          let { sar, long, ep, af } = P; sar = sar + af * (ep - sar);
          if (long) { sar = Math.min(sar, p.l, bar(i - 2)?.l ?? p.l); if (c.l < sar) { long = false; sar = ep; ep = c.l; af = start; } else if (c.h > ep) { ep = c.h; af = Math.min(mx, af + inc); } }
          else { sar = Math.max(sar, p.h, bar(i - 2)?.h ?? p.h); if (c.h > sar) { long = true; sar = ep; ep = c.h; af = start; } else if (c.l < ep) { ep = c.l; af = Math.min(mx, af + inc); } }
          r = { sar, long, ep, af };
        }
        s.cur = r; return r.sar;
      }
      case 'ta.pivot_point_levels': {
        const type = String(A(0) || 'Traditional'), anchor = truthy(A(1)); const s = st(e, () => ({ lv: new Array(11).fill(NaN), h: -Infinity, l: Infinity, c: NaN }));
        if (s.at !== i) {
          s.at = i;
          if (anchor && isFinite(s.c)) {
            const H = s.h, L = s.l, Cc = s.c, Pp = (H + L + Cc) / 3, R = H - L; let lv;
            if (/fib/i.test(type)) lv = [Pp, Pp + .382 * R, Pp - .382 * R, Pp + .618 * R, Pp - .618 * R, Pp + R, Pp - R, NaN, NaN, NaN, NaN];
            else if (/camarilla/i.test(type)) lv = [Pp, Cc + R * 1.1 / 12, Cc - R * 1.1 / 12, Cc + R * 1.1 / 6, Cc - R * 1.1 / 6, Cc + R * 1.1 / 4, Cc - R * 1.1 / 4, Cc + R * 1.1 / 2, Cc - R * 1.1 / 2, NaN, NaN];
            else if (/woodie/i.test(type)) { const P2 = (H + L + 2 * bar(i).o) / 4; lv = [P2, 2 * P2 - L, 2 * P2 - H, P2 + R, P2 - R, H + 2 * (P2 - L), L - 2 * (H - P2), NaN, NaN, NaN, NaN]; }
            else lv = [Pp, 2 * Pp - L, 2 * Pp - H, Pp + R, Pp - R, H + 2 * (Pp - L), L - 2 * (H - Pp), H + 3 * (Pp - L), L - 3 * (H - Pp), H + 4 * (Pp - L), L - 4 * (H - Pp)];
            s.lv = lv;
          }
          if (anchor) { s.h = -Infinity; s.l = Infinity; }
          s.h = Math.max(s.h, bar(i).h); s.l = Math.min(s.l, bar(i).l); s.c = bar(i).c;
        }
        return { _k: 'array', a: s.lv.slice() };
      }
      // ---- keluaran tambahan
      case 'plotcandle': case 'plotbar': {
        const isBar = f === 'plotbar';
        let pc = pcById.get(e.id);
        if (!pc) { pc = { bar: isBar, o: new Array(n).fill(null), h: new Array(n).fill(null), l: new Array(n).fill(null), c: new Array(n).fill(null), col: new Array(n).fill(null), wick: new Array(n).fill(null), border: new Array(n).fill(null), title: N('title', 4, '') }; pcById.set(e.id, pc); pcs.push(pc); }
        const vals = [A(0), A(1), A(2), A(3)].map(num);
        if (vals.every(isFinite)) { [pc.o[i], pc.h[i], pc.l[i], pc.c[i]] = vals; }
        const col = N('color', 5), wk = N('wickcolor', isBar ? -1 : 6), bd = N('bordercolor', isBar ? -1 : 9);
        const d = vals[3] >= vals[0] ? '#089981' : '#f23645';
        pc.col[i] = col === undefined ? d : visible(col) ? cssColor(col) : null;
        pc.wick[i] = wk === undefined ? pc.col[i] : visible(wk) ? cssColor(wk) : null;
        pc.border[i] = bd === undefined ? pc.col[i] : visible(bd) ? cssColor(bd) : null;
        return NaN;
      }
      case 'barcolor': { const c = N('color', 0), off = Math.round(num(N('offset', 1, 0))) || 0; if (visible(c) && i + off >= 0 && i + off < n) barCols[i + off] = cssColor(c); return NaN; }
      case 'plotarrow': {
        const v = num(N('series', 0)); if (!isFinite(v) || v === 0) return NaN;
        const up = v > 0, cu = N('colorup', 2), cd = N('colordown', 3), col = up ? (cu === undefined ? '#089981' : cssColor(cu)) : (cd === undefined ? '#f23645' : cssColor(cd));
        if (col) marks.push({ i, p: up ? bar(i).l : bar(i).h, text: up ? '⬆' : '⬇', color: col, pos: up ? 'below' : 'above', small: true, fs: 14 });
        return NaN;
      }
    }
    return NOTFOUND;
  }
  function fmtTime(t, fmt, tzz) {
    if (!isFinite(t)) return '';
    const d = localDate(t, tzz), p2 = x => String(x).padStart(2, '0');
    const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return String(fmt).replace(/'([^']*)'|yyyy|yy|MMMM|MMM|MM|M|dd|d|EEEE|EEE|HH|H|hh|h|mm|m|ss|s|a|Z/g, (m, lit) => {
      if (lit !== undefined) return lit;
      switch (m) {
        case 'yyyy': return d.getUTCFullYear(); case 'yy': return String(d.getUTCFullYear()).slice(2);
        case 'MMMM': case 'MMM': return MON[d.getUTCMonth()]; case 'MM': return p2(d.getUTCMonth() + 1); case 'M': return d.getUTCMonth() + 1;
        case 'dd': return p2(d.getUTCDate()); case 'd': return d.getUTCDate(); case 'EEEE': case 'EEE': return DAYS[d.getUTCDay()];
        case 'HH': return p2(d.getUTCHours()); case 'H': return d.getUTCHours();
        case 'hh': return p2(d.getUTCHours() % 12 || 12); case 'h': return d.getUTCHours() % 12 || 12;
        case 'mm': return p2(d.getUTCMinutes()); case 'm': return d.getUTCMinutes(); case 'ss': return p2(d.getUTCSeconds()); case 's': return d.getUTCSeconds();
        case 'a': return d.getUTCHours() < 12 ? 'AM' : 'PM';
        case 'Z': { const o = tzOffset(tzz, t); return (o >= 0 ? '+' : '-') + p2(Math.floor(Math.abs(o) / 60)) + p2(Math.abs(o) % 60); }
      }
      return m;
    });
  }

  // =============================================================== chart.point
  const mkPoint = (time, index, price) => ({ _k: 'udt', _t: 'chart.point', f: { time: num(time), index: num(index), price: num(price) } });
  const isPt = v => v && v._t === 'chart.point';
  function pointFn(m, a, nm) {
    const g = (k, j) => nm[k] !== undefined ? nm[k] : a[j];
    if (m === 'new') return mkPoint(g('time', 0), g('index', 1), g('price', 2));
    if (m === 'from_index') return mkPoint(bar(Math.round(num(g('index', 0))))?.t ?? NaN, g('index', 0), g('price', 1));
    if (m === 'from_time') { const t = num(g('time', 0)); return mkPoint(t, NaN, g('price', 1)); }
    if (m === 'now') return mkPoint(bar(i).t, i, g('price', 0) ?? bar(i).c);
    if (m === 'copy') return isPt(a[0]) ? mkPoint(a[0].f.time, a[0].f.index, a[0].f.price) : NaN;
    return NaN;
  }
  // x dari chart.point sesuai xloc
  const ptX = (p, xl) => xl === 'bar_time' || !isFinite(p.f.index) ? [p.f.time, 'bar_time'] : [p.f.index, 'bar_index'];

  // =============================================================== strategi (backtest sederhana)
  const SM = prog.meta;
  const S = {
    on: !!SM.strategy, initial: num(SM.initial_capital ?? 1e6), qtyType: String(SM.default_qty_type ?? 'fixed'), qtyVal: num(SM.default_qty_value ?? 1),
    pyr: Math.max(1, num(SM.pyramiding ?? 1) || 1), onClose: !!SM.process_orders_on_close, commType: String(SM.commission_type ?? 'percent'), commVal: num(SM.commission_value ?? 0),
    open: [], closed: [], pend: [], exits: new Map(), net: 0, gp: 0, gl: 0, peak: 0, maxDD: 0, comm: 0,
  };
  S.peak = S.initial;
  const posSize = () => S.open.reduce((a, t) => a + t.dir * t.qty, 0);
  const avgPrice = () => { const q = S.open.reduce((a, t) => a + t.qty, 0); return q ? S.open.reduce((a, t) => a + t.price * t.qty, 0) / q : NaN; };
  const openProfit = px => S.open.reduce((a, t) => a + (px - t.price) * t.dir * t.qty, 0);
  const equity = () => S.initial + S.net + openProfit(bar(i)?.c ?? 0);
  const commOf = (px, qty) => S.commType.includes('percent') ? px * qty * S.commVal / 100 : S.commType.includes('contract') ? qty * S.commVal : S.commVal;
  function defQty(px) {
    if (S.qtyType.includes('percent')) return Math.max(0, (equity() * S.qtyVal / 100) / px);
    if (S.qtyType.includes('cash')) return Math.max(0, S.qtyVal / px);
    return S.qtyVal;
  }
  const smark = (dir, entry, text, k) => {
    const c = bar(k); if (!c) return;
    // entri long: panah biru di bawah; entri short: merah di atas; keluar: ungu di sisi berlawanan
    const below = entry ? dir > 0 : dir < 0;
    marks.push({ i: k, p: below ? c.l : c.h, text: `${below ? '▲' : '▼'} ${text}`, color: entry ? (dir > 0 ? '#2962ff' : '#f23645') : '#9c27b0', pos: below ? 'below' : 'above', small: false });
  };
  function closeTrade(t, px, k, comment, qty = t.qty) {
    qty = Math.min(qty, t.qty);
    const cm = commOf(px, qty) + commOf(t.price, qty) * (qty / t.qty) * 0;
    const pnl = (px - t.price) * t.dir * qty - cm;
    S.net += pnl; S.comm += cm; if (pnl >= 0) S.gp += pnl; else S.gl -= pnl;
    S.closed.push({ id: t.id, dir: t.dir, qty, entry: t.price, exit: px, entryBar: t.bar, exitBar: k, entryTime: t.time, exitTime: bar(k)?.t, pnl, exitId: comment || '' });
    t.qty -= qty; if (t.qty <= 1e-12) S.open.splice(S.open.indexOf(t), 1);
    smark(t.dir, false, comment || `Tutup ${t.id}`, k);
  }
  function fillOrder(o, px, k) {
    if (o.kind === 'close' || o.kind === 'close_all') {
      const ts = S.open.filter(t => o.kind === 'close_all' || t.id === o.id);
      for (const t of ts) closeTrade(t, px, k, o.comment || (o.kind === 'close_all' ? 'Tutup semua' : `Tutup ${t.id}`), o.qty != null ? o.qty : o.pct != null ? t.qty * o.pct / 100 : t.qty);
      return;
    }
    let qty = o.qty != null && isFinite(o.qty) ? o.qty : defQty(px);
    if (!(qty > 0)) return;
    const pos = posSize();
    if (o.kind === 'entry') {
      if (pos !== 0 && Math.sign(pos) !== o.dir) for (const t of S.open.slice()) closeTrade(t, px, k, o.comment || o.id);
      else if (pos !== 0 && S.open.filter(t => t.dir === o.dir).length >= S.pyr) return;
    } else { // strategy.order: kurangi posisi berlawanan dulu
      for (const t of S.open.slice()) { if (qty <= 0) break; if (t.dir !== o.dir) { const q = Math.min(qty, t.qty); closeTrade(t, px, k, o.comment || o.id, q); qty -= q; } }
      if (qty <= 1e-12) return;
    }
    S.open.push({ id: o.id, dir: o.dir, qty, price: px, bar: k, time: bar(k)?.t, hi: px, lo: px });
    S.comm += commOf(px, qty); S.net -= commOf(px, qty);
    smark(o.dir, true, `${o.comment || o.id}${qty !== 1 ? ' ' + (+qty.toFixed(4)) : ''}`, k);
  }
  function stratFills(k, phase) {
    const c = bar(k); if (!c) return;
    // order pasar dari bar sebelumnya → harga open (atau close bila process_orders_on_close)
    const rest = [];
    for (const o of S.pend) {
      const market = o.limit == null && o.stop == null;
      if (phase === 'open' && market && o.bar < k) { fillOrder(o, c.o, k); continue; }
      if (phase === 'close' && market && (S.onClose || o.now)) { fillOrder(o, c.c, k); continue; }
      if (phase === 'open' && !market && o.bar < k) {
        let px = null;
        if (o.stop != null) { if (o.dir > 0 ? c.h >= o.stop : c.l <= o.stop) px = o.dir > 0 ? Math.max(c.o, o.stop) : Math.min(c.o, o.stop); }
        else if (o.dir > 0 ? c.l <= o.limit : c.h >= o.limit) px = o.dir > 0 ? Math.min(c.o, o.limit) : Math.max(c.o, o.limit);
        if (px != null) { fillOrder(o, px, k); continue; }
      }
      rest.push(o);
    }
    S.pend = rest;
    if (phase !== 'open') return;
    // braket keluar (stop/limit/profit/loss/trailing)
    for (const ex of S.exits.values()) {
      if (ex.bar >= k) continue;
      for (const t of S.open.slice()) {
        if (ex.from && ex.from !== t.id) continue;
        const tk = tick, d = t.dir;
        const sl = ex.stop ?? (ex.loss != null ? t.price - d * ex.loss * tk : null), tp = ex.limit ?? (ex.profit != null ? t.price + d * ex.profit * tk : null);
        let trail = null;
        if (ex.trailPts != null || ex.trailPrice != null) {
          const act = ex.trailPrice ?? t.price + d * ex.trailPts * tk;
          if (d > 0 ? t.hi >= act : t.lo <= act) trail = d > 0 ? t.hi - (ex.trailOff ?? 0) * tk : t.lo + (ex.trailOff ?? 0) * tk;
        }
        const stp = trail != null ? (sl != null ? (d > 0 ? Math.max(sl, trail) : Math.min(sl, trail)) : trail) : sl;
        const hitS = stp != null && (d > 0 ? c.l <= stp : c.h >= stp), hitT = tp != null && (d > 0 ? c.h >= tp : c.l <= tp);
        const q = ex.qty != null ? ex.qty : ex.pct != null ? t.qty * ex.pct / 100 : t.qty;
        if (hitS && hitT) { const sFirst = Math.abs(c.o - stp) < Math.abs(c.o - tp); sFirst ? closeTrade(t, d > 0 ? Math.min(c.o, stp) : Math.max(c.o, stp), k, ex.comment || ex.id, q) : closeTrade(t, d > 0 ? Math.max(c.o, tp) : Math.min(c.o, tp), k, ex.comment || ex.id, q); }
        else if (hitS) closeTrade(t, d > 0 ? Math.min(c.o, stp) : Math.max(c.o, stp), k, ex.comment || ex.id, q);
        else if (hitT) closeTrade(t, d > 0 ? Math.max(c.o, tp) : Math.min(c.o, tp), k, ex.comment || ex.id, q);
        else { t.hi = Math.max(t.hi, c.h); t.lo = Math.min(t.lo, c.l); }
      }
    }
  }
  function stratTrack() {
    const eq = equity(); S.peak = Math.max(S.peak, eq); S.maxDD = Math.max(S.maxDD, S.peak - eq);
  }
  function stratVar(rest, line) {
    switch (rest) {
      case 'position_size': return posSize();
      case 'position_avg_price': return S.open.length ? avgPrice() : NaN;
      case 'position_entry_name': return S.open.length ? S.open[S.open.length - 1].id : '';
      case 'opentrades': return S.open.length;
      case 'closedtrades': return S.closed.length;
      case 'wintrades': return S.closed.filter(t => t.pnl > 0).length;
      case 'losstrades': return S.closed.filter(t => t.pnl < 0).length;
      case 'eventrades': return S.closed.filter(t => t.pnl === 0).length;
      case 'netprofit': return S.net;
      case 'netprofit_percent': return S.net / S.initial * 100;
      case 'grossprofit': return S.gp; case 'grossloss': return S.gl;
      case 'equity': return equity();
      case 'openprofit': return openProfit(bar(i)?.c ?? 0);
      case 'initial_capital': return S.initial;
      case 'max_drawdown': return S.maxDD;
      case 'account_currency': return 'USD';
      case 'long': return 'long'; case 'short': return 'short';
    }
    void line;
    return rest; // konstanta lain (fixed, cash, percent_of_equity, direction.*, oca.*, commission.* …)
  }
  const STRAT_ARGS = {
    entry: ['id', 'direction', 'qty', 'limit', 'stop', 'oca_name', 'oca_type', 'comment'],
    order: ['id', 'direction', 'qty', 'limit', 'stop', 'oca_name', 'oca_type', 'comment'],
    exit: ['id', 'from_entry', 'qty', 'qty_percent', 'profit', 'limit', 'loss', 'stop', 'trail_price', 'trail_points', 'trail_offset', 'oca_name', 'comment'],
    close: ['id', 'comment', 'qty', 'qty_percent', 'alert_message', 'immediately'],
    close_all: ['comment', 'alert_message', 'immediately'],
    cancel: ['id'],
  };
  const nn = v => v == null || (typeof v === 'number' && !isFinite(v)) ? null : num(v);
  function stratCall(f, e, line) {
    if (f === 'strategy') return NaN;
    const m = f.slice(9);
    const a = e.args.map(evalNode), nm = evalNamed(e);
    const o = STRAT_ARGS[m] ? P(STRAT_ARGS[m], a, nm) : {};
    if ('when' in nm && !truthy(nm.when)) return NaN; // v4
    const dirOf = v => v === 'long' || v === true ? 1 : -1;
    switch (m) {
      case 'entry': case 'order':
        if (!S.on) throw new PineError(`${f} hanya bisa dipakai di skrip strategy()`, line);
        S.pend = S.pend.filter(x => !(x.kind === m && x.id === o.id));
        S.pend.push({ kind: m, id: String(o.id), dir: dirOf(o.direction), qty: nn(o.qty), limit: nn(o.limit), stop: nn(o.stop), comment: o.comment, bar: i });
        return NaN;
      case 'exit':
        S.exits.set(String(o.id), { id: String(o.id), from: o.from_entry ? String(o.from_entry) : '', qty: nn(o.qty), pct: nn(o.qty_percent), profit: nn(o.profit), limit: nn(o.limit), loss: nn(o.loss), stop: nn(o.stop),
          trailPrice: nn(o.trail_price), trailPts: nn(o.trail_points), trailOff: nn(o.trail_offset), comment: o.comment, bar: i });
        return NaN;
      case 'close': if (S.open.some(t => t.id === String(o.id))) S.pend.push({ kind: 'close', id: String(o.id), comment: o.comment, qty: nn(o.qty), pct: nn(o.qty_percent), bar: i, now: truthy(o.immediately) }); return NaN;
      case 'close_all': if (S.open.length) S.pend.push({ kind: 'close_all', comment: o.comment, bar: i, now: truthy(o.immediately) }); return NaN;
      case 'cancel': S.pend = S.pend.filter(x => x.id !== String(o.id)); S.exits.delete(String(o.id)); return NaN;
      case 'cancel_all': S.pend = []; S.exits.clear(); return NaN;
      case 'convert_to_account': case 'convert_to_symbol': return a[0];
      case 'default_entry_qty': return defQty(num(a[0]));
    }
    if (m.startsWith('risk.')) return NaN;
    const k = Math.trunc(num(a[0]));
    if (m.startsWith('opentrades.')) {
      const t = S.open[k]; if (!t) return NaN;
      return { 'opentrades.entry_price': t.price, 'opentrades.entry_bar_index': t.bar, 'opentrades.entry_time': t.time, 'opentrades.size': t.dir * t.qty, 'opentrades.entry_id': t.id,
        'opentrades.profit': (bar(i).c - t.price) * t.dir * t.qty, 'opentrades.commission': 0, 'opentrades.max_runup': NaN, 'opentrades.max_drawdown': NaN }[m] ?? NaN;
    }
    if (m.startsWith('closedtrades.')) {
      const t = S.closed[k]; if (!t) return NaN;
      return { 'closedtrades.entry_price': t.entry, 'closedtrades.exit_price': t.exit, 'closedtrades.entry_bar_index': t.entryBar, 'closedtrades.exit_bar_index': t.exitBar,
        'closedtrades.entry_time': t.entryTime, 'closedtrades.exit_time': t.exitTime, 'closedtrades.profit': t.pnl, 'closedtrades.size': t.dir * t.qty, 'closedtrades.entry_id': t.id,
        'closedtrades.exit_id': t.exitId, 'closedtrades.commission': 0 }[m] ?? NaN;
    }
    warn.add(`${f} diabaikan`);
    return NaN;
  }

  // =============================================================== request.security
  const secRuns = new Map();
  const root = ctx.root || { candles, tfMs, symbol: ctx.symbol, broker: ctx.broker };
  const normSym = x => String(x || '').toUpperCase().replace(/[^A-Z0-9._]/g, '');
  function resolveSym(sv) {
    let str = String(na(sv) ? '' : sv); const ha = str.includes('#HA'); str = str.replace('#HA', '');
    const rb = root.broker || '', rs = normSym(root.symbol);
    if (!str) return { broker: rb, symbol: rs, ha, key: `${rb}:${rs}${ha ? '#HA' : ''}`, same: true };
    let pre = '', sym = str; if (str.includes(':')) [pre, sym] = str.split(':');
    sym = normSym(sym);
    let broker = rb || 'oanda';
    if (/^BINANCE/i.test(pre)) broker = 'binance';
    else if (/^mt_/i.test(pre)) broker = pre.toLowerCase();
    else if (pre && pre.toLowerCase() !== rb.toLowerCase() && !/^LOKI$/i.test(pre)) broker = /USDT$/.test(sym) ? 'binance' : rb && rb !== 'binance' ? rb : 'oanda';
    if (broker === 'binance' && /USD$/.test(sym)) sym += 'T';
    const same = sym === rs && (!rb || broker === rb);
    return { broker, symbol: sym, ha, key: `${broker}:${sym}${ha ? '#HA' : ''}`, same };
  }
  const appTf = ms => { const sec = Math.round(ms / 1e3); if (sec % 2629800 === 0 || sec % 2592000 === 0) return `${Math.round(sec / 2629800) || 1}M`; if (sec % 604800 === 0) return `${sec / 604800}W`; if (sec % 86400 === 0) return `${sec / 86400}D`; if (sec % 3600 === 0) return `${sec / 3600}h`; if (sec % 60 === 0) return `${sec / 60}m`; return `${sec}s`; };
  function aggregate(cs, tf) {
    const out = []; let cur = null, key = null;
    for (const c of cs) {
      const k = periodStart(c.t, tf, tz);
      if (k !== key) { key = k; cur = { t: k, o: c.o, h: c.h, l: c.l, c: c.c, v: c.v || 0 }; out.push(cur); }
      else { cur.h = Math.max(cur.h, c.h); cur.l = Math.min(cur.l, c.l); cur.c = c.c; cur.v += c.v || 0; }
    }
    return out;
  }
  function heikin(cs) {
    const out = []; let po, pc;
    for (const c of cs) {
      const hc = (c.o + c.h + c.l + c.c) / 4, ho = po === undefined ? (c.o + c.c) / 2 : (po + pc) / 2;
      out.push({ t: c.t, o: ho, h: Math.max(c.h, ho, hc), l: Math.min(c.l, ho, hc), c: hc, v: c.v }); po = ho; pc = hc;
    }
    return out;
  }
  const lastLE = (arr, t) => { let lo = 0, hi = arr.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (arr[m] <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; };
  function secCandles(sym, tf, ms, line) {
    let agg = null;
    if (sym.same && ms >= root.tfMs - 1000) agg = Math.abs(ms - root.tfMs) < 1000 ? root.candles : aggregate(root.candles, tf);
    const ext = ctx.data ? ctx.data(sym.broker, sym.symbol, appTf(ms)) : null;
    if (ext && ext.error && !agg) throw new PineError(`Data ${sym.symbol} (${tf}) tidak tersedia: ${ext.error}`, line);
    let arr = ext && ext.candles && ext.candles.length ? ext.candles : null;
    if (arr && agg && agg.length) arr = [...arr.filter(c => c.t < agg[0].t), ...agg];
    else if (!arr) arr = agg;
    if (ext && ext.loading) pendingData.add(`${sym.symbol} ${tf}`);
    if (!arr) return null;
    return sym.ha ? heikin(arr) : arr;
  }
  function security(e, f, line) {
    const low = f === 'request.security_lower_tf';
    const names = low ? ['symbol', 'timeframe', 'expression'] : ['symbol', 'timeframe', 'expression', 'gaps', 'lookahead'];
    const g = (k, j) => e.named[k] !== undefined ? e.named[k] : e.args[j];
    const exprNode = g('expression', 2); if (!exprNode) throw new PineError(`${f}: argumen expression wajib`, line);
    const symV = g('symbol', 0) ? evalNode(g('symbol', 0)) : '', tfV = g('timeframe', 1) ? evalNode(g('timeframe', 1)) : '';
    const sym = resolveSym(symV), tf = !tfV || na(tfV) ? tfStr : String(tfV), ms = tfSeconds(tf) * 1e3;
    const ckey = path + '/' + e.id, key = `${sym.key}|${tf}`;
    if (ctx.capture === key) {
      const v = evalNode(exprNode);
      let arr = capture.get(ckey); if (!arr) { arr = []; capture.set(ckey, arr); } arr[i] = v;
      return low ? { _k: 'array', a: [v] } : v;
    }
    if (!low && sym.same && !sym.ha && Math.abs(ms - tfMs) < 1000 && !ctx.capture) return evalNode(exprNode);
    void names;
    let R = secRuns.get(key);
    if (!R) {
      if ((ctx.depth || 0) >= 2) return NaN;
      const cs = secCandles(sym, tf, ms, line);
      if (!cs || !cs.length) { pendingData.add(`${sym.symbol} ${tf}`); return low ? { _k: 'array', a: [] } : NaN; }
      const r = run(prog, cs, params, { ...ctx, tfMs: ms, capture: key, depth: (ctx.depth || 0) + 1, symbol: sym.symbol, broker: sym.broker, root, data: ctx.data });
      R = { times: cs.map(c => c.t), cap: r._cap }; secRuns.set(key, R);
    }
    const vals = R.cap.get(ckey) || [];
    const T = bar(i).t;
    if (low) {
      const a = []; let k = lastLE(R.times, T - 1) + 1;
      for (; k < R.times.length && R.times[k] < T + tfMs; k++) if (vals[k] !== undefined) a.push(vals[k]);
      return { _k: 'array', a };
    }
    let k;
    if (ms < tfMs - 1000) k = lastLE(R.times, T + tfMs - 1);
    else {
      k = lastLE(R.times, T);
      const look = String(e.named.lookahead !== undefined ? evalNode(e.named.lookahead) : e.args[4] ? evalNode(e.args[4]) : '');
      if (!/on/.test(look) && k >= 0) { const nb = bar(i + 1); if (nb && lastLE(R.times, nb.t) === k) k -= 1; }
    }
    if (k < 0) return NaN;
    const gaps = String(e.named.gaps !== undefined ? evalNode(e.named.gaps) : e.args[3] ? evalNode(e.args[3]) : '');
    if (/gaps_on/.test(gaps)) { const s = st(e, () => ({})); if (s.at !== i) { s.at = i; s.pk = s.k; s.k = k; } if (s.pk === k) return NaN; }
    const v = vals[k]; return v === undefined ? NaN : v;
  }

  // ---- loop per bar
  for (i = 0; i < n; i++) {
    for (const v of vars.values()) if (v.isVar && v.inited && v.hist[i] === undefined) v.hist[i] = v.hist[i - 1];
    try {
      if (S.on) stratFills(i, 'open');
      execBody(ast);
      if (S.on) { stratFills(i, 'close'); stratTrack(); }
    } catch (err) {
      if (err instanceof Break || err instanceof Continue) throw new PineError('break/continue di luar loop', curLine);
      if (err instanceof PineError) { if (!err.line) err.line = curLine; throw err; }
      if (err instanceof RangeError && /call stack/i.test(err.message)) throw new PineError('Rekursi terlalu dalam (fungsi memanggil dirinya sendiri?)', curLine);
      throw new PineError(err.message || String(err), curLine);
    }
  }

  // ---- susun hasil indikator
  const out = { lines: [], hist: [], levels: [], bands: [], marks, bg: null, warnings: [...warn] };
  const shift = (arr, off) => off ? arr.map((_, k) => arr[k - off] ?? null) : arr;
  for (const pl of plots) {
    if (pl.display === 'none' || pl.display === 0 || (typeof pl.display === 'number' && !(pl.display & 1))) continue;
    const v = shift(pl.v, pl.offset), colors = shift(pl.colors, pl.offset);
    if (pl.showLast > 0) for (let k = 0; k < n - pl.showLast; k++) v[k] = null;
    const base = colors.find(c => c) || '#2962ff';
    const uniform = colors.every((c, k) => c === base || v[k] == null);
    if (pl.style.includes('histogram') || pl.style.includes('columns')) out.hist.push({ v, colors: colors.map(c => c || 'rgba(0,0,0,0)'), label: pl.title, base: pl.base, cols: pl.style.includes('columns') });
    else {
      const ln = { v, color: base, width: Math.max(1, pl.width), label: pl.title };
      if (!uniform) ln.colors = colors;
      if (pl.style.includes('circles') || pl.style.includes('cross')) ln.dots = true;
      if (pl.style.includes('step')) ln.step = true;
      if (pl.joinNa || pl.style === 'line' || pl.style === 'style_line') ln.bridge = true;
      if (pl.style.includes('area')) out.bands.push({ a: v, b: v.map(x => x == null ? null : 0), colors: colors.map(c => c ? fade(c, 0.2) : null) });
      out.lines.push(ln);
    }
  }
  const hl = new Map();
  for (const h of hlines) {
    out.levels.push({ p: h.p, color: h.color, dash: h.style === 'solid' ? [] : h.style === 'dotted' ? [1, 3] : [4, 4] });
    hl.set('h' + h.id, h.p);
  }
  const seriesOf = ref => {
    if (typeof ref === 'string' && hl.has(ref)) { const p = hl.get(ref); return new Array(n).fill(p); }
    const pl = plotById.get(ref); return pl ? shift(pl.v, pl.offset) : null;
  };
  for (const f of fills) {
    const a = seriesOf(f.a), b = seriesOf(f.b);
    if (a && b) out.bands.push({ a, b, colors: f.colors });
  }
  if (bgs.size) { out.bg = new Array(n).fill(null); for (const [k, c] of bgs) out.bg[k] = c; }

  // objek gambar → koordinat indeks bar
  const times = candles.map(c => c.t);
  const tIdx = t => {
    if (!isFinite(t) || !n) return NaN;
    if (t <= times[0]) return (t - times[0]) / tfMs;
    if (t >= times[n - 1]) return n - 1 + (t - times[n - 1]) / tfMs;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (times[mid] <= t) lo = mid; else hi = mid; }
    return lo + (t - times[lo]) / (times[hi] - times[lo]);
  };
  const X = (x, xloc) => xloc === 'bar_time' ? tIdx(x) : x;
  const live = k => objs[k].filter(o => !o.del);
  const ob = {
    boxes: live('box').map(b => ({ x1: X(b.left, b.xloc), x2: X(b.right, b.xloc), top: b.top, bot: b.bottom, bg: b.bgcolor, border: b.border_color, bw: b.border_width, bs: b.border_style, ext: b.extend,
      text: b.text, tc: b.text_color, ts: b.text_size, ha: b.text_halign, va: b.text_valign })).filter(b => isFinite(b.x1) && isFinite(b.x2) && isFinite(b.top) && isFinite(b.bot)),
    lines: live('line').map(l => ({ x1: X(l.x1, l.xloc), x2: X(l.x2, l.xloc), y1: l.y1, y2: l.y2, color: l.color, width: l.width, style: l.style, ext: l.extend }))
      .filter(l => l.color && isFinite(l.x1) && isFinite(l.x2) && isFinite(l.y1) && isFinite(l.y2)),
    labels: live('label').map(l => {
      const x = X(l.x, l.xloc), c = candles[Math.max(0, Math.min(n - 1, Math.round(x)))];
      const y = l.yloc === 'abovebar' ? c?.h : l.yloc === 'belowbar' ? c?.l : l.y;
      return { x, y, text: l.text, color: l.color, tc: l.textcolor, style: String(l.style), size: l.size, pos: l.yloc, tip: l.tooltip || '' };
    }).filter(l => isFinite(l.x) && isFinite(l.y)),
  };
  const lineXY = l => l && !l.del ? { x1: X(l.x1, l.xloc), x2: X(l.x2, l.xloc), y1: l.y1, y2: l.y2, ext: l.extend } : null;
  ob.fills = live('linefill').map(f => ({ a: lineXY(f.l1), b: lineXY(f.l2), color: f.color })).filter(f => f.a && f.b && f.color);
  ob.polys = live('polyline').map(pl => ({ pts: pl.pts.map(q => ({ x: pl.xloc === 'bar_time' || !isFinite(q.index) ? tIdx(q.time) : q.index, y: q.price })).filter(q => isFinite(q.x) && isFinite(q.y)),
    curved: pl.curved, closed: pl.closed, color: pl.color, fill: pl.fill, style: pl.style, width: pl.width })).filter(pl => pl.pts.length > 1);
  if (ob.boxes.length || ob.lines.length || ob.labels.length || ob.fills.length || ob.polys.length) out.objs = ob;
  // tabel: satu per posisi (yang terakhir dibuat)
  const tpos = new Map(); for (const t of tables) if (!t.del) tpos.set(t.pos, t);
  if (tpos.size) out.tables = [...tpos.values()].map(t => ({ pos: t.pos, cols: t.cols, rows: t.rows, bg: t.bg, frame: t.frame, fw: t.fw, border: t.border, bw: t.bw, cells: [...t.cells].map(([k, c]) => { const [cc, rr] = k.split(',').map(Number); return { c: cc, r: rr, ...c }; }), merges: t.merges }));
  if (pcs.length) out.candles = pcs.map(pc => ({ bar: pc.bar, o: pc.o, h: pc.h, l: pc.l, c: pc.c, col: pc.col, wick: pc.wick, border: pc.border, label: pc.title }));
  if (barCols.some(Boolean)) out.barColors = barCols;
  if (S.on) {
    const cl = S.closed, wins = cl.filter(t => t.pnl > 0).length;
    out.strategy = { net: S.net, netPct: S.net / S.initial * 100, trades: cl.length, wins, winRate: cl.length ? wins / cl.length * 100 : NaN, pf: S.gl ? S.gp / S.gl : NaN,
      maxDD: S.maxDD, open: S.open.length, pos: posSize(), equity: equity(), initial: S.initial, list: cl.slice(-100) };
  }
  if (pendingData.size) out.pending = [...pendingData];
  if (prog.meta.mtf) out.warnings.push('Parameter timeframe di indicator() diabaikan — dihitung pada timeframe chart');
  if (ctx.capture) out._cap = capture;
  return out;
}
const fade = (c, a) => { const m = /rgba?\((\d+),(\d+),(\d+)/.exec(c); return m ? `rgba(${m[1]},${m[2]},${m[3]},${a})` : c; };
function sumLast(h, len) { let s = 0; for (let k = h.length - len; k < h.length; k++) s += h[k]; return s; }
function wmaLast(h, len) {
  if (h.length < len || len < 1) return NaN;
  let s = 0, w = 0; for (let k = 0; k < len; k++) { const v = h[h.length - 1 - k]; s += v * (len - k); w += len - k; } return s / w;
}
// EMA/RMA bertahap: nilai awal = SMA dari len data pertama (seperti Pine); dipanggil berulang dalam satu bar → hasil sama
function emaStep(s, v, alpha, len, bi) {
  if (s.bi !== bi) { s.bi = bi; s.cnt0 = s.cnt; s.sum0 = s.sum; s.e0 = s.e; }
  else { s.cnt = s.cnt0; s.sum = s.sum0; s.e = s.e0; }
  if (na(v)) return s.e ?? NaN;
  if (s.cnt < len) { s.cnt++; s.sum += v; if (s.cnt === len) s.e = s.sum / len; return s.cnt === len ? s.e : NaN; }
  s.e = alpha * v + (1 - alpha) * s.e; return s.e;
}
function collectDecls(body) {
  const out = new Set();
  const walk = b => {
    for (const s of b || []) {
      if (s.k === 'decl') out.add(s.n);
      if (s.k === 'tdecl') s.ns.forEach(x => out.add(x));
      if (s.k === 'for') out.add(s.v);
      if (s.k === 'forin') { if (s.v1) out.add(s.v1); out.add(s.v2); }
      if (s.body) walk(s.body); if (s.els) walk(s.els);
    }
  };
  walk(body); return [...out];
}

export const TEMPLATE = owner => `// This Pine Script® code is subject to the terms of the Mozilla Public License 2.0 at https://mozilla.org/MPL/2.0/
// © ${owner || 'saya'}

//@version=6
indicator("Skrip saya")
plot(close)
`;
