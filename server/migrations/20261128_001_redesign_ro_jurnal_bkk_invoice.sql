-- Migration 001: Redesign RO, Jurnal, GI, BKK, Invoice schema (D-33 destructive transactional reset)
-- Source of truth: IMPLEMENTATION_PLAN.md Sections 8.2, 8.3, 10.1, 10.2, 18.3

PRAGMA foreign_keys = OFF;
BEGIN IMMEDIATE;

-- 1) Drop legacy transactional objects (D-33)
DROP VIEW    IF EXISTS pre_orders;
DROP TRIGGER IF EXISTS trg_received_order_id;
DROP TRIGGER IF EXISTS trg_surat_jalan_id;
DROP TABLE   IF EXISTS pph21_records;
DROP TABLE   IF EXISTS pph23_records;
DROP TABLE   IF EXISTS bkk_audit_logs;
DROP TABLE   IF EXISTS bkk_documents;
DROP TABLE   IF EXISTS invoice_audit_logs;
DROP TABLE   IF EXISTS invoice_documents;
DROP TABLE   IF EXISTS jurnal_audit_logs;
DROP TABLE   IF EXISTS bkk;
DROP TABLE   IF EXISTS invoices;
DROP TABLE   IF EXISTS jurnal_gi;
DROP TABLE   IF EXISTS surat_jalan;
DROP TABLE   IF EXISTS received_order;

-- 2) Normalize master tables before adding triggers
UPDATE materials SET defaultUnit = 'm3' WHERE id = 'mat-3';
UPDATE materials SET defaultUnit = 'm3', aktif = 0 WHERE id = 'mat-7';
UPDATE materials SET defaultUnit = 'm3' WHERE defaultUnit IS NOT NULL AND lower(defaultUnit) <> 'm3';
UPDATE materials
   SET itemType = CASE
     WHEN UPPER(COALESCE(itemType, '')) = 'JASA_ANGKUT'
       OR LOWER(COALESCE(category, '')) = 'jasa'
       OR UPPER(name) LIKE '%JASA ANGKUT%'
     THEN 'JASA_ANGKUT'
     ELSE 'MATERIAL'
   END
 WHERE itemType IS NULL OR itemType NOT IN ('MATERIAL', 'JASA_ANGKUT');

-- 3) users: account approval columns and role mapping
ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'PENDING';
ALTER TABLE users ADD COLUMN approvedBy TEXT;
ALTER TABLE users ADD COLUMN approvedAt TEXT;

UPDATE users
   SET role = 'SUPERADMIN', roleLabel = 'Super Admin'
 WHERE lower(role) = 'superadmin' OR id = 'usr-1' OR lower(email) = 'superadmin@ptbas.co.id';

UPDATE users
   SET role = 'ADMIN', roleLabel = 'Admin'
 WHERE role <> 'SUPERADMIN';

UPDATE users
   SET status = CASE WHEN aktif = 1 THEN 'APPROVED' ELSE 'PENDING' END,
       approvedBy = CASE WHEN aktif = 1 THEN 'MIGRATION' ELSE NULL END,
       approvedAt = CASE WHEN aktif = 1 THEN datetime('now','+7 hours') ELSE NULL END;

-- 4) Create target transactional tables (Section 8.3)
CREATE TABLE ro (
  id                  BIGINT       PRIMARY KEY,
  nomorRO             VARCHAR(100) NOT NULL UNIQUE,
  nomorPoCustomer     VARCHAR(100) UNIQUE,
  customerId          INT          NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  supplierId          INT          REFERENCES suppliers(id) ON DELETE RESTRICT,
  tanggalRO           TEXT    NOT NULL,
  tanggalMulaiKontrak TEXT    NOT NULL,
  jenisRO             TEXT    NOT NULL CHECK (jenisRO IN ('JASA_ANGKUT_MATERIAL','MATERIAL_SAJA','JASA_ANGKUT_SAJA')),
  bentukMuatan        TEXT    NOT NULL DEFAULT 'CURAH' CHECK (bentukMuatan IN ('CURAH','BORONG')),
  "top"               TEXT,
  mataUang            TEXT,
  jenisWajibPajak     TEXT,
  status              TEXT    NOT NULL DEFAULT 'MENUNGGU_APPROVAL'
                      CHECK (status IN ('MENUNGGU_APPROVAL','APPROVED','REJECTED','SELESAI')),
  createdById         INTEGER REFERENCES users(id) ON DELETE RESTRICT,
  createdBy           TEXT    NOT NULL,
  createdAt           TEXT    NOT NULL,
  approvedBy          TEXT,
  approvedAt          TEXT,
  rejectionReason     TEXT,
  selesaiAt           TEXT
);

CREATE TABLE ro_material (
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

CREATE TABLE jurnal (
  id          BIGINT  PRIMARY KEY,
  roId        BIGINT  NOT NULL REFERENCES ro(id) ON DELETE RESTRICT,
  tanggal     TEXT    NOT NULL,
  statusLock  TEXT    NOT NULL DEFAULT 'OPEN' CHECK (statusLock IN ('OPEN','LOCKED')),
  lockedBy    TEXT,
  lockedAt    TEXT,
  lockMode    TEXT    CHECK (lockMode IS NULL OR lockMode IN ('MANUAL','OTOMATIS')),
  giRecap     TEXT,
  createdAt   TEXT    NOT NULL,
  updatedAt   TEXT    NOT NULL,
  UNIQUE (roId, tanggal),
  CHECK (statusLock = 'OPEN' OR lockedAt IS NOT NULL)
);

CREATE TABLE jurnal_material (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  jurnalId       BIGINT  NOT NULL REFERENCES jurnal(id) ON DELETE RESTRICT,
  roMaterialId   INTEGER NOT NULL REFERENCES ro_material(id) ON DELETE RESTRICT,
  jumlahSj       INTEGER NOT NULL DEFAULT 0 CHECK (jumlahSj >= 0),
  volumeX100     INTEGER NOT NULL DEFAULT 0 CHECK (volumeX100 >= 0),
  hargaBeliX100  INTEGER NOT NULL CHECK (hargaBeliX100 >= 0),
  hargaJualX100  INTEGER NOT NULL CHECK (hargaJualX100 >= 0),
  nominalBeli    INTEGER NOT NULL CHECK (nominalBeli >= 0),
  nominalJual    INTEGER NOT NULL CHECK (nominalJual >= 0),
  UNIQUE (jurnalId, roMaterialId)
);

CREATE TABLE surat_jalan (
  id               BIGINT       PRIMARY KEY,
  nomorSuratJalan  VARCHAR(100) UNIQUE,
  nomorNota        VARCHAR(100) CHECK (nomorNota IS NULL OR length(trim(nomorNota)) > 0),
  roId             BIGINT       NOT NULL REFERENCES ro(id) ON DELETE RESTRICT,
  roMaterialId     INTEGER      NOT NULL REFERENCES ro_material(id) ON DELETE RESTRICT,
  jurnalId         BIGINT       NOT NULL REFERENCES jurnal(id) ON DELETE RESTRICT,
  tanggalGi        TEXT    NOT NULL,
  tanggalDibuat    TEXT    NOT NULL,
  armadaId         INTEGER REFERENCES armada(id) ON DELETE RESTRICT,
  nopol            TEXT    NOT NULL,
  driver           TEXT,
  panjangCm        REAL,
  lebarCm          REAL,
  tinggiCm         REAL,
  koreksiTinggiCm  REAL,
  volumeX100       INTEGER NOT NULL CHECK (volumeX100 > 0),
  status           TEXT    NOT NULL DEFAULT 'SEMENTARA' CHECK (status IN ('SEMENTARA','RESMI','DIBATALKAN')),
  createdById      INTEGER REFERENCES users(id) ON DELETE RESTRICT,
  createdBy        TEXT    NOT NULL,
  cancelledBy      TEXT,
  cancelledAt      TEXT,
  cancelReason     TEXT
);

CREATE TABLE doc_sequence (
  jenis       TEXT    NOT NULL CHECK (jenis IN ('RO','SJ','CO','INV','BP21','BP23','FIN','JRN')),
  periode     TEXT    NOT NULL CHECK (length(periode) = 7),
  lastNumber  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (jenis, periode)
);

CREATE TABLE bkk (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  nomorBKK           TEXT    NOT NULL UNIQUE,
  roId               BIGINT  NOT NULL REFERENCES ro(id) ON DELETE RESTRICT,
  supplierId         INT     NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
  tanggal            TEXT    NOT NULL,
  bank               TEXT    NOT NULL CHECK (length(trim(bank)) > 0),
  noRekening         TEXT    NOT NULL CHECK (length(trim(noRekening)) > 0),
  rekeningAtasNama   TEXT    NOT NULL CHECK (length(trim(rekeningAtasNama)) > 0),
  penerima           TEXT,
  rekeningSumber     TEXT,
  subDetail          TEXT,
  totalBruto         INTEGER NOT NULL CHECK (totalBruto >= 0),
  totalPotonganPph   INTEGER NOT NULL DEFAULT 0 CHECK (totalPotonganPph >= 0),
  totalNetto         INTEGER NOT NULL CHECK (totalNetto >= 0),
  status             TEXT    NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','DITOLAK','DITARIK')),
  tanggalLunas       TEXT,
  createdById        INTEGER REFERENCES users(id) ON DELETE RESTRICT,
  createdBy          TEXT    NOT NULL,
  createdAt          TEXT    NOT NULL,
  approvedBy         TEXT,
  approvedAt         TEXT,
  rejectionReason    TEXT,
  withdrawnBy        TEXT,
  withdrawnAt        TEXT,
  parentBkkId        INTEGER REFERENCES bkk(id) ON DELETE RESTRICT,
  journalUploaded    INTEGER NOT NULL DEFAULT 0 CHECK (journalUploaded IN (0,1)),
  journalUploadedAt  TEXT,
  journalUploadedBy  TEXT,
  journalCommandRef  TEXT,
  financeUploaded    INTEGER NOT NULL DEFAULT 0 CHECK (financeUploaded IN (0,1)),
  financeUploadedAt  TEXT,
  financeUploadedBy  TEXT,
  financeCommandRef  TEXT,
  journalBkkRef          VARCHAR(100),
  financeSyncStatus      VARCHAR(32) NOT NULL DEFAULT 'NONE',
  financeRejectionReason TEXT,
  financeRejectedBy      TEXT,
  financeRejectedAt      TEXT,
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

CREATE TABLE bkk_line (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  bkkId             INTEGER NOT NULL REFERENCES bkk(id) ON DELETE RESTRICT,
  jurnalMaterialId  INTEGER NOT NULL REFERENCES jurnal_material(id) ON DELETE RESTRICT,
  tanggalJurnal     TEXT    NOT NULL,
  materialNama      TEXT    NOT NULL,
  itemType          TEXT    NOT NULL CHECK (itemType IN ('MATERIAL','JASA_ANGKUT')),
  volumeX100        INTEGER NOT NULL CHECK (volumeX100 > 0),
  hargaSatuanX100   INTEGER NOT NULL CHECK (hargaSatuanX100 >= 0),
  jumlahBruto       INTEGER NOT NULL CHECK (jumlahBruto >= 0),
  jenisPajak        TEXT    NOT NULL DEFAULT 'NONE' CHECK (jenisPajak IN ('NONE','PPH21','PPH23')),
  tarifPphBp        INTEGER NOT NULL DEFAULT 0 CHECK (tarifPphBp >= 0),
  potonganPph       INTEGER NOT NULL DEFAULT 0 CHECK (potonganPph >= 0),
  aktif             INTEGER NOT NULL DEFAULT 1 CHECK (aktif IN (0,1))
);

CREATE TABLE invoice (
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
  parentInvoiceId    INTEGER REFERENCES invoice(id) ON DELETE RESTRICT,
  CHECK (totalTagihan = totalDpp + totalPpn - totalPph),
  CHECK (statusBayar = 'BELUM_DIBAYAR' OR (status = 'APPROVED' AND tanggalBayar IS NOT NULL))
);

CREATE TABLE invoice_line (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  invoiceId         INTEGER NOT NULL REFERENCES invoice(id) ON DELETE RESTRICT,
  jurnalMaterialId  INTEGER NOT NULL REFERENCES jurnal_material(id) ON DELETE RESTRICT,
  tanggalJurnal     TEXT    NOT NULL,
  materialNama      TEXT    NOT NULL,
  itemType          TEXT    NOT NULL CHECK (itemType IN ('MATERIAL','JASA_ANGKUT')),
  volumeX100        INTEGER NOT NULL CHECK (volumeX100 > 0),
  hargaSatuanX100   INTEGER NOT NULL CHECK (hargaSatuanX100 >= 0),
  dpp               INTEGER NOT NULL CHECK (dpp >= 0),
  tarifPpnBp        INTEGER NOT NULL DEFAULT 0 CHECK (tarifPpnBp >= 0),
  ppnNominal        INTEGER NOT NULL DEFAULT 0 CHECK (ppnNominal >= 0),
  tarifPphBp        INTEGER NOT NULL DEFAULT 0 CHECK (tarifPphBp >= 0),
  pphNominal        INTEGER NOT NULL DEFAULT 0 CHECK (pphNominal >= 0),
  aktif             INTEGER NOT NULL DEFAULT 1 CHECK (aktif IN (0,1))
);

CREATE TABLE pph23_records (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  tanggal        TEXT    NOT NULL,
  noBuktiPotong  TEXT    NOT NULL UNIQUE,
  noBkk          TEXT,
  bkkId          INTEGER NOT NULL REFERENCES bkk(id) ON DELETE RESTRICT,
  vendor         TEXT    NOT NULL,
  vendorId       INT     REFERENCES suppliers(id) ON DELETE RESTRICT,
  npwpNik        TEXT,
  objekPajak     TEXT,
  kategori       TEXT,
  tarifBp        INTEGER NOT NULL DEFAULT 200,
  dpp            INTEGER NOT NULL DEFAULT 0,
  potonganPph    INTEGER NOT NULL DEFAULT 0,
  nettoBkk       INTEGER NOT NULL DEFAULT 0,
  statusBupot    TEXT    NOT NULL DEFAULT 'TERBIT',
  created_at     TEXT
);

CREATE TABLE pph21_records (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  tanggal        TEXT    NOT NULL,
  noBuktiPotong  TEXT    NOT NULL UNIQUE,
  noBkk          TEXT,
  bkkId          INTEGER NOT NULL REFERENCES bkk(id) ON DELETE RESTRICT,
  vendor         TEXT    NOT NULL,
  vendorId       INT     REFERENCES suppliers(id) ON DELETE RESTRICT,
  npwpNik        TEXT,
  objekPajak     TEXT,
  kategori       TEXT,
  tarifBp        INTEGER NOT NULL DEFAULT 250,
  dpp            INTEGER NOT NULL DEFAULT 0,
  potonganPph    INTEGER NOT NULL DEFAULT 0,
  nettoBkk       INTEGER NOT NULL DEFAULT 0,
  statusBupot    TEXT    NOT NULL DEFAULT 'TERBIT',
  created_at     TEXT
);

CREATE TABLE jurnal_audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  jurnalId INTEGER NOT NULL REFERENCES jurnal(id) ON DELETE RESTRICT,
  action TEXT NOT NULL, actorId INTEGER, actorName TEXT NOT NULL, actorRole TEXT NOT NULL,
  reason TEXT, details TEXT, "timestamp" TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE bkk_audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bkkId INTEGER NOT NULL REFERENCES bkk(id) ON DELETE RESTRICT,
  action TEXT NOT NULL, actorId INTEGER, actorName TEXT NOT NULL, actorRole TEXT NOT NULL,
  reason TEXT, details TEXT, "timestamp" TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE invoice_audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoiceId INTEGER NOT NULL REFERENCES invoice(id) ON DELETE RESTRICT,
  action TEXT NOT NULL, actorId INTEGER, actorName TEXT NOT NULL, actorRole TEXT NOT NULL,
  reason TEXT, details TEXT, "timestamp" TEXT NOT NULL, created_at TEXT NOT NULL
);

CREATE TABLE bkk_documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bkkId INTEGER NOT NULL REFERENCES bkk(id) ON DELETE RESTRICT,
  version INTEGER NOT NULL DEFAULT 1, fileName TEXT NOT NULL, originalName TEXT NOT NULL,
  filePath TEXT NOT NULL, fileSize INTEGER DEFAULT 0, fileType TEXT, notes TEXT,
  status TEXT NOT NULL DEFAULT 'DRAFT', uploadedBy TEXT NOT NULL, uploadedAt TEXT NOT NULL,
  verifiedBy TEXT, verifiedAt TEXT, rejectionReason TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE invoice_documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoiceId INTEGER NOT NULL REFERENCES invoice(id) ON DELETE RESTRICT,
  version INTEGER NOT NULL DEFAULT 1, fileName TEXT NOT NULL, originalName TEXT NOT NULL,
  filePath TEXT NOT NULL, fileSize INTEGER DEFAULT 0, fileType TEXT, notes TEXT,
  status TEXT NOT NULL DEFAULT 'DRAFT', uploadedBy TEXT NOT NULL, uploadedAt TEXT NOT NULL,
  verifiedBy TEXT, verifiedAt TEXT, rejectionReason TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);

-- 5) Indexes (Section 10.1 + optional master hardening)
CREATE UNIQUE INDEX ux_bkk_line_active     ON bkk_line(jurnalMaterialId)     WHERE aktif = 1;
CREATE UNIQUE INDEX ux_invoice_line_active ON invoice_line(jurnalMaterialId) WHERE aktif = 1;
CREATE UNIQUE INDEX ux_ro_material_root    ON ro_material(roId, materialId)  WHERE parentRoMaterialId IS NULL;
CREATE UNIQUE INDEX ux_ro_material_child   ON ro_material(parentRoMaterialId) WHERE parentRoMaterialId IS NOT NULL;
CREATE UNIQUE INDEX ux_sj_nomor_nota       ON surat_jalan(nomorNota)         WHERE nomorNota IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_armada_nopol ON armada(nopol);
CREATE UNIQUE INDEX IF NOT EXISTS ux_suppliers_idProgram ON suppliers(idProgram) WHERE idProgram IS NOT NULL AND trim(idProgram) <> '';

CREATE INDEX idx_ro_status            ON ro(status);
CREATE INDEX idx_ro_customer          ON ro(customerId);
CREATE INDEX idx_ro_supplier          ON ro(supplierId);
CREATE INDEX idx_ro_material_ro       ON ro_material(roId);
CREATE INDEX idx_jurnal_status        ON jurnal(statusLock, tanggal);
CREATE INDEX idx_jm_romaterial        ON jurnal_material(roMaterialId);
CREATE INDEX idx_sj_jurnal            ON surat_jalan(jurnalId);
CREATE INDEX idx_sj_romaterial_status ON surat_jalan(roMaterialId, status);
CREATE INDEX idx_sj_ro                ON surat_jalan(roId);
CREATE INDEX idx_bkk_ro_status        ON bkk(roId, status);
CREATE INDEX idx_bkk_line_bkk         ON bkk_line(bkkId);
CREATE INDEX idx_invoice_ro_status    ON invoice(roId, status);
CREATE INDEX idx_invoice_line_invoice ON invoice_line(invoiceId);
CREATE INDEX idx_pph21_tanggal        ON pph21_records(tanggal);
CREATE INDEX idx_pph23_tanggal        ON pph23_records(tanggal);
CREATE INDEX idx_bkk_audit_bkkId      ON bkk_audit_logs(bkkId);
CREATE INDEX idx_bkk_audit_timestamp  ON bkk_audit_logs("timestamp");
CREATE INDEX idx_invoice_audit_invId  ON invoice_audit_logs(invoiceId);
CREATE INDEX idx_invoice_audit_ts     ON invoice_audit_logs("timestamp");
CREATE INDEX idx_jurnal_audit_jurnal  ON jurnal_audit_logs(jurnalId);
CREATE INDEX idx_bkk_docs_bkkId       ON bkk_documents(bkkId);
CREATE INDEX idx_invoice_docs_invId   ON invoice_documents(invoiceId);

-- 6) Triggers (Sections 8.2 and 10.2)

-- Master guards
CREATE TRIGGER trg_users_ins_guard BEFORE INSERT ON users
WHEN NEW.role NOT IN ('ADMIN','SUPERADMIN') OR NEW.status NOT IN ('PENDING','APPROVED','REJECTED')
BEGIN SELECT RAISE(ABORT, 'invalid users.role or users.status'); END;

CREATE TRIGGER trg_users_upd_guard BEFORE UPDATE OF role, status ON users
WHEN NEW.role NOT IN ('ADMIN','SUPERADMIN') OR NEW.status NOT IN ('PENDING','APPROVED','REJECTED')
BEGIN SELECT RAISE(ABORT, 'invalid users.role or users.status'); END;

CREATE TRIGGER trg_materials_ins_guard BEFORE INSERT ON materials
WHEN (NEW.defaultUnit IS NOT NULL AND lower(NEW.defaultUnit) <> 'm3')
  OR (NEW.itemType IS NOT NULL AND NEW.itemType NOT IN ('MATERIAL','JASA_ANGKUT'))
BEGIN SELECT RAISE(ABORT, 'materials: unit must be m3; itemType must be MATERIAL or JASA_ANGKUT'); END;

CREATE TRIGGER trg_materials_upd_guard BEFORE UPDATE OF defaultUnit, itemType ON materials
WHEN (NEW.defaultUnit IS NOT NULL AND lower(NEW.defaultUnit) <> 'm3')
  OR (NEW.itemType IS NOT NULL AND NEW.itemType NOT IN ('MATERIAL','JASA_ANGKUT'))
BEGIN SELECT RAISE(ABORT, 'materials: unit must be m3; itemType must be MATERIAL or JASA_ANGKUT'); END;

-- RO immutability after approval
CREATE TRIGGER trg_ro_before_update BEFORE UPDATE ON ro
BEGIN
  SELECT RAISE(ABORT,'approved or finished RO terms are immutable')
    WHERE OLD.status IN ('APPROVED','SELESAI')
      AND (NEW.nomorRO IS NOT OLD.nomorRO OR NEW.customerId IS NOT OLD.customerId
           OR NEW.supplierId IS NOT OLD.supplierId OR NEW.tanggalRO IS NOT OLD.tanggalRO
           OR NEW.tanggalMulaiKontrak IS NOT OLD.tanggalMulaiKontrak
           OR NEW.jenisRO IS NOT OLD.jenisRO OR NEW.bentukMuatan IS NOT OLD.bentukMuatan
           OR NEW."top" IS NOT OLD."top" OR NEW.mataUang IS NOT OLD.mataUang
           OR NEW.jenisWajibPajak IS NOT OLD.jenisWajibPajak
           OR NEW.createdById IS NOT OLD.createdById);
  SELECT RAISE(ABORT,'rejected RO is final') WHERE OLD.status = 'REJECTED' AND NEW.status IS NOT OLD.status;
  SELECT RAISE(ABORT,'invalid RO status transition')
    WHERE (OLD.status = 'APPROVED' AND NEW.status NOT IN ('APPROVED','SELESAI'))
       OR (OLD.status = 'SELESAI'  AND NEW.status NOT IN ('SELESAI','APPROVED'));
  SELECT RAISE(ABORT,'rejection reason is required')
    WHERE NEW.status = 'REJECTED' AND (NEW.rejectionReason IS NULL OR trim(NEW.rejectionReason) = '');
END;

CREATE TRIGGER trg_ro_material_before_update BEFORE UPDATE ON ro_material
WHEN (SELECT status FROM ro WHERE id = OLD.roId) <> 'MENUNGGU_APPROVAL'
BEGIN SELECT RAISE(ABORT,'ro_material is immutable after RO decision'); END;

-- GI guards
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

CREATE TRIGGER trg_sj_before_update BEFORE UPDATE ON surat_jalan
BEGIN
  SELECT RAISE(ABORT,'cancelled GI is final') WHERE OLD.status = 'DIBATALKAN';
  SELECT RAISE(ABORT,'RESMI GI is immutable')
    WHERE OLD.status = 'RESMI'
      AND (NEW.volumeX100 IS NOT OLD.volumeX100 OR NEW.tanggalGi IS NOT OLD.tanggalGi
           OR NEW.jurnalId IS NOT OLD.jurnalId OR NEW.roMaterialId IS NOT OLD.roMaterialId);
  SELECT RAISE(ABORT,'invalid GI status transition')
    WHERE (OLD.status = 'SEMENTARA' AND NEW.status NOT IN ('SEMENTARA','RESMI','DIBATALKAN'))
       OR (OLD.status = 'RESMI'     AND NEW.status NOT IN ('RESMI','DIBATALKAN'));
  SELECT RAISE(ABORT,'cannot cancel a RESMI GI while its jurnal is LOCKED')
    WHERE OLD.status = 'RESMI' AND NEW.status = 'DIBATALKAN'
      AND (SELECT statusLock FROM jurnal WHERE id = OLD.jurnalId) = 'LOCKED';
  SELECT RAISE(ABORT,'cancel reason is required')
    WHERE NEW.status = 'DIBATALKAN' AND (NEW.cancelReason IS NULL OR trim(NEW.cancelReason) = '');
END;

-- Jurnal guards
CREATE TRIGGER trg_jurnal_identity_guard BEFORE UPDATE OF roId, tanggal ON jurnal
BEGIN SELECT RAISE(ABORT,'jurnal roId and tanggal are immutable'); END;

CREATE TRIGGER trg_jurnal_unlock_guard BEFORE UPDATE OF statusLock ON jurnal
WHEN OLD.statusLock = 'LOCKED' AND NEW.statusLock = 'OPEN'
BEGIN
  SELECT RAISE(ABORT,'jurnal is in an active BKK')
    WHERE EXISTS (SELECT 1 FROM bkk_line bl JOIN jurnal_material jm ON jm.id = bl.jurnalMaterialId
                   WHERE jm.jurnalId = OLD.id AND bl.aktif = 1);
  SELECT RAISE(ABORT,'jurnal is in an active Invoice')
    WHERE EXISTS (SELECT 1 FROM invoice_line il JOIN jurnal_material jm ON jm.id = il.jurnalMaterialId
                   WHERE jm.jurnalId = OLD.id AND il.aktif = 1);
END;

CREATE TRIGGER trg_jm_before_update BEFORE UPDATE ON jurnal_material
WHEN EXISTS (SELECT 1 FROM bkk_line WHERE jurnalMaterialId = OLD.id AND aktif = 1)
  OR EXISTS (SELECT 1 FROM invoice_line WHERE jurnalMaterialId = OLD.id AND aktif = 1)
BEGIN SELECT RAISE(ABORT,'jurnal_material is frozen by an active document'); END;

-- BKK guards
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

CREATE TRIGGER trg_bkk_release_lines AFTER UPDATE OF status ON bkk
WHEN OLD.status = 'PENDING' AND NEW.status IN ('DITOLAK','DITARIK')
BEGIN UPDATE bkk_line SET aktif = 0 WHERE bkkId = NEW.id; END;

CREATE TRIGGER trg_bkk_line_before_insert BEFORE INSERT ON bkk_line
BEGIN
  SELECT RAISE(ABORT,'BKK is not PENDING') WHERE (SELECT status FROM bkk WHERE id = NEW.bkkId) <> 'PENDING';
  SELECT RAISE(ABORT,'jurnal is not LOCKED')
    WHERE (SELECT j.statusLock FROM jurnal_material jm JOIN jurnal j ON j.id = jm.jurnalId
            WHERE jm.id = NEW.jurnalMaterialId) <> 'LOCKED';
  SELECT RAISE(ABORT,'jurnal belongs to a different RO than the BKK')
    WHERE (SELECT j.roId FROM jurnal_material jm JOIN jurnal j ON j.id = jm.jurnalId
            WHERE jm.id = NEW.jurnalMaterialId) <> (SELECT roId FROM bkk WHERE id = NEW.bkkId);
END;

CREATE TRIGGER trg_bkk_line_before_update BEFORE UPDATE ON bkk_line
BEGIN
  SELECT RAISE(ABORT,'bkk_line content is immutable')
    WHERE NEW.bkkId IS NOT OLD.bkkId OR NEW.jurnalMaterialId IS NOT OLD.jurnalMaterialId
       OR NEW.volumeX100 IS NOT OLD.volumeX100 OR NEW.hargaSatuanX100 IS NOT OLD.hargaSatuanX100
       OR NEW.jumlahBruto IS NOT OLD.jumlahBruto OR NEW.jenisPajak IS NOT OLD.jenisPajak
       OR NEW.tarifPphBp IS NOT OLD.tarifPphBp OR NEW.potonganPph IS NOT OLD.potonganPph;
  SELECT RAISE(ABORT,'bkk_line cannot be re-activated') WHERE OLD.aktif = 0 AND NEW.aktif = 1;
END;

-- Invoice guards
CREATE TRIGGER trg_invoice_before_update BEFORE UPDATE ON invoice
BEGIN
  SELECT RAISE(ABORT,'invoice content is immutable')
    WHERE NEW.nomorInvoice IS NOT OLD.nomorInvoice OR NEW.roId IS NOT OLD.roId
       OR NEW.customerId IS NOT OLD.customerId OR NEW.tanggal IS NOT OLD.tanggal
       OR NEW.totalDpp IS NOT OLD.totalDpp OR NEW.totalPpn IS NOT OLD.totalPpn
       OR NEW.totalPph IS NOT OLD.totalPph OR NEW.totalTagihan IS NOT OLD.totalTagihan
       OR NEW.createdById IS NOT OLD.createdById;
  SELECT RAISE(ABORT,'invoice status is final') WHERE OLD.status <> 'PENDING' AND NEW.status IS NOT OLD.status;
  SELECT RAISE(ABORT,'rejection reason is required')
    WHERE NEW.status = 'DITOLAK' AND (NEW.rejectionReason IS NULL OR trim(NEW.rejectionReason) = '');
  SELECT RAISE(ABORT,'payment status and tax invoice number only exist on APPROVED invoices')
    WHERE NEW.status <> 'APPROVED' AND (NEW.statusBayar <> 'BELUM_DIBAYAR' OR NEW.nomorFakturPajak IS NOT NULL);
END;

CREATE TRIGGER trg_invoice_release_lines AFTER UPDATE OF status ON invoice
WHEN OLD.status = 'PENDING' AND NEW.status IN ('DITOLAK','DITARIK')
BEGIN UPDATE invoice_line SET aktif = 0 WHERE invoiceId = NEW.id; END;

CREATE TRIGGER trg_invoice_line_before_insert BEFORE INSERT ON invoice_line
BEGIN
  SELECT RAISE(ABORT,'invoice is not PENDING') WHERE (SELECT status FROM invoice WHERE id = NEW.invoiceId) <> 'PENDING';
  SELECT RAISE(ABORT,'jurnal is not LOCKED')
    WHERE (SELECT j.statusLock FROM jurnal_material jm JOIN jurnal j ON j.id = jm.jurnalId
            WHERE jm.id = NEW.jurnalMaterialId) <> 'LOCKED';
  SELECT RAISE(ABORT,'jurnal belongs to a different RO than the invoice')
    WHERE (SELECT j.roId FROM jurnal_material jm JOIN jurnal j ON j.id = jm.jurnalId
            WHERE jm.id = NEW.jurnalMaterialId) <> (SELECT roId FROM invoice WHERE id = NEW.invoiceId);
END;

CREATE TRIGGER trg_invoice_line_before_update BEFORE UPDATE ON invoice_line
BEGIN
  SELECT RAISE(ABORT,'invoice_line content is immutable')
    WHERE NEW.invoiceId IS NOT OLD.invoiceId OR NEW.jurnalMaterialId IS NOT OLD.jurnalMaterialId
       OR NEW.volumeX100 IS NOT OLD.volumeX100 OR NEW.hargaSatuanX100 IS NOT OLD.hargaSatuanX100
       OR NEW.dpp IS NOT OLD.dpp OR NEW.ppnNominal IS NOT OLD.ppnNominal OR NEW.pphNominal IS NOT OLD.pphNominal;
  SELECT RAISE(ABORT,'invoice_line cannot be re-activated') WHERE OLD.aktif = 0 AND NEW.aktif = 1;
END;

-- No hard deletes on transactional tables
CREATE TRIGGER trg_no_delete_ro BEFORE DELETE ON ro
BEGIN SELECT RAISE(ABORT,'rows of this table cannot be deleted'); END;
CREATE TRIGGER trg_no_delete_ro_material BEFORE DELETE ON ro_material
BEGIN SELECT RAISE(ABORT,'rows of this table cannot be deleted'); END;
CREATE TRIGGER trg_no_delete_jurnal BEFORE DELETE ON jurnal
BEGIN SELECT RAISE(ABORT,'rows of this table cannot be deleted'); END;
CREATE TRIGGER trg_no_delete_jurnal_material BEFORE DELETE ON jurnal_material
BEGIN SELECT RAISE(ABORT,'rows of this table cannot be deleted'); END;
CREATE TRIGGER trg_no_delete_surat_jalan BEFORE DELETE ON surat_jalan
BEGIN SELECT RAISE(ABORT,'rows of this table cannot be deleted'); END;
CREATE TRIGGER trg_no_delete_bkk BEFORE DELETE ON bkk
BEGIN SELECT RAISE(ABORT,'rows of this table cannot be deleted'); END;
CREATE TRIGGER trg_no_delete_bkk_line BEFORE DELETE ON bkk_line
BEGIN SELECT RAISE(ABORT,'rows of this table cannot be deleted'); END;
CREATE TRIGGER trg_no_delete_invoice BEFORE DELETE ON invoice
BEGIN SELECT RAISE(ABORT,'rows of this table cannot be deleted'); END;
CREATE TRIGGER trg_no_delete_invoice_line BEFORE DELETE ON invoice_line
BEGIN SELECT RAISE(ABORT,'rows of this table cannot be deleted'); END;
CREATE TRIGGER trg_no_delete_pph21 BEFORE DELETE ON pph21_records
BEGIN SELECT RAISE(ABORT,'rows of this table cannot be deleted'); END;
CREATE TRIGGER trg_no_delete_pph23 BEFORE DELETE ON pph23_records
BEGIN SELECT RAISE(ABORT,'rows of this table cannot be deleted'); END;

-- Append-only audit logs
CREATE TRIGGER trg_jurnal_audit_no_update BEFORE UPDATE ON jurnal_audit_logs
BEGIN SELECT RAISE(ABORT,'audit logs are append-only'); END;
CREATE TRIGGER trg_jurnal_audit_no_delete BEFORE DELETE ON jurnal_audit_logs
BEGIN SELECT RAISE(ABORT,'audit logs are append-only'); END;
CREATE TRIGGER trg_bkk_audit_no_update BEFORE UPDATE ON bkk_audit_logs
BEGIN SELECT RAISE(ABORT,'audit logs are append-only'); END;
CREATE TRIGGER trg_bkk_audit_no_delete BEFORE DELETE ON bkk_audit_logs
BEGIN SELECT RAISE(ABORT,'audit logs are append-only'); END;
CREATE TRIGGER trg_invoice_audit_no_update BEFORE UPDATE ON invoice_audit_logs
BEGIN SELECT RAISE(ABORT,'audit logs are append-only'); END;
CREATE TRIGGER trg_invoice_audit_no_delete BEFORE DELETE ON invoice_audit_logs
BEGIN SELECT RAISE(ABORT,'audit logs are append-only'); END;

COMMIT;
PRAGMA foreign_keys = ON;
PRAGMA foreign_key_check;
PRAGMA integrity_check;
