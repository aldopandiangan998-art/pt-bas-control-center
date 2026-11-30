# Implementation Plan: Mining & Heavy-Equipment Controller

**Scope:** business workflow, database redesign, relations, migration, application changes, and acceptance tests.
**Database:** SQLite, file `server/data/ptbas.db` (schema exported as `controller.db`, reproduced verbatim in Appendix A).
**Document language:** English. **UI language:** Indonesian (keep all user-facing labels in Indonesian).
**Status of this document:** design **fully approved and aligned**. All `VERIFY` items (`V-01`–`V-11`) have been resolved from the existing codebase, and all `OPEN` / `ASSUMED` decisions (`O-01`–`O-08`, `D-39`–`D-41`, and architecture follow-ups `D-42`–`D-48`) have been confirmed with the product owner.

---

## 0. Instructions for the AI agent

Read this section first. It defines how you must work.

1. **This document is the source of truth for business rules.** Where existing code, the old table structure, or the old CSV exports disagree with it, this document wins. The product owner explicitly declared the old structure wrong ("the structure is probably wrong, ignore it, the business process is what matters").
2. **Never touch the production database.** Work on a copy. Deliver a versioned, transactional migration script. Run it on a copy first, run the verification queries in Section 18, and wait for human approval before anything runs on production.
3. **Follow the resolved rules in Section 20.** Every `VERIFY` item (`V-01`–`V-11`) and open decision (`O-01`–`O-08`, `D-39`–`D-48`) has been investigated against the current code and resolved with the owner. If an unexpected contradiction arises during implementation, stop and ask; do not guess.
4. **Terminology is strict.** Use **RO (Received Order)** everywhere. Never write "PO" or "Pre Order" in code, UI, comments, or documents. **GI = Good Issue = Surat Jalan.** **BKK = Cash Out** (Bukti Kas Keluar); the printed document title is "CASH-OUT". The only legitimate "PO" is `nomorPoCustomer`, the customer's own purchase order number.
5. **Priorities, in order:** (1) correctness of the business process, (2) data consistency, (3) auditability, (4) transaction safety, (5) UI convenience.
6. **Every state change writes an audit-log row in the same database transaction** as the change itself.
7. **Enforce important rules in the database, not only in the UI or service layer** (unique indexes, foreign keys, CHECK constraints, triggers; see Section 10). The application layer remains the primary enforcement point and produces user-friendly errors.
8. **Money and volume use integers** (conventions in Section 8.1). Never use floating point for money.
9. **Suggested delivery phases:**
   - Phase 0: reconnaissance of the code (**COMPLETE** — all `VERIFY` items documented in Section 20.1).
   - Phase 1: database migration (Section 18).
   - Phase 2: backend domain services and atomic operations (Section 11), numbering (Section 13), scheduler (Section 12).
   - Phase 3: permissions, token auth, and API (Section 16).
   - Phase 4: UI changes, printing (Section 14).
   - Phase 5: reports (Section 17).
   - Phase 6: tests and user acceptance (Section 19).

---

## 1. Terminology and roles

| Term | Meaning |
|---|---|
| **RO** | Received Order. The order from a customer, fulfilled from one supplier. |
| **GI** | Good Issue = **Surat Jalan** (delivery note). One truck trip carrying one material/service item. |
| **Jurnal** | Daily journal: one per (RO, date). Collects all GI of that RO on that date. |
| **BKK / Cash Out** | Outgoing payment document to the supplier of the RO, built from Jurnal lines. |
| **Invoice** | Billing document to the customer, built from Jurnal lines. |
| **Item** | A line of an RO: either a material or the haulage service (`jasa angkut`). Both live in the `materials` table (`itemType` = `MATERIAL` or `JASA_ANGKUT`). |
| **CURAH / BORONG** | Cargo form ("bentuk muatan"). Only CURAH is supported now; BORONG exists only as a placeholder value. |
| **Temporary data** | GI and Jurnal that are not yet LOCKED; BKK and Invoice that are PENDING. Stored on the server but not counted in official totals. |
| **Official data** | GI RESMI, Jurnal LOCKED, BKK APPROVED, Invoice APPROVED. Only official data feeds reports and totals. |
| **m3 / CBM** | Cubic metre, the only unit of volume. |

**Roles (only two):**

- `ADMIN`: creates RO, GI, BKK, Invoice; locks and unlocks Jurnal; withdraws own pending documents; marks invoices paid.
- `SUPERADMIN`: everything ADMIN can do, plus approves/rejects RO, BKK, Invoice and new user accounts, withdraws any pending BKK/Invoice, manages master data, views reports, and can revert a "paid" invoice.

---

## 2. Decision log

Status legend:
- **CONFIRMED**: stated or explicitly confirmed by the product owner.
- **ADOPTED**: proposed by the analyst and accepted by the owner.

| ID | Decision | Status |
|---|---|---|
| D-01 | Only two roles exist: `ADMIN` and `SUPERADMIN`. | CONFIRMED |
| D-02 | SUPERADMIN approves RO, BKK, Invoice and new user accounts, manages all master data, and may also create RO, GI, BKK, Invoice. | CONFIRMED |
| D-03 | One RO has exactly one supplier and 1..n items (material or jasa angkut), each with its own m3 target and prices. | CONFIRMED |
| D-04 | Jasa angkut is an item in `materials`; it is paid to the **RO's supplier** (no separate "own company" supplier). On `JASA_ANGKUT_MATERIAL` ROs, each Material item is paired **1:1** with a child `JASA_ANGKUT` item via `ro_material.parentRoMaterialId` (same target m3) with `hargaBeli = hargaJual` strictly enforced (pass-through). | CONFIRMED |
| D-05 | Volume unit is m3 only. `ton` and `m2` are removed. | CONFIRMED |
| D-06 | `bentukMuatan`: `CURAH` is supported; `BORONG` is a dummy value (behaves like CURAH and is flagged "not supported yet"). | CONFIRMED |
| D-07 | RO has a contract **start date** (`tanggalMulaiKontrak`) and **no end date**. It ends automatically when volume is reached. | CONFIRMED |
| D-08 | GI date (`tanggalGi`) must not be before the contract start date and must not be after today (WIB). Backdating is otherwise free, provided the target Jurnal can be unlocked. `tanggalJadwal` is removed completely. | CONFIRMED |
| D-09 | GI creation timestamp (`tanggalDibuat`) is stored separately from `tanggalGi`. | CONFIRMED |
| D-10 | Remaining quota is shown on every GI creation. A GI is rejected once the item target is already reached/exceeded (`used >= target`); the single GI that crosses the target is accepted with no overage tolerance cap. Overage is recorded and is billed and paid on actual volume. | CONFIRMED |
| D-11 | No Superadmin override for a GI blocked by full quota (owner: "cannot happen, human error"). | CONFIRMED |
| D-12 | Jurnal = one RO + one date, auto-created by the first GI of that RO on that date; may contain several items of the same supplier. | CONFIRMED |
| D-13 | Jurnal is locked manually by an admin. Any Jurnal still OPEN is auto-locked at 23:59 Asia/Jakarta. | CONFIRMED |
| D-14 | Single server-side source of truth: GI/Jurnal stay temporary (`SEMENTARA`/`OPEN`) until LOCK; BKK/Invoice stay temporary (`PENDING`) until APPROVE. SQLite API is the sole source of truth (remove transactional/user/master `localStorage` caches and offline fallbacks). | CONFIRMED |
| D-15 | A LOCKED Jurnal can be unlocked only if none of its lines is in an active (PENDING or APPROVED) BKK or Invoice. A PENDING document must be withdrawn (or rejected) first. An APPROVED document freezes its Jurnal permanently. | CONFIRMED |
| D-16 | Unlock requires a reason and is logged. | ADOPTED |
| D-17 | A wrongly entered GI can be cancelled; its volume returns to the quota. A GI that is already RESMI can be cancelled only after its Jurnal is unlocked. | CONFIRMED |
| D-18 | BKK has a single approval level (SUPERADMIN). `BKK APPROVED` means paid (`LUNAS`). Legacy 2-stage signed-document verification (`pending_verification` / `revision_required`) is removed; `bkk_documents` and `invoice_documents` stay only as optional attachment archives without status gating. | CONFIRMED |
| D-19 | A BKK is built from one or more LOCKED Jurnal of **one RO**; Finance may pay a subset first (partial payment over time). Amounts are computed per Jurnal per item. | CONFIRMED |
| D-20 | BKK recipient is the RO's supplier; one BKK contains both material lines and jasa angkut lines. | CONFIRMED |
| D-21 | BKK number format `CO/YYYY/MM/NNNN` (example `CO/2026/11/0001`). | CONFIRMED |
| D-22 | Invoice number format `INV/YYYY/MM/NNNN` (example `INV/2026/11/0001`). | CONFIRMED |
| D-23 | Invoice follows the same `PENDING` -> `APPROVED` / `DITOLAK` / `DITARIK` pattern. BKK and Invoice are independent of each other for the same Jurnal. | CONFIRMED |
| D-24 | Invoice payment status is two-state (`BELUM_DIBAYAR`, `LUNAS`), no instalments. ADMIN or SUPERADMIN may mark paid (with payment date, logged); only SUPERADMIN may revert. | CONFIRMED |
| D-25 | Tax invoice number (`nomorFakturPajak`) is entered manually after the Invoice is APPROVED. | CONFIRMED |
| D-26 | Printed BKK follows the sample layout (Section 14) with "No. RO" and "Jenis RO" instead of PO wording. | CONFIRMED |
| D-27 | Printed documents are printable in all statuses (`PENDING` / `APPROVED` = LUNAS / `DITOLAK` / `DITARIK`), showing system status and approver name; physical signatures stay on paper. | CONFIRMED |
| D-28 | Supplier bank details live on `suppliers` (one account per supplier). A BKK cannot be submitted if bank, account number, or account holder is empty; the values are copied into the BKK at submission. | ADOPTED |
| D-29 | BKK withholding tax (`jenisPajak`) defaults to `'NONE'` (`totalNetto = totalBruto`, matching `tes5.pdf`), with optional per-line `PPH23 (2.0%)` or `PPH21 (2.5%)` toggle at submission. At BKK `APPROVE`, consolidated `pph21_records` / `pph23_records` rows (1 per BKK per `(taxType, rate)`) are created with auto-generated `BUPOT-21/BAS/YYYY/MM/NNNN` or `BUPOT-23/BAS/YYYY/MM/NNNN`. | CONFIRMED |
| D-30 | Rounding: each document line is rounded half-up to whole rupiah; document total = sum of rounded lines. | ADOPTED (matches the sample BKK) |
| D-31 | Volume and unit price keep 2 decimals, stored as integers x100. | ADOPTED |
| D-32 | RO becomes `SELESAI` automatically when every item's official volume (`RESMI` GI) is at or above its target and every Jurnal of the RO is `LOCKED`. Manual early close is removed. | CONFIRMED |
| D-33 | All existing transactional data from RO to Invoice (including logs, documents, tax records, and legacy files under `server/data/uploads/`) will be deleted. Master data is kept, normalizing `mat-3` (`JASA ANGKUT`) `defaultUnit = 'm3'` and converting `mat-7` (`PAVING STONE`) to `defaultUnit = 'm3'`, `aktif = 0`. | CONFIRMED |
| D-34 | The migration order in Section 18 is approved. | CONFIRMED |
| D-35 | New column `ro.tanggalMulaiKontrak`; new columns on `users` for account approval; old roles mapped manually to the two new roles. | ADOPTED |
| D-36 | `bank_accounts` becomes the master of the company's own accounts (optional source account on BKK, receiving account on Invoice); its `supplierId` is no longer used. | ADOPTED |
| D-37 | Existing audit-log and document tables are kept (with foreign keys added). | ADOPTED |
| D-38 | Invoice tax rules: `ro.jenisWajibPajak` (`PKP` vs `NON_PKP`) sets default `kenaPpn` on RO items (editable per item at RO creation); Invoice lines apply `11%` PPN when `kenaPpn = 1`. Invoice PPh defaults per line from `materials.pphRate` (`2.0%` Curah/Jasa, `2.65%` Padat) with optional `0%` override at Invoice creation; `totalTagihan = totalDpp + totalPpn - totalPph`. | CONFIRMED |
| D-39 | A user may create and approve the same document if `SUPERADMIN`; such self-approved documents are flagged in audit reports. | CONFIRMED |
| D-40 | A pending BKK/Invoice can be withdrawn (`DITARIK`) by its creator (matched by `createdById`) or by any `SUPERADMIN`. | CONFIRMED |
| D-41 | If a Jurnal of a `SELESAI` RO is unlocked, the RO automatically returns to `APPROVED`. | CONFIRMED |
| D-42 | **O-02 Option C**: On `JASA_ANGKUT_MATERIAL` ROs, GIs are recorded only against the Material item; locking the Jurnal automatically derives/upserts the paired child `JASA_ANGKUT` `jurnal_material` row with the same `RESMI` volume. | CONFIRMED |
| D-43 | Post-approval RO immutability (`O-01`): supplier, customer, items, targets, and prices cannot change after `APPROVED`, except optional `nomorPoCustomer` may still be added/edited post-approval without re-approval. | CONFIRMED |
| D-44 | `surat_jalan.nomorNota` is manually entered by the admin and is **optional** (`NULL` when blank); uniqueness is enforced across all non-null GIs (cancelled GIs keep their `nomorNota`, never reused). | CONFIRMED |
| D-45 | Auth hardening: passwords are hashed with Node `crypto.scryptSync`, all authenticated `/api/*` routes verify signed Bearer session tokens (no spoofable role/user headers), and all self-registrations are forced to `role = 'ADMIN'`, `status = 'PENDING'`, `aktif = 0`. | CONFIRMED |
| D-46 | Invoice print layout (`O-06`) reuses and adapts `InvoicePrintModal` for multi-line `invoice_line` rows, RO terminology, optional `nomorFakturPajak`, and system status/approver banner. | CONFIRMED |
| D-47 | Reports P&L (`O-04`): provide both Operational P&L (`LOCKED` `jurnal_material`) and Financial P&L (`APPROVED` Invoice DPP − BKK Bruto) side-by-side. | CONFIRMED |
| D-48 | Sidebar & UI permissions: `Data Master` and `Laporan` remain hidden from `ADMIN` in the sidebar; the API still allows `ADMIN` read access to master endpoints for dropdowns while enforcing `SUPERADMIN`-only master writes and reports. | CONFIRMED |

---

## 3. System overview

The application manages operations, material logistics for mining/quarry products, haulage by dump-truck fleet, and financial documents (BKK, Invoice, tax records).

**RO types (`jenisRO`):**

1. `JASA_ANGKUT_MATERIAL`: material from the supplier plus 1:1 paired haulage service (`hargaBeli = hargaJual`). Printed label: "JASA ANGKUT + MATERIAL".
2. `MATERIAL_SAJA`: material only.
3. `JASA_ANGKUT_SAJA`: haulage only. Volume is still measured in m3 and the price is already set on the item (`supplier_materials` catalog required).

**One sentence summary:** one RO produces daily GI grouped into one Jurnal per date; each LOCKED Jurnal can be paid through a BKK and billed through an Invoice; data becomes official at exactly three points: **Jurnal LOCK, BKK APPROVE, Invoice APPROVE**.

```text
RO (approved)
  -> GI (SEMENTARA)  -> Jurnal (OPEN)  ... admin LOCK (or auto 23:59) ...
  -> GI (RESMI), Jurnal (LOCKED)
       |-- selected into BKK (PENDING) --approve--> BKK APPROVED = LUNAS, Jurnal frozen
       |-- selected into Invoice (PENDING) --approve--> Invoice APPROVED, Jurnal frozen
```

---

## 4. End-to-end workflow (steps 1 to 39)

Actor key: **A** = ADMIN, **S** = SUPERADMIN, **SYS** = system.

### A. RO creation and approval

| # | Step | Actor | Result |
|---|---|---|---|
| 1 | Create RO: customer, one supplier, contract start date, cargo form CURAH, `jenisWajibPajak`, and one or more items (material or jasa angkut) with m3 target, prices, and `kenaPpn` (defaulted from `jenisWajibPajak`). On `JASA_ANGKUT_MATERIAL`, each Material item auto-pairs 1:1 with a child `JASA_ANGKUT` item (`parentRoMaterialId`, same target, `hargaBeli = hargaJual`). | A or S | RO `MENUNGGU_APPROVAL` |
| 2 | Approve or reject the RO. | S | `APPROVED` or `REJECTED` |
| 3 | An APPROVED RO can receive GI. It has no end date; it ends automatically when volume is reached. Optional `nomorPoCustomer` may still be added/edited post-approval. | SYS | RO active |

### B. GI and daily Jurnal

| # | Step | Actor | Result |
|---|---|---|---|
| 4 | Create a GI: choose an APPROVED RO, Material item (or `JASA_ANGKUT` item if `JASA_ANGKUT_SAJA`), truck, bed dimensions, optional manual `nomorNota`, and the **GI date** (`tanggalGi`). `tanggalGi` must not be before `tanggalMulaiKontrak` and must not be after today (WIB). Audit creation timestamp `tanggalDibuat` is stored separately (`tanggalJadwal` removed). | A or S | GI under validation |
| 5 | The system shows the remaining quota of the item (target minus SEMENTARA and RESMI volume). | SYS | Remaining quota visible |
| 6 | The GI is rejected if the item's target is already reached/exceeded (`used >= target`). The single GI that makes the total cross the target is accepted with no overage tolerance cap; the overage is recorded and is billed and paid on actual volume. | SYS | Accepted or rejected |
| 7 | The system computes GI volume from the bed dimensions (`calculateKubikasi`), rounded half-up to 2 decimals. | SYS | GI volume |
| 8 | If there is no Jurnal for (RO, `tanggalGi`), the system creates one automatically. | SYS | Jurnal `OPEN` |
| 9 | If the Jurnal exists and is OPEN, the GI joins it. One Jurnal may hold several items of the same supplier. | SYS | GI in same Jurnal |
| 10 | If the Jurnal is LOCKED, the GI is rejected; continue with Section D. | SYS | GI rejected |
| 11 | While the Jurnal is OPEN, GI and Jurnal are temporary: stored on the server, not counted in official totals, not selectable for BKK or Invoice. | SYS | GI `SEMENTARA` |

### C. Locking the Jurnal

| # | Step | Actor | Result |
|---|---|---|---|
| 12 | After all GI of that date are collected, the admin locks the Jurnal. | A or S | Jurnal `LOCKED`, GI `RESMI` |
| 13 | The per-item summary (GI count, volume, prices, amounts) is frozen into `jurnal_material`. For `JASA_ANGKUT_MATERIAL`, locking also derives/upserts the paired child `JASA_ANGKUT` `jurnal_material` row from its parent Material's `RESMI` volume. | SYS | `jurnal_material` rows |
| 14 | If nobody locked it, the system auto-locks every OPEN Jurnal at 23:59 Asia/Jakarta. | SYS (scheduler) | Jurnal `LOCKED` |
| 15 | A LOCKED Jurnal accepts no new GI. | SYS | Protected |

### D. Late GI, GI cancellation, unlock

| # | Step | Actor | Result |
|---|---|---|---|
| 16 | A forgotten GI: it should have been on the 17th but today is the 20th. The admin creates the GI today and sets the **GI date to the 17th**. | A | GI for Jurnal 17 |
| 17 | If Jurnal 17 is LOCKED, the admin unlocks it with a mandatory reason. Unlock is refused if the Jurnal is in a PENDING or APPROVED BKK or Invoice. | A or S | Jurnal `OPEN` |
| 18 | If the Jurnal is in a PENDING BKK or Invoice: withdraw that document first (or wait for rejection), then unlock. | A | Document `DITARIK`, Jurnal released |
| 19 | The earlier GI stay RESMI; the new GI is SEMENTARA. When the Jurnal is locked again (manually, or automatically at 23:59 the same day), the new GI becomes RESMI and the summary is recomputed. | SYS | Jurnal `LOCKED` again |
| 20 | A wrongly entered GI is cancelled with a mandatory reason (`DIBATALKAN`); its volume leaves the quota (`nomorNota`, if set, remains permanently reserved). A RESMI GI can be cancelled only after its Jurnal is unlocked. | A or S | GI `DIBATALKAN` |
| 21 | Every lock, unlock and GI cancellation is logged (who, when, reason). | SYS | Audit trail |

### E. Daily cycle

| # | Step | Actor | Result |
|---|---|---|---|
| 22 | The next day, the first GI of the same RO creates a new Jurnal. Steps 4 to 21 repeat until the RO is SELESAI. | SYS | One Jurnal per day |

### F. BKK (payment to supplier)

| # | Step | Actor | Result |
|---|---|---|---|
| 23 | Select one or more LOCKED Jurnal of one RO. A Jurnal is selected whole (all its items). Jurnal already in an active BKK are not offered. | A or S | Jurnal selected |
| 24 | The system builds BKK lines: Jurnal date, item, volume, purchase price, amount (rounded per line). The payee is the RO's supplier; bank details come from the supplier master and must be complete. | SYS | BKK lines |
| 25 | Withholding tax per line defaults to `NONE` (`totalNetto = totalBruto`). User may optionally select `PPH23` (2.0%) or `PPH21` (2.5%) per line. The BKK stores gross, withholding, and net. | A / SYS | BKK totals |
| 26 | The BKK is submitted: number `CO/YYYY/MM/NNNN` is assigned; its Jurnal become locked against other selection and against unlock. | A or S | BKK `PENDING` |
| 27 | While PENDING, the creator (by user ID) or any SUPERADMIN may withdraw it; its lines are released. | A (creator) or S | BKK `DITARIK` |
| 28 | SUPERADMIN rejects with a reason; lines are released and the Jurnal can be unlocked. | S | BKK `DITOLAK` |
| 29 | SUPERADMIN approves: single-stage approval (`APPROVED` = `LUNAS`, `tanggalLunas` set), becomes official, consolidated `pph21_records` / `pph23_records` rows (`BUPOT-21/BAS/...` or `BUPOT-23/BAS/...`) are created when any line has tax, and the Jurnal are permanently frozen. | S | BKK `APPROVED` |
| 30 | The document is printable in all statuses, showing system status and approver name; physical signatures remain on paper (`bkk_documents` serves only as an optional archive). | SYS | Print |

### G. Invoice (billing to customer)

| # | Step | Actor | Result |
|---|---|---|---|
| 31 | Select LOCKED Jurnal of one RO. The same Jurnal may also be in a BKK; BKK and Invoice are independent. | A or S | Jurnal selected |
| 32 | The system builds lines from selling prices: DPP, PPN (11% when `kenaPpn = 1`), and PPh (default `materials.pphRate` 2.0%/2.65%, optional 0% override). The number `INV/YYYY/MM/NNNN` is assigned at submission. | A / SYS | Invoice `PENDING` |
| 33 | Withdraw, reject, or approve follows the BKK pattern. Approval issues the Invoice and freezes its Jurnal (`invoice_documents` serves only as an optional archive). | A or S | Invoice `APPROVED` |
| 34 | After APPROVED, payment status `BELUM_DIBAYAR` becomes `LUNAS` with a payment date. Reverting `LUNAS` is only allowed for SUPERADMIN. | A or S | Payment status |
| 35 | The tax invoice number is typed manually after APPROVED. | A or S | Faktur pajak recorded |

### H. RO completion

| # | Step | Actor | Result |
|---|---|---|---|
| 36 | The RO becomes SELESAI automatically when every item's official volume (RESMI GI) reaches its target and every Jurnal of the RO is LOCKED. While any Jurnal is OPEN, the RO cannot become SELESAI. Manual early close is removed. | SYS | RO `SELESAI` |
| 37 | New GI on an item whose target is already reached/exceeded are rejected (see step 6). | SYS | GI rejected |

### I. Users and master data

| # | Step | Actor | Result |
|---|---|---|---|
| 38 | All self-registrations start as `role = 'ADMIN'`, `status = 'PENDING'`, `aktif = 0` until a SUPERADMIN approves them. | S | Account `APPROVED` |
| 39 | Only SUPERADMIN manages master data: customers, suppliers (including bank details), materials and jasa angkut, supplier prices, trucks. (`Data Master` and `Laporan` are hidden from `ADMIN` in the sidebar.) | S | Master data controlled |

---

## 5. Business rules (numbered, testable)

### 5.1 RO

- **R-RO-01** `nomorRO` is unique, generated atomically inside `BEGIN IMMEDIATE` using the existing format `RO-<PREFIX>-<MMYYYY>-<NNN>` (customer `kodePrefix`, per `MMYYYY` in WIB; see Section 13).
- **R-RO-02** An RO has exactly one `supplierId`. Every item must be available for that supplier in `supplier_materials` (active row), including `JASA_ANGKUT` items (both paired and `JASA_ANGKUT_SAJA`).
- **R-RO-03** Each item has `targetVolumeX100 > 0`. Root items (`parentRoMaterialId IS NULL`) appear at most once per `(roId, materialId)`. On `JASA_ANGKUT_MATERIAL` ROs, each Material item is paired 1:1 with a child `JASA_ANGKUT` `ro_material` row (`parentRoMaterialId` referencing the Material row, identical `targetVolumeX100`, and `hargaBeliX100 = hargaJualX100`).
- **R-RO-04** `tanggalMulaiKontrak` is mandatory. There is no end date.
- **R-RO-05** Only SUPERADMIN can approve or reject. Only an `APPROVED` RO accepts GI.
- **R-RO-06** After approval, the supplier, customer, items, targets and prices must not change. Only optional `nomorPoCustomer` may be added or updated post-approval without re-approval.
- **R-RO-07** `SELESAI` is purely derived (no manual early close): every item has `SUM(volume of RESMI GI) >= target` **and** the RO has no OPEN Jurnal **and** no SEMENTARA GI.
- **R-RO-08** `bentukMuatan = BORONG` is accepted as a value but treated exactly like CURAH and shown with a "belum didukung" warning.

### 5.2 GI (Surat Jalan)

- **R-GI-01** The RO must be `APPROVED`.
- **R-GI-02** `tanggalGi >= ro.tanggalMulaiKontrak` and `tanggalGi <= today (Asia/Jakarta)`. Nothing else limits backdating.
- **R-GI-03** The item must belong to the RO (`ro_material`). On `JASA_ANGKUT_MATERIAL`, GIs may only target root Material items (`parentRoMaterialId IS NULL`).
- **R-GI-04** Quota: `used = SUM(volumeX100)` of GI with status `SEMENTARA` or `RESMI` for that `ro_material`. The GI is accepted if `used < targetVolumeX100` **before** adding it, and rejected otherwise. The GI that crosses the target is accepted with no overage tolerance cap.
- **R-GI-05** The Jurnal for (`roId`, `tanggalGi`) is found or created inside the same transaction. A GI cannot be added to a LOCKED Jurnal.
- **R-GI-06** `volumeX100` is computed by the system from the bed dimensions (`calculateKubikasi`): `tinggiHasilKoreksi = max(0, tinggiCm + koreksiTinggiCm)`, `volumeX100 = round_half_up((panjangCm * lebarCm * tinggiHasilKoreksi) / 10000)`, and must be `> 0`.
- **R-GI-07** `tanggalDibuat` (timestamp of entry) is always stored and never edited. `tanggalGi` decides the Jurnal. `tanggalJadwal` is removed.
- **R-GI-08** `nomorNota` is manually entered by the admin and **optional** (empty/whitespace normalized to `NULL`). When non-null, `nomorNota` is globally unique (`ux_sj_nomor_nota` partial unique index) and never reused, including for cancelled GI.
- **R-GI-09** A GI is never deleted. Cancellation sets `status = DIBATALKAN` with `cancelledBy`, `cancelledAt`, `cancelReason` (mandatory). A `RESMI` GI can be cancelled only while its Jurnal is OPEN (that is, after unlock). Cancelled volume is excluded from the quota and from all totals.
- **R-GI-10** A `RESMI` GI is immutable (its volume cannot be edited). To correct it: unlock, cancel, recreate.
- **R-GI-11** The remaining quota is displayed whenever a GI is being created (target minus `SEMENTARA` and `RESMI` volume).

### 5.3 Jurnal

- **R-JU-01** At most one Jurnal per (`roId`, `tanggal`) (unique constraint).
- **R-JU-02** A Jurnal is created automatically by the first GI for that RO and date. Users never create a Jurnal directly.
- **R-JU-03** A Jurnal contains GI of one RO only, and may contain several items.
- **R-JU-04** `OPEN` to `LOCKED`: by ADMIN/SUPERADMIN (manual) or by the scheduler at 23:59 Asia/Jakarta for every OPEN Jurnal. At LOCK: all its `SEMENTARA` GI become `RESMI`; `jurnal_material` rows are upserted for each item; for `JASA_ANGKUT_MATERIAL`, every Material item also derives/upserts its paired child `JASA_ANGKUT` `jurnal_material` row (`parentRoMaterialId = rm.id`) with the same `jumlahSj` and `volumeX100`; then RO completion is re-evaluated.
- **R-JU-05** `LOCKED` to `OPEN` (unlock): ADMIN/SUPERADMIN, reason mandatory, refused if any `bkk_line` or `invoice_line` with `aktif = 1` references the Jurnal. If the RO is `SELESAI`, it returns to `APPROVED` (D-41).
- **R-JU-06** Every lock, auto-lock and unlock writes `jurnal_audit_logs` (`action`, actor, `reason`, `details`).
- **R-JU-07** A Jurnal is never deleted.

### 5.4 BKK (Cash Out)

- **R-BK-01** Only LOCKED Jurnal can be selected. All selected Jurnal must belong to the same RO. A Jurnal is selected whole: all its `jurnal_material` rows (both Material and derived Jasa Angkut) enter the BKK together.
- **R-BK-02** A `jurnal_material` row may be in at most **one active** BKK (`bkk_line.aktif = 1`). Active means the BKK is `PENDING` or `APPROVED`.
- **R-BK-03** Payee = the RO's supplier. `bank`, `noRekening`, `rekeningAtasNama` of the supplier must be non-empty at submission; they are copied into the BKK together with `penerima`.
- **R-BK-04** Line amount = round-half-up(`volumeX100 * hargaSatuanX100 / 10000`) in whole rupiah, using the **purchase** price. Material lines and jasa angkut lines are both included. Total gross = sum of line amounts.
- **R-BK-05** Withholding tax per line defaults to `jenisPajak = 'NONE'` (`tarifPphBp = 0`, `potonganPph = 0`), with optional per-line `PPH23` (`200` bp = 2.0%) or `PPH21` (`250` bp = 2.5%) selected at submission; `potonganPph = round_half_up(jumlahBruto * tarifPphBp / 10000)`. `totalNetto = totalBruto - totalPotonganPph`.
- **R-BK-06** The number `CO/YYYY/MM/NNNN` is assigned at submission (Section 13). Prices, volumes, rates and bank details are frozen (copied) at submission.
- **R-BK-07** Statuses: `PENDING`, `APPROVED`, `DITOLAK`, `DITARIK`. After submission the BKK content is immutable; to change anything: withdraw (or get rejected), unlock Jurnal if needed, build a new BKK (a new number; optionally `parentBkkId` references the replaced BKK).
- **R-BK-08** `PENDING` to `APPROVED`: SUPERADMIN only (single-level approval; `APPROVED` = `LUNAS`). Effects in one transaction: status, `approvedBy/At`, `tanggalLunas`, consolidated `pph21_records` / `pph23_records` rows (1 per BKK per `(jenisPajak, tarifPphBp)` with auto-generated `noBuktiPotong`), audit log. The Jurnal are frozen because their lines stay active. (`bkk_documents` are optional archive attachments that never alter `bkk.status`.)
- **R-BK-09** `PENDING` to `DITOLAK`: SUPERADMIN only, reason mandatory; lines get `aktif = 0`.
- **R-BK-10** `PENDING` to `DITARIK`: creator (`createdById`) or any SUPERADMIN; lines get `aktif = 0`.
- **R-BK-11** `APPROVED`, `DITOLAK`, `DITARIK` are final.
- **R-BK-12** A BKK is never deleted. Number gaps are acceptable; numbers are never reused.

### 5.5 Invoice

- **R-IN-01** Same selection rules as BKK (LOCKED Jurnal, one RO, whole Jurnal, at most one active Invoice per `jurnal_material`). A Jurnal may be in an active BKK and an active Invoice at the same time.
- **R-IN-02** Line DPP = round-half-up(`volumeX100 * hargaSatuanX100 / 10000`) using the **selling** price. PPN (`1100` bp = 11%) applies when the item is flagged `kenaPpn = 1` (defaulted from `ro.jenisWajibPajak`, editable per item at RO creation). Invoice PPh defaults per line from `ROUND(materials.pphRate * 100)` (`200` Curah/Jasa, `265` Padat) with optional `0` override at Invoice submission. Rates are stored per line in basis points.
- **R-IN-03** `totalTagihan = totalDpp + totalPpn - totalPph` (verified against existing `invoices.amount` calculation).
- **R-IN-04** Statuses: `PENDING`, `APPROVED`, `DITOLAK`, `DITARIK`; same transitions, actors (`createdById` or `SUPERADMIN` for withdraw), and immutability as BKK. (`invoice_documents` are optional archive attachments that never alter `invoice.status`.)
- **R-IN-05** `statusBayar` is `BELUM_DIBAYAR` by default and may change to `LUNAS` only when `status = APPROVED`, with `tanggalBayar` mandatory and `paidMarkedBy/At` recorded. ADMIN or SUPERADMIN may set `LUNAS`; only SUPERADMIN may revert to `BELUM_DIBAYAR`. Each change is logged.
- **R-IN-06** `nomorFakturPajak` is entered manually, only when `status = APPROVED`. No default value like "APPROVED DJP" may exist anywhere.
- **R-IN-07** Customer snapshot (name, address, NPWP) and the company receiving account are copied at submission.

### 5.6 Numbering

- **R-NO-01** RO: `RO-<PREFIX>-<MMYYYY>-<NNN>`; BKK: `CO/YYYY/MM/NNNN`; Invoice: `INV/YYYY/MM/NNNN`; Bukti Potong: `BUPOT-21/BAS/YYYY/MM/NNNN` (`BP21`) and `BUPOT-23/BAS/YYYY/MM/NNNN` (`BP23`). `YYYY/MM` (or `MMYYYY` for RO) uses Asia/Jakarta; sequence resets monthly (`NNNN` zero-padded to at least 4 digits, `NNN` at least 3 for RO).
- **R-NO-02** `CO` / `INV` numbers are assigned inside the submission transaction from `doc_sequence`; `BP21` / `BP23` numbers inside the BKK approval transaction from `doc_sequence`; `RO` numbers inside the RO creation transaction. Withdrawn or rejected documents keep their numbers; numbers are never reused.

### 5.7 Users and master data

- **R-US-01** Roles are exactly `ADMIN` and `SUPERADMIN`.
- **R-US-02** All self-registrations start as `role = 'ADMIN'`, `status = 'PENDING'`, `aktif = 0` (no email-based auto-promotion or auto-activation) and cannot log in until a SUPERADMIN sets `APPROVED` (`aktif = 1`).
- **R-US-03** Only SUPERADMIN creates or edits master data (`customers`, `suppliers`, `materials`, `supplier_materials`, `armada`, `banks`, `bank_accounts`, `currencies`). In the UI, `Data Master` and `Laporan` stay hidden from `ADMIN`; the API permits `ADMIN` GET access on master lists for operational dropdowns.
- **R-US-04** Passwords must be stored hashed (`crypto.scryptSync` with per-user salt), and all authenticated `/api/*` routes must verify a server-issued signed Bearer session token (never trusting spoofable `x-user-role`/`x-user-id` headers).

---

## 6. State machines

### 6.1 RO

| From | To | Actor | Condition |
|---|---|---|---|
| (new) | `MENUNGGU_APPROVAL` | A, S | RO valid |
| `MENUNGGU_APPROVAL` | `APPROVED` | S | |
| `MENUNGGU_APPROVAL` | `REJECTED` | S | reason mandatory |
| `APPROVED` | `SELESAI` | SYS | R-RO-07 |
| `SELESAI` | `APPROVED` | SYS | a Jurnal of the RO is unlocked (D-41) |

(The legacy status `SELESAI_KIRIM` and manual early close are removed.)

### 6.2 GI

| From | To | Actor | Condition |
|---|---|---|---|
| (new) | `SEMENTARA` | A, S | R-GI-01 to R-GI-08 |
| `SEMENTARA` | `RESMI` | SYS | Jurnal locked |
| `SEMENTARA` | `DIBATALKAN` | A, S | reason mandatory |
| `RESMI` | `DIBATALKAN` | A, S | only while its Jurnal is OPEN (after unlock), reason mandatory |

### 6.3 Jurnal

| From | To | Actor | Condition |
|---|---|---|---|
| (auto) | `OPEN` | SYS | first GI for (RO, date) |
| `OPEN` | `LOCKED` | A, S, SYS (23:59) | |
| `LOCKED` | `OPEN` | A, S | no active BKK/Invoice line; reason mandatory |

### 6.4 BKK and Invoice (document status)

| From | To | Actor | Condition |
|---|---|---|---|
| (submit) | `PENDING` | A, S | all validations pass; number assigned |
| `PENDING` | `APPROVED` | S | BKK immediately becomes `LUNAS` (`tanggalLunas` set); tax records created if applicable |
| `PENDING` | `DITOLAK` | S | reason mandatory; lines released |
| `PENDING` | `DITARIK` | creator (`createdById`), S | lines released |

### 6.5 Invoice payment status (only when `status = APPROVED`)

| From | To | Actor | Condition |
|---|---|---|---|
| `BELUM_DIBAYAR` | `LUNAS` | A, S | `tanggalBayar` mandatory |
| `LUNAS` | `BELUM_DIBAYAR` | S | reason mandatory |

### 6.6 User account

| From | To | Actor |
|---|---|---|
| (register) | `PENDING` (`ADMIN`, `aktif = 0`) | self |
| `PENDING` | `APPROVED` (`aktif = 1`) or `REJECTED` (`aktif = 0`) | S |

---

## 7. Current database (as-is)

The exported `controller.db` is a SQL text export (structure only; no data). It defines **21 tables, 1 view, 2 triggers, and no foreign keys at all**. The full DDL is in Appendix A. Summary and defects:

| Table | Role | Notable columns | Defects |
|---|---|---|---|
| `received_order` (+ view `pre_orders`) | RO | `id BIGINT` (set by trigger `MAX(id)+1`), `nomorRO`, `nomorPo`, `customerId`, `supplierId`, `materialId`, `totalOrder`, `terkirim`, `hargaJual`, `hargaBeli`, `status`, `items` (JSON), `jenisRO`, `jenis`, `tanggal` | One main material plus JSON for the rest; no contract start date; `terkirim` is a counter (race conditions); view duplicates the table name; ID generation unsafe under concurrency; `nomorRO` indexed twice |
| `surat_jalan` | GI | `id BIGINT` (trigger), `nomorRO BIGINT`, `preOrderId BIGINT`, `jurnalId TEXT`, `material TEXT`, `tanggal`, `tanggalDibuat`, `tanggalJadwal`, dimensions, `volumeAkhir`, `status` | Two pointers to the RO with inconsistent types; material as text; no foreign keys |
| `jurnal_gi` | Jurnal | `id TEXT`, `nomorRO`, `preOrderId`, `tanggal`, `statusLock` (default `OPEN`), `totalSj`, `totalVolume`, `nominalBeli`, `nominalJual`, `suratJalanDetails` (JSON), `itemsSummary` (JSON) | Index `(preOrderId, tanggal)` is not unique; contains copies and JSON; single `material` column |
| `bkk` | BKK | `id TEXT`, one material per row (`material`, `kubikasi`, `hargaSatuan`, `amount REAL`), `jurnalId`, `preOrderId`, `rekeningTujuan`, `rekeningSumber`, `statusBayar`, `status` (default `APPROVED`), `verifiedBy/At`, `version`, `parentDocId`, `isRevision` | One Jurnal per BKK; money as REAL; default status `APPROVED` is dangerous |
| `invoices` | Invoice | `id TEXT`, `kodeTransaksi NOT NULL`, `nomorInvoice`, `nomorFakturPajak`, `jurnalId`, `material`, `volume`, `dpp`, `ppn` and `ppnNominal`, `pph` and `pphNominal`, `tarifPpn` (default 11), `tarifPph`, `amount`, `statusBayar`, `statusFaktur` (default `APPROVED DJP`), `status` (default `pending_approval`) | One Jurnal and one material per Invoice; duplicated columns; unsafe defaults; status casing differs from other tables |
| `pph21_records`, `pph23_records` | Withholding records | `bkkId`, `noBkk`, `vendorId`, `npwpNik`, `tarif`, `dpp`, `potonganPph`, `nettoBkk`, `statusBupot` | Tied to BKK (not Invoice); no foreign keys; REAL money |
| `bkk_audit_logs`, `invoice_audit_logs`, `jurnal_audit_logs` | Audit | `action`, `actorId`, `actorName`, `actorRole`, `details`, `timestamp` (`reason` on Jurnal only) | No foreign keys; structure is fine and is kept |
| `bkk_documents`, `invoice_documents` | Attachments | `fileName`, `filePath`, `status`, `verifiedBy` | No foreign keys |
| `users` | Accounts | `email` (unique), `password`, `role`, `roleLabel`, `branch`, `aktif`, `reset_token` | No approval status; no SUPERADMIN role |
| `suppliers` | Supplier master | `name`, `idProgram` (supplier code), `penerima`, `telepon`, `pkp`, `bank`, `noRekening`, `rekeningAtasNama`, `aktif` | Bank details duplicated in `bank_accounts` |
| `bank_accounts`, `banks` | Bank master | `bank_accounts`: `bank`, `nomorRekening`, `rekeningAtasNama`, `namaAlias`, `supplierId` | Overlaps with `suppliers` |
| `materials`, `supplier_materials` | Catalog | `materials`: `itemType`, `defaultUnit`, `pphRate` (REAL, percent), `beli`, `jual`, `coa`, `coaPiutang`, `coaPendapatan`; `supplier_materials`: `hargaBeliDefault`, UNIQUE(`supplierId`,`materialId`) | `pphRate` lives on `materials`; unit not restricted |
| `customers`, `armada`, `currencies` | Master | | No significant problems |

**Implicit relations today** (columns holding ids/numbers without foreign keys): `surat_jalan.preOrderId/nomorRO` to `received_order`; `surat_jalan.jurnalId` to `jurnal_gi.id`; `jurnal_gi.preOrderId` to `received_order.id`; `bkk.jurnalId/preOrderId` and `invoices.jurnalId/preOrderId`; `pph21_records.bkkId` and `pph23_records.bkkId` to `bkk.id`; `received_order.customerId/supplierId/materialId` to the masters; `supplier_materials` to `suppliers`/`materials`.

**Facts that differ from the older high-level description of the system** (use these, they come from the real DDL): there is no `bank_accounts.saldo` column; `pphRate` is on `materials`; the PPh records are linked to BKK; `users` has `email` (no `username`) and no approval status; `suppliers` has bank columns and no NPWP/address/PIC; `armada` has no driver column (the driver is a text column on `surat_jalan`); `jurnal_gi` already has `tanggal` and `statusLock`; `surat_jalan` already has `jurnalId`, `tanggalDibuat`, `tanggalJadwal`.

---

## 8. Target database design

### 8.1 Conventions

- **Primary keys.** New transactional tables use `INTEGER PRIMARY KEY AUTOINCREMENT` (replaces the unsafe `MAX(id)+1` triggers). Existing master tables keep their `TEXT` primary keys. Foreign keys from new tables to masters are therefore `TEXT`.
- **Foreign keys.** Mandatory. Run `PRAGMA foreign_keys = ON;` on **every** connection. Use `ON DELETE RESTRICT`.
- **Journal mode.** Recommended: `PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;`. All write operations in Section 11 use `BEGIN IMMEDIATE`.
- **Money.** `INTEGER`, whole rupiah.
- **Volume and unit price.** `INTEGER`, value x100 (2 decimals), column suffix `X100`. Example: 109.50 m3 is stored as `10950`; IDR 38,991.00 is stored as `3899100`.
- **Line amount.** `round_half_up(volumeX100 * hargaSatuanX100 / 10000)`. In integer arithmetic: `(volumeX100 * hargaSatuanX100 + 5000) / 10000` using integer division (all operands are non-negative). Worked example from the real BKK sample: `10950 * 3899100 = 42,695,145,000`; `+ 5000`, `/ 10000` gives `4,269,515` (the sample shows IDR 4,269,515). Use 64-bit integers; this product fits comfortably.
- **Tax rates.** Basis points as `INTEGER` (200 = 2.00 %, 250 = 2.50 %, 265 = 2.65 %, 1100 = 11.00 %). `materials.pphRate` is a legacy REAL percent value; convert with `ROUND(pphRate * 100)` when copying into a document line.
- **Dates and times.** Dates as `TEXT 'YYYY-MM-DD'`; timestamps as `TEXT 'YYYY-MM-DD HH:MM:SS'` in **Asia/Jakarta (WIB, UTC+7)**. "Today" always means the current date in WIB.
- **Statuses.** UPPER_CASE strings, enforced by `CHECK`.
- **Naming.** New tables use camelCase column names (like the existing code base). Re-created legacy tables (tax records, logs, documents) keep their legacy column names (`created_at`, `updated_at`, `timestamp`) to minimize code changes.
- **No hard deletes** of transactional rows (enforced by triggers, Section 10).
- **Snapshots.** Everything printed on a document (supplier bank details, prices, rates, material names, customer details) is copied into the document at submission.

### 8.2 Master tables: changes only

Unchanged tables: `armada`, `banks`, `currencies`, `customers`, `supplier_materials`. (Optional hardening, recommended: unique index on `armada(nopol)`; unique index on `suppliers(idProgram)` where not null.)

```sql
-- users: account approval (role mapping is done manually in the migration, Section 18)
ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'PENDING';
ALTER TABLE users ADD COLUMN approvedBy TEXT;
ALTER TABLE users ADD COLUMN approvedAt TEXT;
-- after existing accounts are reviewed:
--   UPDATE users SET status = 'APPROVED', approvedBy = 'MIGRATION', approvedAt = datetime('now','+7 hours');

-- value guards through triggers (SQLite cannot add CHECK to an existing column without a table rebuild)
CREATE TRIGGER trg_users_ins_guard BEFORE INSERT ON users
WHEN NEW.role NOT IN ('ADMIN','SUPERADMIN') OR NEW.status NOT IN ('PENDING','APPROVED','REJECTED')
BEGIN SELECT RAISE(ABORT, 'invalid users.role or users.status'); END;

CREATE TRIGGER trg_users_upd_guard BEFORE UPDATE OF role, status ON users
WHEN NEW.role NOT IN ('ADMIN','SUPERADMIN') OR NEW.status NOT IN ('PENDING','APPROVED','REJECTED')
BEGIN SELECT RAISE(ABORT, 'invalid users.role or users.status'); END;

-- materials: only m3, only two item types
CREATE TRIGGER trg_materials_ins_guard BEFORE INSERT ON materials
WHEN (NEW.defaultUnit IS NOT NULL AND lower(NEW.defaultUnit) <> 'm3')
  OR (NEW.itemType IS NOT NULL AND NEW.itemType NOT IN ('MATERIAL','JASA_ANGKUT'))
BEGIN SELECT RAISE(ABORT, 'materials: unit must be m3; itemType must be MATERIAL or JASA_ANGKUT'); END;

CREATE TRIGGER trg_materials_upd_guard BEFORE UPDATE OF defaultUnit, itemType ON materials
WHEN (NEW.defaultUnit IS NOT NULL AND lower(NEW.defaultUnit) <> 'm3')
  OR (NEW.itemType IS NOT NULL AND NEW.itemType NOT IN ('MATERIAL','JASA_ANGKUT'))
BEGIN SELECT RAISE(ABORT, 'materials: unit must be m3; itemType must be MATERIAL or JASA_ANGKUT'); END;
```

Role of `suppliers`: payee master. `bank`, `noRekening`, `rekeningAtasNama` (one account per supplier) and `penerima` (printed as "Dibayar ke") feed the BKK. Role of `bank_accounts`: the company's own accounts (optional BKK `rekeningSumber`, and receiving account printed on invoices); its `supplierId` column is no longer used and is ignored by new code.

### 8.3 Target DDL for new and rebuilt tables (reference script)

Execute in this order. `customers`, `suppliers`, `materials`, `armada`, `users` must already exist.

```sql
PRAGMA foreign_keys = ON;

-- ============ RO ============
CREATE TABLE ro (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  nomorRO             TEXT    NOT NULL UNIQUE,
  nomorPoCustomer     TEXT,                              -- customer's own PO number, optional (editable post-approval)
  customerId          TEXT    NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  supplierId          TEXT    NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
  tanggalRO           TEXT    NOT NULL,                  -- RO issue date (was received_order.tanggal)
  tanggalMulaiKontrak TEXT    NOT NULL,                  -- earliest allowed GI date
  jenisRO             TEXT    NOT NULL CHECK (jenisRO IN ('JASA_ANGKUT_MATERIAL','MATERIAL_SAJA','JASA_ANGKUT_SAJA')),
  bentukMuatan        TEXT    NOT NULL DEFAULT 'CURAH' CHECK (bentukMuatan IN ('CURAH','BORONG')),
  "top"               TEXT,
  mataUang            TEXT,
  jenisWajibPajak     TEXT,
  status              TEXT    NOT NULL DEFAULT 'MENUNGGU_APPROVAL'
                      CHECK (status IN ('MENUNGGU_APPROVAL','APPROVED','REJECTED','SELESAI')),
  createdById         TEXT    REFERENCES users(id) ON DELETE RESTRICT,
  createdBy           TEXT    NOT NULL,
  createdAt           TEXT    NOT NULL,
  approvedBy          TEXT,
  approvedAt          TEXT,
  rejectionReason     TEXT,
  selesaiAt           TEXT
);

CREATE TABLE ro_material (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  roId                INTEGER NOT NULL REFERENCES ro(id) ON DELETE RESTRICT,
  materialId          TEXT    NOT NULL REFERENCES materials(id) ON DELETE RESTRICT,  -- material OR jasa angkut
  parentRoMaterialId  INTEGER REFERENCES ro_material(id) ON DELETE RESTRICT,          -- non-null only for 1:1 paired JASA_ANGKUT child
  targetVolumeX100    INTEGER NOT NULL CHECK (targetVolumeX100 > 0),
  hargaJualX100       INTEGER NOT NULL CHECK (hargaJualX100 >= 0),
  hargaBeliX100       INTEGER NOT NULL CHECK (hargaBeliX100 >= 0),
  kenaPpn             INTEGER NOT NULL DEFAULT 0 CHECK (kenaPpn IN (0,1)),
  urutan              INTEGER NOT NULL DEFAULT 0,
  CHECK (parentRoMaterialId IS NULL OR hargaBeliX100 = hargaJualX100)
);

-- ============ JURNAL ============
CREATE TABLE jurnal (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  roId        INTEGER NOT NULL REFERENCES ro(id) ON DELETE RESTRICT,
  tanggal     TEXT    NOT NULL,                          -- the GI date
  statusLock  TEXT    NOT NULL DEFAULT 'OPEN' CHECK (statusLock IN ('OPEN','LOCKED')),
  lockedBy    TEXT,
  lockedAt    TEXT,
  lockMode    TEXT    CHECK (lockMode IS NULL OR lockMode IN ('MANUAL','OTOMATIS')),
  createdAt   TEXT    NOT NULL,
  updatedAt   TEXT    NOT NULL,
  UNIQUE (roId, tanggal),
  CHECK (statusLock = 'OPEN' OR lockedAt IS NOT NULL)
);

CREATE TABLE jurnal_material (            -- per-item summary; created/updated (upsert) at LOCK, never deleted
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  jurnalId       INTEGER NOT NULL REFERENCES jurnal(id) ON DELETE RESTRICT,
  roMaterialId   INTEGER NOT NULL REFERENCES ro_material(id) ON DELETE RESTRICT,
  jumlahSj       INTEGER NOT NULL DEFAULT 0 CHECK (jumlahSj >= 0),
  volumeX100     INTEGER NOT NULL DEFAULT 0 CHECK (volumeX100 >= 0),
  hargaBeliX100  INTEGER NOT NULL CHECK (hargaBeliX100 >= 0),
  hargaJualX100  INTEGER NOT NULL CHECK (hargaJualX100 >= 0),
  nominalBeli    INTEGER NOT NULL CHECK (nominalBeli >= 0),
  nominalJual    INTEGER NOT NULL CHECK (nominalJual >= 0),
  UNIQUE (jurnalId, roMaterialId)
);

-- ============ SURAT JALAN (GI) ============
CREATE TABLE surat_jalan (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  nomorNota        TEXT    CHECK (nomorNota IS NULL OR length(trim(nomorNota)) > 0), -- optional manual ticket; unique where non-null
  roId             INTEGER NOT NULL REFERENCES ro(id) ON DELETE RESTRICT,
  roMaterialId     INTEGER NOT NULL REFERENCES ro_material(id) ON DELETE RESTRICT,
  jurnalId         INTEGER NOT NULL REFERENCES jurnal(id) ON DELETE RESTRICT,
  tanggalGi        TEXT    NOT NULL,                     -- decides the Jurnal; must equal jurnal.tanggal
  tanggalDibuat    TEXT    NOT NULL,                     -- real entry timestamp, never edited
  armadaId         TEXT    REFERENCES armada(id) ON DELETE RESTRICT,
  nopol            TEXT    NOT NULL,                     -- printed snapshot
  driver           TEXT,
  panjangCm        REAL,
  lebarCm          REAL,
  tinggiCm         REAL,
  koreksiTinggiCm  REAL,
  volumeX100       INTEGER NOT NULL CHECK (volumeX100 > 0),
  status           TEXT    NOT NULL DEFAULT 'SEMENTARA' CHECK (status IN ('SEMENTARA','RESMI','DIBATALKAN')),
  createdById      TEXT    REFERENCES users(id) ON DELETE RESTRICT,
  createdBy        TEXT    NOT NULL,
  cancelledBy      TEXT,
  cancelledAt      TEXT,
  cancelReason     TEXT
);

-- ============ NUMBERING ============
CREATE TABLE doc_sequence (
  jenis       TEXT    NOT NULL CHECK (jenis IN ('CO','INV','BP21','BP23')),
  periode     TEXT    NOT NULL CHECK (length(periode) = 7),   -- 'YYYY-MM' (WIB)
  lastNumber  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (jenis, periode)
);

-- ============ BKK (Cash Out) ============
CREATE TABLE bkk (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  nomorBKK           TEXT    NOT NULL UNIQUE,            -- CO/YYYY/MM/NNNN
  roId               INTEGER NOT NULL REFERENCES ro(id) ON DELETE RESTRICT,
  supplierId         TEXT    NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
  tanggal            TEXT    NOT NULL,                   -- creation date (WIB)
  bank               TEXT    NOT NULL CHECK (length(trim(bank)) > 0),             -- snapshot of suppliers.bank
  noRekening         TEXT    NOT NULL CHECK (length(trim(noRekening)) > 0),       -- snapshot
  rekeningAtasNama   TEXT    NOT NULL CHECK (length(trim(rekeningAtasNama)) > 0), -- snapshot
  penerima           TEXT,                               -- "Dibayar ke"
  rekeningSumber     TEXT,                               -- optional company account
  totalBruto         INTEGER NOT NULL CHECK (totalBruto >= 0),
  totalPotonganPph   INTEGER NOT NULL DEFAULT 0 CHECK (totalPotonganPph >= 0),
  totalNetto         INTEGER NOT NULL CHECK (totalNetto >= 0),
  status             TEXT    NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','DITOLAK','DITARIK')),
  tanggalLunas       TEXT,                               -- set at APPROVED (legacy name: tanggalBayar)
  createdById        TEXT    REFERENCES users(id) ON DELETE RESTRICT,
  createdBy          TEXT    NOT NULL,                   -- display/email snapshot for print footer
  createdAt          TEXT    NOT NULL,
  approvedBy         TEXT,
  approvedAt         TEXT,
  rejectionReason    TEXT,
  withdrawnBy        TEXT,
  withdrawnAt        TEXT,
  parentBkkId        INTEGER REFERENCES bkk(id) ON DELETE RESTRICT,   -- optional: BKK this one replaces
  CHECK (totalNetto = totalBruto - totalPotonganPph)
);

CREATE TABLE bkk_line (                    -- one line = one Jurnal x one item
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  bkkId             INTEGER NOT NULL REFERENCES bkk(id) ON DELETE RESTRICT,
  jurnalMaterialId  INTEGER NOT NULL REFERENCES jurnal_material(id) ON DELETE RESTRICT,
  tanggalJurnal     TEXT    NOT NULL,        -- snapshot, printed on the row
  materialNama      TEXT    NOT NULL,        -- snapshot
  itemType          TEXT    NOT NULL CHECK (itemType IN ('MATERIAL','JASA_ANGKUT')),
  volumeX100        INTEGER NOT NULL CHECK (volumeX100 > 0),
  hargaSatuanX100   INTEGER NOT NULL CHECK (hargaSatuanX100 >= 0),   -- purchase price
  jumlahBruto       INTEGER NOT NULL CHECK (jumlahBruto >= 0),
  jenisPajak        TEXT    NOT NULL DEFAULT 'NONE' CHECK (jenisPajak IN ('NONE','PPH21','PPH23')),
  tarifPphBp        INTEGER NOT NULL DEFAULT 0 CHECK (tarifPphBp >= 0),
  potonganPph       INTEGER NOT NULL DEFAULT 0 CHECK (potonganPph >= 0),
  aktif             INTEGER NOT NULL DEFAULT 1 CHECK (aktif IN (0,1))  -- 1 while the BKK is PENDING or APPROVED
);

-- ============ INVOICE ============
CREATE TABLE invoice (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  nomorInvoice       TEXT    NOT NULL UNIQUE,            -- INV/YYYY/MM/NNNN
  roId               INTEGER NOT NULL REFERENCES ro(id) ON DELETE RESTRICT,
  customerId         TEXT    NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  tanggal            TEXT    NOT NULL,
  customerNama       TEXT    NOT NULL,                   -- snapshot
  customerAlamat     TEXT,                               -- snapshot
  npwp               TEXT,                               -- snapshot
  kirimKeRekening    TEXT,                               -- company receiving account, snapshot
  rekeningAtasNama   TEXT,
  totalDpp           INTEGER NOT NULL CHECK (totalDpp >= 0),
  totalPpn           INTEGER NOT NULL DEFAULT 0 CHECK (totalPpn >= 0),
  totalPph           INTEGER NOT NULL DEFAULT 0 CHECK (totalPph >= 0),
  totalTagihan       INTEGER NOT NULL CHECK (totalTagihan >= 0),         -- totalDpp + totalPpn - totalPph
  status             TEXT    NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','DITOLAK','DITARIK')),
  statusBayar        TEXT    NOT NULL DEFAULT 'BELUM_DIBAYAR' CHECK (statusBayar IN ('BELUM_DIBAYAR','LUNAS')),
  tanggalBayar       TEXT,
  paidMarkedBy       TEXT,
  paidMarkedAt       TEXT,
  nomorFakturPajak   TEXT,                               -- typed manually, only when APPROVED
  createdById        TEXT    REFERENCES users(id) ON DELETE RESTRICT,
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
  hargaSatuanX100   INTEGER NOT NULL CHECK (hargaSatuanX100 >= 0),   -- selling price
  dpp               INTEGER NOT NULL CHECK (dpp >= 0),
  tarifPpnBp        INTEGER NOT NULL DEFAULT 0 CHECK (tarifPpnBp >= 0),
  ppnNominal        INTEGER NOT NULL DEFAULT 0 CHECK (ppnNominal >= 0),
  tarifPphBp        INTEGER NOT NULL DEFAULT 0 CHECK (tarifPphBp >= 0),
  pphNominal        INTEGER NOT NULL DEFAULT 0 CHECK (pphNominal >= 0),
  aktif             INTEGER NOT NULL DEFAULT 1 CHECK (aktif IN (0,1))
);

-- ============ WITHHOLDING TAX RECORDS (kept, consolidated 1 row per BKK per taxType/rate) ============
CREATE TABLE pph23_records (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  tanggal        TEXT    NOT NULL,
  noBuktiPotong  TEXT    NOT NULL UNIQUE,                -- BUPOT-23/BAS/YYYY/MM/NNNN via doc_sequence ('BP23')
  noBkk          TEXT,
  bkkId          INTEGER NOT NULL REFERENCES bkk(id) ON DELETE RESTRICT,
  vendor         TEXT    NOT NULL,
  vendorId       TEXT    REFERENCES suppliers(id) ON DELETE RESTRICT,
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
CREATE TABLE pph21_records (                               -- identical, default tarifBp = 250, BUPOT-21/BAS/YYYY/MM/NNNN ('BP21')
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  tanggal        TEXT    NOT NULL,
  noBuktiPotong  TEXT    NOT NULL UNIQUE,
  noBkk          TEXT,
  bkkId          INTEGER NOT NULL REFERENCES bkk(id) ON DELETE RESTRICT,
  vendor         TEXT    NOT NULL,
  vendorId       TEXT    REFERENCES suppliers(id) ON DELETE RESTRICT,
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

-- ============ AUDIT LOGS (same columns as before, integer ids, real foreign keys; append-only) ============
CREATE TABLE jurnal_audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  jurnalId INTEGER NOT NULL REFERENCES jurnal(id) ON DELETE RESTRICT,
  action TEXT NOT NULL, actorId TEXT, actorName TEXT NOT NULL, actorRole TEXT NOT NULL,
  reason TEXT, details TEXT, "timestamp" TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE bkk_audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bkkId INTEGER NOT NULL REFERENCES bkk(id) ON DELETE RESTRICT,
  action TEXT NOT NULL, actorId TEXT, actorName TEXT NOT NULL, actorRole TEXT NOT NULL,
  reason TEXT, details TEXT, "timestamp" TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE invoice_audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoiceId INTEGER NOT NULL REFERENCES invoice(id) ON DELETE RESTRICT,
  action TEXT NOT NULL, actorId TEXT, actorName TEXT NOT NULL, actorRole TEXT NOT NULL,
  reason TEXT, details TEXT, "timestamp" TEXT NOT NULL, created_at TEXT NOT NULL
);

-- ============ ATTACHMENTS (optional archive attachments only; never gate document status) ============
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
```

**Columns intentionally removed** (do not re-introduce): from `received_order`: `nomorPo`, `customer`, `customerAddress`, `materialId`, `materialName`, `materialCategory`, `pphRate`, `satuan`, `totalOrder`, `terkirim`, `hargaJual`, `hargaBeli`, `items`, `jenis`, `hubungkanNomorPoMaterial`, `satuanJasaAngkut`, `poUpdatedBy`, `poUpdatedAt`; from `surat_jalan`: `poNumber`, `nomorRO`, `preOrderId`, `customer`, `material`, `isPpn`, `waktu`, `tanggal`, `tanggalJadwal`; from `jurnal_gi`: all copied or JSON columns; from `bkk`: `kodeTransaksi`, `perusahaan`, `material`, `ritaseCount`, `kubikasi`, `hargaSatuan`, `amount`, `statusBayar`, `rekeningTujuan`, `nomorRO`, `preOrderId`, `jurnalId`, `poNumber`, `subDetail`, `volume`, `satuan`, `jenis`, `timestamp`, `periode`, `customerId`, `verifiedBy`, `verifiedAt`, `version`, `isRevision`; from `invoices`: `kodeTransaksi`, `nomorRO`, `preOrderId`, `jurnalId`, `poNumber`, `perusahaan`, `material`, `jenis`, `volume`, `satuan`, `hargaSatuan`, `subtotalJasa`, duplicated `ppn`/`pph`/`tarifPpn`/`tarifPph`/`dpp` header columns, `amount`, `waktu`, `timestamp`, `periode`, `customer`, `materialType`, `statusFaktur`, `verifiedBy`, `verifiedAt`, `version`, `isRevision`.

Where the front end needs the old display strings, compute them: `statusBayar` of a BKK is `'Lunas'` when `status = 'APPROVED'`, otherwise `'Belum Dibayar'`; the printed "Jenis RO" is `bentukMuatan || ' | ' || label(jenisRO)` with `JASA_ANGKUT_MATERIAL` shown as `JASA ANGKUT + MATERIAL`, `MATERIAL_SAJA` as `MATERIAL SAJA`, `JASA_ANGKUT_SAJA` as `JASA ANGKUT SAJA`.

---

## 9. Relations

```mermaid
erDiagram
  customers ||--o{ ro : "orders"
  suppliers ||--o{ ro : "supplies"
  ro ||--o{ ro_material : "has items"
  ro_material ||--o| ro_material : "paired jasa angkut"
  materials ||--o{ ro_material : "item"
  suppliers ||--o{ supplier_materials : "catalog"
  materials ||--o{ supplier_materials : "price"
  ro ||--o{ jurnal : "daily"
  jurnal ||--o{ surat_jalan : "contains"
  ro_material ||--o{ surat_jalan : "item"
  armada ||--o{ surat_jalan : "truck"
  jurnal ||--o{ jurnal_material : "summary"
  ro_material ||--o{ jurnal_material : "per item"
  jurnal ||--o{ jurnal_audit_logs : "history"
  ro ||--o{ bkk : "basis"
  suppliers ||--o{ bkk : "paid to"
  bkk ||--o{ bkk_line : "lines"
  jurnal_material ||--o{ bkk_line : "selected"
  bkk ||--o{ pph21_records : "withholding"
  bkk ||--o{ pph23_records : "withholding"
  bkk ||--o{ bkk_audit_logs : "history"
  bkk ||--o{ bkk_documents : "attachments"
  ro ||--o{ invoice : "basis"
  customers ||--o{ invoice : "billed"
  invoice ||--o{ invoice_line : "lines"
  jurnal_material ||--o{ invoice_line : "selected"
  invoice ||--o{ invoice_audit_logs : "history"
  invoice ||--o{ invoice_documents : "attachments"
```

| Parent | Child | Cardinality | Foreign key | Rule |
|---|---|---|---|---|
| `customers` | `ro` | 1:N | `ro.customerId` | |
| `suppliers` | `ro` | 1:N | `ro.supplierId` | one supplier per RO |
| `ro` | `ro_material` | 1:N | `ro_material.roId` | root `UNIQUE(roId, materialId) WHERE parentRoMaterialId IS NULL`; paired child `UNIQUE(parentRoMaterialId) WHERE parentRoMaterialId IS NOT NULL` |
| `ro_material` | `ro_material` | 1:0..1 | `ro_material.parentRoMaterialId` | 1:1 paired `JASA_ANGKUT` item for `JASA_ANGKUT_MATERIAL` |
| `materials` | `ro_material` | 1:N | `ro_material.materialId` | material or jasa angkut |
| `suppliers` x `materials` | `supplier_materials` | N:N | (`supplierId`,`materialId`) | items of an RO must exist here for the RO's supplier |
| `ro` | `jurnal` | 1:N | `jurnal.roId` | UNIQUE(`roId`,`tanggal`) |
| `jurnal` | `surat_jalan` | 1:N | `surat_jalan.jurnalId` | `tanggalGi = jurnal.tanggal`; Jurnal must be OPEN |
| `ro_material` | `surat_jalan` | 1:N | `surat_jalan.roMaterialId` | basis for quota; `ro_material.roId = surat_jalan.roId`; `parentRoMaterialId IS NULL` |
| `ro` | `surat_jalan` | 1:N | `surat_jalan.roId` | must equal the Jurnal's `roId` |
| `armada` | `surat_jalan` | 1:N | `surat_jalan.armadaId` | |
| `jurnal` | `jurnal_material` | 1:N | `jurnal_material.jurnalId` | UNIQUE(`jurnalId`,`roMaterialId`) |
| `ro_material` | `jurnal_material` | 1:N | `jurnal_material.roMaterialId` | |
| `jurnal` | `jurnal_audit_logs` | 1:N | `jurnalId` | lock, unlock, auto-lock, GI cancellation |
| `ro` | `bkk` | 1:N | `bkk.roId` | all lines come from this RO |
| `suppliers` | `bkk` | 1:N | `bkk.supplierId` | must equal the RO's supplier |
| `bkk` | `bkk_line` | 1:N | `bkk_line.bkkId` | |
| `jurnal_material` | `bkk_line` | 1:N over time, **at most one active** | `bkk_line.jurnalMaterialId` | partial unique index where `aktif = 1` |
| `bkk` | `pph21_records`, `pph23_records` | 1:N | `bkkId` | created at APPROVE (1 per BKK per taxType/rate) |
| `bkk` | `bkk_audit_logs`, `bkk_documents` | 1:N | `bkkId` | `bkk_documents` optional archive only |
| `ro` | `invoice` | 1:N | `invoice.roId` | |
| `customers` | `invoice` | 1:N | `invoice.customerId` | must equal the RO's customer |
| `invoice` | `invoice_line` | 1:N | `invoice_line.invoiceId` | |
| `jurnal_material` | `invoice_line` | 1:N over time, **at most one active** | `invoice_line.jurnalMaterialId` | partial unique index where `aktif = 1` |
| `invoice` | `invoice_audit_logs`, `invoice_documents` | 1:N | `invoiceId` | `invoice_documents` optional archive only |

A Jurnal can be in many BKK and many Invoice over time (after documents are withdrawn or rejected), but at any moment in at most one active BKK and at most one active Invoice.

---

## 10. Integrity guards (indexes and triggers)

Indexes and triggers are a second line of defense. The service layer still validates first and returns friendly Indonesian error messages; map every `RAISE(ABORT, ...)` message to a proper user-facing error.

### 10.1 Indexes

```sql
-- the core uniqueness rules in the system:
CREATE UNIQUE INDEX ux_bkk_line_active     ON bkk_line(jurnalMaterialId)     WHERE aktif = 1;
CREATE UNIQUE INDEX ux_invoice_line_active ON invoice_line(jurnalMaterialId) WHERE aktif = 1;
CREATE UNIQUE INDEX ux_ro_material_root    ON ro_material(roId, materialId)  WHERE parentRoMaterialId IS NULL;
CREATE UNIQUE INDEX ux_ro_material_child   ON ro_material(parentRoMaterialId) WHERE parentRoMaterialId IS NOT NULL;
CREATE UNIQUE INDEX ux_sj_nomor_nota       ON surat_jalan(nomorNota)         WHERE nomorNota IS NOT NULL;

-- performance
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
```

### 10.2 Triggers

```sql
-- ---------- GI ----------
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
  SELECT RAISE(ABORT,'quota already reached')
    WHERE (SELECT COALESCE(SUM(volumeX100),0) FROM surat_jalan
            WHERE roMaterialId = NEW.roMaterialId AND status IN ('SEMENTARA','RESMI'))
          >= (SELECT targetVolumeX100 FROM ro_material WHERE id = NEW.roMaterialId);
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

-- ---------- Jurnal ----------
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

-- ---------- BKK ----------
CREATE TRIGGER trg_bkk_before_update BEFORE UPDATE ON bkk
BEGIN
  SELECT RAISE(ABORT,'BKK content is immutable')
    WHERE NEW.nomorBKK IS NOT OLD.nomorBKK OR NEW.roId IS NOT OLD.roId OR NEW.supplierId IS NOT OLD.supplierId
       OR NEW.bank IS NOT OLD.bank OR NEW.noRekening IS NOT OLD.noRekening
       OR NEW.rekeningAtasNama IS NOT OLD.rekeningAtasNama OR NEW.penerima IS NOT OLD.penerima
       OR NEW.totalBruto IS NOT OLD.totalBruto OR NEW.totalPotonganPph IS NOT OLD.totalPotonganPph
       OR NEW.totalNetto IS NOT OLD.totalNetto OR NEW.tanggal IS NOT OLD.tanggal
       OR NEW.createdById IS NOT OLD.createdById;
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

-- ---------- Invoice ----------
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

-- ---------- no hard deletes / append-only logs ----------
-- Repeat the following pattern for: ro, ro_material, jurnal, jurnal_material, surat_jalan,
-- bkk, bkk_line, invoice, invoice_line, pph21_records, pph23_records
CREATE TRIGGER trg_no_delete_jurnal BEFORE DELETE ON jurnal
BEGIN SELECT RAISE(ABORT,'rows of this table cannot be deleted'); END;
-- Audit logs: forbid UPDATE and DELETE on jurnal_audit_logs, bkk_audit_logs, invoice_audit_logs
CREATE TRIGGER trg_jurnal_audit_no_update BEFORE UPDATE ON jurnal_audit_logs
BEGIN SELECT RAISE(ABORT,'audit logs are append-only'); END;
CREATE TRIGGER trg_jurnal_audit_no_delete BEFORE DELETE ON jurnal_audit_logs
BEGIN SELECT RAISE(ABORT,'audit logs are append-only'); END;
```

Test every trigger in Section 19. Rules that cannot be enforced in SQL (actor roles such as "only SUPERADMIN may approve", WIB date comparisons against "today", formulas) live in the service layer.

---

## 11. Atomic operations

Every operation below runs in a single transaction opened with `BEGIN IMMEDIATE` (so concurrent writers queue instead of overwriting each other), commits all effects together, and writes its audit-log row inside the same transaction. `today` always means the current date in Asia/Jakarta.

### 11.1 Read: remaining quota (shown before and while creating a GI)

```sql
SELECT rm.id,
       rm.targetVolumeX100,
       COALESCE(SUM(sj.volumeX100), 0)                       AS usedX100,        -- SEMENTARA + RESMI
       rm.targetVolumeX100 - COALESCE(SUM(sj.volumeX100), 0) AS remainingX100    -- negative = overage
FROM ro_material rm
LEFT JOIN surat_jalan sj ON sj.roMaterialId = rm.id AND sj.status IN ('SEMENTARA','RESMI')
WHERE rm.roId = :roId
  AND rm.parentRoMaterialId IS NULL
GROUP BY rm.id;
```

### 11.2 CreateGI

```text
BEGIN IMMEDIATE
  ro = SELECT * FROM ro WHERE id = :roId                 -> must be status APPROVED
  rm = SELECT * FROM ro_material WHERE id = :roMaterialId AND roId = :roId
  assert rm.parentRoMaterialId IS NULL                   -- never allow direct GI on derived JASA_ANGKUT child
  assert :tanggalGi >= ro.tanggalMulaiKontrak AND :tanggalGi <= today
  used = SUM(volumeX100) of surat_jalan for rm with status IN (SEMENTARA, RESMI)
  assert used < rm.targetVolumeX100                      -- else reject: target already reached
  j = SELECT * FROM jurnal WHERE roId = :roId AND tanggal = :tanggalGi
  if j is null: INSERT jurnal (roId, tanggal, 'OPEN', createdAt, updatedAt); log JURNAL_AUTO_CREATE
  else if j.statusLock = 'LOCKED': ROLLBACK with error "Jurnal LOCKED, unlock required" (Section D of the workflow)
  volumeX100 = round_half_up((panjangCm * lebarCm * max(0, tinggiCm + koreksiTinggiCm)) / 10000)
  assert volumeX100 > 0
  nomorNota  = trim(:nomorNota) or NULL                  -- optional manual input; unique where non-null
  INSERT surat_jalan (..., nomorNota, tanggalGi, tanggalDibuat = now, createdById, createdBy, status 'SEMENTARA')
  UPDATE jurnal SET updatedAt = now WHERE id = j.id
COMMIT
return: GI, remaining quota after this GI (negative means this GI crossed the target; show the overage)
```

### 11.3 CancelGI

```text
BEGIN IMMEDIATE
  sj = SELECT * FROM surat_jalan WHERE id = :id          -> status SEMENTARA or RESMI
  assert reason not empty
  if sj.status = 'RESMI': assert its jurnal.statusLock = 'OPEN'   (user must unlock first)
  UPDATE surat_jalan SET status='DIBATALKAN', cancelledBy, cancelledAt, cancelReason
  UPDATE jurnal SET updatedAt = now
  INSERT jurnal_audit_logs (action 'BATAL_GI', reason, details = nomorNota + volume)
COMMIT
```

### 11.4 LockJurnal (manual or automatic)

```text
BEGIN IMMEDIATE
  j = SELECT * FROM jurnal WHERE id = :id                -> must be OPEN
  UPDATE surat_jalan SET status='RESMI' WHERE jurnalId = :id AND status = 'SEMENTARA'
  for every root ro_material (parentRoMaterialId IS NULL) that has at least one GI (any status) in this jurnal, or already has a jurnal_material row:
      n, v = COUNT(*), SUM(volumeX100) of RESMI GI of that item in this jurnal   (0 if none)
      prices = rm.hargaBeliX100, rm.hargaJualX100
      nominalBeli = (v * hargaBeliX100 + 5000) / 10000 ; nominalJual likewise
      UPSERT jurnal_material (jurnalId, roMaterialId = rm.id, jumlahSj = n, volumeX100 = v, ...)
      if ro.jenisRO = 'JASA_ANGKUT_MATERIAL':
          child = SELECT * FROM ro_material WHERE parentRoMaterialId = rm.id
          childNominalBeli = (v * child.hargaBeliX100 + 5000) / 10000
          childNominalJual = (v * child.hargaJualX100 + 5000) / 10000
          UPSERT jurnal_material (jurnalId, roMaterialId = child.id, jumlahSj = n, volumeX100 = v, ...)
      (never delete a jurnal_material row; a row with volume 0 is simply not offered to BKK/Invoice)
  UPDATE jurnal SET statusLock='LOCKED', lockedBy, lockedAt = now, lockMode ('MANUAL'|'OTOMATIS'), updatedAt
  INSERT jurnal_audit_logs (action 'LOCK' or 'AUTO_LOCK')
  evaluate RO completion (R-RO-07); if satisfied: UPDATE ro SET status='SELESAI', selesaiAt = now
COMMIT
```

### 11.5 UnlockJurnal

```text
BEGIN IMMEDIATE
  j must be LOCKED; reason mandatory
  assert no bkk_line / invoice_line with aktif = 1 for the jurnal's jurnal_material rows
         (otherwise return a message naming the BKK/Invoice number and status: "withdraw it first")
  UPDATE jurnal SET statusLock='OPEN', lockedBy=NULL, lockedAt=NULL, lockMode=NULL, updatedAt = now
  UPDATE ro SET status='APPROVED', selesaiAt=NULL WHERE id = j.roId AND status = 'SELESAI'   -- D-41
  INSERT jurnal_audit_logs (action 'UNLOCK', reason, details = previous lockedBy/lockedAt)
COMMIT
```

### 11.6 SubmitBKK (analogous for SubmitInvoice using selling prices, `kenaPpn`, and Invoice PPh)

```text
BEGIN IMMEDIATE
  ro = SELECT * FROM ro WHERE id = :roId ; s = SELECT * FROM suppliers WHERE id = ro.supplierId
  assert s.bank, s.noRekening, s.rekeningAtasNama are all non-empty   (else tell Superadmin to complete the supplier master)
  assert every :jurnalId belongs to :roId and is LOCKED
  rows = jurnal_material of those jurnal WHERE volumeX100 > 0, joined to ro_material, materials
  assert none of the rows already has an active bkk_line (the partial unique index also guarantees this)
  for each row: jumlahBruto = (volumeX100 * hargaBeliX100 + 5000) / 10000
                jenisPajak  = optional user choice ('NONE' default | 'PPH23' | 'PPH21')
                tarifPphBp  = 0 ('NONE') | 200 ('PPH23') | 250 ('PPH21')
                potonganPph = (jumlahBruto * tarifPphBp + 5000) / 10000
  totals = sums ; totalNetto = totalBruto - totalPotonganPph
  n = nextNumber('CO', 'YYYY-MM' in WIB)                  -- Section 13
  INSERT bkk (nomorBKK, roId, supplierId, bank, noRekening, rekeningAtasNama, penerima copied from supplier,
              totals, status 'PENDING', tanggal = today, createdById, createdBy, createdAt)
  INSERT bkk_line for each row (snapshots: tanggalJurnal, materialNama, itemType, volumeX100, hargaSatuanX100, ...; aktif = 1)
  INSERT bkk_audit_logs (action 'AJUKAN')
COMMIT
```

### 11.7 WithdrawBKK / RejectBKK

```text
BEGIN IMMEDIATE
  b = SELECT * FROM bkk WHERE id = :id -> must be PENDING
  Withdraw: actor.id === b.createdById OR actor.role === 'SUPERADMIN'.  Reject: actor is SUPERADMIN and a reason is mandatory.
  UPDATE bkk SET status = 'DITARIK' | 'DITOLAK', withdrawnBy/At or rejectionReason
  (trigger trg_bkk_release_lines sets bkk_line.aktif = 0 for all its lines)
  INSERT bkk_audit_logs (action 'TARIK' | 'TOLAK', reason)
COMMIT
```

### 11.8 ApproveBKK

```text
BEGIN IMMEDIATE
  actor must be SUPERADMIN; b must be PENDING
  UPDATE bkk SET status='APPROVED', approvedBy, approvedAt = now, tanggalLunas = today
  for each distinct (jenisPajak, tarifPphBp) among bkk_line where jenisPajak <> 'NONE':
      dpp = SUM(jumlahBruto), potongan = SUM(potonganPph)
      noBuktiPotong = nextNumber(jenisPajak = 'PPH21' ? 'BP21' : 'BP23', 'YYYY-MM' in WIB)
      INSERT pph21_records / pph23_records (tanggal = b.tanggal, noBuktiPotong, noBkk = b.nomorBKK, bkkId = b.id,
                                            vendor = supplier.name, vendorId = b.supplierId, tarifBp, dpp, potonganPph = potongan,
                                            nettoBkk = b.totalNetto, statusBupot = 'TERBIT', created_at = now)
  INSERT bkk_audit_logs (action 'APPROVE')
  (the Jurnal are frozen because their bkk_line rows remain aktif = 1)
COMMIT
```

### 11.9 Invoice approval and payment

- **ApproveInvoice / WithdrawInvoice / RejectInvoice:** identical pattern to 11.6 to 11.8 (no tax records are created at approval; the tax invoice number is entered later; PPN 11% on `kenaPpn = 1`, PPh default `ROUND(materials.pphRate * 100)` with optional 0 override, `totalTagihan = totalDpp + totalPpn - totalPph`).
- **MarkInvoicePaid:** actor ADMIN or SUPERADMIN; invoice must be `APPROVED`; `tanggalBayar` mandatory; set `statusBayar='LUNAS'`, `paidMarkedBy/At`; log `TANDAI_LUNAS`.
- **RevertInvoicePaid:** actor SUPERADMIN only; reason mandatory; set `statusBayar='BELUM_DIBAYAR'` and clear payment fields; log `BATAL_LUNAS`.
- **SetFakturPajak:** invoice must be `APPROVED`; stores `nomorFakturPajak`; log `ISI_FAKTUR_PAJAK`.

### 11.10 Approve / reject RO and user accounts

- **ApproveRO / RejectRO:** SUPERADMIN only; RO must be `MENUNGGU_APPROVAL`; reject needs a reason.
- **ApproveUser / RejectUser:** SUPERADMIN only; set `users.status`, `approvedBy`, `approvedAt` (and `aktif = 1` on `APPROVED`, `aktif = 0` on `REJECTED`).

---

## 12. Scheduler: automatic lock at 23:59 WIB

- Run every day at **23:59:00 Asia/Jakarta** (use a timezone-aware scheduler; do not rely on the server's local timezone).
- Job: select every Jurnal with `statusLock = 'OPEN'` and lock each one with the 11.4 procedure (`lockMode = 'OTOMATIS'`, actor `SISTEM`), each Jurnal in its own transaction so one failure does not block the rest. Log failures and alert.
- **Idempotent:** a Jurnal that is already LOCKED is skipped; running the job twice is harmless.
- **Catch-up rule (server was down at 23:59):** on startup and every hour, lock any OPEN Jurnal whose `updatedAt` date (WIB) is earlier than today. Every action that changes an OPEN Jurnal (adding a GI, cancelling a GI, unlocking) must set `jurnal.updatedAt = now`.
- A Jurnal that was unlocked today for a late GI and then forgotten is locked by this same job at 23:59 today (decision D-13).

---

## 13. Document numbering

Formats:
- **RO:** `RO-<PREFIX>-<MMYYYY>-<NNN>` (example `RO-LW-112026-001`), using `customers.kodePrefix` (sanitized uppercase; fallback first 4 alphanumeric chars) and `MMYYYY` in WIB, assigned atomically inside `BEGIN IMMEDIATE` on RO creation.
- **BKK:** `CO/YYYY/MM/NNNN` (example `CO/2026/11/0001`).
- **Invoice:** `INV/YYYY/MM/NNNN` (example `INV/2026/11/0001`).
- **Bukti Potong:** `BUPOT-21/BAS/YYYY/MM/NNNN` (`BP21`) and `BUPOT-23/BAS/YYYY/MM/NNNN` (`BP23`).
- **GI (`nomorNota`):** optional manual input by admin (`NULL` when blank; unique where non-null, never reused).

`NNNN` is zero-padded to at least 4 digits and resets each month; `YYYY/MM` is the **creation/approval month in WIB**.

```sql
-- inside the submission / approval transaction (BEGIN IMMEDIATE already holds the write lock)
INSERT INTO doc_sequence (jenis, periode, lastNumber) VALUES (:jenis, :periode, 1)
ON CONFLICT (jenis, periode) DO UPDATE SET lastNumber = lastNumber + 1
RETURNING lastNumber;        -- requires SQLite >= 3.35; otherwise UPSERT then SELECT in the same transaction

-- CO / INV: jenis || '/' || substr(periode,1,4) || '/' || substr(periode,6,2) || '/' || printf('%04d', lastNumber)
-- BP21 / BP23: 'BUPOT-' || substr(jenis,3,2) || '/BAS/' || substr(periode,1,4) || '/' || substr(periode,6,2) || '/' || printf('%04d', lastNumber)
```

Rules: assigned only at submission (`CO`/`INV`) or BKK approval (`BP21`/`BP23`); numbers of withdrawn or rejected documents are never reused (gaps are acceptable and auditable); `UNIQUE` constraints on `bkk.nomorBKK`, `invoice.nomorInvoice`, and `noBuktiPotong` are the last safety net.

---

## 14. Printed documents

### 14.1 BKK / Cash Out (layout taken from the real sample)

Page title: **CASH-OUT (KEPERLUAN INTERNAL)**. Printable in **all statuses** (`PENDING` / `APPROVED` = LUNAS / `DITOLAK` / `DITARIK`).

| Printed label | Source |
|---|---|
| Supplier | `suppliers.name` of `bkk.supplierId` |
| Ke Rekening | `bkk.bank` + " - " + `bkk.noRekening` |
| Rek. A/N | `bkk.rekeningAtasNama` |
| Dibayar ke | `${bkk.rekeningAtasNama} - ${bkk.penerima}` (matching `BkkPrintModal.jsx` and sample "UKHY DIAN - UKHY DIAN") |
| No. CO | `bkk.nomorBKK` (`CO/YYYY/MM/NNNN`) |
| Customer | `customers.name` of `ro.customerId` |
| **No. RO** | `ro.nomorRO` (**replaces the old label "No. PO"**) |
| No. PO Customer | `ro.nomorPoCustomer`, printed only when present |
| **Jenis RO** | `bentukMuatan` + " \| " + label of `jenisRO`, for example `CURAH \| JASA ANGKUT + MATERIAL` (**replaces "Jenis PO"**) |
| Item table | columns: **Item# / Deskripsi**, **Harga Satuan**, **Jumlah (CBM)**, **Jumlah** |
| One row per `bkk_line` | description = material name + " \| " + bentukMuatan, with the Jurnal date `YYYY-MM-DD` on the line below; Harga Satuan = `IDR` + `hargaSatuanX100/100` (2 decimals); Jumlah (CBM) = `volumeX100/100` (2 decimals); Jumlah = `IDR` + `jumlahBruto` |
| JUMLAH PEMBAYARAN (PEMBULATAN) | `IDR` + `totalNetto` (net of withholding; equals `totalBruto` when there is no tax) |
| Withholding lines | when `totalPotonganPph > 0`, print gross (`totalBruto`), withholding (`totalPotonganPph`), and net (`totalNetto`) lines; hidden when `totalPotonganPph = 0` |
| TERBILANG | amount in Indonesian words, generated at print time (not stored), for example "Empat Juta Dua Ratus Enam Puluh Sembilan Ribu Lima Ratus Lima Belas Rupiah" |
| Signature boxes | PEMBUKUAN, MENGETAHUI, MENYETUJUI, KASIR, PENERIMA (physical signatures; keep all five) |
| **Status and approver (new)** | print the system status (`PENDING` / `APPROVED` = LUNAS / `DITOLAK` / `DITARIK`) and, when approved, "Disetujui oleh <approvedBy>, <approvedAt>" |
| Footer | "Dicetak oleh: <printing user name>. Dibuat tanggal: DD/MM/YYYY HH:MM:SS WIB, oleh <createdBy email>." |

Numbers use `IDR 4,269,515.00` style as in the sample. Every print writes `bkk_audit_logs` (`action = 'CETAK'`, actor, timestamp).

Reference values from the sample (use as a rendering test): supplier UKHY DIAN, BCA - 6150832452, customer PT LION WINGS, item LIMESTONE | CURAH, date 2026-11-24, unit price 38,991.00, volume 109.50, line amount 4,269,515. (The original number "TRX-1795510149213" was an epoch-millisecond timestamp and is obsolete.)

### 14.2 Invoice

Reuse and adapt the existing [InvoicePrintModal.jsx](src/components/invoice/InvoicePrintModal.jsx) template: printable in all statuses, change all terminology to RO (removing "Purchase Order"), print `INV/YYYY/MM/NNNN`, render one row per `invoice_line`, show DPP, PPN, PPh, and `totalTagihan`, show the manually entered `nomorFakturPajak` when present, and show the same system status/approver banner as the BKK. Every print writes `invoice_audit_logs` (`action = 'CETAK'`, actor, timestamp).

---

## 15. Tax handling

- **BKK (D-29, V-02, V-05).** Existing code had no BKK PPh computation (`0` rows in `pph21_records` / `pph23_records`, and `tes5.pdf` shows `totalNetto = totalBruto`). Under the confirmed rule, each `bkk_line` defaults to `jenisPajak = 'NONE'` (`tarifPphBp = 0`, `potonganPph = 0`), and the user may optionally choose `PPH23` (`200` bp = 2.0%) or `PPH21` (`250` bp = 2.5%) per line at submission (`potonganPph = round_half_up(jumlahBruto * tarifPphBp / 10000)`). `bkk.totalPotonganPph` is the sum of line deductions; `totalNetto = totalBruto - totalPotonganPph`. When the BKK is `APPROVED`, consolidated records are created in `pph23_records` / `pph21_records` — **1 record per BKK per `(jenisPajak, tarifPphBp)`** — with `noBuktiPotong` auto-generated from `doc_sequence` (`BP23` -> `BUPOT-23/BAS/YYYY/MM/NNNN`; `BP21` -> `BUPOT-21/BAS/YYYY/MM/NNNN`) and `statusBupot = 'TERBIT'`.
- **Invoice (D-38, V-03).** Per line: `dpp = round_half_up(volumeX100 * hargaSatuanX100 / 10000)` using selling price. `ppnNominal = round_half_up(dpp * tarifPpnBp / 10000)` where `tarifPpnBp = 1100` (11%) when `ro_material.kenaPpn = 1` (defaulted from `ro.jenisWajibPajak` `'PKP'`/`'NON_PKP'`, editable per item at RO creation), else `0`. Invoice PPh defaults per line from `ROUND(materials.pphRate * 100)` (`200` for Curah/Jasa, `265` for Padat) with an optional `0` override at Invoice creation (`pphNominal = round_half_up(dpp * tarifPphBp / 10000)`). Header totals are sums of the rounded lines, and `totalTagihan = totalDpp + totalPpn - totalPph`.
- **Rounding.** Always per line, half-up, to whole rupiah; never recompute from totals.
- **Out of scope for now:** automatic tax invoice (faktur pajak) generation, e-Bupot export, payroll PPh 21 for drivers (the `pph21_records` table is tied to BKK payees, not to drivers).

---

## 16. Permissions and application changes

### 16.1 Permission matrix

| Action | ADMIN | SUPERADMIN |
|---|---|---|
| Create RO | yes | yes |
| Approve / reject RO | no | yes |
| Create GI | yes | yes |
| Cancel GI | yes | yes |
| Lock Jurnal | yes | yes |
| Unlock Jurnal (subject to Section 5.3 rules) | yes | yes |
| Create (submit) BKK / Invoice | yes | yes |
| Withdraw own pending BKK / Invoice | yes (`createdById`) | yes (any) |
| Approve / reject BKK / Invoice | no | yes |
| Mark Invoice paid; enter tax invoice number | yes | yes |
| Revert Invoice paid | no | yes |
| Print documents (all statuses) | yes | yes |
| Approve / reject user accounts | no | yes |
| Manage master data (customers, suppliers, materials, supplier prices, trucks, banks, currencies) | no (hidden in sidebar; API read for dropdowns, write blocked) | yes |
| View & export Reports | no (hidden in sidebar; API blocked) | yes |

Documents that a SUPERADMIN both created and approved must be flagged in audit reports (D-39).

### 16.2 What must change in the application (checklist)

1. Replace every use of `received_order`, `pre_orders`, `jurnal_gi` and the old `surat_jalan`, `bkk`, `invoices` shapes with the new tables; delete the legacy code paths that read `items`/`suratJalanDetails` JSON, `terkirim` counters, `preOrderId`, `poNumber`, `tanggalJadwal`, `pending_verification`/`revision_required`, and manual RO `close`.
2. Implement the operations of Section 11 as domain services (one function per operation) with `BEGIN IMMEDIATE` transactions; routes and UI call only these services.
3. Enable `PRAGMA foreign_keys = ON` on every connection and set WAL and `busy_timeout`.
4. Implement the scheduler (Section 12) and numbering (Section 13: `RO`, `CO`, `INV`, `BP21`, `BP23`).
5. **Auth & state architecture:** hash passwords with Node `crypto.scryptSync`, enforce server-issued signed Bearer session tokens on all `/api/*` routes (remove spoofable `x-user-role`/`x-user-id` trust), force all self-registrations to `ADMIN` + `PENDING` (remove `determineRoleByEmail` auto-promotion), and remove transactional/user/master `localStorage` caches and offline fallbacks from [DataContext.jsx](src/context/DataContext.jsx) and [AuthContext.jsx](src/context/AuthContext.jsx).
6. **RO form:** supplier first; items limited to active `supplier_materials` (including `JASA_ANGKUT`); `JASA_ANGKUT_MATERIAL` auto-pairs 1:1 child `JASA_ANGKUT` with `hargaBeli = hargaJual`; `jenisWajibPajak` defaults per-item `kenaPpn` (editable per item); contract start date; cargo form (`CURAH`; `BORONG` shown as unsupported); targets in m3 only; allow post-approval `nomorPoCustomer` edit only.
7. **GI form:** date picker (`tanggalGi`) with `min = contract start`, `max = today`; remove `tanggalJadwal`; optional manual `nomorNota`; select root Material item only (for `JASA_ANGKUT_MATERIAL`); show the item's remaining quota; show a warning (not a block) when this GI will cross the target; show a clear error when the target is already reached or the Jurnal is LOCKED (offer the unlock flow).
8. **Jurnal screens:** list per RO and date with status; Lock button (auto-deriving paired `JASA_ANGKUT` rows on `JASA_ANGKUT_MATERIAL`); Unlock dialog with mandatory reason; if the Jurnal is in an active document, show which BKK/Invoice and its status and offer "withdraw first".
9. **BKK / Invoice builders:** choose RO, list only LOCKED Jurnal not in an active document of the same kind, preview lines (Material + Jasa Angkut) and totals; BKK allows optional per-line `NONE` / `PPH23 (2.0%)` / `PPH21 (2.5%)`; Invoice uses `kenaPpn` (11%) and `materials.pphRate` with optional `0%` override; block BKK submission when supplier bank details are incomplete; show the assigned number after submission.
10. **SUPERADMIN approval inbox:** RO, BKK (single-stage -> `APPROVED` = `LUNAS`), Invoice, new users. Keep `bkk_documents`/`invoice_documents` only as optional archive attachments.
11. **Invoice detail:** payment status control (`BELUM_DIBAYAR` ↔ `LUNAS`), tax invoice number field (only when APPROVED).
12. **Printing:** Section 14, printable in all statuses for both BKK and Invoice, including multi-line `invoice_line` rendering, the new status/approver banner, and the `CETAK` log entry.
13. **User management (SUPERADMIN):** approval of accounts; login only for `status = 'APPROVED'` and `aktif = 1`; hashed passwords (`scryptSync`).
14. **Master data screens:** hidden from `ADMIN` in sidebar, `SUPERADMIN`-only mutations in API; remove `ton` and `m2` units; suppliers: bank details editable by SUPERADMIN.
15. Remove unsafe defaults anywhere in code: default BKK status `APPROVED`, default invoice `statusFaktur = 'APPROVED DJP'`, mixed-case statuses.
16. Error handling: translate trigger/constraint failures into Indonesian messages.

---

## 17. Reporting impact

Existing reports (profit and loss per RO, supplier report, PPh 21/23 report, PPN report, All-In-One) read the old tables and must be rebuilt on the new structure. **Rule: only official data feeds reports** (GI `RESMI`, Jurnal `LOCKED`, BKK `APPROVED`, Invoice `APPROVED`); temporary data is shown only in operational screens.

- **Delivered volume per item:** `SUM(volumeX100)` of GI with `status = 'RESMI'` (official); the operational "used quota" screen additionally counts `SEMENTARA`.
- **Profit and loss per RO (O-04: provide both views side-by-side):** *operational* = `SUM(nominalJual) - SUM(nominalBeli)` over LOCKED `jurnal_material`; *financial* = `SUM(invoice_line.dpp)` of APPROVED invoices minus `SUM(bkk_line.jumlahBruto)` of APPROVED BKK.
- **Self-approval audit flag (D-39):** highlight documents where `createdById` equals the approving `SUPERADMIN`'s user ID (or matching actor identity).
- **Supplier report:** APPROVED BKK per supplier; outstanding payable = LOCKED items without an active BKK line:

```sql
SELECT jm.id, j.roId, j.tanggal, jm.volumeX100, jm.nominalBeli
FROM jurnal_material jm
JOIN jurnal j ON j.id = jm.jurnalId
WHERE j.statusLock = 'LOCKED' AND jm.volumeX100 > 0
  AND NOT EXISTS (SELECT 1 FROM bkk_line bl WHERE bl.jurnalMaterialId = jm.id AND bl.aktif = 1);
```

- **Unbilled work:** same query with `invoice_line` and `nominalJual`.
- **Receivables:** APPROVED invoices with `statusBayar = 'BELUM_DIBAYAR'`.
- **PPh 21 / PPh 23 report:** from `pph21_records` / `pph23_records` by `tanggal`.
- **PPN report:** `SUM(ppnNominal)` of APPROVED invoice lines by period.
- **Overage report:** per item, official volume above target.

---

## 18. Migration plan

**Nature of the migration:** the product owner approved deleting all existing transactional data from RO to Invoice (including audit logs, attachments, legacy files under `server/data/uploads/`, and tax records; D-33) and keeping master data. Therefore there is **no data conversion of transactional data**: legacy transactional tables are dropped and the new structure is created empty. This script is destructive; the backup in step 1 is mandatory and the owner must confirm D-33 against the real production file immediately before running it.

### 18.1 Steps

1. **Freeze and back up.** Put the application in maintenance mode (no writes). Create two backups of `server/data/ptbas.db`: `sqlite3 ptbas.db ".backup 'ptbas_pre_migration.db'"` and a plain file copy stored outside the application folder. Verify the backup with `PRAGMA integrity_check;`.
2. **Dry run on a copy.** Everything below is first executed on a copy of the production file, never on production directly.
3. **Confirm the schema.** `sqlite3 copy.db ".schema"` must match Appendix A. If it does not, stop and report the differences.
4. **Pre-flight checks** (Section 18.2). Notice on `ptbas.db` check A hits `mat-3` (`defaultUnit = ''`) and `mat-7` (`PAVING STONE`, `defaultUnit = 'm2'`), which are normalized in step 5 per D-33.
5. **Run the migration script** (Section 18.3) in one transaction, hash any plaintext `users.password` values via `crypto.scryptSync`, and clean legacy upload files under `server/data/uploads/bkk/` and `server/data/uploads/invoices/`.
6. **Post-migration verification** (Section 18.4).
7. **Smoke test** on the copy with the scenario T-01 of Section 19 using the new application build.
8. **Deploy** the new application build and the migrated database **together** (never the new code on the old schema or the reverse).
9. **Rollback plan.** If anything fails before go-live, discard the copy and keep running on the untouched production file. After go-live, rollback means restoring `ptbas_pre_migration.db` (data entered after go-live would be lost, so decide on go/no-go before reopening the application to users).

### 18.2 Pre-flight checks (run on the copy; expected result in the comment)

```sql
-- A. Materials that are not in m3 (expected after migration cleanup of mat-3/mat-7: no rows)
SELECT id, name, defaultUnit FROM materials WHERE defaultUnit IS NOT NULL AND lower(defaultUnit) <> 'm3';

-- B. Item types (expected: only MATERIAL and JASA_ANGKUT, no NULL)
SELECT itemType, COUNT(*) FROM materials GROUP BY itemType;

-- C. At least one JASA_ANGKUT item exists (expected: at least 1 row)
SELECT id, name FROM materials WHERE itemType = 'JASA_ANGKUT';

-- D. Active suppliers with incomplete bank details (informational: they cannot be paid until completed)
SELECT id, name FROM suppliers
WHERE aktif = 1 AND (bank IS NULL OR trim(bank) = '' OR noRekening IS NULL OR trim(noRekening) = ''
                     OR rekeningAtasNama IS NULL OR trim(rekeningAtasNama) = '');

-- E. Supplier accounts stored in bank_accounts (compare with suppliers.bank/noRekening before ignoring them)
SELECT ba.supplierId, ba.bank, ba.nomorRekening, ba.rekeningAtasNama, s.bank AS sBank, s.noRekening AS sNo
FROM bank_accounts ba LEFT JOIN suppliers s ON s.id = ba.supplierId
WHERE ba.supplierId IS NOT NULL;

-- F. Users and roles to map (owner decides which accounts become SUPERADMIN; at least one is required)
SELECT id, name, email, role, roleLabel, aktif FROM users ORDER BY role, name;

-- G. Supplier prices for every item that RO will use (expected: price rows exist for each supplier x item)
SELECT sm.supplierId, sm.materialId, sm.hargaBeliDefault FROM supplier_materials sm WHERE sm.aktif = 1;

-- H. Duplicate trucks (nopol) and duplicate supplier codes (informational)
SELECT nopol, COUNT(*) FROM armada GROUP BY nopol HAVING COUNT(*) > 1;
SELECT idProgram, COUNT(*) FROM suppliers WHERE idProgram IS NOT NULL GROUP BY idProgram HAVING COUNT(*) > 1;
```

### 18.3 Migration script skeleton (`migrations/<timestamp>_redesign_ro_jurnal_bkk_invoice.sql`)

```sql
PRAGMA foreign_keys = OFF;          -- must be set outside the transaction
BEGIN IMMEDIATE;

-- 1) Drop legacy transactional objects (data deletion approved: D-33)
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
-- (their legacy indexes disappear with the tables)

-- 2) materials: normalize non-m3 units before creating material guard triggers (D-33)
UPDATE materials SET defaultUnit = 'm3' WHERE id = 'mat-3';
UPDATE materials SET defaultUnit = 'm3', aktif = 0 WHERE id = 'mat-7';
UPDATE materials SET defaultUnit = 'm3' WHERE defaultUnit IS NOT NULL AND lower(defaultUnit) <> 'm3';

-- 3) users: approval columns and role mapping
ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'PENDING';
ALTER TABLE users ADD COLUMN approvedBy TEXT;
ALTER TABLE users ADD COLUMN approvedAt TEXT;
UPDATE users SET role = 'SUPERADMIN', roleLabel = 'Super Admin' WHERE lower(role) = 'superadmin' OR id = 'usr-1';
UPDATE users SET role = 'ADMIN',      roleLabel = 'Admin'       WHERE role <> 'SUPERADMIN';
UPDATE users SET status = 'APPROVED', approvedBy = 'MIGRATION', approvedAt = datetime('now','+7 hours') WHERE aktif = 1;

-- 4) create the new tables       -> Section 8.3, in the order given there
-- 5) create indexes              -> Section 10.1
-- 6) create triggers             -> Section 8.2 (users, materials) and Section 10.2
--    (create the users/materials triggers AFTER the normalization & role mapping above)

COMMIT;
PRAGMA foreign_keys = ON;
PRAGMA foreign_key_check;           -- expected: no rows
PRAGMA integrity_check;             -- expected: ok
```

(In the Node migration runner wrapping this SQL, also hash any unhashed `users.password` entries with `crypto.scryptSync` and remove legacy files under `server/data/uploads/bkk/` and `server/data/uploads/invoices/`.) If any statement fails, the whole transaction rolls back and the database is unchanged.

### 18.4 Post-migration verification (run on the copy)

```sql
SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;      -- expect exactly the tables of Section 9 plus armada, banks, bank_accounts, currencies, doc_sequence, supplier_materials, users
SELECT name FROM sqlite_master WHERE type='view';                      -- expect: no rows (pre_orders is gone)
SELECT name FROM sqlite_master WHERE type='trigger' ORDER BY name;     -- expect: the triggers of Sections 8.2 and 10.2 only
SELECT COUNT(*) FROM ro; SELECT COUNT(*) FROM surat_jalan; SELECT COUNT(*) FROM jurnal;   -- expect 0, 0, 0
SELECT role, status, COUNT(*) FROM users GROUP BY role, status;        -- expect only ADMIN/SUPERADMIN with APPROVED; at least one SUPERADMIN
SELECT id, name, defaultUnit, aktif FROM materials WHERE defaultUnit IS NOT NULL AND lower(defaultUnit) <> 'm3'; -- expect: 0 rows
```

Also run an automated check that every foreign key listed in Section 9 exists (`PRAGMA foreign_key_list(<table>)` for each new table).

---

## 19. Acceptance test plan

Use these as automated tests (service-level and database-level). "Today" in the scenarios is 2026-11-20 (WIB). Test data: customer C1; supplier S1 with complete bank details; item LIMESTONE (material), purchase price 38,991.00 per m3 (`hargaBeliX100 = 3899100`), selling price 45,000.00; RO-1 starts 2026-11-15, target LIMESTONE 300.00 m3.

### T-01 Owner scenario, end to end

| Step | Action | Expected |
|---|---|---|
| 1 | ADMIN creates RO-1; SUPERADMIN approves | RO `APPROVED` |
| 2 | 2026-11-17: create 4 GI of LIMESTONE with volumes 27.00, 27.50, 27.50, 27.50 | One Jurnal (RO-1, 2026-11-17) `OPEN`; 4 GI `SEMENTARA`; remaining quota after each GI: 273.00, 245.50, 218.00, 190.50; official volume = 0 |
| 3 | ADMIN locks Jurnal 17 | Jurnal `LOCKED`; 4 GI `RESMI`; `jurnal_material.volumeX100 = 10950`; `nominalBeli = 4,269,515`; official volume 109.50 |
| 4 | 2026-11-18: 2 GI of 30.00; 2026-11-19: 1 GI of 20.00; lock both Jurnal | Jurnal 18: volume 60.00, `nominalBeli = 2,339,460`; Jurnal 19 locked |
| 5 | 2026-11-20: submit BKK for Jurnal 17 and 18 | `CO/2026/11/0001`, `PENDING`; 2 lines (4,269,515 and 2,339,460); `totalBruto = 6,608,975` (no tax); Jurnal 17 and 18 not offered to another BKK |
| 6 | Try to unlock Jurnal 17 | Rejected: in an active BKK |
| 7 | ADMIN withdraws the BKK | `DITARIK`; both lines `aktif = 0`; log row `TARIK` |
| 8 | Unlock Jurnal 17 (reason: "GI terlupa") | Jurnal `OPEN`; log row `UNLOCK` with the reason; the 4 GI remain `RESMI` |
| 9 | Create GI #5: date 2026-11-17, volume 27.50 (entered on 2026-11-20) | Accepted into Jurnal 17 as `SEMENTARA`; `tanggalDibuat` = 2026-11-20 and `tanggalGi` = 2026-11-17 |
| 10 | Lock Jurnal 17 | 5 GI `RESMI`; `volumeX100 = 13700`; `nominalBeli = 5,341,767` |
| 11 | Submit a new BKK for Jurnal 17 and 18 | `CO/2026/11/0002` (0001 is not reused); lines 5,341,767 and 2,339,460; `totalBruto = 7,681,227` |
| 12 | SUPERADMIN approves | `APPROVED`; `tanggalLunas` set; tax records created only if any line has `jenisPajak <> 'NONE'` |
| 13 | Try to unlock Jurnal 17 or 18; try a third BKK containing Jurnal 17 | Both rejected |

### Other scenarios

| ID | Scenario | Expected |
|---|---|---|
| T-02 | Rounding reproduces the real sample: volume 109.50 at 38,991.00 | line amount `4,269,515` |
| T-03 | Quota: target 100.00; GI 60.00; GI 60.00; GI 10.00 | second GI accepted (total 120.00, overage 20.00 recorded); third GI rejected; an Invoice built from these Jurnal bills volume 120.00 |
| T-04 | GI date 2026-11-14 (before contract start); GI date 2026-11-21 (after today) | both rejected |
| T-05 | Add a GI to a LOCKED Jurnal through the service and by direct SQL insert | service returns a clear error; the trigger aborts the SQL insert |
| T-06 | Auto-lock at 23:59 WIB: two OPEN Jurnal, one of them unlocked earlier that day | both locked with `lockMode = OTOMATIS`; running the job again changes nothing; catch-up rule locks OPEN Jurnal whose `updatedAt` is before today after a simulated outage |
| T-07 | Unlock without a reason | rejected; with a reason: log row contains actor, role, reason, previous lock data |
| T-08 | Cancel a `SEMENTARA` GI; cancel a `RESMI` GI while LOCKED; cancel after unlock; optional/unique `nomorNota` | quota restored on cancel; the second is rejected; the third succeeds; blank `nomorNota` stored as `NULL` (allowed repeatedly); non-null `nomorNota` is unique and never reused even after cancel |
| T-09 | Concurrency: (a) two GI submitted at the same time with only 10 m3 of quota left; (b) two admins submit BKK containing the same Jurnal; (c) 50 parallel BKK submissions | (a) the quota rule holds (at most one GI crosses the target, never two); (b) exactly one succeeds; (c) 50 unique, gapless-for-successes numbers |
| T-10 | Numbering across months | first BKK submitted on 2026-12-01 00:00:05 WIB gets `CO/2026/12/0001` even if the server clock is UTC; Invoice and Bukti Potong numbers (`BUPOT-21`/`BUPOT-23`) reset independently per month |
| T-11 | Invoice: same Jurnal in an active BKK and an active Invoice; payment, tax, and faktur rules | allowed; PPN 11% when `kenaPpn = 1`; PPh default from `materials.pphRate` with `0%` override; `LUNAS` only after `APPROVED` and with `tanggalBayar`; revert only by SUPERADMIN; faktur number rejected before approval |
| T-12 | RO completion | stays `APPROVED` while any item is below target or any Jurnal is OPEN; becomes `SELESAI` otherwise; unlocking any of its Jurnal returns it to `APPROVED`; post-approval edits blocked except optional `nomorPoCustomer` |
| T-13 | BKK validations & optional PPh | rejected when supplier bank data is incomplete, when a selected Jurnal is OPEN, when Jurnal belong to different ROs, when a Jurnal is already in an active BKK; optional `PPH23`/`PPH21` on lines generates consolidated `BUPOT-23`/`BUPOT-21` record at `APPROVED` |
| T-14 | Permissions & auth hardening | ADMIN cannot approve RO/BKK/Invoice/users, edit master data, or view reports; self-registration even with `superadmin*` email starts as `ADMIN`/`PENDING`/`aktif=0` and cannot log in; unauthenticated or spoofed-header requests rejected; passwords hashed via `scryptSync`; SUPERADMIN self-approval works and is flagged |
| T-15 | BKK & Invoice print | BKK reproduces the real sample (values in Section 14.1), uses labels "No. RO" and "Jenis RO", prints in any status showing status/approver banner, writes `CETAK` log row; Invoice renders multi-line `invoice_line` rows with RO terminology |
| T-16 | Trigger tests | updating `bkk.totalBruto`; deleting any transactional row; re-activating a released line; changing status of a final BKK; editing a `RESMI` GI volume; GI targeting paired child `JASA_ANGKUT`; invalid enum values; all rejected |
| T-17 | Migration verification | all queries of Section 18.4 give the expected results; `PRAGMA foreign_key_check` is empty; `mat-3`/`mat-7` cleaned |
| T-18 | RO of type `JASA_ANGKUT_MATERIAL` (O-02 Option C) | RO creates Material + paired child `JASA_ANGKUT` (`parentRoMaterialId`, `hargaBeli = hargaJual`, equal target); GI allowed only on Material item; `LockJurnal` auto-derives/upserts `jurnal_material` for both Material & `JASA_ANGKUT`; BKK & Invoice include both lines |

---

## 20. Code verifications and owner decisions (all resolved)

### 20.1 Verified in the existing code (resolved)

| ID | Finding in existing codebase | Source |
|---|---|---|
| **V-01** | `nomorRO` is generated as `RO-<PREFIX>-<MMYYYY>-<NNN>` using `customers.kodePrefix` (fallback first 4 alphanumeric chars of customer name) and an incrementing 3-digit sequence per `MMYYYY`. Must run atomically inside `BEGIN IMMEDIATE` on `ro` creation. | [server/index.js](server/index.js#L34-L112) |
| **V-02** | **No PPh logic exists in BKK today.** `POST /api/bkk` and `BkkPage.jsx` set `amount = Math.round(volume * hargaBeli)` with zero withholding, and `ptbas.db` has `0` rows in `pph21_records`/`pph23_records`. Resolved with owner: default `NONE`, optional per-line `PPH23 (2.0%)` / `PPH21 (2.5%)`. | [server/index.js](server/index.js#L2958-L2960), [BkkPage.jsx](src/pages/Bkk/BkkPage.jsx#L547), `ptbas.db` |
| **V-03** | Invoice formula is `totalTagihan = dpp + ppn - pph` where `ppn = 11%` (when PKP/PPN enabled) and `pph` uses `materials.pphRate` (`2.0%` Curah/Jasa, `2.65%` Padat) with a `0%` UI option in `InvoicePage.jsx`. `statusFaktur` was an unused hardcoded `'APPROVED DJP'` default and is removed. | [server/index.js](server/index.js#L4042-L4052), [InvoicePage.jsx](src/pages/Invoice/InvoicePage.jsx#L601-L616) |
| **V-04** | GI volume formula in `calculateKubikasi`: `tinggiHasilKoreksi = Math.max(0, tinggiCm + koreksiTinggiCm)`, `volumeAkhir = ((panjangCm * lebarCm * tinggiHasilKoreksi) / 1_000_000)` rounded to 2 decimals -> integer `volumeX100 = round_half_up((p * l * tk) / 10000)`. | [formatters.js](src/utils/formatters.js#L51-L66) |
| **V-05** | Nothing in `server/` generates `noBuktiPotong`; only hardcoded mock samples `'BUPOT-23/BAS/2026/11/001'` exist in `BuatLaporanPajakPage.jsx`. Resolved with owner: auto-generate `BUPOT-23/BAS/YYYY/MM/NNNN` & `BUPOT-21/BAS/YYYY/MM/NNNN` via `doc_sequence` at BKK `APPROVE` (1 per BKK per `(taxType, rate)`). | [BuatLaporanPajakPage.jsx](src/pages/Laporan/BuatLaporanPajakPage.jsx#L199-L263) |
| **V-06** | `nomorNota` is **not** auto-generated; `SuratJalanPage.jsx` treats it as an optional manual text input defaulting to `''`. Resolved with owner: keep optional manual input, store `NULL` when blank, enforce partial unique index `WHERE nomorNota IS NOT NULL`. | [SuratJalanPage.jsx](src/pages/SuratJalan/SuratJalanPage.jsx#L999-L1006), [server/index.js](server/index.js#L2584) |
| **V-07** | `BkkPrintModal.jsx` renders "Dibayar ke" as `${atasNama} - ${penerima}` (matching `tes5.pdf` "UKHY DIAN - UKHY DIAN") using plain React print HTML/CSS (`window.print()`). | [BkkPrintModal.jsx](src/components/bkk/BkkPrintModal.jsx#L162-L164) |
| **V-08** | Passwords are stored and compared in plaintext, API auth relies on spoofable `x-user-role`/`x-user-id` headers, and `/api/auth/register` auto-activates `superadmin*` emails via `determineRoleByEmail`. Replaced with `scryptSync`, signed Bearer tokens, and forced `ADMIN`/`PENDING` self-registration. | [server/index.js](server/index.js#L168-L402) |
| **V-09** | `PreOrderPage.jsx` & `POST /api/pre-orders` auto-pair a `JASA_ANGKUT` item to each Material item (`parentItemId`), while `SuratJalanPage.jsx` and `resolveGiPricing` filter out `JASA_ANGKUT` items. Note `constants.js` had unequal `beli`/`jual` on `JASA ANGKUT` presets; new code enforces `hargaBeli = hargaJual` per D-04 & Option C. | [PreOrderPage.jsx](src/pages/PreOrder/PreOrderPage.jsx#L1079-L1111), [journalUtils.js](server/journalUtils.js#L45-L52), [SuratJalanPage.jsx](src/pages/SuratJalan/SuratJalanPage.jsx#L257-L260) |
| **V-10** | `materials.beli/jual/coa/coaPiutang/coaPendapatan` are master defaults/metadata; `suppliers.idProgram/pkp` are master fields; `users.branch`, `ro."top"`, `ro.mataUang`, `currencies` remain master/informational metadata; `ro.jenisWajibPajak` drives default `kenaPpn`. | [MasterDataPage.jsx](src/pages/MasterData/MasterDataPage.jsx), [DataContext.jsx](src/context/DataContext.jsx) |
| **V-11** | All consumers of legacy tables/fields (`received_order`, `pre_orders`, `jurnal_gi`, `surat_jalan`, `bkk`, `invoices`) identified across `server/index.js`, `server/db.js`, `server/journalUtils.js`, `DataContext.jsx`, `AuthContext.jsx`, `PreOrderPage.jsx`, `ApprovalRoPage.jsx`, `ApprovalBkkPage.jsx`, `ApprovalInvoicePage.jsx`, `SuratJalanPage.jsx`, `RekapanPage.jsx`, `BkkPage.jsx`, `InvoicePage.jsx`, `BkkDetailWorkflowModal.jsx`, `InvoiceDetailWorkflowModal.jsx`, `BkkPrintModal.jsx`, `InvoicePrintModal.jsx`, `Laporan*Page.jsx`, `DashboardPage.jsx`, `Sidebar.jsx`. | Codebase scan |

### 20.2 Owner decisions (all resolved)

| ID | Topic | Final Decision |
|---|---|---|
| **O-01** | Amending an approved RO | Freeze supplier, customer, items, targets, and prices after `APPROVED`; allow editing optional `nomorPoCustomer` post-approval (`D-43`). |
| **O-02** | `JASA_ANGKUT_MATERIAL` GI & Jurnal | **Option C**: GI on Material only; `LockJurnal` derives/upserts paired child `JASA_ANGKUT` (`parentRoMaterialId`) `jurnal_material` row (`hargaBeli = hargaJual`) (`D-04`, `D-42`). |
| **O-03** | `BORONG` cargo form | Treated like `CURAH` and flagged "belum didukung" (`D-06`). |
| **O-04** | Profit & loss per RO | Provide both Operational P&L and Financial P&L (`D-47`). |
| **O-05** | `surat_jalan.tanggalJadwal` | **Removed** completely (`D-08`). |
| **O-06** | Invoice print layout | Reuse & adapt `InvoicePrintModal` for multi-line `invoice_line`, RO terminology, status/approver banner, printable in all statuses (`D-46`). |
| **O-07** | `JASA_ANGKUT_SAJA` supplier | Keeps one `supplierId` paid via BKK; `supplier_materials` catalog required for `JASA_ANGKUT` items (`R-RO-02`). |
| **O-08** | Quota overage tolerance | No tolerance cap; single crossing GI accepted, further GIs blocked once `used >= target` (`D-10`). |
| **D-39** | SUPERADMIN self-approval | Allowed and flagged in audit/reports. |
| **D-40** | Withdraw pending BKK/Invoice | Creator (by `createdById`) or any `SUPERADMIN`. |
| **D-41** | Unlock Jurnal of `SELESAI` RO | Returns RO to `APPROVED`; manual early close removed. |

---

## 21. Definition of done

1. Migration script applied to a copy of production; all checks of 18.3 and 18.4 pass; owner approves before production.
2. All operations of Section 11 implemented as transactional services; UI calls only these services; `localStorage` transactional/user/master fallbacks removed.
3. All triggers and indexes of Section 10 installed and covered by tests T-05, T-09 and T-16.
4. Scenarios T-01 through T-18 pass automatically.
5. Scheduler (Section 12) and numbering (Section 13: `RO`, `CO`, `INV`, `BP21`, `BP23`) verified, including the month boundary and the outage catch-up.
6. BKK print matches Section 14.1 and the real sample; Invoice print supports multi-line `invoice_line` and RO terminology across all statuses.
7. All reports of Section 17 rebuilt on official data only (including both P&L views and self-approval audit flag).
8. No remaining references to `received_order`, `pre_orders`, `jurnal_gi`, `preOrderId`, `poNumber`, `tanggalJadwal`, or the word "PO" for RO anywhere in code, UI or documents.
9. Every `VERIFY` item of 20.1 implemented as documented.

---

## Appendix A: Original database schema (verbatim export of `controller.db`)

```sql
BEGIN TRANSACTION;
CREATE TABLE IF NOT EXISTS "armada" (
	"id"	TEXT,
	"nopol"	TEXT NOT NULL,
	"panjangCm"	REAL,
	"lebarCm"	REAL,
	"tinggiCm"	REAL,
	"merk"	TEXT,
	"vin"	TEXT,
	"mesin"	TEXT,
	"tahun"	INTEGER,
	"aktif"	INTEGER DEFAULT 1,
	PRIMARY KEY("id")
);
CREATE TABLE IF NOT EXISTS "bank_accounts" (
	"id"	TEXT,
	"bank"	TEXT NOT NULL,
	"jenisRekening"	TEXT,
	"nomorRekening"	TEXT NOT NULL,
	"rekeningAtasNama"	TEXT NOT NULL,
	"namaAlias"	TEXT,
	"supplierId"	TEXT,
	"aktif"	INTEGER DEFAULT 1,
	PRIMARY KEY("id")
);
CREATE TABLE IF NOT EXISTS "banks" (
	"id"	TEXT,
	"namaBank"	TEXT NOT NULL,
	"namaAlias"	TEXT,
	"kodeSwift"	TEXT,
	"kodeBank"	TEXT,
	"aktif"	INTEGER DEFAULT 1,
	PRIMARY KEY("id")
);
CREATE TABLE IF NOT EXISTS "bkk" (
	"id"	TEXT,
	"kodeTransaksi"	TEXT,
	"tanggal"	TEXT,
	"perusahaan"	TEXT,
	"material"	TEXT,
	"ritaseCount"	INTEGER,
	"kubikasi"	REAL,
	"hargaSatuan"	REAL,
	"amount"	REAL,
	"statusBayar"	TEXT,
	"tanggalBayar"	TEXT,
	"rekeningTujuan"	TEXT,
	"penerima"	TEXT,
	"nomorRO"	TEXT,
	"preOrderId"	TEXT,
	"jurnalId"	TEXT,
	"poNumber"	TEXT,
	"subDetail"	TEXT,
	"volume"	REAL DEFAULT 0,
	"satuan"	TEXT DEFAULT 'm3',
	"jenis"	TEXT DEFAULT 'CURAH | JASA ANGKUT + MATERIAL',
	"timestamp"	TEXT,
	"periode"	TEXT,
	"rekeningSumber"	TEXT,
	"created_at"	TEXT,
	"updated_at"	TEXT,
	"supplierId"	TEXT,
	"customerId"	TEXT,
	"status"	TEXT DEFAULT 'APPROVED',
	"createdBy"	TEXT DEFAULT 'Admin',
	"approvedBy"	TEXT,
	"approvedAt"	TEXT,
	"rejectionReason"	TEXT,
	"verifiedBy"	TEXT,
	"verifiedAt"	TEXT,
	"version"	INTEGER DEFAULT 1,
	"parentDocId"	TEXT,
	"isRevision"	INTEGER DEFAULT 0,
	PRIMARY KEY("id")
);
CREATE TABLE IF NOT EXISTS "bkk_audit_logs" (
	"id"	TEXT,
	"bkkId"	TEXT NOT NULL,
	"action"	TEXT NOT NULL,
	"actorId"	TEXT,
	"actorName"	TEXT NOT NULL,
	"actorRole"	TEXT NOT NULL,
	"details"	TEXT,
	"timestamp"	TEXT NOT NULL,
	"created_at"	TEXT NOT NULL,
	PRIMARY KEY("id")
);
CREATE TABLE IF NOT EXISTS "bkk_documents" (
	"id"	TEXT,
	"bkkId"	TEXT NOT NULL,
	"version"	INTEGER NOT NULL DEFAULT 1,
	"fileName"	TEXT NOT NULL,
	"originalName"	TEXT NOT NULL,
	"filePath"	TEXT NOT NULL,
	"fileSize"	INTEGER DEFAULT 0,
	"fileType"	TEXT,
	"notes"	TEXT,
	"status"	TEXT NOT NULL DEFAULT 'DRAFT',
	"uploadedBy"	TEXT NOT NULL,
	"uploadedAt"	TEXT NOT NULL,
	"verifiedBy"	TEXT,
	"verifiedAt"	TEXT,
	"rejectionReason"	TEXT,
	"created_at"	TEXT NOT NULL,
	"updated_at"	TEXT NOT NULL,
	PRIMARY KEY("id")
);
CREATE TABLE IF NOT EXISTS "currencies" (
	"id"	TEXT,
	"code"	TEXT NOT NULL,
	"isoCode"	TEXT,
	"name"	TEXT NOT NULL,
	"englishName"	TEXT,
	"symbol"	TEXT,
	"country"	TEXT,
	"pemisahRibuan"	TEXT,
	"pemisahDesimal"	TEXT,
	"formatSample"	TEXT,
	"presisi"	TEXT,
	"formatPresisi"	TEXT,
	"pajak"	TEXT,
	"isBase"	INTEGER DEFAULT 0,
	"deskripsi"	TEXT,
	"lingkupModul"	TEXT,
	"aktif"	INTEGER DEFAULT 1,
	PRIMARY KEY("id")
);
CREATE TABLE IF NOT EXISTS "customers" (
	"id"	TEXT,
	"name"	TEXT NOT NULL,
	"alias"	TEXT,
	"badanUsaha"	TEXT,
	"alamat"	TEXT,
	"npwp"	TEXT,
	"telepon"	TEXT,
	"kodePrefix"	TEXT,
	"aktif"	INTEGER DEFAULT 1,
	PRIMARY KEY("id")
);
CREATE TABLE IF NOT EXISTS "invoice_audit_logs" (
	"id"	TEXT,
	"invoiceId"	TEXT NOT NULL,
	"action"	TEXT NOT NULL,
	"actorId"	TEXT,
	"actorName"	TEXT NOT NULL,
	"actorRole"	TEXT NOT NULL,
	"details"	TEXT,
	"timestamp"	TEXT NOT NULL,
	"created_at"	TEXT NOT NULL,
	PRIMARY KEY("id")
);
CREATE TABLE IF NOT EXISTS "invoice_documents" (
	"id"	TEXT,
	"invoiceId"	TEXT NOT NULL,
	"version"	INTEGER NOT NULL DEFAULT 1,
	"fileName"	TEXT NOT NULL,
	"originalName"	TEXT NOT NULL,
	"filePath"	TEXT NOT NULL,
	"fileSize"	INTEGER DEFAULT 0,
	"fileType"	TEXT,
	"notes"	TEXT,
	"status"	TEXT NOT NULL DEFAULT 'DRAFT',
	"uploadedBy"	TEXT NOT NULL,
	"uploadedAt"	TEXT NOT NULL,
	"verifiedBy"	TEXT,
	"verifiedAt"	TEXT,
	"rejectionReason"	TEXT,
	"created_at"	TEXT NOT NULL,
	"updated_at"	TEXT NOT NULL,
	PRIMARY KEY("id")
);
CREATE TABLE IF NOT EXISTS "invoices" (
	"id"	TEXT,
	"kodeTransaksi"	TEXT NOT NULL,
	"nomorRO"	TEXT,
	"preOrderId"	TEXT,
	"jurnalId"	TEXT,
	"poNumber"	TEXT,
	"perusahaan"	TEXT NOT NULL,
	"customerAddress"	TEXT,
	"material"	TEXT,
	"jenis"	TEXT,
	"volume"	REAL DEFAULT 0,
	"satuan"	TEXT DEFAULT 'm3',
	"hargaSatuan"	REAL DEFAULT 0,
	"subtotalJasa"	REAL DEFAULT 0,
	"ppnNominal"	REAL DEFAULT 0,
	"pphNominal"	REAL DEFAULT 0,
	"amount"	REAL DEFAULT 0,
	"statusBayar"	TEXT DEFAULT 'Belum Dibayar',
	"tanggal"	TEXT,
	"waktu"	TEXT,
	"timestamp"	TEXT,
	"periode"	TEXT,
	"tanggalBayar"	TEXT,
	"kirimKeRekening"	TEXT,
	"rekeningAtasNama"	TEXT,
	"created_at"	TEXT,
	"updated_at"	TEXT,
	"customerId"	TEXT,
	"supplierId"	TEXT,
	"customer"	TEXT,
	"nomorInvoice"	TEXT,
	"nomorFakturPajak"	TEXT,
	"npwp"	TEXT,
	"materialType"	TEXT,
	"dpp"	REAL DEFAULT 0,
	"tarifPpn"	REAL DEFAULT 11,
	"ppn"	REAL DEFAULT 0,
	"tarifPph"	REAL DEFAULT 0,
	"pph"	REAL DEFAULT 0,
	"statusFaktur"	TEXT DEFAULT 'APPROVED DJP',
	"status"	TEXT DEFAULT 'pending_approval',
	"createdBy"	TEXT,
	"approvedBy"	TEXT,
	"approvedAt"	TEXT,
	"rejectionReason"	TEXT,
	"verifiedBy"	TEXT,
	"verifiedAt"	TEXT,
	"version"	INTEGER DEFAULT 1,
	"parentDocId"	TEXT,
	"isRevision"	INTEGER DEFAULT 0,
	PRIMARY KEY("id")
);
CREATE TABLE IF NOT EXISTS "jurnal_audit_logs" (
	"id"	TEXT,
	"jurnalId"	TEXT NOT NULL,
	"action"	TEXT NOT NULL,
	"actorId"	TEXT,
	"actorName"	TEXT NOT NULL,
	"actorRole"	TEXT NOT NULL,
	"reason"	TEXT,
	"details"	TEXT,
	"timestamp"	TEXT NOT NULL,
	"created_at"	TEXT NOT NULL,
	PRIMARY KEY("id")
);
CREATE TABLE IF NOT EXISTS "jurnal_gi" (
	"id"	TEXT,
	"nomorRO"	TEXT NOT NULL,
	"preOrderId"	TEXT,
	"poNumber"	TEXT,
	"customer"	TEXT NOT NULL,
	"customerAddress"	TEXT,
	"material"	TEXT NOT NULL,
	"isPpn"	INTEGER DEFAULT 0,
	"tanggal"	TEXT,
	"totalSj"	INTEGER DEFAULT 0,
	"targetRitase"	INTEGER DEFAULT 0,
	"totalVolume"	REAL DEFAULT 0,
	"targetVolume"	REAL DEFAULT 0,
	"satuan"	TEXT DEFAULT 'm3',
	"hargaBeli"	REAL DEFAULT 0,
	"hargaJual"	REAL DEFAULT 0,
	"nominalBeli"	REAL DEFAULT 0,
	"nominalJual"	REAL DEFAULT 0,
	"status"	TEXT DEFAULT 'Siap Kirim',
	"suratJalanDetails"	TEXT DEFAULT '[]',
	"created_at"	TEXT,
	"updated_at"	TEXT,
	"statusLock"	TEXT DEFAULT 'OPEN',
	"itemsSummary"	TEXT DEFAULT '[]',
	PRIMARY KEY("id")
);
CREATE TABLE IF NOT EXISTS "materials" (
	"id"	TEXT,
	"name"	TEXT NOT NULL,
	"category"	TEXT,
	"pphRate"	REAL,
	"defaultUnit"	TEXT,
	"beli"	REAL,
	"jual"	REAL,
	"coa"	TEXT,
	"coaPiutang"	TEXT,
	"coaPendapatan"	TEXT,
	"aktif"	INTEGER DEFAULT 1,
	"itemType"	TEXT DEFAULT 'MATERIAL',
	"materialId"	TEXT,
	PRIMARY KEY("id")
);
CREATE TABLE IF NOT EXISTS "pph21_records" (
	"id"	TEXT,
	"tanggal"	TEXT NOT NULL,
	"noBuktiPotong"	TEXT NOT NULL,
	"noBkk"	TEXT,
	"bkkId"	TEXT,
	"vendor"	TEXT NOT NULL,
	"vendorId"	TEXT,
	"npwpNik"	TEXT,
	"objekPajak"	TEXT,
	"kategori"	TEXT,
	"tarif"	REAL DEFAULT 2.5,
	"dpp"	REAL DEFAULT 0,
	"potonganPph"	REAL DEFAULT 0,
	"nettoBkk"	REAL DEFAULT 0,
	"statusBupot"	TEXT DEFAULT 'TERBIT',
	"created_at"	TEXT,
	PRIMARY KEY("id")
);
CREATE TABLE IF NOT EXISTS "pph23_records" (
	"id"	TEXT,
	"tanggal"	TEXT NOT NULL,
	"noBuktiPotong"	TEXT NOT NULL,
	"noBkk"	TEXT,
	"bkkId"	TEXT,
	"vendor"	TEXT NOT NULL,
	"vendorId"	TEXT,
	"npwpNik"	TEXT,
	"objekPajak"	TEXT,
	"kategori"	TEXT,
	"tarif"	REAL DEFAULT 2.0,
	"dpp"	REAL DEFAULT 0,
	"potonganPph"	REAL DEFAULT 0,
	"nettoBkk"	REAL DEFAULT 0,
	"statusBupot"	TEXT DEFAULT 'TERBIT',
	"created_at"	TEXT,
	PRIMARY KEY("id")
);
CREATE TABLE IF NOT EXISTS "received_order" (
	"id"	BIGINT,
	"nomorPo"	VARCHAR(50) DEFAULT NULL,
	"customer"	TEXT,
	"customerAddress"	TEXT,
	"customerId"	TEXT,
	"supplierId"	TEXT,
	"materialId"	TEXT,
	"materialName"	TEXT,
	"materialCategory"	TEXT,
	"pphRate"	REAL,
	"satuan"	TEXT,
	"totalOrder"	REAL,
	"terkirim"	REAL DEFAULT 0,
	"hargaJual"	REAL,
	"hargaBeli"	REAL,
	"tanggal"	TEXT,
	"top"	TEXT,
	"status"	TEXT DEFAULT 'MENUNGGU_APPROVAL',
	"createdBy"	TEXT,
	"approvedBy"	TEXT,
	"approvedAt"	TEXT,
	"rejectionReason"	TEXT,
	"items"	TEXT,
	"nomorRO"	TEXT,
	"jenisRO"	TEXT,
	"jenis"	TEXT,
	"mataUang"	TEXT,
	"jenisWajibPajak"	TEXT,
	"nomorPoCustomer"	VARCHAR(50) DEFAULT NULL,
	"hubungkanNomorPoMaterial"	VARCHAR(50) DEFAULT NULL,
	"satuanJasaAngkut"	TEXT,
	"poUpdatedBy"	TEXT,
	"poUpdatedAt"	TEXT,
	PRIMARY KEY("id")
);
CREATE TABLE IF NOT EXISTS "supplier_materials" (
	"id"	TEXT,
	"supplierId"	TEXT NOT NULL,
	"materialId"	TEXT NOT NULL,
	"hargaBeliDefault"	REAL DEFAULT 0,
	"aktif"	INTEGER DEFAULT 1,
	"created_at"	TEXT,
	PRIMARY KEY("id"),
	UNIQUE("supplierId","materialId")
);
CREATE TABLE IF NOT EXISTS "suppliers" (
	"id"	TEXT,
	"name"	TEXT NOT NULL,
	"idProgram"	TEXT,
	"penerima"	TEXT,
	"telepon"	TEXT,
	"pkp"	INTEGER DEFAULT 1,
	"bank"	TEXT,
	"noRekening"	TEXT,
	"rekeningAtasNama"	TEXT,
	"aktif"	INTEGER DEFAULT 1,
	PRIMARY KEY("id")
);
CREATE TABLE IF NOT EXISTS "surat_jalan" (
	"id"	BIGINT,
	"poNumber"	VARCHAR(50) DEFAULT NULL,
	"nomorRO"	BIGINT,
	"jurnalId"	TEXT,
	"preOrderId"	BIGINT,
	"customer"	TEXT,
	"material"	TEXT,
	"nopol"	TEXT,
	"driver"	TEXT,
	"tanggal"	TEXT,
	"waktu"	TEXT,
	"nomorNota"	TEXT,
	"isPpn"	INTEGER DEFAULT 0,
	"panjangCm"	REAL,
	"lebarCm"	REAL,
	"tinggiCm"	REAL,
	"koreksiTinggiCm"	REAL,
	"volumeAkhir"	REAL,
	"status"	TEXT,
	"tanggalDibuat"	TEXT,
	"tanggalJadwal"	TEXT,
	PRIMARY KEY("id")
);
CREATE TABLE IF NOT EXISTS "users" (
	"id"	TEXT,
	"name"	TEXT NOT NULL,
	"email"	TEXT NOT NULL UNIQUE,
	"password"	TEXT NOT NULL,
	"role"	TEXT NOT NULL,
	"roleLabel"	TEXT,
	"branch"	TEXT,
	"phone"	TEXT,
	"aktif"	INTEGER DEFAULT 1,
	"created_at"	TEXT,
	"birth_date"	TEXT,
	"gender"	TEXT,
	"reset_token"	TEXT,
	"reset_token_expires"	INTEGER,
	"avatar"	TEXT,
	PRIMARY KEY("id")
);
CREATE VIEW pre_orders AS SELECT * FROM received_order;
CREATE INDEX IF NOT EXISTS "idx_bkk_audit_bkkId" ON "bkk_audit_logs" (
	"bkkId"
);
CREATE INDEX IF NOT EXISTS "idx_bkk_audit_timestamp" ON "bkk_audit_logs" (
	"timestamp"
);
CREATE INDEX IF NOT EXISTS "idx_bkk_docs_bkkId" ON "bkk_documents" (
	"bkkId"
);
CREATE INDEX IF NOT EXISTS "idx_bkk_perusahaan" ON "bkk" (
	"perusahaan"
);
CREATE INDEX IF NOT EXISTS "idx_bkk_tanggal" ON "bkk" (
	"tanggal"
);
CREATE INDEX IF NOT EXISTS "idx_invoice_audit_invoiceId" ON "invoice_audit_logs" (
	"invoiceId"
);
CREATE INDEX IF NOT EXISTS "idx_invoice_audit_timestamp" ON "invoice_audit_logs" (
	"timestamp"
);
CREATE INDEX IF NOT EXISTS "idx_invoice_docs_invoiceId" ON "invoice_documents" (
	"invoiceId"
);
CREATE INDEX IF NOT EXISTS "idx_invoices_customer" ON "invoices" (
	"customer"
);
CREATE INDEX IF NOT EXISTS "idx_invoices_status" ON "invoices" (
	"status"
);
CREATE INDEX IF NOT EXISTS "idx_invoices_tanggal" ON "invoices" (
	"tanggal"
);
CREATE INDEX IF NOT EXISTS "idx_jurnal_audit_logs_jurnalId" ON "jurnal_audit_logs" (
	"jurnalId"
);
CREATE INDEX IF NOT EXISTS "idx_jurnal_gi_ro_tgl" ON "jurnal_gi" (
	"preOrderId",
	"tanggal"
);
CREATE INDEX IF NOT EXISTS "idx_pph21_tanggal" ON "pph21_records" (
	"tanggal"
);
CREATE INDEX IF NOT EXISTS "idx_pph23_tanggal" ON "pph23_records" (
	"tanggal"
);
CREATE INDEX IF NOT EXISTS "idx_received_order_customer" ON "received_order" (
	"customer"
);
CREATE INDEX IF NOT EXISTS "idx_received_order_nomor_po" ON "received_order" (
	"nomorPo"
);
CREATE INDEX IF NOT EXISTS "idx_received_order_nomor_ro" ON "received_order" (
	"nomorRO"
);
CREATE INDEX IF NOT EXISTS "idx_received_order_ro" ON "received_order" (
	"nomorRO"
);
CREATE INDEX IF NOT EXISTS "idx_supplier_materials_material" ON "supplier_materials" (
	"materialId"
);
CREATE INDEX IF NOT EXISTS "idx_supplier_materials_supplier" ON "supplier_materials" (
	"supplierId"
);
CREATE INDEX IF NOT EXISTS "idx_suratjalan_customer" ON "surat_jalan" (
	"customer"
);
CREATE INDEX IF NOT EXISTS "idx_suratjalan_ro" ON "surat_jalan" (
	"nomorRO"
);
CREATE TRIGGER trg_received_order_id
      AFTER INSERT ON received_order
      WHEN new.id IS NULL
      BEGIN
        UPDATE received_order
        SET id = (SELECT COALESCE(MAX(id), 0) + 1 FROM received_order)
        WHERE rowid = new.rowid;
      END;
CREATE TRIGGER trg_surat_jalan_id
      AFTER INSERT ON surat_jalan
      WHEN new.id IS NULL
      BEGIN
        UPDATE surat_jalan
        SET id = (SELECT COALESCE(MAX(id), 0) + 1 FROM surat_jalan)
        WHERE rowid = new.rowid;
      END;
COMMIT;
```

## Appendix B: Real BKK sample (text extracted from the owner's PDF `tes5.pdf`)

```text
CASH-OUT (KEPERLUAN INTERNAL)
Supplier : UKHY DIAN
Ke Rekening : BCA - 6150832452
Rek. A/N -
Dibayar ke : UKHY DIAN - UKHY DIAN
No. CO : TRX-1795510149213
Customer : PT LION WINGS
No. PO : -
Jenis PO : CURAH | JASA ANGKUT + MATERIAL
Item# / Deskripsi            Harga Satuan     Jumlah (CBM)   Jumlah
LIMESTONE | CURAH
2026-11-24                   IDR 38,991.00    109.50         IDR 4,269,515.00
JUMLAH PEMBAYARAN (PEMBULATAN)  IDR 4,269,515.00
Empat Juta Dua Ratus Enam Puluh Sembilan Ribu Lima Ratus Lima Belas Rupiah
PEMBUKUAN   MENGETAHUI   MENYETUJUI   KASIR   PENERIMA
Dicetak oleh: RainorChesta. Dibuat tanggal: 24/11/2026 15:49:09 WIB, oleh rainorchesta@gmail.com.
```

Notes on the sample: the labels "No. PO" and "Jenis PO" are wrong terminology and become "No. RO" and "Jenis RO"; the number `TRX-1795510149213` is the creation time in epoch milliseconds (24/11/2026 15:49:09 WIB) and is replaced by `CO/YYYY/MM/NNNN`; `38,991.00 x 109.50 = 4,269,514.50`, printed as `4,269,515` (per-line half-up rounding).
