/**
 * server/services/bkkCommandService.js
 * Temporary command-based integration layer for Cashout (BKK) external software uploads.
 * Each command function encapsulates the future API call to the respective system
 * (Journal Program and Financial Management Program) so it can be replaced with
 * HTTP client integration without changing the BKK workflow or validation sequence.
 */
import crypto from 'crypto';
import { getWibDate, getWibDateTime } from '../timeUtils.js';
import { nextSequenceNumber } from './numberingService.js';

function buildCommandRef(db, jenis, fallbackPrefix, entityId, suffix = null) {
  if (db) {
    return nextSequenceNumber(db, jenis).number;
  }
  const ts = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  const cleanSuffix = suffix ? `-${String(suffix).replace(/[^A-Za-z0-9]/g, '').toUpperCase()}` : '';
  return `${fallbackPrefix}-CMD-${entityId}${cleanSuffix}-${ts}-${rand}`;
}

/**
 * Execute dummy command to upload Cashout (BKK) data to the Journal Program.
 * @param {{ db?: object, bkk: object, actor: object }} params
 */
export function runUploadToJournalCommand({ db, bkk, actor }) {
  const executedAt = getWibDateTime();
  return {
    command: 'UPLOAD_JOURNAL_PROGRAM',
    status: 'SUCCESS',
    mode: 'DUMMY_COMMAND',
    bkkId: bkk.id,
    nomorBKK: bkk.nomorBKK,
    externalRef: buildCommandRef(db, 'JRN', 'JRN', bkk.id),
    executedAt,
    executedBy: actor?.name || 'System',
  };
}

/**
 * Execute dummy command to upload Cashout (BKK) data to the Financial Management Program.
 * @param {{ db?: object, bkk: object, actor: object }} params
 */
export function runUploadToFinanceCommand({ db, bkk, actor }) {
  const executedAt = getWibDateTime();
  const financePaidDate = getWibDate();
  return {
    command: 'UPLOAD_FINANCIAL_MANAGEMENT',
    status: 'SUCCESS',
    mode: 'DUMMY_COMMAND',
    bkkId: bkk.id,
    nomorBKK: bkk.nomorBKK,
    externalRef: buildCommandRef(db, 'FIN', 'FIN', bkk.id),
    executedAt,
    executedBy: actor?.name || 'System',
    financeApprovedBy: 'Admin Keuangan (Platform Eksternal)',
    financePaidDate,
  };
}

/**
 * Execute dummy command to request approval from the Financial Management Program
 * for a Cashout (BKK) covering both Finance and Journal entries.
 * Replace this body with an HTTP request to the external Finance API when ready.
 * @param {{ db?: object, bkk: object, actor: object }} params
 */
export function runRequestFinanceApprovalCommand({ bkk, actor, group = null }) {
  const requestedAt = getWibDateTime();
  const suffix = group?.isMultiMonth ? group.periode : null;
  return {
    command: 'REQUEST_FINANCE_APPROVAL',
    status: 'PENDING_APPROVAL',
    mode: 'DUMMY_COMMAND',
    bkkId: bkk.id,
    nomorBKK: group?.noDokumen || bkk.nomorBKK,
    periode: group?.periode || null,
    requestRef: buildCommandRef(null, 'REQ', 'REQ-FIN', bkk.id, suffix),
    requestedAt,
    requestedBy: actor?.name || 'System',
  };
}

/**
 * Execute dummy command to upload Invoice data to the Journal Program.
 * @param {{ db?: object, invoice: object, actor: object }} params
 */
export function runUploadInvoiceToJournalCommand({ db, invoice, actor }) {
  const executedAt = getWibDateTime();
  return {
    command: 'UPLOAD_JOURNAL_PROGRAM',
    status: 'SUCCESS',
    mode: 'DUMMY_COMMAND',
    invoiceId: invoice.id,
    nomorInvoice: invoice.nomorInvoice,
    externalRef: buildCommandRef(db, 'JRN', 'JRN-INV', invoice.id),
    executedAt,
    executedBy: actor?.name || 'System',
  };
}

/**
 * Execute dummy command to upload Invoice data to the Financial Management Program.
 * @param {{ db?: object, invoice: object, actor: object }} params
 */
export function runUploadInvoiceToFinanceCommand({ db, invoice, actor }) {
  const executedAt = getWibDateTime();
  return {
    command: 'UPLOAD_FINANCIAL_MANAGEMENT',
    status: 'SUCCESS',
    mode: 'DUMMY_COMMAND',
    invoiceId: invoice.id,
    nomorInvoice: invoice.nomorInvoice,
    externalRef: buildCommandRef(db, 'FIN', 'FIN-INV', invoice.id),
    executedAt,
    executedBy: actor?.name || 'System',
  };
}
