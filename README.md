# Tukuin — Kasir UMKM

> Dari kata Jawa **"tuku"** (beli). Aplikasi kasir (POS) offline-first untuk warung dan UMKM kecil — jalan di browser, bisa di-install seperti aplikasi, dan **semua data tersimpan di perangkat** (tanpa server, tanpa akun).

**Demo:** https://tukuin-app.pages.dev · **Kode:** https://github.com/den1346/tukuin

[English version below](#english)

---

## Bahasa Indonesia

### Fitur

- **Kasir cepat** — grid produk + pencarian + filter kategori, keranjang, diskon nominal atau persen, tipe pesanan (di tempat / bungkus) plus catatan meja atau nama.
- **Daftar produk** — pencarian nama, barcode, atau kategori; tampil 20 produk per halaman dengan tombol **Muat lebih banyak** agar tetap ringan saat produk banyak.
- **Tipe produk** — **Standar** (stok terbatas atau tak terbatas, cocok juga untuk jasa/pulsa) dan **Combo** (paket produk komponen yang tidak tampil di kasir; stok komponen dipotong sesuai porsi).
- **Satuan & konversi kemasan** — kelola satuan sendiri di Pengaturan → Toko → Satuan (bawaan `pcs`, `g`, `ml`; satuan kustom bisa ditambah, diganti nama, atau dihapus selama belum dipakai produk). Tiap produk punya satuan dasar dan kemasan opsional (mis. 1 kg = 1000 g); kasir bisa jual per satuan dasar atau per kemasan, stok tampil pintar (1000 g → “1 kg”), input stok bisa dalam satuan dasar atau kemasan, dan porsi komponen combo dihitung bebas dalam satuan dasar (mis. 18 g).
- **Sesuaikan stok** — tombol cepat per produk untuk **Tambah**, **Kurangi**, atau **Set (opname)** dengan catatan opsional dan riwayat penyesuaian; stok berubah tanpa mengubah omzet atau laba.
- **Scan barcode** — kamera HP lewat `BarcodeDetector`, dengan fallback `zxing-wasm` yang di-bundle lokal (tanpa CDN).
- **Pembayaran** — Tunai dengan hitung kembalian + metode lain yang bisa ditambah di Pengaturan (QRIS, Transfer, dll; tanpa kembalian).
- **Struk** — tampil di layar, bagikan lewat WhatsApp, salin teks, atau cetak ke printer termal Bluetooth (ESC/POS) dari layar struk; transaksi yang sudah dibayar bisa dicetak ulang dari detail riwayat.
- **Printer termal** — pilih lebar kertas 58 mm atau 80 mm dan metode cetak di Pengaturan → Toko → Printer: **Bluetooth (BLE)** bawaan (pilih printer BLE + tes cetak; butuh Web Bluetooth di Chrome/Edge Android, iPhone/iPad belum didukung) atau **RawBT** untuk Android (lewat aplikasi RawBT, termasuk printer Bluetooth Classic/SPP). Tombol **Cetak struk** muncul di layar struk setelah pembayaran dan tombol **Cetak ulang struk** tersedia di detail riwayat transaksi yang tidak dibatalkan; status cetak tampil tanpa menutup layar. Tidak ada cetak otomatis. Lihat [panduan dan checklist uji fisik](#mencetak-struk-printer-bluetooth).
- **Laporan harian** — omzet, laba kotor (dari harga modal), jumlah transaksi, item terjual, produk terlaris, breakdown metode bayar, riwayat transaksi dengan cetak ulang struk, dan pembatalan (void) yang mengembalikan stok.
- **Kunci layar** — geser untuk membuka setiap kali aplikasi dibuka atau setelah data dipulihkan; tombol **Kunci sekarang** tersedia di Pengaturan → Aplikasi. Ini hanya penghalang layar, bukan PIN atau enkripsi data.
- **Bahasa** — Indonesia (bawaan) dan English.
- **Format angka & mata uang** — pilih format angka Indonesia (`1.234.567,89`) atau Internasional (`1,234,567.89`) dan atur prefix mata uang (mis. `Rp`, `RM`, `$`; kosongkan untuk tanpa simbol) untuk semua harga, jumlah, stok, laporan, dan struk; tersimpan di backup. Nilai uang mendukung 2 angka desimal (sen) secara presisi: nominal bulat tampil ringkas (`Rp 12.500`), nominal bersen tampil 2 desimal (`Rp 12.500,50`), dan input harga, modal, diskon nominal, serta uang tunai mengikuti format angka aktif. Backup lama otomatis dimigrasikan saat dipulihkan.
- **Panduan iPhone/iPad** — langkah memasang Tukuin ke Layar Utama, peringatan risiko penyimpanan iOS, dan layar ramah kalau browser belum didukung.
- **Backup & restore** — unduh file `.sqlite` berisi semua data, pulihkan kapan saja; pengingat backup otomatis setelah ada penjualan.
- **Backup ke Google Drive (opsional)** — hubungkan akun Google agar backup mingguan otomatis tersimpan di folder “Tukuin Backup” di Drive (10 file terbaru), dan pulihkan data langsung dari Drive.
- **Offline penuh** — SQLite (WASM + OPFS) di browser; service worker menyimpan semua aset termasuk WASM sehingga aplikasi tetap terbuka tanpa internet.

### Untuk siapa

Warung, kafe kecil, toko kelontong, penjual jasa (potong rambut, servis), penjual pulsa/voucher digital, dan penjual paket (combo) — yang butuh kasir sederhana di HP tanpa langganan.

### Stack

| Bagian | Teknologi |
| --- | --- |
| UI | React 19 + TypeScript + Tailwind CSS v4 + Vite 8 |
| Database | `@sqlite.org/sqlite-wasm` (SQLite 3.55) dengan VFS OPFS SAHPool di Web Worker |
| PWA | `vite-plugin-pwa` (Workbox) — precache aset + WASM, prompt update |
| Scanner | `BarcodeDetector` native + `zxing-wasm` fallback |
| Lint | oxlint |

### Menjalankan secara lokal

Butuh Node.js 20.19+ (disarankan 24) dan npm.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # cek tipe + build produksi ke dist/
npm run preview    # jalankan hasil build di http://localhost:4173
npm run lint
```

> Kamera hanya bisa diakses lewat **HTTPS** atau `localhost`.

### Deploy ke Cloudflare Pages

Repo sudah dilengkapi [`public/_headers`](public/_headers) untuk header kustom (cache immutable `/assets/*`, `no-cache` untuk `sw.js` dan `manifest.webmanifest`, plus header keamanan) dan workflow GitHub Actions [`.github/workflows/deploy-cloudflare.yml`](.github/workflows/deploy-cloudflare.yml).

Setiap push ke `main` otomatis build (`npm ci && npm run build`) lalu deploy `dist` dengan Wrangler ke project `tukuin-app`. Supaya aktif, isi secret repo `CLOUDFLARE_API_TOKEN` (token dengan izin Account → Cloudflare Pages → Edit) dan `CLOUDFLARE_ACCOUNT_ID`, lalu set variabel repo `CLOUDFLARE_DEPLOY` bernilai `true`.

Deploy manual: `npm run build` lalu `npx wrangler pages deploy dist --project-name tukuin-app --branch main`.

### Mengaktifkan Google Drive (opsional)

Bagian Google Drive di Pengaturan hanya tampil kalau build disetel dengan OAuth Client ID Google (fitur ini opsional; tanpa itu aplikasi tetap berjalan seperti biasa):

1. Buat project di Google Cloud Console, lalu aktifkan **Google Drive API**.
2. Isi **OAuth consent screen** (tipe External). Untuk pengujian, tambahkan akun Google kamu sebagai test user; untuk publik, publish aplikasinya. Scope yang dipakai hanya `drive.file` (tidak sensitif).
3. Buat **OAuth client ID** tipe **Web application**, lalu isi **Authorized JavaScript origins** dengan `https://tukuin-app.pages.dev`, `http://localhost:5173`, dan `http://localhost:4173` (tambahkan domain sendiri kalau ada).
4. Salin Client ID-nya:
   - Lokal: buat file `.env.local` berisi `VITE_GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com`, lalu jalankan `npm run dev` atau `npm run build`.
   - GitHub Actions: isi repo variable `GOOGLE_CLIENT_ID` dengan Client ID yang sama (workflow meneruskannya ke build).

Client ID bukan rahasia (terlihat di kode web aplikasi); jangan pernah memakai client secret di aplikasi ini.

### Data & privasi

- Tidak ada server, akun, atau telemetry. Semua data produk, transaksi, dan pengaturan disimpan di SQLite dalam **Origin Private File System (OPFS)** browser pada perangkat, dan aplikasi bisa dipakai tanpa akun apa pun.
- **Google Drive sepenuhnya opsional.** Kalau kamu menghubungkannya di Pengaturan, Tukuin meminta izin Google `drive.file` (hanya file yang dibuat aplikasi ini) dan menyimpan file backup di folder “Tukuin Backup” milikmu. Koneksi bisa diputuskan kapan saja; file di Drive tidak ikut terhapus.
- Aplikasi meminta **persistent storage** agar data tidak dihapus otomatis oleh browser, dan hanya mengizinkan **satu tab** terbuka untuk mencegah data bentrok.
- Menghapus data situs / "Clear browsing data" di browser akan menghapus database. Karena itu, **unduh backup rutin** (Pengaturan → Backup data) dan simpan filenya di Google Drive, WhatsApp, atau komputer lain.
- Pulihkan data lewat Pengaturan → **Pulihkan dari file** (file `.sqlite` hasil backup). File divalidasi dulu (integritas + versi skema) sebelum mengganti data.

### Browser yang didukung

- **Android / desktop: Chrome atau Edge terbaru** — target utama.
- **iPhone / iPad: Safari 16.4+** (atau browser iOS lain berbasis WebKit versi terbaru). Pasang Tukuin ke **Layar Utama** lewat tombol Bagikan → **Tambahkan ke Layar Utama**; panduannya muncul di dalam aplikasi. Data di tab browser terpisah dari aplikasi di Layar Utama — pindahkan data lewat backup/restore. iOS tidak menyediakan penyimpanan permanen, jadi data bisa terhapus kalau penyimpanan penuh atau aplikasi lama tidak dibuka: **unduh backup rutin** atau hubungkan Google Drive. Dukungan iOS belum diuji menyeluruh di semua versi/perangkat.
- Tukuin mengecek kemampuan browser saat dibuka (OPFS, Web Locks, WebAssembly, koneksi aman). Kalau ada yang kurang, aplikasi menampilkan layar panduan yang ramah, bukan pesan error teknis. Browser lain dengan fitur tersebut mungkin bisa, tetapi belum diuji.

### Mencetak struk (printer Bluetooth)

Tukuin bisa mencetak struk ke printer termal **ESC/POS** dengan dua metode:
- **Bluetooth (BLE) — bawaan.** Mencetak langsung dari browser lewat Web Bluetooth tanpa aplikasi tambahan.
- **RawBT (Android).** Mencetak lewat aplikasi pihak ketiga RawBT, cocok untuk printer Bluetooth Classic (SPP) yang sudah dipasangkan di HP.

Keduanya memakai kode ESC/POS yang sama (lebar 32 kolom untuk kertas 58 mm dan 42 kolom untuk 80 mm, encoding CP437 dengan transliterasi karakter umum) dan dikirim per potongan kecil agar printer tidak kelebihan data. Baris yang melebihi lebar normal otomatis dikecilkan dengan Font B (42/56 kolom) agar muat sebelum di-wrap jika masih terlalu panjang.

**Metode Bluetooth (BLE) — menyiapkan printer**
1. Nyalakan printer termal dan pastikan kertas terpasang.
2. Buka **Pengaturan → Toko → Printer**, pilih lebar **58 mm** atau **80 mm**, dan pastikan metode cetak **Bluetooth (BLE)**.
3. Ketuk **Pilih printer**, pilih perangkat dari daftar Chrome, lalu ketuk **Tes cetak**. Nama printer yang dipilih disimpan dan dipakai otomatis pada struk berikutnya; kalau perangkat tidak ditemukan, Chrome akan menampilkan pemilih printer lagi.

**Metode RawBT (Android) — menyiapkan printer**
1. Pasang aplikasi **RawBT** dari Google Play di HP Android.
2. Pasangkan printer termal lewat pengaturan Bluetooth HP (bukan dari dalam Tukuin). RawBT dapat memakai printer Bluetooth Classic/SPP yang didukungnya.
3. Buka **Pengaturan → Toko → Printer**, pilih lebar **58 mm** atau **80 mm**, lalu pilih metode cetak **RawBT**.
4. Ketuk **Tes cetak**. Android akan membuka RawBT (kalau muncul pilihan aplikasi, pilih RawBT); pilih printer di dalam RawBT dan pastikan struk percobaan tercetak. Gunakan printer yang sama di RawBT untuk struk berikutnya.

**Mencetak struk penjualan**
1. Selesaikan pembayaran sampai layar struk muncul.
2. Ketuk **Cetak struk**. Pada mode BLE, struk dikirim ke printer yang tersimpan dan status **Struk dikirim ke printer** tampil di layar struk. Pada mode RawBT, Android membuka RawBT untuk mencetak dan status **Struk dikirim ke RawBT** tampil di layar struk tanpa menutup struk.
3. Tombol **Salin**, **WhatsApp**, dan **Selesai** tetap tersedia. Tidak ada cetak otomatis. Transaksi yang sudah dibayar bisa dicetak ulang lewat **Laporan → Riwayat transaksi → detail transaksi → Cetak ulang struk** (transaksi yang dibatalkan tidak bisa dicetak ulang).

**Batasan**
- Mode **Bluetooth (BLE)** hanya mendukung **Bluetooth Low Energy (BLE)**. Banyak printer termal murah hanya Bluetooth Classic (SPP) sehingga tidak muncul saat memilih printer; aplikasi menampilkan pesan yang menjelaskan hal ini. Web Bluetooth tersedia di **Chrome/Edge di Android** (dan Chromium desktop); **iPhone/iPad belum mendukung Web Bluetooth**.
- Mode **RawBT** khusus **Android** dan membutuhkan aplikasi pihak ketiga RawBT yang dipasang serta printer yang dipilih di dalamnya. Tukuin dan browser tidak bisa mendeteksi apakah RawBT sudah terpasang atau memastikan struk benar-benar keluar.
- Menurut panduan pihak ketiga, versi gratis RawBT dilaporkan menambahkan watermark; fitur dan versi RawBT dapat berubah di luar kendali Tukuin.
- Browser harus di HTTPS (atau `localhost`) dan printer dalam jangkauan saat mencetak.

**Checklist uji fisik 58 mm dan 80 mm — Bluetooth (BLE)** (ulangi untuk tiap lebar kertas):
- [ ] Pengaturan → Toko → Printer: pilih lebar yang sesuai dan metode **Bluetooth (BLE)**, **Pilih printer** menemukan printer, nama printer tampil setelah dipilih.
- [ ] **Tes cetak** keluar dengan judul toko, baris lebar kertas, dan potongan kertas bisa dibaca rapi.
- [ ] Tidak ada baris struk yang terpotong atau terlipat ke kiri; baris panjang dikecilkan otomatis dan baru terbungkus rapi jika tetap melebihi lebar kertas (butuh dukungan Font B ESC/POS pada printer).
- [ ] Struk penjualan berisi nama toko, alamat/WA, kode & tanggal, item, diskon (kalau ada), total tebal, metode bayar, dan kembalian (kalau tunai).
- [ ] Karakter umum tampil benar: `Rp`, `×`, `—`, dan angka desimal (mis. `Rp 12.500,50`); simbol yang tidak didukung tampil sebagai `?` tanpa merusak baris lain.
- [ ] Perintah potong kertas bekerja setelah struk selesai (ada feed kecil sebelum potong).
- [ ] Pilih lagi di layar struk setelah menyalakan ulang printer: koneksi ke printer tersimpan berjalan tanpa memilih ulang; kalau gagal, pesan kesalahan ramah muncul dan struk tetap bisa disalin/dibagikan.
- [ ] Matikan printer lalu ketuk **Cetak struk**: muncul pesan gagal terhubung, bukan layar macet; struk tetap di layar.
- [ ] Coba printer SPP-only: muncul pesan ketidakcocokan BLE/ESC/POS, bukan error teknis.
- [ ] Tidak ada cetak otomatis setelah pembayaran; detail transaksi yang sudah dibayar menampilkan **Cetak ulang struk** dan berhasil mencetak ulang, sedangkan transaksi yang dibatalkan tidak menampilkan tombol cetak.

**Checklist uji fisik 58 mm dan 80 mm — RawBT (Android)** (ulangi untuk tiap lebar kertas):
- [ ] Pasang RawBT, pasangkan printer di pengaturan Bluetooth HP, lalu di Tukuin pilih lebar yang sesuai dan metode **RawBT**.
- [ ] **Tes cetak** membuka RawBT; pilih printer di RawBT dan struk tes tercetak dengan judul toko serta baris lebar kertas.
- [ ] Struk penjualan tercetak rapi dengan isi yang sama seperti mode BLE: nama toko, alamat/WA, kode & tanggal, item, diskon (kalau ada), total tebal, metode bayar, dan kembalian (kalau tunai).
- [ ] Karakter umum (`Rp`, `×`, `—`, angka desimal) dan perintah potong kertas bekerja.
- [ ] Jika RawBT belum terpasang atau dibatalkan, Tukuin tidak menampilkan error teknis dan struk tetap bisa disalin/dibagikan.
- [ ] Mode RawBT tidak menampilkan tombol **Pilih printer** BLE; tidak ada cetak otomatis setelah pembayaran; detail transaksi yang sudah dibayar menampilkan **Cetak ulang struk** yang membuka RawBT, sedangkan transaksi yang dibatalkan tidak menampilkan tombol cetak.
- [ ] Cek tampilan dan hasil cetak saat Tukuin dibuka sebagai aplikasi terpasang (PWA) di Android, bukan hanya di tab Chrome.

### Struktur proyek

```
src/
  db/         worker SQLite (OPFS), skema & migrasi, produk, penjualan, pengaturan, backup
  screens/    Kasir, Produk, Laporan, Pengaturan, Setup, Lock
  components/ komponen UI gaya "Hangat Ramah" + scanner barcode
  lib/        keranjang, stok, struk, format, hook PWA
  locales/    id.json (bawaan) & en.json
  i18n/       provider bahasa
public/       favicon, ikon PWA, _headers (header kustom Cloudflare Pages)
.github/      workflow build + deploy otomatis ke Cloudflare Pages
```

### Kontribusi

Issue dan pull request dipersilakan. Sebelum mengirim PR, jalankan `npm run lint`, `npm run build`, dan pastikan kedua file locale (`src/locales/id.json` dan `en.json`) punya set key yang sama.

### Lisensi

[MIT](LICENSE) © 2026 Deni Abdur Rouf

---

## English

**Tukuin** (from Javanese *"tuku"*, to buy) is an offline-first point-of-sale PWA for small shops. It runs in the browser, installs like an app, and keeps **all data on the device** — no server, no account.

### Features

- Fast cashier screen with product grid, search, category filter, cart, amount/percent discount, order type (dine in / takeaway), and a table/name note.
- Product list with search by name, barcode, or category; 20 products per page with a **Load more** button so large catalogs stay fast.
- Product types: **Standard** (limited or unlimited stock, also fine for services/phone credit) and **Combo** (bundles of hidden component products; component stock is deducted by portion).
- Units & packaging conversion: manage your own units in Settings → Store → Units (built-in `pcs`, `g`, `ml`; custom units can be added, renamed, or deleted while unused by products). Each product has a base unit and an optional package (e.g. 1 kg = 1000 g); sell by base unit or package at the till, smart stock display (1000 g → “1 kg”), stock input in base or package units, and free-form combo component portions in the component's base unit (e.g. 18 g).
- Stock adjustment: a quick button per product to **Add**, **Reduce**, or **Set (opname)** with an optional note and adjustment history; stock changes without touching revenue or profit.
- Barcode scanning via `BarcodeDetector` with a locally bundled `zxing-wasm` fallback.
- Cash payments with change calculation plus custom non-cash methods (QRIS, transfer, …) configured in Settings.
- Receipts on screen, share via WhatsApp, copy as text, or print to a Bluetooth thermal printer (ESC/POS) from the receipt screen; paid transactions can be reprinted from the transaction detail in history.
- Thermal printer: choose 58 mm or 80 mm paper width and a print method in Settings → Store → Printer: **Bluetooth (BLE)** (default; choose a BLE printer + test print; needs Web Bluetooth on Chrome/Edge Android, iPhone/iPad isn't supported yet) or **RawBT** on Android (through the RawBT app, including Bluetooth Classic/SPP printers). A **Print receipt** button appears on the receipt screen after checkout and a **Reprint receipt** button appears in the detail of a non-voided transaction from history; print status shows without closing the screen. There is no auto-print. See the [setup guide and physical test checklist](#printing-receipts-bluetooth-printer).
- Daily reports: revenue, gross profit, transaction count, items sold, best sellers, payment breakdown, transaction history with receipt reprint, and void with stock restore.
- Slide to unlock every time the app opens or after data is restored; a **Lock now** button is available in Settings → App. This is only a screen barrier, not a PIN or data encryption.
- Indonesian (default) and English.
- Number format & currency: choose Indonesian (`1.234.567,89`) or International (`1,234,567.89`) number formatting and set a currency prefix (e.g. `Rp`, `RM`, `$`; leave empty for no symbol) across prices, quantities, stock, reports, and receipts; stored in backups. Money supports 2 decimal places with integer-cent math: whole amounts display compactly (`Rp 12.500`), fractional amounts show 2 decimals (`Rp 12.500,50`), and price, cost, nominal discount, and cash inputs follow the active number format. Older backups migrate automatically when restored.
- iPhone/iPad guide: steps to add Tukuin to the Home Screen, an iOS storage caveat, and a friendly screen when the browser isn't supported.
- Backup & restore to a single `.sqlite` file, with backup reminders after sales.
- Optional Google Drive backup: connect a Google account to keep weekly automatic backups in the “Tukuin Backup” folder on Drive (10 newest files) and restore straight from Drive.
- Fully offline: SQLite (WASM + OPFS) in the browser; the service worker precaches every asset, including WASM.

### Requirements & local development

Node.js 20.19+ (24 recommended) and npm.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build into dist/
npm run preview    # serve the build at http://localhost:4173
npm run lint
```

Camera access requires **HTTPS** or `localhost`.

### Deploy

The repo includes [`public/_headers`](public/_headers) for custom headers (immutable caching for `/assets/*`, `no-cache` for `sw.js` and `manifest.webmanifest`, plus security headers) and a GitHub Actions workflow ([`.github/workflows/deploy-cloudflare.yml`](.github/workflows/deploy-cloudflare.yml)).

Every push to `main` builds (`npm ci && npm run build`) and deploys `dist` with Wrangler to the `tukuin-app` Cloudflare Pages project. To enable it, add repo secrets `CLOUDFLARE_API_TOKEN` (token with Account → Cloudflare Pages → Edit permission) and `CLOUDFLARE_ACCOUNT_ID`, and set the repo variable `CLOUDFLARE_DEPLOY` to `true`.

Manual deploy: `npm run build` then `npx wrangler pages deploy dist --project-name tukuin-app --branch main`.

### Enabling Google Drive (optional)

The Google Drive card in Settings only appears when the build has a Google OAuth Client ID (the feature is optional; without it the app works as usual):

1. Create a project in Google Cloud Console and enable the **Google Drive API**.
2. Fill in the **OAuth consent screen** (External). Add your Google account as a test user while testing, or publish the app for public use. The only scope used is `drive.file` (non-sensitive).
3. Create an **OAuth client ID** of type **Web application** and add Authorized JavaScript origins `https://tukuin-app.pages.dev`, `http://localhost:5173`, and `http://localhost:4173` (plus your own domain if any).
4. Copy the Client ID:
   - Local: create `.env.local` with `VITE_GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com`, then run `npm run dev` or `npm run build`.
   - GitHub Actions: set the repo variable `GOOGLE_CLIENT_ID` to the same Client ID (the workflow passes it to the build).

The Client ID is not a secret (it ships in the web app); never put a client secret in this app.

### Data & privacy

All products, transactions, and settings live in SQLite inside the browser's Origin Private File System on your device, and the app works without any account. **Google Drive is fully optional:** if you connect it in Settings, Tukuin requests the `drive.file` scope (only files created by this app) and stores backup files in your own “Tukuin Backup” folder. You can disconnect at any time; files on Drive are not deleted. The app requests persistent storage and only allows one open tab. Clearing site data deletes the database — download regular backups from Settings → Backup and keep the file in Google Drive, WhatsApp, or another computer. Restoring validates the file (integrity + schema version) before replacing data.

### Supported browsers

Chrome or Edge on Android/desktop is the primary target (needs OPFS, Web Locks, WebAssembly, and a secure context).

**iPhone / iPad: Safari 16.4+** (or another WebKit-based iOS browser) works with caveats: add Tukuin to your **Home Screen** via Share → **Add to Home Screen** (the app shows the steps); data in the browser tab is separate from the Home Screen app, so move data with backup/restore. iOS doesn't offer persistent storage, so data can be cleared when storage is full or the app hasn't been opened for a while — download backups regularly or connect Google Drive. iOS support hasn't been tested exhaustively across every version/device.

When a required browser capability is missing, Tukuin shows a friendly guidance screen instead of a technical error.

### Printing receipts (Bluetooth printer)

Tukuin can print receipts to **ESC/POS** thermal printers in two ways:
- **Bluetooth (BLE) — default.** Prints directly from the browser over Web Bluetooth with no extra app.
- **RawBT (Android).** Prints through the third-party RawBT app, useful for Bluetooth Classic (SPP) printers paired with the phone.

Both use the same ESC/POS output (32 columns for 58 mm paper and 42 columns for 80 mm, CP437 encoding with transliteration for common characters) and send it in small chunks so the printer isn't overwhelmed. Lines that exceed the normal width are automatically condensed with Font B (42/56 columns) before wrapping if still too long.

**Bluetooth (BLE) method — setting up the printer**
1. Turn on the thermal printer and make sure paper is loaded.
2. Open **Settings → Store → Printer**, choose **58 mm** or **80 mm**, and make sure the method is **Bluetooth (BLE)**.
3. Tap **Choose printer**, pick the device from the Chrome chooser, then tap **Test print**. The chosen printer is saved and used automatically for later receipts; if the device isn't found, Chrome shows the printer chooser again.

**RawBT (Android) method — setting up the printer**
1. Install the **RawBT** app from Google Play on an Android phone.
2. Pair the thermal printer in the phone's Bluetooth settings (not inside Tukuin). RawBT can use the Bluetooth Classic/SPP printers it supports.
3. Open **Settings → Store → Printer**, choose **58 mm** or **80 mm**, then choose the **RawBT** method.
4. Tap **Test print**. Android opens RawBT (if an app chooser appears, pick RawBT); choose the printer inside RawBT and make sure the test receipt prints. Use the same printer in RawBT for later receipts.

**Printing a sales receipt**
1. Complete payment until the receipt screen appears.
2. Tap **Print receipt**. In BLE mode, the receipt goes to the saved printer and **Receipt sent to printer** appears on the receipt screen. In RawBT mode, Android opens RawBT to print and **Receipt sent to RawBT** appears on the receipt screen without closing it.
3. **Copy**, **WhatsApp**, and **Done** remain available. There is no automatic printing. Paid transactions can be reprinted via **Reports → Transaction history → transaction detail → Reprint receipt** (voided transactions can't be reprinted).

**Limitations**
- **Bluetooth (BLE)** mode supports **Bluetooth Low Energy (BLE)** only. Many inexpensive thermal printers are Bluetooth Classic (SPP) only and won't appear in the chooser; the app shows a message explaining this. Web Bluetooth is available in **Chrome/Edge on Android** (and Chromium desktop); **iPhone/iPad doesn't support Web Bluetooth yet**.
- **RawBT** mode is **Android-only** and requires the third-party RawBT app to be installed with a printer selected inside it. Tukuin and the browser can't detect whether RawBT is installed or confirm that a receipt actually printed.
- According to third-party guides, the free RawBT version reportedly adds a watermark; RawBT features and versions may change outside Tukuin's control.
- The app must be served over HTTPS (or `localhost`) and the printer must be in range when printing.

**Physical test checklist for 58 mm and 80 mm — Bluetooth (BLE)** (repeat for each paper width):
- [ ] Settings → Store → Printer: choose the matching width and **Bluetooth (BLE)** method, **Choose printer** finds the printer, and its name appears after selection.
- [ ] **Test print** outputs the heading, paper width line, and cleanly cut paper.
- [ ] No receipt line is clipped or wrapped incorrectly; long lines automatically shrink and only wrap neatly if still wider than the paper (requires ESC/POS Font B support on the printer).
- [ ] A sales receipt contains store name, address/WA, code & date, items, discount (if any), bold total, payment method, and change (for cash).
- [ ] Common characters print correctly: `Rp`, `×`, `—`, and decimal amounts (e.g. `Rp 12.500,50`); unsupported symbols appear as `?` without breaking other lines.
- [ ] The cut command works at the end of the receipt (a small feed before cutting).
- [ ] Print again from the receipt screen after power-cycling the printer: the saved printer reconnects without choosing again; if it fails, a friendly error appears and the receipt can still be copied/shared.
- [ ] Turn the printer off and tap **Print receipt**: a connection-failure message appears instead of a frozen screen; the receipt stays on screen.
- [ ] Try an SPP-only printer: a BLE/ESC/POS incompatibility message appears, not a technical error.
- [ ] No automatic print after checkout; a paid transaction's detail shows **Reprint receipt** and prints again successfully, while a voided transaction doesn't show the print button.

**Physical test checklist for 58 mm and 80 mm — RawBT (Android)** (repeat for each paper width):
- [ ] Install RawBT, pair the printer in Android Bluetooth settings, then choose the matching width and **RawBT** method in Tukuin.
- [ ] **Test print** opens RawBT; choose the printer inside RawBT and the test receipt prints with the store heading and paper width line.
- [ ] A sales receipt prints neatly with the same content as BLE mode: store name, address/WA, code & date, items, discount (if any), bold total, payment method, and change (for cash).
- [ ] Common characters (`Rp`, `×`, `—`, decimal amounts) and the cut command work.
- [ ] If RawBT isn't installed or is cancelled, Tukuin shows no technical error and the receipt can still be copied/shared.
- [ ] RawBT mode doesn't show the BLE **Choose printer** button; there is no automatic print after checkout; a paid transaction's detail shows **Reprint receipt** which opens RawBT, while a voided transaction doesn't show the print button.
- [ ] Check display and print output when Tukuin is opened as an installed app (PWA) on Android, not only in a Chrome tab.

### License

[MIT](LICENSE) © 2026 Deni Abdur Rouf
