/**
 * server/services/activityCalendarService.js
 * Dynamic read-only Notification & Activity Calendar aggregator (no extra DB tables required).
 * Reads existing ro, surat_jalan, jurnal, jurnal_audit_logs, bkk, bkk_audit_logs,
 * invoice, invoice_audit_logs, and users tables, strictly scoped per user & role.
 */
import { fromX100, getWibDate } from '../timeUtils.js';

function addDaysYmd(ymd, days) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(ymd || ''))) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function diffDaysYmd(targetYmd, baseYmd) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(targetYmd || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(baseYmd || ''))) {
    return null;
  }
  const [ty, tm, td] = targetYmd.split('-').map(Number);
  const [by, bm, bd] = baseYmd.split('-').map(Number);
  const tMs = Date.UTC(ty, tm - 1, td);
  const bMs = Date.UTC(by, bm - 1, bd);
  return Math.round((tMs - bMs) / (24 * 60 * 60 * 1000));
}

export function resolveRoDueDate(topVal, fallbackDate) {
  const raw = String(topVal || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const daysMatch = raw.match(/(\d+)/);
  if (daysMatch && /^\d{4}-\d{2}-\d{2}$/.test(String(fallbackDate || ''))) {
    return addDaysYmd(fallbackDate, Number(daysMatch[1]));
  }
  return null;
}

export function classifyExpiryTier(dueDate, todayWib) {
  const diffDays = diffDaysYmd(dueDate, todayWib);
  if (diffDays === null) return null;
  if (diffDays < 0) return { tier: 'EXPIRED', severity: 'CRITICAL', diffDays };
  if (diffDays === 0) return { tier: 'H-0', severity: 'URGENT', diffDays };
  if (diffDays === 1) return { tier: 'H-1', severity: 'URGENT', diffDays };
  if (diffDays <= 3) return { tier: 'H-3', severity: 'WARNING', diffDays };
  if (diffDays <= 7) return { tier: 'H-7', severity: 'INFO', diffDays };
  return { tier: 'SCHEDULED', severity: 'NONE', diffDays };
}

function isSameActor(user, actorId, actorName) {
  if (!user) return false;
  if (actorId && user.id && String(actorId) === String(user.id)) return true;
  if (actorName && user.name) {
    const cleanActor = String(actorName).toLowerCase().trim();
    const cleanUser = String(user.name).toLowerCase().trim();
    if (cleanActor && cleanUser && (cleanActor === cleanUser || cleanActor.startsWith(`${cleanUser} (`))) {
      return true;
    }
  }
  return false;
}

function normalizeYmd(val) {
  const s = String(val || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return '';
}

function parseTimestampMs(ts) {
  if (!ts) return 0;
  const s = String(ts).trim();
  if (!s) return 0;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const ms = Date.parse(`${s}T00:00:00+07:00`);
    return Number.isNaN(ms) ? 0 : ms;
  }
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(s)) {
    const ms = Date.parse(`${s.replace(' ', 'T')}+07:00`);
    return Number.isNaN(ms) ? 0 : ms;
  }
  const ms = Date.parse(s);
  return Number.isNaN(ms) ? 0 : ms;
}

function collectAllDeadlines(db, todayWib) {
  const deadlines = [];

  // 1. RO (Receiver Orders) — active/pending using ro.top as contract/payment due date
  const ros = db
    .prepare(`
      SELECT r.*, c.name AS customerNama, s.name AS supplierNama
      FROM ro r
      LEFT JOIN customers c ON c.id = r.customerId
      LEFT JOIN suppliers s ON s.id = r.supplierId
    `)
    .all();

  const roDueMap = new Map();
  for (const r of ros) {
    const due = resolveRoDueDate(r.top, r.tanggalMulaiKontrak || r.tanggalRO);
    roDueMap.set(r.id, due);
    if (!due) continue;
    if (!['MENUNGGU_APPROVAL', 'APPROVED'].includes(String(r.status || '').toUpperCase())) continue;

    const info = classifyExpiryTier(due, todayWib);
    if (!info) continue;

    deadlines.push({
      id: `DL:RO:${r.id}`,
      module: 'RO',
      entityId: String(r.id),
      code: r.nomorRO,
      dueDate: due,
      tier: info.tier,
      severity: info.severity,
      diffDays: info.diffDays,
      status: r.status,
      partyName: r.customerNama || '-',
      createdById: r.createdById || null,
      createdBy: r.createdBy || '',
      titleId: `Jatuh Tempo T.O.P. Pesanan ${r.nomorRO}`,
      titleEn: `T.O.P. Due Date Order ${r.nomorRO}`,
      descId: `${r.customerNama || '-'} • Status: ${r.status} • Tanggal batas ${due}`,
      descEn: `${r.customerNama || '-'} • Status: ${r.status} • Due date ${due}`,
      routePath: r.status === 'MENUNGGU_APPROVAL' ? '/approval-ro' : '/pre-orders?tab=list',
    });
  }

  // 2. Invoice — unpaid invoices besides DITOLAK / DITARIK (due date from RO TOP)
  const invoices = db
    .prepare(`
      SELECT inv.*, r.nomorRO, r.top AS roTop, r.tanggalMulaiKontrak, r.tanggalRO
      FROM invoice inv
      LEFT JOIN ro r ON r.id = inv.roId
    `)
    .all();

  for (const inv of invoices) {
    const status = String(inv.status || '').toUpperCase();
    const payStatus = String(inv.statusBayar || '').toUpperCase();
    if (['DITOLAK', 'DITARIK'].includes(status) || payStatus === 'LUNAS') continue;

    const due =
      resolveRoDueDate(inv.roTop, inv.tanggalMulaiKontrak || inv.tanggalRO || inv.tanggal) ||
      roDueMap.get(inv.roId);
    if (!due) continue;

    const info = classifyExpiryTier(due, todayWib);
    if (!info) continue;

    deadlines.push({
      id: `DL:INV:${inv.id}`,
      module: 'INVOICE',
      entityId: String(inv.id),
      code: inv.nomorInvoice,
      dueDate: due,
      tier: info.tier,
      severity: info.severity,
      diffDays: info.diffDays,
      status: `${inv.status} / ${inv.statusBayar}`,
      partyName: inv.customerNama || '-',
      createdById: inv.createdById || null,
      createdBy: inv.createdBy || '',
      titleId: `Jatuh Tempo Faktur ${inv.nomorInvoice}`,
      titleEn: `Invoice Due Date ${inv.nomorInvoice}`,
      descId: `${inv.customerNama || '-'} • Pesanan ${inv.nomorRO || '-'} • Belum Dibayar`,
      descEn: `${inv.customerNama || '-'} • Order ${inv.nomorRO || '-'} • Unpaid`,
      routePath: status === 'PENDING' ? '/approval-invoice' : '/invoices',
    });
  }

  // 3. BKK (Cash Out) — PENDING approval vouchers approaching RO due date
  const bkks = db
    .prepare(`
      SELECT b.*, r.nomorRO, r.top AS roTop, r.tanggalMulaiKontrak, r.tanggalRO, s.name AS supplierNama
      FROM bkk b
      LEFT JOIN ro r ON r.id = b.roId
      LEFT JOIN suppliers s ON s.id = b.supplierId
    `)
    .all();

  for (const b of bkks) {
    const status = String(b.status || '').toUpperCase();
    if (status !== 'PENDING') continue;

    const due =
      resolveRoDueDate(b.roTop, b.tanggalMulaiKontrak || b.tanggalRO || b.tanggal) ||
      roDueMap.get(b.roId);
    if (!due) continue;

    const info = classifyExpiryTier(due, todayWib);
    if (!info) continue;

    deadlines.push({
      id: `DL:BKK:${b.id}`,
      module: 'BKK',
      entityId: String(b.id),
      code: b.nomorBKK,
      dueDate: due,
      tier: info.tier,
      severity: info.severity,
      diffDays: info.diffDays,
      status: b.status,
      partyName: b.supplierNama || b.penerima || '-',
      createdById: b.createdById || null,
      createdBy: b.createdBy || '',
      titleId: `Batas Persetujuan Kas Keluar ${b.nomorBKK}`,
      titleEn: `Cash Out Approval Deadline ${b.nomorBKK}`,
      descId: `${b.supplierNama || '-'} • Pesanan ${b.nomorRO || '-'} • Menunggu Persetujuan`,
      descEn: `${b.supplierNama || '-'} • Order ${b.nomorRO || '-'} • Pending Approval`,
      routePath: '/approval-bkk',
    });
  }

  // 4. OPEN Journals — will auto-lock at 23:59 WIB / already past date
  const openJurnals = db
    .prepare(`
      SELECT j.*, r.nomorRO, r.createdById AS roCreatedById, r.createdBy AS roCreatedBy, c.name AS customerNama
      FROM jurnal j
      JOIN ro r ON r.id = j.roId
      LEFT JOIN customers c ON c.id = r.customerId
      WHERE j.statusLock = 'OPEN'
    `)
    .all();

  for (const j of openJurnals) {
    const due = normalizeYmd(j.tanggal);
    if (!due) continue;
    const info = classifyExpiryTier(due, todayWib);
    if (!info) continue;

    deadlines.push({
      id: `DL:JURNAL:${j.id}`,
      module: 'JURNAL',
      entityId: String(j.id),
      code: `Jurnal ${j.nomorRO}`,
      dueDate: due,
      tier: info.tier === 'EXPIRED' ? 'EXPIRED' : 'H-0',
      severity: info.tier === 'EXPIRED' ? 'WARNING' : 'INFO',
      diffDays: info.diffDays,
      status: 'OPEN',
      partyName: j.customerNama || '-',
      createdById: j.roCreatedById || null,
      createdBy: j.roCreatedBy || '',
      titleId: `Jurnal Terbuka ${j.nomorRO} (${due})`,
      titleEn: `Open Journal ${j.nomorRO} (${due})`,
      descId: `${j.customerNama || '-'} • Akan dikunci otomatis pada 23:59 WIB`,
      descEn: `${j.customerNama || '-'} • Will auto-lock at 23:59 WIB`,
      routePath: '/rekapan',
    });
  }

  return deadlines;
}

function collectAllActivities(db) {
  const activities = [];

  // A. RO activities
  const ros = db
    .prepare(`
      SELECT r.*, c.name AS customerNama
      FROM ro r
      LEFT JOIN customers c ON c.id = r.customerId
    `)
    .all();

  for (const r of ros) {
    const createdDate = normalizeYmd(r.createdAt || r.tanggalRO);
    if (createdDate) {
      activities.push({
        id: `ACT:RO_CREATE:${r.id}`,
        date: createdDate,
        timestamp: r.createdAt || `${createdDate} 00:00:00`,
        module: 'RO',
        action: 'RO_CREATED',
        actorId: r.createdById || null,
        actorName: r.createdBy || 'Admin',
        ownerId: r.createdById || null,
        ownerName: r.createdBy || '',
        entityId: String(r.id),
        code: r.nomorRO,
        partyName: r.customerNama || '-',
        titleId: `Pengajuan Pesanan Masuk ${r.nomorRO}`,
        titleEn: `Submitted Receiver Order ${r.nomorRO}`,
        descId: `${r.customerNama || '-'} • Oleh ${r.createdBy || 'Admin'}`,
        descEn: `${r.customerNama || '-'} • By ${r.createdBy || 'Admin'}`,
        routePath: r.status === 'MENUNGGU_APPROVAL' ? '/approval-ro' : '/pre-orders?tab=list',
        isPendingForSuperAdmin: r.status === 'MENUNGGU_APPROVAL',
      });
    }

    if (r.approvedAt) {
      const d = normalizeYmd(r.approvedAt);
      const isRejected = String(r.status || '').toUpperCase() === 'REJECTED';
      if (d) {
        activities.push({
          id: `ACT:RO_DECISION:${r.id}`,
          date: d,
          timestamp: r.approvedAt,
          module: 'RO',
          action: isRejected ? 'RO_REJECTED' : 'RO_APPROVED',
          actorId: null,
          actorName: r.approvedBy || 'Super Admin',
          ownerId: r.createdById || null,
          ownerName: r.createdBy || '',
          entityId: String(r.id),
          code: r.nomorRO,
          partyName: r.customerNama || '-',
          titleId: isRejected ? `Pesanan Masuk Ditolak: ${r.nomorRO}` : `Pesanan Masuk Disetujui: ${r.nomorRO}`,
          titleEn: isRejected ? `Receiver Order Rejected: ${r.nomorRO}` : `Receiver Order Approved: ${r.nomorRO}`,
          descId: `${r.customerNama || '-'} • Oleh ${r.approvedBy || 'Super Admin'}${r.rejectionReason ? ` (${r.rejectionReason})` : ''}`,
          descEn: `${r.customerNama || '-'} • By ${r.approvedBy || 'Super Admin'}${r.rejectionReason ? ` (${r.rejectionReason})` : ''}`,
          routePath: '/pre-orders?tab=list',
          isPendingForSuperAdmin: false,
        });
      }
    }

    if (r.selesaiAt) {
      const d = normalizeYmd(r.selesaiAt);
      if (d) {
        activities.push({
          id: `ACT:RO_CLOSED:${r.id}`,
          date: d,
          timestamp: r.selesaiAt,
          module: 'RO',
          action: 'RO_COMPLETED',
          actorId: null,
          actorName: r.approvedBy || r.createdBy || 'System',
          ownerId: r.createdById || null,
          ownerName: r.createdBy || '',
          entityId: String(r.id),
          code: r.nomorRO,
          partyName: r.customerNama || '-',
          titleId: `Pesanan Masuk Selesai: ${r.nomorRO}`,
          titleEn: `Receiver Order Completed: ${r.nomorRO}`,
          descId: `${r.customerNama || '-'} • Kontrak dituntaskan`,
          descEn: `${r.customerNama || '-'} • Contract finalized`,
          routePath: '/pre-orders?tab=list',
          isPendingForSuperAdmin: false,
        });
      }
    }
  }

  // B. Surat Jalan (GI) activities — creation enters calendar; details reflect whether its Jurnal is LOCKED
  const gis = db
    .prepare(`
      SELECT
        sj.*,
        r.nomorRO,
        r.createdById AS roCreatedById,
        r.createdBy AS roCreatedBy,
        c.name AS customerNama,
        m.name AS materialNama,
        j.statusLock AS jurnalStatusLock
      FROM surat_jalan sj
      JOIN ro r ON r.id = sj.roId
      JOIN jurnal j ON j.id = sj.jurnalId
      LEFT JOIN customers c ON c.id = r.customerId
      LEFT JOIN ro_material rm ON rm.id = sj.roMaterialId
      LEFT JOIN materials m ON m.id = rm.materialId
    `)
    .all();

  for (const sj of gis) {
    const isJurnalLocked = String(sj.jurnalStatusLock || '').toUpperCase() === 'LOCKED';
    const giDate = normalizeYmd(sj.tanggalGi || sj.tanggalDibuat);
    if (giDate && String(sj.status || '').toUpperCase() !== 'CANCELLED') {
      const vol = fromX100(sj.volumeX100);
      activities.push({
        id: `ACT:GI_CREATE:${sj.id}`,
        date: giDate,
        timestamp: sj.tanggalDibuat || `${giDate} 08:00:00`,
        module: 'GI',
        action: 'GI_CREATED',
        actorId: sj.createdById || null,
        actorName: sj.createdBy || 'Admin',
        ownerId: sj.createdById || sj.roCreatedById || null,
        ownerName: sj.createdBy || sj.roCreatedBy || '',
        entityId: String(sj.id),
        code: sj.nopol || sj.nomorNota || `GI-${sj.id}`,
        partyName: sj.customerNama || '-',
        titleId: isJurnalLocked
          ? `Surat Jalan Terkunci ${sj.nopol || '-'} (${sj.nomorRO})`
          : `Pembuatan Surat Jalan ${sj.nopol || '-'} (${sj.nomorRO})`,
        titleEn: isJurnalLocked
          ? `Locked Good Issue ${sj.nopol || '-'} (${sj.nomorRO})`
          : `Good Issue Created ${sj.nopol || '-'} (${sj.nomorRO})`,
        descId: isJurnalLocked
          ? `${sj.customerNama || '-'} • Material: ${sj.materialNama || '-'} • Volume ${vol} m³ • Nota: ${sj.nomorNota || '-'} • Oleh ${sj.createdBy || 'Admin'}`
          : `${sj.customerNama || '-'} • Oleh ${sj.createdBy || 'Admin'} • Menunggu jurnal dikunci`,
        descEn: isJurnalLocked
          ? `${sj.customerNama || '-'} • Material: ${sj.materialNama || '-'} • Volume ${vol} m³ • Note: ${sj.nomorNota || '-'} • By ${sj.createdBy || 'Admin'}`
          : `${sj.customerNama || '-'} • By ${sj.createdBy || 'Admin'} • Awaiting journal lock`,
        routePath: isJurnalLocked ? '/rekapan' : '/surat-jalan',
        isPendingForSuperAdmin: false,
      });
    }

    if (sj.cancelledAt) {
      const d = normalizeYmd(sj.cancelledAt);
      if (d) {
        activities.push({
          id: `ACT:GI_CANCEL:${sj.id}`,
          date: d,
          timestamp: sj.cancelledAt,
          module: 'GI',
          action: 'GI_CANCELLED',
          actorId: null,
          actorName: sj.cancelledBy || 'Admin',
          ownerId: sj.createdById || sj.roCreatedById || null,
          ownerName: sj.createdBy || sj.roCreatedBy || '',
          entityId: String(sj.id),
          code: sj.nopol || `GI-${sj.id}`,
          partyName: sj.customerNama || '-',
          titleId: `Pembatalan Surat Jalan ${sj.nopol || '-'}`,
          titleEn: `Good Issue Cancelled ${sj.nopol || '-'}`,
          descId: `${sj.customerNama || '-'} • Oleh ${sj.cancelledBy || 'Admin'}${sj.cancelReason ? ` (${sj.cancelReason})` : ''}`,
          descEn: `${sj.customerNama || '-'} • By ${sj.cancelledBy || 'Admin'}${sj.cancelReason ? ` (${sj.cancelReason})` : ''}`,
          routePath: '/rekapan',
          isPendingForSuperAdmin: false,
        });
      }
    }
  }

  // C. Jurnal / Surat Jalan Summary — ONLY present while Jurnal is LOCKED (removed automatically when unlocked)
  const lockedJurnals = db
    .prepare(`
      SELECT
        j.*,
        r.nomorRO,
        r.createdById AS roCreatedById,
        r.createdBy AS roCreatedBy,
        c.name AS customerNama
      FROM jurnal j
      JOIN ro r ON r.id = j.roId
      LEFT JOIN customers c ON c.id = r.customerId
      WHERE j.statusLock = 'LOCKED'
    `)
    .all();

  const jmStmt = db.prepare(`
    SELECT jm.jumlahSj, jm.volumeX100, m.name AS materialNama
    FROM jurnal_material jm
    JOIN ro_material rm ON rm.id = jm.roMaterialId
    JOIN materials m ON m.id = rm.materialId
    WHERE jm.jurnalId = ? AND rm.parentRoMaterialId IS NULL AND jm.volumeX100 > 0
  `);

  const sjResmiStmt = db.prepare(`
    SELECT nopol, nomorNota, volumeX100
    FROM surat_jalan
    WHERE jurnalId = ? AND status = 'RESMI'
    ORDER BY id ASC
  `);

  for (const j of lockedJurnals) {
    const d = normalizeYmd(j.tanggal);
    if (!d) continue;

    const jmRows = jmStmt.all(j.id);
    const sjRows = sjResmiStmt.all(j.id);

    const totalSj = sjRows.length > 0 ? sjRows.length : jmRows.reduce((s, r) => s + Number(r.jumlahSj || 0), 0);
    const totalVolX100 =
      sjRows.length > 0
        ? sjRows.reduce((s, r) => s + Number(r.volumeX100 || 0), 0)
        : jmRows.reduce((s, r) => s + Number(r.volumeX100 || 0), 0);
    const totalVol = fromX100(totalVolX100);
    const matNames = Array.from(new Set(jmRows.map((m) => m.materialNama).filter(Boolean))).join(', ') || '-';
    const nopolList = Array.from(new Set(sjRows.map((s) => s.nopol).filter(Boolean)));
    const nopolSummary = nopolList.length > 0 ? nopolList.join(', ') : '-';

    activities.push({
      id: `ACT:JURNAL_LOCKED:${j.id}`,
      date: d,
      timestamp: j.lockedAt || j.updatedAt || `${d} 23:59:00`,
      module: 'JURNAL',
      action: 'JURNAL_LOCKED',
      actorId: null,
      actorName: j.lockedBy || 'System',
      ownerId: j.roCreatedById || null,
      ownerName: j.roCreatedBy || '',
      entityId: String(j.id),
      code: j.nomorRO,
      partyName: j.customerNama || '-',
      titleId: `Keterangan Jurnal & Surat Jalan: ${j.nomorRO} (${d})`,
      titleEn: `Journal & Good Issue Details: ${j.nomorRO} (${d})`,
      descId: `${j.customerNama || '-'} • ${totalSj} Surat Jalan (${nopolSummary}) • Material: ${matNames} • Volume: ${totalVol} m³ • Dikunci oleh ${j.lockedBy || 'System'}`,
      descEn: `${j.customerNama || '-'} • ${totalSj} Good Issue (${nopolSummary}) • Material: ${matNames} • Volume: ${totalVol} m³ • Locked by ${j.lockedBy || 'System'}`,
      routePath: '/rekapan',
      isPendingForSuperAdmin: false,
    });
  }

  // D. BKK Audit Logs
  const bkkActionLabel = (act, en) => {
    const map = {
      AJUKAN: en ? 'Submitted' : 'Diajukan',
      APPROVE: en ? 'Approved' : 'Disetujui',
      TOLAK: en ? 'Rejected' : 'Ditolak',
      TARIK: en ? 'Withdrawn' : 'Ditarik',
      CETAK: en ? 'Printed' : 'Dicetak',
      UPLOAD_ARCHIVE: en ? 'Signed Archive Uploaded' : 'Arsip Bertanda Tangan Diunggah',
    };
    return map[act] || act;
  };

  const bkkLogs = db
    .prepare(`
      SELECT l.*, b.nomorBKK, b.status AS bkkStatus, b.createdById AS bkkOwnerId, b.createdBy AS bkkOwnerName, r.nomorRO, s.name AS supplierNama
      FROM bkk_audit_logs l
      JOIN bkk b ON b.id = l.bkkId
      LEFT JOIN ro r ON r.id = b.roId
      LEFT JOIN suppliers s ON s.id = b.supplierId
    `)
    .all();

  for (const l of bkkLogs) {
    const d = normalizeYmd(l.timestamp || l.created_at);
    if (!d) continue;
    const act = String(l.action || '').toUpperCase();
    activities.push({
      id: `ACT:BKK_LOG:${l.id}`,
      date: d,
      timestamp: l.timestamp || `${d} 00:00:00`,
      module: 'BKK',
      action: act,
      actorId: l.actorId || null,
      actorName: l.actorName || 'System',
      ownerId: l.bkkOwnerId || null,
      ownerName: l.bkkOwnerName || '',
      entityId: String(l.bkkId),
      code: l.nomorBKK,
      partyName: l.supplierNama || '-',
      titleId: `Bukti Kas Keluar ${l.nomorBKK}: ${bkkActionLabel(act, false)}`,
      titleEn: `Cash Out ${l.nomorBKK}: ${bkkActionLabel(act, true)}`,
      descId: `${l.supplierNama || '-'} • Pesanan ${l.nomorRO || '-'} • Oleh ${l.actorName || 'System'}${l.reason ? ` • ${l.reason}` : ''}`,
      descEn: `${l.supplierNama || '-'} • Order ${l.nomorRO || '-'} • By ${l.actorName || 'System'}${l.reason ? ` • ${l.reason}` : ''}`,
      routePath: String(l.bkkStatus || '').toUpperCase() === 'PENDING' ? '/approval-bkk' : '/bkk?tab=list',
      isPendingForSuperAdmin: String(l.bkkStatus || '').toUpperCase() === 'PENDING' && act === 'AJUKAN',
    });
  }

  // E. Invoice Audit Logs
  const invActionLabel = (act, en) => {
    const map = {
      AJUKAN: en ? 'Submitted' : 'Diajukan',
      APPROVE: en ? 'Approved' : 'Disetujui',
      TOLAK: en ? 'Rejected' : 'Ditolak',
      TARIK: en ? 'Withdrawn' : 'Ditarik',
      TANDAI_LUNAS: en ? 'Marked Paid' : 'Ditandai Lunas',
      BATAL_LUNAS: en ? 'Payment Reverted' : 'Pelunasan Dibatalkan',
      ISI_FAKTUR_PAJAK: en ? 'Tax Invoice Updated' : 'Faktur Pajak Diisi',
      CETAK: en ? 'Printed' : 'Dicetak',
      UPLOAD_ARCHIVE: en ? 'Signed Archive Uploaded' : 'Arsip Bertanda Tangan Diunggah',
    };
    return map[act] || act;
  };

  const invLogs = db
    .prepare(`
      SELECT l.*, inv.nomorInvoice, inv.status AS invStatus, inv.statusBayar, inv.createdById AS invOwnerId, inv.createdBy AS invOwnerName, inv.customerNama, r.nomorRO
      FROM invoice_audit_logs l
      JOIN invoice inv ON inv.id = l.invoiceId
      LEFT JOIN ro r ON r.id = inv.roId
    `)
    .all();

  for (const l of invLogs) {
    const d = normalizeYmd(l.timestamp || l.created_at);
    if (!d) continue;
    const act = String(l.action || '').toUpperCase();
    activities.push({
      id: `ACT:INV_LOG:${l.id}`,
      date: d,
      timestamp: l.timestamp || `${d} 00:00:00`,
      module: 'INVOICE',
      action: act,
      actorId: l.actorId || null,
      actorName: l.actorName || 'System',
      ownerId: l.invOwnerId || null,
      ownerName: l.invOwnerName || '',
      entityId: String(l.invoiceId),
      code: l.nomorInvoice,
      partyName: l.customerNama || '-',
      titleId: `Faktur ${l.nomorInvoice}: ${invActionLabel(act, false)}`,
      titleEn: `Invoice ${l.nomorInvoice}: ${invActionLabel(act, true)}`,
      descId: `${l.customerNama || '-'} • Pesanan ${l.nomorRO || '-'} • Oleh ${l.actorName || 'System'}${l.reason ? ` • ${l.reason}` : ''}`,
      descEn: `${l.customerNama || '-'} • Order ${l.nomorRO || '-'} • By ${l.actorName || 'System'}${l.reason ? ` • ${l.reason}` : ''}`,
      routePath: String(l.invStatus || '').toUpperCase() === 'PENDING' ? '/approval-invoice' : '/invoices',
      isPendingForSuperAdmin: String(l.invStatus || '').toUpperCase() === 'PENDING' && act === 'AJUKAN',
    });
  }

  // F. Admin registration requests
  const pendingUsers = db.prepare(`SELECT id, name, email, role, status, approvedBy, approvedAt, created_at FROM users`).all();
  for (const u of pendingUsers) {
    if (String(u.role || '').toUpperCase() === 'SUPERADMIN') continue;
    const createdDate = normalizeYmd(u.created_at);
    if (createdDate) {
      activities.push({
        id: `ACT:USER_REG:${u.id}`,
        date: createdDate,
        timestamp: u.created_at || `${createdDate} 00:00:00`,
        module: 'USER',
        action: 'USER_REGISTERED',
        actorId: u.id,
        actorName: u.name,
        ownerId: u.id,
        ownerName: u.name,
        entityId: String(u.id),
        code: u.name,
        partyName: u.email || '-',
        titleId: `Registrasi Akun Admin: ${u.name}`,
        titleEn: `Admin Account Registration: ${u.name}`,
        descId: `${u.email || '-'} • Status: ${u.status}`,
        descEn: `${u.email || '-'} • Status: ${u.status}`,
        routePath: '/approval-admin',
        isPendingForSuperAdmin: String(u.status || '').toUpperCase() === 'PENDING',
      });
    }
  }

  return activities.sort((a, b) => {
    const diff = parseTimestampMs(b.timestamp) - parseTimestampMs(a.timestamp);
    if (diff !== 0) return diff;
    return String(b.id || '').localeCompare(String(a.id || ''));
  });
}

export function getUserNotifications(db, user, { todayWib = getWibDate() } = {}) {
  if (!user) return [];
  const isSA = String(user.role || '').toUpperCase() === 'SUPERADMIN';
  const notifications = [];

  const deadlines = collectAllDeadlines(db, todayWib);

  // 1. Expiring / Overdue alerts in Bell ONLY for urgent/critical tiers (H-1, H-0, EXPIRED); H-7/H-3 stay in Calendar + Calendar badge
  for (const dl of deadlines) {
    if (!['EXPIRED', 'H-0', 'H-1'].includes(dl.tier)) continue;
    const isOwner = isSameActor(user, dl.createdById, dl.createdBy);
    // Super Admin receives all active expiring alerts; Admin receives alerts for their orders or shared open journals/operational due dates
    if (!isSA && !isOwner && !['RO', 'INVOICE', 'JURNAL'].includes(dl.module)) continue;

    const countdownId =
      dl.diffDays < 0
        ? `Lewat ${Math.abs(dl.diffDays)} hari`
        : dl.diffDays === 0
        ? 'Jatuh Tempo Hari Ini'
        : `H-${dl.diffDays}`;
    const countdownEn =
      dl.diffDays < 0
        ? `${Math.abs(dl.diffDays)} day(s) overdue`
        : dl.diffDays === 0
        ? 'Due Today'
        : `${dl.diffDays} day(s) left`;

    notifications.push({
      id: `NOTIF:EXP:${dl.module}:${dl.entityId}:${dl.tier}:${todayWib}`,
      category: 'EXPIRY',
      severity: dl.severity,
      module: dl.module,
      tier: dl.tier,
      entityId: dl.entityId,
      dueDate: dl.dueDate,
      timestamp: `${todayWib} 00:00:00`,
      titleId: `[${countdownId}] ${dl.titleId}`,
      titleEn: `[${countdownEn}] ${dl.titleEn}`,
      messageId: dl.descId,
      messageEn: dl.descEn,
      routePath: dl.routePath,
    });
  }

  const allActivities = collectAllActivities(db);

  // Query all Jurnal audit events so both Admin (on their RO/GI) and SuperAdmin receive Lock/Unlock notifications
  const allJurnalAuditLogs = db
    .prepare(`
      SELECT l.*, j.tanggal AS jurnalTanggal, j.roId, r.nomorRO, r.createdById AS roCreatedById, r.createdBy AS roCreatedBy, c.name AS customerNama
      FROM jurnal_audit_logs l
      JOIN jurnal j ON j.id = l.jurnalId
      JOIN ro r ON r.id = j.roId
      LEFT JOIN customers c ON c.id = r.customerId
      ORDER BY l.id DESC
    `)
    .all();

  const sjCreatorsByJurnal = new Map();
  const sjCreatorRows = db.prepare('SELECT DISTINCT jurnalId, createdById, createdBy FROM surat_jalan').all();
  for (const row of sjCreatorRows) {
    if (!sjCreatorsByJurnal.has(row.jurnalId)) sjCreatorsByJurnal.set(row.jurnalId, []);
    sjCreatorsByJurnal.get(row.jurnalId).push(row);
  }

  // Own user account activation/profile record
  if (user.id) {
    const selfUser = db.prepare('SELECT id, name, status, approvedBy, approvedAt, created_at FROM users WHERE id = ?').get(user.id);
    if (selfUser && String(selfUser.status || '').toUpperCase() === 'APPROVED' && selfUser.approvedAt) {
      notifications.push({
        id: `NOTIF:USER_SELF:APPROVED:${selfUser.id}:${selfUser.approvedAt}`,
        category: 'ACCOUNT',
        severity: 'SUCCESS',
        module: 'USER',
        entityId: String(selfUser.id),
        timestamp: selfUser.approvedAt || selfUser.created_at || todayWib,
        titleId: `Akun Anda Aktif & Terverifikasi`,
        titleEn: `Your Account Is Active & Verified`,
        messageId: `${selfUser.name} • Disetujui oleh ${selfUser.approvedBy || 'Super Admin'}`,
        messageEn: `${selfUser.name} • Approved by ${selfUser.approvedBy || 'Super Admin'}`,
        routePath: '/profile',
      });
    }
  }

  if (isSA) {
    // 2A. Pending Approvals awaiting Super Admin review (visible independently to each Super Admin)
    const pendingRos = db
      .prepare(`
        SELECT r.*, c.name AS customerNama
        FROM ro r
        LEFT JOIN customers c ON c.id = r.customerId
        WHERE r.status = 'MENUNGGU_APPROVAL'
        ORDER BY r.id DESC
      `)
      .all();
    for (const r of pendingRos) {
      notifications.push({
        id: `NOTIF:APP:RO:${r.id}`,
        category: 'APPROVAL',
        severity: 'WARNING',
        module: 'RO',
        entityId: String(r.id),
        timestamp: r.createdAt || r.tanggalRO,
        titleId: `Menunggu Persetujuan: Pesanan Masuk ${r.nomorRO}`,
        titleEn: `Approval Needed: Receiver Order ${r.nomorRO}`,
        messageId: `${r.customerNama || '-'} • Diajukan oleh ${r.createdBy || 'Admin'}`,
        messageEn: `${r.customerNama || '-'} • Submitted by ${r.createdBy || 'Admin'}`,
        routePath: '/approval-ro',
      });
    }

    const pendingBkks = db
      .prepare(`
        SELECT b.*, r.nomorRO, s.name AS supplierNama
        FROM bkk b
        LEFT JOIN ro r ON r.id = b.roId
        LEFT JOIN suppliers s ON s.id = b.supplierId
        WHERE b.status = 'PENDING'
        ORDER BY b.id DESC
      `)
      .all();
    for (const b of pendingBkks) {
      notifications.push({
        id: `NOTIF:APP:BKK:${b.id}`,
        category: 'APPROVAL',
        severity: 'WARNING',
        module: 'BKK',
        entityId: String(b.id),
        timestamp: b.createdAt || b.tanggal,
        titleId: `Menunggu Persetujuan: Bukti Kas Keluar ${b.nomorBKK}`,
        titleEn: `Approval Needed: Cash Out ${b.nomorBKK}`,
        messageId: `${b.supplierNama || '-'} • Pesanan ${b.nomorRO || '-'} • Oleh ${b.createdBy || 'Admin'}`,
        messageEn: `${b.supplierNama || '-'} • Order ${b.nomorRO || '-'} • By ${b.createdBy || 'Admin'}`,
        routePath: '/approval-bkk',
      });
    }

    const pendingInvs = db
      .prepare(`
        SELECT inv.*, r.nomorRO
        FROM invoice inv
        LEFT JOIN ro r ON r.id = inv.roId
        WHERE inv.status = 'PENDING'
        ORDER BY inv.id DESC
      `)
      .all();
    for (const inv of pendingInvs) {
      notifications.push({
        id: `NOTIF:APP:INV:${inv.id}`,
        category: 'APPROVAL',
        severity: 'WARNING',
        module: 'INVOICE',
        entityId: String(inv.id),
        timestamp: inv.createdAt || inv.tanggal,
        titleId: `Menunggu Persetujuan: Faktur ${inv.nomorInvoice}`,
        titleEn: `Approval Needed: Invoice ${inv.nomorInvoice}`,
        messageId: `${inv.customerNama || '-'} • Pesanan ${inv.nomorRO || '-'} • Oleh ${inv.createdBy || 'Admin'}`,
        messageEn: `${inv.customerNama || '-'} • Order ${inv.nomorRO || '-'} • By ${inv.createdBy || 'Admin'}`,
        routePath: '/approval-invoice',
      });
    }

    const pendingAdmins = db
      .prepare(`SELECT id, name, email, created_at FROM users WHERE status = 'PENDING' AND role <> 'SUPERADMIN'`)
      .all();
    for (const u of pendingAdmins) {
      notifications.push({
        id: `NOTIF:APP:USER:${u.id}`,
        category: 'APPROVAL',
        severity: 'INFO',
        module: 'USER',
        entityId: String(u.id),
        timestamp: u.created_at || todayWib,
        titleId: `Persetujuan Akun Admin Baru: ${u.name}`,
        titleEn: `New Admin Registration: ${u.name}`,
        messageId: `${u.email || '-'} menunggu aktivasi Super Admin`,
        messageEn: `${u.email || '-'} awaiting Super Admin activation`,
        routePath: '/approval-admin',
      });
    }

    // 2B. All personal actions, user-owned workflows, and key oversight events across ALL modules (filter first, then take newest)
    const oversightActions = new Set([
      'GI_CANCELLED',
      'GI_CREATED',
      'RO_COMPLETED',
      'TARIK',
      'BATAL_LUNAS',
      'TANDAI_LUNAS',
      'UPLOAD_ARCHIVE',
      'ISI_FAKTUR_PAJAK',
      'USER_REGISTERED',
    ]);

    const saMatches = [];
    for (const act of allActivities) {
      if (act.isPendingForSuperAdmin) continue;
      if (act.module === 'JURNAL' && act.action === 'JURNAL_LOCKED') continue;
      const relatedToThisSA =
        isSameActor(user, act.actorId, act.actorName) ||
        isSameActor(user, act.ownerId, act.ownerName) ||
        oversightActions.has(act.action);
      if (!relatedToThisSA) continue;

      const isAudit = ['GI_CANCELLED', 'TARIK', 'BATAL_LUNAS'].includes(act.action);
      saMatches.push({
        id: `NOTIF:SA:${act.id}`,
        category: isAudit ? 'AUDIT' : 'WORKFLOW',
        severity: isAudit ? 'WARNING' : act.action === 'TANDAI_LUNAS' || act.action === 'RO_COMPLETED' ? 'SUCCESS' : 'INFO',
        module: act.module,
        entityId: act.entityId,
        timestamp: act.timestamp,
        titleId: act.titleId,
        titleEn: act.titleEn,
        messageId: act.descId,
        messageEn: act.descEn,
        routePath: act.routePath,
      });
      if (saMatches.length >= 50) break;
    }
    notifications.push(...saMatches);

    // Super Admin Jurnal Lock / Auto-Lock / Unlock alerts (related to self or UNLOCK audit)
    for (const jl of allJurnalAuditLogs) {
      const act = String(jl.action || '').toUpperCase();
      if (act === 'CREATE') continue;
      const relatedToSA =
        act === 'UNLOCK' ||
        isSameActor(user, jl.actorId, jl.actorName) ||
        isSameActor(user, jl.roCreatedById, jl.roCreatedBy);
      if (!relatedToSA) continue;

      const isUnlock = act === 'UNLOCK';
      notifications.push({
        id: `NOTIF:SA:JURNAL:${jl.id}`,
        category: isUnlock ? 'AUDIT' : 'WORKFLOW',
        severity: isUnlock ? 'WARNING' : 'INFO',
        module: 'JURNAL',
        entityId: String(jl.jurnalId),
        timestamp: jl.timestamp || jl.jurnalTanggal,
        titleId: isUnlock
          ? `Jurnal Dibuka Kuncinya: ${jl.nomorRO} (${jl.jurnalTanggal})`
          : `Jurnal Dikunci: ${jl.nomorRO} (${jl.jurnalTanggal})`,
        titleEn: isUnlock
          ? `Journal Unlocked: ${jl.nomorRO} (${jl.jurnalTanggal})`
          : `Journal Locked: ${jl.nomorRO} (${jl.jurnalTanggal})`,
        messageId: `${jl.customerNama || '-'} • Oleh ${jl.actorName || 'System'}${jl.reason ? ` • Alasan: ${jl.reason}` : ''}`,
        messageEn: `${jl.customerNama || '-'} • By ${jl.actorName || 'System'}${jl.reason ? ` • Reason: ${jl.reason}` : ''}`,
        routePath: '/rekapan',
      });
    }
  } else {
    // 2C. ADMIN role: ALL workflow, audit, transaction & account notifications related to THIS Admin
    // (1) Activity & Audit stream where actor OR document owner matches THIS Admin
    const adminMatches = [];
    for (const act of allActivities) {
      if (act.module === 'JURNAL' && act.action === 'JURNAL_LOCKED') continue;
      if (act.module === 'RO' && ['RO_APPROVED', 'RO_REJECTED'].includes(act.action)) continue;
      if (act.module === 'BKK' && ['APPROVE', 'TOLAK'].includes(act.action)) continue;
      if (act.module === 'INVOICE' && ['APPROVE', 'TOLAK', 'TANDAI_LUNAS'].includes(act.action)) continue;

      const belongsToAdmin =
        isSameActor(user, act.actorId, act.actorName) ||
        isSameActor(user, act.ownerId, act.ownerName);
      if (!belongsToAdmin) continue;

      const isCritical = act.action === 'RO_REJECTED' || act.action === 'TOLAK' || act.action === 'GI_CANCELLED' || act.action === 'BATAL_LUNAS';
      const isSuccess = ['RO_APPROVED', 'RO_COMPLETED', 'APPROVE', 'TANDAI_LUNAS', 'JURNAL_LOCKED'].includes(act.action);
      const isWarning = act.action === 'TARIK';

      adminMatches.push({
        id: `NOTIF:ADM:${act.id}`,
        category: isCritical || isWarning ? 'AUDIT' : 'WORKFLOW',
        severity: isCritical ? 'CRITICAL' : isWarning ? 'WARNING' : isSuccess ? 'SUCCESS' : 'INFO',
        module: act.module,
        entityId: act.entityId,
        timestamp: act.timestamp,
        titleId: act.titleId,
        titleEn: act.titleEn,
        messageId: act.descId,
        messageEn: act.descEn,
        routePath: act.routePath === '/approval-ro' ? '/pre-orders?tab=list' : act.routePath === '/approval-bkk' ? '/bkk?tab=list' : act.routePath === '/approval-invoice' ? '/invoices' : act.routePath,
      });
      if (adminMatches.length >= 50) break;
    }
    notifications.push(...adminMatches);

    // (2) Jurnal Lock / Auto-Lock / Unlock alerts on ROs or GIs owned/created by THIS Admin
    for (const jl of allJurnalAuditLogs) {
      const act = String(jl.action || '').toUpperCase();
      if (act === 'CREATE') continue;
      const sjCreators = sjCreatorsByJurnal.get(jl.jurnalId) || [];
      const relatedToAdmin =
        isSameActor(user, jl.actorId, jl.actorName) ||
        isSameActor(user, jl.roCreatedById, jl.roCreatedBy) ||
        sjCreators.some((sc) => isSameActor(user, sc.createdById, sc.createdBy));
      if (!relatedToAdmin) continue;

      const isUnlock = act === 'UNLOCK';
      notifications.push({
        id: `NOTIF:ADM:JURNAL:${jl.id}`,
        category: isUnlock ? 'AUDIT' : 'WORKFLOW',
        severity: isUnlock ? 'WARNING' : 'SUCCESS',
        module: 'JURNAL',
        entityId: String(jl.jurnalId),
        timestamp: jl.timestamp || jl.jurnalTanggal,
        titleId: isUnlock
          ? `Jurnal Dibuka Kuncinya: ${jl.nomorRO} (${jl.jurnalTanggal})`
          : `Jurnal Dikunci: ${jl.nomorRO} (${jl.jurnalTanggal})`,
        titleEn: isUnlock
          ? `Journal Unlocked: ${jl.nomorRO} (${jl.jurnalTanggal})`
          : `Journal Locked: ${jl.nomorRO} (${jl.jurnalTanggal})`,
        messageId: `${jl.customerNama || '-'} • Oleh ${jl.actorName || 'System'}${jl.reason ? ` • Alasan: ${jl.reason}` : ''}`,
        messageEn: `${jl.customerNama || '-'} • By ${jl.actorName || 'System'}${jl.reason ? ` • Reason: ${jl.reason}` : ''}`,
        routePath: '/rekapan',
      });
    }

    // (3) Explicit high-priority decision alerts for RO / BKK / Invoice owned by THIS Admin
    const ros = db
      .prepare(`
        SELECT r.*, c.name AS customerNama
        FROM ro r
        LEFT JOIN customers c ON c.id = r.customerId
      `)
      .all();
    for (const r of ros) {
      if (!isSameActor(user, r.createdById, r.createdBy)) continue;
      const st = String(r.status || '').toUpperCase();
      if (st === 'MENUNGGU_APPROVAL') {
        notifications.push({
          id: `NOTIF:ADM:RO_PEND:${r.id}`,
          category: 'WORKFLOW',
          severity: 'INFO',
          module: 'RO',
          entityId: String(r.id),
          timestamp: r.createdAt || r.tanggalRO,
          titleId: `Pesanan Masuk Menunggu Persetujuan: ${r.nomorRO}`,
          titleEn: `Receiver Order Awaiting Approval: ${r.nomorRO}`,
          messageId: `${r.customerNama || '-'} • Sedang ditinjau oleh Super Admin.`,
          messageEn: `${r.customerNama || '-'} • Currently awaiting Super Admin review.`,
          routePath: '/pre-orders?tab=list',
        });
      } else if (st === 'APPROVED' && r.approvedAt) {
        notifications.push({
          id: `NOTIF:ADM:RO_APP:${r.id}:${r.approvedAt}`,
          category: 'WORKFLOW',
          severity: 'SUCCESS',
          module: 'RO',
          entityId: String(r.id),
          timestamp: r.approvedAt,
          titleId: `Pesanan Masuk Disetujui: ${r.nomorRO}`,
          titleEn: `Receiver Order Approved: ${r.nomorRO}`,
          messageId: `${r.customerNama || '-'} • Disetujui oleh ${r.approvedBy || 'Super Admin'}. Surat Jalan siap dibuat.`,
          messageEn: `${r.customerNama || '-'} • Approved by ${r.approvedBy || 'Super Admin'}. Ready for Good Issue.`,
          routePath: '/pre-orders?tab=list',
        });
      } else if (st === 'REJECTED' && r.approvedAt) {
        notifications.push({
          id: `NOTIF:ADM:RO_REJ:${r.id}:${r.approvedAt}`,
          category: 'WORKFLOW',
          severity: 'CRITICAL',
          module: 'RO',
          entityId: String(r.id),
          timestamp: r.approvedAt,
          titleId: `Pesanan Masuk Ditolak: ${r.nomorRO}`,
          titleEn: `Receiver Order Rejected: ${r.nomorRO}`,
          messageId: `${r.customerNama || '-'} • Alasan: ${r.rejectionReason || '-'}`,
          messageEn: `${r.customerNama || '-'} • Reason: ${r.rejectionReason || '-'}`,
          routePath: '/pre-orders?tab=list',
        });
      }
    }

    const bkks = db
      .prepare(`
        SELECT b.*, r.nomorRO, s.name AS supplierNama
        FROM bkk b
        LEFT JOIN ro r ON r.id = b.roId
        LEFT JOIN suppliers s ON s.id = b.supplierId
      `)
      .all();
    for (const b of bkks) {
      if (!isSameActor(user, b.createdById, b.createdBy)) continue;
      const st = String(b.status || '').toUpperCase();
      if (st === 'APPROVED' && b.approvedAt) {
        notifications.push({
          id: `NOTIF:ADM:BKK_APP:${b.id}:${b.approvedAt}`,
          category: 'WORKFLOW',
          severity: 'SUCCESS',
          module: 'BKK',
          entityId: String(b.id),
          timestamp: b.approvedAt,
          titleId: `Bukti Kas Keluar Disetujui: ${b.nomorBKK}`,
          titleEn: `Cash Out Approved: ${b.nomorBKK}`,
          messageId: `${b.supplierNama || '-'} • Pesanan ${b.nomorRO || '-'} • Oleh ${b.approvedBy || 'Super Admin'}`,
          messageEn: `${b.supplierNama || '-'} • Order ${b.nomorRO || '-'} • By ${b.approvedBy || 'Super Admin'}`,
          routePath: '/bkk?tab=list',
        });
      } else if (st === 'DITOLAK' && b.approvedAt) {
        notifications.push({
          id: `NOTIF:ADM:BKK_REJ:${b.id}:${b.approvedAt}`,
          category: 'WORKFLOW',
          severity: 'CRITICAL',
          module: 'BKK',
          entityId: String(b.id),
          timestamp: b.approvedAt,
          titleId: `Bukti Kas Keluar Ditolak: ${b.nomorBKK}`,
          titleEn: `Cash Out Rejected: ${b.nomorBKK}`,
          messageId: `${b.supplierNama || '-'} • Alasan: ${b.rejectionReason || '-'}`,
          messageEn: `${b.supplierNama || '-'} • Reason: ${b.rejectionReason || '-'}`,
          routePath: '/bkk?tab=list',
        });
      }
    }

    const invs = db
      .prepare(`
        SELECT inv.*, r.nomorRO
        FROM invoice inv
        LEFT JOIN ro r ON r.id = inv.roId
      `)
      .all();
    for (const inv of invs) {
      if (!isSameActor(user, inv.createdById, inv.createdBy)) continue;
      const st = String(inv.status || '').toUpperCase();
      if (inv.statusBayar === 'LUNAS' && inv.paidMarkedAt) {
        notifications.push({
          id: `NOTIF:ADM:INV_PAID:${inv.id}:${inv.paidMarkedAt}`,
          category: 'WORKFLOW',
          severity: 'SUCCESS',
          module: 'INVOICE',
          entityId: String(inv.id),
          timestamp: inv.paidMarkedAt,
          titleId: `Faktur Lunas: ${inv.nomorInvoice}`,
          titleEn: `Invoice Paid: ${inv.nomorInvoice}`,
          messageId: `${inv.customerNama || '-'} • Ditandai lunas oleh ${inv.paidMarkedBy || 'Super Admin'}`,
          messageEn: `${inv.customerNama || '-'} • Marked paid by ${inv.paidMarkedBy || 'Super Admin'}`,
          routePath: '/invoices',
        });
      } else if (st === 'APPROVED' && inv.approvedAt) {
        notifications.push({
          id: `NOTIF:ADM:INV_APP:${inv.id}:${inv.approvedAt}`,
          category: 'WORKFLOW',
          severity: 'SUCCESS',
          module: 'INVOICE',
          entityId: String(inv.id),
          timestamp: inv.approvedAt,
          titleId: `Faktur Disetujui: ${inv.nomorInvoice}`,
          titleEn: `Invoice Approved: ${inv.nomorInvoice}`,
          messageId: `${inv.customerNama || '-'} • Disetujui oleh ${inv.approvedBy || 'Super Admin'}`,
          messageEn: `${inv.customerNama || '-'} • Approved by ${inv.approvedBy || 'Super Admin'}`,
          routePath: '/invoices',
        });
      } else if (st === 'DITOLAK' && inv.approvedAt) {
        notifications.push({
          id: `NOTIF:ADM:INV_REJ:${inv.id}:${inv.approvedAt}`,
          category: 'WORKFLOW',
          severity: 'CRITICAL',
          module: 'INVOICE',
          entityId: String(inv.id),
          timestamp: inv.approvedAt,
          titleId: `Faktur Ditolak: ${inv.nomorInvoice}`,
          titleEn: `Invoice Rejected: ${inv.nomorInvoice}`,
          messageId: `${inv.customerNama || '-'} • Alasan: ${inv.rejectionReason || '-'}`,
          messageEn: `${inv.customerNama || '-'} • Reason: ${inv.rejectionReason || '-'}`,
          routePath: '/invoices',
        });
      }
    }
  }

  // Deduplicate by id and sort newest/most urgent first
  const deduped = Array.from(new Map(notifications.map((n) => [n.id, n])).values());
  const sevWeight = { CRITICAL: 4, URGENT: 3, WARNING: 2, SUCCESS: 1, INFO: 0 };

  return deduped
    .sort((a, b) => {
      const tsDiff = parseTimestampMs(b.timestamp) - parseTimestampMs(a.timestamp);
      if (tsDiff !== 0) return tsDiff;
      if (a.module === b.module) {
        const numB = Number(b.entityId);
        const numA = Number(a.entityId);
        if (Number.isFinite(numB) && Number.isFinite(numA) && numB !== numA) {
          return numB - numA;
        }
      }
      const sevDiff = (sevWeight[b.severity] || 0) - (sevWeight[a.severity] || 0);
      if (sevDiff !== 0) return sevDiff;
      return String(b.id || '').localeCompare(String(a.id || ''));
    })
    .slice(0, 80);
}

function filterDeadlinesForUser(deadlines, user) {
  const isSA = String(user?.role || '').toUpperCase() === 'SUPERADMIN';
  return deadlines.filter((dl) => {
    if (!isSA) {
      return isSameActor(user, dl.createdById, dl.createdBy);
    }
    const isPendingApproval = ['MENUNGGU_APPROVAL', 'PENDING'].includes(String(dl.status || '').toUpperCase());
    return isPendingApproval || isSameActor(user, dl.createdById, dl.createdBy);
  });
}

export function getCalendarBadgeSummary(db, user, { todayWib = getWibDate() } = {}) {
  if (!user) return { totalActiveDeadlines: 0, criticalCount: 0 };
  const scoped = filterDeadlinesForUser(collectAllDeadlines(db, todayWib), user);
  const active = scoped.filter((d) => ['EXPIRED', 'H-0', 'H-1', 'H-3', 'H-7'].includes(d.tier));
  const criticalCount = active.filter((d) => d.tier === 'EXPIRED' || d.tier === 'H-0').length;
  return {
    totalActiveDeadlines: active.length,
    criticalCount,
  };
}

export function getCalendarData(
  db,
  user,
  { startDate = null, endDate = null, todayWib = getWibDate() } = {}
) {
  const isSA = String(user?.role || '').toUpperCase() === 'SUPERADMIN';
  const effectiveScope = 'mine';

  const allActivities = collectAllActivities(db);
  const userDeadlines = filterDeadlinesForUser(collectAllDeadlines(db, todayWib), user);

  const scopedActivities = allActivities.filter((act) => {
    if (startDate && act.date < startDate) return false;
    if (endDate && act.date > endDate) return false;

    if (!isSA) {
      return isSameActor(user, act.actorId, act.actorName) || isSameActor(user, act.ownerId, act.ownerName);
    }
    return (
      act.isPendingForSuperAdmin ||
      isSameActor(user, act.actorId, act.actorName) ||
      isSameActor(user, act.ownerId, act.ownerName)
    );
  });

  const scopedDeadlines = userDeadlines.filter((dl) => {
    if (startDate && dl.dueDate < startDate) return false;
    if (endDate && dl.dueDate > endDate) return false;
    return true;
  });

  const summary = {
    expiredCount: scopedDeadlines.filter((d) => d.tier === 'EXPIRED').length,
    urgentCount: scopedDeadlines.filter((d) => d.tier === 'H-0' || d.tier === 'H-1').length,
    upcomingCount: scopedDeadlines.filter((d) => d.tier === 'H-3' || d.tier === 'H-7').length,
    activityCount: scopedActivities.length,
  };

  return {
    todayWib,
    scope: effectiveScope,
    summary,
    activities: scopedActivities,
    deadlines: scopedDeadlines,
  };
}
