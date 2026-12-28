/**
 * server/services/jurnalService.js
 * Jurnal Harian Lock (MANUAL / OTOMATIS), Unlock (SUPERADMIN + reason + active doc check),
 * Option C paired JASA_ANGKUT derivation into jurnal_material,
 * and automatic RO completion evaluation (SELESAI <-> APPROVED on D-41).
 */
import {
  HttpError,
  calcLineAmount,
  deriveGiDates,
  fromX100,
  getWibDate,
  getWibDateTime,
  runInTx,
} from '../timeUtils.js';
import { writeJurnalAudit } from './auditService.js';

export const SYSTEM_SCHEDULER_ACTOR = {
  id: null,
  name: 'SYSTEM_SCHEDULER',
  role: 'SYSTEM',
};

function enrichJurnalRow(db, row) {
  if (!row) return null;

  // For LOCKED jurnals use materialized jurnal_material; for OPEN jurnals compute live preview from non-cancelled GIs
  let lines = [];
  if (row.statusLock === 'LOCKED') {
    lines = db
      .prepare(`
        SELECT
          jm.*,
          rm.parentRoMaterialId,
          rm.targetVolumeX100,
          rm.kenaPpn,
          rm.urutan,
          m.id AS materialId,
          m.name AS materialNama,
          COALESCE(m.itemType, 'MATERIAL') AS itemType,
          m.pphRate AS materialPphRate,
          (SELECT bl.bkkId FROM bkk_line bl WHERE bl.jurnalMaterialId = jm.id AND bl.aktif = 1 LIMIT 1) AS activeBkkId,
          (SELECT b.nomorBKK FROM bkk_line bl JOIN bkk b ON b.id = bl.bkkId WHERE bl.jurnalMaterialId = jm.id AND bl.aktif = 1 LIMIT 1) AS activeNomorBkk,
          (SELECT il.invoiceId FROM invoice_line il WHERE il.jurnalMaterialId = jm.id AND il.aktif = 1 LIMIT 1) AS activeInvoiceId,
          (SELECT i.nomorInvoice FROM invoice_line il JOIN invoice i ON i.id = il.invoiceId WHERE il.jurnalMaterialId = jm.id AND il.aktif = 1 LIMIT 1) AS activeNomorInvoice
        FROM jurnal_material jm
        JOIN ro_material rm ON rm.id = jm.roMaterialId
        JOIN materials m ON m.id = rm.materialId
        WHERE jm.jurnalId = ? AND jm.volumeX100 > 0
        ORDER BY rm.urutan ASC, jm.id ASC
      `)
      .all(row.id)
      .map((l) => ({
        ...l,
        volume: fromX100(l.volumeX100),
        hargaBeli: fromX100(l.hargaBeliX100),
        hargaJual: fromX100(l.hargaJualX100),
      }));
  } else {
    const liveRoots = db
      .prepare(`
        SELECT
          rm.*,
          m.name AS materialNama,
          COALESCE(m.itemType, 'MATERIAL') AS itemType,
          m.pphRate AS materialPphRate,
          COUNT(CASE WHEN sj.status IN ('SEMENTARA', 'RESMI') THEN 1 END) AS jumlahSj,
          COALESCE(SUM(CASE WHEN sj.status IN ('SEMENTARA', 'RESMI') THEN sj.volumeX100 ELSE 0 END), 0) AS volumeX100
        FROM ro_material rm
        JOIN materials m ON m.id = rm.materialId
        LEFT JOIN surat_jalan sj ON sj.roMaterialId = rm.id AND sj.jurnalId = ?
        WHERE rm.roId = ? AND rm.parentRoMaterialId IS NULL
        GROUP BY rm.id
        HAVING volumeX100 > 0
        ORDER BY rm.urutan ASC, rm.id ASC
      `)
      .all(row.id, row.roId);

    const childrenByParent = new Map(
      db
        .prepare(`
          SELECT
            rm.*,
            m.name AS materialNama,
            COALESCE(m.itemType, 'MATERIAL') AS itemType,
            m.pphRate AS materialPphRate
          FROM ro_material rm
          JOIN materials m ON m.id = rm.materialId
          WHERE rm.roId = ? AND rm.parentRoMaterialId IS NOT NULL
        `)
        .all(row.roId)
        .map((c) => [c.parentRoMaterialId, c])
    );

    for (const root of liveRoots) {
      const vol = Number(root.volumeX100 || 0);
      lines.push({
        id: null,
        jurnalId: row.id,
        roMaterialId: root.id,
        parentRoMaterialId: null,
        materialId: root.materialId,
        materialNama: root.materialNama,
        itemType: root.itemType,
        jumlahSj: Number(root.jumlahSj || 0),
        volumeX100: vol,
        volume: fromX100(vol),
        hargaBeliX100: root.hargaBeliX100,
        hargaBeli: fromX100(root.hargaBeliX100),
        hargaJualX100: root.hargaJualX100,
        hargaJual: fromX100(root.hargaJualX100),
        nominalBeli: calcLineAmount(vol, root.hargaBeliX100),
        nominalJual: calcLineAmount(vol, root.hargaJualX100),
        kenaPpn: root.kenaPpn,
        activeBkkId: null,
        activeNomorBkk: null,
        activeInvoiceId: null,
        activeNomorInvoice: null,
      });

      const child = childrenByParent.get(root.id);
      if (child) {
        lines.push({
          id: null,
          jurnalId: row.id,
          roMaterialId: child.id,
          parentRoMaterialId: root.id,
          materialId: child.materialId,
          materialNama: child.materialNama,
          itemType: child.itemType,
          jumlahSj: Number(root.jumlahSj || 0),
          volumeX100: vol,
          volume: fromX100(vol),
          hargaBeliX100: child.hargaBeliX100,
          hargaBeli: fromX100(child.hargaBeliX100),
          hargaJualX100: child.hargaJualX100,
          hargaJual: fromX100(child.hargaJualX100),
          nominalBeli: calcLineAmount(vol, child.hargaBeliX100),
          nominalJual: calcLineAmount(vol, child.hargaJualX100),
          kenaPpn: child.kenaPpn,
          activeBkkId: null,
          activeNomorBkk: null,
          activeInvoiceId: null,
          activeNomorInvoice: null,
        });
      }
    }
  }

  let parsedGiIds = null;
  if (row.statusLock === 'LOCKED' && row.giRecap) {
    try {
      const arr = JSON.parse(row.giRecap);
      if (Array.isArray(arr)) parsedGiIds = arr.map((id) => Number(id)).filter((id) => Number.isFinite(id));
    } catch {
      parsedGiIds = null;
    }
  }

  const sjRawRows =
    parsedGiIds && parsedGiIds.length > 0
      ? db
          .prepare(`
            SELECT
              sj.*,
              m.name AS materialNama
            FROM surat_jalan sj
            JOIN ro_material rm ON rm.id = sj.roMaterialId
            JOIN materials m ON m.id = rm.materialId
            WHERE sj.id IN (${parsedGiIds.map(() => '?').join(',')})
            ORDER BY sj.id ASC
          `)
          .all(...parsedGiIds)
      : parsedGiIds && parsedGiIds.length === 0
      ? []
      : db
          .prepare(`
            SELECT
              sj.*,
              m.name AS materialNama
            FROM surat_jalan sj
            JOIN ro_material rm ON rm.id = sj.roMaterialId
            JOIN materials m ON m.id = rm.materialId
            WHERE sj.jurnalId = ?
            ORDER BY sj.id ASC
          `)
          .all(row.id);

  // Lookup active BKK linkage per GI (either per-GI line or legacy whole-journal line)
  const sjActiveBkkMap = new Map();
  if (sjRawRows.length > 0 && row.statusLock === 'LOCKED') {
    const sjIds = sjRawRows.map((s) => s.id);
    const perGiBkks = db
      .prepare(`
        SELECT bl.suratJalanId, b.id AS bkkId, b.nomorBKK
        FROM bkk_line bl
        JOIN bkk b ON b.id = bl.bkkId
        WHERE bl.aktif = 1 AND bl.suratJalanId IN (${sjIds.map(() => '?').join(',')})
      `)
      .all(...sjIds);
    for (const pb of perGiBkks) {
      if (!sjActiveBkkMap.has(pb.suratJalanId)) {
        sjActiveBkkMap.set(pb.suratJalanId, { bkkId: pb.bkkId, nomorBKK: pb.nomorBKK });
      }
    }
    const wholeBkks = db
      .prepare(`
        SELECT jm.roMaterialId, b.id AS bkkId, b.nomorBKK
        FROM bkk_line bl
        JOIN jurnal_material jm ON jm.id = bl.jurnalMaterialId
        JOIN bkk b ON b.id = bl.bkkId
        WHERE bl.aktif = 1 AND bl.suratJalanId IS NULL AND jm.jurnalId = ?
      `)
      .all(row.id);
    const wholeByRoMat = new Map();
    for (const wb of wholeBkks) {
      if (!wholeByRoMat.has(wb.roMaterialId)) {
        wholeByRoMat.set(wb.roMaterialId, { bkkId: wb.bkkId, nomorBKK: wb.nomorBKK });
      }
    }
    for (const s of sjRawRows) {
      if (!sjActiveBkkMap.has(s.id) && wholeByRoMat.has(s.roMaterialId)) {
        sjActiveBkkMap.set(s.id, wholeByRoMat.get(s.roMaterialId));
      }
    }
  }

  const sjRows = sjRawRows.map((s) => {
    const { notaDate, expenseDate } = deriveGiDates(s);
    const bkkLink = sjActiveBkkMap.get(s.id) || null;
    return {
      ...s,
      volume: fromX100(s.volumeX100),
      notaDate,
      expenseDate,
      activeBkkId: bkkLink?.bkkId || null,
      activeNomorBkk: bkkLink?.nomorBKK || null,
      isCashedOut: Boolean(bkkLink),
    };
  });

  const auditLogs = db
    .prepare('SELECT * FROM jurnal_audit_logs WHERE jurnalId = ? ORDER BY id DESC')
    .all(row.id);

  const blocking = getBlockingDocsForJurnal(db, row.id);
  const totalVolumeX100 = sjRows
    .filter((s) => s.status !== 'DIBATALKAN')
    .reduce((sum, s) => sum + Number(s.volumeX100 || 0), 0);
  const activeSjCount = sjRows.filter((s) => s.status !== 'DIBATALKAN').length;
  const totalNominalBeli = lines.reduce((sum, l) => sum + Number(l.nominalBeli || 0), 0);
  const totalNominalJual = lines.reduce((sum, l) => sum + Number(l.nominalJual || 0), 0);

  return {
    ...row,
    giRecap: parsedGiIds,
    lines,
    suratJalan: sjRows,
    auditLogs,
    activeSjCount,
    totalVolumeX100,
    totalVolume: fromX100(totalVolumeX100),
    totalNominalBeli,
    totalNominalJual,
    hasActiveBkk: blocking.bkk.length > 0,
    hasActiveInvoice: blocking.invoices.length > 0,
    blockingDocs: blocking,
  };
}

export function getBlockingDocsForJurnal(db, jurnalId) {
  const bkk = db
    .prepare(`
      SELECT DISTINCT b.id, b.nomorBKK, b.status, b.tanggal
      FROM bkk_line bl
      JOIN jurnal_material jm ON jm.id = bl.jurnalMaterialId
      JOIN bkk b ON b.id = bl.bkkId
      WHERE jm.jurnalId = ? AND bl.aktif = 1
      ORDER BY b.id ASC
    `)
    .all(Number(jurnalId));

  const invoices = db
    .prepare(`
      SELECT DISTINCT i.id, i.nomorInvoice, i.status, i.statusBayar, i.tanggal
      FROM invoice_line il
      JOIN jurnal_material jm ON jm.id = il.jurnalMaterialId
      JOIN invoice i ON i.id = il.invoiceId
      WHERE jm.jurnalId = ? AND il.aktif = 1
      ORDER BY i.id ASC
    `)
    .all(Number(jurnalId));

  return { bkk, invoices };
}

export function listJurnals(db, filters = {}) {
  const clauses = [];
  const params = [];

  if (filters.roId) {
    clauses.push('j.roId = ?');
    params.push(Number(filters.roId));
  }
  if (filters.statusLock) {
    clauses.push('j.statusLock = ?');
    params.push(String(filters.statusLock).toUpperCase());
  }
  if (filters.tanggal) {
    clauses.push('j.tanggal = ?');
    params.push(filters.tanggal);
  }
  if (filters.startDate) {
    clauses.push('j.tanggal >= ?');
    params.push(filters.startDate);
  }
  if (filters.endDate) {
    clauses.push('j.tanggal <= ?');
    params.push(filters.endDate);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(`
      SELECT
        j.*,
        r.nomorRO,
        r.nomorPoCustomer,
        r.jenisRO,
        r.status AS roStatus,
        r.customerId,
        r.supplierId,
        c.name AS customerNama,
        s.name AS supplierNama
      FROM jurnal j
      JOIN ro r ON r.id = j.roId
      JOIN customers c ON c.id = r.customerId
      LEFT JOIN suppliers s ON s.id = r.supplierId
      ${where}
      ORDER BY j.tanggal DESC, j.id DESC
    `)
    .all(...params);

  return rows.map((row) => enrichJurnalRow(db, row));
}

export function getJurnalDetail(db, jurnalId) {
  const row = db
    .prepare(`
      SELECT
        j.*,
        r.nomorRO,
        r.nomorPoCustomer,
        r.jenisRO,
        r.status AS roStatus,
        r.customerId,
        r.supplierId,
        c.name AS customerNama,
        s.name AS supplierNama
      FROM jurnal j
      JOIN ro r ON r.id = j.roId
      JOIN customers c ON c.id = r.customerId
      LEFT JOIN suppliers s ON s.id = r.supplierId
      WHERE j.id = ?
    `)
    .get(Number(jurnalId));

  if (!row) throw new HttpError(404, 'Jurnal tidak ditemukan.');
  return enrichJurnalRow(db, row);
}

function evaluateRoCompletionOnLock(db, roId, now) {
  const ro = db.prepare('SELECT id, status FROM ro WHERE id = ?').get(roId);
  if (!ro || ro.status !== 'APPROVED') return false;

  const pendingCounts = db
    .prepare(`
      SELECT
        (SELECT COUNT(*) FROM surat_jalan WHERE roId = ? AND status = 'SEMENTARA') AS sementaraCount,
        (SELECT COUNT(*) FROM jurnal WHERE roId = ? AND statusLock = 'OPEN') AS openJurnalCount
    `)
    .get(roId, roId);

  if (Number(pendingCounts.sementaraCount) > 0 || Number(pendingCounts.openJurnalCount) > 0) {
    return false;
  }

  const itemsCheck = db
    .prepare(`
      SELECT
        rm.id,
        rm.targetVolumeX100,
        COALESCE(SUM(CASE WHEN sj.status = 'RESMI' THEN sj.volumeX100 ELSE 0 END), 0) AS resmiVolumeX100
      FROM ro_material rm
      LEFT JOIN surat_jalan sj ON sj.roMaterialId = rm.id
      WHERE rm.roId = ? AND rm.parentRoMaterialId IS NULL
      GROUP BY rm.id
    `)
    .all(roId);

  if (itemsCheck.length === 0) return false;
  const allMet = itemsCheck.every((it) => Number(it.resmiVolumeX100) >= Number(it.targetVolumeX100));
  if (!allMet) return false;

  db.prepare(`UPDATE ro SET status = 'SELESAI', selesaiAt = ? WHERE id = ?`).run(now, roId);
  return true;
}

export function lockJurnal(db, actor, jurnalId, lockMode = 'MANUAL') {
  if (!actor) throw new HttpError(401, 'Otentikasi diperlukan.');
  const cleanMode = String(lockMode || 'MANUAL').toUpperCase();
  if (!['MANUAL', 'OTOMATIS'].includes(cleanMode)) {
    throw new HttpError(400, 'lockMode harus MANUAL atau OTOMATIS.');
  }

  return runInTx(db, () => {
    const jurnal = db.prepare('SELECT * FROM jurnal WHERE id = ?').get(Number(jurnalId));
    if (!jurnal) throw new HttpError(404, 'Jurnal tidak ditemukan.');
    if (jurnal.statusLock !== 'OPEN') {
      throw new HttpError(400, `Jurnal tanggal ${jurnal.tanggal} sudah berstatus LOCKED.`);
    }

    const ro = db.prepare('SELECT * FROM ro WHERE id = ?').get(jurnal.roId);
    const now = getWibDateTime();

    // 1) Promote all SEMENTARA surat_jalan in this jurnal to RESMI
    const promoteRes = db
      .prepare(`UPDATE surat_jalan SET status = 'RESMI' WHERE jurnalId = ? AND status = 'SEMENTARA'`)
      .run(jurnal.id);

    // 2) Aggregate RESMI SJs per roMaterialId
    const aggRows = db
      .prepare(`
        SELECT roMaterialId, COUNT(*) AS jumlahSj, COALESCE(SUM(volumeX100), 0) AS volumeX100
        FROM surat_jalan
        WHERE jurnalId = ? AND status = 'RESMI'
        GROUP BY roMaterialId
      `)
      .all(jurnal.id);
    const aggMap = new Map(aggRows.map((a) => [a.roMaterialId, a]));

    // 3) Reconcile jurnal_material (root items + Option C paired JASA_ANGKUT children)
    const rootItems = db
      .prepare('SELECT * FROM ro_material WHERE roId = ? AND parentRoMaterialId IS NULL ORDER BY urutan ASC, id ASC')
      .all(ro.id);
    const childByParent = new Map(
      db
        .prepare('SELECT * FROM ro_material WHERE roId = ? AND parentRoMaterialId IS NOT NULL')
        .all(ro.id)
        .map((c) => [c.parentRoMaterialId, c])
    );
    const existingJmSet = new Set(
      db.prepare('SELECT roMaterialId FROM jurnal_material WHERE jurnalId = ?').all(jurnal.id).map((x) => x.roMaterialId)
    );

    const upsertJmStmt = db.prepare(`
      INSERT INTO jurnal_material (
        jurnalId, roMaterialId, jumlahSj, volumeX100, hargaBeliX100, hargaJualX100, nominalBeli, nominalJual
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (jurnalId, roMaterialId) DO UPDATE SET
        jumlahSj = excluded.jumlahSj,
        volumeX100 = excluded.volumeX100,
        hargaBeliX100 = excluded.hargaBeliX100,
        hargaJualX100 = excluded.hargaJualX100,
        nominalBeli = excluded.nominalBeli,
        nominalJual = excluded.nominalJual
    `);

    for (const root of rootItems) {
      const agg = aggMap.get(root.id);
      const jumlahSj = Number(agg?.jumlahSj || 0);
      const volumeX100 = Number(agg?.volumeX100 || 0);
      const child = childByParent.get(root.id);

      if (volumeX100 > 0 || existingJmSet.has(root.id)) {
        upsertJmStmt.run(
          jurnal.id,
          root.id,
          jumlahSj,
          volumeX100,
          root.hargaBeliX100,
          root.hargaJualX100,
          calcLineAmount(volumeX100, root.hargaBeliX100),
          calcLineAmount(volumeX100, root.hargaJualX100)
        );
      }

      if (child && (volumeX100 > 0 || existingJmSet.has(child.id))) {
        upsertJmStmt.run(
          jurnal.id,
          child.id,
          jumlahSj,
          volumeX100,
          child.hargaBeliX100,
          child.hargaJualX100,
          calcLineAmount(volumeX100, child.hargaBeliX100),
          calcLineAmount(volumeX100, child.hargaJualX100)
        );
      }
    }

    // 4) Record GI IDs in jurnal.giRecap and lock jurnal
    const giIds = db
      .prepare("SELECT id FROM surat_jalan WHERE jurnalId = ? AND status = 'RESMI' ORDER BY id ASC")
      .all(jurnal.id)
      .map((s) => s.id);

    db.prepare(`
      UPDATE jurnal
      SET statusLock = 'LOCKED',
          lockedBy = ?,
          lockedAt = ?,
          lockMode = ?,
          giRecap = ?,
          updatedAt = ?
      WHERE id = ?
    `).run(actor.name, now, cleanMode, JSON.stringify(giIds), now, jurnal.id);

    // 5) Evaluate RO SELESAI status
    const roMarkedSelesai = evaluateRoCompletionOnLock(db, ro.id, now);

    // 6) Append audit log
    writeJurnalAudit(db, {
      jurnalId: jurnal.id,
      action: cleanMode === 'OTOMATIS' ? 'AUTO_LOCK' : 'LOCK',
      actor,
      reason: cleanMode === 'OTOMATIS' ? 'Auto-lock harian 23:59 WIB' : 'Lock Jurnal manual',
      details: {
        lockMode: cleanMode,
        promotedSjCount: Number(promoteRes.changes || 0),
        roMarkedSelesai,
      },
    });

    return getJurnalDetail(db, jurnal.id);
  });
}

export function unlockJurnal(db, actor, jurnalId, reason) {
  if (!actor) {
    throw new HttpError(401, 'Otentikasi diperlukan.');
  }
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) {
    throw new HttpError(400, 'Alasan Unlock Jurnal wajib diisi.');
  }

  return runInTx(db, () => {
    const jurnal = db.prepare('SELECT * FROM jurnal WHERE id = ?').get(Number(jurnalId));
    if (!jurnal) throw new HttpError(404, 'Jurnal tidak ditemukan.');
    if (jurnal.statusLock !== 'LOCKED') {
      throw new HttpError(400, `Jurnal tanggal ${jurnal.tanggal} sudah berstatus OPEN.`);
    }

    const blocking = getBlockingDocsForJurnal(db, jurnal.id);
    if (blocking.bkk.length > 0 || blocking.invoices.length > 0) {
      const bkkList = blocking.bkk.map((b) => `${b.nomorBKK} (${b.status})`).join(', ');
      const invList = blocking.invoices.map((i) => `${i.nomorInvoice} (${i.status})`).join(', ');
      const parts = [];
      if (bkkList) parts.push(`BKK: ${bkkList}`);
      if (invList) parts.push(`Invoice: ${invList}`);
      throw new HttpError(
        409,
        `Jurnal tidak dapat di-unlock karena terikat dokumen aktif (${parts.join('; ')}). Tarik (withdraw) dokumen PENDING terlebih dahulu.`,
        'JURNAL_IN_ACTIVE_DOCS',
        blocking
      );
    }

    const now = getWibDateTime();
    db.prepare(`
      UPDATE jurnal
      SET statusLock = 'OPEN',
          lockedBy = NULL,
          lockedAt = NULL,
          lockMode = NULL,
          giRecap = NULL,
          updatedAt = ?
      WHERE id = ?
    `).run(now, jurnal.id);

    // D-41: If parent RO was SELESAI, revert to APPROVED cleanly
    const ro = db.prepare('SELECT id, status FROM ro WHERE id = ?').get(jurnal.roId);
    let roReverted = false;
    if (ro && ro.status === 'SELESAI') {
      db.prepare(`UPDATE ro SET status = 'APPROVED', selesaiAt = NULL WHERE id = ?`).run(ro.id);
      roReverted = true;
    }

    writeJurnalAudit(db, {
      jurnalId: jurnal.id,
      action: 'UNLOCK',
      actor,
      reason: cleanReason,
      details: {
        previousLockedBy: jurnal.lockedBy,
        previousLockedAt: jurnal.lockedAt,
        previousLockMode: jurnal.lockMode,
        roReverted,
      },
    });

    return getJurnalDetail(db, jurnal.id);
  });
}

/**
 * Auto-locks OPEN jurnals:
 * - inclusive = true (daily 23:59 WIB job): locks all OPEN jurnals on or before targetDate (D-13).
 * - inclusive = false (startup / hourly outage catch-up): locks OPEN jurnals whose updatedAt WIB date < targetDate (Section 12).
 */
export function autoLockOpenJurnals(db, targetDate = getWibDate(), inclusive = true) {
  const rows = inclusive
    ? db
        .prepare("SELECT id, tanggal FROM jurnal WHERE statusLock = 'OPEN' AND tanggal <= ? ORDER BY tanggal ASC, id ASC")
        .all(targetDate)
    : db
        .prepare(
          "SELECT id, tanggal FROM jurnal WHERE statusLock = 'OPEN' AND substr(COALESCE(updatedAt, tanggal), 1, 10) < ? ORDER BY tanggal ASC, id ASC"
        )
        .all(targetDate);

  const lockedIds = [];
  const failed = [];
  for (const row of rows) {
    try {
      lockJurnal(db, SYSTEM_SCHEDULER_ACTOR, row.id, 'OTOMATIS');
      lockedIds.push(row.id);
    } catch (err) {
      failed.push({ jurnalId: row.id, tanggal: row.tanggal, error: err.message });
    }
  }
  return {
    targetDate,
    inclusive,
    lockedCount: lockedIds.length,
    lockedIds,
    failed,
  };
}
