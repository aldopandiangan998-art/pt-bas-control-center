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
      idProgram VARCHAR(100),
      penerima TEXT,
      telepon TEXT,
      pkp INTEGER DEFAULT 1,
      bank TEXT,
      noRekening TEXT,
      rekeningAtasNama TEXT,
      aktif INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS materials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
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
      materialId INTEGER
    );

    CREATE TABLE IF NOT EXISTS supplier_materials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      supplierId INTEGER NOT NULL,
      materialId INTEGER NOT NULL,
      hargaBeliDefault REAL DEFAULT 0,
      aktif INTEGER DEFAULT 1,
      created_at TEXT,
      UNIQUE(supplierId, materialId)
    );

    CREATE TABLE IF NOT EXISTS armada (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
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
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      namaBank TEXT NOT NULL,
      namaAlias TEXT,
      kodeSwift TEXT,
      kodeBank TEXT,
      aktif INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS bank_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bank TEXT NOT NULL,
      jenisRekening TEXT,
      nomorRekening TEXT NOT NULL,
      rekeningAtasNama TEXT NOT NULL,
      namaAlias TEXT,
      supplierId INTEGER,
      aktif INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS currencies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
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
  insertUser.run(
    3,
    'Developer',
    'developer@ptbas.co.id',
    hashPassword('dev123'),
    'DEVELOPER',
    'Developer',
    'Hub Gresik',
    '-',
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
    [1, 'BASE COURSE', 'Padat', 2.65, 'm3', 40000, 50000, '110-90', '112-10', '410-10', 1, 'MATERIAL', null],
    [2, 'BATU BOULDER', 'Padat', 2.65, 'm3', 32580, 45800, '110-91', '112-10', '410-10', 1, 'MATERIAL', null],
    [3, 'JASA ANGKUT', 'Jasa', 2.0, 'm3', 20408, 20408, '510-10', '112-10', '410-20', 1, 'JASA_ANGKUT', 8],
    [4, 'LIMESTONE', 'Padat', 2.65, 'm3', 38991, 42857, '110-92', '112-10', '410-10', 1, 'MATERIAL', null],
    [5, 'PARAS', 'Curah', 2.0, 'm3', 41000, 45000, '110-93', '112-10', '410-10', 1, 'MATERIAL', null],
    [6, 'PASIR', 'Curah', 2.0, 'm3', 40000, 50000, '110-94', '112-10', '410-10', 1, 'MATERIAL', null],
    [7, 'PAVING STONE', 'Padat', 2.65, 'm3', 71000, 76000, '110-95', '112-10', '410-10', 0, 'MATERIAL', null],
    [8, 'SIRTU', 'Curah', 2.0, 'm3', 50765, 67233, '110-96', '112-10', '410-10', 1, 'MATERIAL', null],
    [9, 'SIRTU AYAK', 'Curah', 2.0, 'm3', 25000, 37000, '110-97', '112-10', '410-10', 1, 'MATERIAL', null],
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
    INSERT INTO supplier_materials (supplierId, materialId, hargaBeliDefault, aktif, created_at)
    VALUES (?, ?, ?, 1, ?)
  `);
  for (const sup of sups) {
    for (const mat of mats.filter((x) => x[10] === 1)) {
      insertSm.run(sup[0], mat[0], mat[5], now);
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
  insertArmada.run(1, '21606', 650, 250, 200, 'Hino Ranger 500', 'VIN-882109', 'J08E-882', 2022);
  insertArmada.run(2, 'A9041ZN', 788, 250, 210, 'Mitsubishi Fuso Fighter', 'VIN-772910', '6M60-771', 2021);
  insertArmada.run(6, 'W 9821 UB', 650, 250, 200, 'Hino Ranger 500', 'VIN-990123', 'J08E-991', 2023);

  const insertBank = db.prepare(`
    INSERT INTO banks (id, namaBank, namaAlias, kodeSwift, kodeBank, aktif)
    VALUES (?, ?, ?, ?, ?, 1)
  `);
  insertBank.run(1, 'Bank Central Asia', 'BCA', 'CENAIDJA', '014');
  insertBank.run(2, 'Bank Mandiri', 'Mandiri', 'BMRIIDJA', '008');

  const insertAcc = db.prepare(`
    INSERT INTO bank_accounts (id, bank, jenisRekening, nomorRekening, rekeningAtasNama, namaAlias, supplierId, aktif)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1)
  `);
  insertAcc.run(1, 'BCA', 'Giro Bisnis', '0188920199', 'PT Bintang Andalan Semesta', 'BCA Operasional Gresik', null);
  insertAcc.run(2, 'Bank Mandiri', 'Giro Utama', '1420019283741', 'PT Bintang Andalan Semesta', 'Mandiri Penerimaan Proyek', null);

  const insertCurr = db.prepare(`
    INSERT INTO currencies (id, code, isoCode, name, englishName, symbol, country, pemisahRibuan, pemisahDesimal, formatSample, presisi, formatPresisi, pajak, isBase, deskripsi, lingkupModul, aktif)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  insertCurr.run(1, 'IDR', '360', 'Rupiah Indonesia', 'Indonesian Rupiah', 'Rp', 'Indonesia', 'Titik (.)', 'Koma (,)', 'Rp 18.712.800,00', '2 Digit Koma', '24,50 m3', 'PPN 11%', 1, 'Mata uang basis PT BAS.', JSON.stringify(['Buku Besar (GL)', 'BKK', 'Invoice', 'RO']));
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
    ensureAllIntegerIds(conn);
    ensureEnglishDocNumbering(conn);
    ensureSupplierIdProgramVarchar(conn);
  }

  ensurePerGiBkkInvoiceColumns(conn);
  ensureBkkFinanceRequestsTable(conn);
  ensureBkkAdjustmentsSchema(conn);
  ensureInvoiceExtraColumns(conn);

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
      (!docSeqMeta.sql.includes("'GI'") && !docSeqMeta.sql.includes("'SJ'")) ||
      !docSeqMeta.sql.includes("'FIN'") ||
      !docSeqMeta.sql.includes("'JRN'"))
  );
  const needsDocNumberMigration = Boolean(
    conn.prepare("SELECT 1 FROM ro WHERE nomorRO NOT GLOB 'RO/BAS/[0-9][0-9][0-9][0-9]/[0-9][0-9]/[0-9][0-9][0-9]*' LIMIT 1").get() ||
    (!needsSjNomorCol && conn.prepare("SELECT 1 FROM surat_jalan WHERE nomorSuratJalan IS NULL OR (nomorSuratJalan NOT GLOB 'GI/BAS/[0-9][0-9][0-9][0-9]/[0-9][0-9]/[0-9][0-9][0-9]*' AND nomorSuratJalan NOT GLOB 'SJ/BAS/[0-9][0-9][0-9][0-9]/[0-9][0-9]/[0-9][0-9][0-9]*') LIMIT 1").get()) ||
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
    { name: 'bookkeepingStage1ById', ddl: 'INTEGER' },
    { name: 'bookkeepingStage2Done', ddl: 'INTEGER NOT NULL DEFAULT 0' },
    { name: 'bookkeepingStage2At', ddl: 'TEXT' },
    { name: 'bookkeepingStage2By', ddl: 'TEXT' },
    { name: 'bookkeepingStage2ById', ddl: 'INTEGER' },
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
          idProgram VARCHAR(100),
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
          jenis       TEXT    NOT NULL CHECK (jenis IN ('RO','GI','SJ','CO','INV','BP21','BP23','FIN','JRN')),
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
        if (rows.length === 0) return;
        conn.prepare(`UPDATE "${tableName}" SET "${targetCol}" = '__MIG__' || id`).run();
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
        'tanggalGi', 'GI', 'GI', 'surat_jalan', 'nomorSuratJalan'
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
          armadaId         INTEGER      REFERENCES armada(id) ON DELETE RESTRICT,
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
        INSERT INTO surat_jalan_new (
          id, nomorSuratJalan, nomorNota, roId, roMaterialId, jurnalId, tanggalGi, tanggalDibuat,
          armadaId, nopol, driver, panjangCm, lebarCm, tinggiCm, koreksiTinggiCm,
          volumeX100, status, createdById, createdBy, cancelledBy, cancelledAt, cancelReason
        )
        SELECT
          id, nomorSuratJalan, nomorNota, roId, roMaterialId, jurnalId, tanggalGi, tanggalDibuat,
          armadaId, nopol, driver, panjangCm, lebarCm, tinggiCm, koreksiTinggiCm,
          volumeX100, status, createdById, createdBy, cancelledBy, cancelledAt, cancelReason
        FROM surat_jalan;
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

function parseNumericOrNull(val) {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number' && Number.isFinite(val)) return Math.trunc(val);
  const str = String(val).trim();
  if (!str) return null;
  if (/^\d+(\.0+)?$/.test(str)) return Math.trunc(Number(str));
  return null;
}

function buildPrefixedIdMap(rows, regex, { fixedOrder = null } = {}) {
  const map = new Map();
  const used = new Set();
  let nextId = 1;

  const allocNext = () => {
    while (used.has(nextId)) nextId += 1;
    used.add(nextId);
    return nextId++;
  };

  if (fixedOrder) {
    for (const r of rows) {
      const key = String(r.id);
      if (fixedOrder.has(key)) {
        const assigned = fixedOrder.get(key);
        if (!used.has(assigned)) {
          used.add(assigned);
          map.set(key, assigned);
        }
      }
    }
  }

  // First pass: keep existing numeric IDs or trailing numbers from prefixed IDs
  for (const r of rows) {
    const key = String(r.id);
    if (map.has(key)) continue;
    const direct = parseNumericOrNull(r.id);
    if (direct !== null && direct > 0 && !used.has(direct)) {
      used.add(direct);
      map.set(key, direct);
      continue;
    }
    const m = regex ? key.match(regex) : null;
    if (m) {
      const num = Math.trunc(Number(m[1]));
      if (num > 0 && !used.has(num)) {
        used.add(num);
        map.set(key, num);
      }
    }
  }

  // Second pass: assign sequential IDs to anything remaining
  for (const r of rows) {
    const key = String(r.id);
    if (!map.has(key)) {
      map.set(key, allocNext());
    }
  }

  return map;
}

function resolveUserIdValue(val, validUserIds) {
  if (val === null || val === undefined || val === '') return null;
  const direct = parseNumericOrNull(val);
  if (direct !== null) {
    return validUserIds.has(direct) ? direct : null;
  }
  const str = String(val).trim();
  const m = str.match(/^usr-(\d+)$/i);
  if (m) {
    const n = Math.trunc(Number(m[1]));
    return validUserIds.has(n) ? n : null;
  }
  return null;
}

function resolveMappedId(val, idMap) {
  if (val === null || val === undefined || val === '') return null;
  const key = String(val).trim();
  if (idMap.has(key)) return idMap.get(key);
  const direct = parseNumericOrNull(val);
  if (direct !== null) return direct;
  return null;
}

function columnIsText(conn, tableName, colName) {
  const cols = conn.prepare(`PRAGMA table_info("${tableName}")`).all();
  const col = cols.find((c) => c.name === colName);
  return Boolean(col && String(col.type || '').toUpperCase().includes('TEXT'));
}

function tableHasColumn(conn, tableName, colName) {
  const cols = conn.prepare(`PRAGMA table_info("${tableName}")`).all();
  return cols.some((c) => c.name === colName);
}

export function ensureAllIntegerIds(conn) {
  const existingTables = new Set(
    conn.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name)
  );
  if (!existingTables.has('materials')) return;

  const needsMaterials = columnIsText(conn, 'materials', 'id') || columnIsText(conn, 'materials', 'materialId');
  const needsSupplierMaterials =
    existingTables.has('supplier_materials') &&
    (columnIsText(conn, 'supplier_materials', 'id') ||
      columnIsText(conn, 'supplier_materials', 'supplierId') ||
      columnIsText(conn, 'supplier_materials', 'materialId'));
  const needsArmada = existingTables.has('armada') && columnIsText(conn, 'armada', 'id');
  const needsBanks = existingTables.has('banks') && columnIsText(conn, 'banks', 'id');
  const needsBankAccounts =
    existingTables.has('bank_accounts') &&
    (columnIsText(conn, 'bank_accounts', 'id') || columnIsText(conn, 'bank_accounts', 'supplierId'));
  const needsCurrencies = existingTables.has('currencies') && columnIsText(conn, 'currencies', 'id');
  const needsRo = existingTables.has('ro') && columnIsText(conn, 'ro', 'createdById');
  const needsRoMaterial = existingTables.has('ro_material') && columnIsText(conn, 'ro_material', 'materialId');
  const needsSuratJalan =
    existingTables.has('surat_jalan') &&
    (columnIsText(conn, 'surat_jalan', 'armadaId') || columnIsText(conn, 'surat_jalan', 'createdById'));
  const needsBkk =
    existingTables.has('bkk') &&
    (columnIsText(conn, 'bkk', 'createdById') ||
      columnIsText(conn, 'bkk', 'bookkeepingStage1ById') ||
      columnIsText(conn, 'bkk', 'bookkeepingStage2ById') ||
      tableHasColumn(conn, 'bkk', 'boo'));
  const needsInvoice = existingTables.has('invoice') && columnIsText(conn, 'invoice', 'createdById');
  const needsJurnalAudit = existingTables.has('jurnal_audit_logs') && columnIsText(conn, 'jurnal_audit_logs', 'actorId');
  const needsBkkAudit = existingTables.has('bkk_audit_logs') && columnIsText(conn, 'bkk_audit_logs', 'actorId');
  const needsInvoiceAudit = existingTables.has('invoice_audit_logs') && columnIsText(conn, 'invoice_audit_logs', 'actorId');

  const anythingToMigrate =
    needsMaterials ||
    needsSupplierMaterials ||
    needsArmada ||
    needsBanks ||
    needsBankAccounts ||
    needsCurrencies ||
    needsRo ||
    needsRoMaterial ||
    needsSuratJalan ||
    needsBkk ||
    needsInvoice ||
    needsJurnalAudit ||
    needsBkkAudit ||
    needsInvoiceAudit;

  if (!anythingToMigrate) return;

  const validUserIds = new Set(conn.prepare('SELECT id FROM users').all().map((u) => Number(u.id)));

  // Build ID maps upfront
  const matRows = conn.prepare('SELECT * FROM materials ORDER BY rowid ASC').all();
  const matMap = needsMaterials
    ? buildPrefixedIdMap(matRows, /^mat-(\d+)$/i)
    : new Map(matRows.map((r) => [String(r.id), Number(r.id)]));

  const armRows = existingTables.has('armada') ? conn.prepare('SELECT * FROM armada ORDER BY rowid ASC').all() : [];
  const armMap = needsArmada
    ? buildPrefixedIdMap(armRows, /^arm-(\d+)$/i)
    : new Map(armRows.map((r) => [String(r.id), Number(r.id)]));

  const bankRows = existingTables.has('banks') ? conn.prepare('SELECT * FROM banks ORDER BY rowid ASC').all() : [];
  const bankMap = needsBanks
    ? buildPrefixedIdMap(bankRows, /^bank-(\d+)$/i)
    : new Map(bankRows.map((r) => [String(r.id), Number(r.id)]));

  const accRows = existingTables.has('bank_accounts')
    ? conn.prepare('SELECT * FROM bank_accounts ORDER BY rowid ASC').all()
    : [];
  const accMap = needsBankAccounts
    ? buildPrefixedIdMap(accRows, /^acc-(\d+)$/i)
    : new Map(accRows.map((r) => [String(r.id), Number(r.id)]));

  const currRows = existingTables.has('currencies')
    ? conn.prepare('SELECT * FROM currencies ORDER BY isBase DESC, code ASC, rowid ASC').all()
    : [];
  const currFixedOrder = new Map([
    ['curr-idr', 1],
    ['curr-usd', 2],
    ['curr-eur', 3],
  ]);
  const currMap = needsCurrencies
    ? buildPrefixedIdMap(currRows, /^curr-(\d+)$/i, { fixedOrder: currFixedOrder })
    : new Map(currRows.map((r) => [String(r.id), Number(r.id)]));

  const supRows = existingTables.has('suppliers') ? conn.prepare('SELECT id FROM suppliers').all() : [];
  const validSupplierIds = new Set(supRows.map((s) => Number(s.id)));

  const resolveSupplierRefId = (val) => {
    if (val === null || val === undefined || val === '') return null;
    const direct = parseNumericOrNull(val);
    if (direct !== null) return validSupplierIds.has(direct) ? direct : direct;
    const m = String(val).trim().match(/^sup-(\d+)$/i);
    if (m) return Math.trunc(Number(m[1]));
    return null;
  };

  conn.exec('PRAGMA foreign_keys = OFF;');
  conn.exec('BEGIN IMMEDIATE;');
  try {
    const allTriggers = conn
      .prepare("SELECT name, sql FROM sqlite_master WHERE type='trigger' AND sql IS NOT NULL")
      .all();
    const allIndexes = conn
      .prepare("SELECT tbl_name, name, sql FROM sqlite_master WHERE type='index' AND sql IS NOT NULL")
      .all();

    for (const trg of allTriggers) {
      conn.exec(`DROP TRIGGER IF EXISTS "${trg.name}";`);
    }

    const rebuildIndexes = new Set();

    // 1. materials
    if (needsMaterials) {
      rebuildIndexes.add('materials');
      conn.exec(`
        CREATE TABLE materials_int_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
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
          materialId INTEGER
        );
      `);
      const ins = conn.prepare(`
        INSERT INTO materials_int_new (
          id, name, category, pphRate, defaultUnit, beli, jual,
          coa, coaPiutang, coaPendapatan, aktif, itemType, materialId
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const r of matRows) {
        ins.run(
          matMap.get(String(r.id)),
          r.name,
          r.category ?? null,
          r.pphRate ?? null,
          r.defaultUnit ?? null,
          r.beli ?? null,
          r.jual ?? null,
          r.coa ?? null,
          r.coaPiutang ?? null,
          r.coaPendapatan ?? null,
          r.aktif ?? 1,
          r.itemType ?? 'MATERIAL',
          resolveMappedId(r.materialId, matMap)
        );
      }
      conn.exec('DROP TABLE materials; ALTER TABLE materials_int_new RENAME TO materials;');
    }

    // 2. supplier_materials
    if (needsSupplierMaterials) {
      rebuildIndexes.add('supplier_materials');
      const smRows = conn.prepare('SELECT * FROM supplier_materials ORDER BY rowid ASC').all();
      const sortedSm = [...smRows].sort((a, b) => {
        const sa = resolveSupplierRefId(a.supplierId) ?? 0;
        const sb = resolveSupplierRefId(b.supplierId) ?? 0;
        if (sa !== sb) return sa - sb;
        const ma = resolveMappedId(a.materialId, matMap) ?? 0;
        const mb = resolveMappedId(b.materialId, matMap) ?? 0;
        return ma - mb;
      });
      conn.exec(`
        CREATE TABLE supplier_materials_int_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          supplierId INTEGER NOT NULL,
          materialId INTEGER NOT NULL,
          hargaBeliDefault REAL DEFAULT 0,
          aktif INTEGER DEFAULT 1,
          created_at TEXT,
          UNIQUE(supplierId, materialId)
        );
      `);
      const ins = conn.prepare(`
        INSERT OR REPLACE INTO supplier_materials_int_new (
          id, supplierId, materialId, hargaBeliDefault, aktif, created_at
        ) VALUES (?, ?, ?, ?, ?, ?)
      `);
      let seq = 1;
      for (const r of sortedSm) {
        const supId = resolveSupplierRefId(r.supplierId);
        const matId = resolveMappedId(r.materialId, matMap);
        if (supId === null || matId === null) continue;
        ins.run(seq++, supId, matId, r.hargaBeliDefault ?? 0, r.aktif ?? 1, r.created_at ?? null);
      }
      conn.exec('DROP TABLE supplier_materials; ALTER TABLE supplier_materials_int_new RENAME TO supplier_materials;');
    }

    // 3. armada
    if (needsArmada) {
      rebuildIndexes.add('armada');
      conn.exec(`
        CREATE TABLE armada_int_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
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
      `);
      const ins = conn.prepare(`
        INSERT INTO armada_int_new (
          id, nopol, panjangCm, lebarCm, tinggiCm, merk, vin, mesin, tahun, aktif
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const r of armRows) {
        ins.run(
          armMap.get(String(r.id)),
          r.nopol,
          r.panjangCm ?? null,
          r.lebarCm ?? null,
          r.tinggiCm ?? null,
          r.merk ?? null,
          r.vin ?? null,
          r.mesin ?? null,
          r.tahun ?? null,
          r.aktif ?? 1
        );
      }
      conn.exec('DROP TABLE armada; ALTER TABLE armada_int_new RENAME TO armada;');
    }

    // 4. banks
    if (needsBanks) {
      rebuildIndexes.add('banks');
      conn.exec(`
        CREATE TABLE banks_int_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          namaBank TEXT NOT NULL,
          namaAlias TEXT,
          kodeSwift TEXT,
          kodeBank TEXT,
          aktif INTEGER DEFAULT 1
        );
      `);
      const ins = conn.prepare(`
        INSERT INTO banks_int_new (id, namaBank, namaAlias, kodeSwift, kodeBank, aktif)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const r of bankRows) {
        ins.run(
          bankMap.get(String(r.id)),
          r.namaBank,
          r.namaAlias ?? null,
          r.kodeSwift ?? null,
          r.kodeBank ?? null,
          r.aktif ?? 1
        );
      }
      conn.exec('DROP TABLE banks; ALTER TABLE banks_int_new RENAME TO banks;');
    }

    // 5. bank_accounts
    if (needsBankAccounts) {
      rebuildIndexes.add('bank_accounts');
      conn.exec(`
        CREATE TABLE bank_accounts_int_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          bank TEXT NOT NULL,
          jenisRekening TEXT,
          nomorRekening TEXT NOT NULL,
          rekeningAtasNama TEXT NOT NULL,
          namaAlias TEXT,
          supplierId INTEGER,
          aktif INTEGER DEFAULT 1
        );
      `);
      const ins = conn.prepare(`
        INSERT INTO bank_accounts_int_new (
          id, bank, jenisRekening, nomorRekening, rekeningAtasNama, namaAlias, supplierId, aktif
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const r of accRows) {
        ins.run(
          accMap.get(String(r.id)),
          r.bank,
          r.jenisRekening ?? null,
          r.nomorRekening,
          r.rekeningAtasNama,
          r.namaAlias ?? null,
          resolveSupplierRefId(r.supplierId),
          r.aktif ?? 1
        );
      }
      conn.exec('DROP TABLE bank_accounts; ALTER TABLE bank_accounts_int_new RENAME TO bank_accounts;');
    }

    // 6. currencies
    if (needsCurrencies) {
      rebuildIndexes.add('currencies');
      conn.exec(`
        CREATE TABLE currencies_int_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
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
      `);
      const ins = conn.prepare(`
        INSERT INTO currencies_int_new (
          id, code, isoCode, name, englishName, symbol, country, pemisahRibuan,
          pemisahDesimal, formatSample, presisi, formatPresisi, pajak, isBase,
          deskripsi, lingkupModul, aktif
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const r of currRows) {
        ins.run(
          currMap.get(String(r.id)),
          r.code,
          r.isoCode ?? null,
          r.name,
          r.englishName ?? null,
          r.symbol ?? null,
          r.country ?? null,
          r.pemisahRibuan ?? null,
          r.pemisahDesimal ?? null,
          r.formatSample ?? null,
          r.presisi ?? null,
          r.formatPresisi ?? null,
          r.pajak ?? null,
          r.isBase ?? 0,
          r.deskripsi ?? null,
          r.lingkupModul ?? null,
          r.aktif ?? 1
        );
      }
      conn.exec('DROP TABLE currencies; ALTER TABLE currencies_int_new RENAME TO currencies;');
    }

    // 7. ro
    if (needsRo) {
      rebuildIndexes.add('ro');
      const rows = conn.prepare('SELECT * FROM ro ORDER BY id ASC').all();
      conn.exec(`
        CREATE TABLE ro_int_new (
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
      `);
      const ins = conn.prepare(`
        INSERT INTO ro_int_new (
          id, nomorRO, nomorPoCustomer, customerId, supplierId, tanggalRO, tanggalMulaiKontrak,
          jenisRO, bentukMuatan, "top", mataUang, jenisWajibPajak, status,
          createdById, createdBy, createdAt, approvedBy, approvedAt, rejectionReason, selesaiAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const r of rows) {
        ins.run(
          r.id,
          r.nomorRO,
          r.nomorPoCustomer ?? null,
          r.customerId,
          r.supplierId ?? null,
          r.tanggalRO,
          r.tanggalMulaiKontrak,
          r.jenisRO,
          r.bentukMuatan,
          r.top ?? null,
          r.mataUang ?? null,
          r.jenisWajibPajak ?? null,
          r.status,
          resolveUserIdValue(r.createdById, validUserIds),
          r.createdBy,
          r.createdAt,
          r.approvedBy ?? null,
          r.approvedAt ?? null,
          r.rejectionReason ?? null,
          r.selesaiAt ?? null
        );
      }
      conn.exec('DROP TABLE ro; ALTER TABLE ro_int_new RENAME TO ro;');
    }

    // 8. ro_material
    if (needsRoMaterial) {
      rebuildIndexes.add('ro_material');
      const rows = conn.prepare('SELECT * FROM ro_material ORDER BY id ASC').all();
      conn.exec(`
        CREATE TABLE ro_material_int_new (
          id                  INTEGER PRIMARY KEY AUTOINCREMENT,
          roId                BIGINT  NOT NULL REFERENCES ro(id) ON DELETE RESTRICT,
          materialId          INTEGER NOT NULL REFERENCES materials(id) ON DELETE RESTRICT,
          parentRoMaterialId  INTEGER REFERENCES ro_material(id) ON DELETE RESTRICT,
          targetVolumeX100    INTEGER NOT NULL CHECK (targetVolumeX100 > 0),
          hargaJualX100       INTEGER NOT NULL CHECK (hargaJualX100 >= 0),
          hargaBeliX100       INTEGER NOT NULL CHECK (hargaBeliX100 >= 0),
          kenaPpn             INTEGER NOT NULL DEFAULT 0 CHECK (kenaPpn IN (0,1)),
          urutan              INTEGER NOT NULL DEFAULT 0,
          CHECK (parentRoMaterialId IS NULL OR hargaBeliX100 = hargaJualX100)
        );
      `);
      const ins = conn.prepare(`
        INSERT INTO ro_material_int_new (
          id, roId, materialId, parentRoMaterialId, targetVolumeX100,
          hargaJualX100, hargaBeliX100, kenaPpn, urutan
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const r of rows) {
        ins.run(
          r.id,
          r.roId,
          resolveMappedId(r.materialId, matMap),
          r.parentRoMaterialId ?? null,
          r.targetVolumeX100,
          r.hargaJualX100,
          r.hargaBeliX100,
          r.kenaPpn ?? 0,
          r.urutan ?? 0
        );
      }
      conn.exec('DROP TABLE ro_material; ALTER TABLE ro_material_int_new RENAME TO ro_material;');
    }

    // 9. surat_jalan
    if (needsSuratJalan) {
      rebuildIndexes.add('surat_jalan');
      const rows = conn.prepare('SELECT * FROM surat_jalan ORDER BY id ASC').all();
      conn.exec(`
        CREATE TABLE surat_jalan_int_new (
          id               BIGINT       PRIMARY KEY,
          nomorSuratJalan  VARCHAR(100) UNIQUE,
          nomorNota        VARCHAR(100) CHECK (nomorNota IS NULL OR length(trim(nomorNota)) > 0),
          roId             BIGINT       NOT NULL REFERENCES ro(id) ON DELETE RESTRICT,
          roMaterialId     INTEGER      NOT NULL REFERENCES ro_material(id) ON DELETE RESTRICT,
          jurnalId         BIGINT       NOT NULL REFERENCES jurnal(id) ON DELETE RESTRICT,
          tanggalGi        TEXT         NOT NULL,
          tanggalDibuat    TEXT         NOT NULL,
          armadaId         INTEGER      REFERENCES armada(id) ON DELETE RESTRICT,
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
      `);
      const ins = conn.prepare(`
        INSERT INTO surat_jalan_int_new (
          id, nomorSuratJalan, nomorNota, roId, roMaterialId, jurnalId, tanggalGi, tanggalDibuat,
          armadaId, nopol, driver, panjangCm, lebarCm, tinggiCm, koreksiTinggiCm,
          volumeX100, status, createdById, createdBy, cancelledBy, cancelledAt, cancelReason
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const r of rows) {
        ins.run(
          r.id,
          r.nomorSuratJalan ?? null,
          r.nomorNota ?? null,
          r.roId,
          r.roMaterialId,
          r.jurnalId,
          r.tanggalGi,
          r.tanggalDibuat,
          resolveMappedId(r.armadaId, armMap),
          r.nopol,
          r.driver ?? null,
          r.panjangCm ?? null,
          r.lebarCm ?? null,
          r.tinggiCm ?? null,
          r.koreksiTinggiCm ?? null,
          r.volumeX100,
          r.status,
          resolveUserIdValue(r.createdById, validUserIds),
          r.createdBy,
          r.cancelledBy ?? null,
          r.cancelledAt ?? null,
          r.cancelReason ?? null
        );
      }
      conn.exec('DROP TABLE surat_jalan; ALTER TABLE surat_jalan_int_new RENAME TO surat_jalan;');
    }

    // 10. bkk
    if (needsBkk) {
      rebuildIndexes.add('bkk');
      const rows = conn.prepare('SELECT * FROM bkk ORDER BY id ASC').all();
      conn.exec(`
        CREATE TABLE bkk_int_new (
          id                      INTEGER PRIMARY KEY AUTOINCREMENT,
          nomorBKK                TEXT    NOT NULL UNIQUE,
          roId                    BIGINT  NOT NULL REFERENCES ro(id) ON DELETE RESTRICT,
          supplierId              INT     NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
          tanggal                 TEXT    NOT NULL,
          bank                    TEXT    NOT NULL CHECK (length(trim(bank)) > 0),
          noRekening              TEXT    NOT NULL CHECK (length(trim(noRekening)) > 0),
          rekeningAtasNama        TEXT    NOT NULL CHECK (length(trim(rekeningAtasNama)) > 0),
          penerima                TEXT,
          rekeningSumber          TEXT,
          subDetail               TEXT,
          totalBruto              INTEGER NOT NULL CHECK (totalBruto >= 0),
          totalPotonganPph        INTEGER NOT NULL DEFAULT 0 CHECK (totalPotonganPph >= 0),
          totalNetto              INTEGER NOT NULL CHECK (totalNetto >= 0),
          status                  TEXT    NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','DITOLAK','DITARIK')),
          tanggalLunas            TEXT,
          createdById             INTEGER REFERENCES users(id) ON DELETE RESTRICT,
          createdBy               TEXT    NOT NULL,
          createdAt               TEXT    NOT NULL,
          approvedBy              TEXT,
          approvedAt              TEXT,
          rejectionReason         TEXT,
          withdrawnBy             TEXT,
          withdrawnAt             TEXT,
          parentBkkId             INTEGER REFERENCES bkk(id) ON DELETE RESTRICT,
          journalUploaded         INTEGER NOT NULL DEFAULT 0 CHECK (journalUploaded IN (0,1)),
          journalUploadedAt       TEXT,
          journalUploadedBy       TEXT,
          journalCommandRef       TEXT,
          financeUploaded         INTEGER NOT NULL DEFAULT 0 CHECK (financeUploaded IN (0,1)),
          financeUploadedAt       TEXT,
          financeUploadedBy       TEXT,
          financeCommandRef       TEXT,
          journalBkkRef           VARCHAR(100),
          financeSyncStatus       VARCHAR(32) NOT NULL DEFAULT 'NONE',
          financeRejectionReason  TEXT,
          financeRejectedBy       TEXT,
          financeRejectedAt       TEXT,
          rekeningSumberAtasNama  TEXT,
          nomorReferensiPembukuan TEXT,
          tanggalPembukuanTahap1  TEXT,
          tanggalPembukuanTahap2  TEXT,
          financeApprovedBy       TEXT,
          financePaidDate         TEXT,
          bookkeepingStage1Done   INTEGER NOT NULL DEFAULT 0 CHECK (bookkeepingStage1Done IN (0,1)),
          bookkeepingStage1At     TEXT,
          bookkeepingStage1By     TEXT,
          bookkeepingStage1ById   INTEGER,
          bookkeepingStage2Done   INTEGER NOT NULL DEFAULT 0 CHECK (bookkeepingStage2Done IN (0,1)),
          bookkeepingStage2At     TEXT,
          bookkeepingStage2By     TEXT,
          bookkeepingStage2ById   INTEGER,
          CHECK (totalNetto = totalBruto - totalPotonganPph)
        );
      `);
      const ins = conn.prepare(`
        INSERT INTO bkk_int_new (
          id, nomorBKK, roId, supplierId, tanggal, bank, noRekening, rekeningAtasNama,
          penerima, rekeningSumber, subDetail, totalBruto, totalPotonganPph, totalNetto,
          status, tanggalLunas, createdById, createdBy, createdAt, approvedBy, approvedAt,
          rejectionReason, withdrawnBy, withdrawnAt, parentBkkId,
          journalUploaded, journalUploadedAt, journalUploadedBy, journalCommandRef,
          financeUploaded, financeUploadedAt, financeUploadedBy, financeCommandRef,
          journalBkkRef, financeSyncStatus, financeRejectionReason, financeRejectedBy, financeRejectedAt,
          rekeningSumberAtasNama, nomorReferensiPembukuan, tanggalPembukuanTahap1, tanggalPembukuanTahap2,
          financeApprovedBy, financePaidDate,
          bookkeepingStage1Done, bookkeepingStage1At, bookkeepingStage1By, bookkeepingStage1ById,
          bookkeepingStage2Done, bookkeepingStage2At, bookkeepingStage2By, bookkeepingStage2ById
        ) VALUES (
          ?, ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?,
          ?, ?, ?, ?,
          ?, ?, ?, ?
        )
      `);
      for (const r of rows) {
        ins.run(
          r.id,
          r.nomorBKK,
          r.roId,
          r.supplierId,
          r.tanggal,
          r.bank,
          r.noRekening,
          r.rekeningAtasNama,
          r.penerima ?? null,
          r.rekeningSumber ?? null,
          r.subDetail ?? null,
          r.totalBruto,
          r.totalPotonganPph ?? 0,
          r.totalNetto,
          r.status,
          r.tanggalLunas ?? null,
          resolveUserIdValue(r.createdById, validUserIds),
          r.createdBy,
          r.createdAt,
          r.approvedBy ?? null,
          r.approvedAt ?? null,
          r.rejectionReason ?? null,
          r.withdrawnBy ?? null,
          r.withdrawnAt ?? null,
          r.parentBkkId ?? null,
          r.journalUploaded ?? 0,
          r.journalUploadedAt ?? null,
          r.journalUploadedBy ?? null,
          r.journalCommandRef ?? null,
          r.financeUploaded ?? 0,
          r.financeUploadedAt ?? null,
          r.financeUploadedBy ?? null,
          r.financeCommandRef ?? null,
          r.journalBkkRef ?? null,
          r.financeSyncStatus ?? 'NONE',
          r.financeRejectionReason ?? null,
          r.financeRejectedBy ?? null,
          r.financeRejectedAt ?? null,
          r.rekeningSumberAtasNama ?? null,
          r.nomorReferensiPembukuan ?? null,
          r.tanggalPembukuanTahap1 ?? null,
          r.tanggalPembukuanTahap2 ?? null,
          r.financeApprovedBy ?? null,
          r.financePaidDate ?? null,
          r.bookkeepingStage1Done ?? 0,
          r.bookkeepingStage1At ?? null,
          r.bookkeepingStage1By ?? null,
          resolveUserIdValue(r.bookkeepingStage1ById, validUserIds),
          r.bookkeepingStage2Done ?? 0,
          r.bookkeepingStage2At ?? null,
          r.bookkeepingStage2By ?? null,
          resolveUserIdValue(r.bookkeepingStage2ById, validUserIds)
        );
      }
      conn.exec('DROP TABLE bkk; ALTER TABLE bkk_int_new RENAME TO bkk;');
    }

    // 11. invoice
    if (needsInvoice) {
      rebuildIndexes.add('invoice');
      const rows = conn.prepare('SELECT * FROM invoice ORDER BY id ASC').all();
      const invCols = conn.prepare('PRAGMA table_info(invoice)').all().map((c) => c.name);
      const hasValCols = invCols.includes('journalUploaded');
      conn.exec(`
        CREATE TABLE invoice_int_new (
          id                 INTEGER PRIMARY KEY AUTOINCREMENT,
          nomorInvoice       TEXT    NOT NULL UNIQUE,
          roId               BIGINT  NOT NULL REFERENCES ro(id) ON DELETE RESTRICT,
          customerId         INT     NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
          tanggal            TEXT    NOT NULL,
          customerNama       TEXT    NOT NULL,
          customerAlamat     TEXT,
          npwp               TEXT,
          kirimKeRekening    TEXT,
          rekeningAtasNama   TEXT,
          totalDpp           INTEGER NOT NULL CHECK (totalDpp >= 0),
          totalPpn           INTEGER NOT NULL DEFAULT 0 CHECK (totalPpn >= 0),
          totalPph           INTEGER NOT NULL DEFAULT 0 CHECK (totalPph >= 0),
          totalTagihan       INTEGER NOT NULL CHECK (totalTagihan >= 0),
          status             TEXT    NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','DITOLAK','DITARIK')),
          statusBayar        TEXT    NOT NULL DEFAULT 'BELUM_DIBAYAR' CHECK (statusBayar IN ('BELUM_DIBAYAR','LUNAS')),
          tanggalBayar       TEXT,
          paidMarkedBy       TEXT,
          paidMarkedAt       TEXT,
          nomorFakturPajak   TEXT,
          createdById        INTEGER REFERENCES users(id) ON DELETE RESTRICT,
          createdBy          TEXT    NOT NULL,
          createdAt          TEXT    NOT NULL,
          approvedBy         TEXT,
          approvedAt         TEXT,
          rejectionReason    TEXT,
          withdrawnBy        TEXT,
          withdrawnAt        TEXT,
          parentInvoiceId    INTEGER REFERENCES invoice(id) ON DELETE RESTRICT${hasValCols ? `,
          journalUploaded    INTEGER NOT NULL DEFAULT 0,
          journalUploadedAt  TEXT,
          journalUploadedBy  TEXT,
          journalCommandRef  TEXT,
          financeUploaded    INTEGER NOT NULL DEFAULT 0,
          financeUploadedAt  TEXT,
          financeUploadedBy  TEXT,
          financeCommandRef  TEXT` : ''},
          CHECK (totalTagihan = totalDpp + totalPpn - totalPph),
          CHECK (statusBayar = 'BELUM_DIBAYAR' OR (status = 'APPROVED' AND tanggalBayar IS NOT NULL))
        );
      `);
      const ins = hasValCols
        ? conn.prepare(`
            INSERT INTO invoice_int_new (
              id, nomorInvoice, roId, customerId, tanggal, customerNama, customerAlamat, npwp,
              kirimKeRekening, rekeningAtasNama, totalDpp, totalPpn, totalPph, totalTagihan,
              status, statusBayar, tanggalBayar, paidMarkedBy, paidMarkedAt, nomorFakturPajak,
              createdById, createdBy, createdAt, approvedBy, approvedAt, rejectionReason,
              withdrawnBy, withdrawnAt, parentInvoiceId,
              journalUploaded, journalUploadedAt, journalUploadedBy, journalCommandRef,
              financeUploaded, financeUploadedAt, financeUploadedBy, financeCommandRef
            ) VALUES (
              ?, ?, ?, ?, ?, ?, ?, ?,
              ?, ?, ?, ?, ?, ?,
              ?, ?, ?, ?, ?, ?,
              ?, ?, ?, ?, ?, ?,
              ?, ?, ?,
              ?, ?, ?, ?,
              ?, ?, ?, ?
            )
          `)
        : conn.prepare(`
            INSERT INTO invoice_int_new (
              id, nomorInvoice, roId, customerId, tanggal, customerNama, customerAlamat, npwp,
              kirimKeRekening, rekeningAtasNama, totalDpp, totalPpn, totalPph, totalTagihan,
              status, statusBayar, tanggalBayar, paidMarkedBy, paidMarkedAt, nomorFakturPajak,
              createdById, createdBy, createdAt, approvedBy, approvedAt, rejectionReason,
              withdrawnBy, withdrawnAt, parentInvoiceId
            ) VALUES (
              ?, ?, ?, ?, ?, ?, ?, ?,
              ?, ?, ?, ?, ?, ?,
              ?, ?, ?, ?, ?, ?,
              ?, ?, ?, ?, ?, ?,
              ?, ?, ?
            )
          `);
      for (const r of rows) {
        const base = [
          r.id,
          r.nomorInvoice,
          r.roId,
          r.customerId,
          r.tanggal,
          r.customerNama,
          r.customerAlamat ?? null,
          r.npwp ?? null,
          r.kirimKeRekening ?? null,
          r.rekeningAtasNama ?? null,
          r.totalDpp,
          r.totalPpn ?? 0,
          r.totalPph ?? 0,
          r.totalTagihan,
          r.status,
          r.statusBayar,
          r.tanggalBayar ?? null,
          r.paidMarkedBy ?? null,
          r.paidMarkedAt ?? null,
          r.nomorFakturPajak ?? null,
          resolveUserIdValue(r.createdById, validUserIds),
          r.createdBy,
          r.createdAt,
          r.approvedBy ?? null,
          r.approvedAt ?? null,
          r.rejectionReason ?? null,
          r.withdrawnBy ?? null,
          r.withdrawnAt ?? null,
          r.parentInvoiceId ?? null,
        ];
        if (hasValCols) {
          ins.run(
            ...base,
            r.journalUploaded ?? 0,
            r.journalUploadedAt ?? null,
            r.journalUploadedBy ?? null,
            r.journalCommandRef ?? null,
            r.financeUploaded ?? 0,
            r.financeUploadedAt ?? null,
            r.financeUploadedBy ?? null,
            r.financeCommandRef ?? null
          );
        } else {
          ins.run(...base);
        }
      }
      conn.exec('DROP TABLE invoice; ALTER TABLE invoice_int_new RENAME TO invoice;');
    }

    // 12. Audit logs (jurnal_audit_logs, bkk_audit_logs, invoice_audit_logs)
    const auditConfigs = [
      { flag: needsJurnalAudit, table: 'jurnal_audit_logs', fkCol: 'jurnalId', fkTable: 'jurnal' },
      { flag: needsBkkAudit, table: 'bkk_audit_logs', fkCol: 'bkkId', fkTable: 'bkk' },
      { flag: needsInvoiceAudit, table: 'invoice_audit_logs', fkCol: 'invoiceId', fkTable: 'invoice' },
    ];
    for (const cfg of auditConfigs) {
      if (!cfg.flag) continue;
      rebuildIndexes.add(cfg.table);
      const rows = conn.prepare(`SELECT * FROM ${cfg.table} ORDER BY id ASC`).all();
      conn.exec(`
        CREATE TABLE ${cfg.table}_int_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          ${cfg.fkCol} INTEGER NOT NULL REFERENCES ${cfg.fkTable}(id) ON DELETE RESTRICT,
          action TEXT NOT NULL,
          actorId INTEGER,
          actorName TEXT NOT NULL,
          actorRole TEXT NOT NULL,
          reason TEXT,
          details TEXT,
          "timestamp" TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
      `);
      const ins = conn.prepare(`
        INSERT INTO ${cfg.table}_int_new (
          id, ${cfg.fkCol}, action, actorId, actorName, actorRole, reason, details, "timestamp", created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const r of rows) {
        let nextDetails = r.details ?? null;
        if (cfg.table === 'bkk_audit_logs' && typeof nextDetails === 'string' && nextDetails.includes('usr-')) {
          try {
            const parsed = JSON.parse(nextDetails);
            if (parsed && typeof parsed === 'object') {
              if ('bookkeepingStage1ById' in parsed) {
                parsed.bookkeepingStage1ById = resolveUserIdValue(parsed.bookkeepingStage1ById, validUserIds);
              }
              if ('bookkeepingStage2ById' in parsed) {
                parsed.bookkeepingStage2ById = resolveUserIdValue(parsed.bookkeepingStage2ById, validUserIds);
              }
              nextDetails = JSON.stringify(parsed);
            }
          } catch { }
        }
        ins.run(
          r.id,
          r[cfg.fkCol],
          r.action,
          resolveUserIdValue(r.actorId, validUserIds),
          r.actorName,
          r.actorRole,
          r.reason ?? null,
          nextDetails,
          r.timestamp,
          r.created_at
        );
      }
      conn.exec(`DROP TABLE ${cfg.table}; ALTER TABLE ${cfg.table}_int_new RENAME TO ${cfg.table};`);
    }

    // Recreate indexes for rebuilt tables
    for (const idx of allIndexes) {
      if (rebuildIndexes.has(idx.tbl_name) && idx.sql) {
        conn.exec(idx.sql);
      }
    }

    // Recreate all triggers
    for (const trg of allTriggers) {
      if (trg.sql) conn.exec(trg.sql);
    }

    // Verify foreign keys before committing
    const fkErrors = conn.prepare('PRAGMA foreign_key_check').all();
    if (fkErrors.length > 0) {
      throw new Error(`FOREIGN_KEY_CHECK_FAILED after integer ID migration: ${JSON.stringify(fkErrors)}`);
    }

    conn.exec('COMMIT;');
  } catch (err) {
    try { conn.exec('ROLLBACK;'); } catch { }
    throw err;
  } finally {
    conn.exec('PRAGMA foreign_keys = ON;');
  }
}

function ensurePerGiBkkInvoiceColumns(conn) {
  const bkkLineCols = new Set(conn.prepare('PRAGMA table_info(bkk_line)').all().map((c) => c.name));
  const invLineCols = new Set(conn.prepare('PRAGMA table_info(invoice_line)').all().map((c) => c.name));
  const bkkIdxNames = new Set(
    conn.prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='bkk_line'").all().map((r) => r.name)
  );
  const invIdxNames = new Set(
    conn.prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='invoice_line'").all().map((r) => r.name)
  );

  const needsBkkAlter = !bkkLineCols.has('suratJalanId') || !bkkLineCols.has('notaDate') || !bkkLineCols.has('expenseDate');
  const needsInvAlter = !invLineCols.has('suratJalanId') || !invLineCols.has('notaDate') || !invLineCols.has('expenseDate');
  const needsBkkIdx = bkkIdxNames.has('ux_bkk_line_active') || !bkkIdxNames.has('ux_bkk_line_active_whole') || !bkkIdxNames.has('ux_bkk_line_active_gi');
  const needsInvIdx = invIdxNames.has('ux_invoice_line_active') || !invIdxNames.has('ux_invoice_line_active_whole') || !invIdxNames.has('ux_invoice_line_active_gi');

  const bkkTrg = conn.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_bkk_line_before_insert'").get();
  const invTrg = conn.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_invoice_line_before_insert'").get();
  const needsBkkTrg = !bkkTrg || !String(bkkTrg.sql || '').includes('suratJalanId');
  const needsInvTrg = !invTrg || !String(invTrg.sql || '').includes('suratJalanId');

  if (!needsBkkAlter && !needsInvAlter && !needsBkkIdx && !needsInvIdx && !needsBkkTrg && !needsInvTrg) return;

  conn.exec('PRAGMA foreign_keys = OFF;');
  conn.exec('BEGIN IMMEDIATE;');
  try {
    if (!bkkLineCols.has('suratJalanId')) {
      conn.exec('ALTER TABLE bkk_line ADD COLUMN suratJalanId INTEGER REFERENCES surat_jalan(id) ON DELETE RESTRICT;');
    }
    if (!bkkLineCols.has('notaDate')) {
      conn.exec('ALTER TABLE bkk_line ADD COLUMN notaDate TEXT;');
    }
    if (!bkkLineCols.has('expenseDate')) {
      conn.exec('ALTER TABLE bkk_line ADD COLUMN expenseDate TEXT;');
    }
    if (!invLineCols.has('suratJalanId')) {
      conn.exec('ALTER TABLE invoice_line ADD COLUMN suratJalanId INTEGER REFERENCES surat_jalan(id) ON DELETE RESTRICT;');
    }
    if (!invLineCols.has('notaDate')) {
      conn.exec('ALTER TABLE invoice_line ADD COLUMN notaDate TEXT;');
    }
    if (!invLineCols.has('expenseDate')) {
      conn.exec('ALTER TABLE invoice_line ADD COLUMN expenseDate TEXT;');
    }

    if (needsBkkAlter) {
      conn.exec(`
        UPDATE bkk_line
        SET
          notaDate = COALESCE(notaDate, tanggalJurnal),
          expenseDate = COALESCE(expenseDate, date(tanggalJurnal, 'start of month', '+1 month', '-1 day'))
        WHERE tanggalJurnal IS NOT NULL AND length(tanggalJurnal) >= 10;
      `);
    }
    if (needsInvAlter) {
      conn.exec(`
        UPDATE invoice_line
        SET
          notaDate = COALESCE(notaDate, tanggalJurnal),
          expenseDate = COALESCE(expenseDate, date(tanggalJurnal, 'start of month', '+1 month', '-1 day'))
        WHERE tanggalJurnal IS NOT NULL AND length(tanggalJurnal) >= 10;
      `);
    }

    if (needsBkkIdx) {
      conn.exec(`
        DROP INDEX IF EXISTS ux_bkk_line_active;
        CREATE UNIQUE INDEX IF NOT EXISTS ux_bkk_line_active_whole
          ON bkk_line(jurnalMaterialId)
          WHERE aktif = 1 AND suratJalanId IS NULL;
        CREATE UNIQUE INDEX IF NOT EXISTS ux_bkk_line_active_gi
          ON bkk_line(jurnalMaterialId, suratJalanId)
          WHERE aktif = 1 AND suratJalanId IS NOT NULL;
        CREATE INDEX IF NOT EXISTS idx_bkk_line_sj
          ON bkk_line(suratJalanId)
          WHERE suratJalanId IS NOT NULL;
      `);
    }
    if (needsInvIdx) {
      conn.exec(`
        DROP INDEX IF EXISTS ux_invoice_line_active;
        CREATE UNIQUE INDEX IF NOT EXISTS ux_invoice_line_active_whole
          ON invoice_line(jurnalMaterialId)
          WHERE aktif = 1 AND suratJalanId IS NULL;
        CREATE UNIQUE INDEX IF NOT EXISTS ux_invoice_line_active_gi
          ON invoice_line(jurnalMaterialId, suratJalanId)
          WHERE aktif = 1 AND suratJalanId IS NOT NULL;
        CREATE INDEX IF NOT EXISTS idx_invoice_line_sj
          ON invoice_line(suratJalanId)
          WHERE suratJalanId IS NOT NULL;
      `);
    }

    if (needsBkkTrg) {
      conn.exec(`
        DROP TRIGGER IF EXISTS trg_bkk_line_before_insert;
        CREATE TRIGGER trg_bkk_line_before_insert BEFORE INSERT ON bkk_line
        BEGIN
          SELECT RAISE(ABORT,'BKK is not PENDING') WHERE (SELECT status FROM bkk WHERE id = NEW.bkkId) <> 'PENDING';
          SELECT RAISE(ABORT,'jurnal is not LOCKED')
            WHERE (SELECT j.statusLock FROM jurnal_material jm JOIN jurnal j ON j.id = jm.jurnalId
                    WHERE jm.id = NEW.jurnalMaterialId) <> 'LOCKED';
          SELECT RAISE(ABORT,'jurnal belongs to a different RO than the BKK')
            WHERE (SELECT j.roId FROM jurnal_material jm JOIN jurnal j ON j.id = jm.jurnalId
                    WHERE jm.id = NEW.jurnalMaterialId) <> (SELECT roId FROM bkk WHERE id = NEW.bkkId);
          SELECT RAISE(ABORT,'GI must be RESMI and match the jurnal and RO')
            WHERE NEW.suratJalanId IS NOT NULL
              AND NOT EXISTS (
                SELECT 1 FROM surat_jalan sj
                JOIN jurnal_material jm ON jm.id = NEW.jurnalMaterialId
                WHERE sj.id = NEW.suratJalanId
                  AND sj.status = 'RESMI'
                  AND sj.jurnalId = jm.jurnalId
                  AND sj.roId = (SELECT roId FROM bkk WHERE id = NEW.bkkId)
              );
        END;
      `);
    }
    if (needsInvTrg) {
      conn.exec(`
        DROP TRIGGER IF EXISTS trg_invoice_line_before_insert;
        CREATE TRIGGER trg_invoice_line_before_insert BEFORE INSERT ON invoice_line
        BEGIN
          SELECT RAISE(ABORT,'invoice is not PENDING') WHERE (SELECT status FROM invoice WHERE id = NEW.invoiceId) <> 'PENDING';
          SELECT RAISE(ABORT,'jurnal is not LOCKED')
            WHERE (SELECT j.statusLock FROM jurnal_material jm JOIN jurnal j ON j.id = jm.jurnalId
                    WHERE jm.id = NEW.jurnalMaterialId) <> 'LOCKED';
          SELECT RAISE(ABORT,'jurnal belongs to a different RO than the invoice')
            WHERE (SELECT j.roId FROM jurnal_material jm JOIN jurnal j ON j.id = jm.jurnalId
                    WHERE jm.id = NEW.jurnalMaterialId) <> (SELECT roId FROM invoice WHERE id = NEW.invoiceId);
          SELECT RAISE(ABORT,'GI must be RESMI and match the jurnal and RO')
            WHERE NEW.suratJalanId IS NOT NULL
              AND NOT EXISTS (
                SELECT 1 FROM surat_jalan sj
                JOIN jurnal_material jm ON jm.id = NEW.jurnalMaterialId
                WHERE sj.id = NEW.suratJalanId
                  AND sj.status = 'RESMI'
                  AND sj.jurnalId = jm.jurnalId
                  AND sj.roId = (SELECT roId FROM invoice WHERE id = NEW.invoiceId)
              );
        END;
      `);
    }

    conn.exec('COMMIT;');
  } catch (err) {
    try { conn.exec('ROLLBACK;'); } catch { }
    throw err;
  } finally {
    conn.exec('PRAGMA foreign_keys = ON;');
  }
}

function ensureBkkFinanceRequestsTable(conn) {
  conn.exec(`
    CREATE TABLE IF NOT EXISTS bkk_finance_requests (
      id                 INTEGER PRIMARY KEY AUTOINCREMENT,
      bkkId              INTEGER NOT NULL REFERENCES bkk(id) ON DELETE RESTRICT,
      periode            TEXT    NOT NULL CHECK (length(periode) = 7),
      noDokumen          TEXT    NOT NULL,
      tanggalNota        TEXT    NOT NULL,
      tanggalBeban       TEXT    NOT NULL,
      nominal            INTEGER NOT NULL CHECK (nominal >= 0),
      financeCommandRef  VARCHAR(100),
      journalCommandRef  TEXT,
      journalBkkRef      VARCHAR(100),
      syncStatus         VARCHAR(32) NOT NULL DEFAULT 'PENDING_APPROVAL' CHECK (syncStatus IN ('PENDING_APPROVAL','APPROVED','REJECTED')),
      approvedBy         TEXT,
      approvedAt         TEXT,
      paidDate           TEXT,
      rejectionReason    TEXT,
      rejectedBy         TEXT,
      rejectedAt         TEXT,
      createdAt          TEXT    NOT NULL,
      updatedAt          TEXT    NOT NULL,
      UNIQUE (bkkId, periode)
    );
    CREATE INDEX IF NOT EXISTS idx_bkk_fin_req_bkk ON bkk_finance_requests(bkkId);
    CREATE UNIQUE INDEX IF NOT EXISTS ux_bkk_fin_req_ref
      ON bkk_finance_requests(financeCommandRef)
      WHERE financeCommandRef IS NOT NULL AND trim(financeCommandRef) <> '';
  `);

  const finReqCols = conn.prepare('PRAGMA table_info(bkk_finance_requests)').all();
  const finRefCol = finReqCols.find((c) => c.name === 'financeCommandRef');
  if (finRefCol && String(finRefCol.type || '').toUpperCase() !== 'VARCHAR(100)') {
    conn.exec('PRAGMA foreign_keys = OFF;');
    conn.exec('PRAGMA legacy_alter_table = ON;');
    try {
      conn.exec(`
        CREATE TABLE bkk_finance_requests_v100 (
          id                 INTEGER PRIMARY KEY AUTOINCREMENT,
          bkkId              INTEGER NOT NULL REFERENCES bkk(id) ON DELETE RESTRICT,
          periode            TEXT    NOT NULL CHECK (length(periode) = 7),
          noDokumen          TEXT    NOT NULL,
          tanggalNota        TEXT    NOT NULL,
          tanggalBeban       TEXT    NOT NULL,
          nominal            INTEGER NOT NULL CHECK (nominal >= 0),
          financeCommandRef  VARCHAR(100),
          journalCommandRef  TEXT,
          journalBkkRef      VARCHAR(100),
          syncStatus         VARCHAR(32) NOT NULL DEFAULT 'PENDING_APPROVAL' CHECK (syncStatus IN ('PENDING_APPROVAL','APPROVED','REJECTED')),
          approvedBy         TEXT,
          approvedAt         TEXT,
          paidDate           TEXT,
          rejectionReason    TEXT,
          rejectedBy         TEXT,
          rejectedAt         TEXT,
          createdAt          TEXT    NOT NULL,
          updatedAt          TEXT    NOT NULL,
          UNIQUE (bkkId, periode)
        );
        INSERT INTO bkk_finance_requests_v100 (
          id, bkkId, periode, noDokumen, tanggalNota, tanggalBeban, nominal,
          financeCommandRef, journalCommandRef, journalBkkRef, syncStatus,
          approvedBy, approvedAt, paidDate, rejectionReason, rejectedBy, rejectedAt,
          createdAt, updatedAt
        )
        SELECT
          id, bkkId, periode, noDokumen, tanggalNota, tanggalBeban, nominal,
          financeCommandRef, journalCommandRef, journalBkkRef, syncStatus,
          approvedBy, approvedAt, paidDate, rejectionReason, rejectedBy, rejectedAt,
          createdAt, updatedAt
        FROM bkk_finance_requests;
        DROP TABLE bkk_finance_requests;
        ALTER TABLE bkk_finance_requests_v100 RENAME TO bkk_finance_requests;
        CREATE INDEX IF NOT EXISTS idx_bkk_fin_req_bkk ON bkk_finance_requests(bkkId);
        CREATE UNIQUE INDEX IF NOT EXISTS ux_bkk_fin_req_ref
          ON bkk_finance_requests(financeCommandRef)
          WHERE financeCommandRef IS NOT NULL AND trim(financeCommandRef) <> '';
      `);
    } finally {
      conn.exec('PRAGMA legacy_alter_table = OFF;');
      conn.exec('PRAGMA foreign_keys = ON;');
    }
  }
}

function ensureBkkAdjustmentsSchema(conn) {
  conn.exec(`
    CREATE TABLE IF NOT EXISTS bkk_adjustment (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      bkkId        INTEGER NOT NULL REFERENCES bkk(id) ON DELETE RESTRICT,
      type         TEXT    NOT NULL CHECK (type IN ('deduction','addition')),
      deskripsi    TEXT    NOT NULL DEFAULT '',
      quantity     REAL    NOT NULL CHECK (quantity > 0),
      operator     TEXT    NOT NULL DEFAULT 'x' CHECK (operator IN ('x','-','+')),
      price        REAL    NOT NULL CHECK (price > 0),
      amount       REAL    NOT NULL CHECK (amount > 0),
      signedAmount REAL    NOT NULL,
      periode      TEXT    CHECK (periode IS NULL OR length(periode) = 7),
      createdAt    TEXT    NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_bkk_adjustment_bkk ON bkk_adjustment(bkkId);
  `);

  const bkkCols = conn.prepare('PRAGMA table_info(bkk)').all();
  const hasTotalAdjustment = bkkCols.some((c) => c.name === 'totalAdjustment');
  const bkkFinRefCol = bkkCols.find((c) => c.name === 'financeCommandRef');
  const hasFinRefVarchar100 = Boolean(
    bkkFinRefCol && String(bkkFinRefCol.type || '').toUpperCase() === 'VARCHAR(100)'
  );
  const bkkTableSql = String(
    conn.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='bkk'").get()?.sql || ''
  );
  const needsRebuild = !hasTotalAdjustment || !bkkTableSql.includes('totalAdjustment') || !hasFinRefVarchar100;

  if (!needsRebuild) return;

  const existingObjects = conn
    .prepare(`
      SELECT type, name, sql FROM sqlite_master
      WHERE tbl_name = 'bkk'
        AND type IN ('index', 'trigger')
        AND sql IS NOT NULL
    `)
    .all();

  const existingColNames = bkkCols.map((c) => c.name);
  const hasOldTotalAdjustment = existingColNames.includes('totalAdjustment');

  conn.exec('PRAGMA foreign_keys = OFF;');
  conn.exec('PRAGMA legacy_alter_table = ON;');
  conn.exec('BEGIN IMMEDIATE;');
  try {
    conn.exec(`
      CREATE TABLE bkk_adj_new (
        id                      INTEGER PRIMARY KEY AUTOINCREMENT,
        nomorBKK                TEXT    NOT NULL UNIQUE,
        roId                    BIGINT  NOT NULL REFERENCES ro(id) ON DELETE RESTRICT,
        supplierId              INT     NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
        tanggal                 TEXT    NOT NULL,
        bank                    TEXT    NOT NULL CHECK (length(trim(bank)) > 0),
        noRekening              TEXT    NOT NULL CHECK (length(trim(noRekening)) > 0),
        rekeningAtasNama        TEXT    NOT NULL CHECK (length(trim(rekeningAtasNama)) > 0),
        penerima                TEXT,
        rekeningSumber          TEXT,
        subDetail               TEXT,
        totalBruto              REAL    NOT NULL CHECK (totalBruto >= 0),
        totalPotonganPph        REAL    NOT NULL DEFAULT 0 CHECK (totalPotonganPph >= 0),
        totalAdjustment         REAL    NOT NULL DEFAULT 0,
        totalNetto              REAL    NOT NULL CHECK (totalNetto >= 0),
        status                  TEXT    NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','DITOLAK','DITARIK')),
        tanggalLunas            TEXT,
        createdById             INTEGER REFERENCES users(id) ON DELETE RESTRICT,
        createdBy               TEXT    NOT NULL,
        createdAt               TEXT    NOT NULL,
        approvedBy              TEXT,
        approvedAt              TEXT,
        rejectionReason         TEXT,
        withdrawnBy             TEXT,
        withdrawnAt             TEXT,
        parentBkkId             INTEGER REFERENCES bkk(id) ON DELETE RESTRICT,
        journalUploaded         INTEGER NOT NULL DEFAULT 0 CHECK (journalUploaded IN (0,1)),
        journalUploadedAt       TEXT,
        journalUploadedBy       TEXT,
        journalCommandRef       TEXT,
        financeUploaded         INTEGER NOT NULL DEFAULT 0 CHECK (financeUploaded IN (0,1)),
        financeUploadedAt       TEXT,
        financeUploadedBy       TEXT,
        financeCommandRef       VARCHAR(100),
        journalBkkRef           VARCHAR(100),
        financeSyncStatus       VARCHAR(32) NOT NULL DEFAULT 'NONE',
        financeRejectionReason  TEXT,
        financeRejectedBy       TEXT,
        financeRejectedAt       TEXT,
        rekeningSumberAtasNama  TEXT,
        nomorReferensiPembukuan TEXT,
        tanggalPembukuanTahap1  TEXT,
        tanggalPembukuanTahap2  TEXT,
        financeApprovedBy       TEXT,
        financePaidDate         TEXT,
        bookkeepingStage1Done   INTEGER NOT NULL DEFAULT 0 CHECK (bookkeepingStage1Done IN (0,1)),
        bookkeepingStage1At     TEXT,
        bookkeepingStage1By     TEXT,
        bookkeepingStage1ById   INTEGER,
        bookkeepingStage2Done   INTEGER NOT NULL DEFAULT 0 CHECK (bookkeepingStage2Done IN (0,1)),
        bookkeepingStage2At     TEXT,
        bookkeepingStage2By     TEXT,
        bookkeepingStage2ById   INTEGER,
        CHECK (abs(totalNetto - (totalBruto - totalPotonganPph + totalAdjustment)) < 1e-6)
      );
    `);

    const targetColNames = conn.prepare('PRAGMA table_info(bkk_adj_new)').all().map((c) => c.name);
    const insertCols = targetColNames.filter((name) => name === 'totalAdjustment' || existingColNames.includes(name));
    const selectExprs = insertCols.map((name) => {
      if (name === 'totalAdjustment' && !hasOldTotalAdjustment) return '0';
      return `"${name}"`;
    });

    conn.exec(`
      INSERT INTO bkk_adj_new (${insertCols.map((c) => `"${c}"`).join(', ')})
      SELECT ${selectExprs.join(', ')} FROM bkk;
    `);

    conn.exec('DROP TABLE bkk;');
    conn.exec('ALTER TABLE bkk_adj_new RENAME TO bkk;');

    for (const obj of existingObjects) {
      if (obj.type === 'trigger' && obj.name === 'trg_bkk_before_update') {
        conn.exec(`
          CREATE TRIGGER trg_bkk_before_update BEFORE UPDATE ON bkk
          BEGIN
            SELECT RAISE(ABORT,'BKK content is immutable')
              WHERE NEW.nomorBKK IS NOT OLD.nomorBKK OR NEW.roId IS NOT OLD.roId
                 OR NEW.totalBruto IS NOT OLD.totalBruto OR NEW.totalPotonganPph IS NOT OLD.totalPotonganPph
                 OR NEW.totalAdjustment IS NOT OLD.totalAdjustment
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
      } else {
        conn.exec(obj.sql);
      }
    }

    conn.exec('COMMIT;');
  } catch (err) {
    try { conn.exec('ROLLBACK;'); } catch { }
    throw err;
  } finally {
    conn.exec('PRAGMA legacy_alter_table = OFF;');
    conn.exec('PRAGMA foreign_keys = ON;');
  }
}

function ensureEnglishDocNumbering(conn) {
  const docSeqMeta = conn
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'doc_sequence'")
    .get();
  const needsSeqTableUpgrade = Boolean(docSeqMeta?.sql && !docSeqMeta.sql.includes("'GI'"));
  const hasSjSeq = Boolean(conn.prepare("SELECT 1 FROM doc_sequence WHERE jenis = 'SJ' LIMIT 1").get());
  const hasSjDocs = Boolean(conn.prepare("SELECT 1 FROM surat_jalan WHERE nomorSuratJalan LIKE 'SJ/%' LIMIT 1").get());

  if (!needsSeqTableUpgrade && !hasSjSeq && !hasSjDocs) return;

  try {
    conn.exec('BEGIN IMMEDIATE;');
    if (needsSeqTableUpgrade) {
      conn.exec(`
        CREATE TABLE doc_sequence_new (
          jenis TEXT NOT NULL CHECK (jenis IN ('RO','GI','SJ','CO','INV','BP21','BP23','FIN','JRN')),
          periode TEXT NOT NULL,
          lastNumber INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY (jenis, periode)
        );
      `);
      conn.exec(`
        INSERT INTO doc_sequence_new (jenis, periode, lastNumber)
        SELECT CASE WHEN jenis = 'SJ' THEN 'GI' ELSE jenis END AS normJenis, periode, MAX(lastNumber)
        FROM doc_sequence
        GROUP BY normJenis, periode;
      `);
      conn.exec('DROP TABLE doc_sequence;');
      conn.exec('ALTER TABLE doc_sequence_new RENAME TO doc_sequence;');
    } else if (hasSjSeq) {
      conn.exec(`
        INSERT INTO doc_sequence (jenis, periode, lastNumber)
        SELECT 'GI', periode, lastNumber
        FROM doc_sequence
        WHERE jenis = 'SJ'
        ON CONFLICT (jenis, periode) DO UPDATE
          SET lastNumber = MAX(doc_sequence.lastNumber, excluded.lastNumber);
        DELETE FROM doc_sequence WHERE jenis = 'SJ';
      `);
    }

    if (hasSjDocs) {
      const triggers = conn
        .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'surat_jalan'")
        .all();
      for (const trg of triggers) {
        conn.exec(`DROP TRIGGER IF EXISTS "${trg.name}";`);
      }

      conn.prepare("UPDATE surat_jalan SET nomorSuratJalan = 'GI/' || SUBSTR(nomorSuratJalan, 4) WHERE nomorSuratJalan LIKE 'SJ/%'").run();

      for (const trg of triggers) {
        if (trg.sql) conn.exec(trg.sql);
      }
    }
    conn.exec('COMMIT;');
  } catch (err) {
    try { conn.exec('ROLLBACK;'); } catch { }
    throw err;
  }
}

function ensureSupplierIdProgramVarchar(conn) {
  const cols = conn.prepare('PRAGMA table_info(suppliers)').all();
  const col = cols.find((c) => c.name === 'idProgram');
  if (!col || String(col.type).toUpperCase().startsWith('VARCHAR')) return;

  conn.exec('PRAGMA foreign_keys = OFF;');
  conn.exec('BEGIN IMMEDIATE;');
  try {
    conn.exec(`
      CREATE TABLE suppliers_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        idProgram VARCHAR(100),
        penerima TEXT,
        telepon TEXT,
        pkp INTEGER DEFAULT 1,
        bank TEXT,
        noRekening TEXT,
        rekeningAtasNama TEXT,
        aktif INTEGER DEFAULT 1
      );
    `);
    conn.exec(`
      INSERT INTO suppliers_new (id, name, idProgram, penerima, telepon, pkp, bank, noRekening, rekeningAtasNama, aktif)
      SELECT id, name, idProgram, penerima, telepon, pkp, bank, noRekening, rekeningAtasNama, aktif FROM suppliers;
    `);
    conn.exec('DROP TABLE suppliers;');
    conn.exec('ALTER TABLE suppliers_new RENAME TO suppliers;');
    conn.exec('COMMIT;');
  } catch (err) {
    try { conn.exec('ROLLBACK;'); } catch { }
    throw err;
  } finally {
    conn.exec('PRAGMA foreign_keys = ON;');
  }
}

function ensureInvoiceExtraColumns(conn) {
  const cols = new Set(conn.prepare('PRAGMA table_info(invoice)').all().map((c) => c.name));
  const additions = [
    ['diskon', 'REAL NOT NULL DEFAULT 0'],
    ['isRecalculated', 'INTEGER NOT NULL DEFAULT 0'],
    ['selisihTagihan', 'REAL NOT NULL DEFAULT 0'],
    ['tanggalSerahTerima', 'TEXT'],
    ['disahkanOleh', 'TEXT'],
    ['bankAccountId', 'TEXT'],
    ['nomorReferensi', 'TEXT'],
  ];
  for (const [colName, colDef] of additions) {
    if (!cols.has(colName)) {
      conn.exec(`ALTER TABLE invoice ADD COLUMN "${colName}" ${colDef};`);
    }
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
