-- Migration: 20261228_002_bkk_finance_requests.sql
-- Supports multiple Finance Transaction IDs (one per distinct expense month YYYY-MM)
-- under a single BKK/Cashout when a Cashout includes GIs from different months.

BEGIN IMMEDIATE;

CREATE TABLE IF NOT EXISTS bkk_finance_requests (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  bkkId              INTEGER NOT NULL REFERENCES bkk(id) ON DELETE RESTRICT,
  periode            TEXT    NOT NULL CHECK (length(periode) = 7),
  noDokumen          TEXT    NOT NULL,
  tanggalNota        TEXT    NOT NULL,
  tanggalBeban       TEXT    NOT NULL,
  nominal            INTEGER NOT NULL CHECK (nominal >= 0),
  financeCommandRef  TEXT,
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

COMMIT;
