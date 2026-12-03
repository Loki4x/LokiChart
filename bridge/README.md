# LokiChart MT5 Bridge (gratis)

Skrip kecil yang mengambil data candle dari **terminal MetaTrader 5** di PC/VPS Windows Anda
(mis. akun demo **OANDA Global Markets**) dan mengirimkannya ke LokiChart. Tidak perlu MetaApi
dan tidak perlu API OANDA.

```
LokiChart (HP / server LokiChart)  ──HTTP + kunci──►  VPS Windows: lokichart_bridge.py ◄──► MetaTrader 5 (login akun demo)
```

## Yang dibutuhkan
- VPS **Windows** (Windows Server 2016+ / Windows 10/11) **atau Linux Ubuntu/Debian** (lewat Wine, lihat bagian Linux), RAM ≥ 2 GB.
- Akun MT5 (demo pun cukup) — mis. akun demo OANDA, login & password dari email OANDA.

## VPS Linux (Ubuntu / Debian) — otomatis
Masuk ke VPS lewat SSH, lalu jalankan:
```bash
curl -fsSL https://raw.githubusercontent.com/Loki4x/LokiChart/main/bridge/setup-linux.sh -o setup-linux.sh
bash setup-linux.sh
```
Skrip memasang Wine, layar virtual (Xvfb), MetaTrader 5, Python + paket MetaTrader5, lalu menanyakan
**nomor login, server (mis. `OANDA_Global-Demo-1`) dan password MT5** — disimpan hanya di VPS
(`~/lokichart-bridge/bridge_config.json`, izin 600). Bridge berjalan sebagai layanan `lokichart-bridge`
yang menyala otomatis saat VPS restart. Di akhir, skrip menampilkan **alamat & kunci** untuk diisi di LokiChart.
Prosesnya 10–20 menit.

Perintah berguna:
```bash
sudo journalctl -u lokichart-bridge -f        # log
sudo systemctl restart lokichart-bridge       # mulai ulang
cat ~/lokichart-bridge/bridge_config.json     # lihat kunci / ubah login lalu restart
```
Jika ada firewall di dasbor penyedia VPS, buka port **TCP 8765**.
Bila server OANDA tidak ditemukan oleh MT5 standar, isi `server` persis seperti di email OANDA lalu restart layanan.

## Langkah pemasangan Windows (sekali saja)
1. **Masuk ke VPS** lewat Remote Desktop (RDP).
2. **Pasang MetaTrader 5** dari situs broker (untuk OANDA: unduh "OANDA MetaTrader 5"),
   lalu **login** ke akun (File → Login to Trade Account; server mis. `OANDA_Global-Demo-1`).
   Pastikan harga di Market Watch bergerak.
3. Di MT5: **Tools → Options → Charts → "Max bars in chart"** → pilih `Unlimited` atau ≥ 100000
   (agar riwayat panjang bisa diambil).
4. **Pasang Python 3** (64-bit) dari <https://www.python.org/downloads/windows/> —
   centang **"Add python.exe to PATH"** saat memasang.
5. Salin folder `bridge` ini ke VPS (mis. `C:\lokichart-bridge`). Isinya:
   `lokichart_bridge.py`, `install.bat`, `start.bat`.
6. Klik kanan **`install.bat` → Run as administrator** (memasang paket `MetaTrader5` dan membuka port 8765 di Windows Firewall).
7. Jalankan **`start.bat`**. Jendela akan menampilkan:
   ```
   Terhubung ke MT5: akun 123456 @ OANDA_Global-Demo-1 (OANDA ...)
   LokiChart MT5 Bridge 1.0 berjalan di port 8765
   Kunci (isi di LokiChart, JANGAN dibagikan): xxxxxxxxxxxxxxxx
   ```
   Kunci juga tersimpan di `bridge_config.json`. **Jangan kirim kunci ini ke siapa pun / chat.**
8. Di **panel penyedia VPS** (mis. firewall/security group di dasbor penyedia), buka port **TCP 8765** juga
   bila ada firewall di sisi penyedia.
9. Uji dari HP: buka browser ke `http://IP-VPS:8765/ping` — harus muncul `{"error": "kunci salah"}`
   (artinya bridge bisa dijangkau; kunci memang tidak dikirim dari browser).

## Menghubungkan ke LokiChart
- **Login sebagai admin (mode cloud):** Menu → Akun Broker (Dashboard admin) → bagian **MT5 Bridge (VPS sendiri)**:
  - Nama tampilan: mis. `OANDA MT5`
  - Alamat bridge: `http://IP-VPS:8765`
  - Kunci bridge: kunci dari langkah 7
  - Tekan **Simpan & uji koneksi** → harus muncul `OANDA MT5: ✓ terhubung`.
  Kunci tersimpan di server LokiChart (tidak di HP pengguna), dan semua pengguna bisa memakai data ini.
- **Tanpa login (mode langsung):** Menu → Akun Broker → isi bagian yang sama di perangkat.

Setelah itu broker **OANDA MT5** muncul di pencarian simbol (tab sendiri). Simbol umum (XAUUSD, EURUSD, US30, NAS100, …)
dicocokkan otomatis dengan nama di MT5 (mis. `XAUUSD.sml`, `US30Cash`). Simbol lain: ketik nama persisnya seperti di
MT5 lalu tekan "+".

## Agar tetap berjalan
- Saat keluar dari RDP, **tutup jendela RDP (X)** — jangan *Sign out*, supaya MT5 & bridge tetap jalan.
- Mulai otomatis setelah VPS restart: tekan `Win+R` → ketik `shell:startup` → buat *shortcut* ke `start.bat` di folder itu,
  lalu atur Windows agar login otomatis (atau masuk RDP sekali setelah restart). Tambahkan juga shortcut terminal MT5.
- `start.bat` otomatis menyalakan ulang bridge bila berhenti.

## Pengaturan lanjutan (`bridge_config.json`)
| Kunci | Arti |
|---|---|
| `key` | kunci rahasia (hapus baris ini lalu jalankan ulang untuk membuat kunci baru) |
| `port` | port HTTP (default 8765; ubah juga aturan firewall) |
| `terminal_path` | jalur `terminal64.exe` bila ada beberapa MT5 terpasang |
| `login`, `password`, `server` | opsional di Windows (wajib di Linux): bridge membuka & login MT5 sendiri |
| `server_utc_offset_hours` | jam server broker terhadap UTC (mis. `2` atau `3`). Kosong/`null` = deteksi otomatis |

## Masalah umum
| Pesan | Solusi |
|---|---|
| `MT5 Bridge tidak dapat dihubungi` | VPS mati, `start.bat` tidak berjalan, atau port 8765 belum dibuka (Windows Firewall **dan** firewall penyedia VPS) |
| `MT5 Bridge: kunci salah` | salin ulang kunci dari jendela bridge / `bridge_config.json` |
| `Tidak bisa terhubung ke terminal MT5` | buka MT5 dan login; bila ada beberapa MT5, isi `terminal_path` |
| `simbol … tidak ada di akun ini` | lihat nama persis di Market Watch MT5 (klik kanan → Symbols), lalu tambahkan nama itu di pencarian LokiChart |
| Jam candle bergeser | isi `server_utc_offset_hours` (OANDA/kebanyakan broker: `2` di musim dingin, `3` di musim panas) |

Keamanan: bridge hanya **membaca** data harga — tidak bisa membuka/menutup order. Tetap gunakan akun demo atau
*investor password* bila memungkinkan.
