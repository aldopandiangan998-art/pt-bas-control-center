/**
 * server/services/roService.js
 * Received Order (RO) lifecycle, validation, immutable snapshot after approval,
 * editable optional nomorPoCustomer (O-01), and derived status/progress queries.
 */
import { normalizeRoType, validateRoItems } from '../roRules.js';
import {
  HttpError,
  fromX100,
  getWibDateTime,
  isValidDateStr,
  runInTx,
} from '../timeUtils.js';
import { generateNomorRO } from './numberingService.js';

function formatRoRow(db, row) {
  if (!row) return null;

  const items = db
    .prepare(`
      SELECT
        rm.*,
        m.name AS materialNama,
        m.category AS materialCategory,
        m.pphRate AS materialPphRate,
        m.defaultUnit,
        COALESCE(m.itemType, 'MATERIAL') AS itemType
      FROM ro_material rm
      JOIN materials m ON m.id = rm.materialId
      WHERE rm.roId = ?
      ORDER BY rm.urutan ASC, rm.id ASC
    `)
    .all(row.id);

  const realizedRows = db
    .prepare(`
      SELECT
        roMaterialId,
        COALESCE(SUM(CASE WHEN status IN ('SEMENTARA', 'RESMI') THEN volumeX100 ELSE 0 END), 0) AS totalX100,
        COALESCE(SUM(CASE WHEN status = 'RESMI' THEN volumeX100 ELSE 0 END), 0) AS resmiX100,
        COALESCE(SUM(CASE WHEN status = 'SEMENTARA' THEN volumeX100 ELSE 0 END), 0) AS sementaraX100,
        SUM(CASE WHEN status IN ('SEMENTARA', 'RESMI') THEN 1 ELSE 0 END) AS sjCount
      FROM surat_jalan
      WHERE roId = ?
      GROUP BY roMaterialId
    `)
    .all(row.id);

  const realizedByItem = new Map(realizedRows.map((r) => [r.roMaterialId, r]));

  const formattedItems = items.map((it) => {
    const realizedSourceId = it.parentRoMaterialId || it.id;
    const stats = realizedByItem.get(realizedSourceId) || {
      totalX100: 0,
      resmiX100: 0,
      sementaraX100: 0,
      sjCount: 0,
    };
    const terkirimX100 = Number(stats.totalX100 || 0);
    const targetX100 = Number(it.targetVolumeX100 || 0);
    const sisaX100 = Math.max(0, targetX100 - terkirimX100);
    const overageX100 = Math.max(0, terkirimX100 - targetX100);
    return {
      ...it,
      targetVolume: fromX100(targetX100),
      hargaJual: fromX100(it.hargaJualX100),
      hargaBeli: fromX100(it.hargaBeliX100),
      terkirimX100,
      resmiX100: Number(stats.resmiX100 || 0),
      sementaraX100: Number(stats.sementaraX100 || 0),
      terkirim: fromX100(terkirimX100),
      sisaX100,
      sisa: fromX100(sisaX100),
      overageX100,
      overage: fromX100(overageX100),
      sjCount: Number(stats.sjCount || 0),
    };
  });

  const rootItems = formattedItems.filter((it) => it.parentRoMaterialId === null);
  const childByParent = new Map();
  for (const it of formattedItems) {
    if (it.parentRoMaterialId !== null) {
      childByParent.set(it.parentRoMaterialId, it);
    }
  }
  const nestedItems = rootItems.map((root) => ({
    ...root,
    pairedChild: childByParent.get(root.id) || null,
  }));

  const targetTotalX100 = rootItems.reduce((sum, it) => sum + it.targetVolumeX100, 0);
  const terkirimTotalX100 = rootItems.reduce((sum, it) => sum + it.terkirimX100, 0);
  const progressPct = targetTotalX100 > 0 ? Math.min(100, Math.round((terkirimTotalX100 / targetTotalX100) * 100)) : 0;

  const stats = db
    .prepare(`
      SELECT
        (SELECT COUNT(*) FROM jurnal WHERE roId = ?) AS jurnalCount,
        (SELECT COUNT(*) FROM jurnal WHERE roId = ? AND statusLock = 'OPEN') AS openJurnalCount,
        (SELECT COUNT(*) FROM bkk WHERE roId = ? AND status IN ('PENDING', 'APPROVED')) AS activeBkkCount,
        (SELECT COUNT(*) FROM invoice WHERE roId = ? AND status IN ('PENDING', 'APPROVED')) AS activeInvoiceCount
    `)
    .get(row.id, row.id, row.id, row.id);

  let selfApproved = false;
  if (row.status === 'APPROVED' || row.status === 'SELESAI') {
    if (row.createdBy && row.approvedBy && row.createdBy === row.approvedBy) {
      selfApproved = true;
    }
  }

  return {
    ...row,
    items: formattedItems,
    rootItems: nestedItems,
    targetTotalX100,
    targetTotal: fromX100(targetTotalX100),
    terkirimTotalX100,
    terkirimTotal: fromX100(terkirimTotalX100),
    sisaTotalX100: Math.max(0, targetTotalX100 - terkirimTotalX100),
    sisaTotal: fromX100(Math.max(0, targetTotalX100 - terkirimTotalX100)),
    progressPct,
    selfApproved,
    ...stats,
  };
}

export function listRos(db, filters = {}) {
  const clauses = [];
  const params = [];

  if (filters.status) {
    clauses.push('r.status = ?');
    params.push(String(filters.status).toUpperCase());
  }
  if (filters.customerId) {
    clauses.push('r.customerId = ?');
    params.push(Number(filters.customerId));
  }
  if (filters.supplierId) {
    clauses.push('r.supplierId = ?');
    params.push(Number(filters.supplierId));
  }
  if (filters.jenisRO) {
    clauses.push('r.jenisRO = ?');
    params.push(normalizeRoType(filters.jenisRO));
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(`
      SELECT
        r.*,
        c.name AS customerNama,
        c.alias AS customerAlias,
        c.alamat AS customerAlamat,
        c.npwp AS customerNpwp,
        c.kodePrefix AS customerPrefix,
        s.name AS supplierNama,
        s.idProgram AS supplierIdProgram,
        s.bank AS supplierBank,
        s.noRekening AS supplierNoRekening,
        s.rekeningAtasNama AS supplierRekeningAtasNama,
        s.penerima AS supplierPenerima,
        s.pkp AS supplierPkp
      FROM ro r
      JOIN customers c ON c.id = r.customerId
      LEFT JOIN suppliers s ON s.id = r.supplierId
      ${where}
      ORDER BY r.id DESC
    `)
    .all(...params);

  return rows.map((row) => formatRoRow(db, row));
}

export function getRoDetail(db, roId) {
  const row = db
    .prepare(`
      SELECT
        r.*,
        c.name AS customerNama,
        c.alias AS customerAlias,
        c.alamat AS customerAlamat,
        c.npwp AS customerNpwp,
        c.kodePrefix AS customerPrefix,
        s.name AS supplierNama,
        s.idProgram AS supplierIdProgram,
        s.bank AS supplierBank,
        s.noRekening AS supplierNoRekening,
        s.rekeningAtasNama AS supplierRekeningAtasNama,
        s.penerima AS supplierPenerima,
        s.pkp AS supplierPkp
      FROM ro r
      JOIN customers c ON c.id = r.customerId
      LEFT JOIN suppliers s ON s.id = r.supplierId
      WHERE r.id = ?
    `)
    .get(Number(roId));

  if (!row) {
    throw new HttpError(404, 'Received Order tidak ditemukan.');
  }
  return formatRoRow(db, row);
}

export function createRo(db, actor, payload) {
  if (!actor) throw new HttpError(401, 'Otentikasi diperlukan.');

  const {
    customerId,
    supplierId,
    tanggalRO,
    tanggalMulaiKontrak,
    nomorPoCustomer = null,
    bentukMuatan = 'CURAH',
    top = null,
    mataUang = 'IDR',
    jenisWajibPajak = null,
    items,
  } = payload || {};

  if (!customerId) throw new HttpError(400, 'Customer wajib dipilih.');
  if (!isValidDateStr(tanggalRO)) throw new HttpError(400, 'Tanggal RO tidak valid (YYYY-MM-DD).');
  if (!isValidDateStr(tanggalMulaiKontrak)) {
    throw new HttpError(400, 'Tanggal Mulai Kontrak wajib diisi (YYYY-MM-DD).');
  }

  const jenisRO = normalizeRoType(payload?.jenisRO);
  const cleanBentuk = String(bentukMuatan || 'CURAH').trim().toUpperCase();
  if (!['CURAH', 'BORONG'].includes(cleanBentuk)) {
    throw new HttpError(400, 'Bentuk muatan harus CURAH atau BORONG.');
  }

  return runInTx(db, () => {
    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(customerId));
    if (!customer || !customer.aktif) {
      throw new HttpError(400, 'Customer tidak ditemukan atau tidak aktif.');
    }

    let resolvedSupplierId = supplierId || null;
    if (!resolvedSupplierId) {
      const rootItems = Array.isArray(items)
        ? items.filter((it) => it && !it.isAutoGenerated && it.parentIndex == null && it.parentItemId == null)
        : [];
      if (rootItems.length === 0) {
        throw new HttpError(400, 'Minimal 1 item wajib dipilih dalam RO.');
      }
      const getMatSuppliersStmt = db.prepare(`
        SELECT sm.supplierId
        FROM supplier_materials sm
        JOIN suppliers s ON s.id = sm.supplierId
        WHERE sm.materialId = ? AND sm.aktif = 1 AND s.aktif = 1
        ORDER BY s.name ASC
      `);
      let commonSupplierIds = null;
      let firstFoundSupplierId = null;
      for (const it of rootItems) {
        if (!it.materialId) {
          throw new HttpError(400, 'Material wajib dipilih.');
        }
        const rows = getMatSuppliersStmt.all(Number(it.materialId));
        if (rows.length === 0) {
          continue;
        }
        if (!firstFoundSupplierId) {
          firstFoundSupplierId = Number(rows[0].supplierId);
        }
        const ids = new Set(rows.map((r) => Number(r.supplierId)));
        if (commonSupplierIds === null) {
          commonSupplierIds = ids;
        } else {
          commonSupplierIds = new Set([...commonSupplierIds].filter((id) => ids.has(id)));
        }
      }
      resolvedSupplierId =
        commonSupplierIds && commonSupplierIds.size > 0
          ? [...commonSupplierIds][0]
          : firstFoundSupplierId || null;
    }

    let supplier = null;
    if (resolvedSupplierId !== null && resolvedSupplierId !== undefined && String(resolvedSupplierId).trim() !== '') {
      supplier = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(Number(resolvedSupplierId));
      if (!supplier || !supplier.aktif) {
        throw new HttpError(400, 'Supplier tidak ditemukan atau tidak aktif.');
      }
    } else {
      supplier = db.prepare('SELECT * FROM suppliers WHERE aktif = 1 ORDER BY id ASC LIMIT 1').get() || null;
      if (!supplier) {
        throw new HttpError(400, 'Belum ada data supplier aktif di Master Data.');
      }
    }

    const cleanTaxStatus = jenisWajibPajak
      ? String(jenisWajibPajak).trim().toUpperCase()
      : customer.npwp && String(customer.npwp).trim()
        ? 'PKP'
        : 'NON_PKP';

    const validatedRoots = validateRoItems(db, {
      jenisRO,
      supplierId: supplier ? supplier.id : null,
      jenisWajibPajak: cleanTaxStatus,
      items,
    });

    const nomorRO = generateNomorRO(db, customer, tanggalRO);
    const now = getWibDateTime();
    const cleanPoCustomer =
      nomorPoCustomer && String(nomorPoCustomer).trim() ? String(nomorPoCustomer).trim() : null;

    const roId = Number(db.prepare('SELECT COALESCE(MAX(id), 0) + 1 AS nextId FROM ro').get().nextId);
    db.prepare(`
        INSERT INTO ro (
          id, nomorRO, nomorPoCustomer, customerId, supplierId, tanggalRO, tanggalMulaiKontrak,
          jenisRO, bentukMuatan, "top", mataUang, jenisWajibPajak, status,
          createdById, createdBy, createdAt
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'MENUNGGU_APPROVAL', ?, ?, ?)
      `)
      .run(
        roId,
        nomorRO,
        cleanPoCustomer,
        customer.id,
        supplier ? supplier.id : null,
        tanggalRO,
        tanggalMulaiKontrak,
        jenisRO,
        cleanBentuk,
        top ? String(top).trim() : null,
        mataUang ? String(mataUang).trim().toUpperCase() : 'IDR',
        cleanTaxStatus,
        Number.isInteger(Number(actor.id)) && Number(actor.id) > 0 ? Number(actor.id) : null,
        actor.name,
        now
      );
    const insertItemStmt = db.prepare(`
      INSERT INTO ro_material (
        roId, materialId, parentRoMaterialId, targetVolumeX100, hargaJualX100, hargaBeliX100, kenaPpn, urutan
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const root of validatedRoots) {
      const rootRes = insertItemStmt.run(
        roId,
        root.materialId,
        null,
        root.targetVolumeX100,
        root.hargaJualX100,
        root.hargaBeliX100,
        root.kenaPpn,
        root.urutan
      );
      const rootId = Number(rootRes.lastInsertRowid);
      if (root.pairedChild) {
        insertItemStmt.run(
          roId,
          root.pairedChild.materialId,
          rootId,
          root.pairedChild.targetVolumeX100,
          root.pairedChild.hargaJualX100,
          root.pairedChild.hargaBeliX100,
          root.pairedChild.kenaPpn,
          root.pairedChild.urutan
        );
      }
    }

    return getRoDetail(db, roId);
  });
}

export function approveRo(db, actor, roId) {
  if (!actor || String(actor.role).toUpperCase() !== 'SUPERADMIN') {
    throw new HttpError(403, 'Hanya Super Admin yang dapat menyetujui Received Order.');
  }

  return runInTx(db, () => {
    const existing = db.prepare('SELECT id, status FROM ro WHERE id = ?').get(Number(roId));
    if (!existing) throw new HttpError(404, 'Received Order tidak ditemukan.');
    if (existing.status !== 'MENUNGGU_APPROVAL') {
      throw new HttpError(400, `RO berstatus ${existing.status}, tidak dapat disetujui lagi.`);
    }

    const now = getWibDateTime();
    db.prepare(`
      UPDATE ro SET status = 'APPROVED', approvedBy = ?, approvedAt = ? WHERE id = ?
    `).run(actor.name, now, existing.id);

    return getRoDetail(db, existing.id);
  });
}

export function rejectRo(db, actor, roId, reason) {
  if (!actor || String(actor.role).toUpperCase() !== 'SUPERADMIN') {
    throw new HttpError(403, 'Hanya Super Admin yang dapat menolak Received Order.');
  }
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) {
    throw new HttpError(400, 'Alasan penolakan RO wajib diisi.');
  }

  return runInTx(db, () => {
    const existing = db.prepare('SELECT id, status FROM ro WHERE id = ?').get(Number(roId));
    if (!existing) throw new HttpError(404, 'Received Order tidak ditemukan.');
    if (existing.status !== 'MENUNGGU_APPROVAL') {
      throw new HttpError(400, `RO berstatus ${existing.status}, tidak dapat ditolak.`);
    }

    const now = getWibDateTime();
    db.prepare(`
      UPDATE ro SET status = 'REJECTED', approvedBy = ?, approvedAt = ?, rejectionReason = ? WHERE id = ?
    `).run(actor.name, now, cleanReason, existing.id);

    return getRoDetail(db, existing.id);
  });
}

export function updateNomorPoCustomer(db, actor, roId, nomorPoCustomer) {
  if (!actor) throw new HttpError(401, 'Otentikasi diperlukan.');

  return runInTx(db, () => {
    const existing = db.prepare('SELECT id, status FROM ro WHERE id = ?').get(Number(roId));
    if (!existing) throw new HttpError(404, 'Received Order tidak ditemukan.');
    if (existing.status === 'REJECTED') {
      throw new HttpError(400, 'RO yang sudah DITOLAK tidak dapat diubah.');
    }

    const cleanPo =
      nomorPoCustomer && String(nomorPoCustomer).trim() ? String(nomorPoCustomer).trim() : null;

    db.prepare('UPDATE ro SET nomorPoCustomer = ? WHERE id = ?').run(cleanPo, existing.id);
    return getRoDetail(db, existing.id);
  });
}
