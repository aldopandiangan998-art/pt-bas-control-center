/**
 * server/db.js
 * Safe SQLite connection, legacy schema guard, fresh DB bootstrap/seeding,
 * and upload directory paths. NEVER drops or mutates an unmigrated legacy DB.
 */
import { DatabaseSync } from 'node:sqlite';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { hashPassword } from './authUtils.js';
import { getWibDateTime } from './timeUtils.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const dataDir = path.join(__dirname, 'data');
export const uploadsDir = path.join(dataDir, 'uploads');
export const bkkUploadsDir = path.join(uploadsDir, 'bkk');
export const invoiceUploadsDir = path.join(uploadsDir, 'invoices');

const DEFAULT_MIGRATION_SQL = path.join(__dirname, 'migrations', '20261128_001_redesign_ro_jurnal_bkk_invoice.sql');

function getConfiguredDbPath(customPath = null) {
  if (customPath) {
    return customPath === ':memory:' ? ':memory:' : path.resolve(customPath);
  }
  if (process.env.PTBAS_DB_PATH) {
    return process.env.PTBAS_DB_PATH === ':memory:'
      ? ':memory:'
      : path.resolve(process.env.PTBAS_DB_PATH);
  }
  return path.join(dataDir, 'ptbas.db');
}

function getFreshMasterDDL() {
  return `
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      role TEXT NOT NULL,
      roleLabel TEXT,
      branch TEXT,
      phone TEXT,
      aktif INTEGER DEFAULT 1,
      created_at TEXT,
      birth_date TEXT,
      gender TEXT,
      reset_token TEXT,
      reset_token_expires INTEGER,
      avatar TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING',
      approvedBy TEXT,
      approvedAt TEXT,
      rejectionReason TEXT
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      alias TEXT,
      badanUsaha TEXT,
      alamat TEXT,
      npwp TEXT,
      telepon TEXT,
      kodePrefix TEXT,
      aktif INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      idProgram TEXT,
      penerima TEXT,
      telepon TEXT,
      pkp INTEGER DEFAULT 1,
      bank TEXT,
      noRekening TEXT,
      rekeningAtasNama TEXT,
      aktif INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS materials (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT,
      pphRate REAL,
      defaultUnit TEXT,
      beli REAL,
      jual REAL,
      coa TEXT,
      coaPiutang TEXT,
      coaPendapatan TEXT,
      aktif INTEGER DEFAULT 1,
      itemType TEXT DEFAULT 'MATERIAL',
      materialId TEXT
    );

    CREATE TABLE IF NOT EXISTS supplier_materials (
      id TEXT PRIMARY KEY,
      supplierId INT NOT NULL,
      materialId TEXT NOT NULL,
      hargaBeliDefault REAL DEFAULT 0,
      aktif INTEGER DEFAULT 1,
      created_at TEXT,
      UNIQUE(supplierId, materialId)
    );

    CREATE TABLE IF NOT EXISTS armada (
      id TEXT PRIMARY KEY,
      nopol TEXT NOT NULL,
      panjangCm REAL,
      lebarCm REAL,
      tinggiCm REAL,
      merk TEXT,
      vin TEXT,
      mesin TEXT,
      tahun INTEGER,
      aktif INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS banks (
      id TEXT PRIMARY KEY,
      namaBank TEXT NOT NULL,
      namaAlias TEXT,
      kodeSwift TEXT,
      kodeBank TEXT,
      aktif INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS bank_accounts (
      id TEXT PRIMARY KEY,
      bank TEXT NOT NULL,
      jenisRekening TEXT,
      nomorRekening TEXT NOT NULL,
      rekeningAtasNama TEXT NOT NULL,
      namaAlias TEXT,
      supplierId INT,
      aktif INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS currencies (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      isoCode TEXT,
      name TEXT NOT NULL,
      englishName TEXT,
      symbol TEXT,
      country TEXT,
      pemisahRibuan TEXT,
      pemisahDesimal TEXT,
      formatSample TEXT,
      presisi TEXT,
      formatPresisi TEXT,
      pajak TEXT,
      isBase INTEGER DEFAULT 0,
      deskripsi TEXT,
      lingkupModul TEXT,
      aktif INTEGER DEFAULT 1
    );
  `;
}

function getFreshTransactionalAndTriggerDDL() {
  const sql = fs.readFileSync(DEFAULT_MIGRATION_SQL, 'utf8');
  const marker = '-- 4) Create target transactional tables (Section 8.3)';
  const idx = sql.indexOf(marker);
  if (idx === -1) {
    throw new Error('Could not locate target transactional DDL section in migration SQL');
  }
  return sql
    .slice(idx)
    .replace(/^\s*COMMIT;\s*/m, '')
    .replace(/^\s*PRAGMA foreign_keys\s*=\s*ON;\s*/m, '')
    .replace(/^\s*PRAGMA foreign_key_check;\s*/m, '')
    .replace(/^\s*PRAGMA integrity_check;\s*/m, '');
}

export function seedFreshDatabase(db) {
  const now = getWibDateTime();
  const existingUser = db.prepare('SELECT id FROM users LIMIT 1').get();
  if (existingUser) return;

  const insertUser = db.prepare(`
    INSERT INTO users (id, name, email, password, role, roleLabel, branch, phone, aktif, status, approvedBy, approvedAt, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertUser.run(
    1,
    'David Rusiah',
    'superadmin@ptbas.co.id',
    hashPassword('admin123'),
    'SUPERADMIN',
    'Super Admin',
    'Hub Gresik',
    '0811334455',
    1,
    'APPROVED',
    'SYSTEM',
    now,
    now
  );
  insertUser.run(
    2,
    'Admin Operasional',
    'admin@ptbas.co.id',
    hashPassword('admin123'),
    'ADMIN',
    'Admin',
    'Hub Gresik',
    '08123456789',
    1,
    'APPROVED',
    'SYSTEM',
    now,
    now
  );

  const insertMat = db.prepare(`
    INSERT INTO materials (id, name, category, pphRate, defaultUnit, beli, jual, coa, coaPiutang, coaPendapatan, aktif, itemType, materialId)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const mats = [
    ['mat-1', 'BASE COURSE', 'Padat', 2.65, 'm3', 40000, 50000, '110-90', '112-10', '410-10', 1, 'MATERIAL', null],
    ['mat-2', 'BATU BOULDER', 'Padat', 2.65, 'm3', 32580, 45800, '110-91', '112-10', '410-10', 1, 'MATERIAL', null],
    ['mat-3', 'JASA ANGKUT', 'Jasa', 2.0, 'm3', 20408, 20408, '510-10', '112-10', '410-20', 1, 'JASA_ANGKUT', 'mat-8'],
    ['mat-4', 'LIMESTONE', 'Padat', 2.65, 'm3', 38991, 42857, '110-92', '112-10', '410-10', 1, 'MATERIAL', null],
    ['mat-5', 'PARAS', 'Curah', 2.0, 'm3', 41000, 45000, '110-93', '112-10', '410-10', 1, 'MATERIAL', null],
    ['mat-6', 'PASIR', 'Curah', 2.0, 'm3', 40000, 50000, '110-94', '112-10', '410-10', 1, 'MATERIAL', null],
    ['mat-7', 'PAVING STONE', 'Padat', 2.65, 'm3', 71000, 76000, '110-95', '112-10', '410-10', 0, 'MATERIAL', null],
    ['mat-8', 'SIRTU', 'Curah', 2.0, 'm3', 50765, 67233, '110-96', '112-10', '410-10', 1, 'MATERIAL', null],
    ['mat-9', 'SIRTU AYAK', 'Curah', 2.0, 'm3', 25000, 37000, '110-97', '112-10', '410-10', 1, 'MATERIAL', null],
  ];
  for (const m of mats) insertMat.run(...m);

  const insertSup = db.prepare(`
    INSERT INTO suppliers (id, name, idProgram, penerima, telepon, pkp, bank, noRekening, rekeningAtasNama, aktif)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  const sups = [
    [1, 'UKHY DIAN', 'SUP-001', 'UKHY DIAN', '0812-3456-7890', 1, 'BCA', '6150832452', 'UKHY DIAN'],
    [2, 'PT. TENANG JAYA SEJAHTERA', 'SUP-002', 'ARIF NURCAHYADI', '0811-9876-5432', 1, 'BCA', '0503800800', 'ARIF NURCAHYADI'],
    [3, 'PT SOYO APIK', 'SUP-003', 'PT SOYO APIK', '0821-3344-5566', 1, 'BCA', '829-189-1888', 'PT SOYO APIK'],
    [4, 'PAK TEGUH (BARU)', 'SUP-004', 'EKO WAHYUDI PRAYOGO', '0857-1122-3344', 0, 'BCA', '7415250533', 'EKO WAHYUDI PRAYOGO'],
    [5, 'PAK TEGUH', 'SUP-005', 'EKO WAHYUDI PRAYOGO', '0857-1122-3345', 0, 'BCA', '7415094256', 'EKO WAHYUDI PRAYOGO'],
  ];
  for (const s of sups) insertSup.run(...s);

  const insertSm = db.prepare(`
    INSERT INTO supplier_materials (id, supplierId, materialId, hargaBeliDefault, aktif, created_at)
    VALUES (?, ?, ?, ?, 1, ?)
  `);
  for (const sup of sups) {
    for (const mat of mats.filter((x) => x[10] === 1)) {
      insertSm.run(`sm-sup-${sup[0]}-${mat[0]}`, sup[0], mat[0], mat[5], now);
    }
  }

  const insertCust = db.prepare(`
    INSERT INTO customers (id, name, alias, badanUsaha, alamat, npwp, telepon, kodePrefix, aktif)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  const custs = [
    [1, 'PT LION WINGS', 'LION', 'PT', 'Kawasan Industri Gresik (KIG) Blok C-12, Manyar, Gresik', '01.234.567.8-012.000', '031-3981234', 'LW'],
    [5, 'PT WINGS SURYA', 'WINGS SURYA, PT', 'PT', 'Jl. Rungkut Industri III, Surabaya', '01.234.567.8-013.000', '031-8431234', 'WS'],
    [8, 'PT ADHI KARYA', 'ADHI KARYA', 'PT', 'Proyek Smelter Freeport Manyar, Gresik', '01.001.611.1-093.000', '031-7992000', 'ADM'],
  ];
  for (const c of custs) insertCust.run(...c);

  const insertArmada = db.prepare(`
    INSERT INTO armada (id, nopol, panjangCm, lebarCm, tinggiCm, merk, vin, mesin, tahun, aktif)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  insertArmada.run('arm-1', '21606', 650, 250, 200, 'Hino Ranger 500', 'VIN-882109', 'J08E-882', 2022);
  insertArmada.run('arm-2', 'A9041ZN', 788, 250, 210, 'Mitsubishi Fuso Fighter', 'VIN-772910', '6M60-771', 2021);
  insertArmada.run('arm-6', 'W 9821 UB', 650, 250, 200, 'Hino Ranger 500', 'VIN-990123', 'J08E-991', 2023);

  const insertBank = db.prepare(`
    INSERT INTO banks (id, namaBank, namaAlias, kodeSwift, kodeBank, aktif)
    VALUES (?, ?, ?, ?, ?, 1)
  `);
  insertBank.run('bank-1', 'Bank Central Asia', 'BCA', 'CENAIDJA', '014');
  insertBank.run('bank-2', 'Bank Mandiri', 'Mandiri', 'BMRIIDJA', '008');

  const insertAcc = db.prepare(`
    INSERT INTO bank_accounts (id, bank, jenisRekening, nomorRekening, rekeningAtasNama, namaAlias, supplierId, aktif)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1)
  `);
  insertAcc.run('acc-1', 'BCA', 'Giro Bisnis', '0188920199', 'PT Bintang Andalan Semesta', 'BCA Operasional Gresik', null);
  insertAcc.run('acc-2', 'Bank Mandiri', 'Giro Utama', '1420019283741', 'PT Bintang Andalan Semesta', 'Mandiri Penerimaan Proyek', null);

  const insertCurr = db.prepare(`
    INSERT INTO currencies (id, code, isoCode, name, englishName, symbol, country, pemisahRibuan, pemisahDesimal, formatSample, presisi, formatPresisi, pajak, isBase, deskripsi, lingkupModul, aktif)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  insertCurr.run('curr-idr', 'IDR', '360', 'Rupiah Indonesia', 'Indonesian Rupiah', 'Rp', 'Indonesia', 'Titik (.)', 'Koma (,)', 'Rp 18.712.800,00', '2 Digit Koma', '24,50 m3', 'PPN 11%', 1, 'Mata uang basis PT BAS.', JSON.stringify(['Buku Besar (GL)', 'BKK', 'Invoice', 'RO']));
}

export function openDatabase(customPath = null) {
  const targetPath = getConfiguredDbPath(customPath);
  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const conn = new DatabaseSync(targetPath);
  conn.exec('PRAGMA journal_mode = WAL;');
  conn.exec('PRAGMA busy_timeout = 5000;');
  conn.exec('PRAGMA foreign_keys = ON;');

  const tables = new Set(
    conn.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name)
  );

  // Strict safety check: never start against unmigrated legacy database!
  if (tables.has('received_order') && !tables.has('ro')) {
    conn.close();
    throw new Error(
      `LEGACY_SCHEMA_DETECTED: Database "${targetPath}" masih menggunakan skema lama (received_order). Jalankan migrasi resmi terlebih dahulu sebelum menjalankan server.`
    );
  }

  // Bootstrap completely empty/fresh DB (e.g., new test/dev database via PTBAS_DB_PATH)
  if (!tables.has('ro')) {
    conn.exec('PRAGMA foreign_keys = OFF;');
    conn.exec('BEGIN IMMEDIATE;');
    try {
      conn.exec(getFreshMasterDDL());
      conn.exec(getFreshTransactionalAndTriggerDDL());
      seedFreshDatabase(conn);
      conn.exec('COMMIT;');
    } catch (err) {
      try {
        conn.exec('ROLLBACK;');
      } catch { }
      conn.close();
      throw err;
    }
    conn.exec('PRAGMA foreign_keys = ON;');
  } else {
    ensureSchemaUpgrades(conn);
    ensureUsersIntegerId(conn);
  }

  try {
    const hasOldCompanyName = conn
      .prepare("SELECT 1 FROM bank_accounts WHERE LOWER(rekeningAtasNama) = 'pt berkah alam semesta' LIMIT 1")
      .get();
    if (hasOldCompanyName) {
      conn.prepare("UPDATE bank_accounts SET rekeningAtasNama = 'PT Bintang Andalan Semesta' WHERE LOWER(rekeningAtasNama) = 'pt berkah alam semesta'").run();
    }
  } catch { }

  return conn;
}

function ensureSchemaUpgrades(conn) {
  const custCols = conn.prepare('PRAGMA table_info(customers)').all();
  const custIdCol = custCols.find((c) => c.name === 'id');
  const roCols = conn.prepare('PRAGMA table_info(ro)').all();
  const roIdCol = roCols.find((c) => c.name === 'id');
  const jurnalCols = conn.prepare('PRAGMA table_info(jurnal)').all();
  const jurnalColNames = new Set(jurnalCols.map((c) => c.name));
  const jurnalIdCol = jurnalCols.find((c) => c.name === 'id');
  const roIndexes = conn.prepare('PRAGMA index_list(ro)').all();
  const hasPoUniqueIdx = roIndexes.some((idx) => idx.unique && idx.name.includes('nomor_po_customer'));

  const extraJurnalCols = ['totalSj', 'totalVolumeX100', 'totalNominalBeli', 'totalNominalJual'].filter((col) =>
    jurnalColNames.has(col)
  );
  const needsJurnalRecapCol = !jurnalColNames.has('giRecap');
  const needsJurnalGiIdsNormalize =
    jurnalColNames.has('giRecap') &&
    Boolean(
      conn
        .prepare("SELECT 1 FROM jurnal WHERE statusLock = 'LOCKED' AND (giRecap IS NULL OR giRecap LIKE '%{%') LIMIT 1")
        .get()
    );

  const needsIdMigration = custIdCol && String(custIdCol.type).toUpperCase() === 'TEXT';
  const needsRoBigint = roIdCol && String(roIdCol.type).toUpperCase() !== 'BIGINT';
  const roSupplierCol = roCols.find((c) => c.name === 'supplierId');
  const needsRoNullableSupplier = Boolean(roSupplierCol && roSupplierCol.notnull === 1);
  const needsJurnalBigint = jurnalIdCol && String(jurnalIdCol.type).toUpperCase() !== 'BIGINT';
  const sjCols = conn.prepare('PRAGMA table_info(surat_jalan)').all();
  const needsSjNomorCol = !sjCols.some((c) => c.name === 'nomorSuratJalan');
  const docSeqMeta = conn.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='doc_sequence'").get();
  const needsDocSeqJenis = Boolean(
    docSeqMeta?.sql &&
    (!docSeqMeta.sql.includes("'RO'") ||
      !docSeqMeta.sql.includes("'SJ'") ||
      !docSeqMeta.sql.includes("'FIN'") ||
      !docSeqMeta.sql.includes("'JRN'"))
  );
  const needsDocNumberMigration = Boolean(
    conn.prepare("SELECT 1 FROM ro WHERE nomorRO NOT GLOB 'RO/BAS/[0-9][0-9][0-9][0-9]/[0-9][0-9]/[0-9][0-9][0-9]*' LIMIT 1").get() ||
    (!needsSjNomorCol && conn.prepare("SELECT 1 FROM surat_jalan WHERE nomorSuratJalan IS NULL OR nomorSuratJalan NOT GLOB 'SJ/BAS/[0-9][0-9][0-9][0-9]/[0-9][0-9]/[0-9][0-9][0-9]*' LIMIT 1").get()) ||
    (needsSjNomorCol && conn.prepare('SELECT 1 FROM surat_jalan LIMIT 1').get()) ||
    conn.prepare("SELECT 1 FROM bkk WHERE nomorBKK NOT GLOB 'CO/BAS/[0-9][0-9][0-9][0-9]/[0-9][0-9]/[0-9][0-9][0-9]*' LIMIT 1").get() ||
    conn.prepare("SELECT 1 FROM invoice WHERE nomorInvoice NOT GLOB 'INV/BAS/[0-9][0-9][0-9][0-9]/[0-9][0-9]/[0-9][0-9][0-9]*' LIMIT 1").get() ||
    conn.prepare("SELECT 1 FROM pph23_records WHERE noBuktiPotong IS NOT NULL AND noBuktiPotong NOT GLOB 'BUPOT-2[13]/BAS/[0-9][0-9][0-9][0-9]/[0-9][0-9]/[0-9][0-9][0-9]' LIMIT 1").get()
  );
  const userCols = conn.prepare('PRAGMA table_info(users)').all();
  const needsUserRejectionReason = !userCols.some((c) => c.name === 'rejectionReason');
  const bkkCols = conn.prepare('PRAGMA table_info(bkk)').all();
  const needsBkkSubDetail = !bkkCols.some((c) => c.name === 'subDetail');
  const bkkValidationColDefs = [
    { name: 'journalUploaded', ddl: 'INTEGER NOT NULL DEFAULT 0' },
    { name: 'journalUploadedAt', ddl: 'TEXT' },
    { name: 'journalUploadedBy', ddl: 'TEXT' },
    { name: 'journalCommandRef', ddl: 'TEXT' },
    { name: 'financeUploaded', ddl: 'INTEGER NOT NULL DEFAULT 0' },
    { name: 'financeUploadedAt', ddl: 'TEXT' },
    { name: 'financeUploadedBy', ddl: 'TEXT' },
    { name: 'financeCommandRef', ddl: 'TEXT' },
  ];
  const bkkFinanceSyncColDefs = [
    { name: 'journalBkkRef', ddl: 'VARCHAR(100)' },
    { name: 'financeSyncStatus', ddl: "VARCHAR(32) NOT NULL DEFAULT 'NONE'" },
    { name: 'financeRejectionReason', ddl: 'TEXT' },
    { name: 'financeRejectedBy', ddl: 'TEXT' },
    { name: 'financeRejectedAt', ddl: 'TEXT' },
  ];
  const missingBkkValidationCols = [...bkkValidationColDefs, ...bkkFinanceSyncColDefs].filter(
    (col) => !bkkCols.some((c) => c.name === col.name)
  );
  const bkkBookkeepingColDefs = [
    { name: 'rekeningSumberAtasNama', ddl: 'TEXT' },
    { name: 'nomorReferensiPembukuan', ddl: 'TEXT' },
    { name: 'tanggalPembukuanTahap1', ddl: 'TEXT' },
    { name: 'tanggalPembukuanTahap2', ddl: 'TEXT' },
    { name: 'financeApprovedBy', ddl: 'TEXT' },
    { name: 'financePaidDate', ddl: 'TEXT' },
    { name: 'bookkeepingStage1Done', ddl: 'INTEGER NOT NULL DEFAULT 0' },
    { name: 'bookkeepingStage1At', ddl: 'TEXT' },
    { name: 'bookkeepingStage1By', ddl: 'TEXT' },
    { name: 'bookkeepingStage1ById', ddl: 'TEXT' },
    { name: 'bookkeepingStage2Done', ddl: 'INTEGER NOT NULL DEFAULT 0' },
    { name: 'bookkeepingStage2At', ddl: 'TEXT' },
    { name: 'bookkeepingStage2By', ddl: 'TEXT' },
    { name: 'bookkeepingStage2ById', ddl: 'TEXT' },
  ];
  const missingBkkBookkeepingCols = bkkBookkeepingColDefs.filter(
    (col) => !bkkCols.some((c) => c.name === col.name)
  );
  const invoiceCols = conn.prepare('PRAGMA table_info(invoice)').all();
  const missingInvoiceValidationCols = bkkValidationColDefs.filter(
    (col) => !invoiceCols.some((c) => c.name === col.name)
  );
  const hasLegacyInvoicesTable = Boolean(
    conn.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='invoices'").get()
  );
  const sjInsTrg = conn.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_sj_before_insert'").get();
  const needsSjQuotaTriggerDrop = Boolean(sjInsTrg?.sql && sjInsTrg.sql.includes('quota already reached'));
  const bkkUpdTrg = conn.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_bkk_before_update'").get();
  const needsBkkSupplierTriggerUpdate = Boolean(
    bkkUpdTrg?.sql &&
    bkkUpdTrg.sql.includes('NEW.supplierId IS NOT OLD.supplierId') &&
    !bkkUpdTrg.sql.includes("OLD.status NOT IN ('PENDING', 'APPROVED')")
  );
  const sjIdCol = sjCols.find((c) => c.name === 'id');
  const sjRoIdCol = sjCols.find((c) => c.name === 'roId');
  const sjJurnalIdCol = sjCols.find((c) => c.name === 'jurnalId');
  const sjNotaCol = sjCols.find((c) => c.name === 'nomorNota');
  const needsSjUpgrade =
    (sjIdCol && String(sjIdCol.type).toUpperCase() !== 'BIGINT') ||
    (sjRoIdCol && String(sjRoIdCol.type).toUpperCase() !== 'BIGINT') ||
    (sjJurnalIdCol && String(sjJurnalIdCol.type).toUpperCase() !== 'BIGINT') ||
    (sjNotaCol && !String(sjNotaCol.type).toUpperCase().startsWith('VARCHAR'));

  if (!needsIdMigration && !needsRoBigint && !needsRoNullableSupplier && !needsJurnalBigint && !needsSjUpgrade && !needsSjNomorCol && !needsDocSeqJenis && !needsDocNumberMigration && hasPoUniqueIdx && !needsJurnalRecapCol && extraJurnalCols.length === 0 && !needsJurnalGiIdsNormalize && !needsUserRejectionReason && !needsBkkSubDetail && missingBkkValidationCols.length === 0 && missingBkkBookkeepingCols.length === 0 && missingInvoiceValidationCols.length === 0 && !hasLegacyInvoicesTable && !needsSjQuotaTriggerDrop && !needsBkkSupplierTriggerUpdate) return;

  conn.exec('PRAGMA foreign_keys = OFF;');
  conn.exec('BEGIN IMMEDIATE;');
  try {
    if (needsIdMigration) {
      const custRows = conn.prepare('SELECT * FROM customers ORDER BY rowid ASC').all();
      const custMap = new Map();
      let nextCustId = 1;
      const usedCustIds = new Set();
      for (const r of custRows) {
        const m = String(r.id).match(/^cust-(\d+)$/);
        let num = m ? Number(m[1]) : nextCustId;
        while (usedCustIds.has(num)) num += 1;
        usedCustIds.add(num);
        if (num >= nextCustId) nextCustId = num + 1;
        custMap.set(String(r.id), num);
      }

      const supRows = conn.prepare('SELECT * FROM suppliers ORDER BY rowid ASC').all();
      const supMap = new Map();
      let nextSupId = 1;
      const usedSupIds = new Set();
      for (const r of supRows) {
        const m = String(r.id).match(/^sup-(\d+)$/);
        let num = m ? Number(m[1]) : nextSupId;
        while (usedSupIds.has(num)) num += 1;
        usedSupIds.add(num);
        if (num >= nextSupId) nextSupId = num + 1;
        supMap.set(String(r.id), num);
      }

      conn.exec(`
        CREATE TABLE customers_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          alias TEXT,
          badanUsaha TEXT,
          alamat TEXT,
          npwp TEXT,
          telepon TEXT,
          kodePrefix TEXT,
          aktif INTEGER DEFAULT 1
        );
      `);
      const insC = conn.prepare('INSERT INTO customers_new (id, name, alias, badanUsaha, alamat, npwp, telepon, kodePrefix, aktif) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const r of custRows) {
        insC.run(custMap.get(String(r.id)), r.name, r.alias, r.badanUsaha, r.alamat, r.npwp, r.telepon, r.kodePrefix, r.aktif);
      }
      conn.exec('DROP TABLE customers; ALTER TABLE customers_new RENAME TO customers;');

      conn.exec(`
        CREATE TABLE suppliers_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          idProgram TEXT,
          penerima TEXT,
          telepon TEXT,
          pkp INTEGER DEFAULT 1,
          bank TEXT,
          noRekening TEXT,
          rekeningAtasNama TEXT,
          aktif INTEGER DEFAULT 1
        );
      `);
      const insS = conn.prepare('INSERT INTO suppliers_new (id, name, idProgram, penerima, telepon, pkp, bank, noRekening, rekeningAtasNama, aktif) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const r of supRows) {
        insS.run(supMap.get(String(r.id)), r.name, r.idProgram, r.penerima, r.telepon, r.pkp, r.bank, r.noRekening, r.rekeningAtasNama, r.aktif);
      }
      conn.exec('DROP TABLE suppliers; ALTER TABLE suppliers_new RENAME TO suppliers;');

      const smRows = conn.prepare('SELECT * FROM supplier_materials').all();
      const updSm = conn.prepare('UPDATE supplier_materials SET supplierId = ? WHERE id = ?');
      for (const r of smRows) {
        if (supMap.has(String(r.supplierId))) updSm.run(supMap.get(String(r.supplierId)), r.id);
      }

      const baRows = conn.prepare('SELECT * FROM bank_accounts WHERE supplierId IS NOT NULL').all();
      const updBa = conn.prepare('UPDATE bank_accounts SET supplierId = ? WHERE id = ?');
      for (const r of baRows) {
        if (supMap.has(String(r.supplierId))) updBa.run(supMap.get(String(r.supplierId)), r.id);
      }

      const roTrg = conn.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_ro_before_update'").get();
      if (roTrg) conn.exec('DROP TRIGGER IF EXISTS trg_ro_before_update;');
      const roRows = conn.prepare('SELECT id, customerId, supplierId FROM ro').all();
      const updRo = conn.prepare('UPDATE ro SET customerId = ?, supplierId = ? WHERE id = ?');
      for (const r of roRows) {
        const cId = custMap.has(String(r.customerId)) ? custMap.get(String(r.customerId)) : r.customerId;
        const sId = supMap.has(String(r.supplierId)) ? supMap.get(String(r.supplierId)) : r.supplierId;
        updRo.run(cId, sId, r.id);
      }
      if (roTrg?.sql) conn.exec(roTrg.sql);

      const bkkRows = conn.prepare('SELECT id, supplierId FROM bkk').all();
      const updBkk = conn.prepare('UPDATE bkk SET supplierId = ? WHERE id = ?');
      for (const r of bkkRows) {
        if (supMap.has(String(r.supplierId))) updBkk.run(supMap.get(String(r.supplierId)), r.id);
      }

      const invRows = conn.prepare('SELECT id, customerId FROM invoice').all();
      const updInv = conn.prepare('UPDATE invoice SET customerId = ? WHERE id = ?');
      for (const r of invRows) {
        if (custMap.has(String(r.customerId))) updInv.run(custMap.get(String(r.customerId)), r.id);
      }

      const pphRows = conn.prepare('SELECT id, vendorId FROM pph23_records WHERE vendorId IS NOT NULL').all();
      const updPph = conn.prepare('UPDATE pph23_records SET vendorId = ? WHERE id = ?');
      for (const r of pphRows) {
        if (supMap.has(String(r.vendorId))) updPph.run(supMap.get(String(r.vendorId)), r.id);
      }
    }

    const allTriggers = (needsRoBigint || needsJurnalBigint || needsSjUpgrade || needsDocNumberMigration)
      ? conn.prepare("SELECT name, sql FROM sqlite_master WHERE type='trigger' AND sql IS NOT NULL").all()
      : [];
    if (needsSjNomorCol) {
      conn.exec('ALTER TABLE surat_jalan ADD COLUMN nomorSuratJalan VARCHAR(100);');
    }
    conn.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_sj_nomor_surat_jalan ON surat_jalan(nomorSuratJalan);');
    if (needsSjUpgrade) {
      const sjIndexesMeta = conn.prepare("SELECT sql FROM sqlite_master WHERE tbl_name='surat_jalan' AND type='index' AND sql IS NOT NULL").all();
      conn.exec(`
        CREATE TABLE surat_jalan_new (
          id               BIGINT       PRIMARY KEY,
          nomorSuratJalan  VARCHAR(100) UNIQUE,
          nomorNota        VARCHAR(100) CHECK (nomorNota IS NULL OR length(trim(nomorNota)) > 0),
          roId             BIGINT       NOT NULL REFERENCES ro(id) ON DELETE RESTRICT,
          roMaterialId     INTEGER      NOT NULL REFERENCES ro_material(id) ON DELETE RESTRICT,
          jurnalId         BIGINT       NOT NULL REFERENCES jurnal(id) ON DELETE RESTRICT,
          tanggalGi        TEXT         NOT NULL,
          tanggalDibuat    TEXT         NOT NULL,
          armadaId         TEXT         REFERENCES armada(id) ON DELETE RESTRICT,
          nopol            TEXT         NOT NULL,
          driver           TEXT,
          panjangCm        REAL,
          lebarCm          REAL,
          tinggiCm         REAL,
          koreksiTinggiCm  REAL,
          volumeX100       INTEGER      NOT NULL CHECK (volumeX100 > 0),
          status           TEXT         NOT NULL DEFAULT 'SEMENTARA' CHECK (status IN ('SEMENTARA','RESMI','DIBATALKAN')),
          createdById      INTEGER      REFERENCES users(id) ON DELETE RESTRICT,
          createdBy        TEXT         NOT NULL,
          cancelledBy      TEXT,
          cancelledAt      TEXT,
          cancelReason     TEXT
        );
        INSERT INTO surat_jalan_new SELECT * FROM surat_jalan;
        DROP TABLE surat_jalan;
        ALTER TABLE surat_jalan_new RENAME TO surat_jalan;
      `);
      for (const m of sjIndexesMeta) {
        if (m.sql) conn.exec(m.sql);
      }
    }

    for (const t of allTriggers) {
      conn.exec(`DROP TRIGGER IF EXISTS "${t.name}";`);
    }

    if (needsDocSeqJenis) {
      const seqRows = conn.prepare('SELECT jenis, periode, lastNumber FROM doc_sequence').all();
      conn.exec(`
        CREATE TABLE doc_sequence_new (
          jenis       TEXT    NOT NULL CHECK (jenis IN ('RO','SJ','CO','INV','BP21','BP23','FIN','JRN')),
          periode     TEXT    NOT NULL CHECK (length(periode) = 7),
          lastNumber  INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY (jenis, periode)
        );
      `);
      const insSeq = conn.prepare('INSERT INTO doc_sequence_new (jenis, periode, lastNumber) VALUES (?, ?, ?)');
      for (const s of seqRows) {
        insSeq.run(s.jenis, s.periode, s.lastNumber);
      }
      conn.exec('DROP TABLE doc_sequence; ALTER TABLE doc_sequence_new RENAME TO doc_sequence;');
    }

    if (needsDocNumberMigration) {
      const upsertSeq = conn.prepare(`
        INSERT INTO doc_sequence (jenis, periode, lastNumber)
        VALUES (?, ?, ?)
        ON CONFLICT (jenis, periode) DO UPDATE SET lastNumber = excluded.lastNumber
      `);
      const getPeriode = (dateStr) => {
        const s = String(dateStr || '').trim();
        if (/^\d{4}-\d{2}/.test(s)) return s.slice(0, 7);
        return getWibDate().slice(0, 7);
      };
      const migrateSeries = (rows, dateCol, jenisCode, docPrefix, tableName, targetCol) => {
        const counters = new Map();
        const upd = conn.prepare(`UPDATE "${tableName}" SET "${targetCol}" = ? WHERE id = ?`);
        for (const r of rows) {
          const per = getPeriode(r[dateCol]);
          const [yyyy, mm] = per.split('-');
          const next = (counters.get(per) || 0) + 1;
          counters.set(per, next);
          const formatted = `${docPrefix}/BAS/${yyyy}/${mm}/${String(next).padStart(3, '0')}`;
          upd.run(formatted, r.id);
        }
        for (const [per, maxVal] of counters.entries()) {
          upsertSeq.run(jenisCode, per, maxVal);
        }
      };

      migrateSeries(
        conn.prepare('SELECT id, tanggalRO FROM ro ORDER BY tanggalRO ASC, id ASC').all(),
        'tanggalRO', 'RO', 'RO', 'ro', 'nomorRO'
      );
      migrateSeries(
        conn.prepare('SELECT id, tanggalGi FROM surat_jalan ORDER BY tanggalGi ASC, id ASC').all(),
        'tanggalGi', 'SJ', 'SJ', 'surat_jalan', 'nomorSuratJalan'
      );
      migrateSeries(
        conn.prepare('SELECT id, tanggal FROM bkk ORDER BY tanggal ASC, id ASC').all(),
        'tanggal', 'CO', 'CO', 'bkk', 'nomorBKK'
      );
      migrateSeries(
        conn.prepare('SELECT id, tanggal FROM invoice ORDER BY tanggal ASC, id ASC').all(),
        'tanggal', 'INV', 'INV', 'invoice', 'nomorInvoice'
      );

      const pph23Cols = conn.prepare('PRAGMA table_info(pph23_records)').all().map((c) => c.name);
      if (pph23Cols.includes('periode') && pph23Cols.includes('jenisPajak')) {
        const bp21Rows = conn.prepare("SELECT id, periode FROM pph23_records WHERE noBuktiPotong IS NOT NULL AND jenisPajak = 'PPH_21' ORDER BY periode ASC, id ASC").all();
        const bp23Rows = conn.prepare("SELECT id, periode FROM pph23_records WHERE noBuktiPotong IS NOT NULL AND jenisPajak != 'PPH_21' ORDER BY periode ASC, id ASC").all();
        migrateSeries(bp21Rows, 'periode', 'BP21', 'BUPOT-21', 'pph23_records', 'noBuktiPotong');
        migrateSeries(bp23Rows, 'periode', 'BP23', 'BUPOT-23', 'pph23_records', 'noBuktiPotong');
      } else {
        const pph21Cols = conn.prepare('PRAGMA table_info(pph21_records)').all().map((c) => c.name);
        if (pph21Cols.includes('tanggal')) {
          const bp21Rows = conn.prepare('SELECT id, tanggal FROM pph21_records WHERE noBuktiPotong IS NOT NULL ORDER BY tanggal ASC, id ASC').all();
          migrateSeries(bp21Rows, 'tanggal', 'BP21', 'BUPOT-21', 'pph21_records', 'noBuktiPotong');
        }
        if (pph23Cols.includes('tanggal')) {
          const bp23Rows = conn.prepare('SELECT id, tanggal FROM pph23_records WHERE noBuktiPotong IS NOT NULL ORDER BY tanggal ASC, id ASC').all();
          migrateSeries(bp23Rows, 'tanggal', 'BP23', 'BUPOT-23', 'pph23_records', 'noBuktiPotong');
        }
      }
    }

    if (needsRoBigint || needsRoNullableSupplier) {
      const roIndexesMeta = conn.prepare("SELECT sql FROM sqlite_master WHERE tbl_name='ro' AND type='index' AND sql IS NOT NULL").all();
      const allTriggersMeta = conn.prepare("SELECT name, sql FROM sqlite_master WHERE type='trigger' AND sql IS NOT NULL").all();
      for (const trg of allTriggersMeta) {
        conn.exec(`DROP TRIGGER IF EXISTS "${trg.name}";`);
      }
      conn.exec(`
        CREATE TABLE ro_new (
          id                  BIGINT       PRIMARY KEY,
          nomorRO             VARCHAR(100) NOT NULL UNIQUE,
          nomorPoCustomer     VARCHAR(100) UNIQUE,
          customerId          INT          NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
          supplierId          INT          REFERENCES suppliers(id) ON DELETE RESTRICT,
          tanggalRO           TEXT         NOT NULL,
          tanggalMulaiKontrak TEXT         NOT NULL,
          jenisRO             TEXT         NOT NULL CHECK (jenisRO IN ('JASA_ANGKUT_MATERIAL','MATERIAL_SAJA','JASA_ANGKUT_SAJA')),
          bentukMuatan        TEXT         NOT NULL DEFAULT 'CURAH' CHECK (bentukMuatan IN ('CURAH','BORONG')),
          "top"               TEXT,
          mataUang            TEXT,
          jenisWajibPajak     TEXT,
          status              TEXT         NOT NULL DEFAULT 'MENUNGGU_APPROVAL' CHECK (status IN ('MENUNGGU_APPROVAL','APPROVED','REJECTED','SELESAI')),
          createdById         INTEGER      REFERENCES users(id) ON DELETE RESTRICT,
          createdBy           TEXT         NOT NULL,
          createdAt           TEXT         NOT NULL,
          approvedBy          TEXT,
          approvedAt          TEXT,
          rejectionReason     TEXT,
          selesaiAt           TEXT
        );
        INSERT INTO ro_new SELECT * FROM ro;
        DROP TABLE ro;
        ALTER TABLE ro_new RENAME TO ro;
      `);
      for (const m of roIndexesMeta) {
        if (m.sql) conn.exec(m.sql);
      }
      for (const trg of allTriggersMeta) {
        if (trg.sql) conn.exec(trg.sql);
      }
    }

    if (needsJurnalBigint) {
      const jIndexesMeta = conn.prepare("SELECT sql FROM sqlite_master WHERE tbl_name='jurnal' AND type='index' AND sql IS NOT NULL").all();
      conn.exec(`
        CREATE TABLE jurnal_new (
          id          BIGINT  PRIMARY KEY,
          roId        BIGINT  NOT NULL REFERENCES ro(id) ON DELETE RESTRICT,
          tanggal     TEXT    NOT NULL,
          statusLock  TEXT    NOT NULL DEFAULT 'OPEN' CHECK (statusLock IN ('OPEN','LOCKED')),
          lockedBy    TEXT,
          lockedAt    TEXT,
          lockMode    TEXT    CHECK (lockMode IS NULL OR lockMode IN ('MANUAL','OTOMATIS')),
          createdAt   TEXT    NOT NULL,
          updatedAt   TEXT    NOT NULL,
          UNIQUE (roId, tanggal),
          CHECK (statusLock = 'OPEN' OR lockedAt IS NOT NULL)
        );
        INSERT INTO jurnal_new SELECT * FROM jurnal;
        DROP TABLE jurnal;
        ALTER TABLE jurnal_new RENAME TO jurnal;
      `);
      for (const m of jIndexesMeta) {
        if (m.sql) conn.exec(m.sql);
      }
    }

    if (needsSjUpgrade) {
      const sjIndexesMeta = conn.prepare("SELECT sql FROM sqlite_master WHERE tbl_name='surat_jalan' AND type='index' AND sql IS NOT NULL").all();
      conn.exec(`
        CREATE TABLE surat_jalan_new (
          id               BIGINT       PRIMARY KEY,
          nomorSuratJalan  VARCHAR(100) UNIQUE,
          nomorNota        VARCHAR(100) CHECK (nomorNota IS NULL OR length(trim(nomorNota)) > 0),
          roId             BIGINT       NOT NULL REFERENCES ro(id) ON DELETE RESTRICT,
          roMaterialId     INTEGER      NOT NULL REFERENCES ro_material(id) ON DELETE RESTRICT,
          jurnalId         BIGINT       NOT NULL REFERENCES jurnal(id) ON DELETE RESTRICT,
          tanggalGi        TEXT         NOT NULL,
          tanggalDibuat    TEXT         NOT NULL,
          armadaId         TEXT         REFERENCES armada(id) ON DELETE RESTRICT,
          nopol            TEXT         NOT NULL,
          driver           TEXT,
          panjangCm        REAL,
          lebarCm          REAL,
          tinggiCm         REAL,
          koreksiTinggiCm  REAL,
          volumeX100       INTEGER      NOT NULL CHECK (volumeX100 > 0),
          status           TEXT         NOT NULL DEFAULT 'SEMENTARA' CHECK (status IN ('SEMENTARA','RESMI','DIBATALKAN')),
          createdById      INTEGER      REFERENCES users(id) ON DELETE RESTRICT,
          createdBy        TEXT         NOT NULL,
          cancelledBy      TEXT,
          cancelledAt      TEXT,
          cancelReason     TEXT
        );
        INSERT INTO surat_jalan_new SELECT * FROM surat_jalan;
        DROP TABLE surat_jalan;
        ALTER TABLE surat_jalan_new RENAME TO surat_jalan;
      `);
      for (const m of sjIndexesMeta) {
        if (m.sql) conn.exec(m.sql);
      }
    }

    for (const t of allTriggers) {
      if (t.sql) conn.exec(t.sql);
    }

    if (!hasPoUniqueIdx) {
      conn.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_ro_nomor_po_customer ON ro(nomorPoCustomer);');
    }

    if (needsJurnalRecapCol) {
      conn.exec('ALTER TABLE jurnal ADD COLUMN giRecap TEXT;');
    }
    if (needsUserRejectionReason) {
      conn.exec('ALTER TABLE users ADD COLUMN rejectionReason TEXT;');
    }
    if (needsBkkSubDetail) {
      conn.exec('ALTER TABLE bkk ADD COLUMN subDetail TEXT;');
    }
    for (const col of missingBkkValidationCols) {
      conn.exec(`ALTER TABLE bkk ADD COLUMN ${col.name} ${col.ddl};`);
    }
    for (const col of missingBkkBookkeepingCols) {
      conn.exec(`ALTER TABLE bkk ADD COLUMN ${col.name} ${col.ddl};`);
    }
    for (const col of missingInvoiceValidationCols) {
      conn.exec(`ALTER TABLE invoice ADD COLUMN ${col.name} ${col.ddl};`);
    }
    if (hasLegacyInvoicesTable) {
      conn.exec('DROP TABLE IF EXISTS invoices;');
    }
    if (needsSjQuotaTriggerDrop) {
      conn.exec('DROP TRIGGER IF EXISTS trg_sj_before_insert;');
      conn.exec(`
        CREATE TRIGGER trg_sj_before_insert BEFORE INSERT ON surat_jalan
        BEGIN
          SELECT RAISE(ABORT,'GI must start as SEMENTARA') WHERE NEW.status <> 'SEMENTARA';
          SELECT RAISE(ABORT,'RO is not APPROVED') WHERE (SELECT status FROM ro WHERE id = NEW.roId) <> 'APPROVED';
          SELECT RAISE(ABORT,'GI date is before contract start') WHERE NEW.tanggalGi < (SELECT tanggalMulaiKontrak FROM ro WHERE id = NEW.roId);
          SELECT RAISE(ABORT,'jurnal is not OPEN') WHERE (SELECT statusLock FROM jurnal WHERE id = NEW.jurnalId) <> 'OPEN';
          SELECT RAISE(ABORT,'GI date does not match jurnal date') WHERE NEW.tanggalGi <> (SELECT tanggal FROM jurnal WHERE id = NEW.jurnalId);
          SELECT RAISE(ABORT,'RO mismatch between GI, jurnal and item')
            WHERE NEW.roId <> (SELECT roId FROM jurnal WHERE id = NEW.jurnalId)
               OR NEW.roId <> (SELECT roId FROM ro_material WHERE id = NEW.roMaterialId);
          SELECT RAISE(ABORT,'GI must target root material item, not paired jasa angkut')
            WHERE (SELECT parentRoMaterialId FROM ro_material WHERE id = NEW.roMaterialId) IS NOT NULL;
        END;
      `);
    }
    if (needsBkkSupplierTriggerUpdate) {
      conn.exec('DROP TRIGGER IF EXISTS trg_bkk_before_update;');
      conn.exec(`
        CREATE TRIGGER trg_bkk_before_update BEFORE UPDATE ON bkk
        BEGIN
          SELECT RAISE(ABORT,'BKK content is immutable')
            WHERE NEW.nomorBKK IS NOT OLD.nomorBKK OR NEW.roId IS NOT OLD.roId
               OR NEW.totalBruto IS NOT OLD.totalBruto OR NEW.totalPotonganPph IS NOT OLD.totalPotonganPph
               OR NEW.totalNetto IS NOT OLD.totalNetto OR NEW.tanggal IS NOT OLD.tanggal
               OR NEW.createdById IS NOT OLD.createdById
               OR (
                 OLD.status NOT IN ('PENDING', 'APPROVED')
                 AND (
                   NEW.supplierId IS NOT OLD.supplierId OR NEW.bank IS NOT OLD.bank
                   OR NEW.noRekening IS NOT OLD.noRekening OR NEW.rekeningAtasNama IS NOT OLD.rekeningAtasNama
                   OR NEW.penerima IS NOT OLD.penerima
                 )
               );
          SELECT RAISE(ABORT,'BKK status is final') WHERE OLD.status <> 'PENDING' AND NEW.status IS NOT OLD.status;
          SELECT RAISE(ABORT,'rejection reason is required')
            WHERE NEW.status = 'DITOLAK' AND (NEW.rejectionReason IS NULL OR trim(NEW.rejectionReason) = '');
          SELECT RAISE(ABORT,'approvedBy and tanggalLunas are required')
            WHERE NEW.status = 'APPROVED' AND (NEW.approvedBy IS NULL OR NEW.tanggalLunas IS NULL);
        END;
      `);
    }

    for (const col of extraJurnalCols) {
      conn.exec(`ALTER TABLE jurnal DROP COLUMN "${col}";`);
    }

    if (needsJurnalRecapCol || needsJurnalGiIdsNormalize) {
      const lockedRows = conn.prepare("SELECT id, giRecap FROM jurnal WHERE statusLock = 'LOCKED'").all();
      for (const jr of lockedRows) {
        const giIds = conn
          .prepare("SELECT id FROM surat_jalan WHERE jurnalId = ? AND status = 'RESMI' ORDER BY id ASC")
          .all(jr.id)
          .map((s) => s.id);
        conn.prepare('UPDATE jurnal SET giRecap = ? WHERE id = ?').run(JSON.stringify(giIds), jr.id);
      }
    }

    conn.exec('COMMIT;');
  } catch (err) {
    try { conn.exec('ROLLBACK;'); } catch { }
    throw err;
  } finally {
    conn.exec('PRAGMA foreign_keys = ON;');
  }
}

function ensureUsersIntegerId(conn) {
  const cols = conn.prepare('PRAGMA table_info(users)').all();
  const idCol = cols.find((c) => c.name === 'id');
  if (!idCol || String(idCol.type).toUpperCase() === 'INTEGER') return;

  const users = conn
    .prepare("SELECT * FROM users ORDER BY CASE WHEN id = 'usr-1' THEN 0 ELSE 1 END, created_at ASC")
    .all();

  const idMap = new Map();
  let nextId = 1;
  for (const u of users) {
    idMap.set(u.id, nextId++);
  }

  conn.exec('PRAGMA foreign_keys = OFF;');
  conn.exec('BEGIN IMMEDIATE;');
  try {
    const triggers = conn
      .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND tbl_name IN ('bkk', 'invoice', 'surat_jalan', 'ro')")
      .all();
    for (const trg of triggers) {
      conn.exec(`DROP TRIGGER IF EXISTS "${trg.name}";`);
    }

    conn.exec(`
      CREATE TABLE users_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        role TEXT NOT NULL,
        roleLabel TEXT,
        branch TEXT,
        phone TEXT,
        aktif INTEGER DEFAULT 1,
        created_at TEXT,
        birth_date TEXT,
        gender TEXT,
        reset_token TEXT,
        reset_token_expires INTEGER,
        avatar TEXT,
        status TEXT NOT NULL DEFAULT 'PENDING',
        approvedBy TEXT,
        approvedAt TEXT,
        rejectionReason TEXT
      );
    `);

    const insertStmt = conn.prepare(`
      INSERT INTO users_new (
        id, name, email, password, role, roleLabel, branch, phone, aktif, created_at,
        birth_date, gender, reset_token, reset_token_expires, avatar, status, approvedBy, approvedAt, rejectionReason
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const u of users) {
      insertStmt.run(
        idMap.get(u.id),
        u.name,
        u.email,
        u.password,
        u.role,
        u.roleLabel,
        u.branch,
        u.phone,
        u.aktif,
        u.created_at,
        u.birth_date,
        u.gender,
        u.reset_token,
        u.reset_token_expires,
        u.avatar,
        u.status,
        u.approvedBy,
        u.approvedAt,
        u.rejectionReason
      );
    }

    conn.exec('DROP TABLE users;');
    conn.exec('ALTER TABLE users_new RENAME TO users;');

    for (const table of ['surat_jalan', 'bkk', 'invoice', 'ro']) {
      const updateStmt = conn.prepare(`UPDATE ${table} SET createdById = ? WHERE createdById = ?`);
      for (const [oldId, newId] of idMap.entries()) {
        updateStmt.run(newId, oldId);
      }
    }

    for (const trg of triggers) {
      if (trg.sql) conn.exec(trg.sql);
    }

    conn.exec('COMMIT;');
  } catch (err) {
    try { conn.exec('ROLLBACK;'); } catch { }
    throw err;
  } finally {
    conn.exec('PRAGMA foreign_keys = ON;');
  }
}

let cachedDefaultDb = null;
let cachedDefaultPath = null;

export function getDb() {
  const currentPath = getConfiguredDbPath();
  if (!cachedDefaultDb || cachedDefaultPath !== currentPath) {
    if (cachedDefaultDb) {
      try { cachedDefaultDb.close(); } catch { }
    }
    cachedDefaultDb = openDatabase(currentPath);
    cachedDefaultPath = currentPath;
  }
  return cachedDefaultDb;
}

export function getDbPath() {
  return getConfiguredDbPath();
}

export function ensureUploadDirs() {
  fs.mkdirSync(bkkUploadsDir, { recursive: true });
  fs.mkdirSync(invoiceUploadsDir, { recursive: true });
} 
