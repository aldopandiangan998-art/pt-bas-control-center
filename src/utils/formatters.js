// Helper formatting and math utilities for PT BAS Control Center

/**
 * Count decimal places in a finite number or numeric string.
 */
export function countDecimalPlaces(value) {
  if (value === null || value === undefined || value === '') return 0;
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const str = String(value).trim();
  const s = /e/i.test(str) ? num.toString() : str;
  const match = s.match(/^-?\d+(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/);
  if (!match) return 0;
  const fracLen = match[1] ? match[1].replace(/0+$/, '').length : 0;
  const exp = match[2] ? Number(match[2]) : 0;
  return Math.max(0, fracLen - exp);
}

function toDecimalParts(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return { digits: 0n, scale: 0 };
  const str = String(value).trim();
  const normalized = /e/i.test(str) ? num.toString() : str;
  const match = normalized.match(/^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/);
  if (!match) return { digits: 0n, scale: 0 };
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
  if (scale <= 0) return Number((neg ? '-' : '') + str + '0'.repeat(-scale));
  if (str.length <= scale) {
    str = '0'.repeat(scale - str.length + 1) + str;
  }
  const intPart = str.slice(0, str.length - scale);
  const fracPart = str.slice(str.length - scale).replace(/0+$/, '');
  return Number((neg ? '-' : '') + (fracPart ? `${intPart}.${fracPart}` : intPart));
}

export function exactMultiply(a, b) {
  if (a === '' || b === '' || a === null || b === null || a === undefined || b === undefined) return 0;
  const na = Number(a);
  const nb = Number(b);
  if (!Number.isFinite(na) || !Number.isFinite(nb)) return 0;
  const pa = toDecimalParts(a);
  const pb = toDecimalParts(b);
  return decimalPartsToNumber(pa.digits * pb.digits, pa.scale + pb.scale);
}

export function exactAdd(a, b) {
  const na = Number(a || 0);
  const nb = Number(b || 0);
  if (!Number.isFinite(na) || !Number.isFinite(nb)) return 0;
  const pa = toDecimalParts(na);
  const pb = toDecimalParts(nb);
  const scale = Math.max(pa.scale, pb.scale);
  const da = pa.digits * (10n ** BigInt(scale - pa.scale));
  const db = pb.digits * (10n ** BigInt(scale - pb.scale));
  return decimalPartsToNumber(da + db, scale);
}

export function exactSum(values = []) {
  let total = 0;
  for (const v of values) {
    total = exactAdd(total, v || 0);
  }
  return total;
}

/**
 * Format number to Indonesian Rupiah (IDR)
 * Example: 9730800 -> "IDR 9,730,800.00"
 */
export function formatCurrency(amount, includeDecimals = true) {
  if (amount === null || amount === undefined || isNaN(amount)) return 'IDR 0';
  const num = Number(amount);
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: includeDecimals ? 2 : 0,
    maximumFractionDigits: includeDecimals ? 2 : 0,
  }).format(num).replace('Rp', 'IDR');
}

/**
 * Format number to IDR preserving all decimal places (no rounding).
 * Shows at least 2 decimals when minDecimals=2, expanding up to actual decimal places.
 */
export function formatCurrencyExact(amount, minDecimals = 2, prefix = 'IDR') {
  if (amount === null || amount === undefined || isNaN(Number(amount))) return `${prefix} 0.00`;
  const num = Number(amount);
  const actualDecimals = countDecimalPlaces(num);
  const maxFrac = Math.min(20, Math.max(minDecimals, actualDecimals));
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: minDecimals,
    maximumFractionDigits: maxFrac,
  }).format(Math.abs(num));
  return `${num < 0 ? '-' : ''}${prefix} ${formatted}`;
}

/**
 * Format decimal number with no rounding (preserves up to actual decimal places).
 */
export function formatExactNumber(value) {
  if (value === null || value === undefined || value === '' || isNaN(Number(value))) return '0';
  const num = Number(value);
  const dec = Math.min(20, countDecimalPlaces(num));
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: dec,
  }).format(num);
}

/**
 * Format volume in m3, ton, or rit
 * Example: 81.09 -> "81.09 m³"
 */
export function formatVolume(volume, unit = 'm3') {
  if (volume === null || volume === undefined || isNaN(volume)) return `0 ${unit}`;
  const num = Number(volume);
  const formatted = num % 1 === 0 ? num.toString() : num.toFixed(2);
  const displayUnit = unit === 'm3' ? 'm³' : unit;
  return `${formatted} ${displayUnit}`;
}

/**
 * Format ISO date string to Indonesian formatted date
 * Example: "2026-11-09" -> "09 Nov 2026"
 */
export function formatDate(dateStr) {
  if (!dateStr) return '-';
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return dateStr;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

/**
 * Format date string with hours, minutes, and seconds (24-hour clock).
 * Example: "2026-12-30 13:38:47" -> "30 Des 2026, 13:38:47"
 * If dateStr is date-only (YYYY-MM-DD), optionally extracts HH:MM:SS from timeFallback.
 */
export function formatDateTime(dateStr, timeFallback = null) {
  if (!dateStr) return '-';
  const raw = String(dateStr).trim();
  const extractTime = (val) => {
    if (!val) return null;
    const match = String(val).trim().match(/(?:T|\s)(\d{2}:\d{2}:\d{2})/);
    return match ? match[1] : null;
  };
  const datePart = raw.slice(0, 10);
  const formattedDate = formatDate(datePart === raw ? raw : datePart);
  const timePart = extractTime(raw) || extractTime(timeFallback);
  return timePart ? `${formattedDate}, ${timePart}` : formattedDate;
}

/**
 * Calculate Truck Volume (Kubikasi) from Dimensions and Correction
 * P, L, T in cm. Koreksi Tinggi (K) in cm.
 * Tinggi Koreksi (TK) = T + K (or T - K based on decrement)
 * Volume (m3) = (P * L * TK) / 1,000,000
 */
export function calculateKubikasi(panjangCm, lebarCm, tinggiCm, koreksiCm = 0) {
  const p = Number(panjangCm) || 0;
  const l = Number(lebarCm) || 0;
  const t = Number(tinggiCm) || 0;
  const k = Number(koreksiCm) || 0;

  const tinggiHasilKoreksi = Math.max(0, t + k);
  const volumeDefault = (p * l * t) / 1000000;
  const volumeAkhir = (p * l * tinggiHasilKoreksi) / 1000000;

  return {
    tinggiHasilKoreksi,
    volumeDefault: Number(volumeDefault.toFixed(2)),
    volumeAkhir: Number(volumeAkhir.toFixed(2)),
  };
}

/**
 * Convert number into Indonesian spoken words (Terbilang)
 * Example: 5611200 -> "Lima Juta Enam Ratus Sebelas Ribu Dua Ratus"
 */
export function terbilang(n) {
  n = Math.floor(Math.abs(Number(n) || 0));
  if (n === 0) return 'Nol';
  const satuan = ['', 'Satu', 'Dua', 'Tiga', 'Empat', 'Lima', 'Enam', 'Tujuh', 'Delapan', 'Sembilan', 'Sepuluh', 'Sebelas'];

  if (n < 12) return satuan[n];
  if (n < 20) return terbilang(n - 10) + ' Belas';
  if (n < 100) return terbilang(Math.floor(n / 10)) + ' Puluh' + (n % 10 !== 0 ? ' ' + terbilang(n % 10) : '');
  if (n < 200) return 'Seratus' + (n - 100 !== 0 ? ' ' + terbilang(n - 100) : '');
  if (n < 1000) return terbilang(Math.floor(n / 100)) + ' Ratus' + (n % 100 !== 0 ? ' ' + terbilang(n % 100) : '');
  if (n < 2000) return 'Seribu' + (n - 1000 !== 0 ? ' ' + terbilang(n - 1000) : '');
  if (n < 1000000) return terbilang(Math.floor(n / 1000)) + ' Ribu' + (n % 1000 !== 0 ? ' ' + terbilang(n % 1000) : '');
  if (n < 1000000000) return terbilang(Math.floor(n / 1000000)) + ' Juta' + (n % 1000000 !== 0 ? ' ' + terbilang(n % 1000000) : '');
  if (n < 1000000000000) return terbilang(Math.floor(n / 1000000000)) + ' Miliar' + (n % 1000000000 !== 0 ? ' ' + terbilang(n % 1000000000) : '');
  return terbilang(Math.floor(n / 1000000000000)) + ' Triliun' + (n % 1000000000000 !== 0 ? ' ' + terbilang(n % 1000000000000) : '');
}

/**
 * Format total currency into Indonesian words with "Rupiah"
 * Example: 5611200 -> "Lima Juta Enam Ratus Sebelas Ribu Dua Ratus Rupiah"
 */
export function terbilangRupiah(amount) {
  const num = Number(amount) || 0;
  if (num === 0) return 'Nol Rupiah';
  const absNum = Math.abs(num);
  const prefix = num < 0 ? 'Minus ' : '';
  const intPart = Math.floor(absNum);
  const decCount = countDecimalPlaces(absNum);
  if (decCount === 0) {
    return `${prefix}${terbilang(intPart)} Rupiah`;
  }
  const fixedStr = absNum.toFixed(decCount);
  const fracStr = fixedStr.split('.')[1] || '';
  const digitWords = ['Nol', 'Satu', 'Dua', 'Tiga', 'Empat', 'Lima', 'Enam', 'Tujuh', 'Delapan', 'Sembilan'];
  const fracWords = fracStr.split('').map((ch) => digitWords[Number(ch)] || ch).join(' ');
  return `${prefix}${terbilang(intPart)} Koma ${fracWords} Rupiah`;
}

/**
 * Format date to standard Indonesian DD/MM/YYYY
 * Example: "2026-11-17" -> "17/11/2026"
 */
export function formatDateIndo(dateStr) {
  if (!dateStr) return '-';
  const parts = String(dateStr).slice(0, 10).split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
}

/**
 * Format timestamp to audit print format: DD/MM/YYYY HH:mm:ss WIB
 * Example: "21/11/2026 09:45:12 WIB"
 */
export function formatDateTimeWib(dateObj = new Date()) {
  const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
  if (isNaN(d.getTime())) return '-';
  
  const pad = (n) => String(n).padStart(2, '0');
  const day = pad(d.getDate());
  const month = pad(d.getMonth() + 1);
  const year = d.getFullYear();
  const hours = pad(d.getHours());
  const minutes = pad(d.getMinutes());
  const seconds = pad(d.getSeconds());

  return `${day}/${month}/${year} ${hours}:${minutes}:${seconds} WIB`;
}

/**
 * Return current/given date formatted as YYYY-MM-DD in WIB (Asia/Jakarta, UTC+7)
 */
export function getWibDateString(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

/**
 * Return current/given time formatted as HH:mm in WIB (Asia/Jakarta, UTC+7)
 */
export function getWibTimeString(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

/**
 * Return the last calendar day of the month for a YYYY-MM-DD date string (UTC-safe, leap-year aware).
 * Example: "2026-01-03" -> "2026-01-31", "2028-02-01" -> "2028-02-29".
 */
export function getLastDayOfMonth(dateStr) {
  if (!dateStr) return null;
  const trimmed = String(dateStr).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const [y, m] = trimmed.split('-').map(Number);
  const lastDt = new Date(Date.UTC(y, m, 0));
  const ly = lastDt.getUTCFullYear();
  const lm = String(lastDt.getUTCMonth() + 1).padStart(2, '0');
  const ld = String(lastDt.getUTCDate()).padStart(2, '0');
  return `${ly}-${lm}-${ld}`;
}

/**
 * Derive { notaDate, expenseDate } for a GI (Surat Jalan) object.
 * notaDate uses notaDate || tanggalGi || date portion of tanggalDibuat.
 */
export function deriveGiDates(gi) {
  if (!gi) return { notaDate: null, expenseDate: null };
  const raw = gi.notaDate || gi.tanggalGi || String(gi.tanggalDibuat || '').slice(0, 10);
  const notaDate = raw ? String(raw).trim().slice(0, 10) : null;
  if (!notaDate || !/^\d{4}-\d{2}-\d{2}$/.test(notaDate)) {
    return { notaDate: notaDate || null, expenseDate: gi.expenseDate || null };
  }
  return {
    notaDate,
    expenseDate: gi.expenseDate || getLastDayOfMonth(notaDate),
  };
}

/**
 * Summarizes an array of YYYY-MM-DD strings into a single formatted date or range summary.
 * Returns { label, min, max, count, isRange } using formatDate (DD MMM YYYY).
 */
export function summarizeDateRange(dates = [], formatter = formatDate) {
  const unique = [...new Set(dates.map((d) => String(d || '').trim().slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
  if (unique.length === 0) {
    return { label: '-', min: null, max: null, count: 0, isRange: false };
  }
  if (unique.length === 1) {
    return { label: formatter(unique[0]), min: unique[0], max: unique[0], count: 1, isRange: false };
  }
  return {
    label: `${formatter(unique[0])} – ${formatter(unique[unique.length - 1])}`,
    min: unique[0],
    max: unique[unique.length - 1],
    count: unique.length,
    isRange: true,
  };
}


