/**
 * tests/acceptance.test.js
 * Comprehensive automated acceptance test suite (T-01..T-18 + Concurrency + Triggers + Migration).
 * Runs exclusively against isolated temporary SQLite databases & temp directories.
 * Production server/data/ptbas.db is NEVER mutated by this suite.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';

import { openDatabase } from '../server/db.js';
import { createApp } from '../server/app.js';
import { isHashedPassword } from '../server/authUtils.js';
import { runMigration } from '../server/migrate.js';
import { calcKubikasiX100, calcLineAmount, calcTaxAmount, getWibDate } from '../server/timeUtils.js';
import { nextSequenceNumber } from '../server/services/numberingService.js';
import { autoLockOpenJurnals } from '../server/services/jurnalService.js';
import { getMsUntilNext2359Wib, startAutoLockScheduler } from '../server/services/scheduler.js';
import {
  classifyExpiryTier,
  resolveRoDueDate,
  getUserNotifications,
  getCalendarData,
} from '../server/services/activityCalendarService.js';

function invokeApp(app, { method = 'GET', url = '/', token = null, body = null, headers = {} } = {}) {
  return new Promise((resolve) => {
    const reqSocket = new PassThrough();
    reqSocket.remoteAddress = '127.0.0.1';
    const req = new http.IncomingMessage(reqSocket);
    req.method = method;
    req.url = url;
    req.headers = { host: 'localhost', ...headers };
    if (token) req.headers.authorization = `Bearer ${token}`;

    if (body !== null && body !== undefined) {
      const payloadBuf = Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body), 'utf8');
      if (!req.headers['content-type']) req.headers['content-type'] = 'application/json';
      req.headers['content-length'] = String(payloadBuf.length);
      req.push(payloadBuf);
    }
    req.push(null);

    const resSocket = new PassThrough();
    resSocket.on('error', () => { });
    const res = new http.ServerResponse(req);
    res.assignSocket(resSocket);
    const bodyChunks = [];
    let resolved = false;

    const finishResponse = () => {
      if (resolved) return;
      resolved = true;
      res.detachSocket(resSocket);
      resSocket.destroy();
      const buffer = Buffer.concat(bodyChunks);
      const raw = buffer.toString('utf8');
      let data = {};
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        data = { raw };
      }
      resolve({ status: res.statusCode, data, headers: res.getHeaders(), buffer });
    };

    res.on('finish', finishResponse);

    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);
    res.write = (chunk, encoding, cb) => {
      if (chunk) bodyChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), encoding));
      return origWrite('', encoding, cb);
    };

    res.end = (chunk, encoding, cb) => {
      if (typeof chunk === 'function') {
        cb = chunk;
        chunk = null;
      }
      if (chunk) bodyChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), encoding));
      return origEnd('', encoding, cb);
    };

    app(req, res);
  });
}

function createTempHarness() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ptbas-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const db = openDatabase(dbPath);
  const { app } = createApp({
    db,
    dbPath,
    uploadsDir: path.join(tmpDir, 'uploads'),
    enableScheduler: false,
  });

  return {
    app,
    tmpDir,
    dbPath,
    db,
    async close() {
      try { db.close(); } catch { }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
    async req(urlPath, { method = 'GET', token = null, body = null } = {}) {
      return invokeApp(app, { method, url: urlPath, token, body });
    },
    async login(email, password) {
      const res = await this.req('/api/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.data)}`);
      return res.data;
    },
  };
}

test('T-14: Auth, Registration Hardening, RBAC, and Master Supplier Catalog', async () => {
  const h = createTempHarness();
  try {
    // 1. Unauthenticated / forged token rejected
    assert.equal((await h.req('/api/ro')).status, 401);
    assert.equal((await h.req('/api/ro', { token: 'invalid.token.value' })).status, 401);

    // 2. Self-registration forces ADMIN + PENDING + aktif=0 despite spoofed payload
    const reg = await h.req('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Spoofer',
        email: 'superadmin-fake@ptbas.co.id',
        password: 'password123',
        role: 'SUPERADMIN',
        status: 'APPROVED',
        aktif: 1,
      },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.user.role, 'ADMIN');
    assert.equal(reg.data.user.status, 'PENDING');
    assert.equal(reg.data.user.aktif, 0);

    const rawUser = h.db.prepare('SELECT password FROM users WHERE email = ?').get('superadmin-fake@ptbas.co.id');
    assert.ok(isHashedPassword(rawUser.password));

    // Pending login rejected with isPendingApproval
    const pendingLogin = await h.req('/api/auth/login', {
      method: 'POST',
      body: { email: 'superadmin-fake@ptbas.co.id', password: 'password123' },
    });
    assert.equal(pendingLogin.status, 403);
    assert.equal(pendingLogin.data.isPendingApproval, true);

    const sa = await h.login('superadmin@ptbas.co.id', 'admin123');
    const adm = await h.login('admin@ptbas.co.id', 'admin123');

    // Approve new user as ADMIN
    const approveUsr = await h.req(`/api/users/${reg.data.user.id}/approve`, {
      method: 'PUT',
      token: sa.token,
      body: { role: 'ADMIN' },
    });
    assert.equal(approveUsr.status, 200);
    const approvedLogin = await h.login('superadmin-fake@ptbas.co.id', 'password123');
    assert.equal(approvedLogin.user.role, 'ADMIN');

    // ADMIN blocked from master writes & reports, allowed GET master dropdowns
    assert.equal(
      (await h.req('/api/master/materials', {
        method: 'POST',
        token: adm.token,
        body: { name: 'TEST', beli: 100, jual: 200 },
      })).status,
      403
    );
    assert.equal((await h.req('/api/reports/all-in-one', { token: adm.token })).status, 403);

    const supMats = await h.req('/api/master/suppliers/1/materials', { token: adm.token });
    assert.equal(supMats.status, 200);
    assert.ok(supMats.data.some((m) => m.materialId === 'mat-3' && m.itemType === 'JASA_ANGKUT'));
  } finally {
    await h.close();
  }
});

test('T-02, T-04, R-GI-06: Exact Sample Rounding, BigInt Math, and Kubikasi Formula', () => {
  // Real sample BKK (tes5.pdf / Section 14.1): 109.50 m3 * IDR 38,991.00 = IDR 4,269,515
  assert.equal(calcLineAmount(10950, 3899100), 4269515);
  assert.equal(calcKubikasiX100(650, 250, 200, 0), 3250); // 32.50 m3
  assert.equal(calcKubikasiX100(630, 235, 180, -10), 2517); // 630 * 235 * (180 + (-10)) / 10000 = 2516.85 -> 2517
  assert.equal(calcKubikasiX100(630, 235, 180, 5), 2739); // 630 * 235 * 185 / 10000 = 2738.925 -> 2739
  assert.equal(calcTaxAmount(10005, 1100), 1101); // 10005 * 11% = 1100.55 -> 1101
});

test('T-01 & Section 14.1 End-to-End Scenario: Numbers CO/INV, Withdraw, Unlock, Late GI, Print & Audit', async () => {
  const h = createTempHarness();
  try {
    const sa = await h.login('superadmin@ptbas.co.id', 'admin123');
    const adm = await h.login('admin@ptbas.co.id', 'admin123');

    // Create RO matching Section 19 T-01 (LIMESTONE 300 m3 @ 38,991 beli / 45,000 jual, starts 2026-11-15)
    const roRes = await h.req('/api/ro', {
      method: 'POST',
      token: adm.token,
      body: {
        customerId: 1, // prefix LW
        supplierId: 1,
        tanggalRO: '2026-11-15',
        tanggalMulaiKontrak: '2026-11-15',
        jenisRO: 'MATERIAL_SAJA',
        bentukMuatan: 'CURAH',
        jenisWajibPajak: 'PKP',
        items: [
          {
            materialId: 'mat-4', // LIMESTONE
            targetVolume: 300,
            hargaBeli: 38991,
            hargaJual: 45000,
            kenaPpn: true,
          },
        ],
      },
    });
    assert.equal(roRes.status, 201);
    const ro = roRes.data.data;
    assert.equal(ro.nomorRO, 'RO/BAS/2026/11/001'); // R-NO-01 format!
    assert.equal(ro.status, 'MENUNGGU_APPROVAL');

    await h.req(`/api/ro/${ro.id}/approve`, { method: 'POST', token: sa.token });
    const rmId = ro.items[0].id;

    // Step 2: 2026-11-17 create 4 GIs: 27, 27.5, 27.5, 27.5 -> 109.50 m3
    const vols17 = [27, 27.5, 27.5, 27.5];
    const expectedRem = [273, 245.5, 218, 190.5];
    for (let i = 0; i < vols17.length; i += 1) {
      const g = await h.req('/api/gi', {
        method: 'POST',
        token: adm.token,
        body: { roId: ro.id, roMaterialId: rmId, tanggalGi: '2026-11-17', nopol: 'W 9821 UB', volume: vols17[i] },
      });
      assert.equal(g.status, 201);
      assert.equal(g.data.data.status, 'SEMENTARA');
      assert.equal(g.data.data.remainingAfter, expectedRem[i]);
    }

    // Step 3: ADMIN locks Jurnal 17
    let jurnals = (await h.req(`/api/jurnal?roId=${ro.id}`, { token: adm.token })).data;
    const j17 = jurnals.find((j) => j.tanggal === '2026-11-17');
    const lock17 = await h.req(`/api/jurnal/${j17.id}/lock`, { method: 'POST', token: adm.token });
    assert.equal(lock17.status, 200);
    assert.equal(lock17.data.data.lines[0].volumeX100, 10950);
    assert.equal(lock17.data.data.lines[0].nominalBeli, 4269515);

    // Step 4: 2026-11-18 (2 GI x 30), 2026-11-19 (1 GI x 20), lock both
    for (const v of [30, 30]) {
      await h.req('/api/gi', {
        method: 'POST',
        token: adm.token,
        body: { roId: ro.id, roMaterialId: rmId, tanggalGi: '2026-11-18', nopol: 'W 9821 UB', volume: v },
      });
    }
    await h.req('/api/gi', {
      method: 'POST',
      token: adm.token,
      body: { roId: ro.id, roMaterialId: rmId, tanggalGi: '2026-11-19', nopol: 'W 9821 UB', volume: 20 },
    });

    jurnals = (await h.req(`/api/jurnal?roId=${ro.id}`, { token: adm.token })).data;
    const j18 = jurnals.find((j) => j.tanggal === '2026-11-18');
    const j19 = jurnals.find((j) => j.tanggal === '2026-11-19');
    const lock18 = (await h.req(`/api/jurnal/${j18.id}/lock`, { method: 'POST', token: adm.token })).data.data;
    assert.equal(lock18.lines[0].volumeX100, 6000);
    assert.equal(lock18.lines[0].nominalBeli, 2339460);
    await h.req(`/api/jurnal/${j19.id}/lock`, { method: 'POST', token: adm.token });

    // Step 5: Submit BKK for Jurnal 17 & 18 -> CO/2026/11/0001, totalBruto = 6,608,975
    const jm17 = lock17.data.data.lines[0];
    const jm18 = lock18.lines[0];
    const bkk1Res = await h.req('/api/bkk', {
      method: 'POST',
      token: adm.token,
      body: {
        roId: ro.id,
        tanggal: '2026-11-20',
        lines: [{ jurnalMaterialId: jm17.id }, { jurnalMaterialId: jm18.id }],
      },
    });
    assert.equal(bkk1Res.status, 201);
    const bkk1 = bkk1Res.data.data;
    assert.equal(bkk1.nomorBKK, 'CO/BAS/2026/11/001');
    assert.equal(bkk1.totalBruto, 6608975);
    assert.equal(bkk1.totalNetto, 6608975);

    // Step 6: Try unlock Jurnal 17 -> rejected (active BKK)
    assert.equal(
      (await h.req(`/api/jurnal/${j17.id}/unlock`, { method: 'POST', token: adm.token, body: { reason: 'test' } })).status,
      409
    );

    // Step 7: ADMIN withdraws own BKK (and auto-generated Invoice) -> DITARIK, TARIK audit log, lines released
    const wd = await h.req(`/api/bkk/${bkk1.id}/withdraw`, { method: 'POST', token: adm.token });
    assert.equal(wd.status, 200);
    assert.equal(wd.data.data.status, 'DITARIK');
    assert.ok(wd.data.data.auditLogs.some((l) => l.action === 'TARIK'));
    if (bkk1Res.data.invoice?.id) {
      const wdInv = await h.req(`/api/invoice/${bkk1Res.data.invoice.id}/withdraw`, { method: 'POST', token: adm.token });
      assert.equal(wdInv.status, 200);
    }

    // Step 8 & T-07: Unlock without reason rejected (400); ADMIN unlock with reason succeeds (200)
    assert.equal(
      (await h.req(`/api/jurnal/${j17.id}/unlock`, { method: 'POST', token: adm.token, body: { reason: '  ' } })).status,
      400
    );
    const unl = await h.req(`/api/jurnal/${j17.id}/unlock`, {
      method: 'POST',
      token: adm.token,
      body: { reason: 'GI terlupa' },
    });
    assert.equal(unl.status, 200);
    assert.equal(unl.data.data.statusLock, 'OPEN');
    assert.ok(unl.data.data.auditLogs.some((l) => l.action === 'UNLOCK' && l.reason === 'GI terlupa'));

    // Step 9: Late GI #5 (27.50) on 2026-11-17
    const gi5 = await h.req('/api/gi', {
      method: 'POST',
      token: adm.token,
      body: { roId: ro.id, roMaterialId: rmId, tanggalGi: '2026-11-17', nopol: 'A9041ZN', volume: 27.5 },
    });
    assert.equal(gi5.status, 201);
    assert.equal(gi5.data.data.status, 'SEMENTARA');

    // Step 10: Re-lock Jurnal 17 -> 5 RESMI GIs, volume 137.00, nominalBeli = 5,341,767
    const relock17 = (await h.req(`/api/jurnal/${j17.id}/lock`, { method: 'POST', token: adm.token })).data.data;
    assert.equal(relock17.lines[0].volumeX100, 13700);
    assert.equal(relock17.lines[0].nominalBeli, 5341767);

    // Step 11 & 12: Submit new BKK -> CO/2026/11/0002, totalBruto 7,681,227 -> SUPERADMIN approves
    const bkk2Res = await h.req('/api/bkk', {
      method: 'POST',
      token: adm.token,
      body: {
        roId: ro.id,
        tanggal: '2026-11-20',
        lines: [{ jurnalMaterialId: relock17.lines[0].id }, { jurnalMaterialId: jm18.id }],
      },
    });
    assert.equal(bkk2Res.status, 201);
    assert.equal(bkk2Res.data.data.nomorBKK, 'CO/BAS/2026/11/002');
    assert.equal(bkk2Res.data.data.totalBruto, 7681227);

    // Print in PENDING & sequential validation commands (1. Financial Management, 2. Journal Program) -> approve -> CETAK & UPLOAD_* audit logs
    await h.req(`/api/bkk/${bkk2Res.data.data.id}/print`, { method: 'POST', token: adm.token });
    assert.equal((await h.req(`/api/bkk/${bkk2Res.data.data.id}/upload-journal`, { method: 'POST', token: adm.token })).status, 400);
    assert.equal((await h.req(`/api/bkk/${bkk2Res.data.data.id}/approve`, { method: 'POST', token: sa.token })).status, 400);

    // Bookkeeping Stage 1 & 2 blocked before Finance & Journal uploads complete
    assert.equal(
      (await h.req(`/api/bkk/${bkk2Res.data.data.id}/bookkeeping`, {
        method: 'PATCH',
        token: adm.token,
        body: { stage: 1, tanggalPembukuanTahap1: '2026-11-20', nomorReferensiPembukuan: 'REF-001' },
      })).status,
      400
    );
    assert.equal(
      (await h.req(`/api/bkk/${bkk2Res.data.data.id}/bookkeeping`, {
        method: 'PATCH',
        token: adm.token,
        body: { stage: 2, tanggalPembukuanTahap2: '2026-11-20' },
      })).status,
      400
    );

    const upFinance = await h.req(`/api/bkk/${bkk2Res.data.data.id}/upload-finance`, { method: 'POST', token: adm.token });
    assert.equal(upFinance.status, 200);
    assert.equal(upFinance.data.bkk.financeUploaded, true);
    assert.equal(upFinance.data.bkk.journalUploaded, false);
    assert.equal((await h.req(`/api/bkk/${bkk2Res.data.data.id}/upload-finance`, { method: 'POST', token: adm.token })).status, 400);
    assert.equal((await h.req(`/api/bkk/${bkk2Res.data.data.id}/approve`, { method: 'POST', token: sa.token })).status, 400);

    // Still blocked until Stage 2 (Journal) also completes
    assert.equal(
      (await h.req(`/api/bkk/${bkk2Res.data.data.id}/bookkeeping`, {
        method: 'PATCH',
        token: adm.token,
        body: { stage: 1, tanggalPembukuanTahap1: '2026-11-20' },
      })).status,
      400
    );

    const upJournal = await h.req(`/api/bkk/${bkk2Res.data.data.id}/upload-journal`, { method: 'POST', token: adm.token });
    assert.equal(upJournal.status, 200);
    assert.equal(upJournal.data.bkk.financeUploaded, true);
    assert.equal(upJournal.data.bkk.journalUploaded, true);
    assert.equal(upJournal.data.bkk.bookkeepingStage1Done, false);
    assert.equal(upJournal.data.bkk.bookkeepingStage2Done, false);
    assert.equal(upJournal.data.bkk.bookkeepingStage1By, null);
    assert.equal(upJournal.data.bkk.bookkeepingStage1ById, null);
    assert.equal(upJournal.data.bkk.bookkeepingStage2By, null);
    assert.equal(upJournal.data.bkk.bookkeepingStage2ById, null);

    // Stage 4 (Bookkeeping Stage 2) blocked before Stage 3 (Bookkeeping Stage 1)
    assert.equal(
      (await h.req(`/api/bkk/${bkk2Res.data.data.id}/bookkeeping`, {
        method: 'PATCH',
        token: adm.token,
        body: { stage: 2, tanggalPembukuanTahap2: '2026-11-20' },
      })).status,
      400
    );

    const bkStage1 = await h.req(`/api/bkk/${bkk2Res.data.data.id}/bookkeeping`, {
      method: 'PATCH',
      token: adm.token,
      body: { stage: 1, tanggalPembukuanTahap1: '2026-11-20', nomorReferensiPembukuan: 'REF-001' },
    });
    assert.equal(bkStage1.status, 200);
    assert.equal(bkStage1.data.bkk.bookkeepingStage1Done, true);
    assert.equal(bkStage1.data.bkk.bookkeepingStage2Done, false);
    assert.equal(bkStage1.data.bkk.bookkeepingStage1By, adm.user.name);
    assert.equal(bkStage1.data.bkk.bookkeepingStage1ById, adm.user.id);
    assert.equal((await h.req(`/api/bkk/${bkk2Res.data.data.id}/approve`, { method: 'POST', token: sa.token })).status, 400);

    // Completing Stage 4 auto-transitions Cashout to APPROVED (Paid)
    const bkStage2 = await h.req(`/api/bkk/${bkk2Res.data.data.id}/bookkeeping`, {
      method: 'PATCH',
      token: adm.token,
      body: { stage: 2, tanggalPembukuanTahap2: '2026-11-20' },
    });
    assert.equal(bkStage2.status, 200);
    assert.equal(bkStage2.data.bkk.bookkeepingStage1Done, true);
    assert.equal(bkStage2.data.bkk.bookkeepingStage2Done, true);
    assert.equal(bkStage2.data.bkk.bookkeepingStage2By, adm.user.name);
    assert.equal(bkStage2.data.bkk.bookkeepingStage2ById, adm.user.id);
    assert.equal(bkStage2.data.data.status, 'APPROVED');
    assert.ok(bkStage2.data.data.tanggalLunas);
    assert.equal(bkStage2.data.data.bupotRecords.length, 0); // NONE tax -> 0 bupot rows!
    assert.ok(bkStage2.data.data.auditLogs.some((l) => l.action === 'CETAK'));
    assert.ok(bkStage2.data.data.auditLogs.some((l) => l.action === 'UPLOAD_JOURNAL_PROGRAM'));
    assert.ok(bkStage2.data.data.auditLogs.some((l) => l.action === 'UPLOAD_FINANCIAL_MANAGEMENT'));
    assert.ok(bkStage2.data.data.auditLogs.some((l) => l.action === 'BKK_BOOKKEEPING_STAGE_1_SAVED'));
    assert.ok(bkStage2.data.data.auditLogs.some((l) => l.action === 'BKK_BOOKKEEPING_STAGE_2_SAVED'));
    assert.ok(bkStage2.data.data.auditLogs.some((l) => l.action === 'APPROVE'));

    // Renaming the user in DB resolves the live name via LEFT JOIN users
    const origAdmName = adm.user.name;
    h.db.prepare('UPDATE users SET name = ? WHERE id = ?').run('Aldo Pandiangan', adm.user.id);
    const refreshedBkk = await h.req(`/api/bkk/${bkk2Res.data.data.id}`, { token: adm.token });
    assert.equal(refreshedBkk.status, 200);
    assert.equal(refreshedBkk.data.bookkeepingStage1By, 'Aldo Pandiangan');
    assert.equal(refreshedBkk.data.bookkeepingStage2By, 'Aldo Pandiangan');
    assert.equal(refreshedBkk.data.bookkeepingStage1ById, adm.user.id);
    assert.equal(refreshedBkk.data.bookkeepingStage2ById, adm.user.id);
    h.db.prepare('UPDATE users SET name = ? WHERE id = ?').run(origAdmName, adm.user.id);

    // Step 13: Locked & APPROVED -> cannot unlock or re-submit into another BKK
    assert.equal(
      (await h.req(`/api/jurnal/${j17.id}/unlock`, { method: 'POST', token: sa.token, body: { reason: 'frozen' } })).status,
      409
    );
    assert.equal(
      (await h.req('/api/bkk', {
        method: 'POST',
        token: adm.token,
        body: { roId: ro.id, tanggal: '2026-11-20', lines: [{ jurnalMaterialId: relock17.lines[0].id }] },
      })).status,
      409
    );
  } finally {
    await h.close();
  }
});

test('T-18, T-09, T-11, T-12, T-13, T-15: Option C (JASA_ANGKUT_MATERIAL), Whole-Jurnal Enforcement, Concurrency, Bupot & Self-Approval', async () => {
  const h = createTempHarness();
  try {
    const sa = await h.login('superadmin@ptbas.co.id', 'admin123');
    const adm = await h.login('admin@ptbas.co.id', 'admin123');

    // Reject non-passthrough Jasa Angkut rate (hargaBeli != hargaJual)
    const badPassthrough = await h.req('/api/ro', {
      method: 'POST',
      token: adm.token,
      body: {
        customerId: 1,
        supplierId: 1,
        tanggalRO: '2026-11-10',
        tanggalMulaiKontrak: '2026-11-12',
        jenisRO: 'JASA_ANGKUT_MATERIAL',
        bentukMuatan: 'CURAH',
        jenisWajibPajak: 'PKP',
        items: [
          {
            materialId: 'mat-8',
            targetVolume: 30,
            hargaBeli: 50000,
            hargaJual: 70000,
            pairedJasaAngkut: { materialId: 'mat-3', hargaBeli: 20000, hargaJual: 25000 },
          },
        ],
      },
    });
    assert.equal(badPassthrough.status, 400);

    // Valid JASA_ANGKUT_MATERIAL RO
    const createRoRes = await h.req('/api/ro', {
      method: 'POST',
      token: adm.token,
      body: {
        customerId: 1,
        supplierId: 1,
        tanggalRO: '2026-11-10',
        tanggalMulaiKontrak: '2026-11-12',
        jenisRO: 'JASA_ANGKUT_MATERIAL',
        bentukMuatan: 'CURAH',
        jenisWajibPajak: 'PKP',
        items: [
          {
            materialId: 'mat-8', // SIRTU
            targetVolume: 30,
            hargaBeli: 50000,
            hargaJual: 70000,
            kenaPpn: true,
            pairedJasaAngkut: { materialId: 'mat-3', harga: 20000, kenaPpn: true },
          },
        ],
      },
    });
    assert.equal(createRoRes.status, 201);
    const ro = createRoRes.data.data;
    assert.equal(ro.nomorRO, 'RO/BAS/2026/11/001');
    const rootItem = ro.items.find((i) => i.parentRoMaterialId === null);
    const childItem = ro.items.find((i) => i.parentRoMaterialId !== null);
    assert.ok(rootItem && childItem);

    assert.equal((await h.req(`/api/ro/${ro.id}/approve`, { method: 'POST', token: adm.token })).status, 403);
    await h.req(`/api/ro/${ro.id}/approve`, { method: 'POST', token: sa.token });

    // O-01: Update optional nomorPoCustomer post-approval
    const updPo = await h.req(`/api/ro/${ro.id}/nomor-po-customer`, {
      method: 'PATCH',
      token: adm.token,
      body: { nomorPoCustomer: 'PO-CUST-991' },
    });
    assert.equal(updPo.status, 200);
    assert.equal(updPo.data.data.nomorPoCustomer, 'PO-CUST-991');

    // T-04: Reject GI before contract start date AND after today (WIB)
    assert.equal(
      (await h.req('/api/gi', {
        method: 'POST',
        token: adm.token,
        body: { roId: ro.id, roMaterialId: rootItem.id, tanggalGi: '2026-11-11', nopol: 'W 9821 UB', volume: 10 },
      })).status,
      400
    );
    const tomorrowDate = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    const futureWib = getWibDate(tomorrowDate);
    assert.equal(
      (await h.req('/api/gi', {
        method: 'POST',
        token: adm.token,
        body: { roId: ro.id, roMaterialId: rootItem.id, tanggalGi: futureWib, nopol: 'W 9821 UB', volume: 10 },
      })).status,
      400
    );

    // Reject GI targeting child JASA_ANGKUT item directly
    assert.equal(
      (await h.req('/api/gi', {
        method: 'POST',
        token: adm.token,
        body: { roId: ro.id, roMaterialId: childItem.id, tanggalGi: '2026-11-12', nopol: 'W 9821 UB', volume: 10 },
      })).status,
      400
    );

    // Create initial GI (20 m3) then additional GI (10 m3) -> total 30 m3
    await h.req('/api/gi', {
      method: 'POST',
      token: adm.token,
      body: { roId: ro.id, roMaterialId: rootItem.id, tanggalGi: '2026-11-12', nopol: 'W 9821 UB', volume: 20, nomorNota: '  ' },
    });
    const giSecond = await h.req('/api/gi', {
      method: 'POST',
      token: adm.token,
      body: { roId: ro.id, roMaterialId: rootItem.id, tanggalGi: '2026-11-12', nopol: 'A9041ZN', volume: 10 },
    });
    assert.equal(giSecond.status, 201);

    // Lock Jurnal -> promotes SJs to RESMI, generates 2 jurnal_material lines (Option C), marks RO SELESAI
    const jList = await h.req(`/api/jurnal?roId=${ro.id}`, { token: adm.token });
    const jurnalId = jList.data[0].id;
    const lockedJurnal = (await h.req(`/api/jurnal/${jurnalId}/lock`, { method: 'POST', token: adm.token })).data.data;
    assert.equal(lockedJurnal.lines.length, 2);
    const jmMat = lockedJurnal.lines.find((l) => l.parentRoMaterialId === null);
    const jmJasa = lockedJurnal.lines.find((l) => l.parentRoMaterialId !== null);
    assert.equal((await h.req(`/api/ro/${ro.id}`, { token: adm.token })).data.status, 'SELESAI');

    // D-41: Unlock Jurnal reverts SELESAI -> APPROVED, re-lock restores SELESAI
    await h.req(`/api/jurnal/${jurnalId}/unlock`, { method: 'POST', token: adm.token, body: { reason: 'Cek nopol' } });
    assert.equal((await h.req(`/api/ro/${ro.id}`, { token: adm.token })).data.status, 'APPROVED');
    await h.req(`/api/jurnal/${jurnalId}/lock`, { method: 'POST', token: adm.token });
    assert.equal((await h.req(`/api/ro/${ro.id}`, { token: adm.token })).data.status, 'SELESAI');

    // R-BK-01 & R-IN-01: Reject partial Jurnal selection (selecting only Material without paired Jasa Angkut in the same Jurnal)
    assert.equal(
      (await h.req('/api/bkk', {
        method: 'POST',
        token: adm.token,
        body: { roId: ro.id, tanggal: '2026-11-12', lines: [{ jurnalMaterialId: jmMat.id }] },
      })).status,
      400
    );
    assert.equal(
      (await h.req('/api/invoice', {
        method: 'POST',
        token: adm.token,
        body: { roId: ro.id, tanggal: '2026-11-12', lines: [{ jurnalMaterialId: jmMat.id }] },
      })).status,
      400
    );

    // T-13: Incomplete supplier bank data blocks BKK submission even if bank fields provided in payload
    h.db.prepare("UPDATE suppliers SET noRekening = '' WHERE id = 1").run();
    const badBankBkk = await h.req('/api/bkk', {
      method: 'POST',
      token: adm.token,
      body: {
        roId: ro.id,
        tanggal: '2026-11-12',
        bank: 'BCA',
        noRekening: '999',
        rekeningAtasNama: 'SPOOF',
        lines: [{ jurnalMaterialId: jmMat.id }, { jurnalMaterialId: jmJasa.id }],
      },
    });
    assert.equal(badBankBkk.status, 400);
    assert.equal(badBankBkk.data.code, 'SUPPLIER_BANK_INCOMPLETE');
    h.db.prepare("UPDATE suppliers SET noRekening = '6150832452' WHERE id = 1").run();

    // T-09(b) Concurrent BKK submission on unlocked/free Jurnal: [201, 409]
    const [raceA, raceB] = await Promise.all([
      h.req('/api/bkk', {
        method: 'POST',
        token: sa.token,
        body: {
          roId: ro.id,
          tanggal: '2026-11-15',
          lines: [
            { jurnalMaterialId: jmMat.id, jenisPajak: 'PPH21' },
            { jurnalMaterialId: jmJasa.id, jenisPajak: 'PPH23' },
          ],
        },
      }),
      h.req('/api/bkk', {
        method: 'POST',
        token: sa.token,
        body: {
          roId: ro.id,
          tanggal: '2026-11-15',
          lines: [
            { jurnalMaterialId: jmMat.id, jenisPajak: 'PPH21' },
            { jurnalMaterialId: jmJasa.id, jenisPajak: 'PPH23' },
          ],
        },
      }),
    ]);
    assert.deepEqual([raceA.status, raceB.status].sort(), [201, 409]);
    const bkk2 = (raceA.status === 201 ? raceA : raceB).data.data;

    // Non-creator Admin cannot withdraw sa's BKK
    const mkAdm2 = await h.req('/api/users', {
      method: 'POST',
      token: sa.token,
      body: { name: 'Admin Dua', email: 'admin2@ptbas.co.id', password: 'password123', role: 'ADMIN' },
    });
    assert.equal(mkAdm2.status, 201);
    const nonCreator = await h.login('admin2@ptbas.co.id', 'password123');
    assert.equal((await h.req(`/api/bkk/${bkk2.id}/withdraw`, { method: 'POST', token: nonCreator.token })).status, 403);

    // Complete sequential Finance & Journal uploads + Bookkeeping Stage 1 & 2 -> auto-Paid (self-approved by sa!) -> emits consolidated BP21 + BP23
    assert.equal((await h.req(`/api/bkk/${bkk2.id}/upload-finance`, { method: 'POST', token: sa.token })).status, 200);
    assert.equal((await h.req(`/api/bkk/${bkk2.id}/upload-journal`, { method: 'POST', token: sa.token })).status, 200);
    assert.equal((await h.req(`/api/bkk/${bkk2.id}/bookkeeping`, { method: 'PATCH', token: sa.token, body: { stage: 1, tanggalPembukuanTahap1: '2026-11-20' } })).status, 200);
    const appBkk2 = await h.req(`/api/bkk/${bkk2.id}/bookkeeping`, { method: 'PATCH', token: sa.token, body: { stage: 2, tanggalPembukuanTahap2: '2026-11-20' } });
    assert.equal(appBkk2.status, 200);
    assert.equal(appBkk2.data.data.status, 'APPROVED');
    assert.equal(appBkk2.data.data.bupotRecords.length, 2);
    assert.equal(appBkk2.data.data.selfApproved, true);

    // T-11 Invoice on same Jurnal (auto-generated on BKK creation) -> withdraw auto-inv first so T-11 can test PPh override + single-step LUNAS approval
    const autoInvId = (raceA.status === 201 ? raceA : raceB).data.invoice?.id;
    if (autoInvId) {
      await h.req(`/api/invoice/${autoInvId}/withdraw`, { method: 'POST', token: sa.token });
    }
    const subInv = await h.req('/api/invoice', {
      method: 'POST',
      token: adm.token,
      body: {
        roId: ro.id,
        tanggal: '2026-11-15',
        lines: [
          { jurnalMaterialId: jmMat.id, tarifPphBp: 200 },
          { jurnalMaterialId: jmJasa.id, tarifPphBp: 0 },
        ],
      },
    });
    assert.equal(subInv.status, 201);
    const inv = subInv.data.data;
    assert.equal(inv.totalDpp, 2700000);
    assert.equal(inv.totalPpn, 297000);
    assert.equal(inv.totalPph, 42000);
    assert.equal(inv.totalTagihan, 2955000);
    assert.equal(inv.statusBayar, 'BELUM_DIBAYAR');

    // Single-step SUPERADMIN approval requires signed doc first, then marks Invoice as APPROVED & LUNAS
    assert.equal((await h.req(`/api/invoice/${inv.id}/approve`, { method: 'POST', token: sa.token })).status, 400);
    assert.equal(
      (await h.req(`/api/invoices/${inv.id}/documents`, {
        method: 'POST',
        token: adm.token,
        body: { fileBase64: 'data:application/pdf;base64,JVBERi0xLjQK', fileName: 'inv-signed.pdf', originalName: 'inv-signed.pdf', fileType: 'application/pdf' },
      })).status,
      201
    );
    const appInvRes = await h.req(`/api/invoice/${inv.id}/approve`, { method: 'POST', token: sa.token });
    assert.equal(appInvRes.status, 200);
    assert.equal(appInvRes.data.data.status, 'APPROVED');
    assert.equal(appInvRes.data.data.statusBayar, 'LUNAS');
    assert.equal((await h.req(`/api/invoice/${inv.id}/print`, { method: 'POST', token: adm.token })).status, 200);

    // ADMIN CANNOT revert LUNAS, SUPERADMIN CAN revert LUNAS
    assert.equal(
      (await h.req(`/api/invoice/${inv.id}/revert-paid`, {
        method: 'POST',
        token: adm.token,
        body: { reason: 'Not allowed' },
      })).status,
      403
    );

    const revRes = await h.req(`/api/invoice/${inv.id}/revert-paid`, {
      method: 'POST',
      token: sa.token,
      body: { reason: 'Kliring giro batal' },
    });
    assert.equal(revRes.status, 200);
    assert.equal(revRes.data.data.statusBayar, 'BELUM_DIBAYAR');

    // Reports check
    const allInOne = (await h.req('/api/reports/all-in-one', { token: sa.token })).data;
    assert.equal(allInOne.operationalPnl.pendapatanOperasional, 2700000);
    assert.equal(allInOne.operationalPnl.hppOperasional, 2100000);
    assert.equal(allInOne.financialPnl.pendapatanDpp, 2700000);
    assert.equal(allInOne.financialPnl.biayaBruto, 2100000);
    assert.ok(allInOne.selfApprovalAudit.some((x) => x.docType === 'BKK' && x.id === bkk2.id));
  } finally {
    await h.close();
  }
});

test('T-03, T-08, T-17(Overage Official): Quota Crossing, nomorNota Non-Reusability & Cancel RESMI GI', async () => {
  const h = createTempHarness();
  try {
    const sa = await h.login('superadmin@ptbas.co.id', 'admin123');
    const adm = await h.login('admin@ptbas.co.id', 'admin123');

    const roMat = (await h.req('/api/ro', {
      method: 'POST',
      token: sa.token,
      body: {
        customerId: 5,
        supplierId: 2,
        tanggalRO: '2026-11-10',
        tanggalMulaiKontrak: '2026-11-10',
        jenisRO: 'MATERIAL_SAJA',
        items: [{ materialId: 'mat-6', targetVolume: 100, hargaBeli: 40000, hargaJual: 55000 }],
      },
    })).data.data;
    await h.req(`/api/ro/${roMat.id}/approve`, { method: 'POST', token: sa.token });
    const rmId = roMat.items[0].id;

    // 60 + 60 = 120 (overage +20 accepted on crossing GI; next GI rejected)
    const g1 = await h.req('/api/gi', {
      method: 'POST',
      token: adm.token,
      body: { roId: roMat.id, roMaterialId: rmId, tanggalGi: '2026-11-10', nopol: 'W 1234 AA', volume: 60, nomorNota: 'NOTA-01' },
    });
    assert.equal(g1.status, 201);

    // Duplicate & non-reusable nomorNota even after SEMENTARA cancel
    assert.equal(
      (await h.req('/api/gi', {
        method: 'POST',
        token: adm.token,
        body: { roId: roMat.id, roMaterialId: rmId, tanggalGi: '2026-11-10', nopol: 'W 1234 AA', volume: 10, nomorNota: 'NOTA-01' },
      })).status,
      409
    );
    await h.req(`/api/gi/${g1.data.data.id}/cancel`, { method: 'POST', token: adm.token, body: { reason: 'Salah nota' } });
    // Verify BATAL_GI audit log written!
    const jLogs = h.db.prepare("SELECT * FROM jurnal_audit_logs WHERE action = 'BATAL_GI'").all();
    assert.equal(jLogs.length, 1);

    assert.equal(
      (await h.req('/api/gi', {
        method: 'POST',
        token: adm.token,
        body: { roId: roMat.id, roMaterialId: rmId, tanggalGi: '2026-11-10', nopol: 'W 1234 AA', volume: 60, nomorNota: 'NOTA-01' },
      })).status,
      409
    );

    const g1b = await h.req('/api/gi', {
      method: 'POST',
      token: adm.token,
      body: { roId: roMat.id, roMaterialId: rmId, tanggalGi: '2026-11-10', nopol: 'W 1234 AA', volume: 60, nomorNota: 'NOTA-02' },
    });
    assert.equal(g1b.status, 201);

    const crossing = await h.req('/api/gi', {
      method: 'POST',
      token: adm.token,
      body: { roId: roMat.id, roMaterialId: rmId, tanggalGi: '2026-11-10', nopol: 'W 1234 AA', volume: 60 },
    });
    assert.equal(crossing.status, 201);
    assert.equal(crossing.data.data.isCrossing, true);
    assert.equal(crossing.data.data.overageAfterX100, 2000);

    // Third GI still allowed even after target volume is reached/exceeded (additional customer request)
    const extraGi = await h.req('/api/gi', {
      method: 'POST',
      token: adm.token,
      body: { roId: roMat.id, roMaterialId: rmId, tanggalGi: '2026-11-10', nopol: 'W 1234 AA', volume: 10 },
    });
    assert.equal(extraGi.status, 201);
    assert.equal(extraGi.data.data.isCrossing, true);
    assert.equal(extraGi.data.data.overageAfterX100, 3000);

    // Before locking, official overage report count = 0 (SEMENTARA not counted in official reports!)
    assert.equal((await h.req('/api/reports/overage', { token: sa.token })).data.overageCount, 0);

    // Lock Jurnal -> official overage report count = 1 (+20.00 m3); RESMI GI cannot be cancelled while LOCKED -> unlock allows cancel
    const jId = g1b.data.data.jurnalId;
    await h.req(`/api/jurnal/${jId}/lock`, { method: 'POST', token: adm.token });
    const ovOfficial = (await h.req('/api/reports/overage', { token: sa.token })).data;
    assert.equal(ovOfficial.overageCount, 1);
    assert.equal(ovOfficial.rows[0].overageX100, 3000);

    assert.equal(
      (await h.req(`/api/gi/${crossing.data.data.id}/cancel`, { method: 'POST', token: adm.token, body: { reason: 'Locked!' } })).status,
      409
    );
    await h.req(`/api/jurnal/${jId}/unlock`, { method: 'POST', token: adm.token, body: { reason: 'Revisi volume' } });
    assert.equal(
      (await h.req(`/api/gi/${crossing.data.data.id}/cancel`, { method: 'POST', token: adm.token, body: { reason: 'Revisi ok' } })).status,
      200
    );
  } finally {
    await h.close();
  }
});

test('T-09(c), T-10, T-06, T-05, T-16, T-17: 50 Sequence Numbers, Scheduler Catch-Up & Same-Day Unlock, Trigger Guards, Synthetic Legacy Migration', async () => {
  const h = createTempHarness();
  try {
    // T-09(c) & T-10: 50 parallel-style atomic doc_sequence allocations + month boundary rollover
    h.db.exec('BEGIN IMMEDIATE');
    const novNumbers = [];
    for (let i = 0; i < 50; i += 1) {
      novNumbers.push(nextSequenceNumber(h.db, 'CO', '2026-11').number);
    }
    const decRo = nextSequenceNumber(h.db, 'RO', '2026-12').number;
    const decSj = nextSequenceNumber(h.db, 'SJ', '2026-12').number;
    const decCo = nextSequenceNumber(h.db, 'CO', '2026-12').number;
    const decInv = nextSequenceNumber(h.db, 'INV', '2026-12').number;
    const decBp21 = nextSequenceNumber(h.db, 'BP21', '2026-12').number;
    const decBp23 = nextSequenceNumber(h.db, 'BP23', '2026-12').number;
    h.db.exec('COMMIT');

    assert.equal(new Set(novNumbers).size, 50);
    assert.equal(novNumbers[0], 'CO/BAS/2026/11/001');
    assert.equal(novNumbers[49], 'CO/BAS/2026/11/050');
    assert.equal(decRo, 'RO/BAS/2026/12/001');
    assert.equal(decSj, 'SJ/BAS/2026/12/001');
    assert.equal(decCo, 'CO/BAS/2026/12/001');
    assert.equal(decInv, 'INV/BAS/2026/12/001');
    assert.equal(decBp21, 'BUPOT-21/BAS/2026/12/001');
    assert.equal(decBp23, 'BUPOT-23/BAS/2026/12/001');

    // T-06: Scheduler outage catch-up respects updatedAt date vs same-day unlock
    assert.ok(getMsUntilNext2359Wib() > 0);
    const sa = await h.login('superadmin@ptbas.co.id', 'admin123');
    const ro = (await h.req('/api/ro', {
      method: 'POST',
      token: sa.token,
      body: {
        customerId: 1,
        supplierId: 1,
        tanggalRO: '2025-01-01',
        tanggalMulaiKontrak: '2025-01-01',
        jenisRO: 'MATERIAL_SAJA',
        items: [{ materialId: 'mat-6', targetVolume: 30, hargaBeli: 40000, hargaJual: 50000 }],
      },
    })).data.data;
    await h.req(`/api/ro/${ro.id}/approve`, { method: 'POST', token: sa.token });

    // Create two older-dated Jurnals: 2025-01-02 (stale updatedAt) and 2025-01-03 (unlocked/touched TODAY)
    await h.req('/api/gi', {
      method: 'POST',
      token: sa.token,
      body: { roId: ro.id, roMaterialId: ro.items[0].id, tanggalGi: '2025-01-02', nopol: 'W 1 AA', volume: 10 },
    });
    await h.req('/api/gi', {
      method: 'POST',
      token: sa.token,
      body: { roId: ro.id, roMaterialId: ro.items[0].id, tanggalGi: '2025-01-03', nopol: 'W 1 AA', volume: 10 },
    });
    // Backdate updatedAt on 2025-01-02 to simulate missed 23:59 outage; leave 2025-01-03 updatedAt = todayWib
    h.db.prepare("UPDATE jurnal SET updatedAt = '2025-01-02T14:00:00+07:00' WHERE tanggal = '2025-01-02'").run();

    const sched = startAutoLockScheduler(h.db, { logger: { log() { }, error() { } } });
    sched.stop();

    const j02 = h.db.prepare("SELECT statusLock, lockMode FROM jurnal WHERE tanggal = '2025-01-02'").get();
    const j03 = h.db.prepare("SELECT statusLock FROM jurnal WHERE tanggal = '2025-01-03'").get();
    assert.equal(j02.statusLock, 'LOCKED'); // Stale updatedAt < today caught up!
    assert.equal(j02.lockMode, 'OTOMATIS');
    assert.equal(j03.statusLock, 'OPEN'); // Touched today stays OPEN until 23:59 WIB!

    // Daily 23:59 WIB run (inclusive = true) locks 2025-01-03 too!
    autoLockOpenJurnals(h.db, getWibDate(), true);
    const j03AfterMidnight = h.db.prepare("SELECT id, statusLock FROM jurnal WHERE tanggal = '2025-01-03'").get();
    assert.equal(j03AfterMidnight.statusLock, 'LOCKED');

    // T-05 & T-16: SQL Trigger Guards (direct SQL violations aborted)
    assert.throws(
      () =>
        h.db
          .prepare(
            "INSERT INTO surat_jalan (roId, roMaterialId, jurnalId, tanggalGi, tanggalDibuat, nopol, volumeX100, status, createdBy) VALUES (?, ?, ?, '2025-01-03', '2025-01-03T10:00:00+07:00', 'W 1 AA', 500, 'SEMENTARA', 'X')"
          )
          .run(ro.id, ro.items[0].id, j03AfterMidnight.id),
      /jurnal is not OPEN/
    );
    assert.throws(() => h.db.prepare('DELETE FROM ro WHERE id = ?').run(ro.id), /rows of this table cannot be deleted/);
    assert.throws(() => h.db.prepare('DELETE FROM jurnal_audit_logs').run(), /audit logs are append-only/);
    assert.throws(() => h.db.prepare("UPDATE jurnal_audit_logs SET action = 'X'").run(), /audit logs are append-only/);
    assert.throws(() => h.db.prepare("INSERT INTO users (id, name, email, password, role, status) VALUES ('u-x','X','x@y.z','h','OWNER','APPROVED')").run(), /invalid users.role/);
    assert.throws(() => h.db.prepare("INSERT INTO materials (id, name, defaultUnit) VALUES ('m-x','X','ton')").run(), /unit must be m3/);
  } finally {
    await h.close();
  }

  // Verify runMigration safety guard against direct unconfirmed production path
  assert.throws(
    () => runMigration({ dbPath: path.resolve('server/data/ptbas.db'), confirmDestructiveProduction: false }),
    /Refusing to migrate production/
  );

  // T-17: Build a synthetic legacy database copy in tmpdir, test LEGACY_SCHEMA_DETECTED + full migration
  const tmpMigDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ptbas-legacy-sim-'));
  try {
    const legacyDbPath = path.join(tmpMigDir, 'legacy.db');
    const legDb = new DatabaseSync(legacyDbPath);
    legDb.exec(`
      CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL, role TEXT NOT NULL, roleLabel TEXT, branch TEXT, phone TEXT, aktif INTEGER DEFAULT 1, created_at TEXT, birth_date TEXT, gender TEXT, reset_token TEXT, reset_token_expires INTEGER, avatar TEXT);
      CREATE TABLE customers (id TEXT PRIMARY KEY, name TEXT NOT NULL, alias TEXT, badanUsaha TEXT, alamat TEXT, npwp TEXT, telepon TEXT, kodePrefix TEXT, aktif INTEGER DEFAULT 1);
      CREATE TABLE suppliers (id TEXT PRIMARY KEY, name TEXT NOT NULL, idProgram TEXT, penerima TEXT, telepon TEXT, pkp INTEGER DEFAULT 1, bank TEXT, noRekening TEXT, rekeningAtasNama TEXT, aktif INTEGER DEFAULT 1);
      CREATE TABLE materials (id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT, pphRate REAL, defaultUnit TEXT, beli REAL, jual REAL, coa TEXT, coaPiutang TEXT, coaPendapatan TEXT, aktif INTEGER DEFAULT 1, itemType TEXT DEFAULT 'MATERIAL', materialId TEXT);
      CREATE TABLE supplier_materials (id TEXT PRIMARY KEY, supplierId TEXT NOT NULL, materialId TEXT NOT NULL, hargaBeliDefault REAL DEFAULT 0, aktif INTEGER DEFAULT 1, created_at TEXT);
      CREATE TABLE armada (id TEXT PRIMARY KEY, nopol TEXT NOT NULL, panjangCm REAL, lebarCm REAL, tinggiCm REAL, merk TEXT, vin TEXT, mesin TEXT, tahun INTEGER, aktif INTEGER DEFAULT 1);
      CREATE TABLE banks (id TEXT PRIMARY KEY, namaBank TEXT NOT NULL, namaAlias TEXT, kodeSwift TEXT, kodeBank TEXT, aktif INTEGER DEFAULT 1);
      CREATE TABLE bank_accounts (id TEXT PRIMARY KEY, bank TEXT NOT NULL, jenisRekening TEXT, nomorRekening TEXT NOT NULL, rekeningAtasNama TEXT NOT NULL, namaAlias TEXT, supplierId TEXT, aktif INTEGER DEFAULT 1);
      CREATE TABLE currencies (id TEXT PRIMARY KEY, code TEXT NOT NULL, isoCode TEXT, name TEXT NOT NULL, englishName TEXT, symbol TEXT, country TEXT, pemisahRibuan TEXT, pemisahDesimal TEXT, formatSample TEXT, presisi TEXT, formatPresisi TEXT, pajak TEXT, isBase INTEGER DEFAULT 0, deskripsi TEXT, lingkupModul TEXT, aktif INTEGER DEFAULT 1);
      CREATE TABLE received_order (id BIGINT PRIMARY KEY, nomorRO TEXT);
      CREATE TABLE surat_jalan (id BIGINT PRIMARY KEY, nomorRO BIGINT);
      CREATE TABLE jurnal_gi (id TEXT PRIMARY KEY, nomorRO TEXT NOT NULL);
      CREATE TABLE bkk (id TEXT PRIMARY KEY, kodeTransaksi TEXT);
      CREATE TABLE invoices (id TEXT PRIMARY KEY, kodeTransaksi TEXT NOT NULL);
      CREATE TABLE pph21_records (id TEXT PRIMARY KEY);
      CREATE TABLE pph23_records (id TEXT PRIMARY KEY);
      CREATE TABLE bkk_audit_logs (id TEXT PRIMARY KEY);
      CREATE TABLE bkk_documents (id TEXT PRIMARY KEY);
      CREATE TABLE invoice_audit_logs (id TEXT PRIMARY KEY);
      CREATE TABLE invoice_documents (id TEXT PRIMARY KEY);
      CREATE TABLE jurnal_audit_logs (id TEXT PRIMARY KEY);
      CREATE VIEW pre_orders AS SELECT * FROM received_order;
      INSERT INTO users (id, name, email, password, role, roleLabel, aktif) VALUES ('usr-1', 'David Rusiah', 'superadmin@ptbas.co.id', 'superadmin123', 'superadmin', 'Super Admin', 1);
      INSERT INTO materials (id, name, category, defaultUnit, itemType, aktif) VALUES ('mat-3', 'JASA ANGKUT', 'Jasa', '', 'JASA_ANGKUT', 1);
      INSERT INTO materials (id, name, category, defaultUnit, itemType, aktif) VALUES ('mat-7', 'PAVING STONE', 'Padat', 'm2', 'MATERIAL', 1);
      INSERT INTO received_order (id, nomorRO) VALUES (1, 'OLD-RO-1');
    `);
    legDb.close();

    assert.throws(() => openDatabase(legacyDbPath), /LEGACY_SCHEMA_DETECTED/);

    const migOut = runMigration({ dbPath: legacyDbPath });
    assert.equal(migOut.verification.integrity, 'ok');
    assert.equal(migOut.verification.tables.length, 26);

    const postDb = openDatabase(legacyDbPath);
    const mat3 = postDb.prepare("SELECT defaultUnit, aktif FROM materials WHERE id = 'mat-3'").get();
    const mat7 = postDb.prepare("SELECT defaultUnit, aktif FROM materials WHERE id = 'mat-7'").get();
    assert.equal(mat3.defaultUnit, 'm3');
    assert.equal(mat7.defaultUnit, 'm3');
    assert.equal(mat7.aktif, 0);
    postDb.close();
  } finally {
    fs.rmSync(tmpMigDir, { recursive: true, force: true });
  }
});

test('RO creation with kuantitas, parentItemId, and supplier inference / mismatch rejection', async () => {
  const h = createTempHarness();
  try {
    const sa = await h.login('superadmin@ptbas.co.id', 'superadmin123');
    const adm = await h.login('admin@ptbas.co.id', 'admin123');

    // Create two distinct suppliers and two materials belonging to different suppliers
    const supA = await h.req('/api/master/suppliers', {
      method: 'POST',
      token: sa.token,
      body: { name: 'Supplier Alpha' },
    });
    assert.equal(supA.status, 201);
    const supB = await h.req('/api/master/suppliers', {
      method: 'POST',
      token: sa.token,
      body: { name: 'Supplier Beta' },
    });
    assert.equal(supB.status, 201);

    const matA = await h.req('/api/master/materials', {
      method: 'POST',
      token: sa.token,
      body: { name: 'Batu Split Alpha', category: 'Curah', itemType: 'MATERIAL', beli: 100000, jual: 150000 },
    });
    assert.equal(matA.status, 201);
    const matB = await h.req('/api/master/materials', {
      method: 'POST',
      token: sa.token,
      body: { name: 'Pasir Beta', category: 'Curah', itemType: 'MATERIAL', beli: 90000, jual: 130000 },
    });
    assert.equal(matB.status, 201);

    await h.req(`/api/master/suppliers/${supA.data.id}/materials`, {
      method: 'POST',
      token: sa.token,
      body: { items: [{ materialId: matA.data.id, hargaBeliDefault: 100000 }, { materialId: 'mat-3', hargaBeliDefault: 20000 }], replaceFull: true },
    });
    await h.req(`/api/master/suppliers/${supB.data.id}/materials`, {
      method: 'POST',
      token: sa.token,
      body: { items: [{ materialId: matB.data.id, hargaBeliDefault: 90000 }], replaceFull: true },
    });

    // 1. Frontend-style payload: kuantitas + parentItemId + isAutoGenerated, without supplierId
    const okRes = await h.req('/api/pre-orders', {
      method: 'POST',
      token: adm.token,
      body: {
        customerId: 1,
        tanggalRO: '2026-11-15',
        tanggalMulaiKontrak: '2026-11-15',
        jenisRO: 'JASA ANGKUT + MATERIAL',
        bentukMuatan: 'CURAH',
        jenisWajibPajak: 'PKP',
        items: [
          {
            id: 'item-1',
            materialId: matA.data.id,
            nama: 'Batu Split Alpha',
            itemType: 'MATERIAL',
            kuantitas: 25,
            hargaBeli: 100000,
            hargaJual: 150000,
            isAutoGenerated: false,
          },
          {
            id: 'auto-ja-item-1',
            parentItemId: 'item-1',
            isAutoGenerated: true,
            itemType: 'JASA_ANGKUT',
            materialId: 'mat-3',
            nama: 'JASA ANGKUT',
            kuantitas: 25,
            hargaBeli: 20000,
            hargaJual: 20000,
          },
        ],
      },
    });
    assert.equal(okRes.status, 201, `Expected 201 but got ${okRes.status}: ${JSON.stringify(okRes.data)}`);
    assert.equal(okRes.data.data.supplierId, supA.data.id);

    // Verify GET /api/pre-orders returns normalized DB fields for both RO Details & RO Approval
    const preOrdersRes = await h.req('/api/pre-orders', { token: adm.token });
    assert.equal(preOrdersRes.status, 200);
    const createdPo = preOrdersRes.data.find((p) => p.id === okRes.data.data.id);
    assert.ok(createdPo);
    assert.equal(createdPo.totalOrder, 25);
    assert.equal(createdPo.materialName, 'BATU SPLIT ALPHA');
    assert.equal(createdPo.hargaBeli, 100000);
    assert.equal(createdPo.hargaJual, 150000);
    assert.equal(createdPo.items.length, 2);
    assert.equal(createdPo.items[0].nama, 'BATU SPLIT ALPHA');
    assert.equal(createdPo.items[0].kuantitas, 25);
    assert.equal(createdPo.items[1].nama, 'JASA ANGKUT');
    assert.equal(createdPo.items[1].kuantitas, 25);

    // 2. JASA ANGKUT + MATERIAL succeeds even if JASA ANGKUT (mat-3) is not explicitly mapped to supB
    const okUnmappedJaRes = await h.req('/api/pre-orders', {
      method: 'POST',
      token: adm.token,
      body: {
        customerId: 1,
        tanggalRO: '2026-11-15',
        tanggalMulaiKontrak: '2026-11-15',
        jenisRO: 'JASA ANGKUT + MATERIAL',
        bentukMuatan: 'CURAH',
        jenisWajibPajak: 'PKP',
        items: [
          {
            id: 'item-b1',
            materialId: matB.data.id,
            nama: 'Pasir Beta',
            itemType: 'MATERIAL',
            kuantitas: 20,
            hargaBeli: 90000,
            hargaJual: 130000,
            isAutoGenerated: false,
          },
          {
            id: 'auto-ja-item-b1',
            parentItemId: 'item-b1',
            isAutoGenerated: true,
            itemType: 'JASA_ANGKUT',
            materialId: 'mat-3',
            nama: 'JASA ANGKUT',
            kuantitas: 20,
            hargaBeli: 20000,
            hargaJual: 20000,
          },
        ],
      },
    });
    assert.equal(okUnmappedJaRes.status, 201, `Expected 201 but got ${okUnmappedJaRes.status}: ${JSON.stringify(okUnmappedJaRes.data)}`);
    assert.equal(okUnmappedJaRes.data.data.supplierId, supB.data.id);

    // 3. Multiple materials belonging to different suppliers must be rejected
    const mismatchRes = await h.req('/api/pre-orders', {
      method: 'POST',
      token: adm.token,
      body: {
        customerId: 1,
        tanggalRO: '2026-11-15',
        tanggalMulaiKontrak: '2026-11-15',
        jenisRO: 'MATERIAL SAJA',
        bentukMuatan: 'CURAH',
        jenisWajibPajak: 'PKP',
        items: [
          { id: 'item-a', materialId: matA.data.id, nama: 'Batu Split Alpha', kuantitas: 10, hargaBeli: 100000, hargaJual: 150000 },
          { id: 'item-b', materialId: matB.data.id, nama: 'Pasir Beta', kuantitas: 15, hargaBeli: 90000, hargaJual: 130000 },
        ],
      },
    });
    assert.equal(mismatchRes.status, 400);
    assert.match(mismatchRes.data.message, /Supplier yang berbeda/i);
  } finally {
    await h.close();
  }
});

test('GI creation via /api/surat-jalan with tanggalJadwal, waktu HH:mm, manual Customer PO, and date bounds', async () => {
  const h = createTempHarness();
  try {
    const sa = await h.login('superadmin@ptbas.co.id', 'superadmin123');
    const adm = await h.login('admin@ptbas.co.id', 'admin123');
    const today = getWibDate();

    await h.req('/api/master/suppliers/1/materials', {
      method: 'POST',
      token: sa.token,
      body: { items: [{ materialId: 'mat-8', hargaBeliDefault: 50000 }], replaceFull: false },
    });

    const roRes = await h.req('/api/pre-orders', {
      method: 'POST',
      token: adm.token,
      body: {
        customerId: 1,
        supplierId: 1,
        tanggalRO: '2026-11-10',
        tanggalMulaiKontrak: '2026-11-10',
        jenisRO: 'MATERIAL SAJA',
        bentukMuatan: 'CURAH',
        jenisWajibPajak: 'PKP',
        items: [{ materialId: 'mat-8', kuantitas: 50, hargaBeli: 50000, hargaJual: 70000 }],
      },
    });
    assert.equal(roRes.status, 201);
    const roId = roRes.data.data.id;
    await h.req(`/api/pre-orders/${roId}/approve`, { method: 'PATCH', token: sa.token });

    // 1. Before contract start date -> 400
    const beforeRes = await h.req('/api/surat-jalan', {
      method: 'POST',
      token: adm.token,
      body: {
        preOrderId: roId,
        materialId: 'mat-8',
        tanggalJadwal: '2026-11-09',
        waktu: '08:30',
        nopol: 'W 9821 UB',
        panjangCm: 650,
        lebarCm: 250,
        tinggiCm: 200,
      },
    });
    assert.equal(beforeRes.status, 400);

    // 2. Future date -> 400
    const futureRes = await h.req('/api/surat-jalan', {
      method: 'POST',
      token: adm.token,
      body: {
        preOrderId: roId,
        materialId: 'mat-8',
        tanggalJadwal: '2099-12-31',
        waktu: '08:30',
        nopol: 'W 9821 UB',
        panjangCm: 650,
        lebarCm: 250,
        tinggiCm: 200,
      },
    });
    assert.equal(futureRes.status, 400);

    // 3. Valid frontend-style payload (tanggalJadwal + waktu '08:30' + manual poNumber) -> 201
    const okGiRes = await h.req('/api/surat-jalan', {
      method: 'POST',
      token: adm.token,
      body: {
        preOrderId: roId,
        materialId: 'mat-8',
        poNumber: 'PO-CUST-MANUAL-001',
        tanggalJadwal: today,
        waktu: '08:30',
        nopol: 'W 9821 UB',
        panjangCm: 650,
        lebarCm: 250,
        tinggiCm: 200,
      },
    });
    assert.equal(okGiRes.status, 201, `Expected 201 but got ${okGiRes.status}: ${JSON.stringify(okGiRes.data)}`);
    assert.equal(okGiRes.data.data.tanggalGi, today);
    assert.equal(okGiRes.data.data.nomorPoCustomer, 'PO-CUST-MANUAL-001');

    // 4. Verify GET /api/jurnal-gi includes nomorPoCustomer in suratJalanDetails
    const jurnalRes = await h.req('/api/jurnal-gi', { token: adm.token });
    assert.equal(jurnalRes.status, 200);
    const matchingJurnal = jurnalRes.data.find((j) => j.roId === roId);
    assert.ok(matchingJurnal);
    assert.equal(matchingJurnal.suratJalanDetails[0].nomorPoCustomer, 'PO-CUST-MANUAL-001');

    // 5. Verify duplicate nomorPoCustomer is rejected by UNIQUE constraint
    const dupRoRes = await h.req('/api/pre-orders', {
      method: 'POST',
      token: adm.token,
      body: {
        customerId: 1,
        supplierId: 1,
        tanggalRO: '2026-11-10',
        tanggalMulaiKontrak: '2026-11-10',
        nomorPoCustomer: 'PO-CUST-MANUAL-001',
        jenisRO: 'MATERIAL SAJA',
        bentukMuatan: 'CURAH',
        jenisWajibPajak: 'PKP',
        items: [{ materialId: 'mat-8', kuantitas: 10, hargaBeli: 50000, hargaJual: 70000 }],
      },
    });
    assert.equal(dupRoRes.status, 409);
    assert.match(dupRoRes.data.message, /Nomor PO Customer sudah digunakan/i);
  } finally {
    await h.close();
  }
});

test('Superadmin cascade delete of SELESAI RO, Jurnal material mapping, and manual Nota update', async () => {
  const h = createTempHarness();
  try {
    const sa = await h.login('superadmin@ptbas.co.id', 'superadmin123');
    const adm = await h.login('admin@ptbas.co.id', 'admin123');
    const today = getWibDate();

    await h.req('/api/master/suppliers/1/materials', {
      method: 'POST',
      token: sa.token,
      body: { items: [{ materialId: 'mat-8', hargaBeliDefault: 50000 }], replaceFull: false },
    });

    // 1. Create & Approve RO (target 32.5 m3 = 1 GI of 650x250x200)
    const roRes = await h.req('/api/pre-orders', {
      method: 'POST',
      token: adm.token,
      body: {
        customerId: 1,
        supplierId: 1,
        tanggalRO: '2026-11-10',
        tanggalMulaiKontrak: '2026-11-10',
        jenisRO: 'MATERIAL SAJA',
        bentukMuatan: 'CURAH',
        jenisWajibPajak: 'PKP',
        items: [{ materialId: 'mat-8', kuantitas: 32.5, hargaBeli: 50000, hargaJual: 70000 }],
      },
    });
    assert.equal(roRes.status, 201);
    const roId = roRes.data.data.id;
    await h.req(`/api/pre-orders/${roId}/approve`, { method: 'PATCH', token: sa.token });

    // 2. Create GI without nomorNota, then update nomorNota manually
    const giRes = await h.req('/api/surat-jalan', {
      method: 'POST',
      token: adm.token,
      body: {
        preOrderId: roId,
        materialId: 'mat-8',
        tanggalJadwal: today,
        waktu: '09:00',
        nopol: 'W 9821 UB',
        panjangCm: 650,
        lebarCm: 250,
        tinggiCm: 200,
      },
    });
    assert.equal(giRes.status, 201);
    const giId = giRes.data.data.id;
    const jurnalId = giRes.data.data.jurnalId;

    const notaRes = await h.req(`/api/surat-jalan/${giId}/nota`, {
      method: 'PATCH',
      token: adm.token,
      body: { nomorNota: 'NOTA-MANUAL-001' },
    });
    assert.equal(notaRes.status, 200);
    assert.equal(notaRes.data.data.nomorNota, 'NOTA-MANUAL-001');

    // 3. Lock jurnal -> RO automatically becomes SELESAI
    const lockRes = await h.req(`/api/jurnal-gi/${jurnalId}/lock`, { method: 'PUT', token: adm.token });
    assert.equal(lockRes.status, 200);
    const roRow = h.db.prepare('SELECT status FROM ro WHERE id = ?').get(roId);
    assert.equal(roRow.status, 'SELESAI');

    // 4. Verify GET /api/jurnal-gi & /api/surat-jalan return material and do NOT fall back to nomorRO for poNumber
    const sjListRes = await h.req('/api/surat-jalan', { token: adm.token });
    assert.equal(sjListRes.status, 200);
    const sjItem = sjListRes.data.find((s) => s.id === giId);
    assert.ok(sjItem);
    assert.equal(sjItem.poNumber, null);

    const jListRes = await h.req('/api/jurnal-gi', { token: adm.token });
    assert.equal(jListRes.status, 200);
    const jItem = jListRes.data.find((j) => j.id === jurnalId);
    assert.ok(jItem);
    assert.equal(jItem.poNumber, null);
    assert.equal(jItem.suratJalanDetails[0].poNumber, null);
    assert.equal(jItem.material, 'SIRTU');
    assert.equal(jItem.suratJalanDetails[0].material, 'SIRTU');
    assert.equal(jItem.suratJalanDetails[0].nomorNota, 'NOTA-MANUAL-001');

    // 5. Update nomorNota even after GI is RESMI & Jurnal is LOCKED
    const notaRes2 = await h.req(`/api/surat-jalan/${giId}/nota`, {
      method: 'PATCH',
      token: sa.token,
      body: { nomorNota: 'NOTA-MANUAL-002' },
    });
    assert.equal(notaRes2.status, 200);
    assert.equal(notaRes2.data.data.nomorNota, 'NOTA-MANUAL-002');

    // 6. Non-superadmin cannot delete RO
    const admDelRes = await h.req(`/api/pre-orders/${roId}`, { method: 'DELETE', token: adm.token });
    assert.equal(admDelRes.status, 403);

    // 7. Superadmin can cascade-delete SELESAI RO
    const saDelRes = await h.req(`/api/pre-orders/${roId}`, { method: 'DELETE', token: sa.token });
    assert.equal(saDelRes.status, 200, `Expected 200 but got ${saDelRes.status}: ${JSON.stringify(saDelRes.data)}`);
    assert.equal(h.db.prepare('SELECT COUNT(*) AS c FROM ro WHERE id = ?').get(roId).c, 0);
    assert.equal(h.db.prepare('SELECT COUNT(*) AS c FROM jurnal WHERE roId = ?').get(roId).c, 0);
    assert.equal(h.db.prepare('SELECT COUNT(*) AS c FROM surat_jalan WHERE roId = ?').get(roId).c, 0);

    // 8. Verify trg_no_delete_ro is still active after cascade delete
    const trgRow = h.db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_no_delete_ro'").get();
    assert.ok(trgRow, 'trg_no_delete_ro should be restored');
  } finally {
    await h.close();
  }
});

test('Journal lock/unlock DB recording workflow: OPEN GIs stay out of jurnal_material until locked, and re-lock records new GIs', async () => {
  const h = createTempHarness();
  try {
    const sa = await h.login('superadmin@ptbas.co.id', 'superadmin123');
    const adm = await h.login('admin@ptbas.co.id', 'admin123');
    const today = getWibDate();

    await h.req('/api/master/suppliers/1/materials', {
      method: 'POST',
      token: sa.token,
      body: { items: [{ materialId: 'mat-8', hargaBeliDefault: 50000 }], replaceFull: false },
    });

    const roRes = await h.req('/api/pre-orders', {
      method: 'POST',
      token: adm.token,
      body: {
        customerId: 1,
        supplierId: 1,
        tanggalRO: '2026-11-10',
        tanggalMulaiKontrak: '2026-11-10',
        jenisRO: 'MATERIAL SAJA',
        bentukMuatan: 'CURAH',
        jenisWajibPajak: 'PKP',
        items: [{ materialId: 'mat-8', kuantitas: 100, hargaBeli: 50000, hargaJual: 70000 }],
      },
    });
    assert.equal(roRes.status, 201);
    const roId = roRes.data.data.id;
    await h.req(`/api/pre-orders/${roId}/approve`, { method: 'PATCH', token: sa.token });

    // 1. Create GI 1 while Journal is OPEN -> not yet in jurnal_material
    const gi1Res = await h.req('/api/surat-jalan', {
      method: 'POST',
      token: adm.token,
      body: {
        preOrderId: roId,
        materialId: 'mat-8',
        tanggalJadwal: today,
        waktu: '08:00',
        nopol: 'W 9821 UB',
        panjangCm: 650,
        lebarCm: 250,
        tinggiCm: 200,
      },
    });
    assert.equal(gi1Res.status, 201);
    const jurnalId = gi1Res.data.data.jurnalId;
    assert.equal(gi1Res.data.data.status, 'SEMENTARA');
    assert.equal(h.db.prepare('SELECT COUNT(*) AS c FROM jurnal_material WHERE jurnalId = ?').get(jurnalId).c, 0);
    const jOpen1 = h.db.prepare('SELECT giRecap FROM jurnal WHERE id = ?').get(jurnalId);
    assert.equal(jOpen1.giRecap, null);

    // 2. Lock Journal -> GI 1 promoted to RESMI and its ID recorded in jurnal.giRecap
    const lock1 = await h.req(`/api/jurnal-gi/${jurnalId}/lock`, { method: 'PUT', token: adm.token });
    assert.equal(lock1.status, 200);
    const jm1 = h.db.prepare('SELECT jumlahSj, volumeX100 FROM jurnal_material WHERE jurnalId = ?').get(jurnalId);
    assert.equal(jm1.jumlahSj, 1);
    assert.equal(jm1.volumeX100, 3250);
    const jLocked1 = h.db.prepare('SELECT giRecap FROM jurnal WHERE id = ?').get(jurnalId);
    assert.deepEqual(JSON.parse(jLocked1.giRecap), [gi1Res.data.data.id]);

    // 3. Admin unlocks Journal with reason -> Journal becomes OPEN and clears giRecap in jurnal
    const unlockRes = await h.req(`/api/jurnal-gi/${jurnalId}/unlock`, {
      method: 'PUT',
      token: adm.token,
      body: { reason: 'Ada GI susulan yang terlewat' },
    });
    assert.equal(unlockRes.status, 200);
    const jUnlocked = h.db.prepare('SELECT statusLock, giRecap FROM jurnal WHERE id = ?').get(jurnalId);
    assert.equal(jUnlocked.statusLock, 'OPEN');
    assert.equal(jUnlocked.giRecap, null);

    // 4. Add GI 2 while unlocked -> GI 2 is SEMENTARA and jurnal.giRecap remains NULL while OPEN
    const gi2Res = await h.req('/api/surat-jalan', {
      method: 'POST',
      token: adm.token,
      body: {
        preOrderId: roId,
        materialId: 'mat-8',
        tanggalJadwal: today,
        waktu: '09:00',
        nopol: 'W 9821 UB',
        panjangCm: 650,
        lebarCm: 250,
        tinggiCm: 200,
      },
    });
    assert.equal(gi2Res.status, 201);
    assert.equal(gi2Res.data.data.status, 'SEMENTARA');
    const jStillOpen = h.db.prepare('SELECT giRecap FROM jurnal WHERE id = ?').get(jurnalId);
    assert.equal(jStillOpen.giRecap, null);

    // 5. Re-lock Journal -> GI 2 becomes RESMI and jurnal.giRecap records both GI IDs
    const lock2 = await h.req(`/api/jurnal-gi/${jurnalId}/lock`, { method: 'PUT', token: adm.token });
    assert.equal(lock2.status, 200);
    const jm2 = h.db.prepare('SELECT jumlahSj, volumeX100 FROM jurnal_material WHERE jurnalId = ?').get(jurnalId);
    assert.equal(jm2.jumlahSj, 2);
    assert.equal(jm2.volumeX100, 6500);
    const jLocked2 = h.db.prepare('SELECT giRecap FROM jurnal WHERE id = ?').get(jurnalId);
    assert.deepEqual(JSON.parse(jLocked2.giRecap), [gi1Res.data.data.id, gi2Res.data.data.id]);
  } finally {
    await h.close();
  }
});

test('Multi-BKK per RO: split LOCKED Journals across two separate Cash-Out (BKK) records', async () => {
  const h = createTempHarness();
  try {
    const sa = await h.login('superadmin@ptbas.co.id', 'superadmin123');
    const adm = await h.login('admin@ptbas.co.id', 'admin123');

    await h.req('/api/master/suppliers/1/materials', {
      method: 'POST',
      token: sa.token,
      body: { items: [{ materialId: 'mat-8', hargaBeliDefault: 50000 }], replaceFull: false },
    });

    const roRes = await h.req('/api/pre-orders', {
      method: 'POST',
      token: adm.token,
      body: {
        customerId: 1,
        supplierId: 1,
        tanggalRO: '2026-11-20',
        tanggalMulaiKontrak: '2026-11-20',
        nomorPoCustomer: 'PO-MULTI-BKK-01',
        jenisRO: 'MATERIAL SAJA',
        bentukMuatan: 'CURAH',
        jenisWajibPajak: 'PKP',
        items: [{ materialId: 'mat-8', kuantitas: 200, hargaBeli: 50000, hargaJual: 70000 }],
      },
    });
    assert.equal(roRes.status, 201);
    const roId = roRes.data.data.id;
    await h.req(`/api/pre-orders/${roId}/approve`, { method: 'PATCH', token: sa.token });

    const dates = ['2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25'];
    const jurnalIds = [];
    for (const dt of dates) {
      const giRes = await h.req('/api/surat-jalan', {
        method: 'POST',
        token: adm.token,
        body: {
          preOrderId: roId,
          materialId: 'mat-8',
          tanggalJadwal: dt,
          waktu: '08:00',
          nopol: 'W 9821 UB',
          panjangCm: 650,
          lebarCm: 250,
          tinggiCm: 200,
        },
      });
      assert.equal(giRes.status, 201);
      const jId = giRes.data.data.jurnalId;
      jurnalIds.push(jId);
      const lockRes = await h.req(`/api/jurnal-gi/${jId}/lock`, { method: 'PUT', token: adm.token });
      assert.equal(lockRes.status, 200);
    }

    // Check available-orders returns all 4 LOCKED journals with customerId, poNumber, tanggalJurnal
    const avail1 = await h.req('/api/bkk/available-orders', { token: adm.token });
    assert.equal(avail1.status, 200);
    const roAvail1 = avail1.data.data.filter((o) => o.preOrderId === roId);
    assert.equal(roAvail1.length, 4);
    assert.equal(roAvail1[0].customerId, 1);
    assert.equal(roAvail1[0].poNumber, 'PO-MULTI-BKK-01');
    assert.ok(roAvail1[0].tanggalJurnal);

    // Create BKK #1 for first 2 journals (22nd & 23rd) -> auto-generates 1 corresponding Invoice
    const bkk1 = await h.req('/api/bkk', {
      method: 'POST',
      token: adm.token,
      body: {
        roId,
        jurnalIds: [jurnalIds[0], jurnalIds[1]],
        tanggal: '2026-11-26',
      },
    });
    assert.equal(bkk1.status, 201);
    assert.equal(bkk1.data.bkk.journals.length, 2);
    assert.equal(bkk1.data.bkk.journals[0].gis.length, 1);
    assert.ok(bkk1.data.invoice?.id, 'BKK creation should auto-generate 1 corresponding Invoice');
    assert.equal(bkk1.data.data.status, 'PENDING');
    assert.equal(bkk1.data.invoice.status, 'pending');
    assert.equal(bkk1.data.invoice.statusBayar, 'BELUM_DIBAYAR');

    // Complete sequential Finance & Journal uploads + Bookkeeping Stage 1 & 2 -> auto-Paid BKK #1, then approve Invoice #1 separately
    await h.req(`/api/bkk/${bkk1.data.data.id}/upload-finance`, { method: 'POST', token: adm.token });
    await h.req(`/api/bkk/${bkk1.data.data.id}/upload-journal`, { method: 'POST', token: adm.token });
    await h.req(`/api/bkk/${bkk1.data.data.id}/bookkeeping`, { method: 'PATCH', token: adm.token, body: { stage: 1, tanggalPembukuanTahap1: '2026-11-20' } });
    const appBkk1 = await h.req(`/api/bkk/${bkk1.data.data.id}/bookkeeping`, { method: 'PATCH', token: adm.token, body: { stage: 2, tanggalPembukuanTahap2: '2026-11-20' } });
    assert.equal(appBkk1.status, 200);
    assert.equal(appBkk1.data.data.status, 'APPROVED');
    assert.ok(appBkk1.data.data.tanggalLunas);

    await h.req(`/api/invoices/${bkk1.data.invoice.id}/documents`, {
      method: 'POST',
      token: adm.token,
      body: { fileBase64: 'data:application/pdf;base64,JVBERi0xLjQK', fileName: 'inv1-signed.pdf', originalName: 'inv1-signed.pdf', fileType: 'application/pdf' },
    });
    const appInv1 = await h.req(`/api/invoice/${bkk1.data.invoice.id}/approve`, { method: 'POST', token: sa.token });
    assert.equal(appInv1.status, 200);
    assert.equal(appInv1.data.data.status, 'APPROVED');
    assert.equal(appInv1.data.data.statusBayar, 'LUNAS');

    const unlockAfterPaid = await h.req(`/api/jurnal-gi/${jurnalIds[0]}/unlock`, {
      method: 'PUT',
      token: sa.token,
      body: { reason: 'Missed GI' },
    });
    assert.equal(unlockAfterPaid.status, 409);

    // Remaining 2 journals (24th & 25th) must STILL be available for the same RO
    const avail2 = await h.req('/api/bkk/available-orders', { token: adm.token });
    const roAvail2 = avail2.data.data.filter((o) => o.preOrderId === roId);
    assert.equal(roAvail2.length, 2);
    assert.deepEqual(roAvail2.map((o) => o.jurnalId).sort((a, b) => a - b), [jurnalIds[2], jurnalIds[3]].sort((a, b) => a - b));

    // Create BKK #2 for remaining 2 journals (24th & 25th)
    const bkk2 = await h.req('/api/bkk', {
      method: 'POST',
      token: adm.token,
      body: {
        roId,
        jurnalIds: [jurnalIds[2], jurnalIds[3]],
        tanggal: '2026-11-27',
      },
    });
    assert.equal(bkk2.status, 201);

    // Now 0 journals remain available for this RO
    const avail3 = await h.req('/api/bkk/available-orders', { token: adm.token });
    const roAvail3 = avail3.data.data.filter((o) => o.preOrderId === roId);
    assert.equal(roAvail3.length, 0);
  } finally {
    await h.close();
  }
});

test('Allow GIs after RO target volume is fulfilled (SELESAI RO) and calculate BKK & Invoice from final GI volume', async () => {
  const h = createTempHarness();
  try {
    const sa = await h.login('superadmin@ptbas.co.id', 'superadmin123');
    const adm = await h.login('admin@ptbas.co.id', 'admin123');

    await h.req('/api/master/suppliers/1/materials', {
      method: 'POST',
      token: sa.token,
      body: { items: [{ materialId: 'mat-8', hargaBeliDefault: 50000 }], replaceFull: false },
    });

    // Target volume = 32.5 m3
    const roRes = await h.req('/api/pre-orders', {
      method: 'POST',
      token: adm.token,
      body: {
        customerId: 1,
        supplierId: 1,
        tanggalRO: '2026-11-10',
        tanggalMulaiKontrak: '2026-11-10',
        jenisRO: 'MATERIAL SAJA',
        bentukMuatan: 'CURAH',
        jenisWajibPajak: 'PKP',
        items: [{ materialId: 'mat-8', kuantitas: 32.5, hargaBeli: 50000, hargaJual: 70000 }],
      },
    });
    const roId = roRes.data.data.id;
    await h.req(`/api/pre-orders/${roId}/approve`, { method: 'PATCH', token: sa.token });

    // GI 1 fulfills 100% of target (32.5 m3) and locks -> RO becomes SELESAI
    const gi1 = await h.req('/api/surat-jalan', {
      method: 'POST',
      token: adm.token,
      body: {
        preOrderId: roId,
        materialId: 'mat-8',
        tanggalJadwal: '2026-11-11',
        waktu: '08:00',
        nopol: 'W 9821 UB',
        panjangCm: 650,
        lebarCm: 250,
        tinggiCm: 200,
      },
    });
    assert.equal(gi1.status, 201);
    await h.req(`/api/jurnal-gi/${gi1.data.data.jurnalId}/lock`, { method: 'PUT', token: adm.token });
    assert.equal(h.db.prepare('SELECT status FROM ro WHERE id = ?').get(roId).status, 'SELESAI');

    // Customer requests additional 32.5 m3 -> GI 2 allowed even on SELESAI RO!
    const gi2 = await h.req('/api/surat-jalan', {
      method: 'POST',
      token: adm.token,
      body: {
        preOrderId: roId,
        materialId: 'mat-8',
        tanggalJadwal: '2026-11-12',
        waktu: '08:00',
        nopol: 'W 9821 UB',
        panjangCm: 650,
        lebarCm: 250,
        tinggiCm: 200,
      },
    });
    assert.equal(gi2.status, 201);
    assert.equal(gi2.data.data.isCrossing, true);
    await h.req(`/api/jurnal-gi/${gi2.data.data.jurnalId}/lock`, { method: 'PUT', token: adm.token });

    // BKK + auto-generated Invoice for both Journals (total 65.0 m3, NOT capped at 32.5 m3)
    const bkkRes = await h.req('/api/bkk', {
      method: 'POST',
      token: adm.token,
      body: {
        roId,
        jurnalIds: [gi1.data.data.jurnalId, gi2.data.data.jurnalId],
        tanggal: '2026-11-13',
        subDetail: 'Pembayaran material tambahan 65 m3',
      },
    });
    assert.equal(bkkRes.status, 201);
    assert.equal(bkkRes.data.bkk.volume, 65);
    assert.equal(bkkRes.data.bkk.amount, 3250000); // 65 * 50,000
    assert.equal(bkkRes.data.bkk.subDetail, 'Pembayaran material tambahan 65 m3');
    assert.equal(bkkRes.data.invoice.totalDpp, 4550000); // 65 * 70,000
  } finally {
    await h.close();
  }
});

test('Expiry tier classification (H-7, H-3, H-1, H-0, EXPIRED) & RO TOP due date resolver', () => {
  assert.equal(classifyExpiryTier('2026-12-09', '2026-12-10').tier, 'EXPIRED');
  assert.equal(classifyExpiryTier('2026-12-10', '2026-12-10').tier, 'H-0');
  assert.equal(classifyExpiryTier('2026-12-11', '2026-12-10').tier, 'H-1');
  assert.equal(classifyExpiryTier('2026-12-13', '2026-12-10').tier, 'H-3');
  assert.equal(classifyExpiryTier('2026-12-17', '2026-12-10').tier, 'H-7');
  assert.equal(classifyExpiryTier('2026-12-25', '2026-12-10').tier, 'SCHEDULED');

  // Explicit YYYY-MM-DD TOP & relative "30 Hari" fallback
  assert.equal(resolveRoDueDate('2026-12-20', '2026-12-01'), '2026-12-20');
  assert.equal(resolveRoDueDate('30 Hari', '2026-11-01'), '2026-12-01');
});

test('Per-user Notifications (Admin & Multi-SuperAdmin) + Activity & Expiry Calendar scoping without DB notifications table', async () => {
  const h = createTempHarness();
  try {
    const tables = h.db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = 'notifications'")
      .all();
    assert.equal(tables.length, 0, 'notifications DB table must NOT exist');

    const sa1 = await h.login('superadmin@ptbas.co.id', 'superadmin123');
    const adm1 = await h.login('admin@ptbas.co.id', 'admin123');

    // Create a second SuperAdmin + a second Admin directly in users table to verify multi-user targeting
    const sa2Id = 'usr-sa-2';
    const adm2Id = 'usr-adm-2';
    h.db
      .prepare("INSERT INTO users (id, name, email, password, role, aktif, status) VALUES (?, ?, ?, ?, ?, 1, 'APPROVED')")
      .run(sa2Id, 'Super Admin Dua', 'sa2@ptbas.co.id', 'hash', 'SUPERADMIN');
    h.db
      .prepare("INSERT INTO users (id, name, email, password, role, aktif, status) VALUES (?, ?, ?, ?, ?, 1, 'APPROVED')")
      .run(adm2Id, 'Admin Dua', 'adm2@ptbas.co.id', 'hash', 'ADMIN');

    await h.req('/api/master/suppliers/1/materials', {
      method: 'POST',
      token: sa1.token,
      body: { items: [{ materialId: 'mat-8', hargaBeliDefault: 50000 }], replaceFull: false },
    });

    const todayWib = getWibDate();
    const addDays = (ymd, delta) => {
      const [y, m, d] = ymd.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d + delta));
      return dt.toISOString().slice(0, 10);
    };

    // 1. Admin 1 creates RO expiring in H-3 (pending approval first, then approved), and RO2 left pending approval
    const ro1Res = await h.req('/api/pre-orders', {
      method: 'POST',
      token: adm1.token,
      body: {
        customerId: 1,
        supplierId: 1,
        tanggalRO: todayWib,
        tanggalMulaiKontrak: todayWib,
        top: addDays(todayWib, 3),
        jenisRO: 'MATERIAL SAJA',
        bentukMuatan: 'CURAH',
        jenisWajibPajak: 'PKP',
        items: [{ materialId: 'mat-8', kuantitas: 20, hargaBeli: 50000, hargaJual: 70000 }],
      },
    });
    assert.equal(ro1Res.status, 201);
    const ro1Id = ro1Res.data.data.id;

    // Approve RO1 so Admin 1 gets approval update + H-3 deadline
    await h.req(`/api/pre-orders/${ro1Id}/approve`, { method: 'PATCH', token: sa1.token });

    // Admin 2 has a separate pending RO seeded directly (owned by adm2Id)
    const ro2Res = await h.req('/api/pre-orders', {
      method: 'POST',
      token: adm1.token,
      body: {
        customerId: 1,
        supplierId: 1,
        tanggalRO: todayWib,
        tanggalMulaiKontrak: todayWib,
        top: addDays(todayWib, 1),
        jenisRO: 'MATERIAL SAJA',
        bentukMuatan: 'CURAH',
        jenisWajibPajak: 'PKP',
        items: [{ materialId: 'mat-8', kuantitas: 15, hargaBeli: 50000, hargaJual: 70000 }],
      },
    });
    const ro2Id = ro2Res.data.data.id;
    h.db.prepare('UPDATE ro SET createdById = ?, createdBy = ? WHERE id = ?').run(adm2Id, 'Admin Dua', ro2Id);

    // 2. Rejected RO (terminal state) must NOT produce expiry warning
    const ro3Res = await h.req('/api/pre-orders', {
      method: 'POST',
      token: adm1.token,
      body: {
        customerId: 1,
        supplierId: 1,
        tanggalRO: addDays(todayWib, -10),
        tanggalMulaiKontrak: addDays(todayWib, -10),
        top: addDays(todayWib, -2),
        jenisRO: 'MATERIAL SAJA',
        bentukMuatan: 'CURAH',
        jenisWajibPajak: 'PKP',
        items: [{ materialId: 'mat-8', kuantitas: 10, hargaBeli: 50000, hargaJual: 70000 }],
      },
    });
    const ro3Id = ro3Res.data.data.id;
    await h.req(`/api/pre-orders/${ro3Id}/reject`, {
      method: 'PATCH',
      token: sa1.token,
      body: { reason: 'Dokumen dibatalkan' },
    });

    // Check API endpoints directly
    const saNotifsRes = await h.req('/api/notifications', { token: sa1.token });
    assert.equal(saNotifsRes.status, 200);
    assert.equal(saNotifsRes.data.success, true);

    const admNotifsRes = await h.req('/api/notifications', { token: adm1.token });
    assert.equal(admNotifsRes.status, 200);
    assert.equal(admNotifsRes.data.success, true);

    // Second SuperAdmin must independently receive the pending approval queue + H-1 expiry alert for RO2, NOT rejected RO3
    const sa2Notifs = getUserNotifications(h.db, { id: sa2Id, name: 'Super Admin Dua', role: 'SUPERADMIN' }, { todayWib });
    assert.ok(sa2Notifs.some((n) => n.module === 'RO' && String(n.entityId) === String(ro2Id)), 'Second SuperAdmin should receive pending RO notification');
    assert.ok(sa2Notifs.some((n) => n.category === 'EXPIRY' && String(n.entityId) === String(ro2Id) && n.tier === 'H-1'), 'Urgent H-1 deadline appears in Bell');
    assert.ok(!sa2Notifs.some((n) => n.category === 'EXPIRY' && String(n.entityId) === String(ro3Id)), 'Rejected RO must NOT produce expiry warning');

    // Tiered separation: H-3 stays out of Bell Notifications (handled in Calendar + calendarBadge), NOT Admin 2 queue
    const adm1Notifs = admNotifsRes.data.data;
    assert.ok(!adm1Notifs.some((n) => n.category === 'EXPIRY' && String(n.entityId) === String(ro1Id) && n.tier === 'H-3'), 'H-3 should NOT clutter Bell notifications');
    assert.ok(admNotifsRes.data.calendarBadge.totalActiveDeadlines >= 1, 'Calendar badge counts active user deadlines including H-3');
    assert.ok(!adm1Notifs.some((n) => n.category === 'APPROVAL_QUEUE' && String(n.entityId) === String(ro2Id)));

    // Calendar endpoint strictly scoped to the signed-in user (no team toggle)
    const admCalRes = await h.req('/api/calendar?scope=team', { token: adm1.token });
    assert.equal(admCalRes.status, 200);
    assert.equal(admCalRes.data.data.scope, 'mine', 'Calendar must stay scoped strictly to user');
    assert.ok(admCalRes.data.data.deadlines.some((d) => String(d.entityId) === String(ro1Id) && d.tier === 'H-3'));
    assert.ok(!admCalRes.data.data.deadlines.some((d) => String(d.entityId) === String(ro2Id)), 'Admin 1 must NOT see Admin 2 RO deadlines');
    assert.ok(!admCalRes.data.data.deadlines.some((d) => String(d.entityId) === String(ro3Id)), 'Rejected RO excluded from deadlines');

    const saUserCal = getCalendarData(h.db, { id: sa2Id, name: 'Super Admin Dua', role: 'SUPERADMIN' }, { scope: 'team', todayWib });
    assert.equal(saUserCal.scope, 'mine');
    assert.ok(saUserCal.activities.some((a) => String(a.entityId) === String(ro2Id)), 'SuperAdmin sees pending approvals awaiting action');
    assert.ok(!saUserCal.activities.some((a) => a.id === `ACT:RO_CREATE:${ro1Id}`), 'SuperAdmin does NOT see unrelated Admin 1 historical RO creation');
  } finally {
    await h.close();
  }
});

test('Calendar GI creation, Jurnal LOCK detail entry, and Jurnal UNLOCK detail removal', async () => {
  const h = createTempHarness();
  try {
    const sa = await h.login('superadmin@ptbas.co.id', 'superadmin123');
    const adm = await h.login('admin@ptbas.co.id', 'admin123');

    await h.req('/api/master/suppliers/1/materials', {
      method: 'POST',
      token: sa.token,
      body: { items: [{ materialId: 'mat-8', hargaBeliDefault: 50000 }], replaceFull: false },
    });

    const todayWib = getWibDate();
    const roRes = await h.req('/api/pre-orders', {
      method: 'POST',
      token: adm.token,
      body: {
        customerId: 1,
        supplierId: 1,
        tanggalRO: todayWib,
        tanggalMulaiKontrak: todayWib,
        top: todayWib,
        jenisRO: 'MATERIAL SAJA',
        bentukMuatan: 'CURAH',
        jenisWajibPajak: 'PKP',
        items: [{ materialId: 'mat-8', kuantitas: 50, hargaBeli: 50000, hargaJual: 70000 }],
      },
    });
    assert.equal(roRes.status, 201);
    const roId = roRes.data.data.id;
    await h.req(`/api/pre-orders/${roId}/approve`, { method: 'PATCH', token: sa.token });

    // 1. Create Surat Jalan (GI) -> GI creation immediately appears in calendar, locked journal summary does NOT yet exist
    const giRes = await h.req('/api/surat-jalan', {
      method: 'POST',
      token: adm.token,
      body: {
        preOrderId: roId,
        materialId: 'mat-8',
        tanggalJadwal: todayWib,
        waktu: '08:00',
        nopol: 'L 7711 BAS',
        panjangCm: 650,
        lebarCm: 250,
        tinggiCm: 200,
      },
    });
    assert.equal(giRes.status, 201);
    const giId = giRes.data.data.id;
    const jurnalId = giRes.data.data.jurnalId;

    const calAfterGi = await h.req('/api/calendar', { token: adm.token });
    assert.equal(calAfterGi.status, 200);
    const giEntryOpen = calAfterGi.data.data.activities.find((a) => a.id === `ACT:GI_CREATE:${giId}`);
    assert.ok(giEntryOpen, 'GI creation must appear on calendar right after creation');
    assert.equal(giEntryOpen.date, todayWib);
    assert.match(giEntryOpen.titleId, /Pembuatan Surat Jalan/);
    assert.ok(
      !calAfterGi.data.data.activities.some((a) => a.id === `ACT:JURNAL_LOCKED:${jurnalId}`),
      'Locked Jurnal details must NOT appear while Jurnal is OPEN'
    );

    // 2. Lock Jurnal -> Locked Jurnal/GI summary details enter calendar
    const lockRes = await h.req(`/api/jurnal-gi/${jurnalId}/lock`, { method: 'PUT', token: adm.token });
    assert.equal(lockRes.status, 200);

    const calAfterLock = await h.req('/api/calendar', { token: adm.token });
    const jurnalLockedEntry = calAfterLock.data.data.activities.find((a) => a.id === `ACT:JURNAL_LOCKED:${jurnalId}`);
    const giEntryLocked = calAfterLock.data.data.activities.find((a) => a.id === `ACT:GI_CREATE:${giId}`);
    assert.ok(jurnalLockedEntry, 'Locked Jurnal/Surat Jalan details must enter calendar after lock');
    assert.match(jurnalLockedEntry.descId, /32\.5 m³/);
    assert.match(giEntryLocked.titleId, /Surat Jalan Terkunci/);

    // 3. Unlock Jurnal -> Locked Jurnal/GI summary details are REMOVED from calendar, GI reverts to open creation status
    const unlockRes = await h.req(`/api/jurnal-gi/${jurnalId}/unlock`, {
      method: 'PUT',
      token: sa.token,
      body: { reason: 'Revisi volume muatan lapangan' },
    });
    assert.equal(unlockRes.status, 200);

    const calAfterUnlock = await h.req('/api/calendar', { token: adm.token });
    assert.ok(
      !calAfterUnlock.data.data.activities.some((a) => a.id === `ACT:JURNAL_LOCKED:${jurnalId}`),
      'Locked Jurnal details must be removed from calendar when unlocked'
    );
    const giEntryAfterUnlock = calAfterUnlock.data.data.activities.find((a) => a.id === `ACT:GI_CREATE:${giId}`);
    assert.ok(giEntryAfterUnlock, 'GI creation entry still remains on calendar');
    assert.match(giEntryAfterUnlock.titleId, /Pembuatan Surat Jalan/);

    // 4. Verify Admin & SuperAdmin Bell Notifications cover all user-related workflow & audit events (GI, Jurnal lock/unlock, Account)
    const admNotifs = await h.req('/api/notifications', { token: adm.token });
    assert.equal(admNotifs.status, 200);
    assert.ok(
      admNotifs.data.data.some((n) => n.module === 'GI' && String(n.entityId) === String(giId)),
      'Admin should receive GI creation notification for their GI'
    );
    assert.ok(
      admNotifs.data.data.some((n) => n.module === 'JURNAL' && String(n.entityId) === String(jurnalId) && /Dibuka Kuncinya/.test(n.titleId)),
      'Admin should receive Journal unlock notification on their RO/GI'
    );
    assert.ok(
      admNotifs.data.data.some((n) => n.module === 'USER' && n.category === 'ACCOUNT'),
      'User should receive their own account verified notification'
    );

    const saNotifs = await h.req('/api/notifications', { token: sa.token });
    assert.equal(saNotifs.status, 200);
    assert.ok(
      saNotifs.data.data.some((n) => n.module === 'GI' && String(n.entityId) === String(giId)),
      'SuperAdmin should receive GI activity oversight notification'
    );

    // 5. Verify newest notification is strictly sorted FIRST at index 0 even when EXPIRED alerts exist
    const topNotif = saNotifs.data.data[0];
    assert.ok(topNotif, 'Expected top notification');
    assert.notEqual(topNotif.category, 'EXPIRY', 'Newest timed notification must appear above midnight EXPIRED alerts');
  } finally {
    await h.close();
  }
});

test('BKK DITARIK excluded from GET /api/bkk by default & Super Admin hard-deletes PENDING/DITOLAK/DITARIK only', async () => {
  const h = createTempHarness();
  try {
    const sa = await h.login('superadmin@ptbas.co.id', 'superadmin123');
    const adm = await h.login('admin@ptbas.co.id', 'admin123');

    await h.req('/api/master/suppliers/1/materials', {
      method: 'POST',
      token: sa.token,
      body: { items: [{ materialId: 'mat-8', hargaBeliDefault: 50000 }], replaceFull: false },
    });

    const roRes = await h.req('/api/pre-orders', {
      method: 'POST',
      token: adm.token,
      body: {
        customerId: 1,
        supplierId: 1,
        tanggalRO: '2026-11-10',
        tanggalMulaiKontrak: '2026-11-10',
        jenisRO: 'MATERIAL SAJA',
        bentukMuatan: 'CURAH',
        jenisWajibPajak: 'PKP',
        items: [{ materialId: 'mat-8', kuantitas: 100, hargaBeli: 50000, hargaJual: 70000 }],
      },
    });
    assert.equal(roRes.status, 201);
    const roId = roRes.data.data.id;
    await h.req(`/api/pre-orders/${roId}/approve`, { method: 'PATCH', token: sa.token });

    const giRes = await h.req('/api/surat-jalan', {
      method: 'POST',
      token: adm.token,
      body: {
        preOrderId: roId,
        materialId: 'mat-8',
        tanggalJadwal: '2026-11-12',
        waktu: '08:00',
        nopol: 'W 9821 UB',
        panjangCm: 650,
        lebarCm: 250,
        tinggiCm: 200,
      },
    });
    assert.equal(giRes.status, 201);
    const jurnalId = giRes.data.data.jurnalId;
    await h.req(`/api/jurnal-gi/${jurnalId}/lock`, { method: 'PUT', token: adm.token });

    // 1. Create PENDING BKK -> withdraw -> DITARIK stays in DB, excluded from GET /api/bkk
    const bkk1Res = await h.req('/api/bkk', {
      method: 'POST',
      token: adm.token,
      body: { roId, jurnalIds: [jurnalId], tanggal: '2026-11-12' },
    });
    assert.equal(bkk1Res.status, 201);
    const bkk1Id = bkk1Res.data.id;

    const wdRes = await h.req(`/api/bkk/${bkk1Id}/withdraw`, {
      method: 'POST',
      token: adm.token,
      body: { reason: 'Tarik sebelum approval' },
    });
    assert.equal(wdRes.status, 200);
    assert.equal(wdRes.data.data.status, 'DITARIK');

    const listDefault = await h.req('/api/bkk', { token: adm.token });
    assert.equal(listDefault.status, 200);
    assert.equal(listDefault.data.some((b) => b.id === bkk1Id), false, 'DITARIK must be excluded from GET /api/bkk by default');

    const listWithdrawn = await h.req('/api/bkk?status=DITARIK', { token: adm.token });
    assert.equal(listWithdrawn.status, 200);
    assert.equal(listWithdrawn.data.some((b) => b.id === bkk1Id), true, 'DITARIK must still exist when explicitly queried');

    // Non-superadmin cannot hard-delete
    const admDel = await h.req(`/api/bkk/${bkk1Id}`, { method: 'DELETE', token: adm.token });
    assert.equal(admDel.status, 403);

    // Superadmin can hard-delete DITARIK BKK
    const saDelWithdrawn = await h.req(`/api/bkk/${bkk1Id}`, { method: 'DELETE', token: sa.token });
    assert.equal(saDelWithdrawn.status, 200);
    assert.equal(h.db.prepare('SELECT id FROM bkk WHERE id = ?').get(bkk1Id), undefined);

    // 2. Create PENDING BKK -> auto-generates PENDING Invoice -> Superadmin hard-deletes PENDING BKK -> both BKK & PENDING Invoice deleted
    const bkk2Res = await h.req('/api/bkk', {
      method: 'POST',
      token: adm.token,
      body: { roId, jurnalIds: [jurnalId], tanggal: '2026-11-12' },
    });
    assert.equal(bkk2Res.status, 201);
    const bkk2Id = bkk2Res.data.id;
    assert.ok(bkk2Res.data.invoice?.id, 'Creating BKK must auto-generate an Invoice');
    const inv2Id = bkk2Res.data.invoice.id;

    const saDelPending = await h.req(`/api/bkk/${bkk2Id}`, { method: 'DELETE', token: sa.token });
    assert.equal(saDelPending.status, 200);
    assert.equal(h.db.prepare('SELECT id FROM bkk WHERE id = ?').get(bkk2Id), undefined);
    assert.equal(h.db.prepare('SELECT id FROM invoice WHERE id = ?').get(inv2Id), undefined, 'Linked PENDING Invoice should be deleted with BKK');

    // 3. Re-create BKK on same Jurnal -> MUST auto-generate a new Invoice -> Reject BKK -> hard-delete DITOLAK BKK
    const bkk3Res = await h.req('/api/bkk', {
      method: 'POST',
      token: adm.token,
      body: { roId, jurnalIds: [jurnalId], tanggal: '2026-11-12' },
    });
    assert.equal(bkk3Res.status, 201);
    const bkk3Id = bkk3Res.data.id;
    assert.ok(bkk3Res.data.invoice?.id, 'Re-creating BKK after deletion must auto-generate a fresh Invoice');
    const inv3Id = bkk3Res.data.invoice.id;

    const rejRes = await h.req(`/api/bkk/${bkk3Id}/reject`, {
      method: 'POST',
      token: sa.token,
      body: { reason: 'Nominal salah' },
    });
    assert.equal(rejRes.status, 200);

    const saDelRejected = await h.req(`/api/bkk/${bkk3Id}`, { method: 'DELETE', token: sa.token });
    assert.equal(saDelRejected.status, 200);
    assert.equal(h.db.prepare('SELECT id FROM bkk WHERE id = ?').get(bkk3Id), undefined);
    assert.equal(h.db.prepare('SELECT id FROM invoice WHERE id = ?').get(inv3Id), undefined);

    // 4. Create BKK -> Approve its linked Invoice -> Superadmin is blocked (400) from hard-deleting the PENDING BKK
    // 4. Create BKK -> verify hasSignedDocument is false before upload, 400 on approve without doc, true after upload -> Approve Invoice -> block hard-delete of BKK
    const bkk4Res = await h.req('/api/bkk', {
      method: 'POST',
      token: adm.token,
      body: { roId, jurnalIds: [jurnalId], tanggal: '2026-11-12' },
    });
    assert.equal(bkk4Res.status, 201);
    const bkk4Id = bkk4Res.data.id;
    const inv4Id = bkk4Res.data.invoice.id;
    assert.equal(bkk4Res.data.bkk.hasSignedDocument, false);
    assert.equal(bkk4Res.data.invoice.hasSignedDocument, false);
    assert.equal((await h.req(`/api/bkk/${bkk4Id}/approve`, { method: 'POST', token: sa.token })).status, 400);
    assert.equal((await h.req(`/api/invoice/${inv4Id}/approve`, { method: 'POST', token: sa.token })).status, 400);

    await h.req(`/api/invoices/${inv4Id}/documents`, {
      method: 'POST',
      token: adm.token,
      body: { fileBase64: 'data:application/pdf;base64,JVBERi0xLjQK', fileName: 'inv4-signed.pdf', originalName: 'inv4-signed.pdf', fileType: 'application/pdf' },
    });
    const inv4AfterDoc = await h.req(`/api/invoices/${inv4Id}`, { token: adm.token });
    assert.equal(inv4AfterDoc.data.hasSignedDocument, true);
    assert.equal(inv4AfterDoc.data.latestDocument.originalName, 'inv4-signed.pdf');

    const appInv4 = await h.req(`/api/invoice/${inv4Id}/approve`, { method: 'POST', token: sa.token });
    assert.equal(appInv4.status, 200);

    const saDelWithApprovedInv = await h.req(`/api/bkk/${bkk4Id}`, { method: 'DELETE', token: sa.token });
    assert.equal(saDelWithApprovedInv.status, 400, 'Should block hard-deleting BKK when linked Invoice is APPROVED');
    assert.ok(h.db.prepare('SELECT id FROM bkk WHERE id = ?').get(bkk4Id));

    // 5. Complete sequential uploads + Bookkeeping Stage 1 & 2 for BKK -> auto-Paid -> Superadmin is blocked (400) from hard-deleting APPROVED BKK
    await h.req(`/api/bkk/${bkk4Id}/upload-finance`, { method: 'POST', token: adm.token });
    await h.req(`/api/bkk/${bkk4Id}/upload-journal`, { method: 'POST', token: adm.token });
    await h.req(`/api/bkk/${bkk4Id}/bookkeeping`, { method: 'PATCH', token: adm.token, body: { stage: 1, tanggalPembukuanTahap1: '2026-11-20' } });
    const appRes = await h.req(`/api/bkk/${bkk4Id}/bookkeeping`, { method: 'PATCH', token: adm.token, body: { stage: 2, tanggalPembukuanTahap2: '2026-11-20' } });
    assert.equal(appRes.status, 200);
    assert.equal(appRes.data.data.status, 'APPROVED');

    const saDelApproved = await h.req(`/api/bkk/${bkk4Id}`, { method: 'DELETE', token: sa.token });
    assert.equal(saDelApproved.status, 400);
    assert.ok(h.db.prepare('SELECT id FROM bkk WHERE id = ?').get(bkk4Id), 'APPROVED BKK must remain in DB');

    // 6. Verify trg_no_delete_bkk & trg_no_delete_invoice triggers are restored
    const trgBkk = h.db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_no_delete_bkk'").get();
    const trgInv = h.db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_no_delete_invoice'").get();
    assert.ok(trgBkk, 'trg_no_delete_bkk should be restored');
    assert.ok(trgInv, 'trg_no_delete_invoice should be restored');
  } finally {
    await h.close();
  }
});

test('Realtime SSE /api/notifications/stream pushes newest notification first immediately on mutation', async () => {
  const h = createTempHarness();
  let reqSocket = null;
  let resSocket = null;
  try {
    const sa = await h.login('superadmin@ptbas.co.id', 'superadmin123');
    const adm = await h.login('admin@ptbas.co.id', 'admin123');

    await h.req('/api/master/suppliers/1/materials', {
      method: 'POST',
      token: sa.token,
      body: { items: [{ materialId: 'mat-8', hargaBeliDefault: 50000 }], replaceFull: false },
    });

    reqSocket = new PassThrough();
    reqSocket.remoteAddress = '127.0.0.1';
    const req = new http.IncomingMessage(reqSocket);
    req.method = 'GET';
    req.url = '/api/notifications/stream';
    req.headers = { host: 'localhost', authorization: `Bearer ${sa.token}` };
    req.push(null);

    resSocket = new PassThrough();
    resSocket.on('error', () => { });
    const res = new http.ServerResponse(req);
    res.assignSocket(resSocket);

    let sseBuffer = '';
    const events = [];
    let nextWaiter = null;

    const origWrite = res.write.bind(res);
    res.write = (chunk, encoding, cb) => {
      if (chunk) {
        sseBuffer += (Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk)).replace(/\r\n/g, '\n');
        let idx;
        while ((idx = sseBuffer.indexOf('\n\n')) !== -1) {
          const frame = sseBuffer.slice(0, idx);
          sseBuffer = sseBuffer.slice(idx + 2);
          const dataLine = frame.split('\n').find((l) => l.startsWith('data:'));
          if (dataLine) {
            events.push(JSON.parse(dataLine.slice(5).trim()));
            if (nextWaiter) {
              const resolve = nextWaiter;
              nextWaiter = null;
              resolve(events.shift());
            }
          }
        }
      }
      return origWrite('', encoding, cb);
    };

    const waitNextEvent = () => {
      if (events.length > 0) return Promise.resolve(events.shift());
      return new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('Timed out waiting for SSE notification push')), 3000);
        nextWaiter = (val) => {
          clearTimeout(t);
          resolve(val);
        };
      });
    };

    h.app(req, res);

    // 1. Initial SSE snapshot
    const initEvt = await waitNextEvent();
    assert.equal(initEvt.success, true);

    // 2. Mutation by Admin immediately triggers pushed SSE update to SuperAdmin with newest item on top
    const todayWib = getWibDate();
    const createRo = await h.req('/api/pre-orders', {
      method: 'POST',
      token: adm.token,
      body: {
        customerId: 1,
        supplierId: 1,
        tanggalRO: todayWib,
        tanggalMulaiKontrak: todayWib,
        top: todayWib,
        jenisRO: 'MATERIAL SAJA',
        bentukMuatan: 'CURAH',
        jenisWajibPajak: 'PKP',
        items: [{ materialId: 'mat-8', kuantitas: 25, hargaBeli: 50000, hargaJual: 70000 }],
      },
    });
    assert.equal(createRo.status, 201);
    const newRoId = String(createRo.data.data.id);

    const pushEvt = await waitNextEvent();
    assert.equal(pushEvt.success, true);
    assert.ok(pushEvt.data.length > 0);
    assert.equal(String(pushEvt.data[0].entityId), newRoId, 'Brand-new RO notification must be at top (index 0)');
    assert.equal(pushEvt.data[0].module, 'RO');
  } finally {
    if (resSocket) resSocket.destroy();
    if (reqSocket) reqSocket.destroy();
    await h.close();
  }
});

test('BKK & Invoice document upload lock after submission and authenticated file preview', async () => {
  const h = createTempHarness();
  try {
    const sa = await h.login('superadmin@ptbas.co.id', 'admin123');
    const adm = await h.login('admin@ptbas.co.id', 'admin123');

    // Create & approve RO, record GI, lock Jurnal, submit BKK (auto-generates Invoice)
    const roRes = await h.req('/api/ro', {
      method: 'POST',
      token: adm.token,
      body: {
        customerId: 1,
        supplierId: 1,
        tanggalRO: '2026-11-15',
        tanggalMulaiKontrak: '2026-11-15',
        jenisRO: 'MATERIAL_SAJA',
        bentukMuatan: 'CURAH',
        jenisWajibPajak: 'PKP',
        items: [{ materialId: 'mat-4', targetVolume: 100, hargaBeli: 38991, hargaJual: 45000, kenaPpn: true }],
      },
    });
    assert.equal(roRes.status, 201);
    const ro = roRes.data.data;
    await h.req(`/api/ro/${ro.id}/approve`, { method: 'POST', token: sa.token });

    const giRes = await h.req('/api/gi', {
      method: 'POST',
      token: adm.token,
      body: { roId: ro.id, roMaterialId: ro.items[0].id, tanggalGi: '2026-11-16', nopol: 'W 9821 UB', volume: 25 },
    });
    assert.equal(giRes.status, 201);

    const jurnals = (await h.req(`/api/jurnal?roId=${ro.id}`, { token: adm.token })).data;
    await h.req(`/api/jurnal/${jurnals[0].id}/lock`, { method: 'POST', token: adm.token });

    const bkkRes = await h.req('/api/bkk', {
      method: 'POST',
      token: adm.token,
      body: { roId: ro.id, jurnalIds: [jurnals[0].id], tanggal: '2026-11-16' },
    });
    assert.equal(bkkRes.status, 201);
    const bkkId = bkkRes.data.id;
    const invId = bkkRes.data.invoice.id;

    // 1. Upload first BKK document (PDF) -> succeeds and returns fileUrl
    const pdfPayload = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF').toString('base64');
    const bkkUpload1 = await h.req(`/api/bkk/${bkkId}/documents`, {
      method: 'POST',
      token: adm.token,
      body: {
        fileBase64: `data:application/pdf;base64,${pdfPayload}`,
        fileName: 'bkk-signed.pdf',
        originalName: 'bkk-signed.pdf',
        fileType: 'application/pdf',
      },
    });
    assert.equal(bkkUpload1.status, 201);
    const bkkDoc = bkkUpload1.data.data;
    assert.equal(bkkDoc.fileUrl, `/api/bkk/documents/file/${bkkDoc.id}`);

    // 2. Second BKK upload by admin while PENDING (already submitted) -> blocked (409)
    const bkkUpload2 = await h.req(`/api/bkk/${bkkId}/documents`, {
      method: 'POST',
      token: adm.token,
      body: {
        fileBase64: `data:application/pdf;base64,${pdfPayload}`,
        fileName: 'bkk-second.pdf',
        originalName: 'bkk-second.pdf',
        fileType: 'application/pdf',
      },
    });
    assert.equal(bkkUpload2.status, 409);
    assert.equal(bkkUpload2.data.code, 'BKK_DOCUMENT_ALREADY_UPLOADED');
    assert.equal((await h.req(`/api/bkk/${bkkId}/documents`, { token: adm.token })).data.length, 1);

    // 3. BKK file preview endpoint requires auth and returns PDF bytes inline
    assert.equal((await h.req(bkkDoc.fileUrl)).status, 401);
    const bkkPreview = await h.req(bkkDoc.fileUrl, { token: adm.token });
    assert.equal(bkkPreview.status, 200);
    assert.equal(bkkPreview.headers['content-type'], 'application/pdf');
    assert.ok(String(bkkPreview.headers['content-disposition']).includes('inline'));
    assert.ok(bkkPreview.buffer.toString('utf8').startsWith('%PDF-1.4'));

    // 4. Complete sequential uploads + Bookkeeping Stage 1 & 2 -> auto-Paid BKK -> further upload blocked with 400
    assert.equal((await h.req(`/api/bkk/${bkkId}/upload-finance`, { method: 'POST', token: adm.token })).status, 200);
    assert.equal((await h.req(`/api/bkk/${bkkId}/upload-journal`, { method: 'POST', token: adm.token })).status, 200);
    assert.equal((await h.req(`/api/bkk/${bkkId}/bookkeeping`, { method: 'PATCH', token: adm.token, body: { stage: 1, tanggalPembukuanTahap1: '2026-11-20' } })).status, 200);
    const bk2Done = await h.req(`/api/bkk/${bkkId}/bookkeeping`, { method: 'PATCH', token: adm.token, body: { stage: 2, tanggalPembukuanTahap2: '2026-11-20' } });
    assert.equal(bk2Done.status, 200);
    assert.equal(bk2Done.data.data.status, 'APPROVED');
    const bkkUploadAfterApprove = await h.req(`/api/bkk/${bkkId}/documents`, {
      method: 'POST',
      token: adm.token,
      body: {
        fileBase64: `data:application/pdf;base64,${pdfPayload}`,
        fileName: 'bkk-after-approve.pdf',
        originalName: 'bkk-after-approve.pdf',
        fileType: 'application/pdf',
      },
    });
    assert.equal(bkkUploadAfterApprove.status, 400);
    assert.equal(bkkUploadAfterApprove.data.code, 'BKK_DOCUMENT_UPLOAD_LOCKED');

    // 5. Upload first Invoice document (PNG) -> succeeds and returns fileUrl
    const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const invUpload1 = await h.req(`/api/invoices/${invId}/documents`, {
      method: 'POST',
      token: adm.token,
      body: {
        fileBase64: `data:image/png;base64,${pngBase64}`,
        fileName: 'inv-signed.png',
        originalName: 'inv-signed.png',
        fileType: 'image/png',
      },
    });
    assert.equal(invUpload1.status, 201);
    const invDoc = invUpload1.data.data;
    assert.equal(invDoc.fileUrl, `/api/invoices/documents/file/${invDoc.id}`);

    // 6. Second Invoice upload by admin while PENDING (already submitted) -> blocked (409)
    const invUpload2 = await h.req(`/api/invoices/${invId}/documents`, {
      method: 'POST',
      token: adm.token,
      body: {
        fileBase64: `data:image/png;base64,${pngBase64}`,
        fileName: 'inv-second.png',
        originalName: 'inv-second.png',
        fileType: 'image/png',
      },
    });
    assert.equal(invUpload2.status, 409);
    assert.equal(invUpload2.data.code, 'INVOICE_DOCUMENT_ALREADY_UPLOADED');
    assert.equal((await h.req(`/api/invoices/${invId}/documents`, { token: adm.token })).data.length, 1);

    // 7. Invoice file preview endpoint requires auth and returns PNG bytes inline
    assert.equal((await h.req(invDoc.fileUrl)).status, 401);
    const invPreview = await h.req(invDoc.fileUrl, { token: adm.token });
    assert.equal(invPreview.status, 200);
    assert.equal(invPreview.headers['content-type'], 'image/png');
    assert.ok(String(invPreview.headers['content-disposition']).includes('inline'));
    assert.deepEqual(invPreview.buffer, Buffer.from(pngBase64, 'base64'));

    // 8. Approve Invoice -> further upload blocked with 400
    assert.equal((await h.req(`/api/invoice/${invId}/approve`, { method: 'POST', token: sa.token })).status, 200);
    const invUploadAfterApprove = await h.req(`/api/invoices/${invId}/documents`, {
      method: 'POST',
      token: adm.token,
      body: {
        fileBase64: `data:image/png;base64,${pngBase64}`,
        fileName: 'inv-after-approve.png',
        originalName: 'inv-after-approve.png',
        fileType: 'image/png',
      },
    });
    assert.equal(invUploadAfterApprove.status, 400);
    assert.equal(invUploadAfterApprove.data.code, 'INVOICE_DOCUMENT_UPLOAD_LOCKED');
  } finally {
    await h.close();
  }
});

test('Invoice print-data returns full RO, Customer, Bank, Jurnal Surat Jalan, and Rekapitulasi breakdown', async () => {
  const h = createTempHarness();
  try {
    const sa = await h.login('superadmin@ptbas.co.id', 'admin123');
    const adm = await h.login('admin@ptbas.co.id', 'admin123');

    const roRes = await h.req('/api/ro', {
      method: 'POST',
      token: adm.token,
      body: {
        customerId: 1,
        supplierId: 1,
        nomorPoCustomer: '4590011130',
        tanggalRO: '2026-11-04',
        tanggalMulaiKontrak: '2026-11-04',
        jenisRO: 'JASA_ANGKUT_MATERIAL',
        bentukMuatan: 'CURAH',
        top: '14 hari',
        jenisWajibPajak: 'PKP',
        items: [
          {
            materialId: 'mat-8',
            targetVolume: 100,
            hargaBeli: 50000,
            hargaJual: 78000,
            kenaPpn: true,
            pairedJasaAngkut: { materialId: 'mat-3', harga: 44388, kenaPpn: true },
          },
        ],
      },
    });
    assert.equal(roRes.status, 201);
    const ro = roRes.data.data;
    await h.req(`/api/ro/${ro.id}/approve`, { method: 'POST', token: sa.token });

    const rootItem = ro.items.find((it) => it.parentRoMaterialId == null);
    await h.req('/api/gi', {
      method: 'POST',
      token: adm.token,
      body: {
        roId: ro.id,
        roMaterialId: rootItem.id,
        tanggalGi: '2026-11-04',
        nopol: 'L8986UV',
        panjangCm: 620,
        lebarCm: 240,
        tinggiCm: 200,
        koreksiTinggiCm: -25,
        nomorNota: 'PPN007001',
      },
    });
    await h.req('/api/gi', {
      method: 'POST',
      token: adm.token,
      body: {
        roId: ro.id,
        roMaterialId: rootItem.id,
        tanggalGi: '2026-11-05',
        nopol: 'L9041UI',
        panjangCm: 620,
        lebarCm: 240,
        tinggiCm: 210,
        koreksiTinggiCm: -30,
        nomorNota: 'PPN007051',
      },
    });

    const jurnals = (await h.req(`/api/jurnal?roId=${ro.id}`, { token: adm.token })).data;
    for (const j of jurnals) {
      await h.req(`/api/jurnal/${j.id}/lock`, { method: 'POST', token: adm.token });
    }

    const invRes = await h.req('/api/invoices', {
      method: 'POST',
      token: adm.token,
      body: { roId: ro.id, jurnalIds: jurnals.map((j) => j.id), tanggal: '2026-11-16' },
    });
    assert.equal(invRes.status, 201);
    const invId = invRes.data.id;

    const printRes = await h.req(`/api/invoices/${invId}/print-data`, { token: adm.token });
    assert.equal(printRes.status, 200);
    const pd = printRes.data.data;

    assert.equal(pd.poNumber, '4590011130');
    assert.equal(pd.jenisPO, 'MATERIAL + JASA ANGKUT');
    assert.equal(pd.bentukMuatan, 'CURAH');
    assert.equal(pd.jatuhTempo, '2026-11-30 (14 hari)');
    assert.equal(pd.customer.name, 'PT LION WINGS');
    assert.ok(pd.customer.address.includes('Gresik'));
    assert.equal(pd.payment.kodeSwift, 'CENAIDJA');
    assert.equal(pd.payment.kodeBank, '014');
    assert.equal(pd.payment.nomorRekening, '0188920199');
    assert.deepEqual(pd.deliveryDates, ['2026-11-04', '2026-11-05']);
    assert.equal(pd.aggregatedItems.length, 2);
    assert.equal(pd.jurnalGroups.length, 2);
    assert.equal(pd.jurnalGroups[0].tanggal, '2026-11-04');
    assert.equal(pd.jurnalGroups[0].items[0].displayId, 'PPN007001');
    assert.equal(pd.jurnalGroups[0].items[0].tk, 175);
    assert.equal(pd.jurnalGroups[0].items[0].volume, 26.04);
    assert.equal(pd.jurnalGroups[1].tanggal, '2026-11-05');
    assert.equal(pd.jurnalGroups[1].items[0].volume, 26.78);
    assert.equal(pd.rekapitulasiRows.length, 2);
    assert.equal(pd.rekapitulasiRows[0].rit, 1);
    assert.equal(pd.rekapitulasiRows[0].hargaMaterialPerCbm, 78000);
    assert.equal(pd.rekapitulasiRows[0].hargaJasaPerCbm, 44388);
  } finally {
    await h.close();
  }
});

test('Superadmin creates new ADMIN & SUPERADMIN users via /api/users and both log in immediately', async () => {
  const h = createTempHarness();
  try {
    const sa = await h.login('superadmin@ptbas.co.id', 'superadmin123');

    const createAdm = await h.req('/api/users', {
      method: 'POST',
      token: sa.token,
      body: {
        name: 'Budi Operasional',
        email: 'budi.ops@ptbas.co.id',
        password: 'Password123',
        role: 'admin',
        roleLabel: 'Admin',
        branch: 'Hub Gresik',
        phone: '08123456789',
        gender: 'Laki-laki',
      },
    });
    assert.equal(createAdm.status, 201);
    assert.equal(createAdm.data.success, true);
    assert.equal(createAdm.data.user.role, 'ADMIN');
    assert.equal(createAdm.data.user.status, 'APPROVED');
    assert.equal(createAdm.data.user.aktif, 1);

    const loginAdm = await h.req('/api/auth/login', {
      method: 'POST',
      body: { email: 'budi.ops@ptbas.co.id', password: 'Password123' },
    });
    assert.equal(loginAdm.status, 200);
    assert.equal(loginAdm.data.success, true);
    assert.ok(loginAdm.data.token);
    assert.equal(loginAdm.data.user.role, 'ADMIN');

    // Update user without password -> keeps old password
    const updNoPwd = await h.req(`/api/users/${createAdm.data.user.id}`, {
      method: 'PUT',
      token: sa.token,
      body: { name: 'Budi Ops Updated', email: 'budi.ops@ptbas.co.id', role: 'admin', aktif: 1 },
    });
    assert.equal(updNoPwd.status, 200);
    assert.equal((await h.req('/api/auth/login', { method: 'POST', body: { email: 'budi.ops@ptbas.co.id', password: 'Password123' } })).status, 200);

    // Update user with new password -> new password works and old fails
    const updWithPwd = await h.req(`/api/users/${createAdm.data.user.id}`, {
      method: 'PUT',
      token: sa.token,
      body: { name: 'Budi Ops Updated', email: 'budi.ops@ptbas.co.id', role: 'admin', aktif: 1, password: 'NewPassword456' },
    });
    assert.equal(updWithPwd.status, 200);
    assert.equal((await h.req('/api/auth/login', { method: 'POST', body: { email: 'budi.ops@ptbas.co.id', password: 'Password123' } })).status, 401);
    assert.equal((await h.req('/api/auth/login', { method: 'POST', body: { email: 'budi.ops@ptbas.co.id', password: 'NewPassword456' } })).status, 200);

    const createSa = await h.req('/api/users', {
      method: 'POST',
      token: sa.token,
      body: {
        name: 'Direktur Baru',
        email: 'direktur.baru@ptbas.co.id',
        password: 'SecretPass99',
        role: 'superadmin',
        roleLabel: 'Super Admin',
      },
    });
    assert.equal(createSa.status, 201);
    assert.equal(createSa.data.user.role, 'SUPERADMIN');

    const loginSa = await h.req('/api/auth/login', {
      method: 'POST',
      body: { email: 'direktur.baru@ptbas.co.id', password: 'SecretPass99' },
    });
    assert.equal(loginSa.status, 200);
    assert.equal(loginSa.data.success, true);
    assert.ok(loginSa.data.token);
    assert.equal(loginSa.data.user.role, 'SUPERADMIN');
  } finally {
    await h.close();
  }
});
