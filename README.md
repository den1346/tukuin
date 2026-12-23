# Tukuin — Kasir UMKM

> Dari kata Jawa **"tuku"** (beli). Aplikasi kasir (POS) offline-first untuk warung dan UMKM kecil — jalan di browser, bisa di-install seperti aplikasi, dan **semua data tersimpan di perangkat** (tanpa server, tanpa akun).

**Demo:** https://tukuin-app.pages.dev · **Kode:** https://github.com/den1346/tukuin

[English version below](#english)

---

## Bahasa Indonesia

### Fitur

- **Kasir cepat** — grid produk + pencarian + filter kategori, keranjang, diskon nominal atau persen, label pesanan (di tempat / bungkus / meja–nama).
- **Tipe produk** — **Standar** (stok terbatas atau tak terbatas), **Jasa**, **Digital**, **Combo** (paket produk komponen yang tidak tampil di kasir; stok komponen dipotong sesuai porsi).
- **Scan barcode** — kamera HP lewat `BarcodeDetector`, dengan fallback `zxing-wasm` yang di-bundle lokal (tanpa CDN).
- **Pembayaran** — Tunai dengan hitung kembalian + metode lain yang bisa ditambah di Pengaturan (QRIS, Transfer, dll; tanpa kembalian).
- **Struk** — tampil di layar, bagikan lewat WhatsApp, atau salin teks.
- **Laporan harian** — omzet, laba kotor (dari harga modal), jumlah transaksi, item terjual, produk terlaris, breakdown metode bayar, riwayat transaksi, dan pembatalan (void) yang mengembalikan stok.
- **Keamanan** — PIN 4–6 digit untuk mengunci aplikasi.
- **Bahasa** — Indonesia (bawaan) dan English.
- **Backup & restore** — unduh file `.sqlite` berisi semua data, pulihkan kapan saja; pengingat backup otomatis setelah ada penjualan.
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

### Data & privasi

- Tidak ada server, akun, atau telemetry. Semua data produk, transaksi, dan pengaturan disimpan di SQLite dalam **Origin Private File System (OPFS)** browser pada perangkat.
- Aplikasi meminta **persistent storage** agar data tidak dihapus otomatis oleh browser, dan hanya mengizinkan **satu tab** terbuka untuk mencegah data bentrok.
- Menghapus data situs / "Clear browsing data" di browser akan menghapus database. Karena itu, **unduh backup rutin** (Pengaturan → Backup data) dan simpan filenya di Google Drive, WhatsApp, atau komputer lain.
- Pulihkan data lewat Pengaturan → **Pulihkan dari file** (file `.sqlite` hasil backup). File divalidasi dulu (integritas + versi skema) sebelum mengganti data.

### Browser yang didukung

- **Android / desktop: Chrome atau Edge terbaru** — target utama.
- Perlu browser dengan OPFS + Web Locks + WebAssembly. Browser lain dengan fitur tersebut mungkin bisa, tetapi belum diuji.
- iOS Safari belum jadi target utama (dukungan OPFS/persistensi berbeda antar versi).

### Struktur proyek

```
src/
  db/         worker SQLite (OPFS), skema & migrasi, produk, penjualan, pengaturan, backup
  screens/    Kasir, Produk, Laporan, Pengaturan, Setup, Lock
  components/ komponen UI gaya "Hangat Ramah" + scanner barcode
  lib/        keranjang, stok, struk, PIN, format, hook PWA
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

- Fast cashier screen with product grid, search, category filter, cart, amount/percent discount, and order label.
- Product types: **Standard** (limited or unlimited stock), **Service**, **Digital**, and **Combo** (bundles of hidden component products; component stock is deducted by portion).
- Barcode scanning via `BarcodeDetector` with a locally bundled `zxing-wasm` fallback.
- Cash payments with change calculation plus custom non-cash methods (QRIS, transfer, …) configured in Settings.
- Receipts on screen, share via WhatsApp, or copy as text.
- Daily reports: revenue, gross profit, transaction count, items sold, best sellers, payment breakdown, transaction history, and void with stock restore.
- 4–6 digit PIN app lock.
- Indonesian (default) and English.
- Backup & restore to a single `.sqlite` file, with backup reminders after sales.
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

### Data & privacy

All products, transactions, and settings live in SQLite inside the browser's Origin Private File System on your device. The app requests persistent storage and only allows one open tab. Clearing site data deletes the database — download regular backups from Settings → Backup and keep the file in Google Drive, WhatsApp, or another computer. Restoring validates the file (integrity + schema version) before replacing data.

### Supported browsers

Chrome or Edge on Android/desktop is the primary target (needs OPFS, Web Locks, WebAssembly). iOS Safari is not a primary target.

### License

[MIT](LICENSE) © 2026 Deni Abdur Rouf
