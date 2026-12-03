"""
LokiChart MT5 Bridge
--------------------
Menyajikan data candle dari terminal MetaTrader 5 (yang sudah login, mis. akun demo OANDA)
ke aplikasi LokiChart lewat HTTP. Jalankan di PC/VPS Windows yang sama dengan terminal MT5.

    python lokichart_bridge.py            (port 8765)
    python lokichart_bridge.py --port 9000

Pertama kali dijalankan, kunci rahasia dibuat otomatis dan disimpan di bridge_config.json
(di folder yang sama). Masukkan alamat & kunci itu di LokiChart. Jangan bagikan kuncinya.
"""
import argparse
import json
import os
import re
import secrets
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

try:
    import MetaTrader5 as mt5
except ImportError:
    print('Paket MetaTrader5 belum terpasang. Jalankan:  pip install MetaTrader5')
    sys.exit(1)

VERSION = '1.0'
HERE = os.path.dirname(os.path.abspath(__file__))
CFG_PATH = os.path.join(HERE, 'bridge_config.json')
LOCK = threading.Lock()  # API MetaTrader5 tidak aman dipakai banyak thread sekaligus

TF = {
    60: 'M1', 120: 'M2', 180: 'M3', 240: 'M4', 300: 'M5', 360: 'M6', 600: 'M10', 720: 'M12', 900: 'M15',
    1200: 'M20', 1800: 'M30', 3600: 'H1', 7200: 'H2', 10800: 'H3', 14400: 'H4', 21600: 'H6', 28800: 'H8',
    43200: 'H12', 86400: 'D1', 604800: 'W1', '1M': 'MN1',
}


def load_cfg():
    cfg = {}
    if os.path.exists(CFG_PATH):
        try:
            with open(CFG_PATH, encoding='utf-8') as f:
                cfg = json.load(f)
        except Exception:
            cfg = {}
    changed = False
    if not cfg.get('key'):
        cfg['key'] = secrets.token_urlsafe(24)
        changed = True
    cfg.setdefault('port', 8765)
    cfg.setdefault('terminal_path', '')   # isi bila punya beberapa terminal MT5, mis. C:\\Program Files\\OANDA MetaTrader 5\\terminal64.exe
    cfg.setdefault('server_utc_offset_hours', None)  # None = deteksi otomatis
    # opsional (wajib di Linux/Wine tanpa layar): bridge membuka & login MT5 sendiri
    cfg.setdefault('login', '')
    cfg.setdefault('password', '')
    cfg.setdefault('server', '')
    if changed or not os.path.exists(CFG_PATH):
        save_cfg(cfg)
    return cfg


def save_cfg(cfg):
    with open(CFG_PATH, 'w', encoding='utf-8') as f:
        json.dump(cfg, f, indent=2)


CFG = load_cfg()


# ---------------------------------------------------------------- MetaTrader 5
def ensure_mt5():
    if mt5.terminal_info() is not None and mt5.account_info() is not None:
        return
    mt5.shutdown()
    kw = {'timeout': 120000}
    if CFG.get('login'):
        kw.update(login=int(CFG['login']), password=str(CFG.get('password', '')), server=str(CFG.get('server', '')))
    ok = mt5.initialize(CFG['terminal_path'], **kw) if CFG.get('terminal_path') else mt5.initialize(**kw)
    if not ok:
        raise RuntimeError('Tidak bisa terhubung ke terminal MT5 (%s). Periksa terminal_path / login / password / server.' % (mt5.last_error(),))
    if mt5.account_info() is None and CFG.get('login'):
        mt5.login(int(CFG['login']), password=str(CFG.get('password', '')), server=str(CFG.get('server', '')), timeout=120000)
    if mt5.account_info() is None:
        raise RuntimeError('Terminal MT5 belum login ke akun mana pun (%s).' % (mt5.last_error(),))


# Waktu bar dari MT5 memakai jam server broker (mis. GMT+2/+3), bukan UTC. Selisihnya dihitung dari kutipan terbaru.
_offset = {'sec': None, 'at': 0}


def server_offset():
    fixed = CFG.get('server_utc_offset_hours')
    if fixed is not None:
        return int(float(fixed) * 3600)
    if _offset['sec'] is not None and time.time() - _offset['at'] < 600:
        return _offset['sec']
    latest = 0
    for s in mt5.symbols_get() or []:
        if s.visible and s.time > latest:
            latest = s.time
    diff = latest - time.time()
    # pasar aktif: kutipan terbaru berselisih hampir tepat kelipatan 30 menit dari jam sekarang
    rounded = round(diff / 1800) * 1800
    if latest and abs(diff - rounded) < 300 and abs(rounded) <= 14 * 3600:
        _offset['sec'] = int(rounded)
        CFG['_last_offset'] = int(rounded)
        save_cfg(CFG)
    elif _offset['sec'] is None:
        _offset['sec'] = int(CFG.get('_last_offset', 0))
    _offset['at'] = time.time()
    return _offset['sec']


def norm(s):
    return re.sub(r'[^A-Z0-9]', '', str(s).upper())


_names = {'list': [], 'at': 0}
_resolved = {}


class NotFound(Exception):
    pass


def all_symbols():
    if time.time() - _names['at'] > 600 or not _names['list']:
        _names['list'] = [s.name for s in (mt5.symbols_get() or [])]
        _names['at'] = time.time()
    return _names['list']


def resolve(symbol, alt):
    key = (symbol, alt)
    if key in _resolved:
        return _resolved[key]
    names = all_symbols()
    exact = set(names)
    wanted = [symbol] + [a for a in alt.split(',') if a]
    found = None
    for w in wanted:          # 1) nama persis
        if w in exact:
            found = w
            break
    if not found:             # 2) sama setelah dinormalisasi (EUR/USD, eurusd)
        for w in wanted:
            nw = norm(w)
            hit = [n for n in names if norm(n) == nw]
            if hit:
                found = hit[0]
                break
    if not found:             # 3) dengan akhiran akun (XAUUSDm, EURUSD.r, US30Cash, …) — yang terpendek
        for w in wanted:
            nw = norm(w)
            if len(nw) < 3:
                continue
            hit = sorted([n for n in names if norm(n).startswith(nw) and len(norm(n)) - len(nw) <= 5], key=len)
            if hit:
                found = hit[0]
                break
    if found:
        _resolved[key] = found
    return found


def get_rates(name, tf_code, count, to_ms):
    tf = getattr(mt5, 'TIMEFRAME_' + tf_code)
    if not mt5.symbol_select(name, True):
        raise NotFound('Simbol %s tidak bisa dipilih di MT5' % name)
    off = server_offset()
    rates = None
    for attempt in range(3):  # riwayat bisa belum terunduh saat pertama diminta
        if to_ms:
            # bar yang dibuka sebelum 'to' (jam server)
            rates = mt5.copy_rates_from(name, tf, int(to_ms / 1000) + off - 1, count)
        else:
            rates = mt5.copy_rates_from_pos(name, tf, 0, count)
        if rates is not None and len(rates):
            break
        time.sleep(0.6)
    if rates is None:
        rates = []
    out = []
    for r in rates:
        t = (int(r['time']) - off) * 1000
        if to_ms and t >= to_ms:
            continue
        out.append({'t': t, 'o': float(r['open']), 'h': float(r['high']), 'l': float(r['low']),
                    'c': float(r['close']), 'v': float(r['tick_volume'])})
    return out


# ---------------------------------------------------------------- HTTP
class Handler(BaseHTTPRequestHandler):
    server_version = 'LokiChartBridge/' + VERSION

    def log_message(self, fmt, *args):
        sys.stdout.write('%s %s\n' % (time.strftime('%H:%M:%S'), fmt % args))

    def send(self, code, body):
        data = json.dumps(body).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', 'X-Key, Content-Type')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        self.send(204, {})

    def do_GET(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        key = self.headers.get('X-Key') or q.get('key', '')
        if not secrets.compare_digest(str(key), str(CFG['key'])):
            return self.send(401, {'error': 'kunci salah'})
        try:
            with LOCK:
                ensure_mt5()
                if u.path == '/ping':
                    a = mt5.account_info()
                    return self.send(200, {'ok': True, 'version': VERSION, 'login': a.login, 'server': a.server,
                                           'company': a.company, 'utc_offset_hours': server_offset() / 3600})
                if u.path == '/symbols':
                    s = norm(q.get('q', ''))
                    rows = [{'name': x.name, 'desc': x.description, 'digits': x.digits}
                            for x in (mt5.symbols_get() or []) if not s or s in norm(x.name) or s in norm(x.description)]
                    return self.send(200, rows[:300])
                if u.path == '/candles':
                    tf_raw = q.get('tf', '3600')
                    tf_code = TF.get('1M' if tf_raw == '1M' else int(float(tf_raw)))
                    if not tf_code:
                        return self.send(400, {'error': 'interval tidak didukung'})
                    count = max(1, min(int(float(q.get('count', 300))), 5000))
                    to_ms = int(float(q['to'])) if q.get('to') else None
                    name = resolve(q.get('symbol', ''), q.get('alt', ''))
                    if not name:
                        return self.send(404, {'error': 'simbol %s tidak ada di akun ini' % q.get('symbol', '')})
                    candles = get_rates(name, tf_code, count, to_ms)
                    return self.send(200, {'symbol': name, 'candles': candles})
            return self.send(404, {'error': 'alamat tidak dikenal'})
        except NotFound as e:
            return self.send(404, {'error': str(e)})
        except Exception as e:
            return self.send(500, {'error': str(e)})


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--port', type=int, default=CFG.get('port', 8765))
    ap.add_argument('--host', default='0.0.0.0')
    args = ap.parse_args()
    try:
        ensure_mt5()
        a = mt5.account_info()
        print('Terhubung ke MT5: akun %s @ %s (%s)' % (a.login, a.server, a.company))
        print('Selisih jam server: GMT%+g' % (server_offset() / 3600))
    except Exception as e:
        print('PERINGATAN:', e)
    print('')
    print('LokiChart MT5 Bridge %s berjalan di port %d' % (VERSION, args.port))
    print('Kunci (isi di LokiChart, JANGAN dibagikan): %s' % CFG['key'])
    print('Tekan Ctrl+C untuk berhenti.')
    ThreadingHTTPServer((args.host, args.port), Handler).serve_forever()


if __name__ == '__main__':
    main()
