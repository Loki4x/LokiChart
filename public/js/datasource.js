// Memilih sumber data:
//  - "server": versi web yang dilayani server Node (kredensial di .env server)
//  - "langsung": aplikasi Android (atau tanpa server) — memanggil API broker langsung,
//                kredensial disimpan di perangkat melalui layar Pengaturan.
import { getCandles, listSymbols, brokerStatus, mtAccounts, metaapiAccounts } from './data/index.js';
import { cloudReady, callFn } from './auth.js';
export { mtAccounts, metaapiAccounts };

const KEY = 'ac:creds';
export const isNative = () => !!window.Capacitor?.isNativePlatform?.();

export function loadCreds() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
export function saveCreds(c) { localStorage.setItem(KEY, JSON.stringify(c)); }

async function api(path) {
  const r = await fetch(path);
  const text = await r.text();
  let j = null;
  try { j = text ? JSON.parse(text) : null; } catch { /* respons bukan JSON */ }
  if (!r.ok) throw new Error(j?.error || text.trim().slice(0, 120) || `${r.status} ${r.statusText}`);
  if (j == null) throw new Error('Respons server tidak valid');
  return j;
}

// mode "cloud": data OANDA & MetaTrader lewat fungsi server Supabase (API key disimpan admin, tidak ada di perangkat).
// Permintaan yang datang hampir bersamaan digabung jadi satu panggilan agar hemat kuota.
let queue = [], qTimer = null;
function cloudCandles(req) {
  return new Promise((res, rej) => {
    queue.push({ req, res, rej });
    if (!qTimer) qTimer = setTimeout(flush, 60);
  });
}
async function flush() {
  const items = queue.splice(0, 40); qTimer = queue.length ? setTimeout(flush, 0) : null;
  try {
    const { results } = await callFn({ batch: items.map(x => x.req) });
    items.forEach((x, k) => { const r = results?.[k]; if (r?.ok) x.res(r.ok); else x.rej(new Error(r?.error || 'Gagal memuat data')); });
  } catch (e) { items.forEach(x => x.rej(e)); }
}
let cloudStatus = null;

export const ds = {
  mode: 'langsung',
  async init() {
    if (cloudReady()) { this.mode = 'cloud'; return; }
    if (isNative()) { this.mode = 'langsung'; return; }
    try { await api('/api/status'); this.mode = 'server'; } catch { this.mode = 'langsung'; }
  },
  candles(broker, symbol, tf, count, to) {
    if (this.mode === 'cloud') {
      // Binance publik: langsung dari perangkat (cadangan lewat server bila diblokir)
      if (broker === 'binance') return getCandles({}, broker, symbol, tf, count, to).catch(() => cloudCandles({ broker, symbol, tf, count, to }));
      return cloudCandles({ broker, symbol, tf, count, to });
    }
    // akun MetaTrader (MetaApi) selalu dihubungi langsung dari perangkat
    if (this.mode === 'server' && !String(broker).startsWith('mt_')) return api(`/api/candles?symbol=${symbol}&broker=${broker}&tf=${tf}&count=${count}${to ? `&to=${to}` : ''}`);
    return getCandles(loadCreds(), broker, symbol, tf, count, to).catch(e => {
      if (e instanceof TypeError && !isNative()) {
        throw new Error('tidak dapat menghubungi broker dari browser (diblokir CORS). Gunakan aplikasi Android atau jalankan server (npm start).');
      }
      throw e;
    });
  },
  async symbols() { return this.mode === 'server' && this.mode !== 'cloud' ? api('/api/symbols') : listSymbols(); },
  // status & daftar akun MetaTrader (nama saja) dari server
  async cloudInfo(force = false) {
    if (this.mode !== 'cloud') return null;
    if (!cloudStatus || force) cloudStatus = await callFn({ action: 'status' });
    return cloudStatus;
  },
  async status() {
    if (this.mode === 'cloud') { try { return (await this.cloudInfo()).brokers; } catch { return { oanda: 'demo', binance: 'live' }; } } const local = brokerStatus(loadCreds()); return this.mode === 'server' ? { ...(await api('/api/status')).brokers, ...Object.fromEntries(Object.entries(local).filter(([k]) => k.startsWith('mt_'))) } : local; },
};
