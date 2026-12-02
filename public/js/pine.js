// Penerjemah Pine Script (subset) untuk indikator buatan sendiri.
// Mendukung: indicator()/study(), input.*, var/varip, :=, += -= *= /=, if/else if/else, for..to..by, while, switch,
// ternary, fungsi buatan sendiri (=>), tuple [a, b] = f(), riwayat x[n], na/nz, math.*, ta.*, color.*, str.tostring,
// plot, hline, fill, bgcolor, plotshape, plotchar, label.new (sebagai penanda).
// Hasil kompilasi dipakai sebagai indikator biasa (lihat indicators.js: lines/hist/levels/bands/marks/bg).

// ---------------------------------------------------------------- Lexer
const KW = new Set(['if', 'else', 'for', 'to', 'by', 'while', 'var', 'varip', 'and', 'or', 'not', 'true', 'false', 'switch', 'break', 'continue', 'in', 'import', 'export', 'method', 'type']);
const TYPES = new Set(['int', 'float', 'bool', 'color', 'string', 'series', 'simple', 'const', 'input', 'label', 'line', 'box', 'table', 'array', 'matrix', 'map']);

export class PineError extends Error {
  constructor(msg, line) { super(msg); this.line = line; }
}

function lex(src) {
  const toks = [], lines = src.replace(/\r/g, '').split('\n');
  const indents = [0];
  let depth = 0; // ( [ — baris baru diabaikan di dalam kurung
  let contIndent = null; // lanjutan baris (indentasi bukan kelipatan 4)
  for (let ln = 0; ln < lines.length; ln++) {
    const raw = lines[ln].replace(/\t/g, '    ');
    const lineNo = ln + 1;
    const code = stripComment(raw);
    if (!code.trim()) continue;
    const ind = code.match(/^ */)[0].length;
    if (depth === 0) {
      const last = toks[toks.length - 1];
      const prevOp = last && last.t === 'op' && /^(\+|-|\*|\/|%|==|!=|<=|>=|<|>|and|or|\?|:|=|:=|,|=>)$/.test(last.v) && last.v !== '=>';
      // baris lanjutan: indentasi bukan kelipatan 4 dari blok saat ini, atau baris sebelumnya diakhiri operator
      if (toks.length && last.t !== 'nl' && (prevOp || (ind > indents[indents.length - 1] && (ind - indents[indents.length - 1]) % 4 !== 0))) {
        contIndent = ind;
      } else {
        if (toks.length && last.t !== 'nl') toks.push({ t: 'nl', line: lineNo - 1 });
        if (ind > indents[indents.length - 1]) { indents.push(ind); toks.push({ t: 'indent', line: lineNo }); }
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
      if ((m = rest.match(/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?/))) { toks.push({ t: 'color', v: m[0], line: lineNo }); i += m[0].length; continue; }
      if ((m = rest.match(/^(\d+\.?\d*([eE][+-]?\d+)?|\.\d+([eE][+-]?\d+)?)/))) { toks.push({ t: 'num', v: parseFloat(m[0]), line: lineNo }); i += m[0].length; continue; }
      if (c === '"' || c === "'") {
        let j = i + 1, s = '';
        while (j < code.length && code[j] !== c) { if (code[j] === '\\' && j + 1 < code.length) { j++; s += code[j] === 'n' ? '\n' : code[j]; } else s += code[j]; j++; }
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
    void contIndent;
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
  const peek = (o = 0) => toks[p + o];
  const at = (t, v) => { const k = toks[p]; return k.t === t && (v === undefined || k.v === v); };
  const eat = (t, v) => { if (!at(t, v)) { const k = toks[p]; throw new PineError(`Diharapkan ${v || t}, ditemukan ${k.v ?? k.t}`, k.line); } return toks[p++]; };
  const opt = (t, v) => at(t, v) ? toks[p++] : null;
  const node = (k, line, o) => ({ k, line, id: ++NID, ...o });
  const skipNl = () => { while (at('nl')) p++; };

  function block() {
    skipNl(); eat('indent');
    const body = [];
    while (!at('dedent') && !at('eof')) { body.push(stmt()); skipNl(); }
    opt('dedent');
    return body;
  }
  function blockOrExpr() {
    if (at('nl')) return block();
    const e = stmt(); return [e];
  }

  function stmt() {
    const t = peek();
    if (t.t === 'kw' && (t.v === 'import' || t.v === 'type' || t.v === 'method' || t.v === 'export')) throw new PineError(`"${t.v}" belum didukung`, t.line);
    if (t.t === 'kw' && t.v === 'if') return ifStmt();
    if (t.t === 'kw' && t.v === 'for') {
      p++;
      if (at('op', '[')) throw new PineError('"for ... in" belum didukung', t.line);
      const v = eat('id').v; eat('op', '='); const a = expr(); eat('kw', 'to'); const b = expr();
      const by = opt('kw', 'by') ? expr() : null;
      if (at('kw', 'in')) throw new PineError('"for ... in" belum didukung', t.line);
      return node('for', t.line, { v, a, b, by, body: block() });
    }
    if (t.t === 'kw' && t.v === 'while') { p++; const c = expr(); return node('while', t.line, { c, body: block() }); }
    if (t.t === 'kw' && (t.v === 'break' || t.v === 'continue')) { p++; return node(t.v, t.line); }
    // fungsi buatan sendiri: nama(a, b) =>
    if (t.t === 'id' && peek(1).t === 'op' && peek(1).v === '(' && isFuncDef()) {
      const name = eat('id').v; eat('op', '(');
      const params = [];
      while (!at('op', ')')) {
        while (at('id') && TYPES.has(peek().v) && peek(1).t === 'id') p++;
        const pn = eat('id').v; let def = null;
        if (opt('op', '=')) def = expr();
        params.push({ n: pn, def });
        if (!opt('op', ',')) break;
      }
      eat('op', ')'); eat('op', '=>');
      return node('fn', t.line, { name, params, body: blockOrExpr() });
    }
    // deklarasi: [var] [tipe] nama = expr
    let save = p, isVar = null;
    if (t.t === 'kw' && (t.v === 'var' || t.v === 'varip')) { isVar = t.v; p++; }
    while (at('id') && TYPES.has(peek().v) && (peek(1).t === 'id' || (peek(1).t === 'op' && peek(1).v === '<'))) {
      p++;
      if (opt('op', '<')) { while (!opt('op', '>')) p++; }
    }
    if (at('id') && peek(1).t === 'op' && peek(1).v === '=') {
      const n = eat('id').v; eat('op', '=');
      return node('decl', t.line, { n, isVar, e: valueExpr() });
    }
    if (isVar) throw new PineError('Deklarasi var tidak valid', t.line);
    p = save;
    // tuple: [a, b] = f()
    if (at('op', '[') && isTupleDecl()) {
      eat('op', '['); const ns = [];
      while (!at('op', ']')) { ns.push(eat('id').v); if (!opt('op', ',')) break; }
      eat('op', ']'); eat('op', '=');
      return node('tdecl', t.line, { ns, e: valueExpr() });
    }
    // penugasan ulang
    if (at('id') && peek(1).t === 'op' && /^(:=|\+=|-=|\*=|\/=|%=)$/.test(peek(1).v)) {
      const n = eat('id').v, op = eat('op').v;
      return node('assign', t.line, { n, op, e: valueExpr() });
    }
    return node('expr', t.line, { e: valueExpr() });
  }
  function isFuncDef() {
    let q = p + 2, d = 1;
    while (toks[q] && d > 0) { if (toks[q].t === 'op' && toks[q].v === '(') d++; else if (toks[q].t === 'op' && toks[q].v === ')') d--; q++; if (toks[q - 1]?.t === 'nl') return false; }
    return toks[q] && toks[q].t === 'op' && toks[q].v === '=>';
  }
  function isTupleDecl() {
    let q = p + 1;
    while (toks[q] && !(toks[q].t === 'op' && toks[q].v === ']')) { if (toks[q].t === 'nl') return false; q++; }
    return toks[q + 1] && toks[q + 1].t === 'op' && toks[q + 1].v === '=';
  }
  // nilai: ekspresi biasa atau if/switch sebagai ekspresi
  function valueExpr() {
    if (at('kw', 'if')) return ifStmt(true);
    if (at('kw', 'switch')) return switchExpr();
    return expr();
  }
  function ifStmt() {
    const t = eat('kw', 'if'); const c = expr();
    const body = block(); let els = null;
    skipNlPeekElse();
    if (opt('kw', 'else')) {
      if (at('kw', 'if')) els = [ifStmt()];
      else els = block();
    }
    return node('if', t.line, { c, body, els });
  }
  function skipNlPeekElse() {
    let q = p; while (toks[q] && toks[q].t === 'nl') q++;
    if (toks[q] && toks[q].t === 'kw' && toks[q].v === 'else') p = q;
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
  function postfix() {
    let e = primary();
    for (;;) {
      if (at('op', '(') && (e.k === 'id')) {
        const t = eat('op', '('); const args = [], named = {};
        while (!at('op', ')')) {
          if (at('id') && peek(1).t === 'op' && peek(1).v === '=' ) { const k = eat('id').v; eat('op', '='); named[k] = expr(); }
          else args.push(expr());
          if (!opt('op', ',')) break;
        }
        eat('op', ')');
        e = node('call', t.line, { f: e.v, args, named });
      } else if (at('op', '[')) {
        const t = eat('op', '['); const i = expr(); eat('op', ']');
        e = node('idx', t.line, { e, i });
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
    if (t.t === 'id') { p++; return node('id', t.line, { v: t.v }); }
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
  while (!at('eof')) { if (at('dedent') || at('indent')) { throw new PineError('Indentasi tidak terduga', peek().line); } body.push(stmt()); skipNl(); }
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
export const cssColor = c => isColor(c) ? `rgba(${c.r},${c.g},${c.b},${+c.a.toFixed(3)})` : (typeof c === 'string' ? c : null);

// ---------------------------------------------------------------- Runtime
const na = v => v == null || (typeof v === 'number' && !isFinite(v));
const num = v => na(v) ? NaN : +v;
const SRC_NAMES = ['open', 'high', 'low', 'close', 'hl2', 'hlc3', 'ohlc4', 'hlcc4', 'volume'];

class Break { }
class Continue { }

// Analisis statis: meta indicator() & daftar input
function scanMeta(ast) {
  const meta = { title: 'Skrip saya', short: '', overlay: false, inputs: [], strategy: false };
  const constVal = e => {
    if (!e) return undefined;
    if (e.k === 'lit') return e.v;
    if (e.k === 'un' && e.op === '-' && e.e.k === 'lit') return -e.e.v;
    if (e.k === 'id' && SRC_NAMES.includes(e.v)) return e.v;
    if (e.k === 'id' && e.v.startsWith('color.') && COLORS[e.v.slice(6)]) return C(COLORS[e.v.slice(6)]);
    if (e.k === 'call' && (e.f === 'color.new' || e.f === 'color.rgb')) return undefined;
    if (e.k === 'tuple') return e.items.map(constVal);
    return undefined;
  };
  const visit = n => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(visit);
    if (n.k === 'call') {
      if (n.f === 'indicator' || n.f === 'study' || n.f === 'strategy') {
        meta.title = constVal(n.args[0] ?? n.named.title) ?? meta.title;
        meta.short = constVal(n.args[1] ?? n.named.shorttitle) ?? '';
        meta.overlay = !!(constVal(n.args[2] ?? n.named.overlay) ?? false);
        meta.strategy = n.f === 'strategy';
      }
      if (n.f === 'input' || n.f.startsWith('input.')) {
        const kind = n.f === 'input' ? 'auto' : n.f.slice(6);
        const def = constVal(n.args[0] ?? n.named.defval);
        const title = constVal(n.args[1] ?? n.named.title) ?? `Input ${meta.inputs.length + 1}`;
        meta.inputs.push({ id: n.id, kind, def, title, minval: constVal(n.named.minval), maxval: constVal(n.named.maxval), step: constVal(n.named.step), options: constVal(n.named.options) });
      }
    }
    for (const k of Object.keys(n)) if (k !== 'k' && k !== 'line' && k !== 'id') visit(n[k]);
  };
  visit(ast);
  return meta;
}

export function compile(code) {
  const ast = parse(lex(code));
  const meta = scanMeta(ast);
  // parameter untuk dialog pengaturan indikator
  const params = meta.inputs.map((inp, k) => {
    const key = 'in' + k;
    let kind = inp.kind;
    if (kind === 'auto') kind = SRC_NAMES.includes(inp.def) ? 'source' : typeof inp.def === 'boolean' ? 'bool' : isColor(inp.def) ? 'color' : typeof inp.def === 'string' ? 'string' : 'float';
    if (kind === 'source') return { key, label: inp.title, type: 'select', def: inp.def || 'close', options: SRC_NAMES.slice(0, 8) };
    if (kind === 'bool') return { key, label: inp.title, type: 'bool', def: !!inp.def };
    if (kind === 'color') return { key, label: inp.title, type: 'color', def: cssHex(inp.def) || '#2962ff' };
    if ((kind === 'string' || kind === 'timeframe' || kind === 'session') && Array.isArray(inp.options)) return { key, label: inp.title, type: 'select', def: inp.def, options: inp.options };
    if (kind === 'string' || kind === 'text_area' || kind === 'symbol' || kind === 'timeframe' || kind === 'session') return { key, label: inp.title, type: 'text', def: inp.def ?? '' };
    const isInt = kind === 'int';
    return { key, label: inp.title, type: 'number', def: typeof inp.def === 'number' ? inp.def : 0, min: inp.minval ?? (isInt ? 1 : -1e9), max: inp.maxval ?? 1e9, step: inp.step ?? (isInt ? 1 : 0.1) };
  });
  const inputKey = Object.fromEntries(meta.inputs.map((inp, k) => [inp.id, 'in' + k]));
  return { ast, meta, params, inputKey };
}
function cssHex(c) {
  if (!isColor(c)) return null;
  const h = x => x.toString(16).padStart(2, '0');
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`;
}

// Menjalankan skrip pada daftar candle, menghasilkan objek hasil indikator
export function run(prog, candles, params = {}, ctx = {}) {
  const n = candles.length;
  const { ast, inputKey } = prog;
  const vars = new Map(); // nama → { hist: [], isVar }
  const fns = new Map();
  const state = new Map(); // status per pemanggilan ta.* (berdasarkan jalur pemanggilan)
  const exprHist = new Map(); // riwayat ekspresi umum untuk x[n]
  const plots = [], plotById = new Map(), hlines = [], fills = [], bgs = new Map(), marks = [], warn = new Set();
  let i = 0, path = '';
  let steps = 0;
  const MAX_STEPS = 6e6;
  const tick = line => { if (++steps > MAX_STEPS) throw new PineError('Skrip terlalu berat (loop terlalu banyak)', line); };

  const bar = k => candles[k];
  const builtinSeries = (name, k) => {
    const c = bar(k); if (!c) return NaN;
    switch (name) {
      case 'open': return c.o; case 'high': return c.h; case 'low': return c.l; case 'close': return c.c;
      case 'volume': return c.v ?? NaN; case 'hl2': return (c.h + c.l) / 2; case 'hlc3': return (c.h + c.l + c.c) / 3;
      case 'ohlc4': return (c.o + c.h + c.l + c.c) / 4; case 'hlcc4': return (c.h + c.l + 2 * c.c) / 4;
      case 'time': case 'time_close': return c.t; case 'bar_index': return k;
      case 'year': return new Date(c.t).getFullYear(); case 'month': return new Date(c.t).getMonth() + 1;
      case 'dayofmonth': return new Date(c.t).getDate(); case 'dayofweek': return new Date(c.t).getDay() + 1;
      case 'hour': return new Date(c.t).getHours(); case 'minute': return new Date(c.t).getMinutes();
      case 'ta.tr': { const p = bar(k - 1); return p ? Math.max(c.h - c.l, Math.abs(c.h - p.c), Math.abs(c.l - p.c)) : c.h - c.l; }
    }
    return undefined;
  };
  const CONST = {
    na: NaN, 'math.pi': Math.PI, 'math.e': Math.E, 'barstate.islast': () => i === n - 1, 'barstate.isfirst': () => i === 0,
    'barstate.isconfirmed': () => i < n - 1, 'barstate.isrealtime': () => i === n - 1, 'barstate.islastconfirmedhistory': () => i === n - 2,
    last_bar_index: n - 1, 'timeframe.period': '', 'timeframe.isintraday': (ctx.tfMs || 0) < 86400e3, 'timeframe.isdaily': (ctx.tfMs || 0) === 86400e3,
    'timeframe.multiplier': Math.round((ctx.tfMs || 60e3) / 60e3), 'syminfo.mintick': ctx.tick || 0.01, 'syminfo.ticker': ctx.symbol || '',
  };
  for (const [k, h] of Object.entries(COLORS)) CONST['color.' + k] = C(h);
  for (const k of ['style_line', 'style_linebr', 'style_stepline', 'style_histogram', 'style_columns', 'style_circles', 'style_cross', 'style_area', 'style_areabr', 'style_stepline_diamond']) CONST['plot.' + k] = k.slice(6);
  for (const k of ['style_solid', 'style_dashed', 'style_dotted']) CONST['hline.' + k] = k.slice(6);
  for (const k of ['abovebar', 'belowbar', 'top', 'bottom', 'absolute']) CONST['location.' + k] = k;
  for (const k of ['triangleup', 'triangledown', 'arrowup', 'arrowdown', 'circle', 'cross', 'xcross', 'diamond', 'square', 'flag', 'labelup', 'labeldown']) CONST['shape.' + k] = k;
  for (const k of ['tiny', 'small', 'normal', 'large', 'huge', 'auto']) CONST['size.' + k] = k;
  for (const k of ['style_label_up', 'style_label_down', 'style_label_center', 'style_none']) CONST['label.' + k] = k;
  for (const k of ['line', 'histogram', 'columns', 'circles', 'cross', 'area']) CONST['plot.style_' + k] ||= k;
  CONST['display.all'] = 'all'; CONST['display.none'] = 'none';
  CONST['xloc.bar_index'] = 'bar_index'; CONST['yloc.price'] = 'price'; CONST['yloc.abovebar'] = 'abovebar'; CONST['yloc.belowbar'] = 'belowbar';
  CONST['format.price'] = 'price'; CONST['format.percent'] = 'percent'; CONST['format.volume'] = 'volume';

  const getVar = (name, k, line) => {
    const v = vars.get(name);
    if (v) return k < 0 ? NaN : v.hist[k] === undefined ? NaN : v.hist[k];
    const b = builtinSeries(name, k);
    if (b !== undefined) return b;
    if (name in CONST) { const c = CONST[name]; return typeof c === 'function' ? c() : c; }
    if (fns.has(name)) return name;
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
    tick(e.line);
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
          case '+': return typeof a === 'string' || typeof b === 'string' ? `${a}${b}` : num(a) + num(b);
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
        if (!(off >= 0)) throw new PineError('Indeks riwayat harus angka ≥ 0', e.line);
        if (e.e.k === 'id' && (vars.has(e.e.v) || builtinSeries(e.e.v, 0) !== undefined)) return getVar(e.e.v, i - off, e.line);
        // ekspresi umum: simpan riwayatnya
        const key = path + '/' + e.id;
        let h = exprHist.get(key); if (!h) { h = []; exprHist.set(key, h); }
        h[i] = evalNode(e.e);
        const v = h[i - off]; return v === undefined ? NaN : v;
      }
      case 'call': return call(e);
      case 'if': return execIf(e);
      case 'switch': return execSwitch(e);
    }
    throw new PineError('Ekspresi tidak didukung', e.line);
  }
  const truthy = v => !(v === false || v == null || (typeof v === 'number' && (v === 0 || !isFinite(v))));
  const eqv = (a, b) => isColor(a) && isColor(b) ? cssColor(a) === cssColor(b) : (typeof a === 'number' && typeof b === 'number' ? a === b : a === b);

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
  function setVar(name, v, line, decl = false, isVar = null) {
    let s = vars.get(name);
    if (!s) {
      if (!decl) throw new PineError(`Variabel "${name}" belum dideklarasikan`, line);
      s = { hist: [], isVar }; vars.set(name, s);
    }
    s.hist[i] = v;
  }
  function exec(s) {
    tick(s.line);
    switch (s.k) {
      case 'decl': {
        const ex = vars.get(s.n);
        if (s.isVar && ex && ex.inited) return ex.hist[i];
        const v = evalNode(s.e);
        setVar(s.n, v, s.line, true, s.isVar);
        if (s.isVar) vars.get(s.n).inited = true;
        return v;
      }
      case 'tdecl': {
        const v = evalNode(s.e);
        if (!Array.isArray(v)) throw new PineError('Sisi kanan bukan tuple', s.line);
        s.ns.forEach((nm, k) => { if (nm !== '_') setVar(nm, v[k], s.line, true); });
        return v;
      }
      case 'assign': {
        const cur = getVar(s.n, i, s.line), v = evalNode(s.e);
        const nv = s.op === ':=' ? v : s.op === '+=' ? (typeof cur === 'string' ? cur + v : num(cur) + num(v)) : s.op === '-=' ? num(cur) - num(v) : s.op === '*=' ? num(cur) * num(v) : s.op === '/=' ? num(cur) / num(v) : num(cur) % num(v);
        setVar(s.n, nv, s.line);
        return nv;
      }
      case 'expr': return evalNode(s.e);
      case 'if': return execIf(s);
      case 'fn': fns.set(s.name, s); return NaN;
      case 'for': {
        const a = num(evalNode(s.a)), b = num(evalNode(s.b));
        let step = s.by ? Math.abs(num(evalNode(s.by))) : 1; if (!(step > 0)) step = 1;
        const dir = b >= a ? 1 : -1; let last = NaN, guard = 0;
        for (let x = a; dir > 0 ? x <= b : x >= b; x += step * dir) {
          if (++guard > 100000) throw new PineError('Loop terlalu panjang', s.line);
          setVar(s.v, x, s.line, true);
          try { last = execBody(s.body); } catch (err) { if (err instanceof Break) break; if (err instanceof Continue) continue; throw err; }
        }
        return last;
      }
      case 'while': {
        let last = NaN, guard = 0;
        while (truthy(evalNode(s.c))) {
          if (++guard > 100000) throw new PineError('Loop terlalu panjang', s.line);
          try { last = execBody(s.body); } catch (err) { if (err instanceof Break) break; if (err instanceof Continue) continue; throw err; }
        }
        return last;
      }
      case 'break': throw new Break();
      case 'continue': throw new Continue();
    }
    return NaN;
  }

  // ---- fungsi bawaan
  function call(e) {
    const f = e.f, line = e.line;
    const A = k => e.args[k] !== undefined ? evalNode(e.args[k]) : undefined;
    const N = (name, k, def) => e.named[name] !== undefined ? evalNode(e.named[name]) : e.args[k] !== undefined ? evalNode(e.args[k]) : def;
    // fungsi buatan sendiri
    if (fns.has(f)) {
      const fd = fns.get(f);
      const vals = fd.params.map((p, k) => e.named[p.n] !== undefined ? evalNode(e.named[p.n]) : e.args[k] !== undefined ? evalNode(e.args[k]) : p.def ? evalNode(p.def) : NaN);
      const savedPath = path, saved = [];
      path = path + '/' + e.id;
      fd.params.forEach((p, k) => { saved.push([p.n, vars.get(p.n)]); const sv = vars.get('§' + path + p.n) || { hist: [] }; vars.set('§' + path + p.n, sv); sv.hist[i] = vals[k]; vars.set(p.n, sv); });
      // variabel lokal fungsi: simpan & pulihkan agar tidak bentrok dengan variabel global bernama sama
      const localNames = collectDecls(fd.body), savedLocals = localNames.map(nm => [nm, vars.get(nm)]);
      for (const nm of localNames) { const sv = vars.get('§' + path + nm) || { hist: [] }; vars.set('§' + path + nm, sv); vars.set(nm, sv); }
      try { return execBody(fd.body); }
      finally {
        path = savedPath;
        for (const [nm, v] of savedLocals) v ? vars.set(nm, v) : vars.delete(nm);
        for (const [nm, v] of saved) v ? vars.set(nm, v) : vars.delete(nm);
      }
    }
    // input
    if (f === 'input' || f.startsWith('input.')) {
      const key = inputKey[e.id]; let v = params[key];
      if (v === undefined) v = A(0) ?? evalNode(e.named.defval);
      if (f === 'input.source' || (f === 'input' && SRC_NAMES.includes(v))) return typeof v === 'string' ? getVar(v, i, line) : v;
      if (f === 'input.color' || isColor(A(0))) return typeof v === 'string' ? hexColor(v.length === 7 ? v : '#2962ff') : v;
      if (f === 'input.int') return Math.round(num(v));
      return v;
    }
    switch (f) {
      case 'indicator': case 'study': case 'strategy': return NaN;
      case 'na': return na(A(0));
      case 'nz': { const v = A(0); return na(v) ? (A(1) ?? 0) : v; }
      case 'fixnan': { const s = st(e, () => ({})); const v = A(0); if (!na(v)) s.v = v; return s.v ?? NaN; }
      case 'int': { const v = num(A(0)); return isFinite(v) ? Math.trunc(v) : NaN; }
      case 'float': return num(A(0));
      case 'bool': return truthy(A(0));
      case 'str.tostring': { const v = A(0), fmt = A(1); if (typeof v !== 'number') return String(v); if (!isFinite(v)) return 'NaN'; if (typeof fmt === 'string' && /#/.test(fmt)) { const d = (fmt.split('.')[1] || '').length; return v.toFixed(d); } return String(+v.toFixed(8)); }
      case 'str.format': { const tpl = String(A(0)); const args = e.args.slice(1).map(evalNode); return tpl.replace(/\{(\d+)[^}]*\}/g, (_, k) => { const v = args[+k]; return typeof v === 'number' ? String(+v.toFixed(6)) : String(v); }); }
      case 'str.length': return String(A(0)).length;
      case 'str.contains': return String(A(0)).includes(String(A(1)));
      case 'str.upper': return String(A(0)).toUpperCase();
      case 'str.lower': return String(A(0)).toLowerCase();
      // ---- warna
      case 'color.new': { const c = A(0), t = num(A(1) ?? 0); return isColor(c) ? { ...c, a: Math.max(0, Math.min(1, 1 - t / 100)) } : c; }
      case 'color.rgb': return { r: num(A(0)), g: num(A(1)), b: num(A(2)), a: 1 - num(A(3) ?? 0) / 100 };
      case 'color.r': return A(0)?.r; case 'color.g': return A(0)?.g; case 'color.b': return A(0)?.b; case 'color.t': return 100 - (A(0)?.a ?? 1) * 100;
      case 'color.from_gradient': {
        const v = num(A(0)), lo = num(A(1)), hi = num(A(2)), c0 = A(3), c1 = A(4);
        const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo || 1)));
        return { r: Math.round(c0.r + (c1.r - c0.r) * t), g: Math.round(c0.g + (c1.g - c0.g) * t), b: Math.round(c0.b + (c1.b - c0.b) * t), a: c0.a + (c1.a - c0.a) * t };
      }
      // ---- math
      case 'math.abs': return Math.abs(num(A(0)));
      case 'math.max': return Math.max(...e.args.map(a => num(evalNode(a))));
      case 'math.min': return Math.min(...e.args.map(a => num(evalNode(a))));
      case 'math.avg': { const v = e.args.map(a => num(evalNode(a))); return v.reduce((x, y) => x + y, 0) / v.length; }
      case 'math.round': { const v = num(A(0)), pr = A(1); return pr == null ? Math.round(v) : Math.round(v * 10 ** pr) / 10 ** pr; }
      case 'math.round_to_mintick': { const t = CONST['syminfo.mintick']; return Math.round(num(A(0)) / t) * t; }
      case 'math.floor': return Math.floor(num(A(0)));
      case 'math.ceil': return Math.ceil(num(A(0)));
      case 'math.sqrt': return Math.sqrt(num(A(0)));
      case 'math.pow': return Math.pow(num(A(0)), num(A(1)));
      case 'math.log': return Math.log(num(A(0)));
      case 'math.log10': return Math.log10(num(A(0)));
      case 'math.exp': return Math.exp(num(A(0)));
      case 'math.sign': return Math.sign(num(A(0)));
      case 'math.sin': return Math.sin(num(A(0))); case 'math.cos': return Math.cos(num(A(0))); case 'math.tan': return Math.tan(num(A(0)));
      case 'math.atan': return Math.atan(num(A(0)));
      case 'math.sum': { const len = Math.round(num(A(1))); const h = win(st(e, () => ({})), num(A(0)), len); return h.length < len ? NaN : sumLast(h, len); }
      // ---- ta
      case 'ta.sma': { const len = Math.round(num(A(1))); const h = win(st(e, () => ({})), num(A(0)), len); return h.length < len ? NaN : sumLast(h, len) / len; }
      case 'ta.ema': { const v = num(A(0)), len = num(A(1)); const s = st(e, () => ({ cnt: 0, sum: 0 })); return emaStep(s, v, 2 / (len + 1), len); }
      case 'ta.rma': { const v = num(A(0)), len = num(A(1)); const s = st(e, () => ({ cnt: 0, sum: 0 })); return emaStep(s, v, 1 / len, len); }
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
        const w = h.slice(-len), m = w.reduce((x, y) => x + y, 0) / len;
        if (f === 'ta.dev') return w.reduce((x, y) => x + Math.abs(y - m), 0) / len;
        const vr = w.reduce((x, y) => x + (y - m) ** 2, 0) / len; return f === 'ta.stdev' ? Math.sqrt(vr) : vr;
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
      case 'ta.change': { const len = Math.round(num(A(1) ?? 1)); const h = win(st(e, () => ({})), num(A(0)), len + 1); return h.length <= len ? NaN : h[h.length - 1] - h[h.length - 1 - len]; }
      case 'ta.mom': { const len = Math.round(num(A(1))); const h = win(st(e, () => ({})), num(A(0)), len + 1); return h.length <= len ? NaN : h[h.length - 1] - h[h.length - 1 - len]; }
      case 'ta.roc': { const len = Math.round(num(A(1))); const h = win(st(e, () => ({})), num(A(0)), len + 1); if (h.length <= len) return NaN; const p = h[h.length - 1 - len]; return 100 * (h[h.length - 1] - p) / p; }
      case 'ta.rsi': {
        const v = num(A(0)), len = num(A(1)); const s = st(e, () => ({ up: { cnt: 0, sum: 0 }, dn: { cnt: 0, sum: 0 }, prev: NaN }));
        if (s.at !== i) { s.at = i; s.p0 = s.prev; s.prev = v; }
        const ch = v - s.p0; if (!isFinite(ch)) return NaN;
        const u = emaStep(s.up, Math.max(ch, 0), 1 / len, len), d = emaStep(s.dn, Math.max(-ch, 0), 1 / len, len);
        return na(u) || na(d) ? NaN : d === 0 ? 100 : u === 0 ? 0 : 100 - 100 / (1 + u / d);
      }
      case 'ta.macd': {
        const v = num(A(0)), fl = num(A(1)), sl = num(A(2)), sg = num(A(3)); const s = st(e, () => ({ f: { cnt: 0, sum: 0 }, s: { cnt: 0, sum: 0 }, g: { cnt: 0, sum: 0 } }));
        const m = emaStep(s.f, v, 2 / (fl + 1), fl) - emaStep(s.s, v, 2 / (sl + 1), sl);
        const sig = na(m) ? NaN : emaStep(s.g, m, 2 / (sg + 1), sg); return [m, sig, m - sig];
      }
      case 'ta.bb': {
        const len = Math.round(num(A(1))), mult = num(A(2)); const h = win(st(e, () => ({})), num(A(0)), len); if (h.length < len) return [NaN, NaN, NaN];
        const w = h.slice(-len), m = w.reduce((x, y) => x + y, 0) / len, sd = Math.sqrt(w.reduce((x, y) => x + (y - m) ** 2, 0) / len);
        return [m, m + mult * sd, m - mult * sd];
      }
      case 'ta.atr': { const len = num(A(0)); const s = st(e, () => ({ cnt: 0, sum: 0 })); return emaStep(s, builtinSeries('ta.tr', i), 1 / len, len); }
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
        const w = h.slice(-len), m = w.reduce((x, y) => x + y, 0) / len, d = w.reduce((x, y) => x + Math.abs(y - m), 0) / len;
        return (w[len - 1] - m) / (0.015 * d);
      }
      case 'ta.mfi': {
        const len = Math.round(num(A(1))); const s = st(e, () => ({ p: {}, n: {}, prev: NaN }));
        const v = num(A(0)), vol = bar(i).v ?? 0; if (s.at2 !== i) { s.at2 = i; s.p0 = s.prev; s.prev = v; }
        const ch = v - s.p0; const pos = win(s.p, ch > 0 ? v * vol : 0, len), neg = win(s.n, ch < 0 ? v * vol : 0, len);
        if (pos.length < len) return NaN; const P = sumLast(pos, len), Ng = sumLast(neg, len); return Ng === 0 ? 100 : 100 - 100 / (1 + P / Ng);
      }
      case 'ta.linreg': {
        const len = Math.round(num(A(1))), off = Math.round(num(A(2) ?? 0)); const h = win(st(e, () => ({})), num(A(0)), len); if (h.length < len) return NaN;
        const w = h.slice(-len); let sx = 0, sy = 0, sxx = 0, sxy = 0;
        for (let k = 0; k < len; k++) { sx += k; sy += w[k]; sxx += k * k; sxy += k * w[k]; }
        const slope = (len * sxy - sx * sy) / (len * sxx - sx * sx), icp = (sy - slope * sx) / len; return icp + slope * (len - 1 - off);
      }
      case 'ta.vwap': {
        const v = num(A(0)), vol = bar(i).v || 1, d = new Date(bar(i).t).toDateString(); const s = st(e, () => ({}));
        if (s.at !== i) { s.at = i; if (s.day !== d) { s.day = d; s.pv0 = 0; s.v0 = 0; } else { s.pv0 = s.pv; s.v0 = s.vv; } }
        s.pv = s.pv0 + v * vol; s.vv = s.v0 + vol; return s.pv / s.vv;
      }
      case 'ta.dmi': {
        const len = num(A(0)), sm = num(A(1)); const s = st(e, () => ({ tr: { cnt: 0, sum: 0 }, p: { cnt: 0, sum: 0 }, m: { cnt: 0, sum: 0 }, a: { cnt: 0, sum: 0 } }));
        const c = bar(i), pv = bar(i - 1); const upm = pv ? c.h - pv.h : 0, dnm = pv ? pv.l - c.l : 0;
        const tr = emaStep(s.tr, builtinSeries('ta.tr', i), 1 / len, len);
        const pdi = 100 * emaStep(s.p, upm > dnm && upm > 0 ? upm : 0, 1 / len, len) / tr, mdi = 100 * emaStep(s.m, dnm > upm && dnm > 0 ? dnm : 0, 1 / len, len) / tr;
        const dx = 100 * Math.abs(pdi - mdi) / (pdi + mdi || NaN); return [pdi, mdi, na(dx) ? NaN : emaStep(s.a, dx, 1 / sm, sm)];
      }
      case 'ta.supertrend': {
        const fac = num(A(0)), len = num(A(1)); const s = st(e, () => ({ atr: { cnt: 0, sum: 0 }, up: NaN, dn: NaN, dir: 1, st: NaN }));
        const c = bar(i), atr = emaStep(s.atr, builtinSeries('ta.tr', i), 1 / len, len), mid = (c.h + c.l) / 2;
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
        if (!pl) { pl = { title: N('title', 1, 'Plot'), v: new Array(n).fill(null), colors: new Array(n).fill(null), width: num(N('linewidth', 3, 1)), style: String(style), offset: Math.round(num(N('offset', -1, 0))) || 0, display: N('display', -1, 'all') }; plotById.set(key, pl); plots.push(pl); }
        const x = num(v); pl.v[i] = isFinite(x) ? x : null; pl.colors[i] = cssColor(col) || null;
        return key;
      }
      case 'hline': {
        if (i === 0) hlines.push({ p: num(N('price', 0)), title: N('title', 1, ''), color: cssColor(N('color', 2)) || '#787b86', style: N('linestyle', 3, 'dashed'), width: num(N('linewidth', 4, 1)), id: e.id });
        return 'h' + e.id;
      }
      case 'fill': {
        const a = N('plot1', 0) ?? N('hline1', 0), b = N('plot2', 1) ?? N('hline2', 1), col = N('color', 2);
        let fl = fills.find(x => x.id === e.id);
        if (!fl) { fl = { id: e.id, a, b, colors: new Array(n).fill(null) }; fills.push(fl); }
        fl.colors[i] = cssColor(col); return NaN;
      }
      case 'bgcolor': { const c = cssColor(N('color', 0)); if (c) bgs.set(i, c); return NaN; }
      case 'plotshape': case 'plotchar': case 'plotarrow': {
        const v = N('series', 0); if (!truthy(v) || na(v)) return NaN;
        const loc = N('location', -1, f === 'plotchar' ? 'abovebar' : 'abovebar'), col = cssColor(N('color', -1)) || '#2962ff';
        const shape = N('style', -1, f === 'plotchar' ? null : 'xcross'), text = N('text', -1, '');
        const ch = f === 'plotchar' ? (N('char', -1, '★')) : ({ triangleup: '▲', triangledown: '▼', arrowup: '↑', arrowdown: '↓', circle: '●', cross: '✚', xcross: '✕', diamond: '◆', square: '■', flag: '⚑', labelup: '▲', labeldown: '▼' }[shape] || '●');
        const c = bar(i), above = loc === 'abovebar' || loc === 'top';
        const p = loc === 'absolute' ? num(v) : above ? c.h : c.l;
        marks.push({ i, p, text: text ? `${ch} ${text}` : ch, color: col, pos: above ? 'above' : 'below', small: !text });
        return NaN;
      }
      case 'label.new': {
        const x = Math.round(num(N('x', 0, i))), y = num(N('y', 1)), text = String(N('text', 2, '') ?? ''), style = N('style', -1, 'style_label_down');
        const bg = cssColor(N('color', -1)) || '#2962ff';
        if (x >= 0 && x < n && text) marks.push({ i: x, p: isFinite(y) ? y : bar(x).h, text, color: bg, pos: String(style).includes('up') ? 'below' : 'above', small: false, lbl: true });
        return NaN;
      }
      case 'barcolor': case 'alertcondition': case 'alert': case 'log.info': case 'log.warning': case 'log.error': return NaN;
      case 'label.delete': case 'label.set_text': case 'label.set_xy': case 'line.new': case 'line.delete': case 'line.set_xy1': case 'line.set_xy2': case 'box.new': case 'box.delete':
        warn.add(`${f} belum ditampilkan`); return NaN;
      case 'request.security': throw new PineError('request.security (data timeframe/simbol lain) belum didukung', line);
    }
    if (f.startsWith('strategy.')) throw new PineError('Strategi (strategy.*) belum didukung — gunakan indicator()', line);
    if (f.startsWith('array.') || f.startsWith('matrix.') || f.startsWith('map.')) throw new PineError(`${f} belum didukung`, line);
    if (f.startsWith('table.')) { warn.add('table.* belum ditampilkan'); return NaN; }
    throw new PineError(`Fungsi "${f}" tidak dikenal atau belum didukung`, line);
  }

  // ---- loop per bar
  for (i = 0; i < n; i++) {
    for (const v of vars.values()) if (v.isVar && v.inited && v.hist[i] === undefined) v.hist[i] = v.hist[i - 1];
    try { execBody(ast); }
    catch (err) {
      if (err instanceof Break || err instanceof Continue) throw new PineError('break/continue di luar loop', 0);
      if (err instanceof PineError) throw err;
      throw new PineError(err.message || String(err), 0);
    }
  }

  // ---- susun hasil indikator
  const out = { lines: [], hist: [], levels: [], bands: [], marks, bg: null, warnings: [...warn] };
  const shift = (arr, off) => off ? arr.map((_, k) => arr[k - off] ?? null) : arr;
  const plotRef = new Map();
  for (const pl of plots) {
    if (pl.display === 'none') continue;
    const v = shift(pl.v, pl.offset), colors = shift(pl.colors, pl.offset);
    const base = colors.find(c => c) || '#2962ff';
    const uniform = colors.every(c => !c || c === base);
    if (pl.style.includes('histogram') || pl.style.includes('columns')) out.hist.push({ v, colors: colors.map(c => c || base), label: pl.title });
    else {
      const ln = { v, color: base, width: Math.max(1, pl.width), label: pl.title };
      if (!uniform) ln.colors = colors;
      if (pl.style.includes('circles') || pl.style.includes('cross')) ln.dots = true;
      if (pl.style.includes('step')) ln.step = true;
      if (pl.style.includes('area')) out.bands.push({ a: v, b: v.map(x => x == null ? null : 0), colors: colors.map(c => fade(c || base, 0.2)) });
      out.lines.push(ln);
    }
    plotRef.set(pl, v);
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
    if (a && b) out.bands.push({ a, b, colors: f.colors, fill: f.colors.find(c => c) || 'rgba(41,98,255,.1)' });
  }
  if (bgs.size) { out.bg = new Array(n).fill(null); for (const [k, c] of bgs) out.bg[k] = c; }
  return out;
}
const fade = (c, a) => { const m = /rgba?\((\d+),(\d+),(\d+)/.exec(c); return m ? `rgba(${m[1]},${m[2]},${m[3]},${a})` : c; };
function sumLast(h, len) { let s = 0; for (let k = h.length - len; k < h.length; k++) s += h[k]; return s; }
function wmaLast(h, len) {
  if (h.length < len || len < 1) return NaN;
  let s = 0, w = 0; for (let k = 0; k < len; k++) { const v = h[h.length - 1 - k]; s += v * (len - k); w += len - k; } return s / w;
}
// EMA/RMA bertahap: nilai awal = SMA dari len data pertama (seperti Pine)
function emaStep(s, v, alpha, len) {
  if (na(v)) return s.e ?? NaN;
  if (s.at !== undefined && s.atI === s.atCur) { /* tidak dipakai */ }
  if (s.cnt < len) { s.cnt++; s.sum += v; if (s.cnt === len) s.e = s.sum / len; return s.cnt === len ? s.e : NaN; }
  s.e = alpha * v + (1 - alpha) * s.e; return s.e;
}
function collectDecls(body) {
  const out = new Set();
  const walk = b => { for (const s of b || []) { if (s.k === 'decl') out.add(s.n); if (s.k === 'tdecl') s.ns.forEach(x => out.add(x)); if (s.body) walk(s.body); if (s.els) walk(s.els); } };
  walk(body); return [...out];
}

export const TEMPLATE = owner => `// This Pine Script® code is subject to the terms of the Mozilla Public License 2.0 at https://mozilla.org/MPL/2.0/
// © ${owner || 'saya'}

//@version=6
indicator("Skrip saya")
plot(close)
`;
