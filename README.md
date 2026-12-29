# LokiChart

Aplikasi charting untuk analisa pasar — **aplikasi Android (APK)** dan versi web — dengan data candle dari **OANDA**, **Binance**, dan akun **MetaTrader 4/5** broker mana pun (Pepperstone, Exness, GBE brokers, …) lewat MetaApi, plus 76 alat gambar dan 16 indikator.

## Aplikasi Android (APK)

APK di-build otomatis oleh **GitHub Actions** (`.github/workflows/android.yml`) setiap ada push ke `main`.

**Mengunduh APK:** buka halaman **Releases** repo ini dan unduh `LokiChart-vX.Y.Z.apk`.
Build dari setiap push ke `main` juga tersedia di tab **Actions** → *Build APK Android* → **Artifacts** (zip).

**Rilis otomatis:** setiap push ke `main` otomatis membuat rilis baru di **Releases** dengan versi yang naik sendiri
(`v1.0.0` → `v1.0.1` → `v1.0.2` …), lengkap dengan daftar perubahan dan file APK.

- Untuk menaikkan versi minor/mayor (mis. ke `1.1.0` atau `2.0.0`), ubah `"version"` di `package.json`; rilis berikutnya memakai versi itu lalu lanjut naik dari sana.
- Bisa juga manual: tab **Actions** → *Build APK Android* → **Run workflow** → isi *Versi rilis*.

Nomor versi dipakai sebagai `versionName` APK, dan `versionCode` naik otomatis sehingga APK baru bisa meng-update yang lama.

**Kredensial broker** diisi di dalam aplikasi: ketuk ikon ⚙ (atau badge "DATA DEMO") → isi token OANDA (akun demo/Practice pun bisa) → *Simpan & uji koneksi*. Binance tidak perlu akun.
Kredensial disimpan hanya di HP dan aplikasi menghubungi OANDA/Binance secara langsung — tidak perlu server.

> Kredensial broker sengaja **tidak** dimasukkan ke GitHub Secrets/APK: repo ini public, sehingga APK bisa diunduh siapa saja dan isi APK dapat dibongkar.

### Kunci tanda tangan APK (WAJIB agar update tidak perlu uninstall)

Android hanya mau meng-update aplikasi bila APK baru ditandatangani dengan kunci yang **sama**.
Cara termudah (bisa dari HP): di GitHub buka **Settings → Secrets and variables → Actions → New repository secret**:

| Nama | Isi |
|---|---|
| `SIGNING_PASSPHRASE` | kata sandi panjang buatan Anda (minimal 12 karakter, disarankan 20+). **Simpan baik-baik dan jangan diganti.** |

Workflow menurunkan kunci tanda tangan yang selalu sama dari kata sandi itu (`.github/scripts/derive_keystore.py`).
Tanpa secret ini, setiap rilis memakai kunci acak sehingga update harus uninstall dulu.

Alternatif bagi yang sudah punya keystore sendiri: isi `ANDROID_KEYSTORE_BASE64` (isi `base64 -w0 file.keystore`), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.

Sebelum uninstall, gunakan **Menu → Cadangkan data** lalu **Pulihkan data** setelah install ulang agar gambar, indikator, alarm, dan daftar pantau tidak hilang.

### Build APK di komputer sendiri (opsional)

Butuh Node 22+, JDK 21, dan Android SDK.

```bash
npm install
npx cap add android
npm run android:build
```


## Akun & Admin (Supabase)

Aplikasi wajib login (email & password) bila Supabase sudah dikonfigurasi. API key broker disimpan di server dan hanya bisa dilihat/diubah admin; pengguna hanya menerima data chart lewat fungsi server `candles`.

**Langkah menyiapkan (sekali saja):**
1. Buat proyek gratis di [supabase.com](https://supabase.com). Catat **Project URL**, **anon public key** (Project Settings → API), **Project ref** (bagian URL, mis. `abcd1234`), dan **Database password** saat membuat proyek.
2. Buat **access token** di Supabase: Account → Access Tokens.
3. Di GitHub repo → Settings → Secrets and variables → Actions:
   - **Variables:** `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_PROJECT_REF`
   - **Secrets:** `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`
4. Jalankan workflow **Deploy Supabase** (Actions → Deploy Supabase → Run workflow). Ini membuat tabel `profiles` & `broker_settings` beserta aturan keamanannya, dan men-deploy fungsi `candles`.
5. Jalankan ulang workflow APK (atau push perubahan) agar APK berisi konfigurasi Supabase, lalu install.
6. Daftar di aplikasi dengan email Anda, lalu di Supabase → SQL Editor jalankan:
   `update public.profiles set role = 'admin' where email = 'EMAIL_ANDA';`
   Masuk ulang: menu **Dashboard admin** muncul (Broker & API key, Pengguna).

Supabase → Authentication → Providers → Email: aktifkan/nonaktifkan "Confirm email" sesuai kebutuhan. Bila aktif, ubah template email di **Authentication → Emails → Templates → Confirm signup** agar menampilkan kode OTP **`{{ .Token }}`** (bukan tautan `{{ .ConfirmationURL }}`). Paket gratis Supabase dijeda bila proyek tidak dipakai 7 hari; buka dashboard Supabase untuk mengaktifkannya lagi.

Selama `SUPABASE_URL` kosong, aplikasi tetap berjalan tanpa login seperti sebelumnya.

## Skrip saya (Pine Script)

Buat indikator sendiri: **Indikator → Skrip saya → Buat skrip**, tulis/tempel kode, lalu **Tambahkan ke chart**.
LokiChart menjalankan *subset* Pine Script v5/v6 dengan penerjemah sendiri (`public/js/pine.js`), bar demi bar seperti TradingView.

- Didukung: `indicator()/study()`, `input.*` (otomatis jadi pengaturan, dikelompokkan per `group`), `var`, `:=`, `+=`, `if/else`, `for`, `for … in`,
  `while`, `switch`, fungsi & `method` sendiri, `type` (UDT) + `.new()` dan field `obj.x := …`, tuple `[a, b] = …`, riwayat `close[1]`,
  beberapa perintah dalam satu baris (`a := 1, b := 2`), `array.*`, `line/box/label` (+ semua setter/getter, `xloc.bar_time`),
  `time(tf, sesi, zona)`, `timeframe.change`, `na/nz`, `math.*`, `ta.*` (sma, ema, rma, wma, hma, vwma, rsi, macd, bb, atr, stdev, highest, lowest,
  change, crossover/crossunder, pivothigh/low, stoch, cci, mfi, vwap, dmi, supertrend, linreg, valuewhen, barssince, …), `color.*`, `str.*`,
  `plot`, `hline`, `fill` (termasuk gradien), `bgcolor`, `plotshape`, `plotchar`, `plotarrow`, `plotcandle`, `plotbar`, `barcolor`. `chart.fg_color/bg_color`.
  Contoh yang sudah diuji: *ICT Killzones Toolkit* dan *Volumetric Order Flow Structure* [LuxAlgo].
- Strategi: `strategy()` + `strategy.entry/order/exit/close/close_all/cancel` (market, limit, stop, profit/loss, trailing, pyramiding, komisi),
  variabel `strategy.position_size`, `netprofit`, `equity`, `opentrades.*`, `closedtrades.*`. Penanda masuk/keluar dan ringkasan backtest tampil di chart.
- `request.security` dan `request.security_lower_tf`: timeframe lebih tinggi/rendah dari simbol yang sama (digabung dari data chart) atau simbol lain
  (diambil dari broker, hasil diperbarui otomatis setelah data tiba); `lookahead`, `gaps`, `ticker.heikinashi`.
- `table` (sel, warna, merge), `map`, `matrix`, `linefill`, `polyline`, `chart.point`, `enum` + `input.enum`, `str.format` dengan pola angka/tanggal,
  sintaks v4 (`study`, `security`, `rsi()`, `tickerid`, `transp`, `iff` …), `library`/`export`.
- Tooltip label & sel tabel (`tooltip=`, `set_tooltip`, `cell_set_tooltip`) muncul saat diketuk.
- Belum didukung: `import` library, `request.financial/economic/dividends`, ticker renko/kagi. Error ditampilkan dengan nomor baris.
- Skrip disimpan di perangkat, dan bila login (mode cloud) juga di tabel `user_scripts` sehingga tersinkron antar perangkat.

## Versi web (dengan server)

Butuh Node.js 22+.

```bash
cp .env.example .env    # isi kredensial broker
npm start               # buka http://localhost:3000
```

Pada versi web, kredensial diatur di `.env` server (browser tidak bisa memanggil API broker langsung karena CORS).

Jika kredensial belum diisi, aplikasi memakai **data demo sintetis** (badge oranye "DATA DEMO") agar tetap bisa dicoba. Data demo **bukan** harga pasar asli. Setelah kredensial diisi, badge berubah menjadi "● LIVE".

## Sumber data

| Broker | API | Yang perlu diisi (web: `.env`) |
|---|---|---|
| OANDA | v20 REST (`/v3/instruments/{inst}/candles`) | `OANDA_API_KEY`, `OANDA_ENV` (`practice`/`live`) — di Android: layar Pengaturan |
| Binance | API data pasar publik — Spot (`/api/v3/klines`, `data-api.binance.vision` + cadangan `api.binance.com`) dan Futures USDⓈ-M (`fapi.binance.com/fapi/v1/klines`) | **tidak perlu akun / API key** — 28 pasangan spot + perpetual **XAUUSDT.P (emas)**, **XAGUSDT.P (perak)**, BTCUSDT.P, ETHUSDT.P. Simbol Binance lain bisa ditambahkan lewat pencarian (ketik kodenya; akhiran `.P` = futures perpetual). Harga perpetual Binance bisa sedikit berbeda dari harga spot broker forex. |

- Token OANDA dibuat di portal akun OANDA (Manage API Access).
- **Interval:** detik (5s–30s, OANDA), menit (1m, 2m, 3m, 5m, 10m, 15m, **30m, 45m**), jam (1h–12h), hari/minggu/bulan (1D, 1W, 1M, 3M, 6M, 12M), plus **interval khusus** (mis. 7m, 6h). Interval yang tidak disediakan broker dibentuk dengan menggabungkan candle dari interval lebih kecil (45m dari 15m, 3h dari 1h, bulan dari harian; minggu dimulai Senin).
- Daftar simbol ada di `public/js/data/symbols.js`; tambahkan simbol baru di sana.

## Fitur

- **Navigasi seperti aplikasi charting mobile:** Daftar Pantau · Chart · Jelajahi · Menu
- **Daftar Pantau:** harga & perubahan, ikhtisar simbol (grafik 1H–Seluruh, perubahan hari ini & sepanjang data, poin data penting, rentang 52 minggu, **musiman**, meter **Teknikal** Jual kuat–Beli kuat), tombol *Buka chart*
- **Roda simbol:** geser jari ke atas/bawah pada nama simbol di kiri bawah untuk berpindah antar simbol di **Daftar Pantau** (dengan interval terakhir yang dipakai); ketuk untuk mencari simbol
- Aplikasi selalu dibuka di halaman **Daftar Pantau**
- **Roda interval favorit:** geser jari ke atas/bawah pada interval di kiri bawah untuk berpindah antar interval favorit (berputar); daftar muncul di tengah chart dan chart langsung berganti
- **Panel Interval** (ketuk interval di kiri bawah): Rentang tanggal (1D, 5H, 1Bln, 3Bln, 6Bln, YTD, 1T, 5T, Semua), Favorit (tekan lama interval → ★), Detik, Menit, Jam, Hari, dan *Tambah interval khusus*
- **Chart:** candle / candle kosong / Heikin Ashi / bar / garis / area; toolbar bawah (simbol, interval, Gambar, Indikator, Layout, Peringatan, Jenis chart, Replay, Pohon objek, Pusat analisis, Undo/Redo, Layar penuh, Bagikan)
- **Pengaturan chart/simbol:** warna badan/batas/sumbu naik-turun, warnai berdasarkan penutupan sebelumnya, latar, grid, garis harga, hitung mundur, legenda OHLC (ketuk nama simbol di chart)
- **Layout:** 1, 2, 3, 4, 6, 8 chart (beberapa susunan) dengan **sinkronisasi** simbol, interval, crosshair, dan waktu
- **Judul simbol (kiri atas):** ketuk → bingkai + menu: tambahkan peringatan pada harga sekarang, tambah indikator, info simbol, salin harga, tempel gambar (salin gambar lewat menu ⋯ gambar), urutan visual (seri di depan/belakang gambar), sembunyikan seri, pengaturan
- **Legenda indikator (kiri atas):** ketuk nama indikator → bingkai dengan tombol 👁 sembunyikan, ⚙ pengaturan (tab **Input / Corak / Visibilitas**, tombol **Bawaan**: reset / simpan sebagai bawaan), 🗑 hapus, ⋯ (duplikat, urutan, sembunyikan/tampilkan/hapus semua). Indikator tersembunyi tampil pudar dengan ikon mata dicoret; tombol ^ melipat daftar.
- **Indikator, metrik dan strategi:** Favorit, Template indikator, kategori Tren/Osilator/Volume/Volatilitas — 16 indikator yang bisa diatur:
  Volume, SMA, EMA, WMA, Bollinger Bands, VWAP, Ichimoku, Supertrend, Pivot Points, **Struktur Pasar & Order Block** (HH/HL/LH/LL, BOS, CHoCH), RSI, MACD, Stochastic, ATR, CCI, OBV, ADX/DMI
- **Peringatan:** panel Daftar & Log; harga (melintasi / ke atas / ke bawah / di atas / di bawah) **dan peringatan pada garis gambar** (garis tren, sinar, garis horizontal, dll.); sekali atau berulang; notifikasi + bunyi + getar.
  - Saat aplikasi terbuka: diperiksa setiap 2 detik.
  - **Saat aplikasi ditutup (Android):** diperiksa di latar belakang kira-kira setiap 15 menit (batas minimum Android) memakai candle 1 menit sejak pemeriksaan terakhir, jadi persilangan di antara dua pemeriksaan tetap tertangkap. Butuh akun broker terisi (data demo tidak diperiksa). Beberapa merek HP membatasi aplikasi latar belakang — bila notifikasi tidak muncul, matikan *optimasi baterai* untuk LokiChart.
- **Replay bar:** tekan tombol replay → mode layar penuh dengan bar kontrol (⇤ pilih bar, ▶ putar/jeda, ⏭ maju, kecepatan, interval, ⏭| ke waktu nyata, ⚙, ✕). Geser **garis biru** ke bar awal — bar setelahnya tampak pudar dan label *Ulangi: tanggal* muncul — lalu **ketuk ikon gunting ✂** (chart langsung terpotong) atau tekan ▶. Interval bisa diganti saat replay dan berlanjut dari waktu yang sama. Saat ▶ berjalan, tampilan chart **diam** (tidak ikut bergeser) dan chart tetap bisa digeser/di-zoom; opsi *Geser otomatis mengikuti candle* ada di ⚙.
- **Paper trading di Replay:** panel mengambang **Jual · jumlah · Beli · Ratakan** (bisa digeser; order sekali ketuk) dengan uang virtual (saldo awal bisa diatur), SL/TP per posisi (dicek memakai high/low tiap bar), posisi tampil di chart dengan P/L, tutup manual/semua, statistik (winrate, P/L bersih, profit factor, terbaik/terburuk) dan riwayat sesi
- **Riwayat panjang:** saat chart digeser ke kiri, candle lama dimuat otomatis
- **Pusat analisis:** setup/simpan/buka layout, buat baru, pengaturan chart, detail simbol, teknikal
- **Jelajahi:** kenaikan & penurunan terbesar, paling volatil, peta panas (per broker & kategori)
- **Menu:** akun broker, tema, layar tetap menyala, **cadangkan & pulihkan data**, bilah alat gambar di kiri (opsional), notifikasi, hapus data, versi aplikasi
- **Gambar terpilih** menampilkan toolbar mengambang (bisa digeser): template, warna garis + opasitas, warna & ukuran teks, ketebalan, gaya garis, **pengaturan**, tambah peringatan, kunci, sembunyikan, hapus, lainnya (klon, urutan depan/belakang)
- **Dialog pengaturan gambar (seperti TradingView):** isi tab menyesuaikan alat. **Corak** (warna/gaya/tebal garis, ujung panah, perpanjang, titik tengah, label harga, **Statistik pilihan ganda**: rentang harga, perubahan persen, pip, rentang bar, rentang waktu, jarak, sudut + posisi + selalu tampilkan, latar, level), **Teks** (warna, ukuran, B/I, isi teks, penjajaran vertikal/horizontal, orientasi teks untuk Garis Vertikal), **Koordinat** (#titik: harga & nomor bar; Kanal Paralel: offset harga), **Visibilitas** (Detik/Menit/Jam/Hari/Minggu/Bulan, masing-masing dengan rentang min–maks + slider), **Template** (Simpan Sebagai…, Terapkan Pengaturan Awal, jadikan default)
- **Detail Peralatan Tren:** Garis Horizontal/Sinar Horizontal → label harga di sumbu; Garis Vertikal → label waktu + teks horizontal/vertikal; Garis Persilangan → label harga & waktu; Kanal Paralel → daftar level (-0.25…1.25, warna & gaya per level), perpanjang, latar; Puncak/Dasar Datar & Kanal Disjoin → perpanjang, label harga, latar; Pitchfork → perpanjang garis, warna median, level 0.25…2 dengan warna, gunakan satu warna, opasitas latar, dan pilihan **Corak** (Original / Schiff / Schiff Termodifikasi / Di Dalam)
- **Detail Gann & Fibonacci (seperti TradingView):** Fib Retracement & Ekstensi → garis tren, gaya garis level, perpanjang kiri/kanan, 24 level (centang/nilai/warna), gunakan satu warna, latar + opasitas, membalik, harga, level (nilai/persen), posisi label, ukuran font; Fib Kanal; Fib Zona Waktu & Waktu Berbasis Tren (label Kanan/Dasar); Fib Kipas Resisten Kecepatan (level harga & waktu, label kiri/kanan/teratas/dasar, grid, membalik); Fib Lingkaran; Fib Spiral (berlawanan arah jarum jam); Fib Busur (level-level, lingkaran penuh); Fib Baji; Pitchfan (median + level); Kotak Gann (level harga/waktu + latar masing-masing, sudut-sudut, membalik); Kotak Gann Paten (selalu persegi) & Persegi Gann (level 0–5, kipas 8×1…1×8, busur 1×0…5×1, rasio harga/bar, rentang dan rasio); Kipas Gann (1/8…8/1, latar, label)
- **Detail Motif (seperti TradingView):** XABCD, Cypher, Head and Shoulders, ABCD, Segitiga, Three Drives → Label (warna, ukuran, B/I), Batas (warna & gaya garis), Latar; label titik & rasio dalam kotak berwarna, garis leher H&S diperpanjang, segitiga menyatu ke puncak. Gelombang Elliott (Impulse, Koreksi, Segitiga, Kombo Dobel/Tripel) → Warna, Gelombang (garis bisa disembunyikan), Derajat 15 tingkat (Supermilenium … Amat kecil) yang mengubah notasi label: ((I)), (I), I, ((1)), (1), 1, ((i)), (i), i. Garis Siklus, Siklus Waktu (berulang ke dua arah, dengan latar), Garis Sinus → Garis
- **Detail Proyeksi dan Pengukuran (seperti TradingView):** Posisi Pembelian/Penjualan → tab Input (ukuran akun + mata uang, ukuran lot, risiko %/jumlah, harga entri, leverage, level profit & stop dalam tick/harga, presisi kuantitas) dan Corak (garis, warna stop/target, teks, label harga, statistik pilihan ganda, mode ringkas, selalu tampilkan) — label Target/Stop/PnL/Kuantitas/Rasio risk-reward; Prediksi Posisi (sukses/gagal, warna teks/latar/batas sumber, target, sukses, gagal); Motif Bar (salin pola bar, 7 mode, dicerminkan, membalik); Ghost Feed (rata-rata HL, varian, warna candle/batas/sumbu, transparansi); Sektor (latar gradasi 2 warna, batas); VWAP Terjangkar (pita standar deviasi/persentase ×3, sumber, warna tiap pita, latar, label harga); FRVP & AVP (layout baris, besar baris, volume naik/turun/total/delta, area nilai %, perpanjang kanan, nilai, lebar, penempatan kiri/kanan, VAH/VAL/POC, POC & VA berjalan, kotak histogram, label pada skala harga); Rentang Harga / Tanggal / Tanggal dan Harga (garis, batas, latar, perpanjang, statistik pilihan ganda termasuk volume, label + latar label)
- **Detail Bentuk-bentuk geometris (seperti TradingView):** Kuas (garis + ujung panah, latar), Penanda (warna, ketebalan 5–50px), Penanda Panah, Panah, Tanda panah ke atas/bawah, Persegi (perpanjang, batas, garis tengah, latar), Persegi Terputar, Jalur (ujung panah), Lingkaran, Elips, Polyline, Segitiga, Busur, Kurva & Lengkungan ganda (ujung panah, perpanjang, latar). Kategori panel kini: Peralatan Tren, Gann dan Fibonacci, Motif, Proyeksi dan pengukuran, Bentuk-bentuk geometris, Anotasi
- **Detail Anotasi (seperti TradingView):** Teks & Teks Terjangkar (tetap di posisi layar saat chart digeser) → warna, ukuran, B/I, latar, batas, pembungkus teks; Catatan (latar/batas label, warna garis); Catatan Harga (teks label, latar, batas, warna garis, perataan teks); Pin; Tabel (latar, batas, teks, perataan, jumlah baris/kolom, isi sel); Label (balon dengan ekor); Komentar; Label Harga; Signpost (pin emoji); Tanda Bendera; Gambar (pilih JPG/PNG/WEBP maks 2MB, transparansi); Post & Ide (tautan, tombol buka tautan). Setelah dibuat, alat teks langsung membuka tab Teks
- **Visual (seperti TradingView):** Emoji, Stiker, Ikon → panel pemilih di sisi kiri dengan tab Emoji / Stiker / Ikon dan lompatan per kategori (Senyuman & Orang, Hewan & Alam, Makanan, Aktivitas, Perjalanan, Objek, Simbol, Bendera; stiker Pasar & Trading; ikon Simbol, Alam, Mata Uang, Objek, Tanda Panah). Ketuk item lalu ketuk chart untuk menempel; ukuran, warna ikon, dan tombol Ganti… di dialog
- **Font teks gambar:** di tab Teks semua alat yang punya teks ada pilihan **Font**: Bawaan, Alegreya Sans SC Black, JMH Typewriter (file di `public/fonts/`)
- **Popup bisa dipindah:** semua dialog dan panel (pengaturan gambar/indikator/chart, Gambar, Interval, Layout, Pohon objek, Peringatan, Paper trading, Pusat analisis, Indikator, Cari, Akun broker) bisa digeser dengan menyeret judulnya; dialog pengaturan tidak menggelapkan chart
- **Ikon Visual:** 137 ikon Font Awesome (Gestur & Smiley, Simbol & Bendera, Alam, Mata Uang, Objek, Tanda Panah), bisa diwarnai dan diubah ukurannya. Ketuk area kosong (di luar panel) untuk menutup panel Gambar/Layout/Interval dan panel pemilih
- **Animasi halus:** panel meluncur + ubin alat bertahap, dialog membesar halus, pemilih Visual meluncur dengan latar redup, toolbar gambar "pop", pergantian halaman + garis bawah tab biru, kedip harga (sumbu chart & daftar pantau), candle berjalan bergerak mulus, umpan balik tombol, toast naik dari bawah, inersia saat menggeser chart. Otomatis mati bila HP disetel "kurangi animasi". Label harga di sumbu kanan dibuat lebih rapat
- **Broker MetaTrader (MetaApi):** di Akun Broker tempel token API metaapi.cloud → *Muat akun MetaTrader* → tiap akun MT4/MT5 (Pepperstone, Exness, GBE brokers, OANDA MT5, Vantage, …) menjadi server sendiri dengan nama yang bisa diubah. Nama simbol broker dicari otomatis (XAUUSD, XAUUSDm, US30/DJ30/US30Cash, GER40, USTEC, …); simbol lain bisa ditambahkan dengan mengetik nama persisnya di MT5 pada pencarian. Pakai akun demo dan investor password
- **MT5 Bridge (gratis, VPS sendiri):** skrip Python di folder [`bridge/`](bridge/README.md) dijalankan di PC/VPS Windows bersama terminal MetaTrader 5 yang sudah login (mis. akun demo OANDA Global Markets yang tidak punya API). Isi alamat `http://IP-VPS:8765` dan kuncinya di Akun Broker (atau dashboard admin) → muncul sebagai server MetaTrader sendiri.
- **Exness (Exness API resmi):** di dashboard admin isi API key, private key, nomor akun, dan Gateway host dari Personal Area Exness → Key Management (izin *Trading: Read-only*). Request ditandatangani Ed25519 di server; nama instrumen (XAUUSDm, USTECm, …) dicocokkan otomatis.
- **cTrader (Pepperstone, IC Markets, FxPro, …):** daftarkan aplikasi di openapi.ctrader.com, ambil access & refresh token di Playground, lalu isi di dashboard admin bersama nomor akun cTrader. Koneksi JSON/WebSocket ke `demo|live.ctraderapi.com:5036`; token diperbarui otomatis dan disimpan kembali di server.

**Atribusi:** ikon dari [Font Awesome Free](https://fontawesome.com) oleh Fonticons, Inc., lisensi [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (`public/js/faicons.js`). Font Alegreya Sans SC — SIL Open Font License.

### Alat gambar (panel "Gambar")

- **Peralatan:** Pengukuran, Penghapus, **Penggaris sudut** (garis menempel ke kelipatan 15°: 0°, 15°, 30°, 45°, 90°…, juga ada di toolbar gambar terpilih), Tetap menggambar, Sembunyikan (gambar/indikator/semua), Kunci seluruh gambar, Magnet (mati/lemah/kuat), Hapus (gambar/indikator/semua), Perbesar (seret area), Perkecil
- **Peralatan Tren:** Garis Tren, Sinar, Garis Info, Garis Perpanjangan, Sudut Tren, Garis Horizontal, Sinar Horizontal, Garis Vertikal, Garis Persilangan, Kanal Paralel, Tren Regresi, Puncak/Dasar Datar, Kanal Disjoin, Pitchfork, Schiff Pitchfork, Pitchfork Schiff Termodifikasi, Pitchfork Dalam
- **Gann dan Fibonacci:** Fib Retracement, Fib Ekstensi Berbasis Tren, Fib Kanal, Fib Zona Waktu, Fib Kipas Resisten Kecepatan, Fib Waktu Berbasis Tren, Fib Lingkaran, Fib Spiral, Fib Busur Resisten Kecepatan, Fib Baji, Pitchfan, Kotak Gann, Kotak Gann Paten, Persegi Gann, Kipas Gann
- **Motif:** XABCD, Cypher, Head dan Shoulder, ABCD, Segitiga, Three Drives, Gelombang Elliott (Impulse, Koreksi, Segitiga, Kombo Dobel, Kombo Tripel), Garis Siklus, Siklus Waktu, Garis Sinus
- **Proyeksi dan Pengukuran:** Posisi Long/Short (dengan R:R), Rentang Harga, Rentang Tanggal, Rentang Tanggal dan Harga
- **Berbasis Volume:** VWAP Berjangkar, Profil Volume Rentang Tetap (POC + value area 70%)
- **Kuas:** Kuas, Stabilo
- **Teks dan Catatan:** Teks, Catatan, Label Harga, Catatan Harga, Bendera, Penanda, Komentar, Penanda Panah Naik/Turun
- **Bentuk:** Persegi Panjang, Persegi Diputar, Lingkaran, Elips, Segitiga, Busur, Kurva, Kurva Ganda, Jalur, Polyline, Panah
- **Favorit:** kosong secara bawaan; tekan lama (atau klik kanan) sebuah alat → *Tambahkan ke favorit*. Hanya alat favorit yang bertanda ★. Pencarian alat, bar gaya untuk gambar terpilih (warna, ketebalan, gaya garis, perpanjang, kunci, duplikat, hapus)

### Cara menggambar

**Di HP/tablet (layar sentuh)** — seperti aplikasi charting mobile: setelah memilih alat, muncul **kursor biru** di tengah chart dan petunjuk di atas (mis. *1 dari 4 · Gerakkan kursor ke titik permulaan*). Geser jari di mana saja untuk memindahkan kursor (jari tidak menutupi titik), lalu **ketuk** untuk menaruh titik. Saat menggambar, toolbar bawah berisi: alat aktif (ketuk untuk batal), **Magnet** (Lemah/Kuat — kursor menempel ke Open/High/Low/Close candle), Tetap menggambar, **Penggaris sudut**, Sembunyikan, Pohon objek, Layar penuh.

**Penggaris sudut:** garis menempel ke kelipatan 15° (0°, 15°, 30°, 45°, 90°…). Menekan tombolnya saat sebuah gambar dipilih langsung meluruskan gambar tersebut.

**Gestur chart:** geser = menggulir chart (tanpa garis crosshair); **tekan lama** = crosshair muncul dan mengikuti jari, ketuk sekali untuk menyembunyikan; **ketuk 2x** pada chart = dialog **Pengaturan** (Simbol, Baris status, Skala dan garis, Canvas, Trading, Peringatan, Peristiwa); ketuk 2x pada gambar = pengaturan gambar.

**Dengan mouse:**

Pilih alat, lalu ketuk titik-titiknya di chart (jumlah titik muncul di notifikasi). Alat 2 titik juga bisa dibuat dengan menyeret. Kuas/Stabilo: seret jari. Jalur/Polyline: ketuk titik-titik, lalu ketuk titik terakhir sekali lagi untuk selesai. Ketuk gambar untuk memilih; seret titik biru untuk mengubah, seret badan gambar untuk memindahkan.

Pintasan: `Alt+T` garis tren, `Alt+H` garis horizontal, `Alt+F` Fib retracement, `Alt+A` alarm baru, `→` maju 1 bar saat replay, `Delete` hapus gambar terpilih, `Esc` batal, `Ctrl+Z`/`Ctrl+Y` undo/redo, ketik huruf apa saja untuk mencari simbol.

## Struktur

```
server/server.js         HTTP server + API untuk versi web
public/js/auth.js        login wajib (Supabase Auth) & peran admin
supabase/                migrasi database & fungsi server candles
public/js/data/          koneksi broker (oanda.js, binance.js, demo.js) & daftar simbol — dipakai server dan aplikasi Android
public/js/datasource.js  pilih sumber data: server (web) atau langsung (Android)
capacitor.config.json    konfigurasi aplikasi Android (Capacitor)
.github/workflows/       build APK otomatis
public/js/chart.js       mesin chart (canvas)
public/js/tools.js       definisi semua alat gambar
public/js/geo.js         primitif gambar (render + hit-test)
public/js/app.js         antarmuka
public/js/indicators.js  indikator teknikal
public/js/overview.js    panel ikhtisar simbol
public/js/native.js      notifikasi, bunyi, bagikan (Android/web)
```

Pustaka [supabase-js](https://github.com/supabase/supabase-js) (MIT) disertakan di `public/vendor/supabase.js`.
