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
import { sendFinanceApprovalRequest } from './financeIntegrationService.js';

const PPH_RATES_BP = {
  NONE: 0,
  PPH23: 200,
  PPH21: 250,
};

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
        m.coa AS materialCoa
      FROM bkk_line bl
      JOIN jurnal_material jm ON jm.id = bl.jurnalMaterialId
      JOIN jurnal j ON j.id = jm.jurnalId
      JOIN ro_material rm ON rm.id = jm.roMaterialId
      JOIN materials m ON m.id = rm.materialId
      WHERE bl.bkkId = ?
      ORDER BY bl.tanggalJurnal ASC, bl.id ASC
    `)
    .all(row.id)
    .map((l) => ({
      ...l,
      volume: fromX100(l.volumeX100),
      hargaSatuan: fromX100(l.hargaSatuanX100),
      tarifPphPct: l.tarifPphBp / 100,
    }));

  const jurnalIds = [...new Set(lines.map((l) => l.jurnalId).filter(Boolean))];
  const gisByJurnal = new Map();
  if (jurnalIds.length > 0) {
    const sjRows = db
      .prepare(`
        SELECT
          sj.id,
          sj.jurnalId,
          sj.nomorNota,
          sj.nopol,
          sj.driver,
          sj.tanggalGi,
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
    for (const s of sjRows) {
      if (!gisByJurnal.has(s.jurnalId)) gisByJurnal.set(s.jurnalId, []);
      gisByJurnal.get(s.jurnalId).push({
        ...s,
        volume: fromX100(s.volumeX100),
      });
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

  const documents = db
    .prepare('SELECT * FROM bkk_documents WHERE bkkId = ? ORDER BY version DESC, id DESC')
    .all(row.id);

  const selfApproved =
    row.status === 'APPROVED' &&
    (Boolean(row.createdBy && row.approvedBy && row.createdBy === row.approvedBy) ||
      auditLogs.some((l) => l.action === 'APPROVE' && l.actorId && l.actorId === row.createdById));

  const rootLines = lines.filter((l) => l.parentRoMaterialId === null || l.parentRoMaterialId === undefined);
  const volumeLines = rootLines.length > 0 ? rootLines : lines;
  const totalVolumeX100 = volumeLines.reduce((sum, l) => sum + Number(l.volumeX100 || 0), 0);

  return {
    ...row,
    lines,
    journals,
    bupotRecords: [...bupot23, ...bupot21],
    auditLogs,
    documents,
    selfApproved,
    totalVolumeX100,
    totalVolume: fromX100(totalVolumeX100),
  };
}

export function listAvailableJurnalsForBkk(db, roId = null) {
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
        AND NOT EXISTS (
          SELECT 1 FROM bkk_line bl
          WHERE bl.jurnalMaterialId = jm.id AND bl.aktif = 1
        )
        ${roClause}
      ORDER BY r.id DESC, j.tanggal ASC, rm.urutan ASC, jm.id ASC
    `)
    .all(...params);

  return rows.map((row) => ({
    ...row,
    volume: fromX100(row.volumeX100),
    hargaSatuan: fromX100(row.hargaBeliX100),
    jumlahBruto: calcLineAmount(row.volumeX100, row.hargaBeliX100),
  }));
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

export function submitBkk(db, actor, payload) {
  if (!actor) throw new HttpError(401, 'Otentikasi diperlukan.');

  const {
    roId,
    supplierId = null,
    tanggal = getWibDate(),
    penerima,
    rekeningSumber = null,
    parentBkkId = null,
    jurnalIds = null,
    lineTaxes = {},
    lines,
    poNumber = null,
    nomorPoCustomer = null,
    subDetail = null,
  } = payload || {};

  if (!roId) throw new HttpError(400, 'RO wajib dipilih untuk pengajuan BKK.');
  if (!isValidDateStr(tanggal)) throw new HttpError(400, 'Tanggal BKK tidak valid (YYYY-MM-DD).');

  const hasJurnalIds = Array.isArray(jurnalIds) && jurnalIds.length > 0;
  const hasLines = Array.isArray(lines) && lines.length > 0;
  if (!hasJurnalIds && !hasLines) {
    throw new HttpError(400, 'Minimal 1 Jurnal Harian LOCKED wajib dipilih.');
  }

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
          candidateLines.push({
            jurnalMaterialId: jm.id,
            jenisPajak: lineTaxes?.[jm.id] || lineTaxes?.[String(jm.id)] || 'NONE',
          });
        }
      }
    }

    const seenJmIds = new Set();
    const selectedJurnalIds = new Set();
    const preparedLines = [];

    for (const rawLine of candidateLines) {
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

      preparedLines.push({
        jurnalMaterialId: jm.id,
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

    // R-BK-01: Enforce whole-Jurnal selection (all positive-volume items of a Jurnal together)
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

    const totalBruto = preparedLines.reduce((sum, l) => sum + l.jumlahBruto, 0);
    const totalPotonganPph = preparedLines.reduce((sum, l) => sum + l.potonganPph, 0);
    const totalNetto = totalBruto - totalPotonganPph;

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
          penerima, rekeningSumber, subDetail, totalBruto, totalPotonganPph, totalNetto,
          status, createdById, createdBy, createdAt, parentBkkId
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, ?)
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
        totalNetto,
        Number.isInteger(Number(actor.id)) && Number(actor.id) > 0 ? Number(actor.id) : null,
        actor.name,
        now,
        parentBkkId ? Number(parentBkkId) : null
      );

    const bkkId = Number(bkkRes.lastInsertRowid);
    const lineStmt = db.prepare(`
      INSERT INTO bkk_line (
        bkkId, jurnalMaterialId, tanggalJurnal, materialNama, itemType,
        volumeX100, hargaSatuanX100, jumlahBruto, jenisPajak, tarifPphBp, potonganPph, aktif
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);

    for (const line of preparedLines) {
      lineStmt.run(
        bkkId,
        line.jurnalMaterialId,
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
      details: { nomorBKK, roId: ro.id, lineCount: preparedLines.length, totalNetto },
    });

    // Automatically generate corresponding Invoice for the same Jurnal lines if not already invoiced
    const jmIds = preparedLines.map((l) => l.jurnalMaterialId);
    const existingInvLine = db
      .prepare(`SELECT id FROM invoice_line WHERE jurnalMaterialId IN (${jmIds.map(() => '?').join(',')}) AND aktif = 1 LIMIT 1`)
      .get(...jmIds);
    let autoGeneratedInvoice = null;
    if (!existingInvLine) {
      autoGeneratedInvoice = createInvoiceTx(db, actor, {
        roId: ro.id,
        tanggal,
        lines: jmIds.map((jurnalMaterialId) => ({ jurnalMaterialId })),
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

export async function requestBkkFinanceApproval(db, actor, bkkId) {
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

  // Outbound HTTP call runs outside SQLite transaction so the DB is never locked on network I/O
  const cmdResult = await sendFinanceApprovalRequest({ db, bkk, actor });

  return runInTx(db, () => {
    const latest = db.prepare('SELECT id, status, financeSyncStatus, financeUploaded, journalUploaded FROM bkk WHERE id = ?').get(bkk.id);
    if (!latest) throw new HttpError(404, 'BKK tidak ditemukan.');
    if (latest.status !== 'PENDING') {
      throw new HttpError(
        400,
        `BKK berstatus ${latest.status} tidak dapat dikirim untuk persetujuan Keuangan.`
      );
    }

    const idTrxKeu = String(cmdResult.idTrxKeu || cmdResult.requestRef || '').trim() || null;

    db.prepare(`
      UPDATE bkk
      SET financeSyncStatus = 'PENDING_APPROVAL',
          financeCommandRef = COALESCE(NULLIF(?, ''), financeCommandRef),
          financeRejectionReason = NULL,
          financeRejectedBy = NULL,
          financeRejectedAt = NULL
      WHERE id = ?
    `).run(idTrxKeu, bkk.id);

    writeBkkAudit(db, {
      bkkId: bkk.id,
      action: 'FINANCE_APPROVAL_REQUESTED',
      actor,
      details: {
        command: cmdResult.command,
        mode: cmdResult.mode,
        id_trx_keu: idTrxKeu,
        requestRef: cmdResult.requestRef,
        requestedAt: cmdResult.requestedAt,
        httpStatus: cmdResult.httpStatus ?? null,
        previousSyncStatus: syncStatus,
      },
    });

    return getBkkDetail(db, bkk.id);
  });
}

function findBkkByFinanceTrxId(db, idTrxKeu) {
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
  return bkk;
}

function resolveBkkForFinanceCallback(db, bkkIdOrNull, idTrxKeu) {
  if (bkkIdOrNull !== null && bkkIdOrNull !== undefined && String(bkkIdOrNull).trim() !== '') {
    const bkk = db.prepare('SELECT * FROM bkk WHERE id = ?').get(Number(bkkIdOrNull));
    if (!bkk) throw new HttpError(404, 'BKK tidak ditemukan.');
    const existingRef = String(bkk.financeCommandRef || '').trim();
    if (existingRef && existingRef !== idTrxKeu) {
      throw new HttpError(
        409,
        `id_trx_keu "${idTrxKeu}" tidak cocok dengan ID transaksi keuangan BKK ini ("${existingRef}").`,
        'BKK_FINANCE_TRX_MISMATCH'
      );
    }
    return bkk;
  }
  return findBkkByFinanceTrxId(db, idTrxKeu);
}

export function approveBkkFromFinance(db, actor, bkkIdOrNull, payload = {}) {
  const idTrxKeu = String(payload.id_trx_keu ?? '').trim();
  const yangMelunasi = String(payload.yang_melunasi ?? '').trim();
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
      'yang_melunasi (nama penyetuju dari Tim Keuangan) wajib diisi saat menyetujui BKK dari Manajemen Keuangan.',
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
    const bkk = resolveBkkForFinanceCallback(db, bkkIdOrNull, idTrxKeu);
    if (!['PENDING', 'APPROVED'].includes(bkk.status)) {
      throw new HttpError(400, `BKK berstatus ${bkk.status} tidak dapat disetujui dari Manajemen Keuangan.`);
    }

    const executedAt = getWibDateTime();
    const paidDate = tglPelunasanRaw || getWibDate();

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

    writeBkkAudit(db, {
      bkkId: bkk.id,
      action: 'FINANCE_SYNC_APPROVED',
      actor: actor || { id: null, name: yangMelunasi, role: 'SYSTEM' },
      details: {
        id_trx_keu: idTrxKeu,
        yang_melunasi: yangMelunasi,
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
  const idTrxKeu = String(payload.id_trx_keu ?? '').trim();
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
    const bkk = resolveBkkForFinanceCallback(db, bkkIdOrNull, idTrxKeu);
    if (bkk.status !== 'PENDING') {
      throw new HttpError(400, `BKK berstatus ${bkk.status} tidak dapat ditolak dari Manajemen Keuangan.`);
    }
    const syncStatus = String(bkk.financeSyncStatus || 'NONE').toUpperCase();
    if (syncStatus === 'APPROVED' || (bkk.financeUploaded && bkk.journalUploaded)) {
      throw new HttpError(400, 'BKK yang sudah disetujui dan disinkronkan tidak dapat ditolak.');
    }

    const rejectedAt = getWibDateTime();
    const rejectedBy = String(actor?.name || 'Financial Management System').trim();

    db.prepare(`
      UPDATE bkk
      SET financeSyncStatus = 'REJECTED',
          financeRejectionReason = ?,
          financeRejectedBy = ?,
          financeRejectedAt = ?,
          financeUploaded = 0,
          journalUploaded = 0
      WHERE id = ?
    `).run(alasanReject, rejectedBy, rejectedAt, bkk.id);

    writeBkkAudit(db, {
      bkkId: bkk.id,
      action: 'FINANCE_SYNC_REJECTED',
      actor: actor || { id: null, name: rejectedBy, role: 'SYSTEM' },
      reason: alasanReject,
      details: {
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
      db.prepare('DELETE FROM bkk_documents WHERE bkkId = ?').run(bkk.id);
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
