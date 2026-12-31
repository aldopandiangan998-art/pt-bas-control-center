/**
 * server/services/invoiceService.js
 * Multi-line customer Invoice submission, PPN tied to ro_material.kenaPpn (V-03),
 * PPh defaulting to material.pphRate*100 with optional 0 override,
 * single SUPERADMIN approval, separate customer payment tracking (LUNAS <-> BELUM_DIBAYAR on O-03),
 * creator/SUPERADMIN withdrawal (DITARIK), and optional Faktur Pajak number on APPROVED.
 */
import {
  HttpError,
  calcLineAmount,
  calcTaxAmount,
  deriveGiDates,
  fromX100,
  getWibDate,
  getWibDateTime,
  getWibPeriode,
  isValidDateStr,
  roundHalfUp,
  runInTx,
} from '../timeUtils.js';
import { writeInvoiceAudit } from './auditService.js';
import { nextSequenceNumber } from './numberingService.js';
import { runUploadInvoiceToJournalCommand, runUploadInvoiceToFinanceCommand } from './bkkCommandService.js';

export function computeInvoiceCalculations(lines = [], diskon = 0) {
  const safeDiskon = Math.max(0, Number(diskon) || 0);
  const dpp = lines.reduce((sum, l) => sum + Number(l.dpp || 0), 0);
  const defaultPpn = lines.reduce((sum, l) => sum + Number(l.ppnNominal || 0), 0);
  const defaultPph = lines.reduce((sum, l) => sum + Number(l.pphNominal || 0), 0);
  const defaultTotal = Math.max(0, dpp - safeDiskon + defaultPpn - defaultPph);

  const taxableBase = Math.max(0, dpp - safeDiskon);
  const scale = dpp > 0 ? taxableBase / dpp : 0;

  const ppnByRate = new Map();
  const pphByRate = new Map();
  for (const l of lines) {
    const lDpp = Number(l.dpp || 0);
    const ppnBp = Math.trunc(Number(l.tarifPpnBp || 0));
    const pphBp = Math.trunc(Number(l.tarifPphBp || 0));
    if (ppnBp > 0) ppnByRate.set(ppnBp, (ppnByRate.get(ppnBp) || 0) + lDpp);
    if (pphBp > 0) pphByRate.set(pphBp, (pphByRate.get(pphBp) || 0) + lDpp);
  }

  let recalcPpn = 0;
  for (const [bp, grpDpp] of ppnByRate.entries()) {
    const scaled = safeDiskon > 0 ? roundHalfUp(grpDpp * scale) : grpDpp;
    recalcPpn += calcTaxAmount(scaled, bp);
  }

  let recalcPph = 0;
  for (const [bp, grpDpp] of pphByRate.entries()) {
    const scaled = safeDiskon > 0 ? roundHalfUp(grpDpp * scale) : grpDpp;
    recalcPph += calcTaxAmount(scaled, bp);
  }

  const recalcTotal = Math.max(0, taxableBase + recalcPpn - recalcPph);
  const selisihTagihan = recalcTotal - defaultTotal;
  const pphRates = [...pphByRate.keys()].map((bp) => bp / 100).sort((a, b) => a - b);

  return {
    diskon: safeDiskon,
    pphRates,
    default: {
      dpp,
      ppn: defaultPpn,
      pph: defaultPph,
      total: defaultTotal,
    },
    recalculated: {
      dpp,
      taxableBase,
      ppn: recalcPpn,
      pph: recalcPph,
      total: recalcTotal,
    },
    selisihTagihan,
  };
}

function formatInvoiceRow(db, row) {
  if (!row) return null;

  const lines = db
    .prepare(`
      SELECT
        il.*,
        rm.parentRoMaterialId,
        sj.nomorSuratJalan AS sjNomorSuratJalan,
        sj.nomorNota AS sjNomorNota,
        sj.nopol AS sjNopol,
        sj.tanggalGi AS sjTanggalGi,
        sj.tanggalDibuat AS sjTanggalDibuat,
        sj.volumeX100 AS sjVolumeX100
      FROM invoice_line il
      JOIN jurnal_material jm ON jm.id = il.jurnalMaterialId
      JOIN ro_material rm ON rm.id = jm.roMaterialId
      LEFT JOIN surat_jalan sj ON sj.id = il.suratJalanId
      WHERE il.invoiceId = ?
      ORDER BY il.tanggalJurnal ASC, il.suratJalanId ASC, il.id ASC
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
        tarifPpnPct: l.tarifPpnBp / 100,
        tarifPphPct: l.tarifPphBp / 100,
      };
    });

  const isPerGi = lines.some((l) => l.suratJalanId !== null && l.suratJalanId !== undefined);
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
          tanggalJurnal: l.tanggalJurnal,
          nomorSuratJalan: l.sjNomorSuratJalan || null,
          nomorNota: l.sjNomorNota || null,
          nopol: l.sjNopol || null,
          notaDate: l.notaDate,
          expenseDate: l.expenseDate,
          materialNama: isRoot ? l.materialNama : null,
          volumeX100: isRoot ? Number(l.volumeX100 || 0) : Number(l.sjVolumeX100 || l.volumeX100 || 0),
          volume: fromX100(isRoot ? Number(l.volumeX100 || 0) : Number(l.sjVolumeX100 || l.volumeX100 || 0)),
          rootHargaSatuan: isRoot ? fromX100(l.hargaSatuanX100) : 0,
          rootDpp: 0,
          jasaAngkutNama: null,
          jasaAngkutHargaSatuan: 0,
          jasaAngkutDpp: 0,
          totalDpp: 0,
          totalPpn: 0,
          totalPph: 0,
        });
      }
      const g = giMap.get(l.suratJalanId);
      g.totalDpp += Number(l.dpp || 0);
      g.totalPpn += Number(l.ppnNominal || 0);
      g.totalPph += Number(l.pphNominal || 0);
      if (isRoot) {
        g.materialNama = l.materialNama;
        g.volumeX100 = Number(l.volumeX100 || 0);
        g.volume = fromX100(g.volumeX100);
        g.rootHargaSatuan = fromX100(l.hargaSatuanX100);
        g.rootDpp += Number(l.dpp || 0);
      } else {
        g.jasaAngkutNama = l.materialNama;
        g.jasaAngkutHargaSatuan = fromX100(l.hargaSatuanX100);
        g.jasaAngkutDpp += Number(l.dpp || 0);
      }
    }
    for (const g of giMap.values()) giTransactions.push(g);
  }

  const auditLogs = db
    .prepare('SELECT * FROM invoice_audit_logs WHERE invoiceId = ? ORDER BY id DESC')
    .all(row.id);

  const documents = db
    .prepare('SELECT * FROM invoice_documents WHERE invoiceId = ? ORDER BY version DESC, id DESC')
    .all(row.id);

  const selfApproved =
    row.status === 'APPROVED' &&
    (Boolean(row.createdBy && row.approvedBy && row.createdBy === row.approvedBy) ||
      auditLogs.some((l) => l.action === 'APPROVE' && l.actorId && l.actorId === row.createdById));

  const rootLines = lines.filter((l) => l.parentRoMaterialId === null || l.parentRoMaterialId === undefined);
  const volumeLines = rootLines.length > 0 ? rootLines : lines;
  const totalVolumeX100 = volumeLines.reduce((sum, l) => sum + Number(l.volumeX100 || 0), 0);
  const calculationSummary = computeInvoiceCalculations(lines, Number(row.diskon || 0));

  return {
    ...row,
    invoiceMode: isPerGi ? 'PER_GI' : 'PER_JOURNAL',
    lines,
    giTransactions,
    auditLogs,
    documents,
    selfApproved,
    totalVolumeX100,
    totalVolume: fromX100(totalVolumeX100),
    calculationSummary,
  };
}

export function listAvailableJurnalsForInvoice(db, roId = null) {
  const roClause = roId ? 'AND j.roId = ?' : '';
  const params = roId ? [Number(roId)] : [];

  const rows = db
    .prepare(`
      SELECT
        jm.id AS jurnalMaterialId,
        jm.jurnalId,
        jm.roMaterialId,
        jm.jumlahSj,
        jm.volumeX100,
        jm.hargaJualX100,
        jm.nominalJual,
        j.tanggal AS tanggalJurnal,
        j.roId,
        r.nomorRO,
        r.nomorPoCustomer,
        r.jenisRO,
        r.bentukMuatan,
        r.jenisWajibPajak,
        r.customerId,
        c.name AS customerNama,
        c.alamat AS customerAlamat,
        c.npwp AS customerNpwp,
        s.name AS supplierNama,
        rm.parentRoMaterialId,
        rm.kenaPpn,
        m.id AS materialId,
        m.name AS materialNama,
        m.pphRate,
        COALESCE(m.itemType, 'MATERIAL') AS itemType
      FROM jurnal_material jm
      JOIN jurnal j ON j.id = jm.jurnalId
      JOIN ro r ON r.id = j.roId
      JOIN customers c ON c.id = r.customerId
      LEFT JOIN suppliers s ON s.id = r.supplierId
      JOIN ro_material rm ON rm.id = jm.roMaterialId
      JOIN materials m ON m.id = rm.materialId
      WHERE j.statusLock = 'LOCKED'
        AND jm.volumeX100 > 0
        AND NOT EXISTS (
          SELECT 1 FROM invoice_line il
          WHERE il.jurnalMaterialId = jm.id AND il.suratJalanId IS NULL AND il.aktif = 1
        )
        AND (
          NOT EXISTS (
            SELECT 1 FROM invoice_line il
            WHERE il.jurnalMaterialId = jm.id AND il.suratJalanId IS NOT NULL AND il.aktif = 1
          )
          OR EXISTS (
            SELECT 1 FROM surat_jalan sj
            WHERE sj.jurnalId = jm.jurnalId
              AND sj.status = 'RESMI'
              AND sj.roMaterialId = COALESCE(rm.parentRoMaterialId, rm.id)
              AND NOT EXISTS (
                SELECT 1 FROM invoice_line il
                WHERE il.jurnalMaterialId = jm.id AND il.suratJalanId = sj.id AND il.aktif = 1
              )
          )
        )
        ${roClause}
      ORDER BY r.id DESC, j.tanggal ASC, rm.urutan ASC, jm.id ASC
    `)
    .all(...params);

  return rows.map((row) => {
    const dpp = calcLineAmount(row.volumeX100, row.hargaJualX100);
    const tarifPpnBp = row.kenaPpn ? 1100 : 0;
    const defaultTarifPphBp = roundHalfUp(Number(row.pphRate || 0) * 100);
    return {
      ...row,
      volume: fromX100(row.volumeX100),
      hargaSatuan: fromX100(row.hargaJualX100),
      dpp,
      tarifPpnBp,
      ppnNominal: calcTaxAmount(dpp, tarifPpnBp),
      defaultTarifPphBp,
      defaultPphNominal: calcTaxAmount(dpp, defaultTarifPphBp),
    };
  });
}

export function listInvoices(db, filters = {}) {
  const clauses = [];
  const params = [];

  if (filters.roId) {
    clauses.push('i.roId = ?');
    params.push(Number(filters.roId));
  }
  if (filters.customerId) {
    clauses.push('i.customerId = ?');
    params.push(Number(filters.customerId));
  }
  if (filters.status) {
    clauses.push('i.status = ?');
    params.push(String(filters.status).toUpperCase());
  }
  if (filters.statusBayar) {
    clauses.push('i.statusBayar = ?');
    params.push(String(filters.statusBayar).toUpperCase());
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(`
      SELECT
        i.*,
        r.nomorRO,
        r.tanggalRO,
        r.nomorPoCustomer,
        r.jenisRO,
        r.bentukMuatan,
        r."top" AS roTop,
        r.jenisWajibPajak,
        s.name AS supplierNama,
        u.email AS createdByEmail
      FROM invoice i
      JOIN ro r ON r.id = i.roId
      LEFT JOIN suppliers s ON s.id = r.supplierId
      LEFT JOIN users u ON u.id = i.createdById
      ${where}
      ORDER BY i.id DESC
    `)
    .all(...params);

  return rows.map((r) => formatInvoiceRow(db, r));
}

export function getInvoiceDetail(db, invoiceId) {
  const row = db
    .prepare(`
      SELECT
        i.*,
        r.nomorRO,
        r.tanggalRO,
        r.nomorPoCustomer,
        r.jenisRO,
        r.bentukMuatan,
        r."top" AS roTop,
        r.jenisWajibPajak,
        s.name AS supplierNama,
        u.email AS createdByEmail
      FROM invoice i
      JOIN ro r ON r.id = i.roId
      LEFT JOIN suppliers s ON s.id = r.supplierId
      LEFT JOIN users u ON u.id = i.createdById
      WHERE i.id = ?
    `)
    .get(Number(invoiceId));

  if (!row) throw new HttpError(404, 'Invoice tidak ditemukan.');
  return formatInvoiceRow(db, row);
}

export function createInvoiceTx(db, actor, payload) {
  if (!actor) throw new HttpError(401, 'Otentikasi diperlukan.');

  const {
    roId,
    tanggal = getWibDate(),
    bankAccountId = null,
    kirimKeRekening = null,
    rekeningAtasNama = null,
    parentInvoiceId = null,
    jurnalIds = null,
    linePphOverrides = {},
    lines,
  } = payload || {};

  if (!roId) throw new HttpError(400, 'RO wajib dipilih untuk pengajuan Invoice.');
  if (!isValidDateStr(tanggal)) throw new HttpError(400, 'Tanggal Invoice tidak valid (YYYY-MM-DD).');

  const hasJurnalIds = Array.isArray(jurnalIds) && jurnalIds.length > 0;
  const hasLines = Array.isArray(lines) && lines.length > 0;
  if (!hasJurnalIds && !hasLines) {
    throw new HttpError(400, 'Minimal 1 Jurnal Harian LOCKED wajib dipilih.');
  }

  const ro = db.prepare('SELECT * FROM ro WHERE id = ?').get(Number(roId));
  if (!ro) throw new HttpError(404, 'Received Order tidak ditemukan.');
  if (!['APPROVED', 'SELESAI'].includes(ro.status)) {
    throw new HttpError(400, `Invoice tidak dapat diajukan untuk RO berstatus ${ro.status}.`);
  }

  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(ro.customerId);
  if (!customer) throw new HttpError(404, 'Customer RO tidak ditemukan.');

  let bankRekStr = kirimKeRekening ? String(kirimKeRekening).trim() : null;
  let bankAnStr = rekeningAtasNama ? String(rekeningAtasNama).trim() : null;
  if (bankAccountId) {
    const acc = db.prepare('SELECT * FROM bank_accounts WHERE id = ? AND aktif = 1').get(Number(bankAccountId));
    if (!acc) throw new HttpError(400, 'Rekening bank perusahaan tidak ditemukan atau tidak aktif.');
    bankRekStr = bankRekStr || `${acc.bank} - ${acc.nomorRekening}`;
    bankAnStr = bankAnStr || acc.rekeningAtasNama;
  } else if (!bankRekStr) {
    const defaultAcc = db
      .prepare('SELECT * FROM bank_accounts WHERE supplierId IS NULL AND aktif = 1 ORDER BY id ASC LIMIT 1')
      .get();
    if (defaultAcc) {
      bankRekStr = `${defaultAcc.bank} - ${defaultAcc.nomorRekening}`;
      bankAnStr = bankAnStr || defaultAcc.rekeningAtasNama;
    }
  }

  let candidateLines = lines;
  if (hasJurnalIds && !hasLines) {
    candidateLines = [];
    for (const rawJId of jurnalIds) {
      const jId = Number(rawJId);
      const j = db.prepare('SELECT * FROM jurnal WHERE id = ?').get(jId);
      if (!j) throw new HttpError(404, `Jurnal #${jId} tidak ditemukan.`);
      if (j.roId !== ro.id) throw new HttpError(400, `Jurnal #${jId} berasal dari RO berbeda.`);
      if (j.statusLock !== 'LOCKED') {
        throw new HttpError(400, `Jurnal tanggal ${j.tanggal} masih OPEN dan belum dikunci.`);
      }
      const jms = db
        .prepare('SELECT id FROM jurnal_material WHERE jurnalId = ? AND volumeX100 > 0 ORDER BY id ASC')
        .all(jId);
      if (jms.length === 0) {
        throw new HttpError(400, `Jurnal tanggal ${j.tanggal} tidak memiliki volume kirim resmi.`);
      }
      for (const jm of jms) {
        const override = linePphOverrides?.[jm.id] ?? linePphOverrides?.[String(jm.id)];
        candidateLines.push(
          override !== undefined ? { jurnalMaterialId: jm.id, tarifPphBp: override } : { jurnalMaterialId: jm.id }
        );
      }
    }
  }

  const seenKeys = new Set();
  const selectedJurnalIds = new Set();
  const hasPerGiLines = Boolean(payload?.allowPartialGi) || candidateLines.some((l) => Boolean(l?.suratJalanId));
  const preparedLines = [];

  for (const rawLine of candidateLines) {
    const jmId = Number(rawLine?.jurnalMaterialId ?? rawLine);
    const suratJalanId = rawLine?.suratJalanId ? Number(rawLine.suratJalanId) : null;
    if (!jmId) throw new HttpError(400, 'jurnalMaterialId tidak valid.');
    const dedupKey = `${jmId}:${suratJalanId ?? 'WHOLE'}`;
    if (seenKeys.has(dedupKey)) {
      throw new HttpError(400, `Item jurnal #${jmId} duplikat dalam pengajuan Invoice.`);
    }
    seenKeys.add(dedupKey);

    const jm = db
      .prepare(`
        SELECT
          jm.*,
          j.roId,
          j.tanggal AS tanggalJurnal,
          j.statusLock,
          rm.kenaPpn,
          m.name AS materialNama,
          m.pphRate,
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

    let lineVolumeX100 = jm.volumeX100;
    let notaDate = rawLine?.notaDate || null;
    let expenseDate = rawLine?.expenseDate || null;

    if (suratJalanId) {
      const sj = db.prepare('SELECT * FROM surat_jalan WHERE id = ?').get(suratJalanId);
      if (!sj) throw new HttpError(404, `GI #${suratJalanId} tidak ditemukan.`);
      if (sj.status !== 'RESMI') {
        throw new HttpError(400, `GI ${sj.nomorSuratJalan || sj.nomorNota || sj.id} belum berstatus RESMI.`);
      }
      if (sj.jurnalId !== jm.jurnalId || sj.roId !== ro.id) {
        throw new HttpError(400, `GI #${suratJalanId} tidak cocok dengan Jurnal/RO.`);
      }
      if (rawLine?.volumeX100 !== undefined && rawLine?.volumeX100 !== null) {
        lineVolumeX100 = Number(rawLine.volumeX100);
      } else {
        lineVolumeX100 = sj.volumeX100;
      }
      const derived = deriveGiDates(sj);
      notaDate = notaDate || derived.notaDate;
      expenseDate = expenseDate || derived.expenseDate;
    } else {
      const derived = deriveGiDates({ tanggalGi: jm.tanggalJurnal });
      notaDate = notaDate || derived.notaDate;
      expenseDate = expenseDate || derived.expenseDate;
    }

    if (lineVolumeX100 <= 0) {
      throw new HttpError(400, `Item "${jm.materialNama}" pada ${jm.tanggalJurnal} bervolume 0.`);
    }

    const activeWholeLine = db
      .prepare(`
        SELECT i.nomorInvoice FROM invoice_line il
        JOIN invoice i ON i.id = il.invoiceId
        WHERE il.jurnalMaterialId = ? AND il.suratJalanId IS NULL AND il.aktif = 1
      `)
      .get(jmId);
    if (activeWholeLine) {
      throw new HttpError(
        409,
        `Item "${jm.materialNama}" tanggal ${jm.tanggalJurnal} sudah masuk Invoice aktif ${activeWholeLine.nomorInvoice}.`,
        'DUPLICATE_ACTIVE_INVOICE_LINE'
      );
    }

    if (suratJalanId) {
      const activeGiLine = db
        .prepare(`
          SELECT i.nomorInvoice FROM invoice_line il
          JOIN invoice i ON i.id = il.invoiceId
          WHERE il.jurnalMaterialId = ? AND il.suratJalanId = ? AND il.aktif = 1
        `)
        .get(jmId, suratJalanId);
      if (activeGiLine) {
        throw new HttpError(
          409,
          `GI #${suratJalanId} untuk "${jm.materialNama}" sudah masuk Invoice aktif ${activeGiLine.nomorInvoice}.`,
          'DUPLICATE_ACTIVE_INVOICE_LINE'
        );
      }
    } else {
      const activeAnyGiLine = db
        .prepare(`
          SELECT i.nomorInvoice FROM invoice_line il
          JOIN invoice i ON i.id = il.invoiceId
          WHERE il.jurnalMaterialId = ? AND il.suratJalanId IS NOT NULL AND il.aktif = 1
        `)
        .get(jmId);
      if (activeAnyGiLine) {
        throw new HttpError(
          409,
          `Sebagian GI pada "${jm.materialNama}" tanggal ${jm.tanggalJurnal} sudah masuk Invoice aktif ${activeAnyGiLine.nomorInvoice}. Pilih per GI.`,
          'DUPLICATE_ACTIVE_INVOICE_LINE'
        );
      }
    }

    selectedJurnalIds.add(jm.jurnalId);

    const dpp = calcLineAmount(lineVolumeX100, jm.hargaJualX100);
    const tarifPpnBp = jm.kenaPpn ? 1100 : 0;
    const ppnNominal = calcTaxAmount(dpp, tarifPpnBp);

    const defaultPphBp = roundHalfUp(Number(jm.pphRate || 0) * 100);
    let tarifPphBp = defaultPphBp;
    if (rawLine && rawLine.applyPph === false) {
      tarifPphBp = 0;
    } else if (rawLine && rawLine.tarifPphBp !== undefined && rawLine.tarifPphBp !== null) {
      const reqBp = Math.trunc(Number(rawLine.tarifPphBp));
      if (reqBp !== 0 && reqBp !== defaultPphBp) {
        throw new HttpError(
          400,
          `Tarif PPh item "${jm.materialNama}" hanya boleh ${defaultPphBp} bp atau 0 (bebas potong).`
        );
      }
      tarifPphBp = reqBp;
    }
    const pphNominal = calcTaxAmount(dpp, tarifPphBp);

    preparedLines.push({
      jurnalMaterialId: jm.id,
      suratJalanId,
      notaDate,
      expenseDate,
      tanggalJurnal: jm.tanggalJurnal,
      materialNama: jm.materialNama,
      itemType: jm.itemType,
      volumeX100: lineVolumeX100,
      hargaSatuanX100: jm.hargaJualX100,
      dpp,
      tarifPpnBp,
      ppnNominal,
      tarifPphBp,
      pphNominal,
    });
  }

  // R-IN-01: Enforce whole-Jurnal selection only for legacy whole-journal Invoice creation
  if (!hasPerGiLines) {
    const seenJmIds = new Set(preparedLines.map((l) => l.jurnalMaterialId));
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

  const totalDpp = preparedLines.reduce((sum, l) => sum + l.dpp, 0);
  const totalPpn = preparedLines.reduce((sum, l) => sum + l.ppnNominal, 0);
  const totalPph = preparedLines.reduce((sum, l) => sum + l.pphNominal, 0);
  const totalTagihan = totalDpp + totalPpn - totalPph;

  const { number: nomorInvoice } = nextSequenceNumber(db, 'INV', getWibPeriode(tanggal));
  const now = getWibDateTime();

  const invRes = db
    .prepare(`
      INSERT INTO invoice (
        nomorInvoice, roId, customerId, tanggal, customerNama, customerAlamat, npwp,
        kirimKeRekening, rekeningAtasNama, totalDpp, totalPpn, totalPph, totalTagihan,
        status, statusBayar, createdById, createdBy, createdAt, parentInvoiceId
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 'BELUM_DIBAYAR', ?, ?, ?, ?)
    `)
    .run(
      nomorInvoice,
      ro.id,
      customer.id,
      tanggal,
      customer.name,
      customer.alamat || null,
      customer.npwp || null,
      bankRekStr,
      bankAnStr,
      totalDpp,
      totalPpn,
      totalPph,
      totalTagihan,
      Number.isInteger(Number(actor.id)) && Number(actor.id) > 0 ? Number(actor.id) : null,
      actor.name,
      now,
      parentInvoiceId ? Number(parentInvoiceId) : null
    );

  const invoiceId = Number(invRes.lastInsertRowid);
  const lineStmt = db.prepare(`
    INSERT INTO invoice_line (
      invoiceId, jurnalMaterialId, suratJalanId, notaDate, expenseDate, tanggalJurnal, materialNama, itemType,
      volumeX100, hargaSatuanX100, dpp, tarifPpnBp, ppnNominal, tarifPphBp, pphNominal, aktif
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  for (const line of preparedLines) {
    lineStmt.run(
      invoiceId,
      line.jurnalMaterialId,
      line.suratJalanId ?? null,
      line.notaDate ?? null,
      line.expenseDate ?? null,
      line.tanggalJurnal,
      line.materialNama,
      line.itemType,
      line.volumeX100,
      line.hargaSatuanX100,
      line.dpp,
      line.tarifPpnBp,
      line.ppnNominal,
      line.tarifPphBp,
      line.pphNominal
    );
  }

  writeInvoiceAudit(db, {
    invoiceId,
    action: 'AJUKAN',
    actor,
    details: { nomorInvoice, roId: ro.id, lineCount: preparedLines.length, totalTagihan },
  });

  return getInvoiceDetail(db, invoiceId);
}

export function submitInvoice(db, actor, payload) {
  if (!actor) throw new HttpError(401, 'Otentikasi diperlukan.');
  return runInTx(db, () => createInvoiceTx(db, actor, payload));
}

export function withdrawInvoice(db, actor, invoiceId, reason = null) {
  if (!actor) throw new HttpError(401, 'Otentikasi diperlukan.');

  return runInTx(db, () => {
    const inv = db.prepare('SELECT * FROM invoice WHERE id = ?').get(Number(invoiceId));
    if (!inv) throw new HttpError(404, 'Invoice tidak ditemukan.');
    if (inv.status !== 'PENDING') {
      throw new HttpError(400, `Hanya Invoice berstatus PENDING yang dapat ditarik (saat ini: ${inv.status}).`);
    }
    const isSuperAdmin = String(actor.role).toUpperCase() === 'SUPERADMIN';
    const isCreator = inv.createdById && actor.id && Number(inv.createdById) === Number(actor.id);
    if (!isSuperAdmin && !isCreator) {
      throw new HttpError(403, 'Hanya pembuat Invoice atau Super Admin yang dapat menarik Invoice.');
    }

    const now = getWibDateTime();
    const cleanReason = reason ? String(reason).trim() : 'Ditarik sebelum approval';
    db.prepare(`
      UPDATE invoice SET status = 'DITARIK', withdrawnBy = ?, withdrawnAt = ? WHERE id = ?
    `).run(actor.name, now, inv.id);

    writeInvoiceAudit(db, {
      invoiceId: inv.id,
      action: 'TARIK',
      actor,
      reason: cleanReason,
    });

    return getInvoiceDetail(db, inv.id);
  });
}

export function rejectInvoice(db, actor, invoiceId, reason) {
  if (!actor || String(actor.role).toUpperCase() !== 'SUPERADMIN') {
    throw new HttpError(403, 'Hanya Super Admin yang dapat menolak Invoice.');
  }
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) {
    throw new HttpError(400, 'Alasan penolakan Invoice wajib diisi.');
  }

  return runInTx(db, () => {
    const inv = db.prepare('SELECT * FROM invoice WHERE id = ?').get(Number(invoiceId));
    if (!inv) throw new HttpError(404, 'Invoice tidak ditemukan.');
    if (inv.status !== 'PENDING') {
      throw new HttpError(400, `Invoice berstatus ${inv.status} tidak dapat ditolak.`);
    }

    const now = getWibDateTime();
    db.prepare(`
      UPDATE invoice SET status = 'DITOLAK', approvedBy = ?, approvedAt = ?, rejectionReason = ? WHERE id = ?
    `).run(actor.name, now, cleanReason, inv.id);

    writeInvoiceAudit(db, {
      invoiceId: inv.id,
      action: 'TOLAK',
      actor,
      reason: cleanReason,
    });

    return getInvoiceDetail(db, inv.id);
  });
}

export function approveInvoice(db, actor, invoiceId) {
  if (!actor || String(actor.role).toUpperCase() !== 'SUPERADMIN') {
    throw new HttpError(403, 'Hanya Super Admin yang dapat menyetujui Invoice.');
  }

  return runInTx(db, () => {
    const inv = db.prepare('SELECT * FROM invoice WHERE id = ?').get(Number(invoiceId));
    if (!inv) throw new HttpError(404, 'Invoice tidak ditemukan.');
    if (inv.status !== 'PENDING') {
      throw new HttpError(400, `Invoice berstatus ${inv.status} tidak dapat disetujui.`);
    }

    if (!inv.journalUploaded || !inv.financeUploaded) {
      throw new HttpError(
        400,
        'Validasi Upload ke Program Jurnal dan Program Manajemen Keuangan wajib diselesaikan sebelum Invoice dapat disetujui.'
      );
    }

    const now = getWibDateTime();
    const todayWib = getWibDate();
    db.prepare(`
      UPDATE invoice
      SET status = 'APPROVED',
          approvedBy = ?,
          approvedAt = ?,
          statusBayar = 'LUNAS',
          tanggalBayar = ?,
          paidMarkedBy = ?,
          paidMarkedAt = ?
      WHERE id = ?
    `).run(actor.name, now, todayWib, actor.name, now, inv.id);

    writeInvoiceAudit(db, {
      invoiceId: inv.id,
      action: 'APPROVE',
      actor,
      details: {
        selfApproved: Boolean(inv.createdById && actor.id && inv.createdById === actor.id),
        statusBayar: 'LUNAS',
        tanggalBayar: todayWib,
      },
    });

    return getInvoiceDetail(db, inv.id);
  });
}

export function uploadInvoiceToJournal(db, actor, invoiceId) {
  if (!actor || !['ADMIN', 'SUPERADMIN'].includes(String(actor.role || '').toUpperCase())) {
    throw new HttpError(403, 'Hanya Admin atau Super Admin yang dapat melakukan upload ke Program Jurnal.');
  }

  return runInTx(db, () => {
    const inv = db.prepare('SELECT * FROM invoice WHERE id = ?').get(Number(invoiceId));
    if (!inv) throw new HttpError(404, 'Invoice tidak ditemukan.');
    if (inv.status !== 'PENDING') {
      throw new HttpError(400, `Invoice berstatus ${inv.status} tidak dapat diupload ke Program Jurnal.`);
    }
    if (inv.journalUploaded) {
      throw new HttpError(400, 'Invoice sudah diupload ke Program Jurnal.');
    }

    const cmdResult = runUploadInvoiceToJournalCommand({ db, invoice: inv, actor });

    db.prepare(`
      UPDATE invoice
      SET journalUploaded = 1,
          journalUploadedAt = ?,
          journalUploadedBy = ?,
          journalCommandRef = ?
      WHERE id = ?
    `).run(cmdResult.executedAt, cmdResult.executedBy, cmdResult.externalRef, inv.id);

    writeInvoiceAudit(db, {
      invoiceId: inv.id,
      action: 'UPLOAD_JOURNAL_PROGRAM',
      actor,
      details: {
        command: cmdResult.command,
        mode: cmdResult.mode,
        externalRef: cmdResult.externalRef,
        executedAt: cmdResult.executedAt,
      },
    });

    return getInvoiceDetail(db, inv.id);
  });
}

export function uploadInvoiceToFinance(db, actor, invoiceId) {
  if (!actor || !['ADMIN', 'SUPERADMIN'].includes(String(actor.role || '').toUpperCase())) {
    throw new HttpError(403, 'Hanya Admin atau Super Admin yang dapat melakukan upload ke Program Manajemen Keuangan.');
  }

  return runInTx(db, () => {
    const inv = db.prepare('SELECT * FROM invoice WHERE id = ?').get(Number(invoiceId));
    if (!inv) throw new HttpError(404, 'Invoice tidak ditemukan.');
    if (inv.status !== 'PENDING') {
      throw new HttpError(400, `Invoice berstatus ${inv.status} tidak dapat diupload ke Program Manajemen Keuangan.`);
    }
    if (!inv.journalUploaded) {
      throw new HttpError(
        400,
        'Upload ke Program Jurnal harus diselesaikan terlebih dahulu sebelum upload ke Program Manajemen Keuangan.'
      );
    }
    if (inv.financeUploaded) {
      throw new HttpError(400, 'Invoice sudah diupload ke Program Manajemen Keuangan.');
    }

    const cmdResult = runUploadInvoiceToFinanceCommand({ db, invoice: inv, actor });

    db.prepare(`
      UPDATE invoice
      SET financeUploaded = 1,
          financeUploadedAt = ?,
          financeUploadedBy = ?,
          financeCommandRef = ?
      WHERE id = ?
    `).run(cmdResult.executedAt, cmdResult.executedBy, cmdResult.externalRef, inv.id);

    writeInvoiceAudit(db, {
      invoiceId: inv.id,
      action: 'UPLOAD_FINANCIAL_MANAGEMENT',
      actor,
      details: {
        command: cmdResult.command,
        mode: cmdResult.mode,
        externalRef: cmdResult.externalRef,
        executedAt: cmdResult.executedAt,
      },
    });

    return getInvoiceDetail(db, inv.id);
  });
}

export function markInvoicePaid(db, actor, invoiceId, tanggalBayar = getWibDate()) {
  if (!actor) {
    throw new HttpError(401, 'Otentikasi diperlukan.');
  }
  if (!isValidDateStr(tanggalBayar)) {
    throw new HttpError(400, 'Tanggal bayar tidak valid (YYYY-MM-DD).');
  }

  return runInTx(db, () => {
    const inv = db.prepare('SELECT * FROM invoice WHERE id = ?').get(Number(invoiceId));
    if (!inv) throw new HttpError(404, 'Invoice tidak ditemukan.');
    if (inv.status !== 'APPROVED') {
      throw new HttpError(400, 'Hanya Invoice berstatus APPROVED yang dapat ditandai LUNAS.');
    }
    if (inv.statusBayar === 'LUNAS') {
      throw new HttpError(400, 'Invoice ini sudah berstatus LUNAS.');
    }

    const now = getWibDateTime();
    db.prepare(`
      UPDATE invoice
      SET statusBayar = 'LUNAS', tanggalBayar = ?, paidMarkedBy = ?, paidMarkedAt = ?
      WHERE id = ?
    `).run(tanggalBayar, actor.name, now, inv.id);

    writeInvoiceAudit(db, {
      invoiceId: inv.id,
      action: 'TANDAI_LUNAS',
      actor,
      details: { tanggalBayar },
    });

    return getInvoiceDetail(db, inv.id);
  });
}

export function revertInvoicePaid(db, actor, invoiceId, reason) {
  if (!actor || String(actor.role).toUpperCase() !== 'SUPERADMIN') {
    throw new HttpError(403, 'Hanya Super Admin yang dapat membatalkan status LUNAS Invoice.');
  }
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) {
    throw new HttpError(400, 'Alasan pembatalan pelunasan wajib diisi.');
  }

  return runInTx(db, () => {
    const inv = db.prepare('SELECT * FROM invoice WHERE id = ?').get(Number(invoiceId));
    if (!inv) throw new HttpError(404, 'Invoice tidak ditemukan.');
    if (inv.status !== 'APPROVED' || inv.statusBayar !== 'LUNAS') {
      throw new HttpError(400, 'Hanya Invoice APPROVED & LUNAS yang dapat dibatalkan pelunasannya.');
    }

    db.prepare(`
      UPDATE invoice
      SET statusBayar = 'BELUM_DIBAYAR', tanggalBayar = NULL, paidMarkedBy = NULL, paidMarkedAt = NULL
      WHERE id = ?
    `).run(inv.id);

    writeInvoiceAudit(db, {
      invoiceId: inv.id,
      action: 'BATAL_LUNAS',
      actor,
      reason: cleanReason,
      details: { previousTanggalBayar: inv.tanggalBayar },
    });

    return getInvoiceDetail(db, inv.id);
  });
}

export function updateInvoiceDetails(db, actor, invoiceId, payload = {}) {
  if (!actor) throw new HttpError(401, 'Otentikasi diperlukan.');

  return runInTx(db, () => {
    const inv = db.prepare('SELECT * FROM invoice WHERE id = ?').get(Number(invoiceId));
    if (!inv) throw new HttpError(404, 'Invoice tidak ditemukan.');

    const hasHandoverUpdate = payload.tanggalSerahTerima !== undefined;
    const isHandoverAlreadyDone = Boolean(inv.tanggalSerahTerima);
    if (hasHandoverUpdate && isHandoverAlreadyDone) {
      throw new HttpError(
        400,
        'Rincian Serah Terima sudah disimpan dan terkunci secara permanen.',
        'INVOICE_HANDOVER_LOCKED'
      );
    }

    const nextTanggalSerahTerima = hasHandoverUpdate
      ? (payload.tanggalSerahTerima ? String(payload.tanggalSerahTerima).trim() : null)
      : inv.tanggalSerahTerima;
    const nextDisahkanOleh = payload.disahkanOleh !== undefined
      ? (payload.disahkanOleh ? String(payload.disahkanOleh).trim() : null)
      : (inv.disahkanOleh || actor.name);

    const hasSettlementUpdate =
      payload.bankAccountId !== undefined ||
      payload.kirimKeRekening !== undefined ||
      payload.rekeningAtasNama !== undefined ||
      payload.nomorReferensi !== undefined ||
      payload.tanggalBayar !== undefined;

    const isSettlementAlreadyDone =
      String(inv.statusBayar || '').toUpperCase() === 'LUNAS' ||
      Boolean(inv.tanggalBayar && inv.nomorReferensi);

    if (hasSettlementUpdate && isSettlementAlreadyDone) {
      throw new HttpError(
        400,
        'Rincian Pelunasan sudah disimpan dan terkunci secara permanen.',
        'INVOICE_SETTLEMENT_LOCKED'
      );
    }

    if (hasSettlementUpdate && !nextTanggalSerahTerima) {
      throw new HttpError(
        400,
        'Selesaikan Rincian Serah Terima (Tanggal Serah Terima) terlebih dahulu sebelum mengisi Rincian Pelunasan.',
        'INVOICE_HANDOVER_REQUIRED'
      );
    }

    const nextBankAccountId = payload.bankAccountId !== undefined
      ? (payload.bankAccountId ? String(payload.bankAccountId).trim() : null)
      : inv.bankAccountId;
    let nextKirimKeRekening = payload.kirimKeRekening !== undefined
      ? (payload.kirimKeRekening ? String(payload.kirimKeRekening).trim() : null)
      : inv.kirimKeRekening;
    let nextRekeningAtasNama = payload.rekeningAtasNama !== undefined
      ? (payload.rekeningAtasNama ? String(payload.rekeningAtasNama).trim() : null)
      : inv.rekeningAtasNama;

    if (nextBankAccountId) {
      const ba = db.prepare('SELECT * FROM bank_accounts WHERE id = ?').get(nextBankAccountId);
      if (ba) {
        nextKirimKeRekening = `${ba.bank} - ${ba.nomorRekening}`;
        nextRekeningAtasNama = ba.rekeningAtasNama;
      }
    }

    const nextNomorReferensi = payload.nomorReferensi !== undefined
      ? (payload.nomorReferensi ? String(payload.nomorReferensi).trim() : null)
      : inv.nomorReferensi;
    const nextTanggalBayar = payload.tanggalBayar !== undefined
      ? (payload.tanggalBayar ? String(payload.tanggalBayar).trim() : null)
      : inv.tanggalBayar;

    if (hasSettlementUpdate && (!nextBankAccountId || !nextNomorReferensi || !nextTanggalBayar)) {
      throw new HttpError(
        400,
        'Rekening Tujuan, Nomor Referensi, dan Tanggal Lunas wajib diisi lengkap sebelum menyimpan Rincian Pelunasan.',
        'INVOICE_SETTLEMENT_INCOMPLETE'
      );
    }
    const nextDiskon = payload.diskon !== undefined ? Math.max(0, Number(payload.diskon || 0)) : Number(inv.diskon || 0);
    const shouldRecalc = Boolean(payload.recalculate) || payload.isRecalculated !== undefined || payload.diskon !== undefined;
    const nextIsRecalc = payload.isRecalculated !== undefined ? (payload.isRecalculated ? 1 : 0) : Number(inv.isRecalculated || 0);

    if (shouldRecalc && (isHandoverAlreadyDone || isSettlementAlreadyDone)) {
      throw new HttpError(
        400,
        'Mode kalkulasi tidak dapat diubah setelah Rincian Serah Terima atau Pelunasan disimpan.',
        'INVOICE_RECALC_LOCKED'
      );
    }

    let nextTotalDpp = Number(inv.totalDpp || 0);
    let nextTotalPpn = Number(inv.totalPpn || 0);
    let nextTotalPph = Number(inv.totalPph || 0);
    let nextTotalTagihan = Number(inv.totalTagihan || 0);
    let nextSelisih = Number(inv.selisihTagihan || 0);

    if (shouldRecalc) {
      const invLines = db
        .prepare('SELECT * FROM invoice_line WHERE invoiceId = ? AND aktif = 1 ORDER BY id ASC')
        .all(inv.id);
      const calc = computeInvoiceCalculations(invLines, nextDiskon);
      const active = nextIsRecalc ? calc.recalculated : calc.default;
      nextTotalDpp = active.dpp;
      nextTotalPpn = active.ppn;
      nextTotalPph = active.pph;
      nextTotalTagihan = active.total;
      nextSelisih = calc.selisihTagihan;
    }

    const now = getWibDateTime();
    const markPaid = Boolean(nextBankAccountId && nextTanggalBayar && nextNomorReferensi);
    const nextStatus = markPaid && inv.status === 'PENDING' ? 'APPROVED' : inv.status;
    const nextApprovedBy = markPaid && inv.status === 'PENDING' ? (inv.approvedBy || actor.name) : inv.approvedBy;
    const nextApprovedAt = markPaid && inv.status === 'PENDING' ? (inv.approvedAt || now) : inv.approvedAt;
    const nextStatusBayar = markPaid ? 'LUNAS' : inv.statusBayar;
    const nextPaidMarkedBy = markPaid ? (inv.paidMarkedBy || actor.name) : inv.paidMarkedBy;
    const nextPaidMarkedAt = markPaid ? (inv.paidMarkedAt || now) : inv.paidMarkedAt;

    const trgRow = shouldRecalc
      ? db
          .prepare("SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name = 'trg_invoice_before_update'")
          .get()
      : null;

    if (shouldRecalc) {
      db.exec('DROP TRIGGER IF EXISTS trg_invoice_before_update;');
    }
    try {
      db.prepare(`
        UPDATE invoice
        SET status = ?,
            approvedBy = ?,
            approvedAt = ?,
            tanggalSerahTerima = ?,
            disahkanOleh = ?,
            bankAccountId = ?,
            kirimKeRekening = ?,
            rekeningAtasNama = ?,
            nomorReferensi = ?,
            tanggalBayar = ?,
            statusBayar = ?,
            paidMarkedBy = ?,
            paidMarkedAt = ?,
            totalDpp = ?,
            totalPpn = ?,
            totalPph = ?,
            totalTagihan = ?,
            diskon = ?,
            isRecalculated = ?,
            selisihTagihan = ?
        WHERE id = ?
      `).run(
        nextStatus,
        nextApprovedBy,
        nextApprovedAt,
        nextTanggalSerahTerima,
        nextDisahkanOleh,
        nextBankAccountId,
        nextKirimKeRekening,
        nextRekeningAtasNama,
        nextNomorReferensi,
        nextTanggalBayar,
        nextStatusBayar,
        nextPaidMarkedBy,
        nextPaidMarkedAt,
        nextTotalDpp,
        nextTotalPpn,
        nextTotalPph,
        nextTotalTagihan,
        nextDiskon,
        nextIsRecalc,
        nextSelisih,
        inv.id
      );
    } finally {
      if (trgRow?.sql) db.exec(trgRow.sql);
    }

    writeInvoiceAudit(db, {
      invoiceId: inv.id,
      action: shouldRecalc ? 'RECALCULATE_INVOICE' : 'UPDATE_RINCIAN_INVOICE',
      actor,
      details: {
        status: nextStatus,
        tanggalSerahTerima: nextTanggalSerahTerima,
        bankAccountId: nextBankAccountId,
        nomorReferensi: nextNomorReferensi,
        tanggalBayar: nextTanggalBayar,
        isRecalculated: nextIsRecalc,
        totalTagihan: nextTotalTagihan,
        selisihTagihan: nextSelisih,
        diskon: nextDiskon,
      },
    });

    return getInvoiceDetail(db, inv.id);
  });
}

export function setFakturPajak(db, actor, invoiceId, nomorFakturPajak) {
  if (!actor) throw new HttpError(401, 'Otentikasi diperlukan.');
  const cleanFaktur =
    nomorFakturPajak && String(nomorFakturPajak).trim() ? String(nomorFakturPajak).trim() : null;

  return runInTx(db, () => {
    const inv = db.prepare('SELECT * FROM invoice WHERE id = ?').get(Number(invoiceId));
    if (!inv) throw new HttpError(404, 'Invoice tidak ditemukan.');
    if (inv.status !== 'APPROVED') {
      throw new HttpError(400, 'Nomor Faktur Pajak hanya dapat diisi setelah Invoice APPROVED.');
    }

    db.prepare('UPDATE invoice SET nomorFakturPajak = ? WHERE id = ?').run(cleanFaktur, inv.id);
    writeInvoiceAudit(db, {
      invoiceId: inv.id,
      action: 'ISI_FAKTUR_PAJAK',
      actor,
      details: { nomorFakturPajak: cleanFaktur },
    });

    return getInvoiceDetail(db, inv.id);
  });
}

export function recordInvoicePrint(db, actor, invoiceId) {
  if (!actor) throw new HttpError(401, 'Otentikasi diperlukan.');
  return runInTx(db, () => {
    const inv = db.prepare('SELECT id, status FROM invoice WHERE id = ?').get(Number(invoiceId));
    if (!inv) throw new HttpError(404, 'Invoice tidak ditemukan.');
    writeInvoiceAudit(db, {
      invoiceId: inv.id,
      action: 'CETAK',
      actor,
      details: { statusAtPrint: inv.status },
    });
    return { success: true };
  });
}

export function addInvoiceDocument(db, actor, invoiceId, docPayload) {
  if (!actor) throw new HttpError(401, 'Otentikasi diperlukan.');
  return runInTx(db, () => {
    const inv = db.prepare('SELECT id, status FROM invoice WHERE id = ?').get(Number(invoiceId));
    if (!inv) throw new HttpError(404, 'Invoice tidak ditemukan.');
    if (inv.status !== 'PENDING') {
      throw new HttpError(
        400,
        `Dokumen fisik hanya dapat diunggah saat Invoice berstatus PENDING (saat ini: ${inv.status}).`,
        'INVOICE_DOCUMENT_UPLOAD_LOCKED'
      );
    }
    const existingDoc = db
      .prepare("SELECT id FROM invoice_documents WHERE invoiceId = ? AND status <> 'REJECTED' LIMIT 1")
      .get(inv.id);
    if (existingDoc) {
      throw new HttpError(
        409,
        'Berkas fisik bertanda tangan sudah diunggah dan diajukan untuk approval. Admin tidak dapat mengunggah berkas lagi.',
        'INVOICE_DOCUMENT_ALREADY_UPLOADED'
      );
    }
    const verRow = db
      .prepare('SELECT COALESCE(MAX(version), 0) AS maxVer FROM invoice_documents WHERE invoiceId = ?')
      .get(inv.id);
    const nextVersion = Number(verRow?.maxVer || 0) + 1;
    const now = getWibDateTime();

    const res = db
      .prepare(`
        INSERT INTO invoice_documents (
          invoiceId, version, fileName, originalName, filePath, fileSize, fileType,
          notes, status, uploadedBy, uploadedAt, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ARCHIVE', ?, ?, ?, ?)
      `)
      .run(
        inv.id,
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

    writeInvoiceAudit(db, {
      invoiceId: inv.id,
      action: 'UPLOAD_ARCHIVE',
      actor,
      details: { version: nextVersion, fileName: docPayload.originalName },
    });

    return db.prepare('SELECT * FROM invoice_documents WHERE id = ?').get(Number(res.lastInsertRowid));
  });
}

function addDaysToDateStr(dateStr, days) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !Number.isFinite(days)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function getInvoicePrintData(db, invoiceId) {
  const inv = getInvoiceDetail(db, invoiceId);
  const ro = db.prepare('SELECT * FROM ro WHERE id = ?').get(inv.roId);
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(inv.customerId);

  const companyAccounts = db
    .prepare('SELECT * FROM bank_accounts WHERE supplierId IS NULL AND aktif = 1 ORDER BY id ASC')
    .all();
  const matchedAccount =
    companyAccounts.find((a) => inv.kirimKeRekening && String(inv.kirimKeRekening).includes(a.nomorRekening)) ||
    companyAccounts[0] ||
    null;

  const bankRow = matchedAccount
    ? db
        .prepare('SELECT * FROM banks WHERE LOWER(namaAlias) = LOWER(?) OR LOWER(namaBank) = LOWER(?) LIMIT 1')
        .get(matchedAccount.bank, matchedAccount.bank)
    : null;

  const bankAlias = bankRow?.namaAlias || matchedAccount?.bank || 'BCA';
  const bankFullName = bankRow?.namaBank || matchedAccount?.bank || 'BANK CENTRAL ASIA';
  const transferMelalui =
    bankAlias.toUpperCase() === bankFullName.toUpperCase()
      ? bankFullName.toUpperCase()
      : `${bankAlias.toUpperCase()} - ${bankFullName.toUpperCase()}`;

  const topStr = String(ro?.top || '').trim();
  const topMatch = topStr.match(/(\d+)/);
  const topDays = topMatch ? Number(topMatch[1]) : null;
  const dueDate = topDays ? addDaysToDateStr(inv.tanggal, topDays) : null;
  const jatuhTempoText = dueDate ? `${dueDate} (${topDays} hari)` : (topStr || '-');

  const activeLines = (inv.lines || []).filter((l) => l.aktif === 1);
  const groupedMap = new Map();
  for (const l of activeLines) {
    const key = `${l.itemType}::${l.materialNama}`;
    if (!groupedMap.has(key)) {
      groupedMap.set(key, {
        itemType: l.itemType,
        materialNama: l.materialNama,
        hargaSatuan: Number(l.hargaSatuan || 0),
        volume: 0,
        dpp: 0,
        ppnNominal: 0,
        pphNominal: 0,
      });
    }
    const grp = groupedMap.get(key);
    grp.volume += Number(l.volume || 0);
    grp.dpp += Number(l.dpp || 0);
    grp.ppnNominal += Number(l.ppnNominal || 0);
    grp.pphNominal += Number(l.pphNominal || 0);
  }
  const aggregatedItems = Array.from(groupedMap.values()).sort((a, b) => {
    if (a.itemType === b.itemType) return 0;
    return a.itemType === 'MATERIAL' ? -1 : 1;
  });

  const jurnalRows = db
    .prepare(`
      SELECT DISTINCT j.id AS jurnalId, j.tanggal
      FROM invoice_line il
      JOIN jurnal_material jm ON jm.id = il.jurnalMaterialId
      JOIN jurnal j ON j.id = jm.jurnalId
      WHERE il.invoiceId = ? AND il.aktif = 1
      ORDER BY j.tanggal ASC, j.id ASC
    `)
    .all(inv.id);
  const jurnalIds = jurnalRows.map((r) => r.jurnalId);

  const suratJalanByDate = new Map();
  if (jurnalIds.length > 0) {
    const ph = jurnalIds.map(() => '?').join(',');
    const sjRows = db
      .prepare(`
        SELECT sj.*, j.tanggal AS tanggalJurnal
        FROM surat_jalan sj
        JOIN jurnal j ON j.id = sj.jurnalId
        WHERE sj.jurnalId IN (${ph})
          AND sj.status IN ('SEMENTARA', 'RESMI')
        ORDER BY j.tanggal ASC, sj.id ASC
      `)
      .all(...jurnalIds);

    for (const sj of sjRows) {
      const tgl = sj.tanggalJurnal || sj.tanggalGi;
      if (!suratJalanByDate.has(tgl)) {
        suratJalanByDate.set(tgl, []);
      }
      const p = Number(sj.panjangCm ?? 0);
      const l = Number(sj.lebarCm ?? 0);
      const t = Number(sj.tinggiCm ?? 0);
      const k = Number(sj.koreksiTinggiCm ?? 0);
      suratJalanByDate.get(tgl).push({
        id: sj.id,
        displayId: sj.nomorNota || sj.nomorSuratJalan || `SJ-${sj.id}`,
        tanggal: tgl,
        nopol: sj.nopol || '-',
        p,
        l,
        t,
        k,
        tk: t + k,
        volume: fromX100(sj.volumeX100),
      });
    }
  }

  const jurnalGroups = jurnalRows.map((jr) => {
    const items = suratJalanByDate.get(jr.tanggal) || [];
    const totalCbm = items.reduce((s, it) => s + Number(it.volume || 0), 0);
    return {
      jurnalId: jr.jurnalId,
      tanggal: jr.tanggal,
      items,
      totalCbm: Number(totalCbm.toFixed(2)),
    };
  });

  const recapByDate = new Map();
  for (const l of activeLines) {
    const tgl = l.tanggalJurnal;
    if (!recapByDate.has(tgl)) {
      recapByDate.set(tgl, {
        tanggal: tgl,
        rit: (suratJalanByDate.get(tgl) || []).length,
        cbm: 0,
        hargaMaterialPerCbm: 0,
        hargaJasaPerCbm: 0,
        totalMaterial: 0,
        totalJasa: 0,
        ppnNominal: 0,
        pph23JasaNominal: 0,
      });
    }
    const rec = recapByDate.get(tgl);
    if (l.itemType === 'MATERIAL') {
      rec.cbm += Number(l.volume || 0);
      rec.hargaMaterialPerCbm = Number(l.hargaSatuan || 0);
      rec.totalMaterial += Number(l.dpp || 0);
    } else if (l.itemType === 'JASA_ANGKUT') {
      if (rec.cbm === 0) rec.cbm = Number(l.volume || 0);
      rec.hargaJasaPerCbm = Number(l.hargaSatuan || 0);
      rec.totalJasa += Number(l.dpp || 0);
    }
    rec.ppnNominal += Number(l.ppnNominal || 0);
    rec.pph23JasaNominal += Number(l.pphNominal || 0);
  }

  const rekapitulasiRows = Array.from(recapByDate.values())
    .sort((a, b) => a.tanggal.localeCompare(b.tanggal))
    .map((r) => ({
      ...r,
      cbm: Number(r.cbm.toFixed(2)),
      diterima: r.totalMaterial + r.totalJasa + r.ppnNominal - r.pph23JasaNominal,
    }));

  const deliveryDates = [...new Set(activeLines.map((l) => l.tanggalJurnal))].sort();
  const rootMaterialNames = [
    ...new Set(activeLines.filter((l) => l.itemType === 'MATERIAL').map((l) => l.materialNama)),
  ];
  const materialLabel =
    rootMaterialNames.join(' + ') ||
    [...new Set(activeLines.map((l) => l.materialNama))].join(' + ') ||
    'SIRTU';

  const jenisRoLabel =
    ro?.jenisRO === 'JASA_ANGKUT_MATERIAL'
      ? 'MATERIAL + JASA ANGKUT'
      : String(ro?.jenisRO || 'MATERIAL + JASA ANGKUT').replace(/_/g, ' ');

  const totalVolumeCbm = Number(
    aggregatedItems
      .filter((it) => it.itemType === 'MATERIAL')
      .reduce((s, it) => s + it.volume, 0)
      .toFixed(2) ||
      Number(inv.totalVolume || 0).toFixed(2)
  );

  return {
    invoiceId: inv.id,
    invoiceNumber: inv.nomorInvoice,
    nomorInvoice: inv.nomorInvoice,
    tanggal: inv.tanggal,
    createdAt: inv.createdAt,
    timestamp: inv.createdAt,
    createdBy: inv.createdBy,
    approvedBy: inv.approvedBy,
    approvedAt: inv.approvedAt,
    disahkanOleh: inv.disahkanOleh || null,
    tanggalSerahTerima: inv.tanggalSerahTerima || null,
    bankAccountId: inv.bankAccountId || null,
    kirimKeRekening: inv.kirimKeRekening || null,
    status: String(inv.status || 'PENDING').toLowerCase(),
    statusBayar: inv.statusBayar,
    nomorFakturPajak: inv.nomorFakturPajak || '-',
    nomorRO: ro?.nomorRO || inv.nomorRO || '-',
    poNumber: ro?.nomorPoCustomer || inv.nomorPoCustomer || '-',
    jenisPO: jenisRoLabel,
    bentukMuatan: ro?.bentukMuatan || 'CURAH',
    material: materialLabel,
    jatuhTempo: jatuhTempoText,
    company: {
      name: matchedAccount?.rekeningAtasNama || inv.rekeningAtasNama || 'PT BINTANG ANDALAN SEMESTA',
    },
    customer: {
      id: customer?.id || inv.customerId,
      name: customer?.name || inv.customerNama || '-',
      alias: customer?.alias || customer?.name || inv.customerNama || '-',
      address: customer?.alamat || inv.customerAlamat || '-',
      npwp: customer?.npwp || inv.npwp || '-',
      phone: customer?.telepon || '-',
    },
    payment: {
      transferMelalui,
      atasNama: matchedAccount?.rekeningAtasNama || inv.rekeningAtasNama || 'PT Bintang Andalan Semesta',
      kodeSwift: bankRow?.kodeSwift || '-',
      kodeBank: bankRow?.kodeBank || '-',
      nomorRekening: matchedAccount?.nomorRekening || '-',
    },
    deliveryDates,
    totalVolume: totalVolumeCbm,
    aggregatedItems,
    dpp: inv.totalDpp,
    ppnNominal: inv.totalPpn,
    pphNominal: inv.totalPph,
    amount: inv.totalTagihan,
    jurnalGroups,
    rekapitulasiRows,
  };
}
