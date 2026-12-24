// Exness Trader API (exness-api.com) — riwayat candle resmi dari akun trading Exness.
//   1) GET {gateway}/v1/trading/access-point?account_id=ID            → { access_point }   (disimpan di cache)
//   2) GET {access_point}/v1/market-data/accounts/{ID}/candles?instrument=&timeframe=&from=&count=
//   3) GET {access_point}/v1/configuration/accounts/{ID}/instruments   → { instruments: [...] }
//   4) GET {access_point}/v1/configuration/accounts/{ID}/limits        → max_candles_per_request
// Setiap request ditandatangani Ed25519 (header EXN-*). Private key hanya boleh dipakai di server (dashboard admin).
import { ALIAS } from './metaapi.js';

const TF = { 60: 'M1', 180: 'M3', 300: 'M5', 600: 'M10', 900: 'M15', 1800: 'M30', 3600: 'H1', 7200: 'H2', 14400: 'H4', 86400: 'D1', 604800: 'W1' };
const EMPTY_HASH = '47DEQpj8HBSa-_TImW-5JCeuQeRkm5NMpJWZG3hSuFU'; // SHA-256 dari body kosong
const norm = s => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
const enc = new TextEncoder();

const b64url = bytes => {
  let s = ''; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64 = s => Uint8Array.from(atob(s.replace(/\s+/g, '')), c => c.charCodeAt(0));
const fromHex = h => Uint8Array.from(h.match(/../g).map(x => parseInt(x, 16)));

// private key: 128 karakter hex (seed 32 byte + public key 32 byte) dari Key Management, atau PEM PKCS#8
const keyCache = new Map();
async function signingKey(text) {
  const t = String(text || '').trim();
  if (keyCache.has(t)) return keyCache.get(t);
  if (!globalThis.crypto?.subtle) throw new Error('Exness: perangkat ini tidak mendukung tanda tangan Ed25519');
  let pkcs8;
  if (/^-----BEGIN PRIVATE KEY-----/.test(t)) pkcs8 = fromB64(t.replace(/-----[^-]+-----/g, ''));
  else if (/^[0-9a-fA-F]{128}$/.test(t) || /^[0-9a-fA-F]{64}$/.test(t)) {
    const seed = fromHex(t.slice(0, 64));
    pkcs8 = new Uint8Array([...fromHex('302e020100300506032b657004220420'), ...seed]);
  } else throw new Error('Exness: private key harus 128 karakter hex (dari Key Management) atau PEM');
  let key;
  try { key = await crypto.subtle.importKey('pkcs8', pkcs8, { name: 'Ed25519' }, false, ['sign']); }
  catch (e) { throw new Error('Exness: private key tidak valid atau Ed25519 tidak didukung (' + (e?.message || e) + ')'); }
  keyCache.set(t, key);
  return key;
}

export async function exnessHeaders(cfg, pathWithQuery, timestamp = Date.now()) {
  const payload = enc.encode(JSON.stringify({
    api_key: cfg.apiKey, idempotency_key: '', timestamp, sign_version: 1, method: 'GET', path: pathWithQuery, body_hash: EMPTY_HASH,
  }));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, await signingKey(cfg.privateKey), payload));
  return {
    'EXN-API-KEY': cfg.apiKey, 'EXN-IDEMPOTENCY-KEY': '', 'EXN-TIMESTAMP': String(timestamp), 'EXN-SIGN-VERSION': '1',
    'EXN-DATA': b64url(payload), 'EXN-SIGN': b64url(sig), Accept: 'application/json',
  };
}

const origin = u => { let s = String(u || '').trim().replace(/\/+$/, ''); if (s && !/^https?:\/\//i.test(s)) s = 'https://' + s; return s; };
const ERRS = {
  AUTH_INVALID_API_KEY: 'API key salah atau kedaluwarsa',
  AUTH_INVALID_SIGNATURE: 'tanda tangan ditolak — periksa private key',
  AUTH_PERMISSION_DENIED: 'akses ditolak — periksa izin key, akun yang dipilih, dan Allowed IPs (kosongkan)',
  ACCOUNT_NOT_FOUND: 'nomor akun tidak ditemukan untuk key ini',
  REQUEST_RATE_LIMIT: 'terlalu banyak permintaan, coba lagi sebentar',
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
let queueTail = Promise.resolve(), lastReqAt = 0, cooldownUntil = 0, minGapMs = 250;
function enqueue(fn) {
  const run = queueTail.then(async () => {
    const wait = Math.max(cooldownUntil, lastReqAt + minGapMs) - Date.now();
    if (wait > 0) await sleep(wait);
    lastReqAt = Date.now();
    return fn();
  });
  queueTail = run.catch(() => {});
  return run;
}
function retryAfterMs(res, attempt) {
  const h = res.headers?.get?.('retry-after');
  if (h) {
    const s = Number(h);
    if (isFinite(s) && s > 0) return Math.min(5000, Math.max(300, Math.ceil(s * 1000)));
    const d = Date.parse(h);
    if (isFinite(d)) return Math.min(5000, Math.max(300, d - Date.now()));
  }
  return Math.min(5000, 500 * (2 ** attempt) + Math.floor(Math.random() * 150));
}

async function get(cfg, host, pathWithQuery) {
  const maxRetries = 3;
  for (let attempt = 0; ; attempt++) {
    const { r, text } = await enqueue(async () => {
      let resp;
      try { resp = await fetch(host + pathWithQuery, { headers: await exnessHeaders(cfg, pathWithQuery), redirect: 'error' }); }
      catch (e) { if (String(e?.message || '').startsWith('Exness')) throw e; throw new Error('Exness tidak dapat dihubungi (periksa alamat Gateway / internet)'); }
      return { r: resp, text: await resp.text() };
    });
    let j = null; try { j = text ? JSON.parse(text) : null; } catch { /* */ }
    if (!r.ok) {
      const code = j?.code || j?.error?.code || '';
      const rateLimited = r.status === 429 || code === 'REQUEST_RATE_LIMIT';
      if (rateLimited) {
        const wait = retryAfterMs(r, attempt);
        cooldownUntil = Math.max(cooldownUntil, Date.now() + wait);
        minGapMs = Math.min(1000, Math.max(minGapMs, 350));
        if (attempt < maxRetries) continue;
      }
      const e = new Error(`Exness: ${ERRS[code] || j?.error_message || j?.description || code || text.slice(0, 120) || 'HTTP ' + r.status}`);
      e.code = code; e.status = r.status; e.notFound = code === 'MARKET_INSTRUMENT_NOT_FOUND'; e.rateLimited = rateLimited;
      throw e;
    }
    return j;
  }
}

const apCache = new Map(), instCache = new Map(), limCache = new Map();
const apInflight = new Map(), instInflight = new Map(), limInflight = new Map();
async function accessPoint(cfg) {
  const k = `${cfg.gateway}|${cfg.accountId}`;
  const hit = apCache.get(k);
  if (hit && Date.now() - hit.at < 6 * 3600e3) return hit.v;
  if (apInflight.has(k)) return apInflight.get(k);
  const p = get(cfg, origin(cfg.gateway), `/v1/trading/access-point?account_id=${encodeURIComponent(String(cfg.accountId).trim())}`)
    .then(j => {
      if (!j?.access_point) throw new Error('Exness: Access Point tidak ditemukan');
      const v = origin(j.access_point);
      apCache.set(k, { v, at: Date.now() });
      return v;
    })
    .finally(() => apInflight.delete(k));
  apInflight.set(k, p);
  return p;
}
async function instruments(cfg, ap) {
  const k = `${ap}|${cfg.accountId}`, hit = instCache.get(k);
  if (hit && Date.now() - hit.at < 600e3) return hit.v;
  if (instInflight.has(k)) return instInflight.get(k);
  const p = get(cfg, ap, `/v1/configuration/accounts/${cfg.accountId}/instruments`)
    .then(j => {
      const v = (j?.instruments || []).map(x => (typeof x === 'string' ? x : x?.name)).filter(Boolean);
      instCache.set(k, { v, at: Date.now() });
      return v;
    })
    .finally(() => instInflight.delete(k));
  instInflight.set(k, p);
  return p;
}
async function maxCandles(cfg, ap) {
  const k = `${ap}|${cfg.accountId}`, hit = limCache.get(k);
  if (hit && Date.now() - hit.at < 3600e3) return hit.v;
  if (limInflight.has(k)) return limInflight.get(k);
  const p = (async () => {
    let v = 1000;
    try {
      const j = await get(cfg, ap, `/v1/configuration/accounts/${cfg.accountId}/limits`);
      const m = (j?.limits?.rest?.methods || []).find(x => x.api_operation_id === 'getCandleHistory');
      if (m?.limits?.max_candles_per_request) v = m.limits.max_candles_per_request;
      // sesuaikan jeda request bila server melaporkan batas per detik
      const rps = Number(m?.limits?.max_requests_per_second || m?.limits?.requests_per_second || j?.limits?.rest?.max_requests_per_second || j?.limits?.rest?.requests_per_second || 0);
      if (isFinite(rps) && rps > 0) minGapMs = Math.min(2000, Math.max(minGapMs, Math.ceil(1000 / rps)));
    } catch { /* pakai bawaan */ }
    limCache.set(k, { v, at: Date.now() });
    return v;
  })().finally(() => limInflight.delete(k));
  limInflight.set(k, p);
  return p;
}

// nama instrumen Exness berbeda per jenis akun: XAUUSD (Raw/Pro), XAUUSDm (Standard), USTECm, US30m, …
export function resolveInstrument(names, sym) {
  if (sym.custom) return names.includes(sym.symbol) ? sym.symbol : null;
  const base = norm(sym.symbol), wanted = [base, ...(ALIAS[base] || [])];
  for (const w of wanted) { const hit = names.find(n => norm(n) === norm(w)); if (hit) return hit; }
  for (const w of wanted) {
    const nw = norm(w); if (nw.length < 3) continue;
    const hit = names.filter(n => norm(n).startsWith(nw) && norm(n).length - nw.length <= 3).sort((a, b) => a.length - b.length)[0];
    if (hit) return hit;
  }
  return null;
}

const iso = ms => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

export const exness = {
  name: 'exness',
  configured: cfg => !!(cfg?.apiKey && cfg?.privateKey && cfg?.accountId && cfg?.gateway),
  bases: Object.keys(TF).map(Number),
  supports: s => s === '1M' || !!TF[s],
  async candles(cfg, sym, tf, count, to) {
    const timeframe = tf.month ? 'MN' : TF[tf.sec];
    if (!timeframe) throw new Error('Interval tidak didukung Exness');
    const ap = await accessPoint(cfg);
    const names = await instruments(cfg, ap);
    const inst = resolveInstrument(names, sym);
    if (!inst) throw new Error(`${sym.symbol} tidak ada di akun Exness ini. Ketik nama persisnya (mis. XAUUSDm) di pencarian.`);
    const per = await maxCandles(cfg, ap);
    const out = [];
    let end = to || Date.now() + 1000, remaining = Math.min(count, 5000);
    while (remaining > 0) {
      const n = Math.min(per, remaining);
      const path = `/v1/market-data/accounts/${cfg.accountId}/candles?instrument=${encodeURIComponent(inst)}&timeframe=${timeframe}&from=${encodeURIComponent(iso(end))}&count=-${n}`;
      const j = await get(cfg, ap, path);
      const rows = (j?.candles || []).map(c => {
        const p = c.bid || c;
        return { t: Date.parse(c.time), o: +p.open, h: +p.high, l: +p.low, c: +p.close, v: +(c.volume || 0) };
      }).filter(c => isFinite(c.t) && c.t < end);
      const older = out.length ? rows.filter(c => c.t < out[0].t) : rows;
      out.unshift(...older);
      if (older.length < n || !older.length) break;
      end = older[0].t; remaining -= older.length;
    }
    return out;
  },
};
