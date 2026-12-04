// Lapisan data bersama: dipakai oleh server Node (versi web) dan langsung oleh aplikasi Android.
// cfg = { oanda: { apiKey, env } } — Binance memakai data publik
import { SYMBOLS, findSymbol } from './symbols.js';
import { parseTf, aggregate } from './timeframes.js';
import { oanda } from './oanda.js';
import { demo } from './demo.js';
import { binance, binanceCustom } from './binance.js';
import { metaapi } from './metaapi.js';
import { bridge } from './bridge.js';
import { exness } from './exness.js';
import { ctrader } from './ctrader.js';
export { bridgeReq } from './bridge.js';
export { metaapiAccounts } from './metaapi.js';

export const PROVIDERS = { oanda, binance };
export { SYMBOLS };

export function listSymbols() {
  const list = [];
  for (const s of SYMBOLS) {
    for (const b of ['oanda', 'binance']) {
      const code = b === 'binance' ? (s.binanceFut ? 'F:' + s.binanceFut : s.binance) : s[b];
      if (code) list.push({ symbol: s.symbol, desc: s.desc, type: s.type, icon: s.icon, broker: b, digits: s.digits, code });
    }
  }
  return list;
}

// akun MetaTrader lewat MetaApi: broker id = 'mt_' + id akun
// MT5 Bridge (skrip di VPS sendiri) tampil sebagai akun MetaTrader 'mt_vps'
export const bridgeAccount = cfg => (cfg?.bridge?.url && cfg.bridge.on !== false
  ? { id: 'vps', name: cfg.bridge.name || 'MT5 VPS', label: cfg.bridge.name || 'MT5 VPS', platform: 'mt5', kind: 'bridge' } : null);
// Exness Trader API tampil sebagai akun 'mt_exness'
export const exnessAccount = cfg => (exness.configured(cfg?.exness) && cfg.exness.on !== false
  ? { id: 'exness', name: cfg.exness.name || 'Exness', label: cfg.exness.name || 'Exness', platform: 'mt5', kind: 'exness' } : null);
// cTrader Open API tampil sebagai akun 'mt_ctrader'
export const ctraderAccount = cfg => (ctrader.configured(cfg?.ctrader) && cfg.ctrader.on !== false
  ? { id: 'ctrader', name: cfg.ctrader.name || 'cTrader', label: cfg.ctrader.name || 'cTrader', platform: 'ctrader', kind: 'ctrader' } : null);
export const mtAccounts = cfg => [...(cfg?.metaapi?.token ? (cfg.metaapi.accounts || []).filter(a => a.on !== false && a.id !== 'vps' && a.id !== 'exness' && a.id !== 'ctrader') : []),
  ...[bridgeAccount(cfg), exnessAccount(cfg), ctraderAccount(cfg)].filter(Boolean)];
const mtFor = (cfg, b) => b?.startsWith('mt_') ? mtAccounts(cfg).find(a => 'mt_' + a.id === b) : null;

export function brokerStatus(cfg) {
  const st = Object.fromEntries(Object.entries(PROVIDERS).map(([k, p]) => [k, p.configured(cfg?.[k]) ? 'live' : 'demo']));
  for (const a of mtAccounts(cfg)) st['mt_' + a.id] = 'live';
  return st;
}

export async function getCandles(cfg, brokerName, symbol, tf, count, to) {
  const mt = mtFor(cfg, brokerName);
  if (brokerName?.startsWith('mt_') && !mt) throw new Error('Akun MetaTrader tidak ditemukan — periksa Akun Broker');
  const sym = findSymbol(symbol) || (brokerName === 'binance' ? binanceCustom(symbol) : mt && symbol ? { symbol: String(symbol), desc: String(symbol), custom: true, digits: null } : null);
  if (!sym) throw new Error('Simbol tidak ditemukan');
  const target = parseTf(tf);
  if (!target) throw new Error('Interval tidak dikenal');
  const isBridge = mt?.kind === 'bridge', isExness = mt?.kind === 'exness', isCt = mt?.kind === 'ctrader';
  const broker = isCt ? ctrader : isExness ? exness : isBridge ? bridge : mt ? metaapi : PROVIDERS[brokerName];
  if (!broker) throw new Error('Broker tidak dikenal');
  const bcfg = isCt ? cfg.ctrader : isExness ? cfg.exness : isBridge ? cfg.bridge : mt ? { token: cfg.metaapi.token, account: mt } : cfg?.[brokerName];
  const live = broker.configured(bcfg);
  const provider = live || mt ? broker : demo;
  const supports = provider.supports || (() => true);
  let candles;
  if (target.month) {
    if (target.month === 1 && supports('1M')) candles = await provider.candles(bcfg, sym, target, count, to);
    else {
      // bulan dari candle harian
      const daily = await provider.candles(bcfg, sym, parseTf('1D'), Math.min(5000, count * 23 * target.month + 30), to);
      candles = aggregate(daily, target).slice(-count);
    }
  } else if (supports(target.sec)) {
    candles = await provider.candles(bcfg, sym, target, count, to);
  } else {
    // pakai interval dasar terbesar yang didukung dan membagi habis interval target
    const bases = (provider.bases || []).filter(b => b < target.sec && target.sec % b === 0);
    const base = Math.max(...bases);
    if (!isFinite(base)) throw new Error(`Interval ${tf} tidak tersedia di ${(mt ? mt.name : { oanda: 'OANDA', binance: 'Binance' }[brokerName])}`);
    const k = target.sec / base;
    const raw = await provider.candles(bcfg, sym, { sec: base, unit: 's', n: base }, Math.min(5000, count * k + k), to);
    candles = aggregate(raw, target).slice(-count);
  }
  if (to) candles = candles.filter(c => c.t < to);
  candles.sort((a, b) => a.t - b.t);
  // presisi untuk simbol kustom: dari besaran harga
  const px = candles.at(-1)?.c;
  const digits = sym.digits ?? (px == null ? 2 : px >= 1000 ? 2 : px >= 10 ? 3 : px >= 1 ? 4 : px >= 0.01 ? 6 : 8);
  return { broker: brokerName, source: live ? 'live' : 'demo', symbol: sym.symbol, tf, digits, candles };
}
