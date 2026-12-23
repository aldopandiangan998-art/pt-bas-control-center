/**
 * server/services/numberingService.js
 * Atomic sequence numbering for RO (RO/BAS/YYYY/MM/NNN), SJ (SJ/BAS/YYYY/MM/NNN),
 * BKK (CO/BAS/YYYY/MM/NNN), Invoice (INV/BAS/YYYY/MM/NNN),
 * and Bupot (BUPOT-21/BAS/YYYY/MM/NNN, BUPOT-23/BAS/YYYY/MM/NNN)
 * inside BEGIN IMMEDIATE transactions (R-NO-01 / V-01).
 */
import { HttpError, getWibDate, getWibPeriode } from '../timeUtils.js';

const PREFIX_PATTERNS = {
  RO: (year, month, seq) => `RO/BAS/${year}/${month}/${seq}`,
  SJ: (year, month, seq) => `SJ/BAS/${year}/${month}/${seq}`,
  CO: (year, month, seq) => `CO/BAS/${year}/${month}/${seq}`,
  INV: (year, month, seq) => `INV/BAS/${year}/${month}/${seq}`,
  BP21: (year, month, seq) => `BUPOT-21/BAS/${year}/${month}/${seq}`,
  BP23: (year, month, seq) => `BUPOT-23/BAS/${year}/${month}/${seq}`,
  FIN: (year, month, seq) => `FIN/BAS/${year}/${month}/${seq}`,
  JRN: (year, month, seq) => `JRN/BAS/${year}/${month}/${seq}`,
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
 * Generates atomic RO number: RO/BAS/YYYY/MM/NNN (e.g. RO/BAS/2026/12/001).
 * Uses YYYY-MM from tanggalRO (or current WIB month/year), incremented inside BEGIN IMMEDIATE.
 */
export function generateNomorRO(db, _customer, tanggalRO) {
  const refDate =
    typeof tanggalRO === 'string' && /^\d{4}-\d{2}-\d{2}/.test(tanggalRO.trim())
      ? tanggalRO.trim()
      : getWibDate();
  const yyyy = refDate.slice(0, 4);
  const mm = refDate.slice(5, 7);
  if (!/^\d{4}$/.test(yyyy) || !/^\d{2}$/.test(mm)) {
    throw new HttpError(400, 'Tanggal RO tidak valid untuk penomoran.');
  }
  return nextSequenceNumber(db, 'RO', `${yyyy}-${mm}`).number;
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

  const seqStr = String(row.lastNumber).padStart(3, '0');
  return {
    periode,
    lastNumber: row.lastNumber,
    number: PREFIX_PATTERNS[jenis](year, month, seqStr),
  };
}
