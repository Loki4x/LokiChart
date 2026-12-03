#!/usr/bin/env bash
# LokiChart MT5 Bridge — pemasangan di VPS Linux (Ubuntu/Debian) memakai Wine, tanpa layar.
# Memasang: Wine, Xvfb (layar virtual), MetaTrader 5, Python (Windows) + paket MetaTrader5,
# lalu menjalankan bridge sebagai layanan systemd yang menyala otomatis saat VPS restart.
#
#   curl -fsSL https://raw.githubusercontent.com/Loki4x/LokiChart/main/bridge/setup-linux.sh -o setup-linux.sh
#   bash setup-linux.sh
set -euo pipefail

PORT="${PORT:-8765}"
PYVER="3.11.9"
RAW="https://raw.githubusercontent.com/Loki4x/LokiChart/main/bridge"
DIR="$HOME/lokichart-bridge"
export WINEPREFIX="$HOME/.mt5"
export WINEARCH=win64
export WINEDEBUG=-all
export WINEDLLOVERRIDES="mscoree,mshtml="   # tanpa dialog Wine Mono/Gecko
SUDO=""; [ "$(id -u)" -ne 0 ] && SUDO="sudo"
# apt tanpa dialog (needrestart tidak menanyakan/merestart layanan lain di VPS)
APT="$SUDO env DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=l NEEDRESTART_SUSPEND=1 apt-get -o Dpkg::Options::=--force-confold"
trap 'echo; echo "GAGAL di baris $LINENO: $BASH_COMMAND"; echo "Kirim screenshot pesan ini (tanpa password/kunci)."' ERR
dl() { # unduh dengan pesan jelas; coba beberapa alamat
  local out="$1"; shift
  for u in "$@"; do
    echo "Mengunduh $u"
    if wget --tries=2 --timeout=30 -O "$out" "$u" 2>&1 | tail -2 && [ -s "$out" ]; then return 0; fi
    if curl -fL --connect-timeout 20 --retry 1 -A "Mozilla/5.0" -o "$out" "$u" && [ -s "$out" ]; then return 0; fi
    echo "  gagal dari alamat ini"
  done
  echo "Tidak bisa mengunduh $(basename "$out"). Periksa koneksi internet VPS."; return 1
}
say() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }

. /etc/os-release
case "$ID" in ubuntu|debian) ;; *) echo "Skrip ini untuk Ubuntu/Debian (terdeteksi: $ID)."; exit 1;; esac

say "1/7 Memasang Wine & Xvfb"
$SUDO dpkg --add-architecture i386
$APT update -y
$APT install -y wget curl ca-certificates xvfb xauth cabextract procps python3
if ! command -v wine >/dev/null; then
  $SUDO mkdir -pm755 /etc/apt/keyrings
  if $SUDO wget -qO /etc/apt/keyrings/winehq-archive.key https://dl.winehq.org/wine-builds/winehq.key && \
     $SUDO wget -qNP /etc/apt/sources.list.d/ "https://dl.winehq.org/wine-builds/$ID/dists/$VERSION_CODENAME/winehq-$VERSION_CODENAME.sources"; then
    $APT update -y
    $APT install -y --install-recommends winehq-stable || $APT install -y wine wine64 wine32
  else
    $APT install -y wine wine64 wine32
  fi
fi
wine --version

say "2/7 Menyiapkan Wine ($WINEPREFIX)"
mkdir -p "$DIR"
# layar virtual untuk pemasangan
pgrep -f "Xvfb :99" >/dev/null || (Xvfb :99 -screen 0 1280x800x24 >/dev/null 2>&1 &)
export DISPLAY=:99
sleep 2
wineboot -u >/dev/null 2>&1 || true
wine reg add "HKCU\\Software\\Wine" /v Version /t REG_SZ /d win10 /f >/dev/null 2>&1 || true

MT5="$WINEPREFIX/drive_c/Program Files/MetaTrader 5/terminal64.exe"
# Alternatif bila server MetaQuotes diblokir: salin folder MT5 dari PC Windows sebagai ~/lokichart-bridge/mt5.zip
if [ ! -f "$MT5" ] && [ -f "$DIR/mt5.zip" ]; then
  say "3/7 Memasang MetaTrader 5 dari $DIR/mt5.zip"
  $APT install -y unzip
  T="$DIR/mt5-unzip"; rm -rf "$T"; mkdir -p "$T"; unzip -q "$DIR/mt5.zip" -d "$T"
  F="$(find "$T" -iname terminal64.exe | head -1)"
  [ -n "$F" ] || { echo "terminal64.exe tidak ada di mt5.zip"; exit 1; }
  mkdir -p "$(dirname "$MT5")"; rm -rf "$(dirname "$MT5")"; mv "$(dirname "$F")" "$(dirname "$MT5")"; rm -rf "$T"
fi
if [ ! -f "$MT5" ]; then
  say "3/7 Memasang MetaTrader 5 (beberapa menit)"
  # MT5 versi baru butuh Microsoft Edge WebView2
  if dl "$DIR/webview2.exe" "https://go.microsoft.com/fwlink/p/?LinkId=2124703"; then
    timeout 600 wine "$DIR/webview2.exe" /silent /install >/dev/null 2>&1 || true
  fi
  dl "$DIR/mt5setup.exe" \
    https://download.mql5.com/cdn/web/metaquotes.software.corp/mt5/mt5setup.exe \
    https://download.terminal.free/cdn/web/metaquotes.software.corp/mt5/mt5setup.exe
  echo "Menjalankan pemasang MT5 (layar akan diam beberapa menit)…"
  timeout 900 wine "$DIR/mt5setup.exe" /auto >/dev/null 2>&1 || true
  # pemasang langsung membuka terminal — tutup dulu
  for i in $(seq 1 60); do [ -f "$MT5" ] && break; sleep 5; done
  wineserver -k || true
fi
[ -f "$MT5" ] || { echo "MetaTrader 5 gagal terpasang ($MT5 tidak ada)"; exit 1; }
echo "MT5: $MT5"

PY='C:\Program Files\Python311\python.exe'
if [ ! -f "$WINEPREFIX/drive_c/Program Files/Python311/python.exe" ]; then
  say "4/7 Memasang Python $PYVER (Windows) di Wine"
  dl "$DIR/python.exe" "https://www.python.org/ftp/python/$PYVER/python-$PYVER-amd64.exe"
  wine "$DIR/python.exe" /quiet InstallAllUsers=1 PrependPath=1 Include_test=0 Include_doc=0 Include_tcltk=0 >/dev/null 2>&1 || true
  wineserver -w || true
fi
[ -f "$WINEPREFIX/drive_c/Program Files/Python311/python.exe" ] || { echo "Python gagal terpasang di Wine"; exit 1; }

say "5/7 Memasang paket MetaTrader5"
wine "$PY" -m pip install --upgrade pip >/dev/null 2>&1 || true
wine "$PY" -m pip install MetaTrader5

say "6/7 Mengunduh bridge & mengisi akun MT5"
if [ -f "$(dirname "$0")/lokichart_bridge.py" ]; then cp "$(dirname "$0")/lokichart_bridge.py" "$DIR/"; else dl "$DIR/lokichart_bridge.py" "$RAW/lokichart_bridge.py"; fi
if [ ! -f "$DIR/bridge_config.json" ] || ! grep -q '"login": "[0-9]' "$DIR/bridge_config.json"; then
  echo "Isi data akun MT5 (mis. akun demo OANDA). Disimpan HANYA di VPS ini: $DIR/bridge_config.json"
  read -rp  "  Nomor login MT5      : " LOGIN
  read -rp  "  Server (mis. OANDA_Global-Demo-1): " SERVER
  read -rsp "  Password MT5         : " PASS; echo
  KEY=$(head -c 32 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 32)
  LOGIN="$LOGIN" SERVER="$SERVER" PASS="$PASS" KEY="$KEY" PORT="$PORT" python3 - "$DIR/bridge_config.json" <<'PYEOF'
import json, os, sys
json.dump({'key': os.environ['KEY'], 'port': int(os.environ['PORT']),
           'terminal_path': 'C:\\Program Files\\MetaTrader 5\\terminal64.exe',
           'server_utc_offset_hours': None, 'login': os.environ['LOGIN'].strip(),
           'password': os.environ['PASS'], 'server': os.environ['SERVER'].strip()}, open(sys.argv[1], 'w'), indent=2)
PYEOF
  chmod 600 "$DIR/bridge_config.json"
fi

say "7/7 Membuat layanan systemd (menyala otomatis)"
WINE_BIN="$(command -v wine)"
$SUDO tee /etc/systemd/system/lokichart-xvfb.service >/dev/null <<UNIT
[Unit]
Description=Layar virtual untuk MetaTrader 5
[Service]
User=$(id -un)
ExecStart=/usr/bin/Xvfb :99 -screen 0 1280x800x24
Restart=always
[Install]
WantedBy=multi-user.target
UNIT
$SUDO tee /etc/systemd/system/lokichart-bridge.service >/dev/null <<UNIT
[Unit]
Description=LokiChart MT5 Bridge
After=network-online.target lokichart-xvfb.service
Requires=lokichart-xvfb.service
[Service]
User=$(id -un)
WorkingDirectory=$DIR
Environment=DISPLAY=:99
Environment=WINEPREFIX=$WINEPREFIX
Environment=WINEDEBUG=-all
Environment=PYTHONUNBUFFERED=1
ExecStart=$WINE_BIN "$WINEPREFIX/drive_c/Program Files/Python311/python.exe" lokichart_bridge.py
Restart=always
RestartSec=15
[Install]
WantedBy=multi-user.target
UNIT
pkill -f "Xvfb :99" || true
wineserver -k || true
$SUDO systemctl daemon-reload
$SUDO systemctl enable --now lokichart-xvfb.service lokichart-bridge.service
if command -v ufw >/dev/null && $SUDO ufw status | grep -q active; then $SUDO ufw allow "$PORT"/tcp; fi

echo "Menunggu bridge & MT5 menyala (bisa 1-2 menit)…"
for i in $(seq 1 40); do curl -s -m 3 "http://127.0.0.1:$PORT/ping" >/dev/null 2>&1 && break; sleep 5; done
KEY=$(python3 -c "import json;print(json.load(open('$DIR/bridge_config.json'))['key'])")
IP=$(curl -s -m 5 https://api.ipify.org || hostname -I | awk '{print $1}')
echo
curl -s -m 30 -H "X-Key: $KEY" "http://127.0.0.1:$PORT/ping" || true
echo
say "Selesai"
echo "Isi di LokiChart → Akun Broker → MT5 Bridge:"
echo "  Alamat : http://$IP:$PORT"
echo "  Kunci  : $KEY      (JANGAN dibagikan / dikirim ke chat)"
echo
echo "Log  : sudo journalctl -u lokichart-bridge -f"
echo "Ulang: sudo systemctl restart lokichart-bridge"
echo "Jika ada firewall di dasbor penyedia VPS, buka port TCP $PORT di sana."
