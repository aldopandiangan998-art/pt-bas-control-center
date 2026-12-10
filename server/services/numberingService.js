/**
 * server/services/numberingService.js
 * Atomic sequence numbering for RO (RO-<PREFIX>-<MMYYYY>-<NNN>), BKK (CO/YYYY/MM/NNNN),
 * Invoice (INV/YYYY/MM/NNNN), and Bupot (BUPOT-21/BAS/YYYY/MM/NNNN, BUPOT-23/BAS/YYYY/MM/NNNN)
 * inside BEGIN IMMEDIATE transactions (R-NO-01 / V-01).
 */
import { HttpError, getWibDate, getWibPeriode } from '../timeUtils.js';

const PREFIX_PATTERNS = {
  CO: (year, month, seq) => `CO/${year}/${month}/${seq}`,
  INV: (year, month, seq) => `INV/${year}/${month}/${seq}`,
  BP21: (year, month, seq) => `BUPOT-21/BAS/${year}/${month}/${seq}`,
  BP23: (year, month, seq) => `BUPOT-23/BAS/${year}/${month}/${seq}`,
};

export function getCustomerPrefix(customer) {
  if (!customer) return 'GEN';
  if (customer.kodePrefix && String(customer.kodePrefix).trim()) {
    const cleanPrefix = String(customer.kodePrefix)
      .trim()
      .toUpperCase()
      .replace(/[^A-Za-z0-9]/g, '');
    if (cleanPrefix) return cleanPrefix;
  }
  const cleanName = String(customer.name || '')
    .replace(/\b(PT|CV|UD|FA|KOP|TBK|PERSERO)\b/gi, '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase();
  return cleanName.slice(0, 4) || 'GEN';
}

/**
 * Generates atomic RO number: RO-<PREFIX>-<MMYYYY>-<NNN> (e.g. RO-LW-112026-001).
 * Uses MMYYYY from tanggalRO (or current WIB month/year), incremented inside BEGIN IMMEDIATE.
 */
export function generateNomorRO(db, customer, tanggalRO) {
  const refDate =
    typeof tanggalRO === 'string' && /^\d{4}-\d{2}-\d{2}/.test(tanggalRO.trim())
      ? tanggalRO.trim()
      : getWibDate();
  const yyyy = refDate.slice(0, 4);
  const mm = refDate.slice(5, 7);
  if (!/^\d{4}$/.test(yyyy) || !/^\d{2}$/.test(mm)) {
    throw new HttpError(400, 'Tanggal RO tidak valid untuk penomoran.');
  }
  const monthYear = `${mm}${yyyy}`;
  const prefix = getCustomerPrefix(customer);

  const rows = db
    .prepare('SELECT nomorRO FROM ro WHERE nomorRO LIKE ?')
    .all(`%-${monthYear}-%`);

  let maxSeq = 0;
  const rx = new RegExp(`-${monthYear}-(\\d+)$`);
  for (const r of rows) {
    const m = rx.exec(r.nomorRO || '');
    if (m) {
      const n = Number(m[1]);
      if (n > maxSeq) maxSeq = n;
    }
  }
  const nextSeq = String(maxSeq + 1).padStart(3, '0');
  return `RO-${prefix}-${monthYear}-${nextSeq}`;
}

/**
 * Atomically increments doc_sequence for (jenis, periode) and formats document number.
 * Must be called inside BEGIN IMMEDIATE.
 */
export function nextSequenceNumber(db, jenis, dateOrPeriode) {
  if (!PREFIX_PATTERNS[jenis]) {
    throw new HttpError(400, `Jenis sequence "${jenis}" tidak valid.`);
  }
  const periode =
    typeof dateOrPeriode === 'string' && /^\d{4}-\d{2}$/.test(dateOrPeriode)
      ? dateOrPeriode
      : getWibPeriode(dateOrPeriode);

  const [year, month] = periode.split('-');
  const row = db
    .prepare(`
      INSERT INTO doc_sequence (jenis, periode, lastNumber)
      VALUES (?, ?, 1)
      ON CONFLICT (jenis, periode)
      DO UPDATE SET lastNumber = lastNumber + 1
      RETURNING lastNumber
    `)
    .get(jenis, periode);

  const seqStr = String(row.lastNumber).padStart(4, '0');
  return {
    periode,
    lastNumber: row.lastNumber,
    number: PREFIX_PATTERNS[jenis](year, month, seqStr),
  };
}
