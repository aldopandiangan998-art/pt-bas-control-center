# PT BAS Control Center

Sistem Manajemen Kontrol & Operasional Rantai Pasok, Material Tambang/Konstruksi, dan Armada Truk untuk **PT Berkah Alam Semesta (PT BAS)** - Gresik.

## 📋 Alur Operasional Harian
```
Pre Order ──► Approve (Superadmin) ──► Surat Jalan (GI) + Foto 
                                              │
Pembayaran Customer ◄── Invoice ◄── Rekapan (Jurnal GI) ──► BKK ke Supplier
```

1. **Pre Order (PO)**: Customer memesan material (Limestone, Sirtu, Paras, Tanah) dengan satuan ($m^3$, ton, rit), harga jual, dan harga beli. Wajib di-approve oleh Superadmin (Direktur).
2. **Surat Jalan (Good Issue / GI)**: Pengiriman harian per armada, dilengkapi kalkulator kubikasi dimensi bak truk ($P \times L \times T$) dan koreksi tinggi ($K$) dengan stepper $(-)(+)$. Foto surat jalan disimpan sebagai bukti fisik.
3. **Rekapan (Jurnal GI)**: Rekap kiriman per PO, per tanggal kirim, dipisah tegas antara PPN dan Non-PPN.
4. **BKK (Bukti Kas Keluar / Cash Out)**: Kas keluar ke supplier dari rekapan PO yang sama. Mencatat tanggal bayar dan rekening sumber PT BAS.
5. **Invoice Customer**: 1 Invoice per PO menggabungkan rekapan PPN & Non-PPN. Menghitung PPN 11% dan tarif PPH otomatis (2% untuk material curah, 2,65% untuk material padat).
6. **Pembayaran Customer**: Mencatat cicilan atau pelunasan faktur invoice.

---

## 🛠️ Tech Stack (Strict JavaScript)
- **Framework**: React 19 (Functional Components & Modern Hooks)
- **Language**: JavaScript (ES6+ Murni - Tanpa TypeScript)
- **Build Tool**: Vite
- **Styling**: Tailwind CSS v4 dengan Design Tokens custom (Dark Theme, Wood-grain Header, Safety Orange Accent)
- **Routing**: React Router DOM v7
- **Icons**: Lucide React
- **State Management**: React Context API (`AuthContext`, `AppContext`)

---

## 🚀 Menjalankan Aplikasi
```bash
# Install dependencies
npm install

# Jalankan server pengembangan
npm run dev

# Build produksi
npm run build

# Preview build produksi
npm run preview
```

---

## 📂 Struktur Folder
```text
src/
├── assets/          # Static assets & brand icons
├── components/      # Reusable UI & Layout components
│   └── layout/      # Header (wood grain), Sidebar (responsive), Footer, MainLayout
├── context/         # AuthContext (roles & permissions), AppContext
├── pages/           # Layar modul aplikasi
│   ├── Dashboard/   # Menu operasional & quick actions
│   ├── PreOrder/    # Form Buat RO & approval
│   ├── SuratJalan/  # Form Good Issue & kalkulator kubikasi truk
│   ├── Rekapan/     # Buat Jurnal GI & rekap kiriman
│   ├── Bkk/         # Buat Cash Out & daftar transaksi supplier
│   ├── Invoice/     # Buat Invoice & kalkulator PPN/PPH
│   ├── Laporan/     # 3 Laporan utama (Rekapan belum invoice, Piutang, Hutang)
│   ├── MasterData/  # 8 Data master & tarif PPH material
│   └── NotFound/    # Halaman 404
├── utils/           # Formatters (IDR, m3), Constants, Tax Rules
├── App.jsx          # Routing & Providers
├── main.jsx         # Entry point
└── index.css        # Tailwind directives & theme tokens
```

---

## 🔗 Integrasi BKK ↔ Platform Manajemen Keuangan & Jurnal

### Kebutuhan Konfigurasi (`.env`)
- `FINANCE_API_URL` — URL endpoint Platform Manajemen Keuangan untuk menerima pengajuan BKK (jika kosong, sistem otomatis memakai mode dummy lokal).
- `FINANCE_API_KEY` & `FINANCE_API_AUTH_HEADER` — API key / Bearer token untuk autentikasi ke Platform Keuangan.
- `FINANCE_API_TIMEOUT_MS` — Timeout request HTTP (default `15000` ms).
- `FINANCE_KODE_LOKASI` — Kode lokasi perusahaan (default `BAS`).

### Aturan & Alur Penting
1. **Keunikan `id_trx_keu` (`financeCommandRef`)**: Setiap pengajuan BKK (atau per periode bulan pada BKK multi-bulan) wajib mendapatkan `id_trx_keu` yang **unik** dari Platform Keuangan. Jika `id_trx_keu` yang dikembalikan sudah dipakai BKK lain, sistem menolak penyimpanan dengan error `409` (`BKK_FINANCE_DUPLICATE_TRX_ID`).
2. **Multi-Bulan**: Jika 1 BKK mencakup lebih dari 1 bulan beban (`YYYY-MM`), sistem memecahnya menjadi 1 pengajuan per bulan (`bkk_finance_requests`).
3. **Reject / Cancel**: Saat Platform Keuangan mengirim penolakan ke `/api/bkk/finance-reject`, `financeCommandRef` pada periode terkait otomatis dihapus (`NULL`) agar siap diajukan ulang, sedangkan periode lain tetap aman.
4. **Kirim Ulang**: Tombol kirim ulang (termasuk per periode pada BKK multi-bulan) hanya mengirim ulang periode berstatus `REJECTED` atau `NONE`—periode yang sudah `APPROVED` atau masih `PENDING_APPROVAL` tidak dikirim ulang.

### Demo Payload & Response API

#### 1. Pengajuan dari Control Center → Platform Keuangan (`POST <FINANCE_API_URL>`)
```json
{
  "no_dokumen": "CO/BAS/2026/12/003",
  "tanggal_nota": "2026-12-29",
  "tanggal_beban": "2026-12-31",
  "kode_lokasi": "BAS",
  "coa": "5101.01",
  "id_supplier": "SUP-001",
  "nominal": 799500,
  "nomor_faktur": "CO/BAS/2026/12/003",
  "keterangan": "BASE COURSE, RO/BAS/2026/12/001"
}
```

#### 2. Callback Approve dari Platform Keuangan (`POST /api/bkk/finance-approve`)
**Request:**
```json
{
  "id_trx_keu": "26/12/BAS/VOU/00037",
  "dilunasi_oleh": "UJI COBA",
  "jurnal_umh": "UJI-UMH",
  "jurnal_bkk": "UJI-BKK",
  "tgl_pelunasan": "2026-12-30"
}
```
**Response:**
```json
{
  "success": true,
  "message": "BKK berhasil disetujui dan ID referensi dari Manajemen Keuangan & Jurnal telah disimpan.",
  "data": {
    "id_trx_keu": "26/12/BAS/VOU/00037",
    "dilunasi_oleh": "UJI COBA",
    "jurnal_umh": "UJI-UMH",
    "jurnal_bkk": "UJI-BKK",
    "tgl_pelunasan": "2026-12-30"
  }
}
```

#### 3. Callback Reject dari Platform Keuangan (`POST /api/bkk/finance-reject`)
**Request:**
```json
{
  "id_trx_keu": "26/12/BAS/VOU/00037",
  "alasan_reject": "Nominal tidak sesuai dengan lampiran."
}
```
**Response:**
```json
{
  "success": true,
  "message": "Penolakan BKK dari Manajemen Keuangan berhasil dicatat.",
  "data": {
    "id_trx_keu": "26/12/BAS/VOU/00037",
    "alasan_reject": "Nominal tidak sesuai dengan lampiran."
  }
}
```

#### 4. Kirim Ulang Periode Tertentu (`POST /api/bkk/:id/request-finance-approval`)
**Request (opsional, untuk BKK multi-bulan):**
```json
{
  "periode": "2026-12"
}
```

---
&copy; 2026 **PT BAS Control Center** • PT Berkah Alam Semesta.

