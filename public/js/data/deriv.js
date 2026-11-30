// Deriv — data pasar publik lewat WebSocket, tanpa akun dan tanpa API key.
// app_id 1089 adalah app_id publik Deriv untuk uji coba; bisa diganti app_id sendiri di Akun Broker.
// Permintaan: { ticks_history: 'frxXAUUSD', style: 'candles', granularity: 300, count: 5000, end: 'latest' | epoch }
// Respons:    { candles: [{ epoch, open, high, low, close }], req_id }
// beberapa alamat server Deriv; dicoba berurutan bila satu tidak dapat dihubungi (mis. diblokir jaringan)
const HOSTS = ['ws.derivws.com', 'ws.binaryws.com', 'green.derivws.com', 'blue.derivws.com', 'frontend.binaryws.com'];
let hostIdx = 0;
const GRAN = [60, 120, 180, 300, 600, 900, 1800, 3600, 7200, 14400, 28800, 86400];
const MAX = 5000;

let conn = null; // { ws, ready, appId }
let seq = 0;
const pending = new Map();

function failAll(msg) {
  for (const p of pending.values()) p.rej(new Error(msg));
  pending.clear();
}
function open1(host, appId) {
  return new Promise((res, rej) => {
    let ws;
    try { ws = new WebSocket(`wss://${host}/websockets/v3?app_id=${encodeURIComponent(appId)}`); } catch (e) { return rej(e); }
    const to = setTimeout(() => { try { ws.close(); } catch { /* */ } rej(new Error('waktu habis')); }, 8000);
    ws.onopen = () => { clearTimeout(to); res(ws); };
    ws.onerror = () => { clearTimeout(to); rej(new Error('ditolak')); };
  });
}
function connect(appId) {
  if (conn && conn.appId === appId) return conn.ready;
  if (conn) { try { conn.ws.close(); } catch { /* */ } }
  const c = { appId };
  c.ready = (async () => {
    const tried = [];
    for (let k = 0; k < HOSTS.length; k++) {
      const host = HOSTS[(hostIdx + k) % HOSTS.length];
      try {
        const ws = await open1(host, appId);
        hostIdx = (hostIdx + k) % HOSTS.length; // ingat alamat yang berhasil
        c.ws = ws; c.host = host;
        c.ping = setInterval(() => { try { ws.send(JSON.stringify({ ping: 1 })); } catch { /* */ } }, 30000);
        ws.onmessage = e => {
          let m; try { m = JSON.parse(e.data); } catch { return; }
          const p = pending.get(m.req_id); if (!p) return;
          pending.delete(m.req_id);
          if (m.error) p.rej(new Error(`Deriv: ${m.error.message || m.error.code}`)); else p.res(m);
        };
        ws.onerror = ws.onclose = () => { clearInterval(c.ping); if (conn === c) conn = null; failAll('Koneksi Deriv terputus'); };
        return ws;
      } catch (e) { tried.push(`${host} (${e.message})`); }
    }
    if (conn === c) conn = null;
    throw new Error('Deriv tidak dapat dihubungi dari jaringan ini — kemungkinan domain Deriv diblokir oleh provider internet. Dicoba: ' + tried.join(', '));
  })();
  conn = c;
  return c.ready;
}
async function call(req, appId) {
  const ws = await connect(appId);
  const id = ++seq;
  return new Promise((res, rej) => {
    const t = setTimeout(() => { pending.delete(id); rej(new Error('Deriv: waktu habis')); }, 15000);
    pending.set(id, { res: v => { clearTimeout(t); res(v); }, rej: e => { clearTimeout(t); rej(e); } });
    ws.send(JSON.stringify({ ...req, req_id: id }));
  });
}

export const deriv = {
  name: 'deriv',
  configured: () => true, // data publik
  bases: GRAN,
  supports: s => GRAN.includes(s),
  async candles(cfg, sym, tf, count, to) {
    const code = sym.deriv;
    if (!code) throw new Error(`${sym.symbol} tidak tersedia di Deriv`);
    if (!GRAN.includes(tf.sec)) throw new Error('Interval tidak didukung Deriv');
    const appId = String(cfg?.appId || '1089').trim() || '1089';
    const out = [];
    let end = to ? Math.floor((to - 1) / 1000) : 'latest', remaining = Math.min(count, 20000);
    while (remaining > 0) {
      const n = Math.min(MAX, remaining);
      const r = await call({ ticks_history: code, style: 'candles', granularity: tf.sec, count: n, end, adjust_start_time: 1 }, appId);
      const rows = r.candles || [];
      const bars = rows.map(k => ({ t: k.epoch * 1000, o: +k.open, h: +k.high, l: +k.low, c: +k.close }));
      out.unshift(...bars);
      if (bars.length < n) break;
      end = rows[0].epoch - 1; remaining -= bars.length;
    }
    return out;
  },
};
