-- Migration: 20261228_001_per_gi_bkk_invoice_dates.sql
-- Enables per-GI (Surat Jalan) BKK and Invoice line tracking alongside legacy whole-journal lines,
-- plus Nota Date and Expense Date columns on bkk_line and invoice_line.

PRAGMA foreign_keys = OFF;
BEGIN IMMEDIATE;

-- 1) Extend bkk_line
ALTER TABLE bkk_line ADD COLUMN suratJalanId INTEGER REFERENCES surat_jalan(id) ON DELETE RESTRICT;
ALTER TABLE bkk_line ADD COLUMN notaDate TEXT;
ALTER TABLE bkk_line ADD COLUMN expenseDate TEXT;

-- 2) Extend invoice_line
ALTER TABLE invoice_line ADD COLUMN suratJalanId INTEGER REFERENCES surat_jalan(id) ON DELETE RESTRICT;
ALTER TABLE invoice_line ADD COLUMN notaDate TEXT;
ALTER TABLE invoice_line ADD COLUMN expenseDate TEXT;

-- 3) Backfill notaDate & expenseDate on existing rows (using tanggalJurnal)
UPDATE bkk_line
SET
  notaDate = COALESCE(notaDate, tanggalJurnal),
  expenseDate = COALESCE(expenseDate, date(tanggalJurnal, 'start of month', '+1 month', '-1 day'))
WHERE tanggalJurnal IS NOT NULL AND length(tanggalJurnal) >= 10;

UPDATE invoice_line
SET
  notaDate = COALESCE(notaDate, tanggalJurnal),
  expenseDate = COALESCE(expenseDate, date(tanggalJurnal, 'start of month', '+1 month', '-1 day'))
WHERE tanggalJurnal IS NOT NULL AND length(tanggalJurnal) >= 10;

-- 4) Replace whole-journal unique indexes with dual partial unique indexes
DROP INDEX IF EXISTS ux_bkk_line_active;
CREATE UNIQUE INDEX ux_bkk_line_active_whole
  ON bkk_line(jurnalMaterialId)
  WHERE aktif = 1 AND suratJalanId IS NULL;
CREATE UNIQUE INDEX ux_bkk_line_active_gi
  ON bkk_line(jurnalMaterialId, suratJalanId)
  WHERE aktif = 1 AND suratJalanId IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bkk_line_sj
  ON bkk_line(suratJalanId)
  WHERE suratJalanId IS NOT NULL;

DROP INDEX IF EXISTS ux_invoice_line_active;
CREATE UNIQUE INDEX ux_invoice_line_active_whole
  ON invoice_line(jurnalMaterialId)
  WHERE aktif = 1 AND suratJalanId IS NULL;
CREATE UNIQUE INDEX ux_invoice_line_active_gi
  ON invoice_line(jurnalMaterialId, suratJalanId)
  WHERE aktif = 1 AND suratJalanId IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_invoice_line_sj
  ON invoice_line(suratJalanId)
  WHERE suratJalanId IS NOT NULL;

-- 5) Update BEFORE INSERT triggers to validate optional suratJalanId consistency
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

COMMIT;
PRAGMA foreign_keys = ON;
PRAGMA foreign_key_check;
PRAGMA integrity_check;
