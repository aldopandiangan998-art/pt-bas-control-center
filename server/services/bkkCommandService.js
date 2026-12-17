/**
 * server/services/bkkCommandService.js
 * Temporary command-based integration layer for Cashout (BKK) external software uploads.
 * Each command function encapsulates the future API call to the respective system
 * (Journal Program and Financial Management Program) so it can be replaced with
 * HTTP client integration without changing the BKK workflow or validation sequence.
 */
import { getWibDateTime } from '../timeUtils.js';

function buildCommandRef(prefix, bkkId) {
  const ts = Date.now().toString(36).toUpperCase();
  return `${prefix}-CMD-${bkkId}-${ts}`;
}

/**
 * Execute dummy command to upload Cashout (BKK) data to the Journal Program.
 * @param {{ bkk: object, actor: object }} params
 */
export function runUploadToJournalCommand({ bkk, actor }) {
  const executedAt = getWibDateTime();
  return {
    command: 'UPLOAD_JOURNAL_PROGRAM',
    status: 'SUCCESS',
    mode: 'DUMMY_COMMAND',
    bkkId: bkk.id,
    nomorBKK: bkk.nomorBKK,
    externalRef: buildCommandRef('JRN', bkk.id),
    executedAt,
    executedBy: actor?.name || 'System',
  };
}

/**
 * Execute dummy command to upload Cashout (BKK) data to the Financial Management Program.
 * @param {{ bkk: object, actor: object }} params
 */
export function runUploadToFinanceCommand({ bkk, actor }) {
  const executedAt = getWibDateTime();
  return {
    command: 'UPLOAD_FINANCIAL_MANAGEMENT',
    status: 'SUCCESS',
    mode: 'DUMMY_COMMAND',
    bkkId: bkk.id,
    nomorBKK: bkk.nomorBKK,
    externalRef: buildCommandRef('FIN', bkk.id),
    executedAt,
    executedBy: actor?.name || 'System',
  };
}

/**
 * Execute dummy command to upload Invoice data to the Journal Program.
 * @param {{ invoice: object, actor: object }} params
 */
export function runUploadInvoiceToJournalCommand({ invoice, actor }) {
  const executedAt = getWibDateTime();
  return {
    command: 'UPLOAD_JOURNAL_PROGRAM',
    status: 'SUCCESS',
    mode: 'DUMMY_COMMAND',
    invoiceId: invoice.id,
    nomorInvoice: invoice.nomorInvoice,
    externalRef: buildCommandRef('JRN-INV', invoice.id),
    executedAt,
    executedBy: actor?.name || 'System',
  };
}

/**
 * Execute dummy command to upload Invoice data to the Financial Management Program.
 * @param {{ invoice: object, actor: object }} params
 */
export function runUploadInvoiceToFinanceCommand({ invoice, actor }) {
  const executedAt = getWibDateTime();
  return {
    command: 'UPLOAD_FINANCIAL_MANAGEMENT',
    status: 'SUCCESS',
    mode: 'DUMMY_COMMAND',
    invoiceId: invoice.id,
    nomorInvoice: invoice.nomorInvoice,
    externalRef: buildCommandRef('FIN-INV', invoice.id),
    executedAt,
    executedBy: actor?.name || 'System',
  };
}
