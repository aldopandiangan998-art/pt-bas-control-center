// Application-wide constants and design configurations for PT BAS Control Center

export const APP_CONFIG = {
  name: 'PT BAS Control Center',
  company: 'PT Bintang Andalan Semesta',
  location: 'Gresik, Jawa Timur',
  version: '1.1.12.rc220',
};

/**
 * Otomatis menentukan role dan roleLabel berdasarkan email.
 * - superadmin@ptbas.co.id / email pimpinan / prefix superadmin -> Super Admin
 * - Email lainnya (termasuk dummy admin) -> Admin
 */
export function determineRoleByEmail(email) {
  if (!email) return { role: 'admin', roleLabel: 'Admin' };
  const cleanEmail = email.trim().toLowerCase();

  const superAdminList = [
    'superadmin@ptbas.co.id',
    'direksi@ptbas.co.id',
    'david.rusiah@ptbas.co.id',
  ];

  if (superAdminList.includes(cleanEmail) || cleanEmail.startsWith('superadmin')) {
    return {
      role: 'superadmin',
      roleLabel: 'Super Admin',
    };
  }

  return {
    role: 'admin',
    roleLabel: 'Admin',
  };
}

// Initial user profiles and mock database (strictly limited to Admin and Super Admin)
export const INITIAL_USERS_DB = [
  {
    id: 'usr-1',
    name: 'David Rusiah',
    email: 'superadmin@ptbas.co.id',
    password: 'superadmin123',
    role: 'superadmin',
    roleLabel: 'Super Admin',
    branch: 'Pusat & Hub Gresik',
    phone: '0811-3001-992',
    birth_date: '1985-06-15',
    gender: 'Laki-laki',
    aktif: true,
  },
];

export const INITIAL_USER = INITIAL_USERS_DB[0];

// Tax rates strictly per PT BAS Implementation Plan Section 2 (Aturan 29)
export const TAX_RATES = {
  PPN_PERCENT: 11,
  PPH_CURAH: 2.0, // Limestone Curah, Sirtu Curah, Paras Curah, Tanah Curah
  PPH_PADAT: 2.65, // Limestone Padat, Sirtu Padat Vibro, Sirtu Padat Doser, Cut & Fill
};

// Master material presets with their respective PPH rates, itemType, and auto-mapping
export const DEFAULT_MATERIALS = [
  { id: 'mat-1', name: 'BASE COURSE', itemType: 'MATERIAL', category: 'Padat', pphRate: 2.65, defaultUnit: 'm3', satuan: 'm3', beli: 40000, jual: 50000 },
  { id: 'mat-2', name: 'BATU BOULDER', itemType: 'MATERIAL', category: 'Padat', pphRate: 2.65, defaultUnit: 'm3', satuan: 'm3', beli: 32580, jual: 45800 },
  { id: 'mat-3', name: 'JASA ANGKUT (SIRTU)', itemType: 'JASA_ANGKUT', category: 'Jasa', materialId: 'mat-8', pphRate: 2.0, defaultUnit: '', satuan: '', beli: 20408, jual: 20408 },
  { id: 'mat-3-bc', name: 'JASA ANGKUT (BASE COURSE)', itemType: 'JASA_ANGKUT', category: 'Jasa', materialId: 'mat-1', pphRate: 2.0, defaultUnit: '', satuan: '', beli: 22000, jual: 28000 },
  { id: 'mat-3-limestone', name: 'JASA ANGKUT (LIMESTONE)', itemType: 'JASA_ANGKUT', category: 'Jasa', materialId: 'mat-4', pphRate: 2.0, defaultUnit: '', satuan: '', beli: 21000, jual: 26000 },
  { id: 'mat-3-pasir', name: 'JASA ANGKUT (PASIR)', itemType: 'JASA_ANGKUT', category: 'Jasa', materialId: 'mat-6', pphRate: 2.0, defaultUnit: '', satuan: '', beli: 20000, jual: 25000 },
  { id: 'mat-3-paras', name: 'JASA ANGKUT (PARAS)', itemType: 'JASA_ANGKUT', category: 'Jasa', materialId: 'mat-5', pphRate: 2.0, defaultUnit: '', satuan: '', beli: 20000, jual: 25000 },
  { id: 'mat-3-boulder', name: 'JASA ANGKUT (BATU BOULDER)', itemType: 'JASA_ANGKUT', category: 'Jasa', materialId: 'mat-2', pphRate: 2.0, defaultUnit: '', satuan: '', beli: 23000, jual: 29000 },
  { id: 'mat-3-sirtuayak', name: 'JASA ANGKUT (SIRTU AYAK)', itemType: 'JASA_ANGKUT', category: 'Jasa', materialId: 'mat-9', pphRate: 2.0, defaultUnit: '', satuan: '', beli: 20000, jual: 25000 },
  { id: 'mat-3-generic', name: 'JASA ANGKUT', itemType: 'JASA_ANGKUT', category: 'Jasa', materialId: 'mat-8', pphRate: 2.0, defaultUnit: '', satuan: '', beli: 20408, jual: 20408 },
  { id: 'mat-4', name: 'LIMESTONE', itemType: 'MATERIAL', category: 'Padat', pphRate: 2.65, defaultUnit: 'm3', satuan: 'm3', beli: 38991, jual: 42857 },
  { id: 'mat-5', name: 'PARAS', itemType: 'MATERIAL', category: 'Curah', pphRate: 2.0, defaultUnit: 'm3', satuan: 'm3', beli: 41000, jual: 45000 },
  { id: 'mat-6', name: 'PASIR', itemType: 'MATERIAL', category: 'Curah', pphRate: 2.0, defaultUnit: 'm3', satuan: 'm3', beli: 40000, jual: 50000 },
  { id: 'mat-7', name: 'PAVING STONE', itemType: 'MATERIAL', category: 'Padat', pphRate: 2.65, defaultUnit: 'm2', satuan: 'm2', beli: 71000, jual: 76000 },
  { id: 'mat-8', name: 'SIRTU', itemType: 'MATERIAL', category: 'Curah', pphRate: 2.0, defaultUnit: 'm3', satuan: 'm3', beli: 50765, jual: 67233 },
  { id: 'mat-9', name: 'SIRTU AYAK', itemType: 'MATERIAL', category: 'Curah', pphRate: 2.0, defaultUnit: 'm3', satuan: 'm3', beli: 25000, jual: 37000 },
];

// Categorized navigation menu links for structured enterprise sidebar
export const NAV_CATEGORIES = [
  {
    category: 'Utama',
    items: [
      {
        path: '/',
        label: 'Dashboard',
        icon: 'LayoutDashboard',
        description: 'Pusat kontrol dan ringkasan operasional',
      },
      {
        path: '/kalender',
        label: 'Kalender Aktivitas',
        icon: 'Calendar',
        description: 'Rekam jejak aktivitas dan peringatan jatuh tempo',
      },
    ],
  },
  {
    category: 'Logistik & Dispatch',
    items: [
      {
        path: '/pre-orders',
        label: 'Data Received Order',
        icon: 'ClipboardList',
        description: 'Pemesanan awal material dari customer (RO)',
        children: [
          { path: '/pre-orders?tab=create', tab: 'create', label: 'Input Received Order', icon: 'PlusCircle' },
          { path: '/pre-orders?tab=list', tab: 'list', label: 'Daftar Received Order', icon: 'List' },
          { path: '/approval-ro', label: 'Persetujuan Received Order', icon: 'ShieldCheck', superAdminOnly: true },
        ],
      },
      {
        path: '/surat-jalan',
        label: 'Surat Jalan (GI)',
        icon: 'Truck',
        description: 'Pencatatan kiriman harian & kalkulator kubikasi',
      },
      {
        path: '/rekapan',
        label: 'Rekapan (Jurnal GI)',
        icon: 'BookOpen',
        description: 'Rekap kiriman per PO, tanggal, dan PPN',
      },
    ],
  },
  {
    category: 'Keuangan & Faktur',
    items: [
      {
        path: '/bkk',
        label: 'BKK (Cash Out)',
        icon: 'Banknote',
        description: 'Bukti Kas Keluar ke supplier',
        children: [
          { path: '/bkk?tab=create', tab: 'create', label: 'Input BKK', icon: 'PlusCircle' },
          { path: '/bkk?tab=list', tab: 'list', label: 'Daftar BKK', icon: 'List' },
          { path: '/approval-bkk', label: 'Persetujuan BKK', icon: 'ShieldCheck', superAdminOnly: true },
        ],
      },
      {
        path: '/invoices',
        label: 'Invoice',
        icon: 'Receipt',
        description: 'Tagihan penjualan ke customer',
        children: [
          { path: '/invoices', label: 'Daftar Invoice', icon: 'FileText' },
          { path: '/approval-invoice', label: 'Persetujuan Invoice', icon: 'ShieldCheck', superAdminOnly: true },
        ],
      },
      {
        path: '/laporan',
        label: 'Laporan',
        icon: 'BarChart3',
        description: 'Pusat Laporan Pajak, All in One, & Supplier',
        superAdminOnly: true,
        children: [
          {
            path: '/laporan/ppn',
            label: 'Pajak Pertambahan Nilai (PPN)',
            icon: 'Receipt',
            description: 'Laporan Pajak Pertambahan Nilai (PPN 11%)',
          },
          {
            path: '/laporan/pph-21',
            label: 'Pajak Penghasilan Pasal 21 (PPh 21)',
            icon: 'Banknote',
            description: 'Laporan Pajak Penghasilan Pasal 21 (PPh 21)',
          },
          {
            path: '/laporan/pph-23',
            label: 'Pajak Penghasilan Pasal 23 (PPh 23)',
            icon: 'Banknote',
            description: 'Laporan Pajak Penghasilan Pasal 23 (PPh 23)',
          },
          {
            path: '/laporan/all-in-one',
            label: 'Laporan All in One',
            icon: 'FileText',
            description: 'Laporan gabungan Customer, RO, dan PO',
          },
          {
            path: '/laporan/supplier',
            label: 'Laporan Supplier',
            icon: 'HardHat',
            description: 'Laporan Pembelian & Pengiriman Supplier',
          },
        ],
      },
    ],
  },
  {
    category: 'Sistem & Master',
    items: [
      {
        path: '/master-data',
        label: 'Data Master',
        icon: 'Database',
        description: 'Pengguna, Material, Supplier, Customer, Armada, Bank',
        children: [
          { path: '/master-data?tab=supplier', tab: 'supplier', label: 'Data Supplier', icon: 'HardHat' },
          { path: '/master-data?tab=material', tab: 'material', label: 'Data Material', icon: 'Mountain' },
          { path: '/master-data?tab=customer', tab: 'customer', label: 'Data Customer', icon: 'Building2' },
          { path: '/master-data?tab=armada', tab: 'armada', label: 'Data Armada', icon: 'Truck' },
          { path: '/master-data?tab=bank', tab: 'bank', label: 'Data Bank', icon: 'Landmark' },
          { path: '/master-data?tab=rekening', tab: 'rekening', label: 'Data Rekening Bank', icon: 'CreditCard' },
          { path: '/master-data?tab=pengguna', tab: 'pengguna', label: 'Data Pengguna', icon: 'Users' },
          { path: '/master-data?tab=mata-uang', tab: 'mata-uang', label: 'Data Mata Uang', icon: 'Coins' },
        ],
      },
      {
        path: '/approval-admin',
        label: 'Approval Registrasi Admin',
        icon: 'UserCheck',
        description: 'Persetujuan pendaftaran akun Admin baru oleh Super Admin',
        superAdminOnly: true,
      },
      {
        path: '/pengaturan',
        label: 'Pengaturan',
        icon: 'Settings',
        description: 'Konfigurasi akun, biometrik, tema, FAQ & legal',
      },
    ],
  },
];

// Flat export for convenience and backward compatibility
export const NAV_LINKS = NAV_CATEGORIES.flatMap((c) => c.items);
