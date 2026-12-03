// MT5 Bridge — skrip Python kecil (folder bridge/) yang berjalan di PC/VPS Windows bersama terminal MetaTrader 5
// yang sudah login (mis. akun demo OANDA). Gratis: tidak perlu MetaApi.
//   GET {url}/ping                                   → { ok, account, server, company }
//   GET {url}/candles?symbol=&alt=&tf=&count=&to=    → { symbol, candles: [{ t, o, h, l, c, v }] }   (t = ms UTC)
//   GET {url}/symbols?q=                             → [{ name, desc, digits }]
// Kunci dikirim di header X-Key.
import { ALIAS } from './metaapi.js';

const TF = new Set([60, 120, 180, 240, 300, 360, 600, 720, 900, 1200, 1800, 3600, 7200, 10800, 14400, 21600, 28800, 43200, 86400, 604800]);
const norm = s => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
export const bridgeUrl = u => {
  let s = String(u || '').trim().replace(/\/+$/, '');
  if (s && !/^https?:\/\//i.test(s)) s = 'http://' + s;
  return s;
};

export async function bridgeReq(cfg, path, params = {}) {
  const base = bridgeUrl(cfg.url);
  if (!base) throw new Error('Alamat MT5 Bridge belum diisi');
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, String(v)]));
  let r;
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl && setTimeout(() => ctl.abort(), 25000);
  try { r = await fetch(`${base}${path}${q.size ? '?' + q : ''}`, { headers: { 'X-Key': cfg.key || '', Accept: 'application/json' }, signal: ctl?.signal }); }
  catch { throw new Error('MT5 Bridge tidak dapat dihubungi — pastikan VPS menyala, skrip bridge berjalan, dan port dibuka di firewall'); }
  finally { if (timer) clearTimeout(timer); }
  const text = await r.text();
  let j = null; try { j = text ? JSON.parse(text) : null; } catch { /* */ }
  if (!r.ok) {
    if (r.status === 401 || r.status === 403) throw new Error('MT5 Bridge: kunci salah');
    const e = new Error(`MT5 Bridge: ${j?.error || text.slice(0, 160) || r.statusText}`);
    e.notFound = r.status === 404;
    throw e;
  }
  return j;
}

export const bridge = {
  name: 'bridge',
  configured: cfg => !!cfg?.url,
  bases: [...TF],
  supports: s => s === '1M' || TF.has(s),
  async candles(cfg, sym, tf, count, to) {
    const base = norm(sym.symbol);
    const alt = sym.custom ? '' : (ALIAS[base] || []).join(',');
    const j = await bridgeReq(cfg, '/candles', { symbol: sym.custom ? sym.symbol : base, alt, tf: tf.month ? '1M' : tf.sec, count: Math.min(count, 5000), to: to || '' });
    return (j?.candles || []).map(c => ({ t: +c.t, o: +c.o, h: +c.h, l: +c.l, c: +c.c, v: +(c.v || 0) })).filter(c => isFinite(c.t));
  },
};
