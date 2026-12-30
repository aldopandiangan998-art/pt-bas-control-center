/**
 * server/timeUtils.js
 * Asia/Jakarta (WIB, UTC+7) date/time helpers, exact BigInt half-up X100 math,
 * and friendly Indonesian error mapping for SQLite trigger/constraint aborts.
 */

const WIB_TZ = 'Asia/Jakarta';

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: WIB_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const dateTimePartsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: WIB_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

export function getWibTimeParts(date = new Date()) {
  const parts = dateTimePartsFormatter.formatToParts(date);
  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hour = map.hour === '24' ? '00' : map.hour;
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour,
    minute: map.minute,
    second: map.second,
  };
}

/** Returns YYYY-MM-DD in Asia/Jakarta. */
export function getWibDate(date = new Date()) {
  return dateFormatter.format(date);
}

/** Returns ISO-8601 timestamp in Asia/Jakarta (YYYY-MM-DDTHH:mm:ss+07:00). */
export function getWibDateTime(date = new Date()) {
  const { year, month, day, hour, minute, second } = getWibTimeParts(date);
  return `${year}-${month}-${day}T${hour}:${minute}:${second}+07:00`;
}

/** Returns YYYY-MM period for a YYYY-MM-DD date string or current WIB date. */
export function getWibPeriode(dateStr) {
  if (typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateStr.trim())) {
    return dateStr.trim().slice(0, 7);
  }
  return getWibDate().slice(0, 7);
}

/** Strictly validates YYYY-MM-DD calendar dates. */
export function isValidDateStr(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const [y, m, d] = trimmed.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Returns the last calendar day of the month for a YYYY-MM-DD date string (UTC-safe, leap-year aware).
 * Example: '2026-01-03' -> '2026-01-31', '2028-02-01' -> '2028-02-29'.
 */
export function getLastDayOfMonth(dateStr) {
  if (!dateStr) return null;
  const trimmed = String(dateStr).trim().slice(0, 10);
  if (!isValidDateStr(trimmed)) return null;
  const [y, m] = trimmed.split('-').map(Number);
  const lastDt = new Date(Date.UTC(y, m, 0));
  const ly = lastDt.getUTCFullYear();
  const lm = String(lastDt.getUTCMonth() + 1).padStart(2, '0');
  const ld = String(lastDt.getUTCDate()).padStart(2, '0');
  return `${ly}-${lm}-${ld}`;
}

/**
 * Derives { notaDate, expenseDate } for a GI (surat_jalan) row.
 * Nota Date uses tanggalGi (business/Surat Jalan date), falling back to date portion of tanggalDibuat.
 * Expense Date is the last calendar day of the month of Nota Date.
 */
export function deriveGiDates(sj) {
  if (!sj) return { notaDate: null, expenseDate: null };
  const rawGi = sj.notaDate || sj.tanggalGi || String(sj.tanggalDibuat || '').slice(0, 10);
  const notaDate = rawGi ? String(rawGi).trim().slice(0, 10) : null;
  if (!notaDate || !isValidDateStr(notaDate)) {
    return { notaDate: notaDate || null, expenseDate: null };
  }
  return {
    notaDate,
    expenseDate: getLastDayOfMonth(notaDate),
  };
}

/** Positive half-up integer rounding helper. */
export function roundHalfUp(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    throw new HttpError(400, 'Nilai numerik tidak valid.');
  }
  if (num >= 0) {
    return Math.floor(num + 0.5 + 1e-9);
  }
  return -Math.floor(-num + 0.5 + 1e-9);
}

/** Converts user-supplied decimal/number to integer X100 (2 decimal places). */
export function toX100(value, { allowZero = true, label = 'Nilai' } = {}) {
  if (value === null || value === undefined || value === '') {
    throw new HttpError(400, `${label} wajib diisi.`);
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    throw new HttpError(400, `${label} harus berupa angka yang valid.`);
  }
  const scaled = roundHalfUp(num * 100);
  if (scaled < 0 || (!allowZero && scaled <= 0)) {
    throw new HttpError(
      400,
      allowZero ? `${label} tidak boleh negatif.` : `${label} harus lebih besar dari 0.`
    );
  }
  return scaled;
}

/** Converts integer X100 back to JS number with 2 decimals. */
export function fromX100(x100) {
  return Number(x100 || 0) / 100;
}

/**
 * Parses a finite numeric value into exact decimal BigInt parts: { digits: BigInt, scale: number }.
 * Handles regular decimals and scientific notation (e.g. "1.5e-7").
 */
function toDecimalParts(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    throw new HttpError(400, 'Nilai numerik tidak valid.');
  }
  const str = String(value).trim();
  const normalized = /e/i.test(str) ? num.toString() : str;
  const match = normalized.match(/^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/);
  if (!match) {
    const fallback = num.toString();
    if (/e/i.test(fallback)) {
      const expParts = fallback.toLowerCase().split('e');
      const base = expParts[0];
      const exp = Number(expParts[1]);
      const neg = base.startsWith('-');
      const clean = base.replace('-', '');
      const dotIdx = clean.indexOf('.');
      const digitsStr = clean.replace('.', '');
      const fracLen = dotIdx >= 0 ? clean.length - dotIdx - 1 : 0;
      const scale = fracLen - exp;
      if (scale >= 0) {
        return { digits: BigInt((neg ? '-' : '') + digitsStr), scale };
      }
      return { digits: BigInt((neg ? '-' : '') + digitsStr + '0'.repeat(-scale)), scale: 0 };
    }
    throw new HttpError(400, 'Format angka tidak valid.');
  }
  const [, sign, intPart, fracPart = '', expStr] = match;
  const exp = expStr ? Number(expStr) : 0;
  const digitsStr = intPart + fracPart;
  const rawScale = fracPart.length - exp;
  if (rawScale >= 0) {
    return { digits: BigInt((sign || '') + digitsStr), scale: rawScale };
  }
  return { digits: BigInt((sign || '') + digitsStr + '0'.repeat(-rawScale)), scale: 0 };
}

function decimalPartsToNumber(digits, scale) {
  if (digits === 0n) return 0;
  const neg = digits < 0n;
  let str = (neg ? -digits : digits).toString();
  if (scale <= 0) {
    return Number((neg ? '-' : '') + str + '0'.repeat(-scale));
  }
  if (str.length <= scale) {
    str = '0'.repeat(scale - str.length + 1) + str;
  }
  const intPart = str.slice(0, str.length - scale);
  const fracPart = str.slice(str.length - scale).replace(/0+$/, '');
  return Number((neg ? '-' : '') + (fracPart ? `${intPart}.${fracPart}` : intPart));
}

/** Exact decimal multiplication with no rounding. */
export function exactMultiply(a, b) {
  const pa = toDecimalParts(a);
  const pb = toDecimalParts(b);
  return decimalPartsToNumber(pa.digits * pb.digits, pa.scale + pb.scale);
}

/** Exact decimal addition with no rounding. */
export function exactAdd(a, b) {
  const pa = toDecimalParts(a);
  const pb = toDecimalParts(b);
  const scale = Math.max(pa.scale, pb.scale);
  const da = pa.digits * (10n ** BigInt(scale - pa.scale));
  const db = pb.digits * (10n ** BigInt(scale - pb.scale));
  return decimalPartsToNumber(da + db, scale);
}

/** Exact decimal sum of an array of numbers with no rounding. */
export function exactSum(values = []) {
  if (!Array.isArray(values) || values.length === 0) return 0;
  let total = 0;
  for (const v of values) {
    total = exactAdd(total, v || 0);
  }
  return total;
}

/**
 * Computes line rupiah amount using exact BigInt half-up arithmetic:
 * (volumeX100 * hargaSatuanX100 + 5000) / 10000
 */
export function calcLineAmount(volumeX100, hargaSatuanX100) {
  const v = BigInt(Math.trunc(Number(volumeX100)));
  const p = BigInt(Math.trunc(Number(hargaSatuanX100)));
  if (v < 0n || p < 0n) {
    throw new HttpError(400, 'Volume dan harga tidak boleh bernilai negatif.');
  }
  return Number((v * p + 5000n) / 10000n);
}

/**
 * Computes tax rupiah amount using exact BigInt half-up arithmetic on basis points (100% = 10000 bp):
 * (baseRupiah * tarifBp + 5000) / 10000
 */
export function calcTaxAmount(baseRupiah, tarifBp) {
  const b = BigInt(Math.trunc(Number(baseRupiah)));
  const r = BigInt(Math.trunc(Number(tarifBp)));
  if (b < 0n || r < 0n) {
    throw new HttpError(400, 'DPP dan tarif pajak tidak boleh bernilai negatif.');
  }
  return Number((b * r + 5000n) / 10000n);
}

/**
 * Computes kubikasi m3 as X100 integer using truck dimensions in cm (R-GI-06 / V-04):
 * tinggiHasilKoreksi = max(0, tinggiCm + koreksiTinggiCm)
 * volumeX100 = roundHalfUp((P * L * tinggiHasilKoreksi) / 10000)
 */
export function calcKubikasiX100(panjangCm, lebarCm, tinggiCm, koreksiTinggiCm = 0) {
  const p = Number(panjangCm);
  const l = Number(lebarCm);
  const t = Number(tinggiCm);
  const k = Number(koreksiTinggiCm || 0);
  if (!Number.isFinite(p) || !Number.isFinite(l) || !Number.isFinite(t) || !Number.isFinite(k)) {
    throw new HttpError(400, 'Dimensi kubikasi armada tidak valid.');
  }
  const tinggiEfektif = Math.max(0, t + k);
  if (p <= 0 || l <= 0 || tinggiEfektif <= 0) {
    throw new HttpError(400, 'Panjang, lebar, dan tinggi hasil koreksi armada harus lebih dari 0.');
  }
  const volX100 = roundHalfUp((p * l * tinggiEfektif) / 10000);
  if (volX100 <= 0) {
    throw new HttpError(400, 'Hasil volume kubikasi harus lebih dari 0 m3.');
  }
  return volX100;
}

export class HttpError extends Error {
  constructor(statusCode, message, code = null, details = null) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

/** Runs fn(db) inside a SQLite BEGIN IMMEDIATE transaction. */
export function runInTx(db, fn) {
  if (db.isTransaction) {
    return fn(db);
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn(db);
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback error if transaction was already closed by SQLite
    }
    if (err instanceof HttpError) throw err;
    throw mapSqliteError(err);
  }
}

const SQLITE_MESSAGE_MAP = [
  ['ux_sj_nomor_nota', 409, 'Nomor Nota sudah terdaftar pada GI lain (termasuk GI yang dibatalkan).', 'DUPLICATE_NOMOR_NOTA'],
  ['ux_bkk_line_active_whole', 409, 'Item jurnal sudah masuk dalam BKK aktif (PENDING atau APPROVED).', 'DUPLICATE_ACTIVE_BKK_LINE'],
  ['ux_bkk_line_active_gi', 409, 'GI (Surat Jalan) tersebut sudah masuk dalam BKK aktif (PENDING atau APPROVED).', 'DUPLICATE_ACTIVE_BKK_LINE'],
  ['ux_bkk_line_active', 409, 'Item jurnal sudah masuk dalam BKK aktif (PENDING atau APPROVED).', 'DUPLICATE_ACTIVE_BKK_LINE'],
  ['ux_invoice_line_active_whole', 409, 'Item jurnal sudah masuk dalam Invoice aktif (PENDING atau APPROVED).', 'DUPLICATE_ACTIVE_INVOICE_LINE'],
  ['ux_invoice_line_active_gi', 409, 'GI (Surat Jalan) tersebut sudah masuk dalam Invoice aktif (PENDING atau APPROVED).', 'DUPLICATE_ACTIVE_INVOICE_LINE'],
  ['ux_invoice_line_active', 409, 'Item jurnal sudah masuk dalam Invoice aktif (PENDING atau APPROVED).', 'DUPLICATE_ACTIVE_INVOICE_LINE'],
  ['ux_armada_nopol', 409, 'Nomor polisi armada sudah terdaftar.', 'DUPLICATE_NOPOL'],
  ['ux_suppliers_idProgram', 409, 'Kode ID Program supplier sudah terdaftar.', 'DUPLICATE_SUPPLIER_CODE'],
  ['ro.nomorRO', 409, 'Nomor RO sudah terdaftar.', 'DUPLICATE_NOMOR_RO'],
  ['bkk.nomorBKK', 409, 'Nomor BKK sudah terdaftar.', 'DUPLICATE_NOMOR_BKK'],
  ['invoice.nomorInvoice', 409, 'Nomor Invoice sudah terdaftar.', 'DUPLICATE_NOMOR_INVOICE'],
  ['users.email', 409, 'Alamat email sudah terdaftar.', 'DUPLICATE_EMAIL'],
  ['GI date is before contract start', 400, 'Tanggal GI tidak boleh sebelum Tanggal Mulai Kontrak RO.', 'GI_BEFORE_CONTRACT'],
  ['jurnal is not OPEN', 409, 'Jurnal tanggal GI sudah berstatus LOCKED. Minta Super Admin untuk Unlock Jurnal terlebih dahulu.', 'LOCKED_JURNAL'],
  ['jurnal is not LOCKED', 400, 'Jurnal harus berstatus LOCKED sebelum dibuatkan BKK atau Invoice.', 'JURNAL_NOT_LOCKED'],
  ['jurnal is in an active BKK', 409, 'Jurnal tidak dapat di-unlock karena sudah digunakan pada BKK aktif.', 'JURNAL_IN_ACTIVE_BKK'],
  ['jurnal is in an active Invoice', 409, 'Jurnal tidak dapat di-unlock karena sudah digunakan pada Invoice aktif.', 'JURNAL_IN_ACTIVE_INVOICE'],
  ['quota already reached', 409, 'Kuota target volume item RO sudah terpenuhi atau terlampaui.', 'QUOTA_EXCEEDED'],
  ['RO is not APPROVED', 400, 'GI hanya dapat dibuat untuk RO yang berstatus APPROVED.', 'RO_NOT_APPROVED'],
  ['GI must target root material item', 400, 'GI hanya dapat ditujukan ke item Material utama, bukan item Jasa Angkut turunan.', 'GI_INVALID_ITEM'],
  ['cannot cancel a RESMI GI while its jurnal is LOCKED', 409, 'GI RESMI tidak dapat dibatalkan selama Jurnal masih LOCKED. Unlock Jurnal terlebih dahulu.', 'CANCEL_LOCKED_GI'],
  ['approved or finished RO terms are immutable', 400, 'Ketentuan RO yang sudah APPROVED atau SELESAI bersifat permanen (hanya Nomor PO Customer opsional yang dapat diubah).', 'RO_IMMUTABLE'],
  ['ro_material is immutable after RO decision', 400, 'Item kontrak RO tidak dapat diubah setelah RO diputuskan.', 'RO_ITEM_IMMUTABLE'],
  ['rejected RO is final', 400, 'RO yang sudah ditolak bersifat final.', 'RO_FINAL'],
  ['BKK content is immutable', 400, 'Rincian nominal dan penerima BKK bersifat permanen setelah diajukan.', 'BKK_IMMUTABLE'],
  ['BKK status is final', 400, 'Status BKK bersifat final dan tidak dapat diubah lagi.', 'BKK_FINAL'],
  ['invoice content is immutable', 400, 'Rincian nominal Invoice bersifat permanen setelah diajukan.', 'INVOICE_IMMUTABLE'],
  ['invoice status is final', 400, 'Status Invoice bersifat final dan tidak dapat diubah lagi.', 'INVOICE_FINAL'],
  ['rows of this table cannot be deleted', 403, 'Data transaksi tidak dapat dihapus secara permanen dari sistem.', 'NO_DELETE'],
  ['audit logs are append-only', 403, 'Log audit bersifat permanen dan tidak dapat diubah atau dihapus.', 'AUDIT_IMMUTABLE'],
];

export function mapSqliteError(err) {
  if (err instanceof HttpError) return err;
  const msg = String(err?.message || '');
  for (const [needle, status, friendly, code] of SQLITE_MESSAGE_MAP) {
    if (msg.includes(needle)) {
      return new HttpError(status, friendly, code, { sqliteMessage: msg });
    }
  }
  if (msg.includes('FOREIGN KEY constraint failed')) {
    return new HttpError(409, 'Data masih direferensikan oleh data transaksi lain sehingga tidak dapat dihapus atau diubah.', 'FK_CONSTRAINT', { sqliteMessage: msg });
  }
  if (msg.includes('UNIQUE constraint failed')) {
    if (msg.includes('ro.nomorPoCustomer')) {
      return new HttpError(409, 'Nomor PO Customer sudah digunakan oleh RO lain.', 'UNIQUE_CONSTRAINT', { sqliteMessage: msg });
    }
    if (msg.includes('ro.nomorRO')) {
      return new HttpError(409, 'Nomor RO sudah digunakan.', 'UNIQUE_CONSTRAINT', { sqliteMessage: msg });
    }
    return new HttpError(409, 'Data duplikat terdeteksi pada kolom unik.', 'UNIQUE_CONSTRAINT', { sqliteMessage: msg });
  }
  if (msg.includes('CHECK constraint failed') || msg.includes('SQLITE_CONSTRAINT')) {
    return new HttpError(400, `Validasi data gagal: ${msg}`, 'CONSTRAINT_ERROR', { sqliteMessage: msg });
  }
  return new HttpError(500, msg || 'Terjadi kesalahan pada database.', 'DB_ERROR');
}
