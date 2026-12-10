// cTrader Open API (Spotware) — riwayat candle dari akun cTrader broker mana pun (Pepperstone, IC Markets, FxPro, …).
// JSON lewat WebSocket: wss://{demo|live}.ctraderapi.com:5036, pesan { clientMsgId, payloadType, payload }.
// Nomor payloadType & field mengikuti github.com/spotware/openapi-proto-messages.
import { ALIAS } from './metaapi.js';

const PT = { HEARTBEAT: 51, ERROR: 50, APP_AUTH: 2100, ACC_AUTH: 2102, SYMBOLS: 2114, TRENDBARS: 2137, OA_ERROR: 2142,
  SUB_SPOTS: 2127, SPOT_EVENT: 2131, TOKEN_INVALIDATED: 2147, CLIENT_DISCONNECT: 2148, ACCOUNTS: 2149, ACC_DISCONNECT: 2164, REFRESH: 2173 };
const PERIOD = { 60: 1, 120: 2, 180: 3, 240: 4, 300: 5, 600: 6, 900: 7, 1800: 8, 3600: 9, 14400: 10, 43200: 11, 86400: 12, 604800: 13 };
const DAY = 86400e3;
// jendela waktu per permintaan (konservatif; dikecilkan otomatis bila ditolak server)
const WINDOW = { 1: 30, 2: 30, 3: 30, 4: 30, 5: 30, 6: 150, 7: 150, 8: 150, 9: 240, 10: 360, 11: 360, 12: 360, 13: 1800, 14: 3600 };
const norm = s => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '');

class Conn {
  constructor(host) {
    this.host = host; this.pending = new Map(); this.seq = 0; this.dead = false;
    this.spots = new Map(); this.subbed = new Set(); // symbolId → { bid, ask, at }
    this.ready = new Promise((res, rej) => {
      const ws = this.ws = new WebSocket(host.includes('://') ? host : `wss://${host}:5036`);
      const t = setTimeout(() => { rej(new Error('cTrader tidak dapat dihubungi')); try { ws.close(); } catch { /* */ } }, 20000);
      ws.onopen = () => { clearTimeout(t); res(); };
      ws.onerror = () => { clearTimeout(t); rej(new Error('cTrader tidak dapat dihubungi')); };
    });
    this.ws.onclose = () => { this.dead = true; clearInterval(this.hb); for (const p of this.pending.values()) p.rej(new Error('Koneksi cTrader terputus')); this.pending.clear(); };
    this.ws.onmessage = ev => {
      let m; try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : new TextDecoder().decode(ev.data)); } catch { return; }
      if ([PT.TOKEN_INVALIDATED, PT.CLIENT_DISCONNECT, PT.ACC_DISCONNECT].includes(m.payloadType)) { this.close(); return; }
      if (m.payloadType === PT.SPOT_EVENT) { this.onSpot(m.payload || {}); return; }
      const p = m.clientMsgId && this.pending.get(m.clientMsgId);
      if (!p) return;
      this.pending.delete(m.clientMsgId); clearTimeout(p.timer);
      if (m.payloadType === PT.OA_ERROR || m.payloadType === PT.ERROR) {
        const e = new Error(m.payload?.description || m.payload?.errorCode || 'cTrader error');
        e.code = m.payload?.errorCode || ''; p.rej(e);
      } else p.res(m.payload || {});
    };
    this.hb = setInterval(() => this.send0(PT.HEARTBEAT, {}), 10000);
    this.touch();
  }
  // harga live (bid/ask) dari langganan spot; field yang tidak berubah tidak dikirim ulang, jadi nilai lama dipertahankan
  onSpot(p) {
    const id = String(p.symbolId); if (!id) return;
    const cur = this.spots.get(id) || {};
    if (p.bid) cur.bid = +p.bid / 1e5;
    if (p.ask) cur.ask = +p.ask / 1e5;
    cur.at = Date.now(); this.spots.set(id, cur);
  }
  async subscribe(ctid, symbolId) {
    const id = String(symbolId); if (this.subbed.has(id)) return;
    this.subbed.add(id);
    try { await this.req(PT.SUB_SPOTS, { ctidTraderAccountId: ctid, symbolId: [symbolId] }); } catch { this.subbed.delete(id); }
  }
  touch() { clearTimeout(this.idle); this.idle = setTimeout(() => this.close(), 90000); }
  close() { this.dead = true; clearInterval(this.hb); clearTimeout(this.idle); try { this.ws.close(); } catch { /* */ } }
  send0(payloadType, payload, clientMsgId) { try { this.ws.send(JSON.stringify(clientMsgId ? { clientMsgId, payloadType, payload } : { payloadType, payload })); } catch { /* */ } }
  async req(payloadType, payload) {
    await this.ready; this.touch();
    if (this.dead) throw new Error('Koneksi cTrader terputus');
    const id = 'lc' + (++this.seq);
    return new Promise((res, rej) => {
      const timer = setTimeout(() => { this.pending.delete(id); rej(new Error('cTrader tidak menjawab')); }, 25000);
      this.pending.set(id, { res, rej, timer });
      this.send0(payloadType, payload, id);
    });
  }
}

const ERRS = {
  CH_CLIENT_AUTH_FAILURE: 'Client ID / Client Secret salah',
  CH_CLIENT_NOT_AUTHENTICATED: 'aplikasi belum terautentikasi',
  CH_ACCESS_TOKEN_INVALID: 'access token tidak valid — ambil token baru di openapi.ctrader.com',
  CH_CTID_TRADER_ACCOUNT_NOT_FOUND: 'akun cTrader tidak ditemukan untuk token ini',
};
const nice = e => { const m = ERRS[e.code]; return m ? Object.assign(new Error('cTrader: ' + m), { code: e.code }) : (String(e.message).startsWith('cTrader') ? e : Object.assign(new Error('cTrader: ' + e.message), { code: e.code })); };
const tokenErr = e => /TOKEN/i.test(e.code || '') || /token/i.test(e.message || '');

const tokens = new Map();   // clientId|login → { accessToken, refreshToken } terbaru (setelah diperbarui)
const sessions = new Map(); // clientId|login → Promise<{ conn, ctid }>
const symCache = new Map();

async function refreshTokens(cfg, conn, key) {
  const cur = tokens.get(key) || cfg;
  if (!cur.refreshToken) throw new Error('cTrader: access token kedaluwarsa dan refresh token tidak diisi');
  const r = await conn.req(PT.REFRESH, { refreshToken: cur.refreshToken });
  const t = { accessToken: r.accessToken, refreshToken: r.refreshToken || cur.refreshToken };
  tokens.set(key, t);
  try { await cfg._saveTokens?.(t); } catch { /* */ }
  return t;
}

async function openSession(cfg, key) {
  const login = String(cfg.account || '').trim();
  const tok = () => (tokens.get(key) || cfg).accessToken;
  const appAuth = async host => { const c = new Conn(host); await c.req(PT.APP_AUTH, { clientId: cfg.clientId, clientSecret: cfg.clientSecret }); return c; };
  const H = l => cfg._host || (l ? 'live.ctraderapi.com' : 'demo.ctraderapi.com'); // _host: hanya untuk pengujian
  let conn = await appAuth(H(cfg.live));
  // cari ctidTraderAccountId dari nomor login yang terlihat di cTrader
  let list;
  try { list = await conn.req(PT.ACCOUNTS, { accessToken: tok() }); }
  catch (e) { if (!tokenErr(e)) throw e; await refreshTokens(cfg, conn, key); list = await conn.req(PT.ACCOUNTS, { accessToken: tok() }); }
  const accs = list.ctidTraderAccount || [];
  const acc = accs.find(a => String(a.traderLogin) === login || String(a.ctidTraderAccountId) === login) || (!login && accs[0]);
  if (!acc) throw new Error(`cTrader: akun ${login} tidak ada di token ini (tersedia: ${accs.map(a => a.traderLogin).join(', ') || 'tidak ada'})`);
  const want = H(acc.isLive);
  if (conn.host !== want) { conn.close(); conn = await appAuth(want); }
  try { await conn.req(PT.ACC_AUTH, { ctidTraderAccountId: acc.ctidTraderAccountId, accessToken: tok() }); }
  catch (e) { if (!tokenErr(e)) throw e; await refreshTokens(cfg, conn, key); await conn.req(PT.ACC_AUTH, { ctidTraderAccountId: acc.ctidTraderAccountId, accessToken: tok() }); }
  return { conn, ctid: acc.ctidTraderAccountId };
}
async function session(cfg) {
  const key = `${cfg.clientId}|${cfg.account}|${cfg.accessToken}`;
  let s = sessions.get(key);
  if (s) { try { const v = await s; if (!v.conn.dead) return v; } catch { /* buka ulang */ } }
  s = openSession(cfg, key); sessions.set(key, s);
  try { return await s; } catch (e) { sessions.delete(key); throw nice(e); }
}

export function resolveCtSymbol(list, sym) {
  const names = list.filter(x => x.enabled !== false);
  if (sym.custom) return names.find(x => x.symbolName === sym.symbol) || names.find(x => norm(x.symbolName) === norm(sym.symbol));
  const base = norm(sym.symbol), wanted = [base, ...(ALIAS[base] || [])];
  for (const w of wanted) { const hit = names.find(x => norm(x.symbolName) === norm(w)); if (hit) return hit; }
  for (const w of wanted) {
    const nw = norm(w); if (nw.length < 3) continue;
    const hit = names.filter(x => norm(x.symbolName).startsWith(nw) && norm(x.symbolName).length - nw.length <= 3).sort((a, b) => a.symbolName.length - b.symbolName.length)[0];
    if (hit) return hit;
  }
  return null;
}

export const ctrader = {
  name: 'ctrader',
  configured: cfg => !!(cfg?.clientId && cfg?.clientSecret && cfg?.accessToken),
  bases: Object.keys(PERIOD).map(Number),
  supports: s => s === '1M' || !!PERIOD[s],
  async candles(cfg, sym, tf, count, to) {
    const period = tf.month ? 14 : PERIOD[tf.sec];
    if (!period) throw new Error('Interval tidak didukung cTrader');
    try {
      const { conn, ctid } = await session(cfg);
      const sk = `${cfg.clientId}|${ctid}`;
      let hit = symCache.get(sk);
      if (!hit || Date.now() - hit.at > 3600e3) {
        const r = await conn.req(PT.SYMBOLS, { ctidTraderAccountId: ctid, includeArchivedSymbols: false });
        hit = { at: Date.now(), list: r.symbol || [] }; symCache.set(sk, hit);
      }
      const s = resolveCtSymbol(hit.list, sym);
      if (!s) throw new Error(`${sym.symbol} tidak ada di akun cTrader ini. Ketik nama persisnya di pencarian.`);
      const want = Math.min(count, 5000), step = (tf.month ? 31 * DAY : tf.sec * 1000);
      let end = to || Date.now(), win = Math.min(WINDOW[period] * DAY, want * step * 1.6 + 4 * DAY), empty = 0;
      const out = [];
      while (out.length < want && empty < 3) {
        let r;
        try { r = await conn.req(PT.TRENDBARS, { ctidTraderAccountId: ctid, symbolId: s.symbolId, period, fromTimestamp: Math.max(0, Math.round(end - win)), toTimestamp: Math.round(end) }); }
        catch (e) { if (win > 2 * DAY && !/TOKEN|AUTH|SYMBOL/i.test(e.code || '')) { win /= 2; continue; } throw e; }
        // hasMore: hasil terpotong — kecilkan jendela agar tidak ada celah
        if (r.hasMore && win > step * 20) { win /= 2; continue; }
        const bars = (r.trendbar || []).map(b => {
          const low = +b.low || 0, k = 1e5;
          return { t: b.utcTimestampInMinutes * 60000, o: (low + (+b.deltaOpen || 0)) / k, h: (low + (+b.deltaHigh || 0)) / k, l: low / k, c: (low + (+b.deltaClose || 0)) / k, v: +b.volume || 0 };
        }).filter(b => b.t < end && (!out.length || b.t < out[0].t)).sort((a, b) => a.t - b.t);
        if (!bars.length) { empty++; end -= win; continue; }
        empty = 0;
        out.unshift(...bars);
        end = Math.min(out[0].t, end - win);
      }
      const res = out.slice(-want);
      // Riwayat trendbar cTrader bisa berhenti di candle yang sudah tutup. Untuk interval ≤ 1 jam, candle yang sedang berjalan
      // dibentuk/diperbarui dari harga live (bid) lewat langganan spot, supaya tidak tertinggal satu candle.
      if (!tf.month && tf.sec <= 3600 && res.length) {
        conn.subscribe(ctid, s.symbolId);
        const sp = conn.spots.get(String(s.symbolId)), px = sp?.bid;
        if (px && Date.now() - sp.at < 60000) {
          const t0 = Math.floor(Date.now() / step) * step, last = res[res.length - 1];
          if (last.t === t0) { last.c = px; last.h = Math.max(last.h, px); last.l = Math.min(last.l, px); }
          else if (last.t < t0) res.push({ t: t0, o: last.c, h: Math.max(last.c, px), l: Math.min(last.c, px), c: px, v: 0 });
        }
      }
      return res;
    } catch (e) { throw nice(e); }
  },
};
