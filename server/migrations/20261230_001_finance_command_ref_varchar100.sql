-- Migration: 20261230_001_finance_command_ref_varchar100.sql
-- Changes bkk.financeCommandRef and bkk_finance_requests.financeCommandRef
-- from TEXT to VARCHAR(100) to match journalBkkRef and payload id_trx_keu contract.
-- Note: invoice.financeCommandRef is intentionally unchanged.

BEGIN IMMEDIATE;

PRAGMA foreign_keys = OFF;
PRAGMA legacy_alter_table = ON;

-- 1) Rebuild bkk_finance_requests with financeCommandRef VARCHAR(100)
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

-- 2) Rebuild bkk with financeCommandRef VARCHAR(100)
CREATE TABLE bkk_v100 (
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

INSERT INTO bkk_v100 (
  id, nomorBKK, roId, supplierId, tanggal, bank, noRekening, rekeningAtasNama,
  penerima, rekeningSumber, subDetail, totalBruto, totalPotonganPph, totalAdjustment, totalNetto,
  status, tanggalLunas, createdById, createdBy, createdAt, approvedBy, approvedAt,
  rejectionReason, withdrawnBy, withdrawnAt, parentBkkId,
  journalUploaded, journalUploadedAt, journalUploadedBy, journalCommandRef,
  financeUploaded, financeUploadedAt, financeUploadedBy, financeCommandRef,
  journalBkkRef, financeSyncStatus, financeRejectionReason, financeRejectedBy, financeRejectedAt,
  rekeningSumberAtasNama, nomorReferensiPembukuan, tanggalPembukuanTahap1, tanggalPembukuanTahap2,
  financeApprovedBy, financePaidDate, bookkeepingStage1Done, bookkeepingStage1At, bookkeepingStage1By,
  bookkeepingStage1ById, bookkeepingStage2Done, bookkeepingStage2At, bookkeepingStage2By, bookkeepingStage2ById
)
SELECT
  id, nomorBKK, roId, supplierId, tanggal, bank, noRekening, rekeningAtasNama,
  penerima, rekeningSumber, subDetail, totalBruto, totalPotonganPph, totalAdjustment, totalNetto,
  status, tanggalLunas, createdById, createdBy, createdAt, approvedBy, approvedAt,
  rejectionReason, withdrawnBy, withdrawnAt, parentBkkId,
  journalUploaded, journalUploadedAt, journalUploadedBy, journalCommandRef,
  financeUploaded, financeUploadedAt, financeUploadedBy, financeCommandRef,
  journalBkkRef, financeSyncStatus, financeRejectionReason, financeRejectedBy, financeRejectedAt,
  rekeningSumberAtasNama, nomorReferensiPembukuan, tanggalPembukuanTahap1, tanggalPembukuanTahap2,
  financeApprovedBy, financePaidDate, bookkeepingStage1Done, bookkeepingStage1At, bookkeepingStage1By,
  bookkeepingStage1ById, bookkeepingStage2Done, bookkeepingStage2At, bookkeepingStage2By, bookkeepingStage2ById
FROM bkk;

DROP TABLE bkk;
ALTER TABLE bkk_v100 RENAME TO bkk;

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

CREATE TRIGGER trg_bkk_release_lines AFTER UPDATE OF status ON bkk
WHEN OLD.status = 'PENDING' AND NEW.status IN ('DITOLAK','DITARIK')
BEGIN UPDATE bkk_line SET aktif = 0 WHERE bkkId = NEW.id; END;

CREATE TRIGGER trg_no_delete_bkk BEFORE DELETE ON bkk
BEGIN SELECT RAISE(ABORT,'rows of this table cannot be deleted'); END;

PRAGMA legacy_alter_table = OFF;
PRAGMA foreign_keys = ON;

COMMIT;
