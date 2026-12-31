import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { useToast } from './ToastContext';
import { useApp } from './AppContext';
import { useAuth } from './AuthContext';
import { calculateKubikasi, getWibDateString } from '../utils/formatters';

const STORAGE_KEYS = {
  materials: 'ptbas_materials_v2',
  suppliers: 'ptbas_suppliers_v2',
  customers: 'ptbas_customers_v2',
  armada: 'ptbas_armada_v2',
  banks: 'ptbas_banks_v2',
  bankAccounts: 'ptbas_bank_accounts_v2',
  currencies: 'ptbas_currencies_v2',
  preOrders: 'ptbas_preorders_v2',
  suratJalan: 'ptbas_suratjalan_v2',
  bkk: 'ptbas_bkk_v2',
  invoices: 'ptbas_invoices_v2',
  rekapan: 'ptbas_rekapan_v2',
};

function loadStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch (e) {
    return fallback;
  }
}

const trStatic = (id, en) => {
  try {
    return localStorage.getItem('ptbas_language') === 'en' ? en : id;
  } catch {
    return id;
  }
};

async function parseJsonSafe(res) {
  const text = await res.text();
  if (!text) {
    if (!res.ok) {
      throw new Error(
        trStatic(
          `Koneksi ke server backend gagal (${res.status} ${res.statusText || 'Empty Response'}). Pastikan backend server (port 5000) aktif.`,
          `Backend server connection failed (${res.status} ${res.statusText || 'Empty Response'}). Please ensure the backend server (port 5000) is running.`
        )
      );
    }
    return {};
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    if (!res.ok) {
      throw new Error(
        trStatic(
          `Server mengembalikan respons non-JSON (${res.status}). Pastikan backend server aktif.`,
          `Server returned a non-JSON response (${res.status}). Please ensure the backend server is running.`
        )
      );
    }
    throw new Error(trStatic('Respons server bukan format JSON yang valid.', 'Server response is not valid JSON.'));
  }
}

function getAuthUser() {
  try {
    const raw = sessionStorage.getItem('ptbas_auth_session_v1') || localStorage.getItem('ptbas_auth_session_v1');
    if (raw) return JSON.parse(raw);
  } catch (e) { }
  return null;
}

export function getAuthHeaders() {
  const user = getAuthUser();
  if (user) {
    const isSA = isUserSuperAdmin(user);
    const headers = {
      'x-user-role': isSA ? 'superadmin' : (user.role || 'admin'),
      'x-user-email': user.email || (isSA ? 'superadmin@ptbas.co.id' : ''),
      'x-user-id': user.id || '',
      'x-user-name': user.name || user.nama || (isSA ? 'David Rusiah (Super Admin / Direktur)' : 'Admin'),
    };
    if (user.token) {
      headers['authorization'] = `Bearer ${user.token}`;
    }
    return headers;
  }
  return {
    'x-user-role': 'superadmin',
    'x-user-email': 'superadmin@ptbas.co.id',
    'x-user-id': '1',
    'x-user-name': 'David Rusiah (Super Admin / Direktur)',
  };
}

export function getCustomerPrefix(custNameOrObj, customersList = []) {
  if (!custNameOrObj) return 'GEN';
  if (typeof custNameOrObj === 'object') {
    if (custNameOrObj.kodePrefix) return custNameOrObj.kodePrefix.replace(/\s+/g, '').toUpperCase();
    if (custNameOrObj.name) custNameOrObj = custNameOrObj.name;
    else return 'GEN';
  }
  const custName = String(custNameOrObj).trim();

  const normalize = (s) => s.toLowerCase().replace(/\b(pt|cv|tbk|persero)\b/gi, '').replace(/[^a-z0-9]/g, '').trim();
  const targetNorm = normalize(custName);

  const customers = customersList || [];

  // 1. Exact match on name or alias (case-insensitive)
  let found = customers.find((c) => c.name?.toLowerCase() === custName.toLowerCase() || c.alias?.toLowerCase() === custName.toLowerCase());

  // 2. Normalized match (ignoring PT, CV, punctuation)
  if (!found) {
    found = customers.find((c) => normalize(c.name || '') === targetNorm || (c.alias && normalize(c.alias) === targetNorm));
  }

  // 3. Exact match with kodePrefix
  if (!found) {
    found = customers.find((c) => c.kodePrefix && c.kodePrefix.toLowerCase() === custName.toLowerCase());
  }

  // 4. Word boundary match on kodePrefix (avoid false substring matches like 'si' in 'solusi')
  if (!found) {
    found = customers.find((c) => {
      if (!c.kodePrefix) return false;
      const cleanPrefix = c.kodePrefix.replace(/\s+/g, '');
      const regex = new RegExp('(\\b|[^a-zA-Z0-9])' + cleanPrefix + '(\\b|[^a-zA-Z0-9])', 'i');
      return regex.test(custName);
    });
  }

  if (found && found.kodePrefix) {
    return found.kodePrefix.replace(/\s+/g, '').toUpperCase();
  }
  const clean = custName
    .replace(/\b(PT|CV|TBK|PERSERO)\b/gi, '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase();
  return clean.slice(0, 4) || 'GEN';
}

export function generateNomorRO(_custNameOrObj, existingRos = [], date = new Date(), _customersList = []) {
  const d = date instanceof Date ? date : new Date(date || Date.now());
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = String(d.getFullYear());
  const yearMonthPath = `${yyyy}/${mm}`;

  let maxSeq = 0;
  const roList = Array.isArray(existingRos) ? existingRos : [];
  for (const item of roList) {
    const str = typeof item === 'string' ? item : (item?.nomorRO || item?.nomorRo || '');
    if (!str) continue;
    const match = str.match(new RegExp(`^RO/BAS/${yearMonthPath}/(\\d+)$`));
    if (match) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  }

  const nextSeq = String(maxSeq + 1).padStart(3, '0');
  return `RO/BAS/${yearMonthPath}/${nextSeq}`;
}

export function generatePoNumber(custNameOrObj, existingPos = [], date = new Date(), customersList = []) {
  const d = date instanceof Date ? date : new Date(date || Date.now());
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = String(d.getFullYear());
  const monthYear = `${mm}${yyyy}`;
  const prefix = getCustomerPrefix(custNameOrObj, customersList);

  let maxSeq = 0;
  const poList = Array.isArray(existingPos) ? existingPos : [];
  for (const item of poList) {
    const str = typeof item === 'string'
      ? item
      : (item?.nomorPo || item?.poNumber || item?.nomorPoCustomer || '');
    if (!str || str === 'MENUNGGU SURAT JALAN PERTAMA' || str.startsWith('PO-DRAFT-')) continue;
    const match = str.match(new RegExp(`-${monthYear}-(\\d+)`));
    if (match) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  }

  const nextSeq = String(maxSeq + 1).padStart(3, '0');
  return `PO-${prefix}-${monthYear}-${nextSeq}`;
}

function isUserSuperAdmin(user) {
  if (!user) return false;
  const email = (user.email || '').toLowerCase().trim();
  if (Number(user.id) === 1 || email === 'superadmin@ptbas.co.id') return true;
  const normalizedRole = String(user.role || '').toLowerCase().replace(/[\s_-]+/g, '');
  return normalizedRole === 'superadmin' || normalizedRole === 'direktur' || normalizedRole === 'direksi';
}

export function normalizeBkkItem(item) {
  if (!item || typeof item !== 'object') return item;
  const vol = Number(item.volume ?? item.kubikasi ?? 0) || 0;
  return {
    ...item,
    volume: vol,
    kubikasi: Number(item.kubikasi ?? item.volume ?? vol) || vol,
    amount: Number(item.amount ?? 0) || 0,
    timestamp: item.timestamp || (item.tanggal ? `${item.tanggal} 08:00:00` : ''),
    tanggal: item.tanggal || (item.timestamp ? String(item.timestamp).slice(0, 10) : ''),
    subDetail: item.subDetail || item.penerima || '-',
    penerima: item.penerima || item.subDetail || '-',
    jenis: item.jenis || 'CURAH | JASA ANGKUT + MATERIAL',
    periode: item.periode || (item.tanggal ? String(item.tanggal).slice(0, 7) : (item.timestamp ? String(item.timestamp).slice(0, 7) : '-')),
    statusBayar: item.statusBayar || 'Belum Dibayar',
    status: item.status || 'APPROVED',
    createdBy: item.createdBy || 'Admin',
    approvedBy: item.approvedBy || null,
    approvedAt: item.approvedAt || null,
    rejectionReason: item.rejectionReason || null,
    kodeTransaksi: item.kodeTransaksi || '-',
    perusahaan: item.perusahaan || '-',
    material: item.material || '-',
    latestDocument: item.latestDocument || (Array.isArray(item.documents) && item.documents[0]) || null,
    documentCount: Number(item.documentCount ?? (Array.isArray(item.documents) ? item.documents.length : 0)) || 0,
    hasSignedDocument: Boolean(
      item.hasSignedDocument ||
      item.latestDocument ||
      (Array.isArray(item.documents) && item.documents.length > 0)
    ),
    journalUploaded: Boolean(item.journalUploaded),
    journalUploadedAt: item.journalUploadedAt || null,
    journalUploadedBy: item.journalUploadedBy || null,
    journalCommandRef: item.journalCommandRef || null,
    financeUploaded: Boolean(item.financeUploaded),
    financeUploadedAt: item.financeUploadedAt || null,
    financeUploadedBy: item.financeUploadedBy || null,
    financeCommandRef: item.financeCommandRef || null,
    journalBkkRef: item.journalBkkRef || null,
    financeSyncStatus: String(
      item.financeSyncStatus || (item.financeUploaded && item.journalUploaded ? 'APPROVED' : 'NONE')
    ).toUpperCase(),
    financeRejectionReason: item.financeRejectionReason || null,
    financeRejectedBy: item.financeRejectedBy || null,
    financeRejectedAt: item.financeRejectedAt || null,
    bookkeepingStage1Done: Boolean(item.bookkeepingStage1Done),
    bookkeepingStage1At: item.bookkeepingStage1At || null,
    bookkeepingStage1By: item.bookkeepingStage1By || null,
    bookkeepingStage1ById: item.bookkeepingStage1ById || null,
    bookkeepingStage2Done: Boolean(item.bookkeepingStage2Done),
    bookkeepingStage2At: item.bookkeepingStage2At || null,
    bookkeepingStage2By: item.bookkeepingStage2By || null,
    bookkeepingStage2ById: item.bookkeepingStage2ById || null,
    bkkMode: item.bkkMode || 'PER_JOURNAL',
    totalAdjustment: Number(item.totalAdjustment ?? 0) || 0,
    adjustments: Array.isArray(item.adjustments) ? item.adjustments : [],
    giTransactions: Array.isArray(item.giTransactions) ? item.giTransactions : [],
    financeRequests: Array.isArray(item.financeRequests) ? item.financeRequests : [],
    expenseMonths: Array.isArray(item.expenseMonths) ? item.expenseMonths : [],
    expenseMonthCount: Number(item.expenseMonthCount || 0),
    notaDates: Array.isArray(item.notaDates) ? item.notaDates : [],
    expenseDates: Array.isArray(item.expenseDates) ? item.expenseDates : [],
    notaDateRange: item.notaDateRange || null,
    expenseDateRange: item.expenseDateRange || null,
  };
}

export function normalizeInvoiceItem(item) {
  if (!item || typeof item !== 'object') return item;
  const vol = Number(item.volume ?? 0) || 0;
  return {
    ...item,
    volume: vol,
    amount: Number(item.amount ?? item.totalTagihan ?? 0) || 0,
    hargaSatuan: Number(item.hargaSatuan ?? 0) || 0,
    subtotalJasa: Number(item.subtotalJasa ?? item.amount ?? 0) || 0,
    dpp: Number(item.dpp ?? item.subtotalJasa ?? item.amount ?? 0) || 0,
    tarifPpn: Number(item.tarifPpn ?? 11),
    ppnNominal: Number(item.ppnNominal ?? item.ppn ?? 0) || 0,
    ppn: Number(item.ppn ?? item.ppnNominal ?? 0) || 0,
    tarifPph: Number(item.tarifPph ?? 0),
    pphNominal: Number(item.pphNominal ?? item.pph ?? 0) || 0,
    pph: Number(item.pph ?? item.pphNominal ?? 0) || 0,
    timestamp: item.timestamp || (item.tanggal ? `${item.tanggal} 10:00:00` : ''),
    tanggal: item.tanggal || (item.timestamp ? String(item.timestamp).slice(0, 10) : ''),
    statusBayar: item.statusBayar || 'Belum Dibayar',
    status: item.status || (item.statusBayar === 'Lunas' ? 'paid' : 'pending_approval'),
    createdBy: item.createdBy || 'Admin',
    approvedBy: item.approvedBy || null,
    approvedAt: item.approvedAt || null,
    rejectionReason: item.rejectionReason || null,
    verifiedBy: item.verifiedBy || null,
    verifiedAt: item.verifiedAt || null,
    kodeTransaksi: item.kodeTransaksi || item.nomorInvoice || '-',
    nomorInvoice: item.nomorInvoice || item.kodeTransaksi || '-',
    perusahaan: item.perusahaan || item.customer || '-',
    customer: item.customer || item.perusahaan || '-',
    material: item.material || '-',
    materialType: item.materialType || 'Curah',
    jenis: item.jenis || 'JASA ANGKUT + MATERIAL',
    periode: item.periode || (item.tanggal ? `Periode: [${item.tanggal}]` : '-'),
    kirimKeRekening: item.kirimKeRekening || 'BCA - 0188920199 a/n PT Bintang Andalan Semesta',
    rekeningAtasNama: item.rekeningAtasNama || 'PT Bintang Andalan Semesta',
    latestDocument: item.latestDocument || null,
    documentCount: item.documentCount || 0,
    hasSignedDocument: Boolean(item.latestDocument || item.hasSignedDocument),
    journalUploaded: Boolean(item.journalUploaded),
    journalUploadedAt: item.journalUploadedAt || null,
    journalUploadedBy: item.journalUploadedBy || null,
    journalCommandRef: item.journalCommandRef || null,
    financeUploaded: Boolean(item.financeUploaded),
    financeUploadedAt: item.financeUploadedAt || null,
    financeUploadedBy: item.financeUploadedBy || null,
    financeCommandRef: item.financeCommandRef || null,
  };
}

export const INITIAL_CURRENCIES = [
  {
    id: 1,
    code: 'IDR',
    isoCode: '360',
    name: 'Rupiah Indonesia',
    englishName: 'Indonesian Rupiah',
    symbol: 'Rp',
    country: 'Indonesia (Bank Indonesia)',
    pemisahRibuan: 'Titik (.)',
    pemisahDesimal: 'Koma (,)',
    formatSample: 'Rp 18.712.800,00',
    presisi: '2 Digit Koma',
    formatPresisi: '24,50 m³',
    pajak: 'PPN 11% & PPh 22 (0.25% - 1.5%)',
    isBase: true,
    deskripsi: 'Mata uang basis resmi pembukuan akuntansi, buku besar (GL), kas operasional (BKK), dan faktur customer PT BAS.',
    lingkupModul: ['Buku Besar (GL)', 'BKK (Cash Out)', 'Faktur Invoice', 'Surat Jalan', 'RO'],
    aktif: true,
  },
  {
    id: 2,
    code: 'USD',
    isoCode: '840',
    name: 'Dolar Amerika Serikat',
    englishName: 'United States Dollar',
    symbol: '$',
    country: 'Amerika Serikat (Federal Reserve)',
    pemisahRibuan: 'Koma (,)',
    pemisahDesimal: 'Titik (.)',
    formatSample: '$ 1,250.00',
    presisi: '2 Digit Desimal',
    formatPresisi: '24.50 m³',
    pajak: 'Non-PPN / Transaksi Valas',
    isBase: false,
    deskripsi: 'Valuta asing pendukung untuk kontrak pengadaan material internasional dan order customer berbasis Dolar AS.',
    lingkupModul: ['Pre Order Customer', 'Kontrak Vendor Valas'],
    aktif: true,
  },
  {
    id: 3,
    code: 'EUR',
    isoCode: '978',
    name: 'Euro Uni Eropa',
    englishName: 'Euro',
    symbol: '€',
    country: 'Uni Eropa (European Central Bank)',
    pemisahRibuan: 'Titik (.)',
    pemisahDesimal: 'Koma (,)',
    formatSample: '€ 1.100,00',
    presisi: '2 Digit Desimal',
    formatPresisi: '24,50 m³',
    pajak: 'Non-PPN / Transaksi Valas',
    isBase: false,
    deskripsi: 'Valuta asing cadangan untuk impor suku cadang dump truck dan mesin pemecah batu (stone crusher).',
    lingkupModul: ['Pengadaan Suku Cadang Alat'],
    aktif: false,
  },
];

// Immediately purge stale transactional caches so the UI strictly mirrors the empty database
try {
  localStorage.removeItem(STORAGE_KEYS.preOrders);
  localStorage.removeItem(STORAGE_KEYS.suratJalan);
  localStorage.removeItem(STORAGE_KEYS.bkk);
  localStorage.removeItem(STORAGE_KEYS.invoices);
  localStorage.removeItem(STORAGE_KEYS.rekapan);
} catch (e) { }

const DataContext = createContext(null);

export function DataProvider({ children }) {
  const { addToast } = useToast();
  const { language } = useApp();
  const { currentUser } = useAuth();
  const tr = useCallback((id, en) => (language === 'en' ? en : id), [language]);

  // ==========================================
  // 1. DATA TRANSAKSI OPERASIONAL (STRICTLY SYNCHRONIZED WITH DATABASE)
  // ==========================================

  // Pre Order list (starts clean/empty, synced with SQLite)
  const [preOrders, setPreOrders] = useState([]);

  // Surat Jalan (Goods Issued) list (starts clean/empty, synced with SQLite)
  const [suratJalanList, setSuratJalanList] = useState([]);

  // BKK (Cash Out) transactions (starts clean/empty, synced with SQLite)
  const [bkkList, setBkkList] = useState([]);

  // Invoices (starts clean/empty, synced with SQLite)
  const [invoiceList, setInvoiceList] = useState([]);

  // Jurnal GI / Rekapan list (starts clean/empty, synced with SQLite)
  const [rekapanList, setRekapanList] = useState([]);

  // Per-user computed notifications (stored without a separate DB table)
  const [notifications, setNotifications] = useState([]);
  const [readNotificationIds, setReadNotificationIds] = useState([]);
  const [calendarBadge, setCalendarBadge] = useState({ totalActiveDeadlines: 0, criticalCount: 0 });

  // ==========================================
  // 2. DATA MASTER (FAITHFUL TO SCREENSHOTS)
  // ==========================================

  // Data Material per Screenshot e79f026e
  const [materials, setMaterials] = useState(() => loadStorage(STORAGE_KEYS.materials, [
    {
      id: 1,
      name: 'BASE COURSE',
      beli: 40000.0,
      jual: 50000.0,
      coa: '110-10',
      coaPiutang: '112-01',
      coaPendapatan: '410-01',
      category: 'Padat',
      pphRate: 2.65,
      satuan: 'm3',
      aktif: true,
    },
    {
      id: 2,
      name: 'BATU BOULDER',
      beli: 32580.0,
      jual: 45800.0,
      coa: '110-20',
      coaPiutang: '112-02',
      coaPendapatan: '410-02',
      category: 'Padat',
      pphRate: 2.65,
      satuan: 'm3',
      aktif: true,
    },
    {
      id: 3,
      name: 'JASA ANGKUT',
      beli: 20408.0,
      jual: 20408.0,
      coa: '110-30',
      coaPiutang: '112-03',
      coaPendapatan: '410-03',
      category: 'Jasa',
      itemType: 'JASA_ANGKUT',
      materialId: 8,
      pphRate: 2.0,
      satuan: '',
      defaultUnit: '',
      aktif: true,
    },
    {
      id: 4,
      name: 'LIMESTONE',
      beli: 38991.0,
      jual: 42857.0,
      coa: '110-40',
      coaPiutang: '112-04',
      coaPendapatan: '410-04',
      category: 'Padat',
      pphRate: 2.65,
      satuan: 'm3',
      aktif: true,
    },
    {
      id: 5,
      name: 'PARAS',
      beli: 41000.0,
      jual: 45000.0,
      coa: '110-50',
      coaPiutang: '112-05',
      coaPendapatan: '410-05',
      category: 'Curah',
      pphRate: 2.0,
      satuan: 'm3',
      aktif: true,
    },
    {
      id: 6,
      name: 'PASIR',
      beli: 40000.0,
      jual: 50000.0,
      coa: '110-60',
      coaPiutang: '112-06',
      coaPendapatan: '410-06',
      category: 'Curah',
      pphRate: 2.0,
      satuan: 'm3',
      aktif: true,
    },
    {
      id: 7,
      name: 'PAVING STONE',
      beli: 71000.0,
      jual: 76000.0,
      coa: '110-70',
      coaPiutang: '112-07',
      coaPendapatan: '410-07',
      category: 'Padat',
      pphRate: 2.65,
      satuan: 'm2',
      aktif: true,
    },
    {
      id: 8,
      name: 'SIRTU',
      beli: 50765.0,
      jual: 67233.0,
      coa: '110-80',
      coaPiutang: '112-08',
      coaPendapatan: '410-08',
      category: 'Curah',
      pphRate: 2.0,
      satuan: 'm3',
      aktif: true,
    },
    {
      id: 9,
      name: 'SIRTU AYAK',
      beli: 25000.0,
      jual: 37000.0,
      coa: '110-85',
      coaPiutang: '112-09',
      coaPendapatan: '410-09',
      category: 'Curah',
      pphRate: 2.0,
      satuan: 'm3',
      aktif: true,
    },
  ]));

  // Data Supplier per Screenshot 38e7625c
  const [suppliers, setSuppliers] = useState(() => loadStorage(STORAGE_KEYS.suppliers, [
    {
      id: 1,
      name: 'UKHY DIAN',
      idProgram: 'SUP-001',
      penerima: 'UKHY DIAN',
      telepon: '0812-3456-7890',
      pkp: true,
      bank: 'BCA',
      noRekening: '6150832452',
      rekeningAtasNama: 'UKHY DIAN',
      aktif: true,
    },
    {
      id: 2,
      name: 'PT. TENANG JAYA SEJAHTERA',
      idProgram: 'SUP-002',
      penerima: 'ARIF NURCAHYADI',
      telepon: '0811-9876-5432',
      pkp: true,
      bank: 'BCA',
      noRekening: '0503800800',
      rekeningAtasNama: 'ARIF NURCAHYADI',
      aktif: true,
    },
    {
      id: 3,
      name: 'PT SOYO APIK',
      idProgram: 'SUP-003',
      penerima: 'PT SOYO APIK',
      telepon: '0821-3344-5566',
      pkp: true,
      bank: 'BCA',
      noRekening: '829-189-1888',
      rekeningAtasNama: 'PT SOYO APIK',
      aktif: true,
    },
    {
      id: 4,
      name: 'PAK TEGUH (BARU)',
      idProgram: 'SUP-004',
      penerima: 'EKO WAHYUDI PRAYOGO',
      telepon: '0857-1122-3344',
      pkp: false,
      bank: 'BCA',
      noRekening: '7415250533',
      rekeningAtasNama: 'EKO WAHYUDI PRAYOGO',
      aktif: true,
    },
    {
      id: 5,
      name: 'PAK TEGUH',
      idProgram: 'SUP-005',
      penerima: 'EKO WAHYUDI PRAYOGO',
      telepon: '0857-1122-3345',
      pkp: false,
      bank: 'BCA',
      noRekening: '7415094256',
      rekeningAtasNama: 'EKO WAHYUDI PRAYOGO',
      aktif: true,
    },
    {
      id: 6,
      name: 'PAK KAMBYA',
      idProgram: 'SUP-006',
      penerima: 'KAMBYA',
      telepon: '0813-9988-7766',
      pkp: false,
      bank: 'BCA',
      noRekening: '4110777715',
      rekeningAtasNama: 'KAMBYA',
      aktif: true,
    },
    {
      id: 7,
      name: 'PAK HALIDI',
      idProgram: 'SUP-007',
      penerima: 'MOCHAMMAD HALIDI ARSYAD',
      telepon: '0812-8877-6655',
      pkp: false,
      bank: 'BCA',
      noRekening: '7415281200',
      rekeningAtasNama: 'MOCHAMMAD HALIDI ARSYAD',
      aktif: true,
    },
    {
      id: 8,
      name: 'ADITA JUSTIA SAPUTRA',
      idProgram: 'SUP-008',
      penerima: 'PAK ADIT',
      telepon: '0822-6655-4433',
      pkp: false,
      bank: 'BCA',
      noRekening: '7415428618',
      rekeningAtasNama: 'ADITA JUSTIA SAPUTRA',
      aktif: true,
    },
  ]));

  // Data Customer per Screenshot cbe2d441 & e339cc44
  const [customers, setCustomers] = useState(() => loadStorage(STORAGE_KEYS.customers, [
    {
      id: 1,
      kodePrefix: 'LW 655',
      name: 'PT LION WINGS',
      jenisBadanUsaha: 'PT',
      alias: 'PT LION WINGS',
      alamat: 'KIG Blok C-12, Manyar, Gresik',
      npwp: '01.234.567.8-612.000',
      telepon: '031-3981122',
      aktif: true,
    },
    {
      id: 2,
      kodePrefix: 'SI 901',
      name: 'PT SEMEN INDONESIA',
      jenisBadanUsaha: 'PT',
      alias: 'PT SEMEN INDONESIA (PERSERO) TBK',
      alamat: 'Jl. Veteran, Gresik 61122',
      npwp: '01.001.605.3-093.000',
      telepon: '031-3981732',
      aktif: true,
    },
    {
      id: 3,
      kodePrefix: 'PG 102',
      name: 'PT PETROKIMIA GRESIK',
      jenisBadanUsaha: 'PT',
      alias: 'PT PETROKIMIA GRESIK',
      alamat: 'Jl. Jenderal Ahmad Yani, Gresik 61119',
      npwp: '01.000.013.3-051.000',
      telepon: '031-3977001',
      aktif: true,
    },
    {
      id: 4,
      kodePrefix: 'ADM 044',
      name: 'ASCO DWI MOBILINDO, PT',
      jenisBadanUsaha: 'PT',
      alias: 'PT ASCO DWI MOBILINDO',
      alamat: 'Kawasan Industri Manyar, Gresik',
      npwp: '01.001.611.1-093.000',
      telepon: '031-7992000',
      aktif: true,
    },
    {
      id: 5,
      kodePrefix: 'AS 734',
      name: 'PT ANEKA SISTEM',
      jenisBadanUsaha: 'PT',
      alias: 'PT ANEKA SISTEM ENERGI',
      alamat: 'Jl. Raya Manyar Km. 11, Gresik',
      npwp: '02.345.678.9-612.000',
      telepon: '031-3958800',
      aktif: true,
    },
    {
      id: 6,
      kodePrefix: 'BAS 724',
      name: 'PT BINTANG ANDALAN SEMESTA',
      jenisBadanUsaha: 'PT',
      alias: 'PT BINTANG ANDALAN SEMESTA',
      alamat: 'Gresik Hub, Jawa Timur',
      npwp: '03.456.789.0-612.000',
      telepon: '031-3980000',
      aktif: true,
    },
  ]));

  // Data Armada Dump Truck per Screenshot bf8de022 & d26f8f80
  const [armadaList, setArmadaList] = useState(() => loadStorage(STORAGE_KEYS.armada, [
    {
      id: 1,
      nopol: 'W 9821 UB',
      panjangCm: 650,
      lebarCm: 250,
      tinggiCm: 200,
      kapasitas: 32.5,
      merk: 'Hino Dutro 130 HD',
      vin: 'MHM123456789',
      mesin: 'W04D-TN',
      tahun: 2021,
      aktif: true,
    },
    {
      id: 2,
      nopol: 'W 8812 UA',
      panjangCm: 620,
      lebarCm: 240,
      tinggiCm: 190,
      kapasitas: 28.27,
      merk: 'Isuzu Giga FVR',
      vin: 'ISZ987654321',
      mesin: '6HK1-TCS',
      tahun: 2022,
      aktif: true,
    },
    {
      id: 3,
      nopol: 'L 9402 UK',
      panjangCm: 640,
      lebarCm: 245,
      tinggiCm: 195,
      kapasitas: 30.58,
      merk: 'Mitsubishi Fuso Fighter',
      vin: 'MTS554433221',
      mesin: '6M60',
      tahun: 2020,
      aktif: true,
    },
    {
      id: 4,
      nopol: 'W 9041 ZN',
      panjangCm: 650,
      lebarCm: 250,
      tinggiCm: 210,
      kapasitas: 34.13,
      merk: 'Hino Ranger FL',
      vin: 'HIN778899001',
      mesin: 'J08E-WD',
      tahun: 2023,
      aktif: true,
    },
    {
      id: 5,
      nopol: 'B 9110 TDA',
      panjangCm: 600,
      lebarCm: 230,
      tinggiCm: 180,
      kapasitas: 24.84,
      merk: 'Toyota Dyna 130HT',
      vin: 'TYT443322110',
      mesin: 'W04D-TM',
      tahun: 2019,
      aktif: true,
    },
    {
      id: 6,
      nopol: 'N 8820 UF',
      panjangCm: 660,
      lebarCm: 250,
      tinggiCm: 200,
      kapasitas: 33.0,
      merk: 'UD Trucks Quester',
      vin: 'UDT667788990',
      mesin: 'GH8E',
      tahun: 2022,
      aktif: true,
    },
    {
      id: 7,
      nopol: '21606',
      panjangCm: 650,
      lebarCm: 240,
      tinggiCm: 190,
      kapasitas: 29.64,
      merk: 'Internal Index 24',
      vin: 'INT112233445',
      mesin: 'IND-24-01',
      tahun: 2020,
      aktif: true,
    },
  ]));

  // Data Bank per Screenshot 6584ca21 & ef502847
  const [banks, setBanks] = useState(() => loadStorage(STORAGE_KEYS.banks, [
    {
      id: 1,
      namaBank: 'Bank Central Asia',
      namaAlias: 'BCA',
      kodeSwift: 'CENAIDJA',
      kodeBank: '014',
      aktif: true,
    },
    {
      id: 2,
      namaBank: 'Bank Mandiri',
      namaAlias: 'Mandiri',
      kodeSwift: 'BMRIIDJA',
      kodeBank: '008',
      aktif: true,
    },
    {
      id: 3,
      namaBank: 'Bank Rakyat Indonesia',
      namaAlias: 'BRI',
      kodeSwift: 'BRINIDJA',
      kodeBank: '002',
      aktif: true,
    },
    {
      id: 4,
      namaBank: 'Bank Negara Indonesia',
      namaAlias: 'BNI',
      kodeSwift: 'BNINIDJA',
      kodeBank: '009',
      aktif: true,
    },
  ]));

  // Data Rekening Bank PT BAS per Screenshot 5b565e7a
  const [bankAccounts, setBankAccounts] = useState(() => loadStorage(STORAGE_KEYS.bankAccounts, [
    {
      id: 1,
      bank: 'BCA',
      jenisRekening: 'Giro Bisnis',
      nomorRekening: '0188920199',
      rekeningAtasNama: 'PT Bintang Andalan Semesta',
      namaAlias: 'BCA Operasional Gresik',
      aktif: true,
    },
    {
      id: 2,
      bank: 'Bank Mandiri',
      jenisRekening: 'Giro Utama',
      nomorRekening: '1420019283741',
      rekeningAtasNama: 'PT Bintang Andalan Semesta',
      namaAlias: 'Mandiri Penerimaan Proyek',
      aktif: true,
    },
    {
      id: 3,
      bank: 'Bank Central Asia',
      jenisRekening: 'Tabungan Escrow',
      nomorRekening: '0503800800',
      rekeningAtasNama: 'PT Bintang Andalan Semesta',
      namaAlias: 'BCA Cadangan Kas Supplier',
      aktif: true,
    },
  ]));

  // Data Mata Uang Sistem PT BAS
  const [currencies, setCurrencies] = useState(() =>
    loadStorage(STORAGE_KEYS.currencies, INITIAL_CURRENCIES)
  );

  // Data Pengguna (Users)
  const [usersList, setUsersList] = useState([
    { id: 1, name: 'David Rusiah', role: 'Super Admin', email: 'superadmin@ptbas.co.id', phone: '0811-3001-992', aktif: true },
  ]);

  // ==========================================
  // AUTO-PERSISTENCE TO LOCALSTORAGE
  // ==========================================
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEYS.preOrders, JSON.stringify(preOrders)); } catch (e) { }
  }, [preOrders]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEYS.suratJalan, JSON.stringify(suratJalanList)); } catch (e) { }
  }, [suratJalanList]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEYS.bkk, JSON.stringify(bkkList)); } catch (e) { }
  }, [bkkList]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEYS.invoices, JSON.stringify(invoiceList)); } catch (e) { }
  }, [invoiceList]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEYS.materials, JSON.stringify(materials)); } catch (e) { }
  }, [materials]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEYS.suppliers, JSON.stringify(suppliers)); } catch (e) { }
  }, [suppliers]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEYS.customers, JSON.stringify(customers)); } catch (e) { }
  }, [customers]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEYS.armada, JSON.stringify(armadaList)); } catch (e) { }
  }, [armadaList]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEYS.banks, JSON.stringify(banks)); } catch (e) { }
  }, [banks]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEYS.bankAccounts, JSON.stringify(bankAccounts)); } catch (e) { }
  }, [bankAccounts]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEYS.currencies, JSON.stringify(currencies)); } catch (e) { }
  }, [currencies]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEYS.preOrders, JSON.stringify(preOrders)); } catch (e) { }
  }, [preOrders]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEYS.suratJalan, JSON.stringify(suratJalanList)); } catch (e) { }
  }, [suratJalanList]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEYS.rekapan, JSON.stringify(rekapanList)); } catch (e) { }
  }, [rekapanList]);

  // Sync with backend SQLite database on mount
  const fetchPreOrders = useCallback(async () => {
    try {
      const res = await fetch('/api/pre-orders', { headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          const cleaned = data.filter(
            (p) =>
              p.id !== 'PO-DRAFT-01' &&
              p.id !== 'PO-DRAFT-02' &&
              p.id !== 'PO-DRAFT-03' &&
              p.id !== 1795062000001 &&
              p.id !== 1795062166339 &&
              p.id !== 1795062530575 &&
              p.id !== 1795073959896 &&
              p.id !== '1795062000001' &&
              p.id !== '1795062166339' &&
              p.id !== '1795062530575' &&
              p.id !== '1795073959896'
          );
          setPreOrders(cleaned);
          try {
            localStorage.setItem(STORAGE_KEYS.preOrders, JSON.stringify(cleaned));
          } catch (e) { }
        }
      }
    } catch (err) {
      // Offline fallback
    }
  }, []);

  const fetchSuratJalan = useCallback(async () => {
    try {
      const res = await fetch('/api/surat-jalan', { headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          const cleaned = data.filter(
            (s) =>
              s.id !== 'SJ-202611-0089' &&
              s.id !== 'SJ-202611-0090' &&
              s.id !== 'SJ-202611-0091' &&
              s.poNumber !== 'PO-LW-2026-089'
          );
          setSuratJalanList(cleaned);
          try {
            localStorage.setItem(STORAGE_KEYS.suratJalan, JSON.stringify(cleaned));
          } catch (e) { }
        }
      }
    } catch (err) { }
  }, []);

  const fetchBkk = useCallback(async () => {
    try {
      const res = await fetch('/api/bkk', { headers: getAuthHeaders(), cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          const cleaned = data
            .filter(
              (b) =>
                String(b?.status || '').toUpperCase() !== 'DITARIK' &&
                !['co-1', 'co-2', 'co-3', 'co-4', 'co-5', 'bkk-0', 'bkk-1', 'bkk-2', 'bkk-3'].includes(b.id) &&
                !String(b.id || '').startsWith('dummy') &&
                !String(b.kodeTransaksi || '').includes('POS-2608') &&
                !String(b.kodeTransaksi || '').includes('POL-2607') &&
                !String(b.kodeTransaksi || '').includes('4500391980') &&
                !['TRX-202611-001', 'TRX-202611-002', 'TRX-202611-003'].includes(b.kodeTransaksi)
            )
            .map(normalizeBkkItem);
          setBkkList(cleaned);
          try {
            localStorage.setItem(STORAGE_KEYS.bkk, JSON.stringify(cleaned));
          } catch (e) { }
        }
      }
    } catch (err) { }
  }, []);

  const fetchInvoices = useCallback(async () => {
    try {
      const res = await fetch('/api/invoices', { headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          const cleaned = data
            .filter(
              (inv) =>
                !['inv-1', 'inv-2', 'inv-3', 'inv-4', 'inv-5', 'inv-6'].includes(inv.id) &&
                !String(inv.id || '').startsWith('dummy') &&
                !String(inv.kodeTransaksi || '').includes('POS-2608') &&
                !String(inv.kodeTransaksi || '').includes('POL-2607') &&
                !String(inv.kodeTransaksi || '').includes('4500391980') &&
                !String(inv.kodeTransaksi || '').includes('4510010537') &&
                !String(inv.kodeTransaksi || '').includes('4590011130')
            )
            .map(normalizeInvoiceItem);
          setInvoiceList(cleaned);
          try {
            localStorage.setItem(STORAGE_KEYS.invoices, JSON.stringify(cleaned));
          } catch (e) { }
        }
      }
    } catch (err) { }
  }, []);

  const fetchRekapan = useCallback(async () => {
    try {
      const res = await fetch('/api/jurnal-gi', { headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          const cleaned = data.filter(
            (r) =>
              r.id !== 'REK-202611-0001' &&
              r.id !== 'REK-202611-0002' &&
              r.poNumber !== 'PO-LW-2026-089' &&
              r.poNumber !== 'PO-SI-2026-014'
          );
          setRekapanList(cleaned);
          try {
            localStorage.setItem(STORAGE_KEYS.rekapan, JSON.stringify(cleaned));
          } catch (e) { }
        }
      }
    } catch (err) { }
  }, []);

  const fetchNotifications = useCallback(async () => {
    if (!currentUser?.id) {
      setNotifications([]);
      setCalendarBadge({ totalActiveDeadlines: 0, criticalCount: 0 });
      return [];
    }
    try {
      const res = await fetch('/api/notifications', { headers: getAuthHeaders() });
      if (res.ok) {
        const payload = await parseJsonSafe(res);
        const items = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : [];
        setNotifications(items);
        if (payload?.calendarBadge) {
          setCalendarBadge({
            totalActiveDeadlines: Number(payload.calendarBadge.totalActiveDeadlines || 0),
            criticalCount: Number(payload.calendarBadge.criticalCount || 0),
          });
        }
        return items;
      }
    } catch (err) { }
    return [];
  }, [currentUser?.id]);

  const markNotificationRead = useCallback((notifId) => {
    if (!currentUser?.id || !notifId) return;
    setReadNotificationIds((prev) => {
      if (prev.includes(notifId)) return prev;
      const next = [...prev, notifId];
      try {
        localStorage.setItem(`ptbas_notif_read_v1_${currentUser.id}`, JSON.stringify(next));
      } catch (e) { }
      return next;
    });
  }, [currentUser?.id]);

  const markAllNotificationsRead = useCallback(() => {
    if (!currentUser?.id) return;
    setReadNotificationIds((prev) => {
      const merged = Array.from(new Set([...prev, ...notifications.map((n) => n.id)]));
      try {
        localStorage.setItem(`ptbas_notif_read_v1_${currentUser.id}`, JSON.stringify(merged));
      } catch (e) { }
      return merged;
    });
  }, [currentUser?.id, notifications]);

  const unreadNotificationCount = useMemo(() => {
    const readSet = new Set(readNotificationIds);
    return notifications.reduce((acc, item) => (readSet.has(item.id) ? acc : acc + 1), 0);
  }, [notifications, readNotificationIds]);

  const fetchCalendarData = useCallback(async ({ startDate, endDate, scope } = {}) => {
    const params = new URLSearchParams();
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    if (scope) params.set('scope', scope);
    const qs = params.toString();
    const res = await fetch(`/api/calendar${qs ? `?${qs}` : ''}`, { headers: getAuthHeaders() });
    const payload = await parseJsonSafe(res);
    if (!res.ok) {
      throw new Error(payload?.error || tr('Gagal memuat data kalender.', 'Failed to load calendar data.'));
    }
    return payload?.data || payload;
  }, [tr]);

  const fetchMasterData = async () => {
    try {
      const headers = getAuthHeaders();
      const [matRes, supRes, custRes, armRes, bnkRes, accRes, currRes] = await Promise.allSettled([
        fetch('/api/master/materials', { headers }).then((r) => (r.ok ? parseJsonSafe(r) : null)),
        fetch('/api/master/suppliers', { headers }).then((r) => (r.ok ? parseJsonSafe(r) : null)),
        fetch('/api/master/customers', { headers }).then((r) => (r.ok ? parseJsonSafe(r) : null)),
        fetch('/api/master/armada', { headers }).then((r) => (r.ok ? parseJsonSafe(r) : null)),
        fetch('/api/master/banks', { headers }).then((r) => (r.ok ? parseJsonSafe(r) : null)),
        fetch('/api/master/bank-accounts', { headers }).then((r) => (r.ok ? parseJsonSafe(r) : null)),
        fetch('/api/master/currencies', { headers }).then((r) => (r.ok ? parseJsonSafe(r) : null)),
      ]);

      if (matRes.status === 'fulfilled' && Array.isArray(matRes.value)) {
        setMaterials(matRes.value);
        try { localStorage.setItem(STORAGE_KEYS.materials, JSON.stringify(matRes.value)); } catch (e) { }
      }
      if (supRes.status === 'fulfilled' && Array.isArray(supRes.value)) {
        setSuppliers(supRes.value);
        try { localStorage.setItem(STORAGE_KEYS.suppliers, JSON.stringify(supRes.value)); } catch (e) { }
      }
      if (custRes.status === 'fulfilled' && Array.isArray(custRes.value)) {
        setCustomers(custRes.value);
        try { localStorage.setItem(STORAGE_KEYS.customers, JSON.stringify(custRes.value)); } catch (e) { }
      }
      if (armRes.status === 'fulfilled' && Array.isArray(armRes.value)) {
        setArmadaList(armRes.value);
        try { localStorage.setItem(STORAGE_KEYS.armada, JSON.stringify(armRes.value)); } catch (e) { }
      }
      if (bnkRes.status === 'fulfilled' && Array.isArray(bnkRes.value)) {
        setBanks(bnkRes.value);
        try { localStorage.setItem(STORAGE_KEYS.banks, JSON.stringify(bnkRes.value)); } catch (e) { }
      }
      if (accRes.status === 'fulfilled' && Array.isArray(accRes.value)) {
        setBankAccounts(accRes.value);
        try { localStorage.setItem(STORAGE_KEYS.bankAccounts, JSON.stringify(accRes.value)); } catch (e) { }
      }
      if (currRes.status === 'fulfilled' && Array.isArray(currRes.value) && currRes.value.length > 0) {
        setCurrencies(currRes.value);
        try { localStorage.setItem(STORAGE_KEYS.currencies, JSON.stringify(currRes.value)); } catch (e) { }
      }
    } catch (err) {
      // Fall back to local storage cache smoothly
    }
  };

  // Sync master data and setup realtime cross-tab & cross-browser synchronization
  useEffect(() => {
    fetchMasterData();
    fetchPreOrders();
    fetchSuratJalan();
    fetchBkk();
    fetchInvoices();
    fetchRekapan();

    // 1. BroadcastChannel for instant cross-tab sync in same browser
    let channel = null;
    try {
      channel = new BroadcastChannel('ptbas_sync_channel');
      channel.onmessage = (event) => {
        if (event.data?.type === 'SYNC_MASTER' || event.data?.type === 'SYNC_ALL') {
          fetchMasterData();
        }
        if (event.data?.type === 'SYNC_PREORDERS' || event.data?.type === 'SYNC_ALL') {
          fetchPreOrders();
        }
        if (event.data?.type === 'SYNC_SURAT_JALAN' || event.data?.type === 'SYNC_ALL') {
          fetchSuratJalan();
        }
        if (event.data?.type === 'SYNC_BKK' || event.data?.type === 'SYNC_ALL') {
          fetchBkk();
        }
        if (event.data?.type === 'SYNC_INVOICES' || event.data?.type === 'SYNC_ALL') {
          fetchInvoices();
        }
        if (event.data?.type === 'SYNC_REKAPAN' || event.data?.type === 'SYNC_ALL') {
          fetchRekapan();
        }
        if (event.data?.type) {
          fetchNotifications();
        }
      };
    } catch (e) { }

    // 2. Storage event listener (same browser tabs fallback)
    const handleStorageChange = (e) => {
      if (e.key === STORAGE_KEYS.preOrders && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) setPreOrders(parsed);
        } catch (err) { }
      }
      if (e.key === STORAGE_KEYS.suratJalan && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) setSuratJalanList(parsed);
        } catch (err) { }
      }
      if (e.key === STORAGE_KEYS.bkk && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) {
            setBkkList(
              parsed
                .filter((b) => String(b?.status || '').toUpperCase() !== 'DITARIK')
                .map(normalizeBkkItem)
            );
          }
        } catch (err) { }
      }
      if (e.key === STORAGE_KEYS.invoices && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) setInvoiceList(parsed.map(normalizeInvoiceItem));
        } catch (err) { }
      }
      if (e.key === STORAGE_KEYS.rekapan && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) setRekapanList(parsed);
        } catch (err) { }
      }
    };
    window.addEventListener('storage', handleStorageChange);

    // 3. Polling & Window Focus sync (handles incognito & separate browser windows)
    const handleFocus = () => {
      fetchMasterData();
      fetchPreOrders();
      fetchSuratJalan();
      fetchBkk();
      fetchInvoices();
      fetchRekapan();
    };
    window.addEventListener('focus', handleFocus);

    const intervalId = setInterval(() => {
      fetchPreOrders();
      fetchSuratJalan();
      fetchBkk();
      fetchInvoices();
      fetchRekapan();
    }, 10000); // 10-second background sync

    return () => {
      if (channel) {
        try { channel.close(); } catch (e) { }
      }
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('focus', handleFocus);
      clearInterval(intervalId);
    };
  }, []);

  // Sync per-user notifications and client-side read state
  useEffect(() => {
    const uid = currentUser?.id;
    if (!uid) {
      setNotifications([]);
      setReadNotificationIds([]);
      return undefined;
    }

    // Refresh operational data immediately when logging in or switching accounts
    fetchBkk();
    fetchInvoices();
    fetchRekapan();

    const storageKey = `ptbas_notif_read_v1_${uid}`;
    try {
      const saved = localStorage.getItem(storageKey);
      const parsed = saved ? JSON.parse(saved) : [];
      setReadNotificationIds(Array.isArray(parsed) ? parsed : []);
    } catch (e) {
      setReadNotificationIds([]);
    }

    fetchNotifications();

    let isDisposed = false;
    let streamController = null;
    let reconnectTimer = null;

    const connectStream = async () => {
      if (isDisposed) return;
      if (streamController) streamController.abort();
      streamController = new AbortController();

      try {
        const res = await fetch('/api/notifications/stream', {
          headers: { ...getAuthHeaders(), Accept: 'text/event-stream' },
          signal: streamController.signal,
        });
        if (!res.ok || !res.body) {
          throw new Error('SSE unavailable');
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!isDisposed) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

          let boundaryIdx;
          while ((boundaryIdx = buffer.indexOf('\n\n')) !== -1) {
            const rawEvent = buffer.slice(0, boundaryIdx);
            buffer = buffer.slice(boundaryIdx + 2);
            const dataLines = rawEvent
              .split('\n')
              .filter((line) => line.startsWith('data:'))
              .map((line) => line.slice(5).trim());
            if (dataLines.length > 0) {
              try {
                const payload = JSON.parse(dataLines.join('\n'));
                const items = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : null;
                if (items && !isDisposed) {
                  setNotifications(items);
                }
                if (payload?.calendarBadge && !isDisposed) {
                  setCalendarBadge({
                    totalActiveDeadlines: Number(payload.calendarBadge.totalActiveDeadlines || 0),
                    criticalCount: Number(payload.calendarBadge.criticalCount || 0),
                  });
                }
                if (Array.isArray(payload?.syncScopes) && !isDisposed) {
                  if (payload.syncScopes.includes('bkk')) fetchBkk();
                  if (payload.syncScopes.includes('invoices')) fetchInvoices();
                  if (payload.syncScopes.includes('rekapan')) fetchRekapan();
                }
              } catch (err) { }
            }
          }
        }
      } catch (err) {
        if (err?.name === 'AbortError' || isDisposed) return;
      }

      if (!isDisposed) {
        reconnectTimer = setTimeout(connectStream, 500);
      }
    };

    connectStream();

    const handleNotifFocus = () => {
      fetchNotifications();
    };
    const handleNotifStorage = (e) => {
      if (e.key === storageKey && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) setReadNotificationIds(parsed);
        } catch (err) { }
      }
    };

    window.addEventListener('focus', handleNotifFocus);
    window.addEventListener('storage', handleNotifStorage);
    const notifInterval = setInterval(() => {
      fetchNotifications();
    }, 10000);

    return () => {
      isDisposed = true;
      if (streamController) streamController.abort();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      window.removeEventListener('focus', handleNotifFocus);
      window.removeEventListener('storage', handleNotifStorage);
      clearInterval(notifInterval);
    };
  }, [currentUser?.id, currentUser?.token, fetchNotifications, fetchBkk, fetchInvoices, fetchRekapan]);

  // ==========================================
  // 3. ACTION DISPATCHERS
  // ==========================================

  // Pre Order Actions
  const createPreOrder = async (data) => {
    const id = (data.id && !isNaN(Number(data.id))) ? Number(data.id) : Date.now();
    const allRos = [...preOrders, ...suratJalanList, ...rekapanList];
    const nomorRO = data.nomorRO || generateNomorRO(data.customer, allRos, new Date(), customers);
    const newPo = {
      ...data,
      id,
      nomorRO,
      nomorPo: data.nomorPo || data.nomorPoCustomer || null, // Provided or generated on 1st SJ
      terkirim: Number(data.terkirim) || 0,
      status: 'MENUNGGU_APPROVAL',
      createdBy: data.createdBy || 'Admin Gresik',
      approvedBy: null,
      approvedAt: null,
      rejectionReason: null,
    };

    // Persist to backend SQLite first so failed validations never leave ghost entries
    const res = await fetch('/api/pre-orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(newPo),
    });
    const result = await res.json().catch(() => null);
    if (!res.ok || result?.success === false) {
      await fetchPreOrders();
      throw new Error(result?.message || tr('Gagal menyimpan Pesanan Masuk ke database', 'Failed to save Receiver Order to database'));
    }

    const savedPo = result?.po || result?.data || newPo;
    setPreOrders((prev) => {
      const updated = [savedPo, ...prev.filter((p) => p.id !== id && p.id !== savedPo.id)];
      try {
        localStorage.setItem(STORAGE_KEYS.preOrders, JSON.stringify(updated));
      } catch (e) { }
      return updated;
    });

    try {
      const ch = new BroadcastChannel('ptbas_sync_channel');
      ch.postMessage({ type: 'SYNC_PREORDERS', action: 'create', id: savedPo.id });
      ch.close();
    } catch (e) { }

    addToast(tr('Pesanan Masuk berhasil diajukan! Menunggu persetujuan Super Admin.', 'Receiver Order submitted! Waiting for Super Admin approval.'), 'success');
    return savedPo;
  };

  const approvePreOrder = async (id, approverName = 'David Rusiah (Direktur)') => {
    const user = getAuthUser();
    if (!isUserSuperAdmin(user)) {
      addToast(tr('Akses ditolak: Hanya Super Admin yang dapat menyetujui Pesanan Masuk.', 'Access denied: Only Super Admin can approve Receiver Orders.'), 'error');
      return { success: false, message: tr('Akses ditolak', 'Access denied') };
    }

    const res = await fetch(`/api/pre-orders/${encodeURIComponent(id)}/approve`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({ approver: approverName }),
    });
    const resJson = await res.json().catch(() => null);
    if (!res.ok || resJson?.success === false) {
      addToast(resJson?.message || tr('Gagal menyetujui Pesanan Masuk.', 'Failed to approve Receiver Order.'), 'error');
      throw new Error(resJson?.message || tr('Gagal menyetujui Pesanan Masuk', 'Failed to approve Receiver Order'));
    }

    if (resJson?.jurnal) {
      setRekapanList((prev) => {
        const exists = prev.some((r) => r.id === resJson.jurnal.id || r.nomorRO === resJson.jurnal.nomorRO);
        const updated = exists
          ? prev.map((r) => (r.id === resJson.jurnal.id || r.nomorRO === resJson.jurnal.nomorRO ? resJson.jurnal : r))
          : [resJson.jurnal, ...prev];
        try {
          localStorage.setItem(STORAGE_KEYS.rekapan, JSON.stringify(updated));
        } catch (e) { }
        return updated;
      });
    }

    await fetchPreOrders();
    await fetchRekapan();

    try {
      const ch = new BroadcastChannel('ptbas_sync_channel');
      ch.postMessage({ type: 'SYNC_PREORDERS', action: 'approve', id });
      ch.postMessage({ type: 'SYNC_REKAPAN', action: 'approve', id });
      ch.close();
    } catch (e) { }

    addToast(tr('Pesanan Masuk resmi DISETUJUI! Surat Jalan kini dapat dibuat.', 'Receiver Order officially APPROVED! Good Issue can now be created.'), 'success');
    return resJson;
  };

  const rejectPreOrder = async (id, reason) => {
    const user = getAuthUser();
    if (!isUserSuperAdmin(user)) {
      addToast(tr('Akses ditolak: Hanya Super Admin yang dapat menolak Pesanan Masuk.', 'Access denied: Only Super Admin can reject Receiver Orders.'), 'error');
      return { success: false, message: tr('Akses ditolak', 'Access denied') };
    }

    const res = await fetch(`/api/pre-orders/${encodeURIComponent(id)}/reject`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({ reason }),
    });
    const resJson = await res.json().catch(() => null);
    if (!res.ok || resJson?.success === false) {
      addToast(resJson?.message || tr('Gagal menolak Pesanan Masuk.', 'Failed to reject Receiver Order.'), 'error');
      throw new Error(resJson?.message || tr('Gagal menolak Pesanan Masuk', 'Failed to reject Receiver Order'));
    }

    await fetchPreOrders();

    try {
      const ch = new BroadcastChannel('ptbas_sync_channel');
      ch.postMessage({ type: 'SYNC_PREORDERS', action: 'reject', id });
      ch.close();
    } catch (e) { }

    addToast(tr('Pesanan Masuk ditolak dan dikembalikan untuk revisi.', 'Receiver Order rejected and returned for revision.'), 'info');
    return resJson;
  };

  const updatePreOrderCustomerPo = async (id, poNumber, syncWaybills = true) => {
    const cleanPo = (poNumber && String(poNumber).trim() !== '') ? String(poNumber).trim().slice(0, 50) : null;
    const now = new Date().toISOString().replace('T', ' ').substring(0, 16);
    const user = getAuthUser();
    const updaterName = user?.name || 'Admin';

    let targetRoNum = '';

    // 1. Optimistic update in preOrders
    setPreOrders((prev) => {
      const updated = prev.map((po) => {
        if (po.id === id) {
          targetRoNum = po.nomorRO || '';
          return {
            ...po,
            nomorPo: cleanPo,
            nomorPoCustomer: cleanPo,
            poUpdatedBy: updaterName,
            poUpdatedAt: now,
          };
        }
        return po;
      });
      try {
        localStorage.setItem(STORAGE_KEYS.preOrders, JSON.stringify(updated));
      } catch (e) { }
      return updated;
    });

    // 2. Optimistic update in suratJalanList & rekapanList if syncWaybills
    if (syncWaybills) {
      setSuratJalanList((prev) => {
        const updated = prev.map((sj) => {
          if (sj.preOrderId === id || (targetRoNum && sj.nomorRO === targetRoNum)) {
            return { ...sj, poNumber: cleanPo };
          }
          return sj;
        });
        try {
          localStorage.setItem(STORAGE_KEYS.suratJalan, JSON.stringify(updated));
        } catch (e) { }
        return updated;
      });

      setRekapanList((prev) => {
        const updated = prev.map((j) => {
          if (j.preOrderId === id || (targetRoNum && j.nomorRO === targetRoNum)) {
            return { ...j, poNumber: cleanPo };
          }
          return j;
        });
        try {
          localStorage.setItem(STORAGE_KEYS.rekapan, JSON.stringify(updated));
        } catch (e) { }
        return updated;
      });
    }

    // 3. Broadcast to other tabs
    try {
      const ch = new BroadcastChannel('ptbas_sync_channel');
      ch.postMessage({ type: 'SYNC_PREORDERS', action: 'update_po', id, poNumber: cleanPo });
      ch.close();
    } catch (e) { }

    // 4. Send PATCH to backend
    try {
      const res = await fetch(`/api/pre-orders/${encodeURIComponent(id)}/customer-po`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          poNumber: cleanPo,
          syncWaybills,
          updatedBy: updaterName,
        }),
      });

      if (res.ok) {
        const result = await res.json().catch(() => null);
        addToast(
          result?.message ||
          (cleanPo
            ? tr(`Nomor PO ${cleanPo} berhasil disimpan!`, `PO Number ${cleanPo} saved!`)
            : tr('Nomor PO berhasil dikosongkan.', 'PO Number cleared.')),
          'success'
        );
        return result?.data;
      } else {
        const errJson = await res.json().catch(() => ({}));
        console.warn('Backend update customer PO failed:', res.status, errJson);
        await fetchPreOrders();
        addToast(errJson.message || tr('Gagal menyimpan Nomor PO ke database', 'Failed to save PO Number to database'), 'error');
        throw new Error(errJson.message || tr('Gagal menyimpan Nomor PO ke database', 'Failed to save PO Number to database'));
      }
    } catch (err) {
      console.warn('Backend update customer PO error:', err);
      throw err;
    }
  };

  const deletePreOrder = async (id) => {
    const user = getAuthUser();
    if (!isUserSuperAdmin(user)) {
      const msg = tr('Akses ditolak: Hanya Super Admin yang diizinkan untuk menghapus Pesanan Masuk.', 'Access denied: Only Super Admin is authorized to delete Receiver Orders.');
      addToast(msg, 'error');
      return { success: false, message: msg };
    }

    try {
      const res = await fetch(`/api/pre-orders/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok && res.status !== 404 && data.success === false) {
        addToast(data.message || tr('Gagal menghapus Pesanan Masuk: Akses ditolak.', 'Failed to delete Receiver Order: Access denied.'), 'error');
        await fetchPreOrders();
        return { success: false, message: data.message };
      }
      if (res.ok) {
        await Promise.allSettled([
          fetchSuratJalan(),
          fetchRekapan(),
          fetchBkk(),
          fetchInvoices(),
        ]);
      }
    } catch (err) {
      console.warn('Backend delete pre-order failed, updated in localStorage:', err);
    }

    setPreOrders((prev) => {
      const updated = prev.filter((p) => p.id !== id && String(p.id) !== String(id) && p.nomorRO !== id);
      try {
        localStorage.setItem(STORAGE_KEYS.preOrders, JSON.stringify(updated));
      } catch (e) { }
      return updated;
    });

    try {
      const ch = new BroadcastChannel('ptbas_sync_channel');
      ch.postMessage({ type: 'SYNC_PREORDERS', action: 'delete', id });
      ch.close();
    } catch (e) { }

    addToast(tr('Data Pesanan Masuk berhasil dihapus.', 'Receiver Order deleted.'), 'info');
    return { success: true };
  };

  // Surat Jalan / Good Issue Actions
  const createSuratJalan = async (sjData) => {
    // Strict enforcement: Validate RO exists and is APPROVED
    const targetPo = preOrders.find(
      (po) =>
        (sjData.preOrderId && String(po.id) === String(sjData.preOrderId)) ||
        (po.nomorPo && sjData.poNumber && po.nomorPo === sjData.poNumber) ||
        (sjData.poNumber && String(po.id) === String(sjData.poNumber)) ||
        (po.nomorRO && (po.nomorRO === sjData.nomorRO || po.nomorRO === sjData.nomorRo))
    );

    if (!targetPo) {
      addToast(tr('Surat Jalan ditolak: Referensi Pesanan Masuk yang valid tidak ditemukan!', 'Good Issue rejected: Valid Receiver Order reference not found!'), 'error');
      throw new Error(tr('Pesanan Masuk tidak ditemukan', 'Receiver Order not found'));
    }

    if (!['APPROVED', 'SELESAI', 'SELESAI_KIRIM', 'COMPLETED'].includes(String(targetPo.status || '').toUpperCase())) {
      addToast(
        tr(
          `Surat Jalan ditolak: Pesanan Masuk berstatus ${targetPo.status} (wajib disetujui oleh Super Admin)!`,
          `Good Issue rejected: Receiver Order status is ${targetPo.status} (must be approved by Super Admin)!`
        ),
        'error'
      );
      throw new Error(tr('Pesanan Masuk belum disetujui', 'Receiver Order not yet approved'));
    }

    const nextId = (suratJalanList.length > 0 ? Math.max(...suratJalanList.map((s) => Number(s.id) || 0)) : 0) + 1;
    const sjId = sjData.id ? Number(sjData.id) : nextId;

    const calc = calculateKubikasi(
      sjData.panjangCm,
      sjData.lebarCm,
      sjData.tinggiCm,
      sjData.koreksiTinggiCm || 0
    );

    const wibToday = getWibDateString();
    const tglDibuat = sjData.tanggalDibuat || wibToday;
    const tglJadwal = sjData.tanggalJadwal || tglDibuat;

    const allRos = [...preOrders, ...suratJalanList, ...rekapanList];
    const finalNomorRo = targetPo.nomorRO || sjData.nomorRO || sjData.nomorRo || generateNomorRO(sjData.customer, allRos, new Date(), customers);

    const allPos = [
      ...preOrders.map((p) => p.nomorPo || p.nomorPoCustomer),
      ...suratJalanList.map((s) => s.poNumber),
      ...rekapanList.map((r) => r.poNumber),
      ...invoiceList.map((i) => i.poNumber),
    ];

    const isNumericOrDraft = (str) => {
      if (!str) return true;
      const s = String(str).trim();
      return (
        s === '' ||
        s === 'MENUNGGU SURAT JALAN PERTAMA' ||
        s.startsWith('PO-DRAFT-') ||
        s.startsWith('RO-') ||
        s === finalNomorRo ||
        /^\d{10,}$/.test(s)
      );
    };

    let assignedPoNum = null;
    if (sjData.poNumber && String(sjData.poNumber).trim() !== '' && !isNumericOrDraft(sjData.poNumber) && String(sjData.poNumber) !== String(targetPo.id)) {
      assignedPoNum = String(sjData.poNumber).trim().slice(0, 50);
    } else if (targetPo.nomorPo && !isNumericOrDraft(targetPo.nomorPo)) {
      assignedPoNum = String(targetPo.nomorPo).trim().slice(0, 50);
    } else if (sjData.autoGeneratePo) {
      assignedPoNum = generatePoNumber(sjData.customer, allPos, new Date(), customers);
    }

    const newSj = {
      ...sjData,
      id: sjId,
      poNumber: assignedPoNum,
      nomorPoCustomer: assignedPoNum,
      nomorRO: finalNomorRo,
      preOrderId: targetPo.id,
      tanggal: tglDibuat,
      tanggalDibuat: tglDibuat,
      tanggalJadwal: tglJadwal,
      tanggalGi: sjData.tanggalGi || tglJadwal,
      volumeAkhir: calc.volumeAkhir,
      statusRekap: 'DIREKAP',
    };

    // Persist to backend SQLite first so 409 (LOCKED scheduled prompt) or 400 never leaves phantom SJ rows
    const res = await fetch('/api/surat-jalan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(newSj),
    });

    if (res.status === 409) {
      const conflictData = await res.json().catch(() => ({}));
      return { requiresUnlock: true, conflictData };
    }

    const resJson = await res.json().catch(() => ({}));
    if (!res.ok || resJson?.success === false) {
      const errMsg = resJson?.message || tr('Gagal menyimpan Surat Jalan ke database.', 'Failed to save Good Issue to database.');
      addToast(errMsg, 'error');
      throw new Error(errMsg);
    }

    const savedSj = resJson?.data || newSj;
    if (resJson?.jurnal) {
      setRekapanList((prev) => {
        const exists = prev.some((r) => r.id === resJson.jurnal.id || (r.nomorRO === resJson.jurnal.nomorRO && r.tanggal === resJson.jurnal.tanggal));
        const updated = exists
          ? prev.map((r) => (r.id === resJson.jurnal.id ? resJson.jurnal : r))
          : [resJson.jurnal, ...prev];
        try {
          localStorage.setItem(STORAGE_KEYS.rekapan, JSON.stringify(updated));
        } catch (e) { }
        return updated;
      });
    }

    await fetchSuratJalan();
    await fetchPreOrders();
    await fetchRekapan();

    try {
      const ch = new BroadcastChannel('ptbas_sync_channel');
      ch.postMessage({ type: 'SYNC_SURAT_JALAN', action: 'create', id: savedSj.id });
      ch.postMessage({ type: 'SYNC_REKAPAN', action: 'create', id: savedSj.id });
      ch.close();
    } catch (e) { }

    const isRelocked = resJson?.jurnal?.statusLock === 'LOCKED';
    addToast(
      isRelocked
        ? tr(
          `Surat Jalan Terjadwal #${savedSj.id} berhasil disimpan (${calc.volumeAkhir} m³) & Jurnal dikunci kembali.`,
          `Scheduled Good Issue #${savedSj.id} saved (${calc.volumeAkhir} m³) & Journal re-locked.`
        )
        : tr(
          `Surat Jalan #${savedSj.id} berhasil disimpan (${calc.volumeAkhir} m³) & ditautkan ke Jurnal tanggal ${savedSj.tanggalDibuat || tglDibuat} (TERBUKA).`,
          `Good Issue #${savedSj.id} saved (${calc.volumeAkhir} m³) & linked to Journal dated ${savedSj.tanggalDibuat || tglDibuat} (OPEN).`
        ),
      'success'
    );
    return { success: true, data: savedSj };
  };

  const updateSuratJalanNota = async (id, nomorNota) => {
    try {
      const res = await fetch(`/api/surat-jalan/${encodeURIComponent(id)}/nota`, {
        method: 'PATCH',
        headers: getAuthHeaders(),
        body: JSON.stringify({ nomorNota }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        const msg = data.message || tr('Gagal memperbarui No. Nota Timbangan.', 'Failed to update Weighbridge Ticket No.');
        addToast(msg, 'error');
        return { success: false, message: msg };
      }
      const updatedSj = data.suratJalan || data.data;
      await Promise.allSettled([fetchSuratJalan(), fetchRekapan()]);
      addToast(
        updatedSj?.nomorNota
          ? tr(`No. Nota Timbangan berhasil disimpan: ${updatedSj.nomorNota}`, `Weighbridge Ticket No. saved: ${updatedSj.nomorNota}`)
          : tr('No. Nota Timbangan berhasil dikosongkan.', 'Weighbridge Ticket No. cleared.'),
        'success'
      );
      return { success: true, data: updatedSj };
    } catch (err) {
      const msg = err?.message || tr('Gagal memperbarui No. Nota Timbangan.', 'Failed to update Weighbridge Ticket No.');
      addToast(msg, 'error');
      return { success: false, message: msg };
    }
  };

  // BKK Cash Out Actions
  const createBkk = async (bkkData) => {
    const user = getAuthUser();
    const createdBy = user?.name || user?.email || 'Admin';
    const id = bkkData.id || `BKK-${new Date().toISOString().slice(0, 7).replace('-', '')}-${String(Date.now()).slice(-4)}`;

    const newBkkPayload = {
      ...bkkData,
      id,
      kodeTransaksi: bkkData.kodeTransaksi || `TRX-${Date.now()}`,
      statusBayar: 'Belum Dibayar',
      status: 'MENUNGGU_APPROVAL',
      createdBy,
    };

    try {
      const res = await fetch('/api/bkk', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify(newBkkPayload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        const errorMsg = data.message || tr('Gagal mengajukan Bukti Kas Keluar ke server.', 'Failed to submit Cash Out to server.');
        addToast(errorMsg, 'error');
        return { success: false, message: errorMsg };
      }

      const normalized = normalizeBkkItem(
        data.bkk || {
          ...newBkkPayload,
          kodeTransaksi: data.kodeTransaksi || newBkkPayload.kodeTransaksi,
          status: 'MENUNGGU_APPROVAL',
        }
      );

      setBkkList((prev) => {
        const updated = [normalized, ...prev.filter((b) => b.id !== id && b.id !== normalized.id)];
        try {
          localStorage.setItem(STORAGE_KEYS.bkk, JSON.stringify(updated));
        } catch (e) { }
        return updated;
      });

      try {
        const ch = new BroadcastChannel('ptbas_sync_channel');
        ch.postMessage({ type: 'SYNC_BKK' });
        if (data.invoice) {
          ch.postMessage({ type: 'SYNC_INVOICES' });
        }
        ch.close();
      } catch (e) { }

      await Promise.allSettled([fetchBkk(), fetchInvoices()]);
      const autoInvMsg = data.invoice?.nomorInvoice
        ? tr(` & Faktur ${data.invoice.nomorInvoice} otomatis dibuat`, ` & Invoice ${data.invoice.nomorInvoice} auto-created`)
        : '';
      addToast(
        data.message ||
        tr(
          `Bukti Kas Keluar ${normalized.kodeTransaksi} berhasil diajukan${autoInvMsg}! (Status: Menunggu Persetujuan)`,
          `Cash Out ${normalized.kodeTransaksi} submitted${autoInvMsg}! (Status: Pending Approval)`
        ),
        'success'
      );
      return { success: true, data: normalized, invoice: data.invoice || null };
    } catch (err) {
      const msg = err.message || tr('Koneksi ke server gagal saat membuat Bukti Kas Keluar.', 'Backend connection failed while creating Cash Out.');
      addToast(msg, 'error');
      return { success: false, message: msg };
    }
  };

  const approveBkk = async (bkkId, approverName = 'David Rusiah (Direktur)') => {
    const user = getAuthUser();
    if (!isUserSuperAdmin(user)) {
      const msg = tr('Akses ditolak: Hanya Super Admin yang diizinkan untuk menyetujui Bukti Kas Keluar.', 'Access denied: Only Super Admin is authorized to approve Cash Out.');
      addToast(msg, 'error');
      return { success: false, message: msg };
    }

    try {
      const res = await fetch(`/api/bkk/${encodeURIComponent(bkkId)}/approve`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ approver: approverName }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        addToast(data.message || tr('Gagal menyetujui Bukti Kas Keluar.', 'Failed to approve Cash Out.'), 'error');
        return { success: false, message: data.message };
      }

      const now = new Date().toISOString();
      setBkkList((prev) => {
        const updated = prev.map((item) =>
          item.id === bkkId
            ? {
              ...item,
              status: 'APPROVED',
              approvedBy: approverName,
              approvedAt: now,
              rejectionReason: null,
            }
            : item
        );
        try {
          localStorage.setItem(STORAGE_KEYS.bkk, JSON.stringify(updated));
        } catch (e) { }
        return updated;
      });

      try {
        const ch = new BroadcastChannel('ptbas_sync_channel');
        ch.postMessage({ type: 'SYNC_BKK' });
        ch.close();
      } catch (e) { }

      await fetchBkk();
      addToast(data.message || tr('Bukti Kas Keluar resmi disetujui & difinalisasi oleh Super Admin!', 'Cash Out officially approved & finalized by Super Admin!'), 'success');
      return { success: true, data: data.data };
    } catch (err) {
      console.warn('Approve BKK error:', err);
      addToast(err.message || tr('Gagal menyetujui Bukti Kas Keluar.', 'Failed to approve Cash Out.'), 'error');
      return { success: false, message: err.message };
    }
  };

  const rejectBkk = async (bkkId, reason = tr('Ditolak oleh Super Admin', 'Rejected by Super Admin'), rejecterName = 'David Rusiah (Direktur)') => {
    const user = getAuthUser();
    if (!isUserSuperAdmin(user)) {
      const msg = tr('Akses ditolak: Hanya Super Admin yang diizinkan untuk menolak Bukti Kas Keluar.', 'Access denied: Only Super Admin is authorized to reject Cash Out.');
      addToast(msg, 'error');
      return { success: false, message: msg };
    }

    try {
      const res = await fetch(`/api/bkk/${encodeURIComponent(bkkId)}/reject`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ reason, approver: rejecterName }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        addToast(data.message || tr('Gagal menolak Bukti Kas Keluar.', 'Failed to reject Cash Out.'), 'error');
        return { success: false, message: data.message };
      }

      const now = new Date().toISOString();
      setBkkList((prev) => {
        const updated = prev.map((item) =>
          item.id === bkkId
            ? {
              ...item,
              status: 'REJECTED',
              rejectionReason: reason,
              approvedBy: rejecterName,
              approvedAt: now,
            }
            : item
        );
        try {
          localStorage.setItem(STORAGE_KEYS.bkk, JSON.stringify(updated));
        } catch (e) { }
        return updated;
      });

      try {
        const ch = new BroadcastChannel('ptbas_sync_channel');
        ch.postMessage({ type: 'SYNC_BKK' });
        ch.close();
      } catch (e) { }

      await fetchBkk();
      addToast(data.message || tr('Bukti Kas Keluar telah ditolak.', 'Cash Out rejected.'), 'info');
      return { success: true, data: data.data };
    } catch (err) {
      console.warn('Reject BKK error:', err);
      addToast(err.message || tr('Gagal menolak Bukti Kas Keluar.', 'Failed to reject Cash Out.'), 'error');
      return { success: false, message: err.message };
    }
  };

  const markBkkPaid = async (bkkIds, paymentDetails) => {
    // Client-side verification: Only APPROVED / PENDING_VERIFICATION BKK can be settled
    const unapprovedItems = bkkList.filter((b) => {
      const s = String(b.status || '').toLowerCase();
      return bkkIds.includes(b.id) && s !== 'approved' && s !== 'pending_verification';
    });
    if (unapprovedItems.length > 0) {
      addToast(
        tr(
          `Akses ditolak: Terdapat ${unapprovedItems.length} Bukti Kas Keluar yang belum disetujui oleh Super Admin. Status harus Disetujui sebelum dapat dicairkan/dibayar.`,
          `Access denied: ${unapprovedItems.length} Cash Out item(s) have not been approved by Super Admin. Cash Out must be Approved before disbursement/payment.`
        ),
        'error'
      );
      return { success: false, message: tr('Bukti Kas Keluar belum disetujui Super Admin', 'Cash Out not yet approved by Super Admin') };
    }

    const tgl = paymentDetails?.tanggalBayar || new Date().toISOString().split('T')[0];
    const rek = paymentDetails?.rekeningSumber || 'BCA - 0188920199 a/n PT Bintang Andalan Semesta';

    setBkkList((prev) => {
      const updated = prev.map((item) => {
        if (bkkIds.includes(item.id)) {
          return {
            ...item,
            statusBayar: 'Lunas',
            tanggalBayar: tgl,
            rekeningSumber: rek,
          };
        }
        return item;
      });
      try {
        localStorage.setItem(STORAGE_KEYS.bkk, JSON.stringify(updated));
      } catch (e) { }
      return updated;
    });

    try {
      const res = await fetch('/api/bkk/pay', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          ids: bkkIds,
          tanggalBayar: tgl,
          rekeningSumber: rek,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        addToast(data.message || tr('Gagal mencatat pelunasan Bukti Kas Keluar.', 'Failed to record Cash Out payment.'), 'error');
        await fetchBkk();
        return;
      }
      const ch = new BroadcastChannel('ptbas_sync_channel');
      ch.postMessage({ type: 'SYNC_BKK' });
      ch.close();
      await fetchBkk();
    } catch (e) { }
    addToast(tr(`${bkkIds.length} Bukti Kas Keluar berhasil dicatat LUNAS! Hutang pemasok diperbarui.`, `${bkkIds.length} Cash Out marked PAID! Supplier payable updated.`), 'success');
  };

  // Fetch available orders for BKK (Live from backend database)
  const fetchAvailableOrdersForBkk = useCallback(async () => {
    try {
      const res = await fetch('/api/bkk/available-orders', { headers: getAuthHeaders() });
      if (res.ok) {
        const json = await res.json();
        return json.data || [];
      }
    } catch (e) {
      console.error('Error fetching available orders for BKK:', e);
    }
    return [];
  }, []);

  // Fetch BKK print data (Live from backend database with grouped GI by date)
  const fetchBkkPrintData = useCallback(async (bkkId) => {
    try {
      const res = await fetch(`/api/bkk/${encodeURIComponent(bkkId)}/print-data`, { headers: getAuthHeaders() });
      if (res.ok) {
        const json = await res.json();
        const base = json.data || json.bkk || null;
        if (!base) return null;
        return {
          ...base,
          transactions: json.transactions || base.transactions || [],
        };
      }
    } catch (e) {
      console.error('Error fetching BKK print data:', e);
    }
    return null;
  }, []);

  // Record BKK print event in audit trail
  const recordBkkPrint = useCallback(async (bkkId) => {
    try {
      await fetch(`/api/bkk/${encodeURIComponent(bkkId)}/record-print`, {
        method: 'POST',
        headers: getAuthHeaders(),
      });
    } catch (e) {
      console.warn('Failed to record print audit:', e);
    }
  }, []);

  // Upload signed document for BKK
  const uploadBkkDocument = useCallback(async (bkkId, docPayload) => {
    try {
      const res = await fetch(`/api/bkk/${encodeURIComponent(bkkId)}/documents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify(docPayload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        addToast(data.message || tr('Gagal mengunggah berkas dokumen.', 'Failed to upload document file.'), 'error');
        return { success: false, message: data.message };
      }
      await fetchBkk();
      try {
        const ch = new BroadcastChannel('ptbas_sync_channel');
        ch.postMessage({ type: 'SYNC_BKK' });
        ch.close();
      } catch (e) { }
      addToast(data.message || tr('Dokumen fisik berhasil diunggah.', 'Physical document uploaded successfully.'), 'success');
      return { success: true, data: data.data, document: data.data };
    } catch (err) {
      console.error('Upload document error:', err);
      addToast(err.message || tr('Gagal mengunggah dokumen.', 'Failed to upload document.'), 'error');
      return { success: false, message: err.message };
    }
  }, [fetchBkk, tr]);

  // Submit signed document for Superadmin verification
  const submitBkkDocumentForVerification = async (bkkId) => {
    try {
      const res = await fetch(`/api/bkk/${encodeURIComponent(bkkId)}/submit-verification`, {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        addToast(data.message || tr('Gagal mengajukan verifikasi dokumen.', 'Failed to submit document verification.'), 'error');
        return { success: false, message: data.message };
      }
      await fetchBkk();
      addToast(data.message || tr('Dokumen berhasil diajukan untuk verifikasi Superadmin!', 'Document submitted for Super Admin verification!'), 'success');
      return { success: true, data: data.data };
    } catch (err) {
      console.error('Submit verification error:', err);
      addToast(err.message || tr('Gagal mengajukan verifikasi.', 'Failed to submit verification.'), 'error');
      return { success: false, message: err.message };
    }
  };

  // Superadmin approves signed document verification and finalizes as PAID (LUNAS)
  const approveBkkVerification = useCallback(async (bkkId, payload = {}) => {
    const user = getAuthUser();
    const isSA = user ? isUserSuperAdmin(user) : true;
    if (!isSA) {
      addToast(tr('Akses ditolak: Hanya Super Admin yang berwenang memverifikasi dokumen fisik Bukti Kas Keluar.', 'Access denied: Only Super Admin is authorized to verify physical Cash Out documents.'), 'error');
      return { success: false, message: tr('Akses ditolak: Hanya Super Admin yang berwenang.', 'Access denied: Only Super Admin is authorized.') };
    }

    const bodyPayload = typeof payload === 'string'
      ? { verifier: payload }
      : (payload && typeof payload === 'object' ? { ...payload } : {});

    if (!bodyPayload.verifier) {
      bodyPayload.verifier = `${user?.name || user?.nama || 'David Rusiah'} (Super Admin / Direktur)`;
    }

    try {
      const res = await fetch(`/api/bkk/${encodeURIComponent(bkkId)}/verify-approve`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify(bodyPayload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        addToast(data.message || tr('Gagal memverifikasi dokumen Bukti Kas Keluar.', 'Failed to verify Cash Out document.'), 'error');
        return { success: false, message: data.message };
      }

      // Optimistic update of local state
      const nowIso = new Date().toISOString();
      const settlementDate = bodyPayload.tanggalBayar || nowIso.split('T')[0];
      setBkkList((prev) => {
        const updated = prev.map((item) =>
          item.id === bkkId
            ? {
              ...item,
              status: 'paid',
              statusBayar: 'Lunas',
              tanggalBayar: settlementDate,
              verifiedBy: bodyPayload.verifier,
              verifiedAt: nowIso,
              latestDocument: item.latestDocument
                ? { ...item.latestDocument, status: 'VERIFIED', verifiedBy: bodyPayload.verifier, verifiedAt: nowIso }
                : item.latestDocument,
            }
            : item
        );
        try {
          localStorage.setItem(STORAGE_KEYS.bkk, JSON.stringify(updated));
        } catch (e) { }
        return updated;
      });

      try {
        const ch = new BroadcastChannel('ptbas_sync_channel');
        ch.postMessage({ type: 'SYNC_BKK' });
        ch.close();
      } catch (e) { }

      await fetchBkk();
      addToast(data.message || tr('Dokumen Bukti Kas Keluar resmi diverifikasi & transaksi difinalisasi LUNAS!', 'Cash Out document verified & transaction finalized as PAID!'), 'success');
      return { success: true, data: data.data };
    } catch (err) {
      console.error('Approve verification error:', err);
      addToast(err.message || tr('Gagal memverifikasi dokumen.', 'Failed to verify document.'), 'error');
      return { success: false, message: err.message };
    }
  }, [fetchBkk, addToast, tr]);

  // Superadmin rejects signed document verification and requests revision
  const rejectBkkVerification = useCallback(async (bkkId, payload, verifierArg) => {
    const user = getAuthUser();
    if (!isUserSuperAdmin(user)) {
      addToast(tr('Akses ditolak: Hanya Super Admin yang berwenang menolak verifikasi dokumen Bukti Kas Keluar.', 'Access denied: Only Super Admin is authorized to reject Cash Out document verification.'), 'error');
      return { success: false, message: tr('Akses ditolak: Hanya Super Admin yang berwenang.', 'Access denied: Only Super Admin is authorized.') };
    }

    let reason = '';
    let verifier = verifierArg || `${user?.name || user?.nama || 'David Rusiah'} (Super Admin / Direktur)`;
    if (typeof payload === 'string') {
      reason = payload;
    } else if (payload && typeof payload === 'object') {
      reason = payload.reason || payload.alasan || '';
      if (payload.verifier) verifier = payload.verifier;
    }

    if (!reason || !reason.trim()) {
      addToast(tr('Alasan penolakan / revisi dokumen wajib diisi.', 'Document rejection / revision reason is required.'), 'error');
      return { success: false, message: tr('Alasan penolakan wajib diisi', 'Rejection reason is required') };
    }

    try {
      const res = await fetch(`/api/bkk/${encodeURIComponent(bkkId)}/verify-reject`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ reason: reason.trim(), verifier }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        addToast(data.message || tr('Gagal menolak verifikasi dokumen.', 'Failed to reject document verification.'), 'error');
        return { success: false, message: data.message };
      }

      // Optimistic update of local state
      const nowIso = new Date().toISOString();
      setBkkList((prev) => {
        const updated = prev.map((item) =>
          item.id === bkkId
            ? {
              ...item,
              status: 'revision_required',
              rejectionReason: reason.trim(),
              latestDocument: item.latestDocument
                ? { ...item.latestDocument, status: 'REJECTED', rejectionReason: reason.trim() }
                : item.latestDocument,
            }
            : item
        );
        try {
          localStorage.setItem(STORAGE_KEYS.bkk, JSON.stringify(updated));
        } catch (e) { }
        return updated;
      });

      try {
        const ch = new BroadcastChannel('ptbas_sync_channel');
        ch.postMessage({ type: 'SYNC_BKK' });
        ch.close();
      } catch (e) { }

      await fetchBkk();
      addToast(data.message || tr('Verifikasi dokumen ditolak dan permintaan revisi diteruskan ke Admin.', 'Document verification rejected and revision request forwarded to Admin.'), 'info');
      return { success: true, data: data.data };
    } catch (err) {
      console.error('Reject verification error:', err);
      addToast(err.message || tr('Gagal menolak verifikasi.', 'Failed to reject verification.'), 'error');
      return { success: false, message: err.message };
    }
  }, [fetchBkk, addToast, tr]);

  // Execute sequential Cashout validation commands (1. Journal Program, 2. Financial Management Program)
  const runBkkValidationUpload = useCallback(
    async (bkkId, endpoint, fallbackError, body = null) => {
      try {
        const hasBody = body && Object.keys(body).length > 0;
        const res = await fetch(`/api/bkk/${encodeURIComponent(bkkId)}/${endpoint}`, {
          method: 'POST',
          headers: hasBody
            ? { ...getAuthHeaders(), 'Content-Type': 'application/json' }
            : getAuthHeaders(),
          ...(hasBody ? { body: JSON.stringify(body) } : {}),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json?.error || json?.message || fallbackError);
        }
        const updatedBkk = normalizeBkkItem(json.bkk || json.data);
        if (updatedBkk?.id) {
          setBkkList((prev) => {
            const updated = prev.map((item) => (item.id === updatedBkk.id ? updatedBkk : item));
            try {
              localStorage.setItem(STORAGE_KEYS.bkk, JSON.stringify(updated));
            } catch (e) {}
            return updated;
          });
        }
        try {
          const ch = new BroadcastChannel('pt_bas_sync_channel');
          ch.postMessage({ type: 'SYNC_BKK' });
          ch.close();
        } catch (e) {}
        await fetchBkk();
        return { success: true, data: updatedBkk, message: json.message };
      } catch (err) {
        addToast(err.message || fallbackError, 'error');
        return { success: false, message: err.message || fallbackError };
      }
    },
    [fetchBkk, addToast]
  );

  const uploadBkkToJournal = useCallback(
    (bkkId) =>
      runBkkValidationUpload(
        bkkId,
        'upload-journal',
        tr('Gagal mengupload Cashout ke Program Jurnal.', 'Failed to upload Cashout to Journal Program.')
      ),
    [runBkkValidationUpload, tr]
  );

  const uploadBkkToFinance = useCallback(
    (bkkId) =>
      runBkkValidationUpload(
        bkkId,
        'upload-finance',
        tr(
          'Gagal mengupload Cashout ke Program Manajemen Keuangan.',
          'Failed to upload Cashout to Financial Management Program.'
        )
      ),
    [runBkkValidationUpload, tr]
  );

  const requestBkkFinanceApproval = useCallback(
    (bkkId, options = null) =>
      runBkkValidationUpload(
        bkkId,
        'request-finance-approval',
        tr(
          'Gagal mengirim permintaan persetujuan ke Program Manajemen Keuangan.',
          'Failed to send approval request to Financial Management Program.'
        ),
        options?.periode ? { periode: options.periode } : null
      ),
    [runBkkValidationUpload, tr]
  );

  const runBkkPatch = useCallback(
    async (bkkId, suffix, body, fallbackError) => {
      try {
        const res = await fetch(`/api/bkk/${encodeURIComponent(bkkId)}/${suffix}`, {
          method: 'PATCH',
          headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
          body: JSON.stringify(body || {}),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json?.error || json?.message || fallbackError);
        }
        const updatedBkk = normalizeBkkItem(json.bkk || json.data);
        if (updatedBkk?.id) {
          setBkkList((prev) => {
            const updated = prev.map((item) => (item.id === updatedBkk.id ? updatedBkk : item));
            try {
              localStorage.setItem(STORAGE_KEYS.bkk, JSON.stringify(updated));
            } catch (e) {}
            return updated;
          });
        }
        try {
          const ch = new BroadcastChannel('pt_bas_sync_channel');
          ch.postMessage({ type: 'SYNC_BKK' });
          ch.close();
        } catch (e) {}
        await fetchBkk();
        return { success: true, data: updatedBkk, message: json.message };
      } catch (err) {
        addToast(err.message || fallbackError, 'error');
        return { success: false, message: err.message || fallbackError };
      }
    },
    [fetchBkk, addToast]
  );

  const updateBkkSupplier = useCallback(
    (bkkId, supplierId) =>
      runBkkPatch(
        bkkId,
        'supplier',
        { supplierId },
        tr('Gagal memperbarui supplier BKK.', 'Failed to update BKK supplier.')
      ),
    [runBkkPatch, tr]
  );

  const updateBkkAdjustments = useCallback(
    (bkkId, adjustments) =>
      runBkkPatch(
        bkkId,
        'adjustments',
        { adjustments },
        tr('Gagal memperbarui penyesuaian BKK.', 'Failed to update BKK adjustments.')
      ),
    [runBkkPatch, tr]
  );

  const updateBkkBookkeeping = useCallback(
    (bkkId, payload) =>
      runBkkPatch(
        bkkId,
        'bookkeeping',
        payload,
        tr('Gagal memperbarui pembukuan BKK.', 'Failed to update BKK bookkeeping.')
      ),
    [runBkkPatch, tr]
  );

  // Fetch document history & versions for a BKK
  const fetchBkkDocuments = useCallback(async (bkkId) => {
    try {
      const res = await fetch(`/api/bkk/${encodeURIComponent(bkkId)}/documents`, { headers: getAuthHeaders() });
      if (res.ok) {
        const json = await res.json();
        return Array.isArray(json) ? json : (json?.data || []);
      }
    } catch (e) {
      console.error('Error fetching BKK documents:', e);
    }
    return [];
  }, []);

  // Fetch immutable audit trail for a BKK
  const fetchBkkAuditTrail = useCallback(async (bkkId) => {
    try {
      const res = await fetch(`/api/bkk/${encodeURIComponent(bkkId)}/audit-trail`, { headers: getAuthHeaders() });
      if (res.ok) {
        const json = await res.json();
        return Array.isArray(json) ? json : (json?.data || []);
      }
    } catch (e) {
      console.error('Error fetching BKK audit trail:', e);
    }
    return [];
  }, []);

  const deleteBkk = async (bkkId) => {
    const user = getAuthUser();
    if (!isUserSuperAdmin(user)) {
      const msg = tr('Akses ditolak: Hanya Super Admin yang diizinkan untuk menghapus Bukti Kas Keluar.', 'Access denied: Only Super Admin is authorized to delete Cash Out.');
      addToast(msg, 'error');
      return { success: false, message: msg };
    }

    try {
      const res = await fetch(`/api/bkk/${encodeURIComponent(bkkId)}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        addToast(data.message || tr('Gagal menghapus Bukti Kas Keluar: Akses ditolak.', 'Failed to delete Cash Out: Access denied.'), 'error');
        await fetchBkk();
        return { success: false, message: data.message };
      }
    } catch (err) {
      console.warn('Backend delete BKK failed:', err);
      addToast('Gagal menghapus BKK: koneksi ke server bermasalah.', 'error');
      return { success: false, message: err?.message || 'Network error' };
    }

    setBkkList((prev) => {
      const updated = prev.filter((item) => item.id !== bkkId);
      try {
        localStorage.setItem(STORAGE_KEYS.bkk, JSON.stringify(updated));
      } catch (e) { }
      return updated;
    });

    try {
      const ch = new BroadcastChannel('ptbas_sync_channel');
      ch.postMessage({ type: 'SYNC_BKK' });
      ch.postMessage({ type: 'SYNC_INVOICES' });
      ch.close();
    } catch (e) { }

    await fetchInvoices();
    addToast(tr('Bukti Kas Keluar berhasil dihapus', 'Cash Out deleted successfully'), 'info');
    return { success: true };
  };

  // ------------------------------------------
  // INVOICE HELPERS & WORKFLOW ACTIONS
  // ------------------------------------------
  const fetchAvailableOrdersForInvoice = useCallback(async () => {
    try {
      const res = await fetch('/api/invoices/available-orders', { headers: getAuthHeaders() });
      if (res.ok) {
        const json = await res.json();
        const rawOrders = json.data || [];
        // Normalize field names so the UI can consistently use customerName / hargaSatuan
        const normalized = rawOrders.map((o) => ({
          ...o,
          customerName: o.customerName || o.defaultCustomerName || o.customer || '-',
          customerAddress: o.customerAddress || o.defaultCustomerAddress || '',
          customerNpwp: o.customerNpwp || o.defaultCustomerNpwp || '',
          hargaSatuan: Number(o.hargaSatuan || o.hargaJual || 0),
          totalVolume: Number(o.totalVolume || 0),
        }));
        return { success: true, data: normalized };
      }
    } catch (err) {
      console.error('Failed to fetch available orders for Invoice:', err);
    }
    return { success: false, data: [] };
  }, []);

  const createInvoice = async (invData) => {
    const user = getAuthUser();
    const createdBy = user?.name || user?.email || 'Admin';
    const id = invData.id || `INV-${new Date().toISOString().slice(0, 7).replace('-', '')}-${String(Date.now()).slice(-4)}`;

    const newInvPayload = {
      ...invData,
      id,
      // Ensure server-compatible field names for customer
      customer: invData.customer || invData.customerName || invData.perusahaan || '-',
      perusahaan: invData.perusahaan || invData.customerName || invData.customer || '-',
      // Map form tax fields to server-compatible names
      subtotalJasa: Number(invData.dpp || invData.subtotalJasa || 0),
      ppnNominal: Number(invData.ppn || invData.ppnNominal || 0),
      pphNominal: Number(invData.pph || invData.pphNominal || 0),
      npwp: invData.npwp || invData.customerNpwp || '',
      kodeTransaksi: invData.kodeTransaksi || invData.nomorInvoice || `INV-${Date.now()}`,
      statusBayar: 'Belum Dibayar',
      status: 'pending_approval',
      createdBy,
    };

    try {
      const res = await fetch('/api/invoices', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify(newInvPayload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        const errorMsg = data.message || tr('Gagal membuat Faktur di server.', 'Failed to create Invoice on server.');
        addToast(errorMsg, 'error');
        return { success: false, message: errorMsg };
      }

      const normalized = normalizeInvoiceItem({
        ...newInvPayload,
        kodeTransaksi: data.kodeTransaksi || newInvPayload.kodeTransaksi,
        status: 'pending_approval',
      });

      setInvoiceList((prev) => {
        const updated = [normalized, ...prev.filter((i) => i.id !== id)];
        try {
          localStorage.setItem(STORAGE_KEYS.invoices, JSON.stringify(updated));
        } catch (e) { }
        return updated;
      });

      try {
        const ch = new BroadcastChannel('ptbas_sync_channel');
        ch.postMessage({ type: 'SYNC_INVOICES' });
        ch.close();
      } catch (e) { }

      await fetchInvoices();
      addToast(
        data.message ||
        tr(
          `Faktur ${normalized.kodeTransaksi} berhasil diajukan! (Status: Menunggu Persetujuan)`,
          `Invoice ${normalized.kodeTransaksi} submitted! (Status: Pending Approval)`
        ),
        'success'
      );
      return { success: true, data: normalized };
    } catch (err) {
      const msg = err.message || tr('Koneksi ke server gagal saat membuat Faktur.', 'Backend connection failed while creating Invoice.');
      addToast(msg, 'error');
      return { success: false, message: msg };
    }
  };

  const approveInvoice = async (invoiceId, approverName = 'David Rusiah (Direktur)') => {
    const user = getAuthUser();
    if (!isUserSuperAdmin(user)) {
      const msg = tr('Akses ditolak: Hanya Super Admin yang diizinkan untuk menyetujui Faktur.', 'Access denied: Only Super Admin is authorized to approve Invoices.');
      addToast(msg, 'error');
      return { success: false, message: msg };
    }

    try {
      const res = await fetch(`/api/invoices/${encodeURIComponent(invoiceId)}/approve`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ approver: approverName }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        addToast(data.message || tr('Gagal menyetujui Faktur.', 'Failed to approve Invoice.'), 'error');
        return { success: false, message: data.message };
      }

      const now = new Date().toISOString();
      setInvoiceList((prev) => {
        const updated = prev.map((item) =>
          item.id === invoiceId
            ? {
              ...item,
              status: 'approved',
              approvedBy: approverName,
              approvedAt: now,
              rejectionReason: null,
            }
            : item
        );
        try {
          localStorage.setItem(STORAGE_KEYS.invoices, JSON.stringify(updated));
        } catch (e) { }
        return updated;
      });

      try {
        const ch = new BroadcastChannel('ptbas_sync_channel');
        ch.postMessage({ type: 'SYNC_INVOICES' });
        ch.close();
      } catch (e) { }

      await fetchInvoices();
      addToast(data.message || tr('Faktur resmi disetujui & siap cetak!', 'Invoice officially approved & ready to print!'), 'success');
      return { success: true, data: data.data };
    } catch (err) {
      console.warn('Approve Invoice error:', err);
      addToast(err.message || tr('Gagal menyetujui Faktur.', 'Failed to approve Invoice.'), 'error');
      return { success: false, message: err.message };
    }
  };

  const rejectInvoice = async (invoiceId, reason = tr('Ditolak oleh Super Admin', 'Rejected by Super Admin')) => {
    const user = getAuthUser();
    if (!isUserSuperAdmin(user)) {
      const msg = tr('Akses ditolak: Hanya Super Admin yang diizinkan untuk menolak Faktur.', 'Access denied: Only Super Admin is authorized to reject Invoices.');
      addToast(msg, 'error');
      return { success: false, message: msg };
    }

    try {
      const approver = user?.name || user?.email || 'David Rusiah (Super Admin)';
      const res = await fetch(`/api/invoices/${encodeURIComponent(invoiceId)}/reject`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ reason, approver }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        addToast(data.message || tr('Gagal menolak Faktur.', 'Failed to reject Invoice.'), 'error');
        return { success: false, message: data.message };
      }

      setInvoiceList((prev) => {
        const updated = prev.map((item) =>
          item.id === invoiceId
            ? {
              ...item,
              status: 'rejected',
              rejectionReason: reason,
            }
            : item
        );
        try {
          localStorage.setItem(STORAGE_KEYS.invoices, JSON.stringify(updated));
        } catch (e) { }
        return updated;
      });

      try {
        const ch = new BroadcastChannel('ptbas_sync_channel');
        ch.postMessage({ type: 'SYNC_INVOICES' });
        ch.close();
      } catch (e) { }

      await fetchInvoices();
      addToast(data.message || tr('Faktur telah ditolak oleh Super Admin.', 'Invoice rejected by Super Admin.'), 'info');
      return { success: true, data: data.data };
    } catch (err) {
      console.warn('Reject Invoice error:', err);
      addToast(err.message || tr('Gagal menolak Faktur.', 'Failed to reject Invoice.'), 'error');
      return { success: false, message: err.message };
    }
  };

  const fetchInvoicePrintData = useCallback(async (invoiceId) => {
    try {
      const res = await fetch(`/api/invoices/${encodeURIComponent(invoiceId)}/print-data`, { headers: getAuthHeaders() });
      if (res.ok) {
        const json = await res.json();
        return json.data || json.invoice || null;
      }
    } catch (err) {
      console.error('Error fetching Invoice print data:', err);
    }
    return null;
  }, []);

  const recordInvoicePrint = useCallback(async (invoiceId) => {
    try {
      const user = getAuthUser();
      await fetch(`/api/invoices/${encodeURIComponent(invoiceId)}/record-print`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ printer: user?.name || user?.email || 'Admin' }),
      });
      await fetchInvoices();
    } catch (err) {
      console.error('Error recording Invoice print:', err);
    }
  }, [fetchInvoices]);

  const uploadInvoiceDocument = async (invoiceId, docPayload) => {
    try {
      const res = await fetch(`/api/invoices/${encodeURIComponent(invoiceId)}/documents`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify(docPayload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        addToast(data.message || tr('Gagal mengunggah dokumen fisik Faktur.', 'Failed to upload physical Invoice document.'), 'error');
        return { success: false, message: data.message };
      }
      await fetchInvoices();
      try {
        const ch = new BroadcastChannel('ptbas_sync_channel');
        ch.postMessage({ type: 'SYNC_INVOICES' });
        ch.close();
      } catch (e) { }
      addToast(data.message || tr('Dokumen fisik berhasil diunggah.', 'Physical document uploaded successfully.'), 'success');
      return { success: true, data: data.data };
    } catch (err) {
      console.error('Upload Invoice document error:', err);
      addToast(err.message || tr('Gagal mengunggah berkas dokumen.', 'Failed to upload document file.'), 'error');
      return { success: false, message: err.message };
    }
  };

  const submitInvoiceDocumentForVerification = async (invoiceId) => {
    try {
      const res = await fetch(`/api/invoices/${encodeURIComponent(invoiceId)}/submit-verification`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        addToast(data.message || tr('Gagal mengajukan verifikasi dokumen Faktur.', 'Failed to submit Invoice document verification.'), 'error');
        return { success: false, message: data.message };
      }
      await fetchInvoices();
      addToast(data.message || tr('Dokumen berhasil diajukan untuk verifikasi Super Admin!', 'Document submitted for Super Admin verification!'), 'success');
      return { success: true, data: data.data };
    } catch (err) {
      console.error('Submit Invoice verification error:', err);
      addToast(err.message || tr('Gagal mengajukan verifikasi.', 'Failed to submit verification.'), 'error');
      return { success: false, message: err.message };
    }
  };

  const approveInvoiceVerification = useCallback(async (invoiceId, payload = {}) => {
    const user = getAuthUser();
    const isSA = user ? isUserSuperAdmin(user) : true;
    if (!isSA) {
      addToast(tr('Akses ditolak: Hanya Super Admin yang berwenang memverifikasi dokumen fisik Faktur.', 'Access denied: Only Super Admin is authorized to verify physical Invoice documents.'), 'error');
      return { success: false, message: tr('Akses ditolak: Hanya Super Admin yang berwenang.', 'Access denied: Only Super Admin is authorized.') };
    }

    const bodyPayload = typeof payload === 'string'
      ? { verifier: payload }
      : (payload && typeof payload === 'object' ? { ...payload } : {});

    if (!bodyPayload.verifier) {
      bodyPayload.verifier = `${user?.name || user?.nama || 'David Rusiah'} (Super Admin / Direktur)`;
    }

    try {
      const res = await fetch(`/api/invoices/${encodeURIComponent(invoiceId)}/verify-approve`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify(bodyPayload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        addToast(data.message || tr('Gagal memverifikasi dokumen Faktur.', 'Failed to verify Invoice document.'), 'error');
        return { success: false, message: data.message };
      }

      const nowIso = new Date().toISOString();
      const settlementDate = bodyPayload.tanggalBayar || nowIso.split('T')[0];
      setInvoiceList((prev) => {
        const updated = prev.map((item) =>
          item.id === invoiceId
            ? {
              ...item,
              status: 'paid',
              statusBayar: 'Lunas',
              tanggalBayar: settlementDate,
              verifiedBy: bodyPayload.verifier,
              verifiedAt: nowIso,
              latestDocument: item.latestDocument
                ? { ...item.latestDocument, status: 'VERIFIED', verifiedBy: bodyPayload.verifier, verifiedAt: nowIso }
                : item.latestDocument,
            }
            : item
        );
        try {
          localStorage.setItem(STORAGE_KEYS.invoices, JSON.stringify(updated));
        } catch (e) { }
        return updated;
      });

      try {
        const ch = new BroadcastChannel('ptbas_sync_channel');
        ch.postMessage({ type: 'SYNC_INVOICES' });
        ch.close();
      } catch (e) { }

      await fetchInvoices();
      addToast(data.message || tr('Dokumen Faktur resmi diverifikasi & status berubah menjadi LUNAS!', 'Invoice document verified & status updated to PAID!'), 'success');
      return { success: true, data: data.data };
    } catch (err) {
      console.error('Approve Invoice verification error:', err);
      addToast(err.message || tr('Gagal memverifikasi dokumen.', 'Failed to verify document.'), 'error');
      return { success: false, message: err.message };
    }
  }, [fetchInvoices, addToast, tr]);

  const rejectInvoiceVerification = useCallback(async (invoiceId, payload, verifierArg) => {
    const user = getAuthUser();
    if (!isUserSuperAdmin(user)) {
      addToast(tr('Akses ditolak: Hanya Super Admin yang berwenang menolak verifikasi dokumen Faktur.', 'Access denied: Only Super Admin is authorized to reject Invoice document verification.'), 'error');
      return { success: false, message: tr('Akses ditolak: Hanya Super Admin yang berwenang.', 'Access denied: Only Super Admin is authorized.') };
    }

    let reason = '';
    let verifier = verifierArg || `${user?.name || user?.nama || 'David Rusiah'} (Super Admin / Direktur)`;
    if (typeof payload === 'string') {
      reason = payload;
    } else if (payload && typeof payload === 'object') {
      reason = payload.reason || payload.alasan || '';
      if (payload.verifier) verifier = payload.verifier;
    }

    if (!reason || !reason.trim()) {
      addToast(tr('Alasan penolakan / revisi dokumen wajib diisi.', 'Document rejection / revision reason is required.'), 'error');
      return { success: false, message: tr('Alasan penolakan wajib diisi', 'Rejection reason is required') };
    }

    try {
      const res = await fetch(`/api/invoices/${encodeURIComponent(invoiceId)}/verify-reject`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ reason: reason.trim(), verifier }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        addToast(data.message || tr('Gagal menolak verifikasi dokumen Faktur.', 'Failed to reject Invoice document verification.'), 'error');
        return { success: false, message: data.message };
      }

      setInvoiceList((prev) => {
        const updated = prev.map((item) =>
          item.id === invoiceId
            ? {
              ...item,
              status: 'revision_required',
              rejectionReason: reason.trim(),
              latestDocument: item.latestDocument
                ? { ...item.latestDocument, status: 'REJECTED', rejectionReason: reason.trim() }
                : item.latestDocument,
            }
            : item
        );
        try {
          localStorage.setItem(STORAGE_KEYS.invoices, JSON.stringify(updated));
        } catch (e) { }
        return updated;
      });

      try {
        const ch = new BroadcastChannel('ptbas_sync_channel');
        ch.postMessage({ type: 'SYNC_INVOICES' });
        ch.close();
      } catch (e) { }

      await fetchInvoices();
      addToast(data.message || tr('Verifikasi dokumen ditolak dan permintaan revisi diteruskan ke Admin.', 'Document verification rejected and revision request forwarded to Admin.'), 'info');
      return { success: true, data: data.data };
    } catch (err) {
      console.error('Reject Invoice verification error:', err);
      addToast(err.message || tr('Gagal menolak verifikasi.', 'Failed to reject verification.'), 'error');
      return { success: false, message: err.message };
    }
  }, [fetchInvoices, addToast, tr]);

  const fetchInvoiceDocuments = useCallback(async (invoiceId) => {
    try {
      const res = await fetch(`/api/invoices/${encodeURIComponent(invoiceId)}/documents`, { headers: getAuthHeaders() });
      if (res.ok) {
        const json = await res.json();
        return Array.isArray(json) ? json : (json?.data || []);
      }
    } catch (e) {
      console.error('Error fetching Invoice documents:', e);
    }
    return [];
  }, []);

  const fetchInvoiceAuditTrail = useCallback(async (invoiceId) => {
    try {
      const res = await fetch(`/api/invoices/${encodeURIComponent(invoiceId)}/audit-trail`, { headers: getAuthHeaders() });
      if (res.ok) {
        const json = await res.json();
        return Array.isArray(json) ? json : (json?.data || []);
      }
    } catch (e) {
      console.error('Error fetching Invoice audit trail:', e);
    }
    return [];
  }, []);

  const runInvoiceValidationUpload = useCallback(
    async (invoiceId, actionSlug, fallbackError) => {
      try {
        const res = await fetch(`/api/invoices/${encodeURIComponent(invoiceId)}/${actionSlug}`, {
          method: 'POST',
          headers: getAuthHeaders(),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json?.error || json?.message || fallbackError);
        }
        const updatedInvoice = normalizeInvoiceItem(json.invoice || json.data);
        if (updatedInvoice?.id) {
          setInvoiceList((prev) => {
            const updated = prev.map((item) => (item.id === updatedInvoice.id ? updatedInvoice : item));
            try {
              localStorage.setItem(STORAGE_KEYS.invoices, JSON.stringify(updated));
            } catch (e) {}
            return updated;
          });
        }
        try {
          const ch = new BroadcastChannel('pt_bas_sync_channel');
          ch.postMessage({ type: 'SYNC_INVOICES' });
          ch.close();
        } catch (e) {}
        await fetchInvoices();
        return { success: true, data: updatedInvoice, message: json.message };
      } catch (err) {
        addToast(err.message || fallbackError, 'error');
        return { success: false, message: err.message || fallbackError };
      }
    },
    [fetchInvoices, addToast]
  );

  const uploadInvoiceToJournal = useCallback(
    (invoiceId) =>
      runInvoiceValidationUpload(
        invoiceId,
        'upload-journal',
        tr('Gagal mengupload Invoice ke Program Jurnal.', 'Failed to upload Invoice to Journal Program.')
      ),
    [runInvoiceValidationUpload, tr]
  );

  const uploadInvoiceToFinance = useCallback(
    (invoiceId) =>
      runInvoiceValidationUpload(
        invoiceId,
        'upload-finance',
        tr(
          'Gagal mengupload Invoice ke Program Manajemen Keuangan.',
          'Failed to upload Invoice to Financial Management Program.'
        )
      ),
    [runInvoiceValidationUpload, tr]
  );

  const markInvoicePaid = async (invIds, paymentDetails) => {
    const tgl = paymentDetails?.tanggalBayar || new Date().toISOString().split('T')[0];
    setInvoiceList((prev) => {
      const updated = prev.map((item) =>
        invIds.includes(item.id) ? { ...item, statusBayar: 'Lunas', tanggalBayar: tgl } : item
      );
      try {
        localStorage.setItem(STORAGE_KEYS.invoices, JSON.stringify(updated));
      } catch (e) { }
      return updated;
    });

    try {
      await fetch('/api/invoices/pay', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: invIds, tanggalBayar: tgl }),
      });
      const ch = new BroadcastChannel('ptbas_sync_channel');
      ch.postMessage({ type: 'SYNC_INVOICES' });
      ch.close();
      await fetchInvoices();
    } catch (e) { }

    addToast(tr(`${invIds.length} Faktur berhasil dicatat LUNAS!`, `${invIds.length} Invoice(s) marked PAID!`), 'success');
  };

  const deleteInvoice = async (invId) => {
    const user = getAuthUser();
    if (!isUserSuperAdmin(user)) {
      const msg = tr('Akses ditolak: Hanya Super Admin yang diizinkan untuk menghapus Faktur.', 'Access denied: Only Super Admin is authorized to delete Invoices.');
      addToast(msg, 'error');
      return { success: false, message: msg };
    }

    try {
      const res = await fetch(`/api/invoices/${encodeURIComponent(invId)}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        addToast(data.message || tr('Gagal menghapus Faktur: Akses ditolak.', 'Failed to delete Invoice: Access denied.'), 'error');
        await fetchInvoices();
        return { success: false, message: data.message };
      }
    } catch (err) {
      console.warn('Backend delete invoice failed:', err);
    }

    setInvoiceList((prev) => {
      const updated = prev.filter((item) => item.id !== invId);
      try {
        localStorage.setItem(STORAGE_KEYS.invoices, JSON.stringify(updated));
      } catch (e) { }
      return updated;
    });

    try {
      const ch = new BroadcastChannel('ptbas_sync_channel');
      ch.postMessage({ type: 'SYNC_INVOICES' });
      ch.close();
      await fetchInvoices();
    } catch (e) { }

    addToast(tr('Faktur berhasil dihapus', 'Invoice deleted successfully'), 'info');
    return { success: true };
  };

  // ------------------------------------------
  // MASTER DATA CRUD HELPERS
  // ------------------------------------------

  // Material CRUD
  const broadcastMasterSync = () => {
    try {
      const ch = new BroadcastChannel('ptbas_sync_channel');
      ch.postMessage({ type: 'SYNC_MASTER' });
      ch.close();
    } catch (e) { }
  };

  const masterFetch = async (url, options = {}) => {
    const headers = {
      ...getAuthHeaders(),
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    };
    const res = await fetch(url, { ...options, headers });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw new Error(data?.message || tr('Gagal menyimpan perubahan data induk.', 'Failed to save master data changes.'));
    }
    return data;
  };

  const toggleMaterialStatus = async (id) => {
    setMaterials((prev) =>
      prev.map((m) => (m.id === id ? { ...m, aktif: !m.aktif } : m))
    );
    try {
      await masterFetch(`/api/master/materials/${id}/toggle`, { method: 'PATCH' });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr('Status material berhasil diubah', 'Material status updated'), 'info');
    } catch (e) {
      console.error('Error toggling material:', e);
      await fetchMasterData();
      addToast(e.message, 'error');
    }
  };

  const normalizeSupId = (val) => {
    if (val === null || val === undefined) return '';
    const str = String(val).trim();
    if (!str) return '';
    const num = Number(str);
    return !Number.isNaN(num) && Number.isFinite(num) ? String(Math.trunc(num)) : str;
  };

  const addMaterial = async (newMat) => {
    const selectedKeys = new Set((newMat.supplierIds || []).map(normalizeSupId));
    const resolvedSuppliers = Array.isArray(newMat.supplierIds)
      ? suppliers
          .filter((s) => selectedKeys.has(normalizeSupId(s.id)) && s.aktif)
          .map((s) => ({ id: s.id, supplierId: s.id, name: s.name, idProgram: s.idProgram }))
      : newMat.suppliers || [];
    const item = {
      ...newMat,
      beli: Number(newMat.beli) || 0,
      jual: Number(newMat.jual) || 0,
      pphRate: newMat.category === 'Padat' ? 2.65 : 2.0,
      satuan: newMat.satuan || 'm3',
      aktif: newMat.aktif !== undefined ? newMat.aktif : true,
      suppliers: resolvedSuppliers,
    };
    const tempId = Date.now();
    setMaterials((prev) => [...prev, { ...item, id: tempId }]);
    try {
      await masterFetch('/api/master/materials', {
        method: 'POST',
        body: JSON.stringify(item),
      });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr(`Material "${item.name}" berhasil ditambahkan!`, `Material "${item.name}" added!`), 'success');
    } catch (e) {
      console.error('Error adding material:', e);
      await fetchMasterData();
      addToast(e.message, 'error');
    }
  };

  const deleteMaterial = async (id) => {
    setMaterials((prev) => prev.filter((m) => m.id !== id));
    try {
      await masterFetch(`/api/master/materials/${id}`, { method: 'DELETE' });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr('Material berhasil dihapus', 'Material deleted'), 'info');
    } catch (e) {
      console.error('Error deleting material:', e);
      await fetchMasterData();
      addToast(e.message, 'error');
    }
  };

  const updateMaterial = async (id, updatedData) => {
    const selectedKeys = Array.isArray(updatedData.supplierIds)
      ? new Set(updatedData.supplierIds.map(normalizeSupId))
      : null;
    const resolvedSuppliers = selectedKeys
      ? suppliers
          .filter((s) => selectedKeys.has(normalizeSupId(s.id)) && s.aktif)
          .map((s) => ({ id: s.id, supplierId: s.id, name: s.name, idProgram: s.idProgram }))
      : undefined;
    setMaterials((prev) =>
      prev.map((m) =>
        m.id === id
          ? {
            ...m,
            ...updatedData,
            ...(resolvedSuppliers !== undefined ? { suppliers: resolvedSuppliers } : {}),
            beli: updatedData.beli !== undefined ? Number(updatedData.beli) : m.beli,
            jual: updatedData.jual !== undefined ? Number(updatedData.jual) : m.jual,
          }
          : m
      )
    );
    try {
      await masterFetch(`/api/master/materials/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updatedData),
      });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr('Data material berhasil diperbarui!', 'Material data updated!'), 'success');
    } catch (e) {
      console.error('Error updating material:', e);
      await fetchMasterData();
      addToast(e.message, 'error');
    }
  };

  // Supplier CRUD
  const toggleSupplierStatus = async (id) => {
    setSuppliers((prev) =>
      prev.map((s) => (s.id === id ? { ...s, aktif: !s.aktif } : s))
    );
    try {
      await masterFetch(`/api/master/suppliers/${id}/toggle`, { method: 'PATCH' });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr('Status pemasok berhasil diubah', 'Supplier status updated'), 'info');
    } catch (e) {
      console.error('Error toggling supplier:', e);
      await fetchMasterData();
      addToast(e.message, 'error');
    }
  };

  const addSupplier = async (newSup) => {
    const item = {
      ...newSup,
      aktif: newSup.aktif !== undefined ? newSup.aktif : true,
    };
    const tempId = newSup.id !== undefined && Number.isFinite(Number(newSup.id)) ? Number(newSup.id) : Date.now();
    setSuppliers((prev) => {
      const updated = [...prev, { ...item, id: tempId }];
      try { localStorage.setItem(STORAGE_KEYS.suppliers, JSON.stringify(updated)); } catch (e) { }
      return updated;
    });
    try {
      await masterFetch('/api/master/suppliers', {
        method: 'POST',
        body: JSON.stringify(item),
      });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr(`Pemasok "${item.name}" berhasil disimpan!`, `Supplier "${item.name}" saved!`), 'success');
    } catch (e) {
      console.error('Error adding supplier:', e);
      await fetchMasterData();
      addToast(e.message, 'error');
    }
  };

  const deleteSupplier = async (id) => {
    setSuppliers((prev) => {
      const updated = prev.filter((s) => s.id !== id);
      try { localStorage.setItem(STORAGE_KEYS.suppliers, JSON.stringify(updated)); } catch (e) { }
      return updated;
    });
    try {
      await masterFetch(`/api/master/suppliers/${id}`, { method: 'DELETE' });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr('Pemasok berhasil dihapus', 'Supplier deleted'), 'info');
    } catch (e) {
      console.error('Error deleting supplier:', e);
      await fetchMasterData();
      addToast(e.message, 'error');
    }
  };

  const updateSupplier = async (id, updatedData) => {
    setSuppliers((prev) => {
      const updated = prev.map((s) => (s.id === id ? { ...s, ...updatedData } : s));
      try { localStorage.setItem(STORAGE_KEYS.suppliers, JSON.stringify(updated)); } catch (e) { }
      return updated;
    });
    try {
      await masterFetch(`/api/master/suppliers/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updatedData),
      });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr('Data pemasok berhasil diperbarui!', 'Supplier data updated!'), 'success');
    } catch (e) {
      console.error('Error updating supplier:', e);
      await fetchMasterData();
      addToast(e.message, 'error');
    }
  };

  // Customer CRUD
  const toggleCustomerStatus = async (id) => {
    setCustomers((prev) =>
      prev.map((c) => (c.id === id ? { ...c, aktif: !c.aktif } : c))
    );
    try {
      await masterFetch(`/api/master/customers/${id}/toggle`, { method: 'PATCH' });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr('Status pelanggan berhasil diubah', 'Customer status updated'), 'info');
    } catch (e) {
      console.error('Error toggling customer:', e);
      await fetchMasterData();
      addToast(e.message, 'error');
    }
  };

  const addCustomer = async (newCust) => {
    const jbuPrefix = (newCust.jenisBadanUsaha || '').split('-')[0] || newCust.jenisBadanUsaha;
    const item = {
      ...newCust,
      aktif: newCust.aktif !== undefined ? newCust.aktif : true,
      alias: newCust.alias || `${jbuPrefix} ${newCust.name}`.trim(),
    };
    const tempId = Date.now();
    setCustomers((prev) => {
      const updated = [...prev, { ...item, id: tempId }];
      try { localStorage.setItem(STORAGE_KEYS.customers, JSON.stringify(updated)); } catch (e) { }
      return updated;
    });
    try {
      await masterFetch('/api/master/customers', {
        method: 'POST',
        body: JSON.stringify(item),
      });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr(`Pelanggan "${item.name}" berhasil disimpan!`, `Customer "${item.name}" saved!`), 'success');
    } catch (e) {
      console.error('Error adding customer:', e);
      await fetchMasterData();
      addToast(e.message, 'error');
    }
  };

  const updateCustomer = async (id, updatedData) => {
    setCustomers((prev) => {
      const updated = prev.map((c) => (c.id === id ? { ...c, ...updatedData } : c));
      try { localStorage.setItem(STORAGE_KEYS.customers, JSON.stringify(updated)); } catch (e) { }
      return updated;
    });
    try {
      await masterFetch(`/api/master/customers/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updatedData),
      });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr('Data pelanggan berhasil diperbarui!', 'Customer data updated!'), 'success');
    } catch (e) {
      console.error('Error updating customer:', e);
      await fetchMasterData();
      addToast(e.message, 'error');
    }
  };

  const deleteCustomer = async (id) => {
    setCustomers((prev) => {
      const updated = prev.filter((c) => c.id !== id);
      try { localStorage.setItem(STORAGE_KEYS.customers, JSON.stringify(updated)); } catch (e) { }
      return updated;
    });
    try {
      await masterFetch(`/api/master/customers/${id}`, { method: 'DELETE' });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr('Pelanggan berhasil dihapus', 'Customer deleted'), 'info');
    } catch (e) {
      console.error('Error deleting customer:', e);
      await fetchMasterData();
      addToast(e.message, 'error');
    }
  };

  // Armada CRUD
  const toggleArmadaStatus = async (id) => {
    setArmadaList((prev) =>
      prev.map((a) => (a.id === id ? { ...a, aktif: !a.aktif } : a))
    );
    try {
      await masterFetch(`/api/master/armada/${id}/toggle`, { method: 'PATCH' });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr('Status armada berhasil diubah', 'Fleet status updated'), 'info');
    } catch (e) {
      console.error('Error toggling armada:', e);
      await fetchMasterData();
      addToast(e.message, 'error');
    }
  };

  const addArmada = async (newArmada) => {
    const p = Number(newArmada.panjangCm) || 0;
    const l = Number(newArmada.lebarCm) || 0;
    const t = Number(newArmada.tinggiCm) || 0;
    const kapasitas = Number(((p * l * t) / 1000000).toFixed(2));

    const item = {
      ...newArmada,
      kapasitas,
      aktif: newArmada.aktif !== undefined ? newArmada.aktif : true,
    };
    setArmadaList((prev) => [...prev, { ...item, id: Date.now() }]);
    try {
      await masterFetch('/api/master/armada', {
        method: 'POST',
        body: JSON.stringify(item),
      });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr(`Armada "${item.nopol}" (${kapasitas} m³) berhasil ditambahkan!`, `Fleet "${item.nopol}" (${kapasitas} m³) added!`), 'success');
    } catch (e) {
      console.error('Error adding armada:', e);
      await fetchMasterData();
      addToast(e.message, 'error');
    }
  };

  const deleteArmada = async (id) => {
    setArmadaList((prev) => prev.filter((a) => a.id !== id));
    try {
      await masterFetch(`/api/master/armada/${id}`, { method: 'DELETE' });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr('Armada berhasil dihapus', 'Fleet deleted'), 'info');
    } catch (e) {
      console.error('Error deleting armada:', e);
      await fetchMasterData();
      addToast(e.message, 'error');
    }
  };

  const updateArmada = async (id, updatedData) => {
    setArmadaList((prev) =>
      prev.map((a) => {
        if (a.id !== id) return a;
        const p = updatedData.panjangCm !== undefined ? Number(updatedData.panjangCm) : a.panjangCm;
        const l = updatedData.lebarCm !== undefined ? Number(updatedData.lebarCm) : a.lebarCm;
        const t = updatedData.tinggiCm !== undefined ? Number(updatedData.tinggiCm) : a.tinggiCm;
        const kapasitas = Number(((p * l * t) / 1000000).toFixed(2));
        return {
          ...a,
          ...updatedData,
          panjangCm: p,
          lebarCm: l,
          tinggiCm: t,
          kapasitas,
        };
      })
    );
    try {
      await masterFetch(`/api/master/armada/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updatedData),
      });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr('Data armada berhasil diperbarui!', 'Fleet data updated!'), 'success');
    } catch (e) {
      console.error('Error updating armada:', e);
      await fetchMasterData();
      addToast(e.message, 'error');
    }
  };

  // Bank CRUD
  const toggleBankStatus = async (id) => {
    setBanks((prev) =>
      prev.map((b) => (b.id === id ? { ...b, aktif: !b.aktif } : b))
    );
    try {
      await masterFetch(`/api/master/banks/${id}/toggle`, { method: 'PATCH' });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr('Status bank berhasil diubah', 'Bank status updated'), 'info');
    } catch (e) {
      console.error('Error toggling bank:', e);
      await fetchMasterData();
      addToast(e.message, 'error');
    }
  };

  const addBank = async (newBank) => {
    const item = {
      ...newBank,
      aktif: newBank.aktif !== undefined ? newBank.aktif : true,
    };
    setBanks((prev) => [...prev, { ...item, id: Date.now() }]);
    try {
      await masterFetch('/api/master/banks', {
        method: 'POST',
        body: JSON.stringify(item),
      });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr(`Bank "${item.namaBank}" berhasil ditambahkan!`, `Bank "${item.namaBank}" added!`), 'success');
    } catch (e) {
      console.error('Error adding bank:', e);
      await fetchMasterData();
      addToast(e.message, 'error');
    }
  };

  const deleteBank = async (id) => {
    setBanks((prev) => prev.filter((b) => b.id !== id));
    try {
      await masterFetch(`/api/master/banks/${id}`, { method: 'DELETE' });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr('Bank berhasil dihapus', 'Bank deleted'), 'info');
    } catch (e) {
      console.error('Error deleting bank:', e);
      await fetchMasterData();
      addToast(e.message, 'error');
    }
  };

  const updateBank = async (id, updatedData) => {
    setBanks((prev) =>
      prev.map((b) =>
        b.id === id
          ? {
            ...b,
            ...updatedData,
          }
          : b
      )
    );
    try {
      await masterFetch(`/api/master/banks/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updatedData),
      });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr('Data bank berhasil diperbarui!', 'Bank data updated!'), 'success');
    } catch (e) {
      console.error('Error updating bank:', e);
      await fetchMasterData();
      addToast(e.message, 'error');
    }
  };

  // Bank Account CRUD
  const toggleBankAccountStatus = async (id) => {
    setBankAccounts((prev) =>
      prev.map((a) => (a.id === id ? { ...a, aktif: !a.aktif } : a))
    );
    try {
      await masterFetch(`/api/master/bank-accounts/${id}/toggle`, { method: 'PATCH' });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr('Status rekening berhasil diubah', 'Account status updated'), 'info');
    } catch (e) {
      console.error('Error toggling bank account:', e);
      await fetchMasterData();
      addToast(e.message, 'error');
    }
  };

  const addBankAccount = async (newAcc) => {
    const item = {
      ...newAcc,
      aktif: newAcc.aktif !== undefined ? newAcc.aktif : true,
    };
    setBankAccounts((prev) => [...prev, { ...item, id: Date.now() }]);
    try {
      await masterFetch('/api/master/bank-accounts', {
        method: 'POST',
        body: JSON.stringify(item),
      });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr(`Rekening "${item.nomorRekening}" berhasil ditambahkan!`, `Account "${item.nomorRekening}" added!`), 'success');
    } catch (e) {
      console.error('Error adding bank account:', e);
      await fetchMasterData();
      addToast(e.message, 'error');
    }
  };

  const updateBankAccount = async (id, updatedData) => {
    setBankAccounts((prev) =>
      prev.map((a) =>
        a.id === id
          ? {
            ...a,
            ...updatedData,
          }
          : a
      )
    );
    try {
      await masterFetch(`/api/master/bank-accounts/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updatedData),
      });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr('Data rekening berhasil diperbarui!', 'Account data updated!'), 'success');
    } catch (e) {
      console.error('Error updating bank account:', e);
      await fetchMasterData();
      addToast(e.message, 'error');
    }
  };

  const deleteBankAccount = async (id) => {
    setBankAccounts((prev) => prev.filter((a) => a.id !== id));
    try {
      await masterFetch(`/api/master/bank-accounts/${id}`, { method: 'DELETE' });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr('Rekening bank berhasil dihapus', 'Bank account deleted'), 'info');
    } catch (e) {
      console.error('Error deleting bank account:', e);
      await fetchMasterData();
      addToast(e.message, 'error');
    }
  };

  // Currency CRUD
  const toggleCurrencyStatus = async (id) => {
    const target = currencies.find((c) => c.id === id || c.code === id);
    if (!target) return;

    if (target.isBase || target.code === 'IDR') {
      addToast(tr('Mata uang basis (IDR) merupakan acuan pembukuan dan tidak dapat dinonaktifkan.', 'Base currency (IDR) is the ledger reference and cannot be deactivated.'), 'warning');
      return;
    }

    const nextAktif = !target.aktif;
    setCurrencies((prev) =>
      prev.map((c) => (c.id === target.id ? { ...c, aktif: nextAktif } : c))
    );

    try {
      await masterFetch(`/api/master/currencies/${target.id}/toggle`, { method: 'PATCH' });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(
        tr(
          `Status mata uang ${target.code} berhasil ${nextAktif ? 'diaktifkan' : 'dinonaktifkan'}`,
          `Currency ${target.code} ${nextAktif ? 'activated' : 'deactivated'}`
        ),
        'info'
      );
    } catch (err) {
      console.error('Error toggling currency:', err);
      await fetchMasterData();
      addToast(err.message, 'error');
    }
  };

  const addCurrency = async (newCurr) => {
    const code = (newCurr.code || '').toUpperCase().trim();
    const item = {
      ...newCurr,
      code,
      symbol: newCurr.symbol || code,
      isBase: false,
      aktif: newCurr.aktif !== undefined ? newCurr.aktif : true,
      lingkupModul: Array.isArray(newCurr.lingkupModul)
        ? newCurr.lingkupModul
        : ['Pre Order Customer', 'Kontrak Vendor Valas'],
    };

    setCurrencies((prev) => [...prev, { ...item, id: Date.now() }]);

    try {
      await masterFetch('/api/master/currencies', {
        method: 'POST',
        body: JSON.stringify(item),
      });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr(`Mata uang "${item.code} (${item.name})" berhasil ditambahkan!`, `Currency "${item.code} (${item.name})" added!`), 'success');
    } catch (err) {
      console.error('Error adding currency:', err);
      await fetchMasterData();
      addToast(err.message, 'error');
    }
  };

  const updateCurrency = async (id, updatedData) => {
    setCurrencies((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...updatedData } : c))
    );

    try {
      await masterFetch(`/api/master/currencies/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updatedData),
      });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr('Data mata uang berhasil diperbarui!', 'Currency data updated!'), 'success');
    } catch (err) {
      console.error('Error updating currency:', err);
      await fetchMasterData();
      addToast(err.message, 'error');
    }
  };

  const deleteCurrency = async (id) => {
    const target = currencies.find((c) => c.id === id);
    if (target?.isBase || target?.code === 'IDR') {
      addToast(tr('Mata uang basis (IDR) tidak dapat dihapus!', 'Base currency (IDR) cannot be deleted!'), 'warning');
      return;
    }

    setCurrencies((prev) => prev.filter((c) => c.id !== id));

    try {
      await masterFetch(`/api/master/currencies/${id}`, { method: 'DELETE' });
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr('Mata uang berhasil dihapus', 'Currency deleted'), 'info');
    } catch (err) {
      console.error('Error deleting currency:', err);
      await fetchMasterData();
      addToast(err.message, 'error');
    }
  };

  // ==========================================
  // JURNAL GI LOCK / UNLOCK & AUDIT TRAIL
  // ==========================================
  const lockJurnal = async (id) => {
    try {
      const res = await fetch(`/api/jurnal-gi/${id}/lock`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data.message || tr('Gagal mengunci Jurnal', 'Failed to lock Journal'));
      addToast(data.message || tr('Jurnal berhasil dikunci (LOCKED)', 'Journal locked (LOCKED)'), 'success');
      await Promise.allSettled([fetchRekapan(), fetchSuratJalan(), fetchPreOrders()]);
      return data;
    } catch (err) {
      addToast(err.message, 'error');
      throw err;
    }
  };

  const unlockJurnal = async (id, reason = '', scheduledGiDate = '') => {
    try {
      const res = await fetch(`/api/jurnal-gi/${id}/unlock`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ reason, scheduledGiDate }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data.message || tr('Gagal membuka kunci Jurnal', 'Failed to unlock Journal'));
      addToast(data.message || tr('Jurnal berhasil dibuka (OPEN)', 'Journal unlocked (OPEN)'), 'success');
      await Promise.allSettled([fetchRekapan(), fetchSuratJalan(), fetchPreOrders()]);
      return data;
    } catch (err) {
      addToast(err.message, 'error');
      throw err;
    }
  };

  const fetchJurnalAuditLogs = async (id) => {
    try {
      const res = await fetch(`/api/jurnal-gi/${id}/audit-trail`, {
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const parsed = await parseJsonSafe(res);
        return Array.isArray(parsed) ? parsed : [];
      }
      return [];
    } catch (err) {
      console.warn('Error fetching Jurnal audit logs:', err);
      return [];
    }
  };

  // Close Pre-Order (Tutup RO & Rekalkulasi Selesai Order)
  const closePreOrder = async (id) => {
    try {
      const res = await fetch(`/api/pre-orders/${id}/close`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) throw new Error(data.message || tr('Gagal menutup Pesanan Masuk', 'Failed to close Receiver Order'));
      addToast(data.message || tr('Pesanan Masuk berhasil ditutup (SELESAI KIRIM)', 'Receiver Order closed (COMPLETED)'), 'success');
      await Promise.all([fetchPreOrders(), fetchRekapan(), fetchInvoices(), fetchBkk()]);
      return data;
    } catch (err) {
      addToast(err.message, 'error');
      throw err;
    }
  };

  // Supplier-Material Mapping Helpers
  const fetchSupplierMaterials = async (supplierId) => {
    try {
      const res = await fetch(`/api/master/suppliers/${encodeURIComponent(supplierId)}/materials`, {
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const parsed = await parseJsonSafe(res);
        return Array.isArray(parsed) ? parsed : [];
      }
      return [];
    } catch (err) {
      console.warn('Error fetching supplier materials:', err);
      return [];
    }
  };

  const saveSupplierMaterials = async (supplierId, items, replaceFull = true) => {
    try {
      const res = await fetch(`/api/master/suppliers/${encodeURIComponent(supplierId)}/materials`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ items, replaceFull }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || data?.success === false) {
        throw new Error(data?.message || tr('Gagal menyimpan katalog material pemasok', 'Failed to save supplier material catalog'));
      }
      broadcastMasterSync();
      await fetchMasterData();
      addToast(tr('Katalog material pemasok berhasil disimpan', 'Supplier material catalog saved'), 'success');
      return data;
    } catch (err) {
      addToast(err.message || tr('Gagal menyimpan katalog material pemasok', 'Failed to save supplier material catalog'), 'error');
      throw err;
    }
  };

  return (
    <DataContext.Provider
      value={{
        // Operational Transactions
        preOrders,
        suratJalanList,
        bkkList,
        invoiceList,
        rekapanList,
        setRekapanList,
        fetchRekapan,
        fetchBkk,
        fetchInvoices,
        fetchMasterData,
        createPreOrder,
        approvePreOrder,
        rejectPreOrder,
        updatePreOrderCustomerPo,
        deletePreOrder,
        closePreOrder,
        createSuratJalan,
        updateSuratJalanNota,
        lockJurnal,
        unlockJurnal,
        fetchJurnalAuditLogs,
        fetchSupplierMaterials,
        saveSupplierMaterials,
        createBkk,
        approveBkk,
        rejectBkk,
        markBkkPaid,
        deleteBkk,
        fetchAvailableOrdersForBkk,
        fetchBkkPrintData,
        recordBkkPrint,
        uploadBkkDocument,
        submitBkkDocumentForVerification,
        approveBkkVerification,
        rejectBkkVerification,
        fetchBkkDocuments,
        fetchBkkAuditTrail,
        uploadBkkToJournal,
        uploadBkkToFinance,
        requestBkkFinanceApproval,
        updateBkkSupplier,
        updateBkkAdjustments,
        updateBkkBookkeeping,
        fetchAvailableOrdersForInvoice,
        createInvoice,
        approveInvoice,
        rejectInvoice,
        fetchInvoicePrintData,
        recordInvoicePrint,
        uploadInvoiceDocument,
        submitInvoiceDocumentForVerification,
        approveInvoiceVerification,
        rejectInvoiceVerification,
        fetchInvoiceDocuments,
        fetchInvoiceAuditTrail,
        uploadInvoiceToJournal,
        uploadInvoiceToFinance,
        markInvoicePaid,
        deleteInvoice,

        // Master Data States
        materials,
        suppliers,
        customers,
        armadaList,
        banks,
        bankAccounts,
        currencies,
        usersList,

        // Master Data Actions
        toggleMaterialStatus,
        addMaterial,
        updateMaterial,
        deleteMaterial,
        toggleSupplierStatus,
        addSupplier,
        updateSupplier,
        deleteSupplier,
        toggleCustomerStatus,
        addCustomer,
        updateCustomer,
        deleteCustomer,
        toggleArmadaStatus,
        addArmada,
        updateArmada,
        deleteArmada,
        toggleBankStatus,
        addBank,
        updateBank,
        deleteBank,
        toggleBankAccountStatus,
        addBankAccount,
        updateBankAccount,
        deleteBankAccount,
        toggleCurrencyStatus,
        addCurrency,
        updateCurrency,
        deleteCurrency,

        // RO & PO Helper Utilities
        getCustomerPrefix: (c) => getCustomerPrefix(c, customers),
        generateNomorRO: (c, d) => generateNomorRO(c, [...preOrders, ...suratJalanList, ...rekapanList], d, customers),
        generatePoNumber: (c, d) => generatePoNumber(c, [...preOrders, ...suratJalanList, ...rekapanList, ...invoiceList], d, customers),

        // Notifications & Activity Calendar
        notifications,
        readNotificationIds,
        unreadNotificationCount,
        calendarBadge,
        fetchNotifications,
        markNotificationRead,
        markAllNotificationsRead,
        fetchCalendarData,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useData() {
  const context = useContext(DataContext);
  if (!context) {
    throw new Error('useData must be used within DataProvider');
  }
  return context;
}
