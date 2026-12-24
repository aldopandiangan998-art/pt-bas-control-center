/**
 * server/services/reportService.js
 * Official-only reporting queries (LOCKED Jurnal, APPROVED/LUNAS BKK, APPROVED Invoice, issued Bupot),
 * dual Operational + Financial P&L (O-04), self-approval audit flags (D-39),
 * supplier reconciliation, and overage audit.
 */
import { fromX100 } from '../timeUtils.js';

function applyDateFilter(column, filters, clauses, params) {
  if (filters.periode && /^\d{4}-\d{2}$/.test(filters.periode)) {
    clauses.push(`substr(${column}, 1, 7) = ?`);
    params.push(filters.periode);
  }
  if (filters.startDate) {
    clauses.push(`${column} >= ?`);
    params.push(filters.startDate);
  }
  if (filters.endDate) {
    clauses.push(`${column} <= ?`);
    params.push(filters.endDate);
  }
}

export function getPpnReport(db, filters = {}) {
  const clauses = ["i.status = 'APPROVED'"];
  const params = [];
  applyDateFilter('i.tanggal', filters, clauses, params);
  if (filters.customerId) {
    clauses.push('i.customerId = ?');
    params.push(Number(filters.customerId));
  }

  const rows = db
    .prepare(`
      SELECT
        i.*,
        r.nomorRO,
        r.jenisWajibPajak
      FROM invoice i
      JOIN ro r ON r.id = i.roId
      WHERE ${clauses.join(' AND ')}
      ORDER BY i.tanggal DESC, i.id DESC
    `)
    .all(...params);

  const summary = rows.reduce(
    (acc, r) => {
      acc.totalDpp += Number(r.totalDpp || 0);
      acc.totalPpn += Number(r.totalPpn || 0);
      acc.totalPph += Number(r.totalPph || 0);
      acc.totalTagihan += Number(r.totalTagihan || 0);
      if (r.nomorFakturPajak) acc.fakturLengkap += 1;
      else if (r.totalPpn > 0) acc.fakturBelumDiisi += 1;
      return acc;
    },
    {
      count: rows.length,
      totalDpp: 0,
      totalPpn: 0,
      totalPph: 0,
      totalTagihan: 0,
      fakturLengkap: 0,
      fakturBelumDiisi: 0,
    }
  );

  return { rows, summary };
}

export function getPph21Report(db, filters = {}) {
  const clauses = ["b.status = 'APPROVED'"];
  const params = [];
  applyDateFilter('p.tanggal', filters, clauses, params);
  if (filters.vendorId) {
    clauses.push('p.vendorId = ?');
    params.push(Number(filters.vendorId));
  }

  const rows = db
    .prepare(`
      SELECT p.*, r.nomorRO
      FROM pph21_records p
      JOIN bkk b ON b.id = p.bkkId
      JOIN ro r ON r.id = b.roId
      WHERE ${clauses.join(' AND ')}
      ORDER BY p.tanggal DESC, p.id DESC
    `)
    .all(...params)
    .map((r) => ({ ...r, tarifPct: r.tarifBp / 100 }));

  const summary = rows.reduce(
    (acc, r) => {
      acc.totalDpp += Number(r.dpp || 0);
      acc.totalPph += Number(r.potonganPph || 0);
      return acc;
    },
    { count: rows.length, totalDpp: 0, totalPph: 0 }
  );

  return { rows, summary };
}

export function getPph23Report(db, filters = {}) {
  const clauses = ["b.status = 'APPROVED'"];
  const params = [];
  applyDateFilter('p.tanggal', filters, clauses, params);
  if (filters.vendorId) {
    clauses.push('p.vendorId = ?');
    params.push(Number(filters.vendorId));
  }

  const rows = db
    .prepare(`
      SELECT p.*, r.nomorRO
      FROM pph23_records p
      JOIN bkk b ON b.id = p.bkkId
      JOIN ro r ON r.id = b.roId
      WHERE ${clauses.join(' AND ')}
      ORDER BY p.tanggal DESC, p.id DESC
    `)
    .all(...params)
    .map((r) => ({ ...r, tarifPct: r.tarifBp / 100 }));

  const summary = rows.reduce(
    (acc, r) => {
      acc.totalDpp += Number(r.dpp || 0);
      acc.totalPph += Number(r.potonganPph || 0);
      return acc;
    },
    { count: rows.length, totalDpp: 0, totalPph: 0 }
  );

  return { rows, summary };
}

export function getAllInOneReport(db, filters = {}) {
  // Operational P&L from LOCKED jurnal_material
  const opClauses = ["j.statusLock = 'LOCKED'", 'jm.volumeX100 > 0'];
  const opParams = [];
  applyDateFilter('j.tanggal', filters, opClauses, opParams);

  const opTotals = db
    .prepare(`
      SELECT
        COALESCE(SUM(jm.nominalJual), 0) AS pendapatanOperasional,
        COALESCE(SUM(jm.nominalBeli), 0) AS hppOperasional,
        COALESCE(SUM(jm.volumeX100), 0) AS totalVolumeX100,
        COUNT(DISTINCT j.id) AS lockedJurnalCount
      FROM jurnal_material jm
      JOIN jurnal j ON j.id = jm.jurnalId
      WHERE ${opClauses.join(' AND ')}
    `)
    .get(...opParams);

  const operationalPnl = {
    pendapatanOperasional: Number(opTotals.pendapatanOperasional || 0),
    hppOperasional: Number(opTotals.hppOperasional || 0),
    grossProfitOperasional:
      Number(opTotals.pendapatanOperasional || 0) - Number(opTotals.hppOperasional || 0),
    totalVolumeX100: Number(opTotals.totalVolumeX100 || 0),
    totalVolume: fromX100(opTotals.totalVolumeX100),
    lockedJurnalCount: Number(opTotals.lockedJurnalCount || 0),
  };

  // Financial P&L from APPROVED Invoices + APPROVED BKK
  const invClauses = ["i.status = 'APPROVED'"];
  const invParams = [];
  applyDateFilter('i.tanggal', filters, invClauses, invParams);

  const invTotals = db
    .prepare(`
      SELECT
        COALESCE(SUM(i.totalDpp), 0) AS pendapatanDpp,
        COALESCE(SUM(i.totalPpn), 0) AS totalPpn,
        COALESCE(SUM(i.totalPph), 0) AS totalPphCustomer,
        COALESCE(SUM(i.totalTagihan), 0) AS totalTagihan,
        COALESCE(SUM(CASE WHEN i.statusBayar = 'LUNAS' THEN i.totalTagihan ELSE 0 END), 0) AS kasMasukLunas,
        COALESCE(SUM(CASE WHEN i.statusBayar = 'BELUM_DIBAYAR' THEN i.totalTagihan ELSE 0 END), 0) AS piutangOutstanding,
        COUNT(*) AS approvedInvoiceCount
      FROM invoice i
      WHERE ${invClauses.join(' AND ')}
    `)
    .get(...invParams);

  const bkkClauses = ["b.status = 'APPROVED'"];
  const bkkParams = [];
  applyDateFilter('b.tanggal', filters, bkkClauses, bkkParams);

  const bkkTotals = db
    .prepare(`
      SELECT
        COALESCE(SUM(b.totalBruto), 0) AS biayaBruto,
        COALESCE(SUM(b.totalPotonganPph), 0) AS totalPotonganPph,
        COALESCE(SUM(b.totalNetto), 0) AS kasKeluarNetto,
        COUNT(*) AS approvedBkkCount
      FROM bkk b
      WHERE ${bkkClauses.join(' AND ')}
    `)
    .get(...bkkParams);

  const financialPnl = {
    pendapatanDpp: Number(invTotals.pendapatanDpp || 0),
    totalPpn: Number(invTotals.totalPpn || 0),
    totalPphCustomer: Number(invTotals.totalPphCustomer || 0),
    totalTagihan: Number(invTotals.totalTagihan || 0),
    kasMasukLunas: Number(invTotals.kasMasukLunas || 0),
    piutangOutstanding: Number(invTotals.piutangOutstanding || 0),
    biayaBruto: Number(bkkTotals.biayaBruto || 0),
    totalPotonganPphVendor: Number(bkkTotals.totalPotonganPph || 0),
    kasKeluarNetto: Number(bkkTotals.kasKeluarNetto || 0),
    grossProfitFinancial:
      Number(invTotals.pendapatanDpp || 0) - Number(bkkTotals.biayaBruto || 0),
    netCashFlow:
      Number(invTotals.kasMasukLunas || 0) - Number(bkkTotals.kasKeluarNetto || 0),
    approvedInvoiceCount: Number(invTotals.approvedInvoiceCount || 0),
    approvedBkkCount: Number(bkkTotals.approvedBkkCount || 0),
  };

  // Per-RO reconciliation rows
  const roRows = db
    .prepare(`
      SELECT
        r.id,
        r.nomorRO,
        r.nomorPoCustomer,
        r.tanggalRO,
        r.jenisRO,
        r.status,
        c.name AS customerNama,
        s.name AS supplierNama,
        (
          SELECT COALESCE(SUM(jm.nominalJual), 0)
          FROM jurnal_material jm
          JOIN jurnal j ON j.id = jm.jurnalId
          WHERE j.roId = r.id AND j.statusLock = 'LOCKED'
        ) AS opJual,
        (
          SELECT COALESCE(SUM(jm.nominalBeli), 0)
          FROM jurnal_material jm
          JOIN jurnal j ON j.id = jm.jurnalId
          WHERE j.roId = r.id AND j.statusLock = 'LOCKED'
        ) AS opBeli,
        (
          SELECT COALESCE(SUM(totalDpp), 0)
          FROM invoice WHERE roId = r.id AND status = 'APPROVED'
        ) AS finInvoicedDpp,
        (
          SELECT COALESCE(SUM(totalTagihan), 0)
          FROM invoice WHERE roId = r.id AND status = 'APPROVED'
        ) AS finInvoicedTotal,
        (
          SELECT COALESCE(SUM(totalBruto), 0)
          FROM bkk WHERE roId = r.id AND status = 'APPROVED'
        ) AS finBkkBruto,
        (
          SELECT COALESCE(SUM(totalNetto), 0)
          FROM bkk WHERE roId = r.id AND status = 'APPROVED'
        ) AS finBkkNetto
      FROM ro r
      JOIN customers c ON c.id = r.customerId
      LEFT JOIN suppliers s ON s.id = r.supplierId
      WHERE r.status IN ('APPROVED', 'SELESAI')
      ORDER BY r.id DESC
    `)
    .all()
    .map((r) => ({
      ...r,
      opMargin: Number(r.opJual || 0) - Number(r.opBeli || 0),
      finMargin: Number(r.finInvoicedDpp || 0) - Number(r.finBkkBruto || 0),
    }));

  // Self-approval audit (D-39)
  const selfApprovedRo = db
    .prepare(`
      SELECT id, nomorRO AS docNumber, createdBy, approvedBy, approvedAt
      FROM ro
      WHERE status IN ('APPROVED', 'SELESAI') AND createdBy = approvedBy
      ORDER BY id DESC
    `)
    .all()
    .map((x) => ({ docType: 'RO', ...x }));

  const selfApprovedBkk = db
    .prepare(`
      SELECT b.id, b.nomorBKK AS docNumber, b.createdBy, b.approvedBy, b.approvedAt
      FROM bkk b
      WHERE b.status = 'APPROVED'
        AND (
          b.createdBy = b.approvedBy
          OR EXISTS (
            SELECT 1 FROM bkk_audit_logs l
            WHERE l.bkkId = b.id AND l.action = 'APPROVE' AND l.actorId IS NOT NULL AND l.actorId = b.createdById
          )
        )
      ORDER BY b.id DESC
    `)
    .all()
    .map((x) => ({ docType: 'BKK', ...x }));

  const selfApprovedInvoice = db
    .prepare(`
      SELECT i.id, i.nomorInvoice AS docNumber, i.createdBy, i.approvedBy, i.approvedAt
      FROM invoice i
      WHERE i.status = 'APPROVED'
        AND (
          i.createdBy = i.approvedBy
          OR EXISTS (
            SELECT 1 FROM invoice_audit_logs l
            WHERE l.invoiceId = i.id AND l.action = 'APPROVE' AND l.actorId IS NOT NULL AND l.actorId = i.createdById
          )
        )
      ORDER BY i.id DESC
    `)
    .all()
    .map((x) => ({ docType: 'INVOICE', ...x }));

  return {
    operationalPnl,
    financialPnl,
    roBreakdown: roRows,
    selfApprovalAudit: [...selfApprovedRo, ...selfApprovedBkk, ...selfApprovedInvoice],
  };
}

export function getSupplierReport(db, filters = {}) {
  const supClauses = [];
  const supParams = [];
  if (filters.supplierId) {
    supClauses.push('s.id = ?');
    supParams.push(Number(filters.supplierId));
  }
  const supWhere = supClauses.length ? `WHERE ${supClauses.join(' AND ')}` : '';

  const suppliers = db
    .prepare(`SELECT * FROM suppliers s ${supWhere} ORDER BY s.name ASC`)
    .all(...supParams);

  const rows = suppliers.map((s) => {
    const jmAgg = db
      .prepare(`
        SELECT
          COALESCE(SUM(jm.volumeX100), 0) AS totalLockedVolumeX100,
          COALESCE(SUM(jm.nominalBeli), 0) AS totalLockedNominalBeli,
          COALESCE(SUM(
            CASE WHEN NOT EXISTS (
              SELECT 1 FROM bkk_line bl WHERE bl.jurnalMaterialId = jm.id AND bl.aktif = 1
            ) THEN jm.nominalBeli ELSE 0 END
          ), 0) AS unbilledNominalBeli
        FROM jurnal_material jm
        JOIN jurnal j ON j.id = jm.jurnalId
        JOIN ro r ON r.id = j.roId
        WHERE r.supplierId = ? AND j.statusLock = 'LOCKED' AND jm.volumeX100 > 0
      `)
      .get(s.id);

    const bkkAgg = db
      .prepare(`
        SELECT
          COALESCE(SUM(CASE WHEN status = 'PENDING' THEN totalNetto ELSE 0 END), 0) AS pendingNetto,
          COALESCE(SUM(CASE WHEN status = 'APPROVED' THEN totalBruto ELSE 0 END), 0) AS lunasBruto,
          COALESCE(SUM(CASE WHEN status = 'APPROVED' THEN totalPotonganPph ELSE 0 END), 0) AS lunasPotonganPph,
          COALESCE(SUM(CASE WHEN status = 'APPROVED' THEN totalNetto ELSE 0 END), 0) AS lunasNetto,
          SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) AS pendingCount,
          SUM(CASE WHEN status = 'APPROVED' THEN 1 ELSE 0 END) AS lunasCount
        FROM bkk
        WHERE supplierId = ?
      `)
      .get(s.id);

    return {
      supplierId: s.id,
      supplierNama: s.name,
      idProgram: s.idProgram,
      bank: s.bank,
      noRekening: s.noRekening,
      totalLockedVolumeX100: Number(jmAgg.totalLockedVolumeX100 || 0),
      totalLockedVolume: fromX100(jmAgg.totalLockedVolumeX100),
      totalLockedNominalBeli: Number(jmAgg.totalLockedNominalBeli || 0),
      unbilledNominalBeli: Number(jmAgg.unbilledNominalBeli || 0),
      pendingBkkNetto: Number(bkkAgg.pendingNetto || 0),
      lunasBkkBruto: Number(bkkAgg.lunasBruto || 0),
      lunasPotonganPph: Number(bkkAgg.lunasPotonganPph || 0),
      lunasBkkNetto: Number(bkkAgg.lunasNetto || 0),
      pendingCount: Number(bkkAgg.pendingCount || 0),
      lunasCount: Number(bkkAgg.lunasCount || 0),
    };
  });

  return { rows };
}

export function getOverageReport(db) {
  const rows = db
    .prepare(`
      SELECT
        rm.id AS roMaterialId,
        r.id AS roId,
        r.nomorRO,
        r.status AS roStatus,
        c.name AS customerNama,
        s.name AS supplierNama,
        m.name AS materialNama,
        rm.targetVolumeX100,
        COALESCE(SUM(CASE WHEN sj.status = 'RESMI' THEN sj.volumeX100 ELSE 0 END), 0) AS resmiX100,
        COALESCE(SUM(CASE WHEN sj.status = 'SEMENTARA' THEN sj.volumeX100 ELSE 0 END), 0) AS sementaraX100,
        COALESCE(SUM(CASE WHEN sj.status IN ('SEMENTARA', 'RESMI') THEN sj.volumeX100 ELSE 0 END), 0) AS totalTerkirimX100
      FROM ro_material rm
      JOIN ro r ON r.id = rm.roId
      JOIN customers c ON c.id = r.customerId
      LEFT JOIN suppliers s ON s.id = r.supplierId
      JOIN materials m ON m.id = rm.materialId
      LEFT JOIN surat_jalan sj ON sj.roMaterialId = rm.id
      WHERE rm.parentRoMaterialId IS NULL AND r.status IN ('APPROVED', 'SELESAI')
      GROUP BY rm.id
      ORDER BY r.id DESC, rm.id ASC
    `)
    .all()
    .map((r) => {
      // Section 17: Reports use official RESMI data only
      const officialOverageX100 = Math.max(0, Number(r.resmiX100) - Number(r.targetVolumeX100));
      const operationalOverageX100 = Math.max(0, Number(r.totalTerkirimX100) - Number(r.targetVolumeX100));
      return {
        ...r,
        targetVolume: fromX100(r.targetVolumeX100),
        totalTerkirim: fromX100(r.totalTerkirimX100),
        resmi: fromX100(r.resmiX100),
        sementara: fromX100(r.sementaraX100),
        overageX100: officialOverageX100,
        overage: fromX100(officialOverageX100),
        operationalOverageX100,
        operationalOverage: fromX100(operationalOverageX100),
        hasOverage: officialOverageX100 > 0,
      };
    });

  return {
    rows,
    overageCount: rows.filter((r) => r.hasOverage).length,
  };
}

export function getDashboardSummary(db, user) {
  const counts = db
    .prepare(`
      SELECT
        (SELECT COUNT(*) FROM ro WHERE status = 'MENUNGGU_APPROVAL') AS pendingRoCount,
        (SELECT COUNT(*) FROM ro WHERE status = 'APPROVED') AS activeRoCount,
        (SELECT COUNT(*) FROM ro WHERE status = 'SELESAI') AS selesaiRoCount,
        (SELECT COUNT(*) FROM bkk WHERE status = 'PENDING') AS pendingBkkCount,
        (SELECT COUNT(*) FROM invoice WHERE status = 'PENDING') AS pendingInvoiceCount,
        (SELECT COUNT(*) FROM users WHERE status = 'PENDING') AS pendingUserCount,
        (SELECT COUNT(*) FROM jurnal WHERE statusLock = 'OPEN') AS openJurnalCount,
        (SELECT COUNT(*) FROM surat_jalan WHERE status = 'SEMENTARA') AS sementaraGiCount,
        (SELECT COUNT(*) FROM surat_jalan WHERE status = 'RESMI') AS resmiGiCount
    `)
    .get();

  const recentRos = db
    .prepare(`
      SELECT r.id, r.nomorRO, r.tanggalRO, r.jenisRO, r.status, c.name AS customerNama, s.name AS supplierNama
      FROM ro r
      JOIN customers c ON c.id = r.customerId
      LEFT JOIN suppliers s ON s.id = r.supplierId
      ORDER BY r.id DESC
      LIMIT 6
    `)
    .all();

  const result = {
    counts: {
      ...counts,
      pendingUserCount: String(user?.role).toUpperCase() === 'SUPERADMIN' ? counts.pendingUserCount : 0,
    },
    recentRos,
  };

  if (String(user?.role).toUpperCase() === 'SUPERADMIN') {
    const allInOne = getAllInOneReport(db);
    result.operationalPnl = allInOne.operationalPnl;
    result.financialPnl = allInOne.financialPnl;
  }

  return result;
}
