// MetaApi (metaapi.cloud) — jembatan ke akun MetaTrader 4/5 broker mana pun (Pepperstone, Exness, GBE brokers, OANDA MT5, …).
// Alamat & format mengikuti SDK resmi metaapi.cloud-sdk:
//   provisioning: GET https://mt-provisioning-api-v1.agiliumtrade.agiliumtrade.ai/users/current/accounts            (header auth-token)
//   domain:       GET https://mt-provisioning-api-v1.agiliumtrade.agiliumtrade.ai/users/current/servers/mt-client-api → { domain }
//   candle:       GET https://mt-market-data-client-api-v1.{region}.{domain}/users/current/accounts/{id}/historical-market-data/
//                     symbols/{symbol}/timeframes/{tf}/candles?startTime=ISO&limit≤1000   (dimuat mundur dari startTime)
const PROV = 'https://mt-provisioning-api-v1.agiliumtrade.agiliumtrade.ai';
const TF = { 60: '1m', 120: '2m', 180: '3m', 240: '4m', 300: '5m', 360: '6m', 600: '10m', 720: '12m', 900: '15m', 1200: '20m', 1800: '30m',
  3600: '1h', 7200: '2h', 10800: '3h', 14400: '4h', 21600: '6h', 28800: '8h', 43200: '12h', 86400: '1d', 604800: '1w' };
const MT4_TF = new Set([60, 300, 900, 1800, 3600, 14400, 86400, 604800]);

// nama simbol berbeda tiap broker: daftar alias (setelah huruf besar & tanpa tanda baca)
export const ALIAS = {
  US30: ['US30', 'DJ30', 'WS30', 'US30CASH', 'DOWJONES30', 'DOW30', 'USA30'],
  NAS100: ['NAS100', 'USTEC', 'US100', 'NDX100', 'USTECH100', 'NASDAQ100', 'US100CASH'],
  SPX500: ['US500', 'SPX500', 'SP500', 'US500CASH', 'USA500'],
  DE40: ['GER40', 'DE40', 'DAX40', 'GER30', 'DE30', 'GERMANY40', 'DE40CASH'],
  UK100: ['UK100', 'FTSE100', 'UK100CASH'],
  JP225: ['JP225', 'JPN225', 'NIKKEI225', 'JP225CASH'],
  HK33: ['HK50', 'HSI50', 'HK33', 'HKG33', 'HSI'],
  AU200: ['AUS200', 'AU200', 'ASX200'],
  FR40: ['FRA40', 'FR40', 'CAC40'],
  EU50: ['STOXX50', 'EUSTX50', 'EU50', 'ESTX50'],
  US2000: ['US2000', 'RUSSELL2000', 'US2000CASH'],
  WTICO: ['USOIL', 'XTIUSD', 'WTI', 'SPOTCRUDE', 'USOILCASH', 'CRUDEOIL'],
  BRENT: ['UKOIL', 'XBRUSD', 'BRENT', 'SPOTBRENT', 'UKOILCASH'],
  NATGAS: ['XNGUSD', 'NATGAS', 'NGAS', 'NGASCASH'],
  XCUUSD: ['XCUUSD', 'COPPER'],
};
// akhiran umum tipe akun (peka huruf besar/kecil di MetaTrader): Exness "XAUUSDm", akun cent "c", ".r", "Cash", dll.
const SUFFIX_MAIN = ['', 'm', 'c', '.r', '.a', '.pro', '.raw', '.ecn', '.std', '.i', '.m', '.c', 'z', 'Cash', '.cash', '+', '#', '-ECN', 'pro', 'raw', 'ecn', 'i', 'r', 'a', 'x', 'sb', 'PRO', 'RAW', 'ECN', 'micro', 'mini'];
const SUFFIX_ALT = ['', 'm', 'c', '.r', 'Cash', '.cash', '+'];
const norm = s => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '');

let domain = null;
const resolved = new Map(); // `${acc}|${SYMBOL}` → nama simbol broker yang berhasil

async function req(url, token) {
  let r;
  try { r = await fetch(url, { headers: { 'auth-token': token, Accept: 'application/json' } }); }
  catch (e) { throw new Error('MetaApi tidak dapat dihubungi (periksa internet)'); }
  const text = await r.text();
  let j = null; try { j = text ? JSON.parse(text) : null; } catch { /* */ }
  if (!r.ok) {
    const msg = j?.message || text.slice(0, 160) || r.statusText;
    const e = new Error(r.status === 401 || r.status === 403 ? 'MetaApi: token tidak valid atau tidak punya akses' : `MetaApi ${r.status}: ${msg}`);
    e.status = r.status; e.notFound = r.status === 404 || /not found|unknown symbol|invalid symbol/i.test(msg);
    throw e;
  }
  return j;
}
async function getDomain(token) {
  if (!domain) { try { domain = (await req(`${PROV}/users/current/servers/mt-client-api`, token))?.domain; } catch { /* default */ } domain ||= 'agiliumtrade.agiliumtrade.ai'; }
  return domain;
}

// daftar akun MetaTrader milik token
export async function metaapiAccounts(token) {
  const j = await req(`${PROV}/users/current/accounts?limit=100`, token);
  const list = Array.isArray(j) ? j : j?.items || [];
  return list.map(a => ({ id: a._id, name: a.name || a.login || a._id, login: a.login || '', server: a.server || '', region: a.region || 'new-york', platform: a.platform || 'mt5', state: a.state, conn: a.connectionStatus }));
}

function candidates(sym) {
  const base = norm(sym.symbol);
  const [first, ...rest] = ALIAS[base] || [base];
  const out = [];
  for (const x of SUFFIX_MAIN) out.push(first + x);
  for (const n of rest) for (const x of SUFFIX_ALT) out.push(n + x);
  // nama campuran huruf kecil yang sering dipakai broker untuk indeks/energi
  if (ALIAS[base]) for (const n of [...ALIAS[base]]) out.push(n[0] + n.slice(1).toLowerCase());
  return [...new Set(out)];
}
const missing = new Map(); // simbol yang tidak ditemukan: jangan dicoba ulang selama 10 menit

async function fetchCandles(token, acc, code, tf, startMs, limit) {
  const host = `https://mt-market-data-client-api-v1.${acc.region || 'new-york'}.${await getDomain(token)}`;
  const q = new URLSearchParams({ limit: String(limit) });
  if (startMs) q.set('startTime', new Date(startMs).toISOString());
  const url = `${host}/users/current/accounts/${encodeURIComponent(acc.id)}/historical-market-data/symbols/${encodeURIComponent(code)}/timeframes/${tf}/candles?${q}`;
  const rows = await req(url, token) || [];
  return rows.map(c => ({ t: Date.parse(c.time), o: +c.open, h: +c.high, l: +c.low, c: +c.close, v: +(c.tickVolume ?? c.volume ?? 0) })).filter(c => isFinite(c.t));
}

export const metaapi = {
  name: 'metaapi',
  configured: cfg => !!(cfg?.token && cfg?.account?.id),
  bases: Object.keys(TF).map(Number),
  supports: s => s === '1M' || !!TF[s],
  async candles(cfg, sym, tf, count, to) {
    const { token, account: acc } = cfg;
    if (acc.platform === 'mt4' && !tf.month && !MT4_TF.has(tf.sec)) throw new Error('Interval tidak didukung akun MT4');
    const tfs = tf.month ? '1mn' : TF[tf.sec];
    if (!tfs) throw new Error('Interval tidak didukung MetaTrader');
    const key = `${acc.id}|${sym.symbol}`;
    // cari nama simbol broker (XAUUSD, XAUUSDm, GOLD.r, US30Cash, …) — hasil yang berhasil diingat
    let code = sym.mtCode || resolved.get(key), first;
    if (!code) {
      const miss = missing.get(key);
      if (miss && Date.now() - miss < 600000) throw new Error(`${sym.symbol} tidak ditemukan di akun ${acc.label || acc.name}. Cari nama simbolnya di MT5 lalu tambahkan lewat pencarian.`);
      let lastErr;
      for (const cand of sym.custom ? [sym.symbol] : candidates(sym)) {
        try { first = await fetchCandles(token, acc, cand, tfs, to ? to - 1 : null, Math.min(1000, count)); if (first.length) { code = cand; break; } }
        catch (e) { lastErr = e; if (!e.notFound) throw e; }
      }
      if (!code) missing.set(key, Date.now());
      if (!code) throw lastErr && !lastErr.notFound ? lastErr : new Error(`${sym.symbol} tidak ditemukan di akun ${acc.label || acc.name}. Cari nama simbolnya di MT5 lalu tambahkan lewat pencarian.`);
      resolved.set(key, code);
    }
    const out = first ? [...first] : [];
    let end = out.length ? out[0].t - 1 : (to ? to - 1 : null), remaining = Math.min(count, 5000) - out.length;
    if (!first) { const b = await fetchCandles(token, acc, code, tfs, end, Math.min(1000, remaining)); out.push(...b); end = b.length ? b[0].t - 1 : end; remaining -= b.length; if (b.length < Math.min(1000, count)) remaining = 0; }
    while (remaining > 0) {
      const lim = Math.min(1000, remaining);
      const b = await fetchCandles(token, acc, code, tfs, end, lim);
      const older = b.filter(c => c.t < out[0].t);
      out.unshift(...older);
      if (older.length < lim) break;
      end = older[0].t - 1; remaining -= older.length;
    }
    out.sort((a, b) => a.t - b.t);
    return out.filter((c, k) => k === 0 || c.t !== out[k - 1].t);
  },
};
