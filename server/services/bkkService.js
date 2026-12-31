/**
 * server/services/bkkService.js
 * Multi-line BKK submission (optional PPh 21/23 per line), single-stage SUPERADMIN approval
 * (APPROVED = LUNAS), creator/SUPERADMIN withdrawal (DITARIK), consolidated bupot issuance,
 * print tracking, and optional archive document attachment.
 */
import {
  HttpError,
  calcLineAmount,
  calcTaxAmount,
  deriveGiDates,
  exactAdd,
  exactMultiply,
  exactSum,
  fromX100,
  getWibDate,
  getWibDateTime,
  getWibPeriode,
  isValidDateStr,
  runInTx,
} from '../timeUtils.js';
import { writeBkkAudit } from './auditService.js';
import { nextSequenceNumber } from './numberingService.js';
import { createInvoiceTx } from './invoiceService.js';
import {
  runUploadToJournalCommand,
  runUploadToFinanceCommand,
} from './bkkCommandService.js';
import { groupBkkLinesByExpenseMonth, sendFinanceApprovalRequest } from './financeIntegrationService.js';

const PPH_RATES_BP = {
  NONE: 0,
  PPH23: 200,
  PPH21: 250,
};

function isRootMaterialLine(line) {
  if (!line) return false;
  if (line.parentRoMaterialId !== null && line.parentRoMaterialId !== undefined) return false;
  return String(line.itemType || 'MATERIAL').toUpperCase() !== 'JASA_ANGKUT';
}

function summarizeDates(dates = []) {
  const unique = [...new Set(dates.map((d) => String(d || '').trim().slice(0, 10)).filter((d) => isValidDateStr(d)))].sort();
  if (unique.length === 0) return { min: null, max: null, count: 0, isRange: false, values: [] };
  return {
    min: unique[0],
    max: unique[unique.length - 1],
    count: unique.length,
    isRange: unique.length > 1,
    values: unique,
  };
}

function formatBkkRow(db, row) {
  if (!row) return null;

  const lines = db
    .prepare(`
      SELECT
        bl.*,
        jm.jurnalId,
        jm.jumlahSj,
        j.statusLock AS jurnalStatusLock,
        rm.parentRoMaterialId,
        m.id AS materialId,
        m.coa AS materialCoa,
        sj.nomorSuratJalan AS sjNomorSuratJalan,
        sj.nomorNota AS sjNomorNota,
        sj.nopol AS sjNopol,
        sj.driver AS sjDriver,
        sj.tanggalGi AS sjTanggalGi,
        sj.tanggalDibuat AS sjTanggalDibuat,
        sj.volumeX100 AS sjVolumeX100,
        sj.status AS sjStatus
      FROM bkk_line bl
      JOIN jurnal_material jm ON jm.id = bl.jurnalMaterialId
      JOIN jurnal j ON j.id = jm.jurnalId
      JOIN ro_material rm ON rm.id = jm.roMaterialId
      JOIN materials m ON m.id = rm.materialId
      LEFT JOIN surat_jalan sj ON sj.id = bl.suratJalanId
      WHERE bl.bkkId = ?
      ORDER BY bl.tanggalJurnal ASC, bl.suratJalanId ASC, bl.id ASC
    `)
    .all(row.id)
    .map((l) => {
      const derived = deriveGiDates({
        notaDate: l.notaDate,
        tanggalGi: l.sjTanggalGi || l.tanggalJurnal,
        tanggalDibuat: l.sjTanggalDibuat,
      });
      return {
        ...l,
        notaDate: l.notaDate || derived.notaDate,
        expenseDate: l.expenseDate || derived.expenseDate,
        volume: fromX100(l.volumeX100),
        hargaSatuan: fromX100(l.hargaSatuanX100),
        tarifPphPct: l.tarifPphBp / 100,
      };
    });

  const isPerGi = lines.some((l) => l.suratJalanId !== null && l.suratJalanId !== undefined);
  const bkkMode = isPerGi ? 'PER_GI' : 'PER_JOURNAL';

  const jurnalIds = [...new Set(lines.map((l) => l.jurnalId).filter(Boolean))];
  const gisByJurnal = new Map();
  const giTransactions = [];

  if (isPerGi) {
    const giMap = new Map();
    for (const l of lines) {
      if (!l.suratJalanId) continue;
      const isRoot = l.parentRoMaterialId === null || l.parentRoMaterialId === undefined;
      if (!giMap.has(l.suratJalanId)) {
        giMap.set(l.suratJalanId, {
          id: l.suratJalanId,
          suratJalanId: l.suratJalanId,
          jurnalId: l.jurnalId,
          tanggalJurnal: l.tanggalJurnal,
          nomorSuratJalan: l.sjNomorSuratJalan || null,
          nomorNota: l.sjNomorNota || null,
          nopol: l.sjNopol || null,
          driver: l.sjDriver || null,
          tanggalGi: l.sjTanggalGi || l.tanggalJurnal,
          tanggalDibuat: l.sjTanggalDibuat || null,
          notaDate: l.notaDate,
          expenseDate: l.expenseDate,
          status: l.sjStatus || 'RESMI',
          materialNama: isRoot ? l.materialNama : null,
          volumeX100: isRoot ? Number(l.volumeX100 || 0) : Number(l.sjVolumeX100 || l.volumeX100 || 0),
          volume: fromX100(isRoot ? Number(l.volumeX100 || 0) : Number(l.sjVolumeX100 || l.volumeX100 || 0)),
          hargaSatuan: isRoot ? fromX100(l.hargaSatuanX100) : 0,
          rootAmount: 0,
          rootHargaSatuan: 0,
          rootJenisPajak: 'NONE',
          jasaAngkutNama: null,
          jasaAngkutHargaSatuan: 0,
          jasaAngkutAmount: 0,
          jasaAngkutJenisPajak: 'NONE',
          jumlahBruto: 0,
          potonganPph: 0,
        });
      }
      const g = giMap.get(l.suratJalanId);
      g.jumlahBruto += Number(l.jumlahBruto || 0);
      g.potonganPph += Number(l.potonganPph || 0);
      if (isRoot) {
        g.materialNama = l.materialNama;
        g.volumeX100 = Number(l.volumeX100 || 0);
        g.volume = fromX100(g.volumeX100);
        g.hargaSatuan = fromX100(l.hargaSatuanX100);
        g.rootHargaSatuan = fromX100(l.hargaSatuanX100);
        g.rootJenisPajak = l.jenisPajak || 'NONE';
        g.rootAmount += Number(l.jumlahBruto || 0);
      } else {
        g.jasaAngkutNama = l.materialNama;
        g.jasaAngkutHargaSatuan = fromX100(l.hargaSatuanX100);
        g.jasaAngkutJenisPajak = l.jenisPajak || 'NONE';
        g.jasaAngkutAmount += Number(l.jumlahBruto || 0);
      }
    }
    for (const g of giMap.values()) {
      if (!gisByJurnal.has(g.jurnalId)) gisByJurnal.set(g.jurnalId, []);
      gisByJurnal.get(g.jurnalId).push(g);
      giTransactions.push(g);
    }
  } else if (jurnalIds.length > 0) {
    const sjRows = db
      .prepare(`
        SELECT
          sj.id,
          sj.jurnalId,
          sj.roMaterialId,
          sj.nomorSuratJalan,
          sj.nomorNota,
          sj.nopol,
          sj.driver,
          sj.tanggalGi,
          sj.tanggalDibuat,
          sj.volumeX100,
          sj.status,
          m.name AS materialNama
        FROM surat_jalan sj
        JOIN ro_material rm ON rm.id = sj.roMaterialId
        JOIN materials m ON m.id = rm.materialId
        WHERE sj.jurnalId IN (${jurnalIds.map(() => '?').join(',')})
          AND sj.status IN ('SEMENTARA', 'RESMI')
        ORDER BY sj.id ASC
      `)
      .all(...jurnalIds);

    // Lookup hargaSatuan from lines for legacy display
    const rootPriceByJurnalMat = new Map();
    const childPriceByJurnal = new Map();
    for (const l of lines) {
      if (l.parentRoMaterialId === null || l.parentRoMaterialId === undefined) {
        rootPriceByJurnalMat.set(`${l.jurnalId}:${l.materialNama}`, l);
      } else {
        childPriceByJurnal.set(`${l.jurnalId}:${l.parentRoMaterialId}`, l);
      }
    }

    for (const s of sjRows) {
      const derived = deriveGiDates(s);
      const rootLine = rootPriceByJurnalMat.get(`${s.jurnalId}:${s.materialNama}`);
      const childLine = childPriceByJurnal.get(`${s.jurnalId}:${s.roMaterialId}`);
      const rootAmt = rootLine ? calcLineAmount(s.volumeX100, rootLine.hargaSatuanX100) : 0;
      const childAmt = childLine ? calcLineAmount(s.volumeX100, childLine.hargaSatuanX100) : 0;
      const g = {
        ...s,
        suratJalanId: s.id,
        tanggalJurnal: s.tanggalGi,
        notaDate: derived.notaDate,
        expenseDate: derived.expenseDate,
        volume: fromX100(s.volumeX100),
        hargaSatuan: rootLine ? fromX100(rootLine.hargaSatuanX100) : 0,
        rootAmount: rootAmt,
        jasaAngkutNama: childLine?.materialNama || null,
        jasaAngkutHargaSatuan: childLine ? fromX100(childLine.hargaSatuanX100) : 0,
        jasaAngkutAmount: childAmt,
        jumlahBruto: rootAmt + childAmt,
      };
      if (!gisByJurnal.has(s.jurnalId)) gisByJurnal.set(s.jurnalId, []);
      gisByJurnal.get(s.jurnalId).push(g);
      giTransactions.push(g);
    }
  }

  const journalsMap = new Map();
  for (const l of lines) {
    if (!l.jurnalId) continue;
    if (!journalsMap.has(l.jurnalId)) {
      const jGis = gisByJurnal.get(l.jurnalId) || [];
      journalsMap.set(l.jurnalId, {
        jurnalId: l.jurnalId,
        tanggal: l.tanggalJurnal,
        statusLock: l.jurnalStatusLock || 'LOCKED',
        totalVolumeX100: 0,
        totalBruto: 0,
        gis: jGis,
      });
    }
    const grp = journalsMap.get(l.jurnalId);
    grp.totalBruto += Number(l.jumlahBruto || 0);
    if (l.parentRoMaterialId === null || l.parentRoMaterialId === undefined) {
      grp.totalVolumeX100 += Number(l.volumeX100 || 0);
    }
  }
  const journals = Array.from(journalsMap.values()).map((j) => ({
    ...j,
    totalVolume: fromX100(j.totalVolumeX100),
    giCount: j.gis.length,
  }));

  const bupot23 = db
    .prepare('SELECT * FROM pph23_records WHERE bkkId = ? ORDER BY id ASC')
    .all(row.id)
    .map((b) => ({ ...b, tarifPct: b.tarifBp / 100 }));
  const bupot21 = db
    .prepare('SELECT * FROM pph21_records WHERE bkkId = ? ORDER BY id ASC')
    .all(row.id)
    .map((b) => ({ ...b, tarifPct: b.tarifBp / 100 }));

  const auditLogs = db
    .prepare('SELECT * FROM bkk_audit_logs WHERE bkkId = ? ORDER BY id DESC')
    .all(row.id);

  const documents = [];

  let financeRequests = [];
  try {
    financeRequests = db
      .prepare('SELECT * FROM bkk_finance_requests WHERE bkkId = ? ORDER BY periode ASC, id ASC')
      .all(row.id);
  } catch {
    financeRequests = [];
  }

  let adjustments = [];
  try {
    adjustments = db
      .prepare('SELECT * FROM bkk_adjustment WHERE bkkId = ? ORDER BY id ASC')
      .all(row.id);
  } catch {
    adjustments = [];
  }

  const selfApproved =
    row.status === 'APPROVED' &&
    (Boolean(row.createdBy && row.approvedBy && row.createdBy === row.approvedBy) ||
      auditLogs.some((l) => l.action === 'APPROVE' && l.actorId && l.actorId === row.createdById));

  const rootLines = lines.filter((l) => isRootMaterialLine(l));
  const volumeLines = rootLines.length > 0 ? rootLines : lines;
  const totalVolumeX100 = volumeLines.reduce((sum, l) => sum + Number(l.volumeX100 || 0), 0);
  const materialTotalBruto = volumeLines.reduce((sum, l) => sum + Number(l.jumlahBruto || 0), 0);
  const materialTotalPotonganPph = volumeLines.reduce((sum, l) => sum + Number(l.potonganPph || 0), 0);
  const totalAdjustmentNum = Number(row.totalAdjustment || 0);
  const materialTotalNetto = exactAdd(materialTotalBruto - materialTotalPotonganPph, totalAdjustmentNum);

  const notaDateSource = giTransactions.length > 0
    ? giTransactions.map((g) => g.notaDate)
    : lines.map((l) => l.notaDate);
  const expenseDateSource = giTransactions.length > 0
    ? giTransactions.map((g) => g.expenseDate)
    : lines.map((l) => l.expenseDate);
  const notaDateRange = summarizeDates(notaDateSource);
  const expenseDateRange = summarizeDates(expenseDateSource);
  const expenseMonths = [...new Set(expenseDateRange.values.map((d) => String(d).slice(0, 7)).filter(Boolean))].sort();

  return {
    ...row,
    bkkMode,
    lines,
    journals,
    giTransactions,
    financeRequests,
    adjustments,
    totalAdjustment: totalAdjustmentNum,
    materialTotalBruto,
    materialTotalPotonganPph,
    materialTotalNetto,
    expenseMonths,
    expenseMonthCount: expenseMonths.length,
    notaDates: notaDateRange.values,
    expenseDates: expenseDateRange.values,
    notaDateRange,
    expenseDateRange,
    bupotRecords: [...bupot23, ...bupot21],
    auditLogs,
    documents,
    selfApproved,
    totalVolumeX100,
    totalVolume: fromX100(totalVolumeX100),
  };
}

export function listAvailableJurnalsWithGisForBkk(db, roId = null) {
  const roClause = roId ? 'AND j.roId = ?' : '';
  const params = roId ? [Number(roId)] : [];

  const jmRows = db
    .prepare(`
      SELECT
        jm.id AS jurnalMaterialId,
        jm.jurnalId,
        jm.roMaterialId,
        jm.jumlahSj,
        jm.volumeX100,
        jm.hargaBeliX100,
        jm.nominalBeli,
        j.tanggal AS tanggalJurnal,
        j.roId,
        r.nomorRO,
        r.nomorPoCustomer,
        r.jenisRO,
        r.bentukMuatan,
        r.customerId,
        r.supplierId,
        s.name AS supplierNama,
        s.bank AS supplierBank,
        s.noRekening AS supplierNoRekening,
        s.rekeningAtasNama AS supplierRekeningAtasNama,
        s.penerima AS supplierPenerima,
        c.name AS customerNama,
        rm.parentRoMaterialId,
        m.id AS materialId,
        m.name AS materialNama,
        COALESCE(m.itemType, 'MATERIAL') AS itemType
      FROM jurnal_material jm
      JOIN jurnal j ON j.id = jm.jurnalId
      JOIN ro r ON r.id = j.roId
      JOIN customers c ON c.id = r.customerId
      LEFT JOIN suppliers s ON s.id = r.supplierId
      JOIN ro_material rm ON rm.id = jm.roMaterialId
      JOIN materials m ON m.id = rm.materialId
      WHERE j.statusLock = 'LOCKED'
        AND j.giRecap IS NOT NULL
        AND jm.volumeX100 > 0
        ${roClause}
      ORDER BY r.id DESC, j.tanggal ASC, rm.urutan ASC, jm.id ASC
    `)
    .all(...params);

  if (jmRows.length === 0) return [];

  const jurnalIds = [...new Set(jmRows.map((r) => r.jurnalId))];
  const placeholders = jurnalIds.map(() => '?').join(',');

  // All RESMI GIs in those LOCKED journals
  const sjRows = db
    .prepare(`
      SELECT
        sj.*,
        m.name AS materialNama
      FROM surat_jalan sj
      JOIN ro_material rm ON rm.id = sj.roMaterialId
      JOIN materials m ON m.id = rm.materialId
      WHERE sj.jurnalId IN (${placeholders})
        AND sj.status = 'RESMI'
      ORDER BY sj.id ASC
    `)
    .all(...jurnalIds);

  // Active whole-journal BKK lines (suratJalanId IS NULL)
  const activeWholeRows = db
    .prepare(`
      SELECT bl.jurnalMaterialId, b.id AS bkkId, b.nomorBKK
      FROM bkk_line bl
      JOIN bkk b ON b.id = bl.bkkId
      JOIN jurnal_material jm ON jm.id = bl.jurnalMaterialId
      WHERE bl.aktif = 1 AND bl.suratJalanId IS NULL AND jm.jurnalId IN (${placeholders})
    `)
    .all(...jurnalIds);
  const wholeBlockByJm = new Map();
  for (const w of activeWholeRows) {
    wholeBlockByJm.set(w.jurnalMaterialId, { bkkId: w.bkkId, nomorBKK: w.nomorBKK });
  }

  // Active per-GI BKK lines (suratJalanId IS NOT NULL)
  const activeGiRows = db
    .prepare(`
      SELECT bl.suratJalanId, bl.jurnalMaterialId, b.id AS bkkId, b.nomorBKK
      FROM bkk_line bl
      JOIN bkk b ON b.id = bl.bkkId
      JOIN jurnal_material jm ON jm.id = bl.jurnalMaterialId
      WHERE bl.aktif = 1 AND bl.suratJalanId IS NOT NULL AND jm.jurnalId IN (${placeholders})
    `)
    .all(...jurnalIds);
  const giBlockBySj = new Map();
  for (const g of activeGiRows) {
    if (!giBlockBySj.has(g.suratJalanId)) {
      giBlockBySj.set(g.suratJalanId, { bkkId: g.bkkId, nomorBKK: g.nomorBKK });
    }
  }

  // Map root jurnal_material by `${jurnalId}:${roMaterialId}` and paired child by `${jurnalId}:${parentRoMaterialId}`
  const rootJmMap = new Map();
  const childJmMap = new Map();
  const jurnalMap = new Map();

  for (const r of jmRows) {
    if (r.parentRoMaterialId === null || r.parentRoMaterialId === undefined) {
      rootJmMap.set(`${r.jurnalId}:${r.roMaterialId}`, r);
    } else {
      childJmMap.set(`${r.jurnalId}:${r.parentRoMaterialId}`, r);
    }

    if (!jurnalMap.has(r.jurnalId)) {
      jurnalMap.set(r.jurnalId, {
        jurnalId: r.jurnalId,
        roId: r.roId,
        nomorRO: r.nomorRO,
        nomorPoCustomer: r.nomorPoCustomer,
        jenisRO: r.jenisRO,
        bentukMuatan: r.bentukMuatan,
        customerId: r.customerId,
        customerNama: r.customerNama,
        supplierId: r.supplierId,
        supplierNama: r.supplierNama,
        supplierBank: r.supplierBank,
        supplierNoRekening: r.supplierNoRekening,
        supplierRekeningAtasNama: r.supplierRekeningAtasNama,
        supplierPenerima: r.supplierPenerima,
        tanggalJurnal: r.tanggalJurnal,
        items: [],
        gis: [],
      });
    }
    jurnalMap.get(r.jurnalId).items.push(r);
  }

  // Build GI details per journal
  for (const sj of sjRows) {
    const jObj = jurnalMap.get(sj.jurnalId);
    if (!jObj) continue;
    const rootJm = rootJmMap.get(`${sj.jurnalId}:${sj.roMaterialId}`);
    if (!rootJm) continue;
    const childJm = childJmMap.get(`${sj.jurnalId}:${sj.roMaterialId}`) || null;

    const wholeBlock = wholeBlockByJm.get(rootJm.jurnalMaterialId) || null;
    const giBlock = giBlockBySj.get(sj.id) || null;
    const activeBlock = giBlock || wholeBlock;

    const { notaDate, expenseDate } = deriveGiDates(sj);
    const rootNominalBeli = calcLineAmount(sj.volumeX100, rootJm.hargaBeliX100);
    const pairedJasaAngkut = childJm
      ? {
          jurnalMaterialId: childJm.jurnalMaterialId,
          materialNama: childJm.materialNama,
          hargaBeliX100: childJm.hargaBeliX100,
          hargaBeli: fromX100(childJm.hargaBeliX100),
          nominalBeli: calcLineAmount(sj.volumeX100, childJm.hargaBeliX100),
        }
      : null;

    jObj.gis.push({
      id: sj.id,
      suratJalanId: sj.id,
      jurnalId: sj.jurnalId,
      jurnalMaterialId: rootJm.jurnalMaterialId,
      roMaterialId: sj.roMaterialId,
      nomorSuratJalan: sj.nomorSuratJalan || null,
      nomorNota: sj.nomorNota || null,
      nopol: sj.nopol || null,
      driver: sj.driver || null,
      tanggalGi: sj.tanggalGi,
      tanggalDibuat: sj.tanggalDibuat,
      notaDate,
      expenseDate,
      materialNama: sj.materialNama || rootJm.materialNama,
      volumeX100: sj.volumeX100,
      volume: fromX100(sj.volumeX100),
      hargaBeliX100: rootJm.hargaBeliX100,
      hargaBeli: fromX100(rootJm.hargaBeliX100),
      rootNominalBeli,
      pairedJasaAngkut,
      totalNominalBeli: rootNominalBeli + (pairedJasaAngkut ? pairedJasaAngkut.nominalBeli : 0),
      isAvailable: !activeBlock,
      activeBkkId: activeBlock?.bkkId || null,
      activeNomorBkk: activeBlock?.nomorBKK || null,
    });
  }

  // Keep only journals that have at least 1 available GI
  const result = [];
  for (const jObj of jurnalMap.values()) {
    const totalGiCount = jObj.gis.length;
    const availableGis = jObj.gis.filter((g) => g.isAvailable);
    const availableGiCount = availableGis.length;
    if (availableGiCount === 0) continue;

    const cashedOutGiCount = totalGiCount - availableGiCount;
    const availableVolumeX100 = availableGis.reduce((sum, g) => sum + Number(g.volumeX100 || 0), 0);
    const availableNominalBeli = availableGis.reduce((sum, g) => sum + Number(g.totalNominalBeli || 0), 0);

    result.push({
      ...jObj,
      totalGiCount,
      availableGiCount,
      cashedOutGiCount,
      isPartiallyCashedOut: cashedOutGiCount > 0 && availableGiCount > 0,
      availableVolumeX100,
      availableVolume: fromX100(availableVolumeX100),
      availableNominalBeli,
    });
  }

  return result;
}

export function listAvailableJurnalsForBkk(db, roId = null) {
  const journals = listAvailableJurnalsWithGisForBkk(db, roId);
  const flatRows = [];

  for (const j of journals) {
    // Group available GIs by root roMaterialId
    const availByRootMat = new Map();
    for (const g of j.gis) {
      if (!g.isAvailable) continue;
      if (!availByRootMat.has(g.roMaterialId)) availByRootMat.set(g.roMaterialId, []);
      availByRootMat.get(g.roMaterialId).push(g);
    }

    for (const item of j.items) {
      const isRoot = item.parentRoMaterialId === null || item.parentRoMaterialId === undefined;
      const targetRootId = isRoot ? item.roMaterialId : item.parentRoMaterialId;
      const availGis = availByRootMat.get(targetRootId) || [];
      if (availGis.length === 0) continue;

      const availVolX100 = availGis.reduce((sum, g) => sum + Number(g.volumeX100 || 0), 0);
      const availNom = isRoot
        ? availGis.reduce((sum, g) => sum + Number(g.rootNominalBeli || 0), 0)
        : availGis.reduce((sum, g) => sum + Number(g.pairedJasaAngkut?.nominalBeli || 0), 0);

      flatRows.push({
        ...item,
        jumlahSj: availGis.length,
        volumeX100: availVolX100,
        volume: fromX100(availVolX100),
        hargaSatuan: fromX100(item.hargaBeliX100),
        nominalBeli: availNom,
        jumlahBruto: availNom,
        totalGiCount: j.totalGiCount,
        availableGiCount: j.availableGiCount,
        cashedOutGiCount: j.cashedOutGiCount,
        isPartiallyCashedOut: j.isPartiallyCashedOut,
        gis: isRoot ? j.gis.filter((g) => g.roMaterialId === item.roMaterialId) : [],
      });
    }
  }

  return flatRows;
}

export function listBkks(db, filters = {}) {
  const clauses = [];
  const params = [];

  if (filters.roId) {
    clauses.push('b.roId = ?');
    params.push(Number(filters.roId));
  }
  if (filters.supplierId) {
    clauses.push('b.supplierId = ?');
    params.push(Number(filters.supplierId));
  }
  if (filters.status) {
    clauses.push('b.status = ?');
    params.push(String(filters.status).toUpperCase());
  } else if (!filters.includeWithdrawn || filters.includeWithdrawn === 'false') {
    clauses.push("b.status <> 'DITARIK'");
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(`
      SELECT
        b.*,
        COALESCE(NULLIF(u1.name, ''), b.bookkeepingStage1By) AS bookkeepingStage1By,
        COALESCE(NULLIF(u2.name, ''), b.bookkeepingStage2By) AS bookkeepingStage2By,
        r.nomorRO,
        r.nomorPoCustomer,
        r.jenisRO,
        r.bentukMuatan,
        COALESCE(NULLIF(r.mataUang, ''), 'IDR') AS mataUang,
        s.name AS supplierNama,
        s.idProgram AS supplierIdProgram,
        c.name AS customerNama,
        u.email AS createdByEmail,
        (
          SELECT i.nomorInvoice
          FROM invoice_line il
          JOIN invoice i ON i.id = il.invoiceId
          WHERE il.jurnalMaterialId IN (
            SELECT bl.jurnalMaterialId FROM bkk_line bl WHERE bl.bkkId = b.id AND bl.aktif = 1
          )
            AND il.aktif = 1
          LIMIT 1
        ) AS linkedNomorInvoice
      FROM bkk b
      JOIN ro r ON r.id = b.roId
      JOIN suppliers s ON s.id = b.supplierId
      JOIN customers c ON c.id = r.customerId
      LEFT JOIN users u ON u.id = b.createdById
      LEFT JOIN users u1 ON u1.id = b.bookkeepingStage1ById
      LEFT JOIN users u2 ON u2.id = b.bookkeepingStage2ById
      ${where}
      ORDER BY b.id DESC
    `)
    .all(...params);

  return rows.map((r) => formatBkkRow(db, r));
}

export function getBkkDetail(db, bkkId) {
  const row = db
    .prepare(`
      SELECT
        b.*,
        COALESCE(NULLIF(u1.name, ''), b.bookkeepingStage1By) AS bookkeepingStage1By,
        COALESCE(NULLIF(u2.name, ''), b.bookkeepingStage2By) AS bookkeepingStage2By,
        r.nomorRO,
        r.nomorPoCustomer,
        r.jenisRO,
        r.bentukMuatan,
        COALESCE(NULLIF(r.mataUang, ''), 'IDR') AS mataUang,
        s.name AS supplierNama,
        s.idProgram AS supplierIdProgram,
        c.name AS customerNama,
        u.email AS createdByEmail,
        (
          SELECT i.nomorInvoice
          FROM invoice_line il
          JOIN invoice i ON i.id = il.invoiceId
          WHERE il.jurnalMaterialId IN (
            SELECT bl.jurnalMaterialId FROM bkk_line bl WHERE bl.bkkId = b.id AND bl.aktif = 1
          )
            AND il.aktif = 1
          LIMIT 1
        ) AS linkedNomorInvoice
      FROM bkk b
      JOIN ro r ON r.id = b.roId
      JOIN suppliers s ON s.id = b.supplierId
      JOIN customers c ON c.id = r.customerId
      LEFT JOIN users u ON u.id = b.createdById
      LEFT JOIN users u1 ON u1.id = b.bookkeepingStage1ById
      LEFT JOIN users u2 ON u2.id = b.bookkeepingStage2ById
      WHERE b.id = ?
    `)
    .get(Number(bkkId));

  if (!row) throw new HttpError(404, 'BKK tidak ditemukan.');
  return formatBkkRow(db, row);
}

function prepareBkkAdjustments(rawAdjustments, lines, fallbackTanggal) {
  const rootLines = lines.filter((line) => isRootMaterialLine(line));
  const calcLines = rootLines.length > 0 ? rootLines : lines;

  const periodNominals = new Map();
  for (const line of calcLines) {
    const derived = deriveGiDates({
      notaDate: line.notaDate,
      tanggalGi: line.tanggalJurnal,
    });
    const expDate = line.expenseDate || derived.expenseDate || fallbackTanggal;
    const periodeKey = String(expDate || line.notaDate || fallbackTanggal).slice(0, 7);
    const prev = periodNominals.get(periodeKey) || 0;
    periodNominals.set(periodeKey, exactAdd(prev, Number(line.jumlahBruto || 0) - Number(line.potonganPph || 0)));
  }
  const sortedPeriods = Array.from(periodNominals.keys()).sort();
  const latestPeriod = sortedPeriods[sortedPeriods.length - 1] || getWibPeriode(fallbackTanggal);
  const isMultiMonth = sortedPeriods.length > 1;

  const preparedAdjustments = [];
  if (Array.isArray(rawAdjustments) && rawAdjustments.length > 0) {
    for (let idx = 0; idx < rawAdjustments.length; idx++) {
      const raw = rawAdjustments[idx];
      if (!raw || typeof raw !== 'object') continue;
      const type = String(raw.type || '').trim().toLowerCase();
      if (!['deduction', 'addition'].includes(type)) {
        throw new HttpError(400, `Tipe penyesuaian baris #${idx + 1} harus "deduction" atau "addition".`);
      }
      const rawOp = String(raw.operator || 'x').trim().toLowerCase();
      const operator = rawOp === '×' ? 'x' : rawOp;
      if (!['x', '-', '+'].includes(operator)) {
        throw new HttpError(400, `Operator baris #${idx + 1} tidak valid (gunakan x, -, atau +).`);
      }
      const qtyRaw = raw.quantity;
      const priceRaw = raw.price;
      if (qtyRaw === null || qtyRaw === undefined || String(qtyRaw).trim() === '') {
        throw new HttpError(400, `Material Quantity wajib diisi (> 0) pada baris ${type} #${idx + 1}.`);
      }
      if (priceRaw === null || priceRaw === undefined || String(priceRaw).trim() === '') {
        throw new HttpError(400, `Price wajib diisi (> 0) pada baris ${type} #${idx + 1}.`);
      }
      const quantity = Number(qtyRaw);
      const price = Number(priceRaw);
      if (!Number.isFinite(quantity) || quantity <= 0) {
        throw new HttpError(400, `Material Quantity harus lebih besar dari 0 pada baris ${type} #${idx + 1}.`);
      }
      if (!Number.isFinite(price) || price <= 0) {
        throw new HttpError(400, `Price harus lebih besar dari 0 pada baris ${type} #${idx + 1}.`);
      }

      const rawPeriode = raw.periode !== null && raw.periode !== undefined ? String(raw.periode).trim() : '';
      let periode = null;
      if (rawPeriode) {
        if (!/^\d{4}-\d{2}$/.test(rawPeriode)) {
          throw new HttpError(400, `Format periode "${rawPeriode}" pada baris ${type} #${idx + 1} harus YYYY-MM.`);
        }
        if (!periodNominals.has(rawPeriode)) {
          throw new HttpError(
            400,
            `Periode "${rawPeriode}" pada baris ${type} #${idx + 1} tidak termasuk periode BKK ini (${sortedPeriods.join(', ')}).`
          );
        }
        periode = rawPeriode;
      }

      const amount = exactMultiply(qtyRaw, priceRaw);
      const signedAmount = type === 'deduction' ? -amount : amount;
      const targetPeriod = periode || latestPeriod;
      periodNominals.set(targetPeriod, exactAdd(periodNominals.get(targetPeriod) || 0, signedAmount));

      preparedAdjustments.push({
        type,
        deskripsi: String(raw.deskripsi || '').trim(),
        quantity,
        operator,
        price,
        amount,
        signedAmount,
        periode: isMultiMonth ? (periode || null) : (periode || latestPeriod),
      });
    }
  }

  const totalBruto = calcLines.reduce((sum, l) => sum + Number(l.jumlahBruto || 0), 0);
  const totalPotonganPph = calcLines.reduce((sum, l) => sum + Number(l.potonganPph || 0), 0);
  const totalAdjustment = exactSum(preparedAdjustments.map((a) => a.signedAmount));
  const totalNetto = exactAdd(totalBruto - totalPotonganPph, totalAdjustment);

  if (totalNetto <= 0) {
    throw new HttpError(
      400,
      'Total Nilai Cash-Out harus lebih besar dari 0 setelah penyesuaian penambahan/pengurangan.',
      'INVALID_BKK_TOTAL'
    );
  }

  if (isMultiMonth) {
    for (const [pKey, pNominal] of periodNominals.entries()) {
      if (pNominal <= 0) {
        throw new HttpError(
          400,
          `Nominal periode ${pKey} menjadi ${pNominal} (harus > 0) setelah penyesuaian.`,
          'INVALID_PERIOD_TOTAL'
        );
      }
    }
  }

  return {
    preparedAdjustments,
    totalBruto,
    totalPotonganPph,
    totalAdjustment,
    totalNetto,
  };
}

export function submitBkk(db, actor, payload) {
  if (!actor) throw new HttpError(401, 'Otentikasi diperlukan.');

  const {
    roId,
    supplierId = null,
    tanggal = getWibDate(),
    penerima,
    rekeningSumber = null,
    parentBkkId = null,
    mode = null,
    jurnalIds = null,
    suratJalanIds = null,
    lineTaxes = {},
    lines,
    poNumber = null,
    nomorPoCustomer = null,
    subDetail = null,
    adjustments = [],
  } = payload || {};

  if (!roId) throw new HttpError(400, 'RO wajib dipilih untuk pengajuan BKK.');
  if (!isValidDateStr(tanggal)) throw new HttpError(400, 'Tanggal BKK tidak valid (YYYY-MM-DD).');

  const hasSuratJalanIds = Array.isArray(suratJalanIds) && suratJalanIds.length > 0;
  const hasJurnalIds = Array.isArray(jurnalIds) && jurnalIds.length > 0;
  const hasLines = Array.isArray(lines) && lines.length > 0;
  if (!hasSuratJalanIds && !hasJurnalIds && !hasLines) {
    throw new HttpError(400, 'Minimal 1 Jurnal Harian LOCKED atau 1 GI (Surat Jalan) wajib dipilih.');
  }

  const normalizedMode = String(mode || (hasSuratJalanIds ? 'PER_GI' : 'PER_JOURNAL')).toUpperCase();

  return runInTx(db, () => {
    const ro = db.prepare('SELECT * FROM ro WHERE id = ?').get(Number(roId));
    if (!ro) throw new HttpError(404, 'Received Order tidak ditemukan.');
    if (!['APPROVED', 'SELESAI'].includes(ro.status)) {
      throw new HttpError(400, `BKK tidak dapat diajukan untuk RO berstatus ${ro.status}.`);
    }

    const rawPo = nomorPoCustomer ?? poNumber;
    const cleanPo =
      rawPo !== null && rawPo !== undefined && String(rawPo).trim() !== ''
        ? String(rawPo).trim().slice(0, 50)
        : null;
    if (cleanPo && !cleanPo.startsWith('RO-') && cleanPo !== ro.nomorRO && !ro.nomorPoCustomer) {
      db.prepare('UPDATE ro SET nomorPoCustomer = ? WHERE id = ?').run(cleanPo, ro.id);
    }

    const targetSupplierId = supplierId ? Number(supplierId) : ro.supplierId;
    const supplier = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(targetSupplierId);
    if (!supplier) throw new HttpError(404, 'Supplier tidak ditemukan.');

    // D-28 / R-BK-03: Supplier master bank fields MUST be complete before submission
    const snapBank = String(supplier.bank || '').trim();
    const snapRek = String(supplier.noRekening || '').trim();
    const snapAn = String(supplier.rekeningAtasNama || '').trim();
    const snapPenerima = String(penerima || supplier.penerima || supplier.name || '').trim();

    if (!snapBank || !snapRek || !snapAn) {
      throw new HttpError(
        400,
        'Data rekening tujuan supplier di Data Master (Bank, Nomor Rekening, Atas Nama) belum lengkap. Hubungi Super Admin untuk melengkapi master supplier.',
        'SUPPLIER_BANK_INCOMPLETE'
      );
    }

    const preparedLines = [];
    const usePerGiFlow = hasSuratJalanIds || (hasJurnalIds && !hasLines);

    if (usePerGiFlow) {
      let targetSjIds = [];
      if (hasSuratJalanIds && normalizedMode === 'PER_GI') {
        targetSjIds = [...new Set(suratJalanIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))];
        if (targetSjIds.length === 0) {
          throw new HttpError(400, 'Minimal 1 GI (Surat Jalan) valid wajib dipilih.');
        }
      } else if (hasJurnalIds) {
        // PER_JOURNAL mode: resolve all remaining available RESMI GIs in selected journals
        const seenJIds = [...new Set(jurnalIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))];
        for (const jId of seenJIds) {
          const j = db.prepare('SELECT * FROM jurnal WHERE id = ?').get(jId);
          if (!j) throw new HttpError(404, `Jurnal #${jId} tidak ditemukan.`);
          if (j.roId !== ro.id) throw new HttpError(400, `Jurnal #${jId} berasal dari RO berbeda.`);
          if (j.statusLock !== 'LOCKED') {
            throw new HttpError(400, `Jurnal tanggal ${j.tanggal} masih OPEN dan belum dikunci.`);
          }
          const sjCandidates = db
            .prepare(`
              SELECT sj.id, sj.roMaterialId, jm.id AS rootJmId
              FROM surat_jalan sj
              JOIN jurnal_material jm ON jm.jurnalId = sj.jurnalId AND jm.roMaterialId = sj.roMaterialId
              WHERE sj.jurnalId = ? AND sj.status = 'RESMI'
              ORDER BY sj.id ASC
            `)
            .all(jId);

          const availForJournal = [];
          for (const cand of sjCandidates) {
            const blockedWhole = db
              .prepare('SELECT 1 FROM bkk_line WHERE jurnalMaterialId = ? AND suratJalanId IS NULL AND aktif = 1 LIMIT 1')
              .get(cand.rootJmId);
            const blockedGi = db
              .prepare('SELECT 1 FROM bkk_line WHERE suratJalanId = ? AND aktif = 1 LIMIT 1')
              .get(cand.id);
            if (!blockedWhole && !blockedGi) {
              availForJournal.push(cand.id);
            }
          }
          if (availForJournal.length === 0) {
            throw new HttpError(
              409,
              `Seluruh GI pada Jurnal tanggal ${j.tanggal} sudah masuk dalam BKK aktif.`,
              'DUPLICATE_ACTIVE_BKK_LINE'
            );
          }
          targetSjIds.push(...availForJournal);
        }
        targetSjIds = [...new Set(targetSjIds)];
      } else if (hasSuratJalanIds) {
        targetSjIds = [...new Set(suratJalanIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))];
      }

      for (const sjId of targetSjIds) {
        const sj = db
          .prepare(`
            SELECT
              sj.*,
              j.roId AS jurnalRoId,
              j.tanggal AS tanggalJurnal,
              j.statusLock,
              m.name AS materialNama,
              COALESCE(m.itemType, 'MATERIAL') AS itemType
            FROM surat_jalan sj
            JOIN jurnal j ON j.id = sj.jurnalId
            JOIN ro_material rm ON rm.id = sj.roMaterialId
            JOIN materials m ON m.id = rm.materialId
            WHERE sj.id = ?
          `)
          .get(sjId);

        if (!sj) throw new HttpError(404, `GI #${sjId} tidak ditemukan.`);
        if (sj.roId !== ro.id || sj.jurnalRoId !== ro.id) {
          throw new HttpError(400, `GI ${sj.nomorNota || sj.nomorSuratJalan || `#${sjId}`} berasal dari RO berbeda.`);
        }
        if (sj.statusLock !== 'LOCKED') {
          throw new HttpError(400, `Jurnal tanggal ${sj.tanggalJurnal} untuk GI #${sjId} masih OPEN dan belum dikunci.`);
        }
        if (sj.status !== 'RESMI') {
          throw new HttpError(400, `GI ${sj.nomorNota || sj.nomorSuratJalan || `#${sjId}`} belum berstatus RESMI.`);
        }
        if (sj.volumeX100 <= 0) {
          throw new HttpError(400, `GI #${sjId} bervolume 0.`);
        }

        const rootJm = db
          .prepare(`
            SELECT jm.*, m.name AS materialNama, COALESCE(m.itemType, 'MATERIAL') AS itemType
            FROM jurnal_material jm
            JOIN ro_material rm ON rm.id = jm.roMaterialId
            JOIN materials m ON m.id = rm.materialId
            WHERE jm.jurnalId = ? AND jm.roMaterialId = ?
          `)
          .get(sj.jurnalId, sj.roMaterialId);
        if (!rootJm) {
          throw new HttpError(400, `Data jurnal_material untuk GI #${sjId} tidak ditemukan.`);
        }

        const activeWhole = db
          .prepare(`
            SELECT b.nomorBKK FROM bkk_line bl
            JOIN bkk b ON b.id = bl.bkkId
            WHERE bl.jurnalMaterialId = ? AND bl.suratJalanId IS NULL AND bl.aktif = 1
          `)
          .get(rootJm.id);
        if (activeWhole) {
          throw new HttpError(
            409,
            `Jurnal tanggal ${sj.tanggalJurnal} (${rootJm.materialNama}) sudah masuk BKK aktif ${activeWhole.nomorBKK}.`,
            'DUPLICATE_ACTIVE_BKK_LINE'
          );
        }

        const activeGi = db
          .prepare(`
            SELECT b.nomorBKK FROM bkk_line bl
            JOIN bkk b ON b.id = bl.bkkId
            WHERE bl.suratJalanId = ? AND bl.aktif = 1
          `)
          .get(sj.id);
        if (activeGi) {
          throw new HttpError(
            409,
            `GI ${sj.nomorNota || sj.nomorSuratJalan || `#${sj.id}`} sudah masuk BKK aktif ${activeGi.nomorBKK}.`,
            'DUPLICATE_ACTIVE_BKK_LINE'
          );
        }

        const { notaDate, expenseDate } = deriveGiDates(sj);

        // Root MATERIAL line
        const rootTax = String(
          lineTaxes?.[`${sj.id}:${rootJm.id}`] || lineTaxes?.[rootJm.id] || lineTaxes?.[String(rootJm.id)] || 'NONE'
        ).trim().toUpperCase();
        if (!['NONE', 'PPH21', 'PPH23'].includes(rootTax)) {
          throw new HttpError(400, `Jenis pajak BKK "${rootTax}" tidak valid.`);
        }
        const rootTarifBp = PPH_RATES_BP[rootTax];
        const rootBruto = calcLineAmount(sj.volumeX100, rootJm.hargaBeliX100);
        const rootPph = calcTaxAmount(rootBruto, rootTarifBp);

        preparedLines.push({
          jurnalMaterialId: rootJm.id,
          suratJalanId: sj.id,
          parentRoMaterialId: null,
          notaDate,
          expenseDate,
          tanggalJurnal: sj.tanggalJurnal,
          materialNama: rootJm.materialNama,
          itemType: rootJm.itemType,
          volumeX100: sj.volumeX100,
          hargaSatuanX100: rootJm.hargaBeliX100,
          jumlahBruto: rootBruto,
          jenisPajak: rootTax,
          tarifPphBp: rootTarifBp,
          potonganPph: rootPph,
        });
        // Transport / Jasa Angkut lines are intentionally excluded from BKK (material-only).
      }
    } else {
      // Legacy whole-journal lines flow
      const seenJmIds = new Set();
      const selectedJurnalIds = new Set();

      for (const rawLine of lines) {
        const jmId = Number(rawLine?.jurnalMaterialId ?? rawLine);
        if (!jmId) throw new HttpError(400, 'jurnalMaterialId tidak valid.');
        if (seenJmIds.has(jmId)) {
          throw new HttpError(400, `Item jurnal #${jmId} duplikat dalam pengajuan BKK.`);
        }
        seenJmIds.add(jmId);

        const jm = db
          .prepare(`
            SELECT
              jm.*,
              j.roId,
              j.tanggal AS tanggalJurnal,
              j.statusLock,
              m.name AS materialNama,
              COALESCE(m.itemType, 'MATERIAL') AS itemType
            FROM jurnal_material jm
            JOIN jurnal j ON j.id = jm.jurnalId
            JOIN ro_material rm ON rm.id = jm.roMaterialId
            JOIN materials m ON m.id = rm.materialId
            WHERE jm.id = ?
          `)
          .get(jmId);

        if (!jm) throw new HttpError(404, `Item jurnal #${jmId} tidak ditemukan.`);
        if (jm.roId !== ro.id) {
          throw new HttpError(400, `Item jurnal #${jmId} berasal dari RO berbeda.`);
        }
        if (jm.statusLock !== 'LOCKED') {
          throw new HttpError(400, `Jurnal tanggal ${jm.tanggalJurnal} masih OPEN dan belum dikunci.`);
        }
        if (jm.volumeX100 <= 0) {
          throw new HttpError(400, `Item "${jm.materialNama}" pada ${jm.tanggalJurnal} bervolume 0.`);
        }

        const activeLine = db
          .prepare(`
            SELECT b.nomorBKK FROM bkk_line bl
            JOIN bkk b ON b.id = bl.bkkId
            WHERE bl.jurnalMaterialId = ? AND bl.aktif = 1
          `)
          .get(jmId);
        if (activeLine) {
          throw new HttpError(
            409,
            `Item "${jm.materialNama}" tanggal ${jm.tanggalJurnal} sudah masuk BKK aktif ${activeLine.nomorBKK}.`,
            'DUPLICATE_ACTIVE_BKK_LINE'
          );
        }

        selectedJurnalIds.add(jm.jurnalId);

        const jenisPajak = String(rawLine?.jenisPajak || 'NONE').trim().toUpperCase();
        if (!['NONE', 'PPH21', 'PPH23'].includes(jenisPajak)) {
          throw new HttpError(400, `Jenis pajak BKK "${jenisPajak}" tidak valid.`);
        }
        const tarifPphBp = PPH_RATES_BP[jenisPajak];
        const jumlahBruto = calcLineAmount(jm.volumeX100, jm.hargaBeliX100);
        const potonganPph = calcTaxAmount(jumlahBruto, tarifPphBp);
        const derived = deriveGiDates({ tanggalGi: jm.tanggalJurnal });

        preparedLines.push({
          jurnalMaterialId: jm.id,
          suratJalanId: null,
          notaDate: derived.notaDate,
          expenseDate: derived.expenseDate,
          tanggalJurnal: jm.tanggalJurnal,
          materialNama: jm.materialNama,
          itemType: jm.itemType,
          volumeX100: jm.volumeX100,
          hargaSatuanX100: jm.hargaBeliX100,
          jumlahBruto,
          jenisPajak,
          tarifPphBp,
          potonganPph,
        });
      }

      // Legacy R-BK-01: Enforce whole-Jurnal selection
      for (const jId of selectedJurnalIds) {
        const requiredRows = db
          .prepare('SELECT id, (SELECT tanggal FROM jurnal WHERE id = jurnalId) AS tanggal FROM jurnal_material WHERE jurnalId = ? AND volumeX100 > 0')
          .all(jId);
        for (const reqRow of requiredRows) {
          if (!seenJmIds.has(reqRow.id)) {
            throw new HttpError(
              400,
              `Jurnal tanggal ${reqRow.tanggal} harus dipilih secara utuh (seluruh item Material & Jasa Angkut dalam Jurnal tersebut).`,
              'INCOMPLETE_JURNAL_SELECTION'
            );
          }
        }
      }
    }

    const {
      preparedAdjustments,
      totalBruto,
      totalPotonganPph,
      totalAdjustment,
      totalNetto,
    } = prepareBkkAdjustments(adjustments, preparedLines, tanggal);

    const { number: nomorBKK } = nextSequenceNumber(db, 'CO', getWibPeriode(tanggal));
    const now = getWibDateTime();

    const cleanSubDetail =
      subDetail !== null && subDetail !== undefined && String(subDetail).trim() !== ''
        ? String(subDetail).trim()
        : null;

    const bkkRes = db
      .prepare(`
        INSERT INTO bkk (
          nomorBKK, roId, supplierId, tanggal, bank, noRekening, rekeningAtasNama,
          penerima, rekeningSumber, subDetail, totalBruto, totalPotonganPph, totalAdjustment, totalNetto,
          status, createdById, createdBy, createdAt, parentBkkId
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, ?)
      `)
      .run(
        nomorBKK,
        ro.id,
        supplier.id,
        tanggal,
        snapBank,
        snapRek,
        snapAn,
        snapPenerima,
        rekeningSumber ? String(rekeningSumber).trim() : null,
        cleanSubDetail,
        totalBruto,
        totalPotonganPph,
        totalAdjustment,
        totalNetto,
        Number.isInteger(Number(actor.id)) && Number(actor.id) > 0 ? Number(actor.id) : null,
        actor.name,
        now,
        parentBkkId ? Number(parentBkkId) : null
      );

    const bkkId = Number(bkkRes.lastInsertRowid);
    if (preparedAdjustments.length > 0) {
      const adjStmt = db.prepare(`
        INSERT INTO bkk_adjustment (
          bkkId, type, deskripsi, quantity, operator, price, amount, signedAmount, periode, createdAt
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const adj of preparedAdjustments) {
        adjStmt.run(
          bkkId,
          adj.type,
          adj.deskripsi,
          adj.quantity,
          adj.operator,
          adj.price,
          adj.amount,
          adj.signedAmount,
          adj.periode,
          now
        );
      }
    }
    const lineStmt = db.prepare(`
      INSERT INTO bkk_line (
        bkkId, jurnalMaterialId, suratJalanId, notaDate, expenseDate, tanggalJurnal, materialNama, itemType,
        volumeX100, hargaSatuanX100, jumlahBruto, jenisPajak, tarifPphBp, potonganPph, aktif
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);

    for (const line of preparedLines) {
      lineStmt.run(
        bkkId,
        line.jurnalMaterialId,
        line.suratJalanId ?? null,
        line.notaDate ?? null,
        line.expenseDate ?? null,
        line.tanggalJurnal,
        line.materialNama,
        line.itemType,
        line.volumeX100,
        line.hargaSatuanX100,
        line.jumlahBruto,
        line.jenisPajak,
        line.tarifPphBp,
        line.potonganPph
      );
    }

    writeBkkAudit(db, {
      bkkId,
      action: 'AJUKAN',
      actor,
      details: {
        nomorBKK,
        roId: ro.id,
        mode: usePerGiFlow ? normalizedMode : 'PER_JOURNAL',
        lineCount: preparedLines.length,
        giCount: [...new Set(preparedLines.map((l) => l.suratJalanId).filter(Boolean))].length,
        totalNetto,
      },
    });

    // Automatically generate corresponding Invoice mirroring the exact same selected GIs/lines
    const invoiceCandidateLines = [];
    for (const l of preparedLines) {
      const blockedWhole = db
        .prepare('SELECT id FROM invoice_line WHERE jurnalMaterialId = ? AND suratJalanId IS NULL AND aktif = 1 LIMIT 1')
        .get(l.jurnalMaterialId);
      if (blockedWhole) continue;

      if (l.suratJalanId) {
        const blockedGi = db
          .prepare('SELECT id FROM invoice_line WHERE jurnalMaterialId = ? AND suratJalanId = ? AND aktif = 1 LIMIT 1')
          .get(l.jurnalMaterialId, l.suratJalanId);
        if (blockedGi) continue;
        invoiceCandidateLines.push({
          jurnalMaterialId: l.jurnalMaterialId,
          suratJalanId: l.suratJalanId,
          volumeX100: l.volumeX100,
          notaDate: l.notaDate,
          expenseDate: l.expenseDate,
        });
      } else {
        const blockedAnyGi = db
          .prepare('SELECT id FROM invoice_line WHERE jurnalMaterialId = ? AND suratJalanId IS NOT NULL AND aktif = 1 LIMIT 1')
          .get(l.jurnalMaterialId);
        if (blockedAnyGi) continue;
        invoiceCandidateLines.push({
          jurnalMaterialId: l.jurnalMaterialId,
          notaDate: l.notaDate,
          expenseDate: l.expenseDate,
        });
      }
    }

    let autoGeneratedInvoice = null;
    if (invoiceCandidateLines.length > 0) {
      autoGeneratedInvoice = createInvoiceTx(db, actor, {
        roId: ro.id,
        tanggal,
        allowPartialGi: invoiceCandidateLines.some((l) => Boolean(l.suratJalanId)),
        lines: invoiceCandidateLines,
      });
    }

    const detail = getBkkDetail(db, bkkId);
    return {
      ...detail,
      autoGeneratedInvoice,
    };
  });
}

export function withdrawBkk(db, actor, bkkId, reason = null) {
  if (!actor) throw new HttpError(401, 'Otentikasi diperlukan.');

  return runInTx(db, () => {
    const bkk = db.prepare('SELECT * FROM bkk WHERE id = ?').get(Number(bkkId));
    if (!bkk) throw new HttpError(404, 'BKK tidak ditemukan.');
    if (bkk.status !== 'PENDING') {
      throw new HttpError(400, `Hanya BKK berstatus PENDING yang dapat ditarik (saat ini: ${bkk.status}).`);
    }
    const isSuperAdmin = String(actor.role).toUpperCase() === 'SUPERADMIN';
    const isCreator = bkk.createdById && actor.id && Number(bkk.createdById) === Number(actor.id);
    if (!isSuperAdmin && !isCreator) {
      throw new HttpError(403, 'Hanya pembuat BKK atau Super Admin yang dapat menarik BKK.');
    }

    const now = getWibDateTime();
    const cleanReason = reason ? String(reason).trim() : 'Ditarik sebelum approval';
    db.prepare(`
      UPDATE bkk SET status = 'DITARIK', withdrawnBy = ?, withdrawnAt = ? WHERE id = ?
    `).run(actor.name, now, bkk.id);

    writeBkkAudit(db, {
      bkkId: bkk.id,
      action: 'TARIK',
      actor,
      reason: cleanReason,
    });

    return getBkkDetail(db, bkk.id);
  });
}

export function rejectBkk(db, actor, bkkId, reason) {
  if (!actor || String(actor.role).toUpperCase() !== 'SUPERADMIN') {
    throw new HttpError(403, 'Hanya Super Admin yang dapat menolak BKK.');
  }
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) {
    throw new HttpError(400, 'Alasan penolakan BKK wajib diisi.');
  }

  return runInTx(db, () => {
    const bkk = db.prepare('SELECT * FROM bkk WHERE id = ?').get(Number(bkkId));
    if (!bkk) throw new HttpError(404, 'BKK tidak ditemukan.');
    if (bkk.status !== 'PENDING') {
      throw new HttpError(400, `BKK berstatus ${bkk.status} tidak dapat ditolak.`);
    }

    const now = getWibDateTime();
    db.prepare(`
      UPDATE bkk SET status = 'DITOLAK', approvedBy = ?, approvedAt = ?, rejectionReason = ? WHERE id = ?
    `).run(actor.name, now, cleanReason, bkk.id);

    writeBkkAudit(db, {
      bkkId: bkk.id,
      action: 'TOLAK',
      actor,
      reason: cleanReason,
    });

    return getBkkDetail(db, bkk.id);
  });
}

function settleBkkAsPaidTx(db, bkk, actor, { autoPaid = false } = {}) {
  const supplier = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(bkk.supplierId);
  const now = getWibDateTime();
  const todayWib = getWibDate();
  const approverName = actor?.name || 'Admin';

  db.prepare(`
    UPDATE bkk SET status = 'APPROVED', approvedBy = ?, approvedAt = ?, tanggalLunas = ? WHERE id = ?
  `).run(approverName, now, todayWib, bkk.id);

  // Group active tax lines into consolidated bupots per (jenisPajak, tarifPphBp) (V-02 / V-05)
  const activeLines = db
    .prepare("SELECT * FROM bkk_line WHERE bkkId = ? AND aktif = 1 AND jenisPajak IN ('PPH21', 'PPH23')")
    .all(bkk.id);

  const groups = new Map();
  for (const line of activeLines) {
    const key = `${line.jenisPajak}:${line.tarifPphBp}`;
    if (!groups.has(key)) {
      groups.set(key, {
        jenisPajak: line.jenisPajak,
        tarifBp: line.tarifPphBp,
        dpp: 0,
        potonganPph: 0,
        materials: new Set(),
      });
    }
    const g = groups.get(key);
    g.dpp += Number(line.jumlahBruto);
    g.potonganPph += Number(line.potonganPph);
    g.materials.add(line.materialNama);
  }

  const periode = getWibPeriode(bkk.tanggal);
  const bupotNumbers = [];

  for (const g of groups.values()) {
    const seqType = g.jenisPajak === 'PPH23' ? 'BP23' : 'BP21';
    const table = g.jenisPajak === 'PPH23' ? 'pph23_records' : 'pph21_records';
    const kategori = g.jenisPajak === 'PPH23' ? 'Jasa Angkut & Operasional Vendor' : 'Pembayaran Jasa Vendor Orang Pribadi';
    const { number: noBuktiPotong } = nextSequenceNumber(db, seqType, periode);
    bupotNumbers.push(noBuktiPotong);

    db.prepare(`
      INSERT INTO ${table} (
        tanggal, noBuktiPotong, noBkk, bkkId, vendor, vendorId, npwpNik,
        objekPajak, kategori, tarifBp, dpp, potonganPph, nettoBkk, statusBupot, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, 'TERBIT', ?)
    `).run(
      bkk.tanggal,
      noBuktiPotong,
      bkk.nomorBKK,
      bkk.id,
      supplier?.name || bkk.rekeningAtasNama,
      bkk.supplierId,
      Array.from(g.materials).join(', '),
      kategori,
      g.tarifBp,
      g.dpp,
      g.potonganPph,
      bkk.totalNetto,
      now
    );
  }

  writeBkkAudit(db, {
    bkkId: bkk.id,
    action: 'APPROVE',
    actor,
    details: {
      tanggalLunas: todayWib,
      bupotNumbers,
      autoPaid,
      selfApproved: Boolean(bkk.createdById && actor?.id && bkk.createdById === actor.id),
    },
  });
}

export function approveBkk(db, actor, bkkId) {
  if (!actor || String(actor.role).toUpperCase() !== 'SUPERADMIN') {
    throw new HttpError(403, 'Hanya Super Admin yang dapat menyetujui BKK.');
  }

  return runInTx(db, () => {
    const bkk = db.prepare('SELECT * FROM bkk WHERE id = ?').get(Number(bkkId));
    if (!bkk) throw new HttpError(404, 'BKK tidak ditemukan.');
    if (bkk.status !== 'PENDING') {
      throw new HttpError(400, `BKK berstatus ${bkk.status} tidak dapat disetujui.`);
    }

    if (!bkk.journalUploaded || !bkk.financeUploaded) {
      throw new HttpError(
        400,
        'Validasi Upload ke Program Jurnal dan Program Manajemen Keuangan wajib diselesaikan sebelum BKK dapat disetujui.'
      );
    }

    if (!bkk.bookkeepingStage1Done || !bkk.bookkeepingStage2Done) {
      throw new HttpError(
        400,
        'Pembukuan Tahap 1 dan Pembukuan Tahap 2 wajib diselesaikan terlebih dahulu sebelum BKK dapat disetujui.'
      );
    }

    settleBkkAsPaidTx(db, bkk, actor, { autoPaid: false });

    return getBkkDetail(db, bkk.id);
  });
}

export function uploadBkkToJournal(db, actor, bkkId) {
  if (!actor || !['ADMIN', 'SUPERADMIN'].includes(String(actor.role || '').toUpperCase())) {
    throw new HttpError(403, 'Hanya Admin atau Super Admin yang dapat melakukan upload ke Program Jurnal.');
  }

  return runInTx(db, () => {
    const bkk = db.prepare('SELECT * FROM bkk WHERE id = ?').get(Number(bkkId));
    if (!bkk) throw new HttpError(404, 'BKK tidak ditemukan.');
    if (bkk.status !== 'PENDING') {
      throw new HttpError(400, `BKK berstatus ${bkk.status} tidak dapat diupload ke Program Jurnal.`);
    }
    if (!bkk.financeUploaded) {
      throw new HttpError(
        400,
        'Upload ke Program Manajemen Keuangan harus diselesaikan terlebih dahulu sebelum upload ke Program Jurnal.'
      );
    }
    if (bkk.journalUploaded) {
      throw new HttpError(400, 'BKK sudah diupload ke Program Jurnal.');
    }

    const cmdResult = runUploadToJournalCommand({ db, bkk, actor });

    db.prepare(`
      UPDATE bkk
      SET journalUploaded = 1,
          journalUploadedAt = ?,
          journalUploadedBy = ?,
          journalCommandRef = ?
      WHERE id = ?
    `).run(cmdResult.executedAt, cmdResult.executedBy, cmdResult.externalRef, bkk.id);

    writeBkkAudit(db, {
      bkkId: bkk.id,
      action: 'UPLOAD_JOURNAL_PROGRAM',
      actor,
      details: {
        command: cmdResult.command,
        mode: cmdResult.mode,
        externalRef: cmdResult.externalRef,
        executedAt: cmdResult.executedAt,
      },
    });

    return getBkkDetail(db, bkk.id);
  });
}

export function uploadBkkToFinance(db, actor, bkkId) {
  if (!actor || !['ADMIN', 'SUPERADMIN'].includes(String(actor.role || '').toUpperCase())) {
    throw new HttpError(403, 'Hanya Admin atau Super Admin yang dapat melakukan upload ke Program Manajemen Keuangan.');
  }

  return runInTx(db, () => {
    const bkk = db.prepare('SELECT * FROM bkk WHERE id = ?').get(Number(bkkId));
    if (!bkk) throw new HttpError(404, 'BKK tidak ditemukan.');
    if (bkk.status !== 'PENDING') {
      throw new HttpError(400, `BKK berstatus ${bkk.status} tidak dapat diupload ke Program Manajemen Keuangan.`);
    }
    if (bkk.financeUploaded) {
      throw new HttpError(400, 'BKK sudah diupload ke Program Manajemen Keuangan.');
    }

    const cmdResult = runUploadToFinanceCommand({ db, bkk, actor });

    db.prepare(`
      UPDATE bkk
      SET financeUploaded = 1,
          financeUploadedAt = ?,
          financeUploadedBy = ?,
          financeCommandRef = ?,
          financeApprovedBy = COALESCE(NULLIF(financeApprovedBy, ''), ?),
          financePaidDate = COALESCE(NULLIF(financePaidDate, ''), ?)
      WHERE id = ?
    `).run(
      cmdResult.executedAt,
      cmdResult.executedBy,
      cmdResult.externalRef,
      cmdResult.financeApprovedBy || null,
      cmdResult.financePaidDate || null,
      bkk.id
    );

    writeBkkAudit(db, {
      bkkId: bkk.id,
      action: 'UPLOAD_FINANCIAL_MANAGEMENT',
      actor,
      details: {
        command: cmdResult.command,
        mode: cmdResult.mode,
        externalRef: cmdResult.externalRef,
        executedAt: cmdResult.executedAt,
        financeApprovedBy: cmdResult.financeApprovedBy || null,
        financePaidDate: cmdResult.financePaidDate || null,
      },
    });

    return getBkkDetail(db, bkk.id);
  });
}

function syncParentBkkFromFinanceRequests(db, bkkId) {
  const reqs = db
    .prepare('SELECT * FROM bkk_finance_requests WHERE bkkId = ? ORDER BY periode ASC, id ASC')
    .all(bkkId);
  if (reqs.length === 0) return null;

  const finRefs = reqs.map((r) => String(r.financeCommandRef || '').trim()).filter(Boolean);
  const jrnRefs = reqs.map((r) => String(r.journalCommandRef || '').trim()).filter(Boolean);
  const bkkRefs = reqs.map((r) => String(r.journalBkkRef || '').trim()).filter(Boolean);

  const allApproved = reqs.every((r) => r.syncStatus === 'APPROVED');
  const anyRejected = reqs.some((r) => r.syncStatus === 'REJECTED');
  const rejectedRow = reqs.find((r) => r.syncStatus === 'REJECTED') || null;
  const approvedRow = [...reqs].reverse().find((r) => r.syncStatus === 'APPROVED') || null;

  const financeRefStr = finRefs.length > 0 ? finRefs.join(', ') : null;
  const journalRefStr = jrnRefs.length > 0 ? jrnRefs.join(', ') : null;
  const journalBkkRefStr = bkkRefs.length > 0 ? bkkRefs.join(', ') : null;

  if (allApproved) {
    const executedAt = approvedRow?.approvedAt || getWibDateTime();
    const approver = approvedRow?.approvedBy || 'Admin Keuangan';
    const paidDate = reqs.map((r) => r.paidDate).filter(Boolean).sort().pop() || null;
    db.prepare(`
      UPDATE bkk
      SET financeSyncStatus = 'APPROVED',
          financeUploaded = 1,
          financeUploadedAt = ?,
          financeUploadedBy = ?,
          financeCommandRef = COALESCE(NULLIF(?, ''), financeCommandRef),
          journalUploaded = 1,
          journalUploadedAt = ?,
          journalUploadedBy = ?,
          journalCommandRef = COALESCE(NULLIF(?, ''), journalCommandRef),
          journalBkkRef = COALESCE(NULLIF(?, ''), journalBkkRef),
          financeApprovedBy = ?,
          financePaidDate = COALESCE(NULLIF(?, ''), financePaidDate),
          financeRejectionReason = NULL,
          financeRejectedBy = NULL,
          financeRejectedAt = NULL
      WHERE id = ?
    `).run(
      executedAt,
      approver,
      financeRefStr,
      executedAt,
      approver,
      journalRefStr,
      journalBkkRefStr,
      approver,
      paidDate,
      bkkId
    );
  } else if (anyRejected) {
    db.prepare(`
      UPDATE bkk
      SET financeSyncStatus = 'REJECTED',
          financeCommandRef = ?,
          journalCommandRef = COALESCE(NULLIF(?, ''), journalCommandRef),
          journalBkkRef = COALESCE(NULLIF(?, ''), journalBkkRef),
          financeRejectionReason = ?,
          financeRejectedBy = ?,
          financeRejectedAt = ?,
          financeUploaded = 0,
          journalUploaded = 0
      WHERE id = ?
    `).run(
      financeRefStr,
      journalRefStr,
      journalBkkRefStr,
      rejectedRow?.rejectionReason || null,
      rejectedRow?.rejectedBy || null,
      rejectedRow?.rejectedAt || null,
      bkkId
    );
  } else {
    db.prepare(`
      UPDATE bkk
      SET financeSyncStatus = 'PENDING_APPROVAL',
          financeCommandRef = COALESCE(NULLIF(?, ''), financeCommandRef),
          journalCommandRef = COALESCE(NULLIF(?, ''), journalCommandRef),
          journalBkkRef = COALESCE(NULLIF(?, ''), journalBkkRef),
          financeRejectionReason = NULL,
          financeRejectedBy = NULL,
          financeRejectedAt = NULL
      WHERE id = ?
    `).run(financeRefStr, journalRefStr, journalBkkRefStr, bkkId);
  }

  return {
    allApproved,
    anyRejected,
    finRefs,
    jrnRefs,
    bkkRefs,
  };
}

export async function requestBkkFinanceApproval(db, actor, bkkId, options = {}) {
  if (!actor || !['ADMIN', 'SUPERADMIN'].includes(String(actor.role || '').toUpperCase())) {
    throw new HttpError(
      403,
      'Hanya Admin atau Super Admin yang dapat mengirim permintaan persetujuan ke Program Manajemen Keuangan.'
    );
  }

  const bkk = getBkkDetail(db, bkkId);
  if (bkk.status !== 'PENDING') {
    throw new HttpError(
      400,
      `BKK berstatus ${bkk.status} tidak dapat dikirim untuk persetujuan Keuangan.`
    );
  }
  const syncStatus = String(bkk.financeSyncStatus || 'NONE').toUpperCase();
  if (syncStatus === 'APPROVED' || (bkk.financeUploaded && bkk.journalUploaded)) {
    throw new HttpError(400, 'BKK sudah disetujui dan disinkronkan oleh Program Manajemen Keuangan.');
  }
  if (syncStatus === 'PENDING_APPROVAL') {
    throw new HttpError(400, 'Permintaan persetujuan sedang menunggu respon dari Tim Keuangan.');
  }
  if (!String(bkk.supplierIdProgram || '').trim()) {
    throw new HttpError(
      400,
      'ID Supplier (ID Program) pada Data Master Supplier wajib diisi sebelum mengirim permintaan ke API Manajemen Keuangan.',
      'BKK_SUPPLIER_ID_PROGRAM_REQUIRED'
    );
  }

  // Group lines by distinct expense month (YYYY-MM).
  // 1 month -> 1 Finance Transaction ID; 2+ months -> 1 Finance Transaction ID per month under this single BKK.
  const groups = groupBkkLinesByExpenseMonth(bkk);
  const existingReqs = new Map(
    (bkk.financeRequests || []).map((r) => [r.periode, r])
  );

  // Only send/re-send periods that are REJECTED or not yet submitted (NONE).
  // Periods already APPROVED or still PENDING_APPROVAL are preserved untouched.
  const targetPeriode = options?.periode ? String(options.periode).trim() : null;
  if (targetPeriode && !groups.some((g) => g.periode === targetPeriode)) {
    throw new HttpError(404, `Periode ${targetPeriode} tidak ditemukan pada BKK ini.`);
  }
  const pendingGroups = groups.filter((g) => {
    const reqStatus = String(existingReqs.get(g.periode)?.syncStatus || 'NONE').toUpperCase();
    const isEligible = reqStatus === 'REJECTED' || reqStatus === 'NONE';
    if (!isEligible) return false;
    return targetPeriode ? g.periode === targetPeriode : true;
  });
  if (pendingGroups.length === 0) {
    throw new HttpError(
      400,
      targetPeriode
        ? `Periode ${targetPeriode} sudah disetujui atau sedang menunggu persetujuan Keuangan.`
        : 'Seluruh transaksi bulan pada BKK ini sudah disetujui atau sedang menunggu persetujuan Keuangan.'
    );
  }

  // Outbound HTTP calls run outside SQLite transaction so the DB is never locked on network I/O
  const cmdResults = [];
  for (const group of pendingGroups) {
    const cmdResult = await sendFinanceApprovalRequest({ db, bkk, actor, group });
    cmdResults.push({ group, cmdResult });
  }

  return runInTx(db, () => {
    const latest = db.prepare('SELECT id, status, financeSyncStatus, financeUploaded, journalUploaded FROM bkk WHERE id = ?').get(bkk.id);
    if (!latest) throw new HttpError(404, 'BKK tidak ditemukan.');
    if (latest.status !== 'PENDING') {
      throw new HttpError(
        400,
        `BKK berstatus ${latest.status} tidak dapat dikirim untuk persetujuan Keuangan.`
      );
    }

    const now = getWibDateTime();
    const upsertStmt = db.prepare(`
      INSERT INTO bkk_finance_requests (
        bkkId, periode, noDokumen, tanggalNota, tanggalBeban, nominal,
        financeCommandRef, syncStatus, rejectionReason, rejectedBy, rejectedAt,
        createdAt, updatedAt
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING_APPROVAL', NULL, NULL, NULL, ?, ?)
      ON CONFLICT(bkkId, periode) DO UPDATE SET
        noDokumen = excluded.noDokumen,
        tanggalNota = excluded.tanggalNota,
        tanggalBeban = excluded.tanggalBeban,
        nominal = excluded.nominal,
        financeCommandRef = COALESCE(NULLIF(excluded.financeCommandRef, ''), bkk_finance_requests.financeCommandRef),
        syncStatus = 'PENDING_APPROVAL',
        rejectionReason = NULL,
        rejectedBy = NULL,
        rejectedAt = NULL,
        updatedAt = excluded.updatedAt
    `);

    const findRefConflictStmt = db.prepare(`
      SELECT r.bkkId, r.periode, b.nomorBKK
      FROM bkk_finance_requests r
      LEFT JOIN bkk b ON b.id = r.bkkId
      WHERE r.financeCommandRef = ?
        AND NOT (r.bkkId = ? AND r.periode = ?)
      LIMIT 1
    `);

    const auditTransactions = [];
    for (const { group, cmdResult } of cmdResults) {
      const idTrxKeu = String(cmdResult.idTrxKeu || cmdResult.requestRef || '').trim() || null;
      if (idTrxKeu) {
        const conflict = findRefConflictStmt.get(idTrxKeu, bkk.id, group.periode);
        if (conflict) {
          const ownerLabel = conflict.nomorBKK
            ? `${conflict.nomorBKK} (periode ${conflict.periode})`
            : `BKK #${conflict.bkkId} (periode ${conflict.periode})`;
          throw new HttpError(
            409,
            `ID Transaksi Keuangan "${idTrxKeu}" yang dikembalikan oleh API Keuangan sudah digunakan oleh ${ownerLabel}.`,
            'BKK_FINANCE_DUPLICATE_TRX_ID'
          );
        }
      }
      upsertStmt.run(
        bkk.id,
        group.periode,
        group.noDokumen,
        group.tanggalNota,
        group.tanggalBeban,
        Number(group.nominal || 0),
        idTrxKeu,
        now,
        now
      );
      auditTransactions.push({
        periode: group.periode,
        no_dokumen: group.noDokumen,
        tanggal_nota: group.tanggalNota,
        tanggal_beban: group.tanggalBeban,
        nominal: Number(group.nominal || 0),
        id_trx_keu: idTrxKeu,
        mode: cmdResult.mode,
        httpStatus: cmdResult.httpStatus ?? null,
      });
    }

    const aggregated = syncParentBkkFromFinanceRequests(db, bkk.id);

    writeBkkAudit(db, {
      bkkId: bkk.id,
      action: 'FINANCE_APPROVAL_REQUESTED',
      actor,
      details: {
        command: cmdResults[0]?.cmdResult?.command || 'REQUEST_FINANCE_APPROVAL',
        mode: cmdResults[0]?.cmdResult?.mode || 'DUMMY_COMMAND',
        transactionCount: groups.length,
        id_trx_keu: aggregated?.finRefs?.join(', ') || null,
        transactions: auditTransactions,
        requestedAt: cmdResults[0]?.cmdResult?.requestedAt || now,
        previousSyncStatus: syncStatus,
      },
    });

    return getBkkDetail(db, bkk.id);
  });
}

function findBkkByFinanceTrxId(db, idTrxKeu) {
  const reqRow = db
    .prepare('SELECT * FROM bkk_finance_requests WHERE financeCommandRef = ? LIMIT 1')
    .get(idTrxKeu);
  if (reqRow) {
    const bkk = db.prepare('SELECT * FROM bkk WHERE id = ?').get(reqRow.bkkId);
    if (bkk) return { bkk, reqRow };
  }
  const bkk = db
    .prepare('SELECT * FROM bkk WHERE financeCommandRef = ? ORDER BY id DESC LIMIT 1')
    .get(idTrxKeu);
  if (!bkk) {
    throw new HttpError(
      404,
      `BKK dengan id_trx_keu "${idTrxKeu}" tidak ditemukan.`,
      'BKK_FINANCE_TRX_NOT_FOUND'
    );
  }
  return { bkk, reqRow: null };
}

function resolveBkkForFinanceCallback(db, bkkIdOrNull, idTrxKeu) {
  if (bkkIdOrNull !== null && bkkIdOrNull !== undefined && String(bkkIdOrNull).trim() !== '') {
    const bkk = db.prepare('SELECT * FROM bkk WHERE id = ?').get(Number(bkkIdOrNull));
    if (!bkk) throw new HttpError(404, 'BKK tidak ditemukan.');
    const reqRows = db
      .prepare('SELECT * FROM bkk_finance_requests WHERE bkkId = ? ORDER BY periode ASC')
      .all(bkk.id);
    if (reqRows.length > 0) {
      const matched = reqRows.find((r) => String(r.financeCommandRef || '').trim() === idTrxKeu);
      if (!matched) {
        const expected = reqRows.map((r) => r.financeCommandRef).filter(Boolean).join(', ');
        throw new HttpError(
          409,
          `id_trx_keu "${idTrxKeu}" tidak cocok dengan ID transaksi keuangan BKK ini ("${expected}").`,
          'BKK_FINANCE_TRX_MISMATCH'
        );
      }
      return { bkk, reqRow: matched };
    }
    const existingRef = String(bkk.financeCommandRef || '').trim();
    if (existingRef && existingRef !== idTrxKeu) {
      throw new HttpError(
        409,
        `id_trx_keu "${idTrxKeu}" tidak cocok dengan ID transaksi keuangan BKK ini ("${existingRef}").`,
        'BKK_FINANCE_TRX_MISMATCH'
      );
    }
    return { bkk, reqRow: null };
  }
  return findBkkByFinanceTrxId(db, idTrxKeu);
}

const ID_TRX_KEU_MAX_LENGTH = 100;

function validateIdTrxKeuVarchar(rawValue, missingCode) {
  if (rawValue === undefined || rawValue === null) {
    throw new HttpError(400, 'id_trx_keu wajib berupa string (VARCHAR(100)) dan tidak boleh kosong.', missingCode);
  }
  if (typeof rawValue !== 'string') {
    throw new HttpError(
      400,
      'id_trx_keu harus bertipe string (VARCHAR(100)).',
      'BKK_FINANCE_INVALID_TRX_ID_TYPE'
    );
  }
  const trimmed = rawValue.trim();
  if (!trimmed) {
    throw new HttpError(400, 'id_trx_keu wajib diisi dan tidak boleh kosong.', missingCode);
  }
  if (trimmed.length > ID_TRX_KEU_MAX_LENGTH) {
    throw new HttpError(
      400,
      `id_trx_keu maksimal ${ID_TRX_KEU_MAX_LENGTH} karakter (VARCHAR(100)).`,
      'BKK_FINANCE_TRX_ID_TOO_LONG'
    );
  }
  return trimmed;
}

export function approveBkkFromFinance(db, actor, bkkIdOrNull, payload = {}) {
  const idTrxKeu = validateIdTrxKeuVarchar(payload.id_trx_keu, 'BKK_FINANCE_APPROVE_MISSING_REFS');
  const yangMelunasi = String(payload.dilunasi_oleh ?? payload.yang_melunasi ?? '').trim();
  const tglPelunasanRaw = String(payload.tgl_pelunasan ?? '').trim();
  const jurnalUmh = String(payload.jurnal_umh ?? '').trim();
  const jurnalBkk = String(payload.jurnal_bkk ?? '').trim();
  const remoteStatus = payload.status !== undefined && payload.status !== null
    ? String(payload.status).trim()
    : null;

  if (!idTrxKeu || !jurnalUmh || !jurnalBkk) {
    throw new HttpError(
      400,
      'id_trx_keu, jurnal_umh, dan jurnal_bkk wajib diisi saat menyetujui BKK dari Manajemen Keuangan.',
      'BKK_FINANCE_APPROVE_MISSING_REFS'
    );
  }

  if (!yangMelunasi) {
    throw new HttpError(
      400,
      'dilunasi_oleh (nama penyetuju dari Tim Keuangan) wajib diisi saat menyetujui BKK dari Manajemen Keuangan.',
      'BKK_FINANCE_APPROVE_MISSING_APPROVER'
    );
  }

  if (tglPelunasanRaw && !isValidDateStr(tglPelunasanRaw)) {
    throw new HttpError(
      400,
      'Format tgl_pelunasan harus YYYY-MM-DD.',
      'BKK_FINANCE_APPROVE_INVALID_DATE'
    );
  }

  return runInTx(db, () => {
    const { bkk, reqRow } = resolveBkkForFinanceCallback(db, bkkIdOrNull, idTrxKeu);
    if (!['PENDING', 'APPROVED'].includes(bkk.status)) {
      throw new HttpError(400, `BKK berstatus ${bkk.status} tidak dapat disetujui dari Manajemen Keuangan.`);
    }

    const executedAt = getWibDateTime();
    const paidDate = tglPelunasanRaw || getWibDate();

    if (reqRow) {
      db.prepare(`
        UPDATE bkk_finance_requests
        SET syncStatus = 'APPROVED',
            journalCommandRef = ?,
            journalBkkRef = ?,
            approvedBy = ?,
            approvedAt = ?,
            paidDate = ?,
            rejectionReason = NULL,
            rejectedBy = NULL,
            rejectedAt = NULL,
            updatedAt = ?
        WHERE id = ?
      `).run(jurnalUmh, jurnalBkk, yangMelunasi, executedAt, paidDate, executedAt, reqRow.id);

      syncParentBkkFromFinanceRequests(db, bkk.id);
    } else {
      db.prepare(`
        UPDATE bkk
        SET financeSyncStatus = 'APPROVED',
            financeUploaded = 1,
            financeUploadedAt = ?,
            financeUploadedBy = ?,
            financeCommandRef = ?,
            journalUploaded = 1,
            journalUploadedAt = ?,
            journalUploadedBy = ?,
            journalCommandRef = ?,
            journalBkkRef = ?,
            financeApprovedBy = ?,
            financePaidDate = COALESCE(NULLIF(?, ''), financePaidDate),
            financeRejectionReason = NULL,
            financeRejectedBy = NULL,
            financeRejectedAt = NULL
        WHERE id = ?
      `).run(
        executedAt,
        yangMelunasi,
        idTrxKeu,
        executedAt,
        yangMelunasi,
        jurnalUmh,
        jurnalBkk,
        yangMelunasi,
        paidDate,
        bkk.id
      );
    }

    writeBkkAudit(db, {
      bkkId: bkk.id,
      action: 'FINANCE_SYNC_APPROVED',
      actor: actor || { id: null, name: yangMelunasi, role: 'SYSTEM' },
      details: {
        periode: reqRow?.periode || null,
        id_trx_keu: idTrxKeu,
        dilunasi_oleh: yangMelunasi,
        tgl_pelunasan: paidDate,
        jurnal_umh: jurnalUmh,
        jurnal_bkk: jurnalBkk,
        status: remoteStatus,
        approvedAt: executedAt,
      },
    });

    return getBkkDetail(db, bkk.id);
  });
}

export function rejectBkkFromFinance(db, actor, bkkIdOrNull, payload = {}) {
  const idTrxKeu = validateIdTrxKeuVarchar(payload.id_trx_keu, 'BKK_FINANCE_REJECT_MISSING_TRX_ID');
  const alasanReject = String(payload.alasan_reject ?? '').trim();

  if (!idTrxKeu) {
    throw new HttpError(
      400,
      'id_trx_keu wajib diisi saat menolak BKK dari Manajemen Keuangan.',
      'BKK_FINANCE_REJECT_MISSING_TRX_ID'
    );
  }

  if (!alasanReject) {
    throw new HttpError(
      400,
      'alasan_reject wajib diisi saat menolak BKK dari Manajemen Keuangan.',
      'BKK_FINANCE_REJECT_REASON_REQUIRED'
    );
  }

  return runInTx(db, () => {
    const { bkk, reqRow } = resolveBkkForFinanceCallback(db, bkkIdOrNull, idTrxKeu);
    if (bkk.status !== 'PENDING') {
      throw new HttpError(400, `BKK berstatus ${bkk.status} tidak dapat ditolak dari Manajemen Keuangan.`);
    }
    const syncStatus = String(reqRow?.syncStatus || bkk.financeSyncStatus || 'NONE').toUpperCase();
    if (syncStatus === 'APPROVED' || (!reqRow && bkk.financeUploaded && bkk.journalUploaded)) {
      throw new HttpError(400, 'BKK yang sudah disetujui dan disinkronkan tidak dapat ditolak.');
    }

    const rejectedAt = getWibDateTime();
    const rejectedBy = String(actor?.name || 'Financial Management System').trim();

    if (reqRow) {
      db.prepare(`
        UPDATE bkk_finance_requests
        SET syncStatus = 'REJECTED',
            financeCommandRef = NULL,
            rejectionReason = ?,
            rejectedBy = ?,
            rejectedAt = ?,
            updatedAt = ?
        WHERE id = ?
      `).run(alasanReject, rejectedBy, rejectedAt, rejectedAt, reqRow.id);

      syncParentBkkFromFinanceRequests(db, bkk.id);
    } else {
      db.prepare(`
        UPDATE bkk
        SET financeSyncStatus = 'REJECTED',
            financeCommandRef = NULL,
            financeRejectionReason = ?,
            financeRejectedBy = ?,
            financeRejectedAt = ?,
            financeUploaded = 0,
            journalUploaded = 0
        WHERE id = ?
      `).run(alasanReject, rejectedBy, rejectedAt, bkk.id);
    }

    writeBkkAudit(db, {
      bkkId: bkk.id,
      action: 'FINANCE_SYNC_REJECTED',
      actor: actor || { id: null, name: rejectedBy, role: 'SYSTEM' },
      reason: alasanReject,
      details: {
        periode: reqRow?.periode || null,
        id_trx_keu: idTrxKeu,
        alasan_reject: alasanReject,
        rejectedBy,
        rejectedAt,
      },
    });

    return getBkkDetail(db, bkk.id);
  });
}

export function syncBkkFinanceSettlement(db, actor, bkkId, payload = {}) {
  if (!actor || !['ADMIN', 'SUPERADMIN'].includes(String(actor.role || '').toUpperCase())) {
    throw new HttpError(403, 'Hanya Admin atau Super Admin yang dapat menyinkronkan pelunasan keuangan.');
  }

  return runInTx(db, () => {
    const bkk = db.prepare('SELECT * FROM bkk WHERE id = ?').get(Number(bkkId));
    if (!bkk) throw new HttpError(404, 'BKK tidak ditemukan.');

    const nextApprovedBy =
      payload.financeApprovedBy ?? payload.approvedBy ?? bkk.financeApprovedBy ?? null;
    const nextPaidDate =
      payload.financePaidDate ?? payload.tanggalLunas ?? bkk.financePaidDate ?? null;

    db.prepare(`
      UPDATE bkk
      SET financeApprovedBy = ?,
          financePaidDate = ?
      WHERE id = ?
    `).run(nextApprovedBy, nextPaidDate, bkk.id);

    writeBkkAudit(db, {
      bkkId: bkk.id,
      action: 'FINANCE_SETTLEMENT_SYNCED',
      actor,
      details: {
        financeApprovedBy: nextApprovedBy,
        financePaidDate: nextPaidDate,
      },
    });

    return getBkkDetail(db, bkk.id);
  });
}

export function updateBkkSupplier(db, actor, bkkId, supplierId) {
  if (!actor || !['ADMIN', 'SUPERADMIN'].includes(String(actor.role || '').toUpperCase())) {
    throw new HttpError(403, 'Hanya Admin atau Super Admin yang dapat mengubah supplier BKK.');
  }
  const supIdNum = Number(supplierId);
  if (!supIdNum) {
    throw new HttpError(400, 'ID Supplier tidak valid.');
  }

  return runInTx(db, () => {
    const bkk = db.prepare('SELECT * FROM bkk WHERE id = ?').get(Number(bkkId));
    if (!bkk) throw new HttpError(404, 'BKK tidak ditemukan.');
    if (!['PENDING', 'APPROVED'].includes(bkk.status)) {
      throw new HttpError(400, `BKK berstatus ${bkk.status} tidak dapat diubah.`);
    }
    if (bkk.financeUploaded || String(bkk.financeSyncStatus || '').toUpperCase() === 'PENDING_APPROVAL') {
      throw new HttpError(
        400,
        'Supplier tidak dapat diubah saat menunggu persetujuan atau setelah disetujui oleh Manajemen Keuangan.',
        'BKK_SUPPLIER_LOCKED_AFTER_FINANCE_UPLOAD'
      );
    }

    const sup = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(supIdNum);
    if (!sup) throw new HttpError(404, 'Supplier tidak ditemukan.');

    const nextBank = sup.bank || bkk.bank;
    const nextNoRekening = sup.noRekening || bkk.noRekening;
    const nextRekeningAtasNama = sup.rekeningAtasNama || sup.name || bkk.rekeningAtasNama;
    const nextPenerima = sup.penerima || nextRekeningAtasNama;

    db.prepare(`
      UPDATE bkk
      SET supplierId = ?,
          bank = ?,
          noRekening = ?,
          rekeningAtasNama = ?,
          penerima = ?
      WHERE id = ?
    `).run(sup.id, nextBank, nextNoRekening, nextRekeningAtasNama, nextPenerima, bkk.id);

    writeBkkAudit(db, {
      bkkId: bkk.id,
      action: 'BKK_SUPPLIER_UPDATED',
      actor,
      details: {
        previousSupplierId: bkk.supplierId,
        newSupplierId: sup.id,
        supplierName: sup.name,
        bank: nextBank,
        noRekening: nextNoRekening,
      },
    });

    return getBkkDetail(db, bkk.id);
  });
}

export function updateBkkAdjustments(db, actor, bkkId, adjustments = []) {
  if (!actor || String(actor.role || '').toUpperCase() !== 'SUPERADMIN') {
    throw new HttpError(403, 'Hanya Super Admin yang dapat mengubah penyesuaian (potongan/tambahan) BKK.');
  }

  return runInTx(db, () => {
    const bkk = db.prepare('SELECT * FROM bkk WHERE id = ?').get(Number(bkkId));
    if (!bkk) throw new HttpError(404, 'BKK tidak ditemukan.');
    if (bkk.status !== 'PENDING') {
      throw new HttpError(400, `Penyesuaian hanya dapat diubah saat BKK berstatus PENDING (saat ini: ${bkk.status}).`);
    }

    const syncStatus = String(bkk.financeSyncStatus || 'NONE').toUpperCase();
    const finReqCount = Number(
      db.prepare('SELECT COUNT(*) AS c FROM bkk_finance_requests WHERE bkkId = ?').get(bkk.id)?.c || 0
    );
    if (
      syncStatus !== 'NONE' ||
      bkk.financeUploaded ||
      bkk.journalUploaded ||
      Boolean(bkk.financeCommandRef) ||
      Boolean(bkk.journalCommandRef) ||
      finReqCount > 0
    ) {
      throw new HttpError(
        400,
        'Penyesuaian tidak dapat diubah setelah permintaan persetujuan Keuangan & Jurnal diajukan.',
        'BKK_ADJUSTMENTS_LOCKED_AFTER_REQUEST'
      );
    }

    const bkkLines = db
      .prepare(`
        SELECT bl.*, rm.parentRoMaterialId
        FROM bkk_line bl
        LEFT JOIN jurnal_material jm ON jm.id = bl.jurnalMaterialId
        LEFT JOIN ro_material rm ON rm.id = jm.roMaterialId
        WHERE bl.bkkId = ? AND bl.aktif = 1
        ORDER BY bl.id ASC
      `)
      .all(bkk.id);
    if (bkkLines.length === 0) {
      throw new HttpError(400, 'BKK tidak memiliki baris transaksi aktif.');
    }

    const {
      preparedAdjustments,
      totalBruto,
      totalPotonganPph,
      totalAdjustment,
      totalNetto,
    } = prepareBkkAdjustments(adjustments, bkkLines, bkk.tanggal);

    const prevAdj = Number(bkk.totalAdjustment || 0);
    const prevNetto = Number(bkk.totalNetto || 0);
    const now = getWibDateTime();

    const trgRow = db
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name = 'trg_bkk_before_update'")
      .get();

    db.exec('DROP TRIGGER IF EXISTS trg_bkk_before_update;');
    try {
      db.prepare(`
        UPDATE bkk
        SET totalBruto = ?,
            totalPotonganPph = ?,
            totalAdjustment = ?,
            totalNetto = ?
        WHERE id = ?
      `).run(totalBruto, totalPotonganPph, totalAdjustment, totalNetto, bkk.id);
    } finally {
      if (trgRow?.sql) db.exec(trgRow.sql);
    }

    db.prepare('DELETE FROM bkk_adjustment WHERE bkkId = ?').run(bkk.id);
    if (preparedAdjustments.length > 0) {
      const adjStmt = db.prepare(`
        INSERT INTO bkk_adjustment (
          bkkId, type, deskripsi, quantity, operator, price, amount, signedAmount, periode, createdAt
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const adj of preparedAdjustments) {
        adjStmt.run(
          bkk.id,
          adj.type,
          adj.deskripsi,
          adj.quantity,
          adj.operator,
          adj.price,
          adj.amount,
          adj.signedAmount,
          adj.periode,
          now
        );
      }
    }

    writeBkkAudit(db, {
      bkkId: bkk.id,
      action: 'BKK_ADJUSTMENTS_UPDATED',
      actor,
      details: {
        previousTotalAdjustment: prevAdj,
        newTotalAdjustment: totalAdjustment,
        previousTotalNetto: prevNetto,
        newTotalNetto: totalNetto,
        adjustmentCount: preparedAdjustments.length,
      },
    });

    return getBkkDetail(db, bkk.id);
  });
}

export function updateBkkBookkeeping(db, actor, bkkId, payload = {}) {
  if (!actor || !['ADMIN', 'SUPERADMIN'].includes(String(actor.role || '').toUpperCase())) {
    throw new HttpError(403, 'Hanya Admin atau Super Admin yang dapat memperbarui pembukuan BKK.');
  }

  return runInTx(db, () => {
    const bkk = db.prepare('SELECT * FROM bkk WHERE id = ?').get(Number(bkkId));
    if (!bkk) throw new HttpError(404, 'BKK tidak ditemukan.');
    if (!['PENDING', 'APPROVED'].includes(bkk.status)) {
      throw new HttpError(400, `BKK berstatus ${bkk.status} tidak dapat diubah.`);
    }

    const now = getWibDateTime();
    const actorName = actor?.name || actor?.email || 'Admin';
    const actorId = Number.isInteger(Number(actor?.id)) && Number(actor?.id) > 0 ? Number(actor.id) : null;
    const stageNum = payload.stage !== undefined ? Number(payload.stage) : null;

    if (stageNum === 1) {
      if (!bkk.financeUploaded || !bkk.journalUploaded) {
        throw new HttpError(
          400,
          'Tahap 1 (Manajemen Keuangan) dan Tahap 2 (Program Jurnal) wajib diselesaikan terlebih dahulu sebelum Pembukuan Tahap 1 dapat diisi.'
        );
      }
      if (bkk.bookkeepingStage1Done) {
        throw new HttpError(400, 'Pembukuan Tahap 1 sudah disimpan dan dikunci.');
      }
      const nextTanggalTahap1 =
        payload.tanggalPembukuanTahap1 !== undefined
          ? String(payload.tanggalPembukuanTahap1 || '').trim()
          : String(bkk.tanggalPembukuanTahap1 || '').trim();
      const nextRekeningSumber =
        payload.rekeningSumber !== undefined
          ? String(payload.rekeningSumber || '').trim()
          : String(bkk.rekeningSumber || '').trim();
      const nextRekeningSumberAtasNama =
        payload.rekeningSumberAtasNama !== undefined
          ? (String(payload.rekeningSumberAtasNama || '').trim() || null)
          : bkk.rekeningSumberAtasNama;
      const nextNomorRef =
        payload.nomorReferensiPembukuan !== undefined
          ? String(payload.nomorReferensiPembukuan || '').trim()
          : String(bkk.nomorReferensiPembukuan || '').trim();

      if (!nextTanggalTahap1 || !nextNomorRef || !nextRekeningSumber) {
        throw new HttpError(
          400,
          'Tanggal Pembukuan, Nomor Referensi, dan Kirim dari Rekening wajib diisi untuk menyimpan Pembukuan Tahap 1.',
          'BKK_STAGE_1_REQUIRED_FIELDS'
        );
      }

      db.prepare(`
        UPDATE bkk
        SET tanggalPembukuanTahap1 = ?,
            rekeningSumber = ?,
            rekeningSumberAtasNama = ?,
            nomorReferensiPembukuan = ?,
            bookkeepingStage1Done = 1,
            bookkeepingStage1At = ?,
            bookkeepingStage1By = ?,
            bookkeepingStage1ById = ?
        WHERE id = ?
      `).run(
        nextTanggalTahap1,
        nextRekeningSumber,
        nextRekeningSumberAtasNama,
        nextNomorRef,
        now,
        actorName,
        actorId,
        bkk.id
      );

      writeBkkAudit(db, {
        bkkId: bkk.id,
        action: 'BKK_BOOKKEEPING_STAGE_1_SAVED',
        actor,
        details: {
          tanggalPembukuanTahap1: nextTanggalTahap1,
          rekeningSumber: nextRekeningSumber,
          nomorReferensiPembukuan: nextNomorRef,
          bookkeepingStage1Done: true,
          bookkeepingStage1By: actorName,
          bookkeepingStage1ById: actorId,
        },
      });

      return getBkkDetail(db, bkk.id);
    }

    if (stageNum === 2) {
      if (!bkk.financeUploaded || !bkk.journalUploaded) {
        throw new HttpError(
          400,
          'Tahap 1 (Manajemen Keuangan) dan Tahap 2 (Program Jurnal) wajib diselesaikan terlebih dahulu sebelum Pembukuan Tahap 2 dapat diisi.'
        );
      }
      if (!bkk.bookkeepingStage1Done) {
        throw new HttpError(
          400,
          'Pembukuan Tahap 1 (Tahap 3) wajib diselesaikan terlebih dahulu sebelum Pembukuan Tahap 2 (Tahap 4) dapat diisi.'
        );
      }
      if (bkk.bookkeepingStage2Done) {
        throw new HttpError(400, 'Pembukuan Tahap 2 sudah disimpan dan dikunci.');
      }
      const nextTanggalTahap2 =
        payload.tanggalPembukuanTahap2 !== undefined
          ? String(payload.tanggalPembukuanTahap2 || '').trim()
          : String(bkk.tanggalPembukuanTahap2 || '').trim();

      if (!nextTanggalTahap2) {
        throw new HttpError(
          400,
          'Tanggal Pembukuan wajib diisi untuk menyimpan Pembukuan Tahap 2.',
          'BKK_STAGE_2_REQUIRED_FIELDS'
        );
      }

      db.prepare(`
        UPDATE bkk
        SET tanggalPembukuanTahap2 = ?,
            bookkeepingStage2Done = 1,
            bookkeepingStage2At = ?,
            bookkeepingStage2By = ?,
            bookkeepingStage2ById = ?
        WHERE id = ?
      `).run(
        nextTanggalTahap2,
        now,
        actorName,
        actorId,
        bkk.id
      );

      writeBkkAudit(db, {
        bkkId: bkk.id,
        action: 'BKK_BOOKKEEPING_STAGE_2_SAVED',
        actor,
        details: {
          tanggalPembukuanTahap2: nextTanggalTahap2,
          bookkeepingStage2Done: true,
          bookkeepingStage2By: actorName,
          bookkeepingStage2ById: actorId,
        },
      });

      if (bkk.status === 'PENDING') {
        settleBkkAsPaidTx(db, bkk, actor, { autoPaid: true });
      }

      return getBkkDetail(db, bkk.id);
    }

    // Legacy fallback when stage is not explicitly specified
    const nextTanggalTahap1 =
      payload.tanggalPembukuanTahap1 !== undefined
        ? (payload.tanggalPembukuanTahap1 || null)
        : bkk.tanggalPembukuanTahap1;
    const nextRekeningSumber =
      payload.rekeningSumber !== undefined
        ? (payload.rekeningSumber || null)
        : bkk.rekeningSumber;
    const nextRekeningSumberAtasNama =
      payload.rekeningSumberAtasNama !== undefined
        ? (payload.rekeningSumberAtasNama || null)
        : bkk.rekeningSumberAtasNama;
    const nextNomorRef =
      payload.nomorReferensiPembukuan !== undefined
        ? (payload.nomorReferensiPembukuan || null)
        : bkk.nomorReferensiPembukuan;
    const nextTanggalTahap2 =
      payload.tanggalPembukuanTahap2 !== undefined
        ? (payload.tanggalPembukuanTahap2 || null)
        : bkk.tanggalPembukuanTahap2;

    db.prepare(`
      UPDATE bkk
      SET tanggalPembukuanTahap1 = ?,
          rekeningSumber = ?,
          rekeningSumberAtasNama = ?,
          nomorReferensiPembukuan = ?,
          tanggalPembukuanTahap2 = ?
      WHERE id = ?
    `).run(
      nextTanggalTahap1,
      nextRekeningSumber,
      nextRekeningSumberAtasNama,
      nextNomorRef,
      nextTanggalTahap2,
      bkk.id
    );

    writeBkkAudit(db, {
      bkkId: bkk.id,
      action: 'BKK_BOOKKEEPING_UPDATED',
      actor,
      details: {
        tanggalPembukuanTahap1: nextTanggalTahap1,
        rekeningSumber: nextRekeningSumber,
        nomorReferensiPembukuan: nextNomorRef,
        tanggalPembukuanTahap2: nextTanggalTahap2,
      },
    });

    return getBkkDetail(db, bkk.id);
  });
}

export function recordBkkPrint(db, actor, bkkId) {
  if (!actor) throw new HttpError(401, 'Otentikasi diperlukan.');
  return runInTx(db, () => {
    const bkk = db.prepare('SELECT id, nomorBKK, status FROM bkk WHERE id = ?').get(Number(bkkId));
    if (!bkk) throw new HttpError(404, 'BKK tidak ditemukan.');
    writeBkkAudit(db, {
      bkkId: bkk.id,
      action: 'CETAK',
      actor,
      details: { statusAtPrint: bkk.status },
    });
    return { success: true };
  });
}

export function addBkkDocument(db, actor, bkkId, docPayload) {
  if (!actor) throw new HttpError(401, 'Otentikasi diperlukan.');
  return runInTx(db, () => {
    const bkk = db.prepare('SELECT id, status FROM bkk WHERE id = ?').get(Number(bkkId));
    if (!bkk) throw new HttpError(404, 'BKK tidak ditemukan.');
    if (bkk.status !== 'PENDING') {
      throw new HttpError(
        400,
        `Dokumen fisik hanya dapat diunggah saat BKK berstatus PENDING (saat ini: ${bkk.status}).`,
        'BKK_DOCUMENT_UPLOAD_LOCKED'
      );
    }
    const existingDoc = db
      .prepare("SELECT id FROM bkk_documents WHERE bkkId = ? AND status <> 'REJECTED' LIMIT 1")
      .get(bkk.id);
    if (existingDoc) {
      throw new HttpError(
        409,
        'Berkas fisik bertanda tangan sudah diunggah dan diajukan untuk approval. Admin tidak dapat mengunggah berkas lagi.',
        'BKK_DOCUMENT_ALREADY_UPLOADED'
      );
    }
    const verRow = db.prepare('SELECT COALESCE(MAX(version), 0) AS maxVer FROM bkk_documents WHERE bkkId = ?').get(bkk.id);
    const nextVersion = Number(verRow?.maxVer || 0) + 1;
    const now = getWibDateTime();

    const res = db
      .prepare(`
        INSERT INTO bkk_documents (
          bkkId, version, fileName, originalName, filePath, fileSize, fileType,
          notes, status, uploadedBy, uploadedAt, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ARCHIVE', ?, ?, ?, ?)
      `)
      .run(
        bkk.id,
        nextVersion,
        docPayload.fileName,
        docPayload.originalName,
        docPayload.filePath,
        docPayload.fileSize || 0,
        docPayload.fileType || '',
        docPayload.notes || '',
        actor.name,
        now,
        now,
        now
      );

    writeBkkAudit(db, {
      bkkId: bkk.id,
      action: 'UPLOAD_ARCHIVE',
      actor,
      details: { version: nextVersion, fileName: docPayload.originalName },
    });

    return db.prepare('SELECT * FROM bkk_documents WHERE id = ?').get(Number(res.lastInsertRowid));
  });
}

export function hardDeleteBkk(db, actor, bkkId) {
  if (!actor || String(actor.role).toUpperCase() !== 'SUPERADMIN') {
    throw new HttpError(403, 'Hanya Super Admin yang dapat menghapus BKK.');
  }

  return runInTx(db, () => {
    const bkk = db.prepare('SELECT * FROM bkk WHERE id = ?').get(Number(bkkId));
    if (!bkk) throw new HttpError(404, 'BKK tidak ditemukan.');
    if (bkk.status === 'APPROVED') {
      throw new HttpError(400, 'BKK LUNAS/APPROVED tidak dapat dihapus.');
    }

    const linkedInvoices = db
      .prepare(`
        SELECT DISTINCT i.id, i.nomorInvoice, i.status, i.parentInvoiceId
        FROM invoice i
        JOIN invoice_line il ON il.invoiceId = i.id
        WHERE il.jurnalMaterialId IN (SELECT jurnalMaterialId FROM bkk_line WHERE bkkId = ?)
          AND il.aktif = 1
      `)
      .all(bkk.id);

    const approvedLinkedInv = linkedInvoices.find((inv) => inv.status === 'APPROVED');
    if (approvedLinkedInv) {
      throw new HttpError(
        400,
        `BKK tidak dapat dihapus karena Invoice terkait (${approvedLinkedInv.nomorInvoice}) sudah berstatus APPROVED/LUNAS.`
      );
    }

    const deleteGuards = db
      .prepare(`
        SELECT name, sql FROM sqlite_master
        WHERE type = 'trigger'
          AND name IN (
            'trg_no_delete_bkk',
            'trg_no_delete_bkk_line',
            'trg_no_delete_pph21',
            'trg_no_delete_pph23',
            'trg_bkk_audit_no_delete',
            'trg_no_delete_invoice',
            'trg_no_delete_invoice_line',
            'trg_invoice_audit_no_delete'
          )
      `)
      .all();

    for (const trg of deleteGuards) {
      db.exec(`DROP TRIGGER IF EXISTS "${trg.name}";`);
    }

    try {
      for (const inv of linkedInvoices) {
        db.prepare('UPDATE invoice SET parentInvoiceId = ? WHERE parentInvoiceId = ?').run(
          inv.parentInvoiceId ?? null,
          inv.id
        );
        db.prepare('DELETE FROM invoice_documents WHERE invoiceId = ?').run(inv.id);
        db.prepare('DELETE FROM invoice_audit_logs WHERE invoiceId = ?').run(inv.id);
        db.prepare('DELETE FROM invoice_line WHERE invoiceId = ?').run(inv.id);
        db.prepare('DELETE FROM invoice WHERE id = ?').run(inv.id);
      }

      db.prepare('UPDATE bkk SET parentBkkId = ? WHERE parentBkkId = ?').run(bkk.parentBkkId ?? null, bkk.id);
      db.prepare('DELETE FROM pph21_records WHERE bkkId = ?').run(bkk.id);
      db.prepare('DELETE FROM pph23_records WHERE bkkId = ?').run(bkk.id);
      db.prepare('DELETE FROM bkk_finance_requests WHERE bkkId = ?').run(bkk.id);
      db.prepare('DELETE FROM bkk_adjustment WHERE bkkId = ?').run(bkk.id);
      db.prepare('DELETE FROM bkk_audit_logs WHERE bkkId = ?').run(bkk.id);
      db.prepare('DELETE FROM bkk_line WHERE bkkId = ?').run(bkk.id);
      db.prepare('DELETE FROM bkk WHERE id = ?').run(bkk.id);
    } finally {
      for (const trg of deleteGuards) {
        if (trg.sql) db.exec(trg.sql);
      }
    }

    return {
      id: bkk.id,
      nomorBKK: bkk.nomorBKK,
      status: bkk.status,
      deletedInvoiceIds: linkedInvoices.map((inv) => inv.id),
    };
  });
}
