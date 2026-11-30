import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword, isHashedPassword } from './authUtils.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEFAULT_MIGRATION_SQL_PATH = path.join(
  __dirname,
  'migrations',
  '20261128_001_redesign_ro_jurnal_bkk_invoice.sql'
);

const PRODUCTION_DB_PATH = path.resolve(__dirname, 'data', 'ptbas.db');

const EXPECTED_TABLES = [
  'armada',
  'bank_accounts',
  'banks',
  'bkk',
  'bkk_audit_logs',
  'bkk_documents',
  'bkk_line',
  'currencies',
  'customers',
  'doc_sequence',
  'invoice',
  'invoice_audit_logs',
  'invoice_documents',
  'invoice_line',
  'jurnal',
  'jurnal_audit_logs',
  'jurnal_material',
  'materials',
  'pph21_records',
  'pph23_records',
  'ro',
  'ro_material',
  'supplier_materials',
  'suppliers',
  'surat_jalan',
  'users',
];

const EXPECTED_FOREIGN_KEYS = {
  ro: [
    { from: 'customerId', table: 'customers' },
    { from: 'supplierId', table: 'suppliers' },
    { from: 'createdById', table: 'users' },
  ],
  ro_material: [
    { from: 'roId', table: 'ro' },
    { from: 'materialId', table: 'materials' },
    { from: 'parentRoMaterialId', table: 'ro_material' },
  ],
  jurnal: [{ from: 'roId', table: 'ro' }],
  jurnal_material: [
    { from: 'jurnalId', table: 'jurnal' },
    { from: 'roMaterialId', table: 'ro_material' },
  ],
  surat_jalan: [
    { from: 'roId', table: 'ro' },
    { from: 'roMaterialId', table: 'ro_material' },
    { from: 'jurnalId', table: 'jurnal' },
    { from: 'armadaId', table: 'armada' },
    { from: 'createdById', table: 'users' },
  ],
  bkk: [
    { from: 'roId', table: 'ro' },
    { from: 'supplierId', table: 'suppliers' },
    { from: 'createdById', table: 'users' },
    { from: 'parentBkkId', table: 'bkk' },
  ],
  bkk_line: [
    { from: 'bkkId', table: 'bkk' },
    { from: 'jurnalMaterialId', table: 'jurnal_material' },
  ],
  invoice: [
    { from: 'roId', table: 'ro' },
    { from: 'customerId', table: 'customers' },
    { from: 'createdById', table: 'users' },
    { from: 'parentInvoiceId', table: 'invoice' },
  ],
  invoice_line: [
    { from: 'invoiceId', table: 'invoice' },
    { from: 'jurnalMaterialId', table: 'jurnal_material' },
  ],
  pph21_records: [
    { from: 'bkkId', table: 'bkk' },
    { from: 'vendorId', table: 'suppliers' },
  ],
  pph23_records: [
    { from: 'bkkId', table: 'bkk' },
    { from: 'vendorId', table: 'suppliers' },
  ],
  jurnal_audit_logs: [{ from: 'jurnalId', table: 'jurnal' }],
  bkk_audit_logs: [{ from: 'bkkId', table: 'bkk' }],
  invoice_audit_logs: [{ from: 'invoiceId', table: 'invoice' }],
  bkk_documents: [{ from: 'bkkId', table: 'bkk' }],
  invoice_documents: [{ from: 'invoiceId', table: 'invoice' }],
};

/**
 * Run Section 18.2 pre-flight checks on an open legacy database.
 */
export function runPreflightChecks(db) {
  return {
    nonM3Materials: db
      .prepare("SELECT id, name, defaultUnit FROM materials WHERE defaultUnit IS NOT NULL AND lower(defaultUnit) <> 'm3'")
      .all(),
    itemTypes: db.prepare('SELECT itemType, COUNT(*) AS count FROM materials GROUP BY itemType').all(),
    jasaAngkutItems: db.prepare("SELECT id, name FROM materials WHERE itemType = 'JASA_ANGKUT'").all(),
    incompleteSuppliers: db
      .prepare(
        "SELECT id, name FROM suppliers WHERE aktif = 1 AND (bank IS NULL OR trim(bank) = '' OR noRekening IS NULL OR trim(noRekening) = '' OR rekeningAtasNama IS NULL OR trim(rekeningAtasNama) = '')"
      )
      .all(),
    legacySupplierBankAccounts: db
      .prepare(
        'SELECT ba.supplierId, ba.bank, ba.nomorRekening, ba.rekeningAtasNama, s.bank AS sBank, s.noRekening AS sNo FROM bank_accounts ba LEFT JOIN suppliers s ON s.id = ba.supplierId WHERE ba.supplierId IS NOT NULL'
      )
      .all(),
    users: db.prepare('SELECT id, name, email, role, roleLabel, aktif FROM users ORDER BY role, name').all(),
    activeSupplierMaterialCount: db
      .prepare('SELECT COUNT(*) AS count FROM supplier_materials WHERE aktif = 1')
      .get().count,
    duplicateNopol: db.prepare('SELECT nopol, COUNT(*) AS count FROM armada GROUP BY nopol HAVING COUNT(*) > 1').all(),
    duplicateSupplierCode: db
      .prepare('SELECT idProgram, COUNT(*) AS count FROM suppliers WHERE idProgram IS NOT NULL GROUP BY idProgram HAVING COUNT(*) > 1')
      .all(),
  };
}

/**
 * Run Section 18.4 post-migration verification checks and throw if any invariant fails.
 */
export function verifyMigratedDb(db) {
  db.exec('PRAGMA foreign_keys = ON;');
  const fkErrors = db.prepare('PRAGMA foreign_key_check').all();
  if (fkErrors.length > 0) {
    throw new Error(`PRAGMA foreign_key_check failed: ${JSON.stringify(fkErrors)}`);
  }
  const integrity = db.prepare('PRAGMA integrity_check').all();
  if (integrity.length !== 1 || integrity[0].integrity_check !== 'ok') {
    throw new Error(`PRAGMA integrity_check failed: ${JSON.stringify(integrity)}`);
  }

  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all()
    .map((r) => r.name);

  for (const expected of EXPECTED_TABLES) {
    if (!tables.includes(expected)) {
      throw new Error(`Missing expected table after migration: ${expected}`);
    }
  }
  if (tables.length !== EXPECTED_TABLES.length) {
    throw new Error(`Unexpected table list after migration: ${tables.join(', ')}`);
  }

  const views = db.prepare("SELECT name FROM sqlite_master WHERE type='view'").all();
  if (views.length > 0) {
    throw new Error(`Expected no views after migration, found: ${views.map((v) => v.name).join(', ')}`);
  }

  const roCount = db.prepare('SELECT COUNT(*) AS c FROM ro').get().c;
  const sjCount = db.prepare('SELECT COUNT(*) AS c FROM surat_jalan').get().c;
  const jrnCount = db.prepare('SELECT COUNT(*) AS c FROM jurnal').get().c;
  if (roCount !== 0 || sjCount !== 0 || jrnCount !== 0) {
    throw new Error(`Expected empty transactional tables, got ro=${roCount}, sj=${sjCount}, jurnal=${jrnCount}`);
  }

  const userSummary = db.prepare('SELECT role, status, COUNT(*) AS count FROM users GROUP BY role, status').all();
  const hasSuperadmin = userSummary.some((u) => u.role === 'SUPERADMIN' && u.status === 'APPROVED' && u.count > 0);
  if (!hasSuperadmin) {
    throw new Error('Expected at least one APPROVED SUPERADMIN user after migration');
  }
  const invalidUsers = userSummary.filter(
    (u) => !['ADMIN', 'SUPERADMIN'].includes(u.role) || !['PENDING', 'APPROVED', 'REJECTED'].includes(u.status)
  );
  if (invalidUsers.length > 0) {
    throw new Error(`Invalid user role/status after migration: ${JSON.stringify(invalidUsers)}`);
  }

  const nonM3 = db
    .prepare("SELECT id, name, defaultUnit FROM materials WHERE defaultUnit IS NOT NULL AND lower(defaultUnit) <> 'm3'")
    .all();
  if (nonM3.length > 0) {
    throw new Error(`Found non-m3 materials after migration: ${JSON.stringify(nonM3)}`);
  }

  for (const [tableName, expectedFks] of Object.entries(EXPECTED_FOREIGN_KEYS)) {
    const actualFks = db.prepare(`PRAGMA foreign_key_list("${tableName}")`).all();
    for (const exp of expectedFks) {
      const match = actualFks.find((fk) => fk.from === exp.from && fk.table === exp.table);
      if (!match) {
        throw new Error(`Missing FK on ${tableName}.${exp.from} -> ${exp.table}`);
      }
    }
  }

  const triggers = db
    .prepare("SELECT name FROM sqlite_master WHERE type='trigger' ORDER BY name")
    .all()
    .map((r) => r.name);

  const unhashed = db
    .prepare('SELECT id, email, password FROM users')
    .all()
    .filter((u) => !isHashedPassword(u.password));
  if (unhashed.length > 0) {
    throw new Error(`Found unhashed user passwords after migration: ${unhashed.map((u) => u.email).join(', ')}`);
  }

  return {
    tables,
    triggerCount: triggers.length,
    triggers,
    userSummary,
    integrity: 'ok',
  };
}

/**
 * Apply the redesign migration atomically to a target SQLite database file.
 * Refuses to run on production server/data/ptbas.db unless confirmDestructiveProduction is true.
 */
export function runMigration({
  dbPath,
  sqlPath = DEFAULT_MIGRATION_SQL_PATH,
  uploadsDir = null,
  cleanUploads = false,
  confirmDestructiveProduction = false,
} = {}) {
  const resolvedDbPath = path.resolve(dbPath);
  if (resolvedDbPath === PRODUCTION_DB_PATH && !confirmDestructiveProduction) {
    throw new Error(
      'SAFETY BLOCK: Refusing to migrate production server/data/ptbas.db without explicit confirmDestructiveProduction approval.'
    );
  }
  if (!fs.existsSync(resolvedDbPath)) {
    throw new Error(`Target database does not exist: ${resolvedDbPath}`);
  }

  const rawSql = fs.readFileSync(sqlPath, 'utf8');
  const innerSql = rawSql
    .replace(/^\s*PRAGMA\s+foreign_keys\s*=\s*(OFF|ON)\s*;\s*$/gim, '')
    .replace(/^\s*BEGIN\s+IMMEDIATE\s*;\s*$/gim, '')
    .replace(/^\s*COMMIT\s*;\s*$/gim, '')
    .replace(/^\s*PRAGMA\s+foreign_key_check\s*;\s*$/gim, '')
    .replace(/^\s*PRAGMA\s+integrity_check\s*;\s*$/gim, '');

  const db = new DatabaseSync(resolvedDbPath);
  try {
    const hasLegacyRo = db
      .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='received_order'")
      .get();
    if (!hasLegacyRo) {
      throw new Error('Expected legacy table received_order before migration; aborting.');
    }

    const preflight = runPreflightChecks(db);

    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA busy_timeout = 5000;');
    db.exec('PRAGMA foreign_keys = OFF;');

    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(innerSql);

      // Hash any plaintext passwords in the same migration transaction
      const users = db.prepare('SELECT id, password FROM users').all();
      const updatePwd = db.prepare('UPDATE users SET password = ? WHERE id = ?');
      for (const u of users) {
        if (!isHashedPassword(u.password)) {
          updatePwd.run(hashPassword(u.password), u.id);
        }
      }

      db.exec('COMMIT;');
    } catch (txErr) {
      db.exec('ROLLBACK;');
      throw txErr;
    }

    db.exec('PRAGMA foreign_keys = ON;');
    const verification = verifyMigratedDb(db);

    let removedFiles = 0;
    if (cleanUploads && uploadsDir) {
      for (const sub of ['bkk', 'invoices']) {
        const subDir = path.join(uploadsDir, sub);
        if (fs.existsSync(subDir)) {
          for (const entry of fs.readdirSync(subDir)) {
            const full = path.join(subDir, entry);
            if (fs.statSync(full).isFile()) {
              fs.unlinkSync(full);
              removedFiles += 1;
            }
          }
        }
      }
    }

    return { preflight, verification, removedFiles };
  } finally {
    db.close();
  }
}

// CLI entry point: `node server/migrate.js --dry-run`
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const args = process.argv.slice(2);
  const isDryRun = args.includes('--dry-run');
  const applyProd = args.includes('--apply-production') && args.includes('--confirm-d33');

  if (isDryRun) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ptbas-mig-dryrun-'));
    const copyDb = path.join(tmpDir, 'ptbas_copy.db');
    // Safely snapshot production DB (including WAL) using VACUUM INTO
    const srcDb = new DatabaseSync(PRODUCTION_DB_PATH, { readOnly: true });
    srcDb.exec(`VACUUM INTO '${copyDb.replace(/'/g, "''")}'`);
    srcDb.close();

    const tmpUploads = path.join(tmpDir, 'uploads');
    const prodUploads = path.join(__dirname, 'data', 'uploads');
    if (fs.existsSync(prodUploads)) {
      fs.cpSync(prodUploads, tmpUploads, { recursive: true });
    }

    const result = runMigration({
      dbPath: copyDb,
      uploadsDir: tmpUploads,
      cleanUploads: true,
    });
    console.log(JSON.stringify({ mode: 'dry-run', copyDb, ...result }, null, 2));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } else if (applyProd) {
    const backupPath = path.join(__dirname, 'data', `ptbas_pre_migration_${Date.now()}.db`);
    const srcDb = new DatabaseSync(PRODUCTION_DB_PATH, { readOnly: true });
    srcDb.exec(`VACUUM INTO '${backupPath.replace(/'/g, "''")}'`);
    srcDb.close();

    const result = runMigration({
      dbPath: PRODUCTION_DB_PATH,
      uploadsDir: path.join(__dirname, 'data', 'uploads'),
      cleanUploads: true,
      confirmDestructiveProduction: true,
    });
    console.log(JSON.stringify({ mode: 'production', backupPath, ...result }, null, 2));
  } else {
    console.error('Usage: node server/migrate.js --dry-run');
    console.error('   or: node server/migrate.js --apply-production --confirm-d33');
    process.exit(1);
  }
}
