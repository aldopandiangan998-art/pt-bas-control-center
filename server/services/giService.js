/**
 * server/services/giService.js
 * Goods Issued (GI / Surat Jalan) creation, quota tracking (O-08),
 * optional globally-unique nomorNota (V-06), cancellation, and auto Jurnal creation.
 */
import {
  HttpError,
  calcKubikasiX100,
  fromX100,
  getWibDate,
  getWibDateTime,
  isValidDateStr,
  runInTx,
  toX100,
} from '../timeUtils.js';
import { writeJurnalAudit } from './auditService.js';
import { nextSequenceNumber } from './numberingService.js';

export function getRoQuota(db, roId, tanggalGi = null) {
  const ro = db.prepare('SELECT * FROM ro WHERE id = ?').get(Number(roId));
  if (!ro) throw new HttpError(404, 'Received Order tidak ditemukan.');

  const rootItems = db
    .prepare(`
      SELECT
        rm.*,
        m.name AS materialNama,
        COALESCE(m.itemType, 'MATERIAL') AS itemType
      FROM ro_material rm
      JOIN materials m ON m.id = rm.materialId
      WHERE rm.roId = ? AND rm.parentRoMaterialId IS NULL
      ORDER BY rm.urutan ASC, rm.id ASC
    `)
    .all(ro.id);

  const usedRows = db
    .prepare(`
      SELECT
        roMaterialId,
        COALESCE(SUM(volumeX100), 0) AS usedX100,
        COUNT(*) AS giCount
      FROM surat_jalan
      WHERE roId = ? AND status IN ('SEMENTARA', 'RESMI')
      GROUP BY roMaterialId
    `)
    .all(ro.id);
  const usedMap = new Map(usedRows.map((u) => [u.roMaterialId, u]));

  const items = rootItems.map((it) => {
    const u = usedMap.get(it.id) || { usedX100: 0, giCount: 0 };
    const usedX100 = Number(u.usedX100 || 0);
    const sisaX100 = Math.max(0, it.targetVolumeX100 - usedX100);
    const overageX100 = Math.max(0, usedX100 - it.targetVolumeX100);
    return {
      roMaterialId: it.id,
      materialId: it.materialId,
      materialNama: it.materialNama,
      itemType: it.itemType,
      targetVolumeX100: it.targetVolumeX100,
      targetVolume: fromX100(it.targetVolumeX100),
      usedX100,
      used: fromX100(usedX100),
      sisaX100,
      sisa: fromX100(sisaX100),
      overageX100,
      overage: fromX100(overageX100),
      giCount: Number(u.giCount || 0),
      canCreateGi: ['APPROVED', 'SELESAI'].includes(ro.status),
    };
  });

  let jurnalInfo = null;
  if (tanggalGi && isValidDateStr(tanggalGi)) {
    const jrn = db
      .prepare('SELECT id, tanggal, statusLock, lockedAt FROM jurnal WHERE roId = ? AND tanggal = ?')
      .get(ro.id, tanggalGi);
    jurnalInfo = jrn || { id: null, tanggal: tanggalGi, statusLock: 'OPEN', lockedAt: null };
  }

  return {
    roId: ro.id,
    nomorRO: ro.nomorRO,
    status: ro.status,
    tanggalMulaiKontrak: ro.tanggalMulaiKontrak,
    jurnal: jurnalInfo,
    items,
  };
}

export function listGis(db, filters = {}) {
  const clauses = [];
  const params = [];

  if (filters.roId) {
    clauses.push('sj.roId = ?');
    params.push(Number(filters.roId));
  }
  if (filters.jurnalId) {
    clauses.push('sj.jurnalId = ?');
    params.push(Number(filters.jurnalId));
  }
  if (filters.status) {
    clauses.push('sj.status = ?');
    params.push(String(filters.status).toUpperCase());
  }
  if (filters.tanggalGi) {
    clauses.push('sj.tanggalGi = ?');
    params.push(filters.tanggalGi);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(`
      SELECT
        sj.*,
        r.nomorRO,
        r.nomorPoCustomer,
        r.jenisRO,
        r.status AS roStatus,
        c.name AS customerNama,
        s.name AS supplierNama,
        m.name AS materialNama,
        COALESCE(m.itemType, 'MATERIAL') AS itemType,
        j.statusLock AS jurnalStatusLock
      FROM surat_jalan sj
      JOIN ro r ON r.id = sj.roId
      JOIN customers c ON c.id = r.customerId
      LEFT JOIN suppliers s ON s.id = r.supplierId
      JOIN ro_material rm ON rm.id = sj.roMaterialId
      JOIN materials m ON m.id = rm.materialId
      JOIN jurnal j ON j.id = sj.jurnalId
      ${where}
      ORDER BY sj.tanggalGi DESC, sj.id DESC
    `)
    .all(...params);

  return rows.map((row) => ({
    ...row,
    volume: fromX100(row.volumeX100),
  }));
}

export function getGiById(db, giId) {
  const row = db
    .prepare(`
      SELECT
        sj.*,
        r.nomorRO,
        r.nomorPoCustomer,
        r.jenisRO,
        r.status AS roStatus,
        c.name AS customerNama,
        s.name AS supplierNama,
        m.name AS materialNama,
        COALESCE(m.itemType, 'MATERIAL') AS itemType,
        j.statusLock AS jurnalStatusLock
      FROM surat_jalan sj
      JOIN ro r ON r.id = sj.roId
      JOIN customers c ON c.id = r.customerId
      LEFT JOIN suppliers s ON s.id = r.supplierId
      JOIN ro_material rm ON rm.id = sj.roMaterialId
      JOIN materials m ON m.id = rm.materialId
      JOIN jurnal j ON j.id = sj.jurnalId
      WHERE sj.id = ?
    `)
    .get(Number(giId));

  if (!row) throw new HttpError(404, 'Goods Issued (GI) tidak ditemukan.');
  return {
    ...row,
    volume: fromX100(row.volumeX100),
  };
}

export function createGi(db, actor, payload) {
  if (!actor) throw new HttpError(401, 'Otentikasi diperlukan.');

  const {
    roId,
    roMaterialId,
    tanggalGi,
    armadaId = null,
    nopol,
    driver = null,
    nomorNota = null,
    nomorPoCustomer = null,
    panjangCm = null,
    lebarCm = null,
    tinggiCm = null,
    koreksiTinggiCm = 0,
    volumeX100: rawVolX100,
    volume: rawVol,
  } = payload || {};

  if (!roId) throw new HttpError(400, 'RO wajib dipilih.');
  if (!roMaterialId) throw new HttpError(400, 'Item material RO wajib dipilih.');
  if (!isValidDateStr(tanggalGi)) throw new HttpError(400, 'Tanggal GI tidak valid (YYYY-MM-DD).');

  const cleanNota =
    nomorNota !== null && nomorNota !== undefined && String(nomorNota).trim()
      ? String(nomorNota).trim()
      : null;

  return runInTx(db, () => {
    const ro = db.prepare('SELECT * FROM ro WHERE id = ?').get(Number(roId));
    if (!ro) throw new HttpError(404, 'Received Order tidak ditemukan.');
    if (!['APPROVED', 'SELESAI'].includes(ro.status)) {
      throw new HttpError(400, `GI hanya dapat dibuat untuk RO berstatus APPROVED atau SELESAI (saat ini: ${ro.status}).`);
    }
    const cleanPoCustomer =
      nomorPoCustomer !== null && nomorPoCustomer !== undefined && String(nomorPoCustomer).trim()
        ? String(nomorPoCustomer).trim().slice(0, 50)
        : null;
    if (cleanPoCustomer && cleanPoCustomer !== ro.nomorRO && cleanPoCustomer !== ro.nomorPoCustomer) {
      db.prepare('UPDATE ro SET nomorPoCustomer = ? WHERE id = ?').run(cleanPoCustomer, ro.id);
    }
    if (tanggalGi < ro.tanggalMulaiKontrak) {
      throw new HttpError(
        400,
        `Tanggal GI (${tanggalGi}) tidak boleh sebelum Tanggal Mulai Kontrak (${ro.tanggalMulaiKontrak}).`,
        'GI_BEFORE_CONTRACT'
      );
    }
    const todayWib = getWibDate();
    if (tanggalGi > todayWib) {
      throw new HttpError(
        400,
        `Tanggal GI (${tanggalGi}) tidak boleh melebihi tanggal hari ini (${todayWib} WIB).`,
        'GI_FUTURE_DATE'
      );
    }

    const rm = db
      .prepare('SELECT * FROM ro_material WHERE id = ? AND roId = ?')
      .get(Number(roMaterialId), ro.id);
    if (!rm) throw new HttpError(404, 'Item RO tidak ditemukan pada RO yang dipilih.');
    if (rm.parentRoMaterialId !== null) {
      throw new HttpError(
        400,
        'GI harus ditujukan ke item Material utama, bukan item Jasa Angkut turunan.',
        'GI_INVALID_ITEM'
      );
    }

    // Resolve armada & nopol & kubikasi
    let armada = null;
    if (armadaId) {
      armada = db.prepare('SELECT * FROM armada WHERE id = ?').get(Number(armadaId));
      if (!armada) throw new HttpError(400, 'Armada tidak ditemukan.');
    }

    const cleanNopol =
      nopol && String(nopol).trim()
        ? String(nopol).trim().toUpperCase()
        : armada?.nopol || '';
    if (!cleanNopol) {
      throw new HttpError(400, 'Nomor polisi (nopol) armada wajib diisi.');
    }

    const effP = panjangCm !== null && panjangCm !== undefined && panjangCm !== '' ? Number(panjangCm) : armada?.panjangCm;
    const effL = lebarCm !== null && lebarCm !== undefined && lebarCm !== '' ? Number(lebarCm) : armada?.lebarCm;
    const effT = tinggiCm !== null && tinggiCm !== undefined && tinggiCm !== '' ? Number(tinggiCm) : armada?.tinggiCm;
    const effK = koreksiTinggiCm !== null && koreksiTinggiCm !== undefined && koreksiTinggiCm !== '' ? Number(koreksiTinggiCm) : 0;

    let volumeX100;
    if (rawVolX100 !== undefined && rawVolX100 !== null) {
      volumeX100 = toX100(Number(rawVolX100) / 100, { allowZero: false, label: 'Volume GI' });
    } else if (rawVol !== undefined && rawVol !== null && rawVol !== '') {
      volumeX100 = toX100(rawVol, { allowZero: false, label: 'Volume GI' });
    } else if (effP && effL && effT) {
      volumeX100 = calcKubikasiX100(effP, effL, effT, effK);
    } else {
      throw new HttpError(400, 'Dimensi bak armada (P x L x T) atau volume GI wajib diisi.');
    }

    // Track cumulative volume vs target for informational overage warning (no hard block when target is fulfilled)
    const usedRow = db
      .prepare(`
        SELECT COALESCE(SUM(volumeX100), 0) AS usedX100
        FROM surat_jalan
        WHERE roMaterialId = ? AND status IN ('SEMENTARA', 'RESMI')
      `)
      .get(rm.id);
    const usedBeforeX100 = Number(usedRow?.usedX100 || 0);

    // Optional nomorNota global uniqueness (even against cancelled GIs)
    if (cleanNota) {
      const dupNota = db
        .prepare('SELECT id, status FROM surat_jalan WHERE nomorNota = ?')
        .get(cleanNota);
      if (dupNota) {
        throw new HttpError(
          409,
          `Nomor Nota "${cleanNota}" sudah digunakan pada GI #${dupNota.id} (status: ${dupNota.status}).`,
          'DUPLICATE_NOMOR_NOTA'
        );
      }
    }

    // Find or create Jurnal for (roId, tanggalGi)
    const now = getWibDateTime();
    let jurnal = db
      .prepare('SELECT * FROM jurnal WHERE roId = ? AND tanggal = ?')
      .get(ro.id, tanggalGi);

    if (jurnal && jurnal.statusLock === 'LOCKED') {
      throw new HttpError(
        409,
        `Jurnal RO ${ro.nomorRO} tanggal ${tanggalGi} sudah LOCKED. Lakukan Unlock Jurnal (dengan alasan) di menu Jurnal Harian sebelum menambah GI.`,
        'LOCKED_JURNAL',
        { jurnalId: jurnal.id, tanggal: tanggalGi }
      );
    }

    if (!jurnal) {
      const jurnalId = Number(db.prepare('SELECT COALESCE(MAX(id), 0) + 1 AS nextId FROM jurnal').get().nextId);
      db.prepare(`
          INSERT INTO jurnal (id, roId, tanggal, statusLock, createdAt, updatedAt)
          VALUES (?, ?, ?, 'OPEN', ?, ?)
        `)
        .run(jurnalId, ro.id, tanggalGi, now, now);
      jurnal = db.prepare('SELECT * FROM jurnal WHERE id = ?').get(jurnalId);
      writeJurnalAudit(db, {
        jurnalId,
        action: 'CREATE',
        actor,
        reason: 'Jurnal harian dibuat otomatis dari input GI',
        details: { roId: ro.id, tanggal: tanggalGi },
      });
    } else {
      db.prepare('UPDATE jurnal SET updatedAt = ? WHERE id = ?').run(now, jurnal.id);
    }

    if (ro.status === 'SELESAI') {
      db.prepare("UPDATE ro SET status = 'APPROVED', selesaiAt = NULL WHERE id = ?").run(ro.id);
    }

    const giId = Number(db.prepare('SELECT COALESCE(MAX(id), 0) + 1 AS nextId FROM surat_jalan').get().nextId);
    const { number: nomorSuratJalan } = nextSequenceNumber(db, 'SJ', tanggalGi);
    db.prepare(`
        INSERT INTO surat_jalan (
          id, nomorSuratJalan, nomorNota, roId, roMaterialId, jurnalId, tanggalGi, tanggalDibuat,
          armadaId, nopol, driver, panjangCm, lebarCm, tinggiCm, koreksiTinggiCm,
          volumeX100, status, createdById, createdBy
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SEMENTARA', ?, ?)
      `)
      .run(
        giId,
        nomorSuratJalan,
        cleanNota,
        ro.id,
        rm.id,
        jurnal.id,
        tanggalGi,
        now,
        armada ? armada.id : null,
        cleanNopol,
        driver ? String(driver).trim() : null,
        effP || null,
        effL || null,
        effT || null,
        effK || 0,
        volumeX100,
        Number.isInteger(Number(actor.id)) && Number(actor.id) > 0 ? Number(actor.id) : null,
        actor.name
      );
    const usedAfterX100 = usedBeforeX100 + volumeX100;
    const remainingAfterX100 = rm.targetVolumeX100 - usedAfterX100;
    const isCrossing = usedAfterX100 > rm.targetVolumeX100;
    const overageAfterX100 = Math.max(0, usedAfterX100 - rm.targetVolumeX100);

    const created = getGiById(db, giId);
    return {
      ...created,
      usedAfterX100,
      usedAfter: fromX100(usedAfterX100),
      remainingAfterX100,
      remainingAfter: fromX100(remainingAfterX100),
      isCrossing,
      overageAfterX100,
      overageAfter: fromX100(overageAfterX100),
      warningMessage: isCrossing
        ? `Perhatian: GI ini membuat total pengiriman (${fromX100(usedAfterX100)} m3) melampaui target RO (${fromX100(rm.targetVolumeX100)} m3) sebesar ${fromX100(overageAfterX100)} m3.`
        : null,
    };
  });
}

export function cancelGi(db, actor, giId, reason) {
  if (!actor) throw new HttpError(401, 'Otentikasi diperlukan.');
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) {
    throw new HttpError(400, 'Alasan pembatalan GI wajib diisi.');
  }

  return runInTx(db, () => {
    const sj = db.prepare('SELECT * FROM surat_jalan WHERE id = ?').get(Number(giId));
    if (!sj) throw new HttpError(404, 'Goods Issued (GI) tidak ditemukan.');
    if (sj.status === 'DIBATALKAN') {
      throw new HttpError(400, 'GI ini sudah dibatalkan sebelumnya.');
    }

    const jurnal = db.prepare('SELECT * FROM jurnal WHERE id = ?').get(sj.jurnalId);
    if (sj.status === 'RESMI' && jurnal?.statusLock === 'LOCKED') {
      throw new HttpError(
        409,
        `GI RESMI pada Jurnal tanggal ${jurnal.tanggal} tidak dapat dibatalkan selama Jurnal masih LOCKED. Unlock Jurnal terlebih dahulu.`,
        'CANCEL_LOCKED_GI',
        { jurnalId: jurnal.id }
      );
    }

    const now = getWibDateTime();
    db.prepare(`
      UPDATE surat_jalan
      SET status = 'DIBATALKAN', cancelledBy = ?, cancelledAt = ?, cancelReason = ?
      WHERE id = ?
    `).run(actor.name, now, cleanReason, sj.id);

    db.prepare('UPDATE jurnal SET updatedAt = ? WHERE id = ?').run(now, sj.jurnalId);
    writeJurnalAudit(db, {
      jurnalId: sj.jurnalId,
      action: 'BATAL_GI',
      actor,
      reason: cleanReason,
      details: {
        giId: sj.id,
        nomorNota: sj.nomorNota,
        volumeX100: sj.volumeX100,
        volume: fromX100(sj.volumeX100),
      },
    });
    return getGiById(db, sj.id);
  });
}

export function updateGiNomorNota(db, actor, giId, nomorNota) {
  if (!actor) throw new HttpError(401, 'Otentikasi diperlukan.');

  const cleanNota =
    nomorNota !== null && nomorNota !== undefined && String(nomorNota).trim()
      ? String(nomorNota).trim()
      : null;

  return runInTx(db, () => {
    const sj = db.prepare('SELECT * FROM surat_jalan WHERE id = ?').get(Number(giId));
    if (!sj) throw new HttpError(404, 'Goods Issued (GI) tidak ditemukan.');
    if (sj.status === 'DIBATALKAN') {
      throw new HttpError(400, 'GI yang sudah dibatalkan tidak dapat diubah nomor notanya.');
    }

    if (cleanNota) {
      const dup = db
        .prepare('SELECT id FROM surat_jalan WHERE nomorNota = ? AND id != ?')
        .get(cleanNota, sj.id);
      if (dup) {
        throw new HttpError(
          409,
          `No. Nota "${cleanNota}" sudah digunakan pada Surat Jalan lain (ID #${dup.id}).`,
          'DUPLICATE_NOMOR_NOTA'
        );
      }
    }

    db.prepare('UPDATE surat_jalan SET nomorNota = ? WHERE id = ?').run(cleanNota, sj.id);

    writeJurnalAudit(db, {
      jurnalId: sj.jurnalId,
      action: 'UPDATE_NOTA_GI',
      actor,
      reason: 'Pembaruan No. Nota Timbangan',
      details: {
        giId: sj.id,
        oldNomorNota: sj.nomorNota || null,
        newNomorNota: cleanNota,
      },
    });

    return getGiById(db, sj.id);
  });
}
