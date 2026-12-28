/**
 * server/services/auditService.js
 * Append-only audit log writers executed inside caller transactions.
 */
import { getWibDateTime } from '../timeUtils.js';

function normalizeActor(actor) {
  if (!actor) {
    return { actorId: null, actorName: 'SYSTEM', actorRole: 'SYSTEM' };
  }
  const rawId = actor.id;
  let actorId = null;
  if (rawId !== null && rawId !== undefined && rawId !== '') {
    const n = Number(rawId);
    if (Number.isInteger(n) && n > 0) actorId = n;
  }
  return {
    actorId,
    actorName: actor.name || 'SYSTEM',
    actorRole: String(actor.role || 'ADMIN').toUpperCase(),
  };
}

export function writeJurnalAudit(db, { jurnalId, action, actor, reason = null, details = null }) {
  const now = getWibDateTime();
  const { actorId, actorName, actorRole } = normalizeActor(actor);
  db.prepare(`
    INSERT INTO jurnal_audit_logs (jurnalId, action, actorId, actorName, actorRole, reason, details, "timestamp", created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(jurnalId, action, actorId, actorName, actorRole, reason, details ? JSON.stringify(details) : null, now, now);
}

export function writeBkkAudit(db, { bkkId, action, actor, reason = null, details = null }) {
  const now = getWibDateTime();
  const { actorId, actorName, actorRole } = normalizeActor(actor);
  db.prepare(`
    INSERT INTO bkk_audit_logs (bkkId, action, actorId, actorName, actorRole, reason, details, "timestamp", created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(bkkId, action, actorId, actorName, actorRole, reason, details ? JSON.stringify(details) : null, now, now);
}

export function writeInvoiceAudit(db, { invoiceId, action, actor, reason = null, details = null }) {
  const now = getWibDateTime();
  const { actorId, actorName, actorRole } = normalizeActor(actor);
  db.prepare(`
    INSERT INTO invoice_audit_logs (invoiceId, action, actorId, actorName, actorRole, reason, details, "timestamp", created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(invoiceId, action, actorId, actorName, actorRole, reason, details ? JSON.stringify(details) : null, now, now);
}
