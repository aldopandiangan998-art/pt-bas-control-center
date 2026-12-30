/**
 * server/services/financeIntegrationService.js
 * HTTP client adapter for sending Cashout (BKK) approval requests to the
 * external Financial Management Program API.
 *
 * When FINANCE_API_URL is configured in .env, this module performs a real
 * outbound POST request (with timeout and API key/Bearer authentication).
 * When FINANCE_API_URL is empty, it falls back to the dummy command layer in
 * bkkCommandService.js so local development continues to work seamlessly.
 */
import { HttpError, deriveGiDates, exactAdd, getLastDayOfMonth, getWibDateTime } from '../timeUtils.js';
import { runRequestFinanceApprovalCommand } from './bkkCommandService.js';

const DEFAULT_TIMEOUT_MS = 15000;

function buildAuthHeaders(apiKey) {
  const headers = { 'Content-Type': 'application/json' };
  const cleanKey = String(apiKey || '').trim();
  if (!cleanKey) return headers;

  const authHeaderName = String(process.env.FINANCE_API_AUTH_HEADER || 'Authorization').trim();
  if (authHeaderName.toLowerCase() === 'authorization') {
    headers.Authorization = cleanKey.toLowerCase().startsWith('bearer ')
      ? cleanKey
      : `Bearer ${cleanKey}`;
  } else {
    headers[authHeaderName] = cleanKey;
  }
  return headers;
}

function normalizeSupplierId(rawIdProgram) {
  const clean = String(rawIdProgram ?? '').trim();
  if (!clean) {
    throw new HttpError(
      400,
      'ID Supplier (ID Program) pada Data Master Supplier wajib diisi sebelum mengirim permintaan ke API Manajemen Keuangan.',
      'BKK_SUPPLIER_ID_PROGRAM_REQUIRED'
    );
  }
  return clean;
}

function resolvePrimaryCoa(lines) {
  if (!Array.isArray(lines) || lines.length === 0) return '';
  const rootLine = lines.find(
    (line) =>
      (line.parentRoMaterialId === null || line.parentRoMaterialId === undefined) &&
      String(line.materialCoa || line.coa || '').trim()
  );
  if (rootLine) return String(rootLine.materialCoa || rootLine.coa).trim();
  const anyLine = lines.find((line) => String(line.materialCoa || line.coa || '').trim());
  return anyLine ? String(anyLine.materialCoa || anyLine.coa).trim() : '';
}

function resolveTanggalBeban(bkk, lines) {
  if (Array.isArray(lines) && lines.length > 0) {
    const dates = lines
      .map((line) => String(line.tanggalJurnal || '').trim())
      .filter(Boolean)
      .sort();
    if (dates.length > 0) return dates[dates.length - 1];
  }
  return bkk.tanggal || '';
}

function resolveKeterangan(bkk, lines) {
  const rootLine = Array.isArray(lines)
    ? lines.find((line) => line.parentRoMaterialId === null || line.parentRoMaterialId === undefined) || lines[0]
    : null;
  const parts = [];
  if (rootLine?.materialNama) parts.push(String(rootLine.materialNama).trim());
  if (bkk.nomorRO) parts.push(String(bkk.nomorRO).trim());
  const baseText = parts.join(', ');
  const subDetail = String(bkk.subDetail || '').trim();
  if (subDetail && subDetail !== '-') {
    return baseText ? `${baseText} - ${subDetail}` : subDetail;
  }
  return baseText || String(bkk.nomorBKK || '').trim();
}

/**
 * Groups a BKK's lines by distinct expense month (YYYY-MM).
 * - Single month -> 1 group keeping exact bkk.nomorBKK and bkk.totalNetto.
 * - Multiple months -> 1 group per distinct YYYY-MM month with its own noDokumen,
 *   tanggalNota (earliest notaDate in that month), tanggalBeban (last day of that month),
 *   and exact netto nominal sum for that month.
 */
export function groupBkkLinesByExpenseMonth(bkk) {
  const allLines = Array.isArray(bkk.lines) ? bkk.lines : [];
  const rootLines = allLines.filter(
    (line) =>
      (line.parentRoMaterialId === null || line.parentRoMaterialId === undefined) &&
      String(line.itemType || 'MATERIAL').toUpperCase() !== 'JASA_ANGKUT'
  );
  const lines = rootLines.length > 0 ? rootLines : allLines;
  if (lines.length === 0) {
    const fallbackNota = String(bkk.tanggal || '').slice(0, 10);
    const fallbackBeban = getLastDayOfMonth(fallbackNota) || fallbackNota;
    const periode = (fallbackBeban || fallbackNota || '').slice(0, 7) || 'UNKNOWN';
    return [
      {
        periode,
        noDokumen: bkk.nomorBKK || '',
        tanggalNota: fallbackNota,
        tanggalBeban: fallbackBeban,
        nominal: Number(bkk.materialTotalNetto ?? bkk.totalNetto ?? bkk.totalBruto ?? 0),
        lines: [],
        isMultiMonth: false,
      },
    ];
  }

  const byMonth = new Map();
  for (const line of lines) {
    const derived = deriveGiDates({
      notaDate: line.notaDate,
      tanggalGi: line.sjTanggalGi || line.tanggalJurnal,
      tanggalDibuat: line.sjTanggalDibuat,
    });
    const notaDate = line.notaDate || derived.notaDate || String(bkk.tanggal || '').slice(0, 10);
    const expenseDate = line.expenseDate || derived.expenseDate || getLastDayOfMonth(notaDate) || notaDate;
    const periode = String(expenseDate || notaDate || bkk.tanggal || '').slice(0, 7) || 'UNKNOWN';

    if (!byMonth.has(periode)) {
      byMonth.set(periode, {
        periode,
        lines: [],
        notaDates: [],
        expenseDates: [],
        nominal: 0,
      });
    }
    const g = byMonth.get(periode);
    g.lines.push(line);
    if (notaDate) g.notaDates.push(notaDate);
    if (expenseDate) g.expenseDates.push(expenseDate);
    g.nominal += Number(line.jumlahBruto || 0) - Number(line.potonganPph || 0);
  }

  const sortedPeriods = Array.from(byMonth.keys()).sort();
  const isMultiMonth = sortedPeriods.length > 1;
  const latestPeriod = sortedPeriods[sortedPeriods.length - 1];
  const adjustments = Array.isArray(bkk.adjustments) ? bkk.adjustments : [];
  const adjByPeriod = new Map();
  for (const adj of adjustments) {
    const targetPeriod = adj.periode && byMonth.has(adj.periode) ? adj.periode : latestPeriod;
    adjByPeriod.set(targetPeriod, exactAdd(adjByPeriod.get(targetPeriod) || 0, Number(adj.signedAmount || 0)));
  }

  return sortedPeriods.map((periode) => {
    const g = byMonth.get(periode);
    const sortedNota = [...g.notaDates].sort();
    const sortedExpense = [...g.expenseDates].sort();
    const tanggalNota = sortedNota[0] || String(bkk.tanggal || '').slice(0, 10);
    const tanggalBeban = sortedExpense[sortedExpense.length - 1] || getLastDayOfMonth(tanggalNota) || tanggalNota;
    const noDokumen = isMultiMonth ? `${bkk.nomorBKK || ''}-${periode}` : (bkk.nomorBKK || '');
    const adjustmentAmount = adjByPeriod.get(periode) || 0;
    const periodNominal = exactAdd(g.nominal, adjustmentAmount);

    return {
      periode,
      noDokumen,
      tanggalNota,
      tanggalBeban,
      adjustmentAmount,
      nominal: isMultiMonth ? periodNominal : Number(bkk.materialTotalNetto ?? periodNominal),
      lines: g.lines,
      isMultiMonth,
    };
  });
}

export function buildFinanceApprovalPayload({ bkk, group = null }) {
  const lines = Array.isArray(group?.lines) && group.lines.length > 0
    ? group.lines
    : (Array.isArray(bkk.lines) ? bkk.lines : []);
  const kodeLokasi = String(process.env.FINANCE_KODE_LOKASI || 'BAS').trim() || 'BAS';

  const noDokumen = group?.noDokumen || bkk.nomorBKK || '';
  const baseKeterangan = resolveKeterangan(bkk, lines);
  const keterangan = group?.isMultiMonth
    ? `${baseKeterangan} (Periode ${group.periode})`
    : baseKeterangan;

  return {
    no_dokumen: noDokumen,
    tanggal_nota: group?.tanggalNota || bkk.tanggal || '',
    tanggal_beban: group?.tanggalBeban || resolveTanggalBeban(bkk, lines),
    kode_lokasi: kodeLokasi,
    coa: resolvePrimaryCoa(lines),
    id_supplier: normalizeSupplierId(bkk.supplierIdProgram),
    nominal: group ? Number(group.nominal || 0) : Number(bkk.totalNetto ?? bkk.totalBruto ?? 0),
    nomor_faktur: noDokumen,
    keterangan,
  };
}

/**
 * Send a Cashout (BKK) approval request (optionally scoped to a specific month group)
 * to the external Finance API.
 * Must be called OUTSIDE of a SQLite transaction because HTTP fetch is async.
 */
export async function sendFinanceApprovalRequest({ db, bkk, actor, group = null }) {
  const financeApiUrl = String(process.env.FINANCE_API_URL || '').trim();

  // Fallback to dummy command mode if external Finance API URL is not configured yet
  if (!financeApiUrl) {
    const dummy = runRequestFinanceApprovalCommand({ db, bkk, actor, group });
    return {
      ...dummy,
      idTrxKeu: dummy.requestRef || null,
    };
  }

  const requestedAt = getWibDateTime();
  const timeoutMs = Number(process.env.FINANCE_API_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS;
  const payload = buildFinanceApprovalPayload({ bkk, group });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response;
  try {
    response = await fetch(financeApiUrl, {
      method: 'POST',
      headers: buildAuthHeaders(process.env.FINANCE_API_KEY),
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err) {
    const isTimeout = err?.name === 'AbortError';
    throw new HttpError(
      502,
      isTimeout
        ? `Koneksi ke API Manajemen Keuangan timeout setelah ${timeoutMs} ms.`
        : `Gagal menghubungi API Manajemen Keuangan: ${err?.message || 'Network error'}`,
      'FINANCE_API_UNREACHABLE'
    );
  } finally {
    clearTimeout(timer);
  }

  const rawText = await response.text();
  let parsed = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = { raw: rawText };
    }
  }

  if (!response.ok) {
    const remoteMessage =
      parsed?.message || parsed?.error || rawText || `HTTP ${response.status}`;
    throw new HttpError(
      502,
      `API Manajemen Keuangan menolak permintaan (${response.status}): ${remoteMessage}`,
      'FINANCE_API_ERROR'
    );
  }

  const idTrxKeu =
    parsed?.nomor_pengajuan ||
    parsed?.data?.nomor_pengajuan ||
    parsed?.id_trx_keu ||
    parsed?.data?.id_trx_keu ||
    parsed?.requestRef ||
    parsed?.referenceId ||
    parsed?.refId ||
    parsed?.data?.requestRef ||
    parsed?.data?.referenceId ||
    parsed?.data?.id ||
    null;

  const cleanRef =
    idTrxKeu !== null && idTrxKeu !== undefined && String(idTrxKeu).trim() !== ''
      ? String(idTrxKeu).trim()
      : null;

  if (cleanRef && cleanRef.length > 100) {
    throw new HttpError(
      502,
      'API Manajemen Keuangan mengembalikan id_trx_keu melebihi batas VARCHAR(100) (100 karakter).',
      'FINANCE_API_INVALID_TRX_ID'
    );
  }

  return {
    command: 'REQUEST_FINANCE_APPROVAL',
    status: 'PENDING_APPROVAL',
    mode: 'LIVE_API',
    bkkId: bkk.id,
    nomorBKK: bkk.nomorBKK,
    idTrxKeu: cleanRef,
    requestRef: cleanRef,
    requestedAt,
    requestedBy: actor?.name || 'System',
    httpStatus: response.status,
    response: parsed,
  };
}
