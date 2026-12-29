import { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X, Lock } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useApp } from '../../context/AppContext';
import { terbilangRupiah, formatCurrencyExact, formatExactNumber, formatDate, deriveGiDates } from '../../utils/formatters';

function buildInitialPrintData(bkkItem) {
  if (!bkkItem) return null;
  const giTx = Array.isArray(bkkItem.giTransactions) && bkkItem.giTransactions.length > 0
    ? bkkItem.giTransactions.map((g) => {
        const { notaDate, expenseDate } = deriveGiDates(g);
        return {
          tanggal: g.tanggalJurnal || bkkItem.tanggal || '-',
          notaDate,
          expenseDate,
          nomorNota: g.nomorNota || g.nomorSuratJalan || '-',
          nopol: g.nopol || '-',
          material: g.materialNama + (g.jasaAngkutNama ? ` + ${g.jasaAngkutNama}` : ''),
          description: `${g.materialNama || '-'}${g.jasaAngkutNama ? ` + ${g.jasaAngkutNama}` : ''}${g.nopol ? ` (${g.nopol})` : ''}`,
          volume: Number(g.volume) || 0,
          hargaSatuan: Number(g.hargaSatuan) || 0,
          subtotal: Number(g.jumlahBruto) || 0,
          amount: Number(g.jumlahBruto) || 0,
        };
      })
    : (() => {
        const { notaDate, expenseDate } = deriveGiDates({ tanggalGi: bkkItem.tanggal });
        return [
          {
            tanggal: bkkItem.tanggal || '-',
            notaDate,
            expenseDate,
            material: bkkItem.material || 'LIMESTONE',
            description: bkkItem.material || '-',
            ritaseCount: bkkItem.ritaseCount || 1,
            volume: Number(bkkItem.volume ?? bkkItem.kubikasi ?? 0),
            hargaSatuan: Number(bkkItem.hargaSatuan) || 0,
            subtotal: Number(bkkItem.amount) || 0,
            amount: Number(bkkItem.amount) || 0,
          },
        ];
      })();

  return {
    bkkId: bkkItem.id,
    coNumber: bkkItem.kodeTransaksi || bkkItem.id,
    tanggal: bkkItem.tanggal,
    timestamp: bkkItem.timestamp || bkkItem.created_at,
    customer: bkkItem.customer || bkkItem.perusahaan || '-',
    poNumber: bkkItem.poNumber || '-',
    nomorRO: bkkItem.nomorRO || '-',
    poType: bkkItem.jenis || 'MATERIAL + JASA ANGKUT',
    supplier: {
      name: bkkItem.perusahaan || 'PAK TEGUH (BARU)',
      bank: bkkItem.supplierBank || 'BCA',
      noRekening: bkkItem.supplierNoRekening || '7415250533',
      atasNama: bkkItem.supplierRekeningAtasNama || bkkItem.penerima || 'EKO WAHYUDI PRAYOGO',
      penerima: bkkItem.penerima || 'EKO WAHYUDI PRAYOGO',
    },
    transactions: giTx,
    adjustments: Array.isArray(bkkItem.adjustments) ? bkkItem.adjustments : [],
    totalAdjustment: Number(bkkItem.totalAdjustment || 0),
    totalVolume: Number(bkkItem.volume ?? bkkItem.kubikasi ?? 0),
    totalAmount: Number(bkkItem.amount) || 0,
    status: bkkItem.status,
    approvedBy: bkkItem.approvedBy,
    approvedAt: bkkItem.approvedAt,
    createdBy: bkkItem.createdBy || 'Admin',
  };
}

export default function BkkPrintModal({ isOpen, onClose, bkkItem: propBkkItem }) {
  const { currentUser } = useAuth();
  const { bkkList, fetchBkkPrintData, recordBkkPrint } = useData();
  const bkkItem = useMemo(() => {
    if (!propBkkItem) return null;
    return (Array.isArray(bkkList) ? bkkList.find((b) => b.id === propBkkItem.id) : null) || propBkkItem;
  }, [propBkkItem, bkkList]);
  const { language } = useApp();
  const tr = (id, en) => (language === 'en' ? en : id);
  const [printData, setPrintData] = useState(() => buildInitialPrintData(bkkItem));

  // Business Rule: Printing allowed for PENDING and APPROVED/LUNAS (blocked for DITOLAK/DITARIK)
  const statusStr = String(bkkItem?.status || printData?.status || '').toLowerCase();
  const isPendingApproval = ['pending', 'pending_approval', 'menunggu_approval'].includes(statusStr);
  const canPrint =
    isPendingApproval ||
    ['approved', 'pending_verification', 'revision_required', 'paid'].includes(statusStr) ||
    bkkItem?.statusBayar === 'Lunas';
  const [loading, setLoading] = useState(false);
  const printAreaRef = useRef(null);
  const lastFetchedIdRef = useRef(null);

  // Lock background scroll when modal is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  const bkkItemId = bkkItem?.id;

  // Fetch verified print data with daily GI breakdown stably without flickering
  useEffect(() => {
    if (!isOpen || !bkkItemId) {
      lastFetchedIdRef.current = null;
      return;
    }

    // If already fetched for this exact ID, do not refetch or trigger loading state
    if (lastFetchedIdRef.current === bkkItemId) return;
    lastFetchedIdRef.current = bkkItemId;

    let isMounted = true;

    // Immediately provide initial printData so preview never flickers or goes blank
    setPrintData((prev) => (prev?.bkkId === bkkItemId ? prev : buildInitialPrintData(bkkItem)));

    (async () => {
      try {
        const data = await fetchBkkPrintData(bkkItemId);
        if (isMounted && data) {
          setPrintData(data);
        }
      } catch (err) {
        console.error('Error fetching print data:', err);
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [isOpen, bkkItemId, fetchBkkPrintData, bkkItem]);

  if (!isOpen || !bkkItem) return null;

  // Actual authenticated user full name (for printing statement)
  const printerName = currentUser?.name || currentUser?.email || 'David Rusiah Yunus';
  const creatorName = printData?.createdBy || bkkItem.createdBy || 'Rana Puspita A.';

  // Format creation timestamp to: DD/MM/YYYY HH:mm:ss
  const formatTimestamp = (rawTs) => {
    if (!rawTs) {
      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      return `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
    }
    const d = new Date(rawTs.includes('T') ? rawTs : rawTs.replace(' ', 'T'));
    if (!isNaN(d.getTime())) {
      const pad = (n) => String(n).padStart(2, '0');
      return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    }
    return rawTs;
  };

  const createdTimestampFormatted = formatTimestamp(printData?.timestamp || bkkItem.timestamp || bkkItem.created_at);

  const handlePrint = () => {
    if (!canPrint) {
      return;
    }
    if (bkkItem?.id && recordBkkPrint) {
      recordBkkPrint(bkkItem.id);
    }
    setTimeout(() => {
      window.print();
    }, 100);
  };

  const adjustments = Array.isArray(printData?.adjustments)
    ? printData.adjustments
    : (Array.isArray(bkkItem?.adjustments) ? bkkItem.adjustments : []);
  const totalAdjustment = Number(printData?.totalAdjustment ?? bkkItem?.totalAdjustment ?? 0);
  const grandTotalAmount = Number(printData?.totalNetto ?? printData?.totalAmount ?? bkkItem.amount ?? 0);
  const amountInWords = terbilangRupiah(grandTotalAmount);

  // Helper format currency preserving exact decimals (no rounding)
  const formatIdr = (val) => formatCurrencyExact(val, 2, 'IDR');

  // Resolve Material Name for table sub-header
  const rawMaterial = printData?.transactions?.[0]?.material || bkkItem.material || 'LIMESTONE';
  const cleanMaterial = rawMaterial
    .replace(/\s*\(Curah\)/i, '')
    .replace(/\s*\(Padat\)/i, '')
    .trim()
    .toUpperCase();
  const materialTitle = `${cleanMaterial} | CURAH`;

  // Supplier details
  const supplierName = printData?.supplier?.name || bkkItem.perusahaan || 'PAK TEGUH (BARU)';
  const supplierBank = printData?.supplier?.bank || 'BCA';
  const supplierNoRek = printData?.supplier?.noRekening || '7415250533';
  const atasNama = printData?.supplier?.atasNama || 'EKO WAHYUDI PRAYOGO';
  const penerima = printData?.supplier?.penerima || atasNama;
  const financeRef = bkkItem?.financeCommandRef || printData?.financeCommandRef || '';
  const journalRef = bkkItem?.journalCommandRef || printData?.journalCommandRef || '';
  const isApproved =
    ['approved', 'paid'].includes(String(bkkItem?.status || printData?.status || '').toLowerCase()) ||
    bkkItem?.statusBayar === 'Lunas';
  const approvedByName = isApproved ? (bkkItem?.approvedBy || printData?.approvedBy || '') : '';

  const stage1Done = Boolean(bkkItem?.bookkeepingStage1Done);
  const stage1By = stage1Done ? (bkkItem?.bookkeepingStage1By || '') : '';
  const stage1Date = stage1Done ? (bkkItem?.tanggalPembukuanTahap1 || '') : '';

  const stage2Done = Boolean(bkkItem?.bookkeepingStage2Done);
  const stage2By = stage2Done ? (bkkItem?.bookkeepingStage2By || '') : '';
  const stage2Date = stage2Done ? (bkkItem?.tanggalPembukuanTahap2 || '') : '';

  const isFinanceSettled = isApproved || Boolean(bkkItem?.financeApprovedBy && bkkItem?.financePaidDate);
  const kasirApprovedBy = isFinanceSettled
    ? (bkkItem?.financeApprovedBy || bkkItem?.approvedBy || printData?.approvedBy || '')
    : '';
  const kasirPaidDate = isFinanceSettled
    ? (bkkItem?.financePaidDate || bkkItem?.tanggalLunas || '')
    : '';
  const rekCombined = atasNama === penerima ? `${atasNama} - ${penerima}` : `${atasNama} - ${penerima}`;

  // Cash-Out details
  const coNumber = printData?.coNumber || bkkItem.kodeTransaksi || bkkItem.id;
  const customerName = printData?.customer || bkkItem.customer || bkkItem.perusahaan || 'NUTRIPRO PRIMA ASIA, PT';
  const poNumber = printData?.poNumber || bkkItem.poNumber || '-';
  const poType = printData?.poType || 'MATERIAL + JASA ANGKUT';

  const modalContent = (
    <div className="bkk-print-modal-overlay fixed inset-0 z-[70] overflow-y-auto bg-black/85 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      {/* ── MODAL CONTAINER (max-w-5xl ensures comfortable viewport framing for 210mm A4 sheet) ── */}
      <div className="bkk-print-modal-container bg-[#14171A] border border-[#2A2E33] rounded-2xl w-full max-w-5xl max-h-[96vh] flex flex-col shadow-2xl overflow-hidden">
        
        {/* Modal Action Bar (Hidden in Print) */}
        <div className="bkk-modal-action-bar p-3 sm:p-4 bg-[#181B1E] border-b border-[#24282C] flex items-center justify-between gap-3 shrink-0 print:hidden">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#F4511E]/15 text-[#F4511E] flex items-center justify-center shrink-0">
              <Printer className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-white leading-tight">
                  {tr('Dokumen Cash-Out (Keperluan Internal)', 'Cash-Out Document (Internal Use)')}
                </h2>
                <span className="hidden sm:inline-block px-2 py-0.5 rounded text-[10px] font-mono bg-[#202428] text-neutral-300 border border-[#2E3339]">
                  A4 &bull; 210 &times; 297 mm
                </span>
              </div>
              <p className="text-[11px] font-mono text-neutral-400 mt-0.5">
                {coNumber} &bull; {customerName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!canPrint && (
              <div className="px-2.5 py-1 rounded-lg bg-rose-950/40 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-1.5 font-medium">
                <Lock className="w-3.5 h-3.5 text-rose-400" />
                <span className="hidden md:inline">{tr('Dokumen Ditolak / Ditarik', 'Document Rejected / Withdrawn')}</span>
              </div>
            )}
            {canPrint && isPendingApproval && (
              <div className="px-2.5 py-1 rounded-lg bg-amber-950/40 border border-amber-500/40 text-amber-300 text-xs flex items-center gap-1.5 font-mono font-bold">
                <span>{tr('MENUNGGU APPROVAL', 'PENDING APPROVAL')}</span>
              </div>
            )}
            <button
              type="button"
              onClick={handlePrint}
              disabled={loading || !canPrint}
              className={`px-3.5 py-1.5 sm:px-4 sm:py-2 rounded-xl text-white text-xs font-bold transition-all shadow-md flex items-center gap-2 ${
                canPrint
                  ? 'bg-[#F4511E] hover:bg-[#E04418] shadow-[#F4511E]/20 cursor-pointer'
                  : 'bg-neutral-800 text-neutral-400 border border-neutral-700 opacity-50 cursor-not-allowed shadow-none'
              }`}
              title={canPrint ? tr('Cetak Dokumen', 'Print Document') : tr('Pencetakan tidak diizinkan untuk BKK ditolak/ditarik', 'Printing is locked for rejected/withdrawn Cash Out')}
            >
              {canPrint ? (
                <Printer className="w-3.5 h-3.5" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-rose-400" />
              )}
              <span>{canPrint ? tr('Cetak Dokumen', 'Print Document') : tr('Pencetakan Terkunci', 'Printing Locked')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-xl bg-[#202428] hover:bg-[#2A2E34] text-neutral-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              title={tr('Tutup', 'Close')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Scrollable Body */}
        <div className="bkk-print-modal-body flex-1 overflow-auto p-4 sm:p-8 bg-[#0B0D0F] flex justify-center items-start">
          {loading && !printData ? (
            <div className="py-24 text-center font-mono text-xs text-neutral-400 space-y-2">
              <div className="w-6 h-6 border-2 border-[#F4511E] border-t-transparent rounded-full animate-spin mx-auto" />
              <div>{tr('Memuat data transaksi dan rincian Bukti Kas Keluar...', 'Loading transaction data and Cash Out details...')}</div>
            </div>
          ) : (
            /* ══════════════════════════════════════════════════════════════════
               PRINTABLE DOCUMENT CANVAS (Exact 1:1 Replica of Standard A4)
               - Paper size: 210mm × 297mm (Standard A4 Portrait)
               - Balanced, symmetrical print margins: exactly 15mm on all 4 sides
               - Inner printable width: 180mm (210mm - 30mm)
               ══════════════════════════════════════════════════════════════════ */
            <div
              id="printable-bkk-document"
              ref={printAreaRef}
              className="bg-white text-black shadow-2xl font-sans leading-normal select-text shrink-0 print:shadow-none print:rounded-none"
              style={{
                width: '210mm',
                minHeight: '297mm',
                padding: '15mm',
                boxSizing: 'border-box',
                color: '#000000',
                fontFamily: 'Arial, Helvetica, sans-serif',
              }}
            >
              {/* 1. DOCUMENT TITLE (Left-aligned, Heavy Bold Sans-Serif) */}
              <div className="flex items-center justify-between gap-4 mb-6">
                <h1 className="text-xl sm:text-[22px] font-black tracking-tight text-black uppercase leading-none">
                  {tr('BUKTI KAS KELUAR (KEPERLUAN INTERNAL)', 'CASH OUT (INTERNAL USE)')}
                </h1>
                {isPendingApproval && (
                  <span className="px-2.5 py-1 border border-black text-[10px] font-bold uppercase tracking-wider text-black">
                    {tr('MENUNGGU APPROVAL', 'PENDING APPROVAL')}
                  </span>
                )}
              </div>

              {/* 2. TOP INFORMATION SECTION (Two Columns with Slanted Badges) */}
              <div className="grid grid-cols-2 gap-8 mb-6">
                
                {/* Left Column: PEMBAYARAN */}
                <div>
                  <div
                    className="inline-block bg-[#545A64] text-white font-extrabold text-[11px] px-4 py-0.5 tracking-wider uppercase mb-2"
                    style={{ clipPath: 'polygon(0 0, 100% 0, calc(100% - 14px) 100%, 0 100%)' }}
                  >
                    {tr('PEMBAYARAN', 'PAYMENT')}
                  </div>

                  <table className="w-full text-xs text-black border-collapse mt-1">
                    <tbody>
                      <tr>
                        <td className="w-24 py-0.5 text-black font-semibold whitespace-nowrap">{tr('Pemasok', 'Supplier')}</td>
                        <td className="w-3 text-center py-0.5 font-semibold">:</td>
                        <td className="py-0.5 text-black font-semibold uppercase">{supplierName}</td>
                      </tr>
                      <tr>
                        <td className="py-0.5 text-black font-semibold whitespace-nowrap">{tr('Ke Rekening', 'To Account')}</td>
                        <td className="text-center py-0.5 font-semibold">:</td>
                        <td className="py-0.5 text-black font-semibold font-mono">{supplierBank} - {supplierNoRek}</td>
                      </tr>
                      <tr>
                        <td className="py-0.5 text-black font-semibold align-top leading-tight whitespace-nowrap">
                          <div>{tr('Rek. A/N -', 'Acct. Name -')}</div>
                          <div>{tr('Dibayar ke', 'Paid To')}</div>
                        </td>
                        <td className="text-center py-0.5 font-semibold align-top">:</td>
                        <td className="py-0.5 text-black font-semibold uppercase align-top leading-tight">
                          {rekCombined}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Right Column: DETAIL CO */}
                <div>
                  <div
                    className="inline-block bg-[#545A64] text-white font-extrabold text-[11px] px-4 py-0.5 tracking-wider uppercase mb-2"
                    style={{ clipPath: 'polygon(0 0, 100% 0, calc(100% - 14px) 100%, 0 100%)' }}
                  >
                    {tr('DETAIL TRANSAKSI', 'TRANSACTION DETAILS')}
                  </div>

                  <table className="w-full text-xs text-black border-collapse mt-1">
                    <tbody>
                      <tr>
                        <td className="w-20 py-0.5 text-black font-semibold whitespace-nowrap">{tr('No. Bukti', 'Cash Out No.')}</td>
                        <td className="w-3 text-center py-0.5 font-semibold">:</td>
                        <td className="py-0.5 text-black font-semibold font-mono">{coNumber}</td>
                      </tr>
                      <tr>
                        <td className="py-0.5 text-black font-semibold whitespace-nowrap">{tr('Pelanggan', 'Customer')}</td>
                        <td className="text-center py-0.5 font-semibold">:</td>
                        <td className="py-0.5 text-black font-semibold uppercase">{customerName}</td>
                      </tr>
                      <tr>
                        <td className="py-0.5 text-black font-semibold whitespace-nowrap">{tr('No. PO', 'PO No.')}</td>
                        <td className="text-center py-0.5 font-semibold">:</td>
                        <td className="py-0.5 text-black font-semibold font-mono">{poNumber}</td>
                      </tr>
                      <tr>
                        <td className="py-0.5 text-black font-semibold whitespace-nowrap">{tr('Jenis PO', 'PO Type')}</td>
                        <td className="text-center py-0.5 font-semibold">:</td>
                        <td className="py-0.5 text-black font-semibold uppercase">{poType}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

              </div>

              {/* 3. TRANSACTION DETAILS TABLE */}
              <div className="mb-6">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-t-2 border-b-2 border-black font-black text-black">
                      <th className="py-1.5 px-1 text-left w-[26%] font-extrabold">{tr('Item# / Deskripsi', 'Item# / Description')}</th>
                      <th className="py-1.5 px-1 text-center w-[14%] font-extrabold">{tr('Tgl Nota', 'Nota Date')}</th>
                      <th className="py-1.5 px-1 text-center w-[14%] font-extrabold">{tr('Tgl Biaya', 'Expense Date')}</th>
                      <th className="py-1.5 px-1 text-right w-[16%] font-extrabold">{tr('Harga Satuan', 'Unit Price')}</th>
                      <th className="py-1.5 px-1 text-right w-[11%] font-extrabold">{tr('Qty (CBM)', 'Qty (CBM)')}</th>
                      <th className="py-1.5 px-1 text-right w-[19%] font-extrabold">{tr('Jumlah', 'Amount')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* Material Item Row */}
                    <tr>
                      <td colSpan={6} className="pt-2 pb-1 px-1 font-bold text-black uppercase tracking-tight text-xs">
                        {materialTitle}
                      </td>
                    </tr>

                    {/* Distinct Delivery / GI Rows */}
                    {printData?.transactions?.map((item, idx) => {
                      const { notaDate, expenseDate } = deriveGiDates({
                        notaDate: item.notaDate,
                        tanggalGi: item.tanggalJurnal || item.tanggal,
                      });
                      const rowLabel = item.nomorNota && item.nomorNota !== '-'
                        ? `${item.nomorNota}${item.nopol && item.nopol !== '-' ? ` (${item.nopol})` : ''}`
                        : (item.description || item.tanggal || item.tanggalJurnal || '-');
                      const rowAmount = item.subtotal ?? item.amount ?? item.jumlahBruto ?? 0;
                      const jasaAmt = Number(item.jasaAngkutAmount || 0);
                      const rootAmt = item.rootAmount !== undefined ? Number(item.rootAmount) : (rowAmount - jasaAmt);
                      return (
                        <tr key={item.id || item.tanggal || idx}>
                          <td className="py-1 px-1 text-left font-mono font-medium text-black">
                            <div>{rowLabel}</div>
                            {jasaAmt > 0 && (
                              <div className="text-[9px] text-neutral-700 font-normal">
                                Mat: {formatIdr(rootAmt)} + Jasa: {formatIdr(jasaAmt)}
                              </div>
                            )}
                          </td>
                          <td className="py-1 px-1 text-center font-mono text-black whitespace-nowrap align-top">
                            {notaDate ? formatDate(notaDate) : '-'}
                          </td>
                          <td className="py-1 px-1 text-center font-mono text-black whitespace-nowrap align-top">
                            {expenseDate ? formatDate(expenseDate) : '-'}
                          </td>
                          <td className="py-1 px-1 text-right font-mono font-bold text-black whitespace-nowrap align-top">
                            {formatIdr(item.hargaSatuan)}
                          </td>
                          <td className="py-1 px-1 text-right font-mono font-bold text-black whitespace-nowrap align-top">
                            {(Number(item.volume) || 0).toFixed(2)}
                          </td>
                          <td className="py-1 px-1 text-right font-mono font-bold text-black whitespace-nowrap align-top">
                            {formatIdr(rowAmount)}
                          </td>
                        </tr>
                      );
                    })}

                    {/* Description Adjustments (Deductions / Additions) */}
                    {adjustments.length > 0 && (
                      <>
                        <tr>
                          <td colSpan={6} className="pt-2.5 pb-1 px-1 font-bold text-black uppercase tracking-tight text-[11px] border-t border-dashed border-neutral-400">
                            {tr('PENYESUAIAN (POTONGAN / TAMBAHAN)', 'ADJUSTMENTS (DEDUCTION / ADDITION)')}
                          </td>
                        </tr>
                        {adjustments.map((adj, idx) => {
                          const isDed = adj.type === 'deduction';
                          const sign = isDed ? '-' : '+';
                          const opSym = adj.operator === 'x' ? '×' : (adj.operator || '×');
                          return (
                            <tr key={adj.id || `adj-${idx}`}>
                              <td className="py-1 px-1 text-left font-mono text-black">
                                <div>
                                  [{isDed ? tr('POTONGAN', 'DEDUCTION') : tr('TAMBAHAN', 'ADDITION')}] {adj.deskripsi || '-'}
                                </div>
                                {adj.periode && (
                                  <div className="text-[9px] text-neutral-700">
                                    {tr('Periode:', 'Period:')} {adj.periode}
                                  </div>
                                )}
                              </td>
                              <td className="py-1 px-1 text-center font-mono text-black whitespace-nowrap align-top">
                                -
                              </td>
                              <td className="py-1 px-1 text-center font-mono text-black whitespace-nowrap align-top">
                                {adj.periode || '-'}
                              </td>
                              <td className="py-1 px-1 text-right font-mono font-bold text-black whitespace-nowrap align-top">
                                {opSym} {formatIdr(adj.price)}
                              </td>
                              <td className="py-1 px-1 text-right font-mono font-bold text-black whitespace-nowrap align-top">
                                {formatExactNumber(adj.quantity)}
                              </td>
                              <td className="py-1 px-1 text-right font-mono font-bold text-black whitespace-nowrap align-top">
                                {sign} {formatIdr(adj.amount)}
                              </td>
                            </tr>
                          );
                        })}
                      </>
                    )}

                    {/* Total Summary Row with Gray Shading */}
                    {(() => {
                      const txList = printData?.transactions || [];
                      const txVolSum = txList.reduce((s, x) => s + (Number(x.volume) || 0), 0);
                      const txJasaSum = txList.reduce((s, x) => s + (Number(x.jasaAngkutAmount) || 0), 0);
                      const txRootSum = txList.reduce((s, x) => s + (x.rootAmount !== undefined ? Number(x.rootAmount) : (Number(x.subtotal ?? x.amount ?? 0) - Number(x.jasaAngkutAmount || 0))), 0);
                      return (
                        <tr className="bg-[#EAECEF] border-t border-neutral-300 font-extrabold text-black">
                          <td colSpan={4} className="py-2 px-2 text-right uppercase text-[10px] leading-tight">
                            <div>
                              {tr(`JUMLAH PEMBAYARAN (${txList.length} GI)`, `PAYMENT AMOUNT (${txList.length} ${txList.length === 1 ? 'GI' : 'GIs'})`)}
                            </div>
                            {(txJasaSum > 0 || adjustments.length > 0) && (
                              <div className="text-[9px] font-mono font-semibold text-neutral-700 normal-case">
                                {txJasaSum > 0 ? `Mat: ${formatIdr(txRootSum)} + Jasa: ${formatIdr(txJasaSum)}` : ''}
                                {txJasaSum > 0 && adjustments.length > 0 ? ' | ' : ''}
                                {adjustments.length > 0 ? `${tr('Penyesuaian:', 'Adj:')} ${totalAdjustment > 0 ? '+' : ''}${formatIdr(totalAdjustment)}` : ''}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-1 text-right font-mono font-black text-[11px] text-black whitespace-nowrap">
                            {txVolSum.toFixed(2)}
                          </td>
                          <td className="py-2 px-1 text-right font-mono font-black text-xs text-black whitespace-nowrap">
                            {formatIdr(grandTotalAmount)}
                          </td>
                        </tr>
                      );
                    })()}
                  </tbody>
                </table>
              </div>

              {/* 4. TERBILANG SECTION */}
              <div className="mb-6">
                <div
                  className="inline-block bg-[#545A64] text-white font-extrabold text-[11px] px-4 py-0.5 tracking-wider uppercase mb-1.5"
                  style={{ clipPath: 'polygon(0 0, 100% 0, calc(100% - 14px) 100%, 0 100%)' }}
                >
                  {tr('TERBILANG', 'AMOUNT IN WORDS')}
                </div>
                <div className="font-bold text-xs sm:text-[13px] text-black mt-1">
                  {amountInWords}
                </div>
              </div>

              {/* 5. APPROVAL & SIGNATURE SECTION (5 Columns, PEMBUKUAN split vertically) */}
              <div className="mb-3">
                <table className="w-full border border-black border-collapse text-center table-fixed">
                  <thead>
                    <tr className="border-b border-black font-extrabold text-[11px] uppercase">
                      <th colSpan={2} className="py-1 border-r border-black font-black w-[20%] text-center align-middle">
                        {tr('PEMBUKUAN', 'BOOKKEEPING')}
                      </th>
                      <th className="py-1 border-r border-black font-black w-[20%] text-center align-middle">
                        {tr('MENGETAHUI', 'ACKNOWLEDGED')}
                      </th>
                      <th className="py-1 border-r border-black font-black w-[20%] text-center align-middle">
                        {tr('MENYETUJUI', 'APPROVED BY')}
                      </th>
                      <th className="py-1 border-r border-black font-black w-[20%] text-center align-middle">
                        {tr('KASIR', 'CASHIER')}
                      </th>
                      <th className="py-1 font-black w-[20%] text-center align-middle">
                        {tr('PENERIMA', 'RECIPIENT')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="h-12 border-r border-black w-[10%] align-middle text-center px-0.5">
                        {(stage1By || stage1Date) ? (
                          <div className="space-y-0.5">
                            {stage1By && (
                              <span className="text-[8px] leading-tight font-bold text-black uppercase break-words block">
                                {stage1By}
                              </span>
                            )}
                            {stage1Date && (
                              <span className="text-[8px] leading-tight font-mono text-black block">
                                {stage1Date}
                              </span>
                            )}
                          </div>
                        ) : null}
                      </td>
                      <td className="h-12 border-r border-black w-[10%] align-middle text-center px-0.5">
                        {(stage2By || stage2Date) ? (
                          <div className="space-y-0.5">
                            {stage2By && (
                              <span className="text-[8px] leading-tight font-bold text-black uppercase break-words block">
                                {stage2By}
                              </span>
                            )}
                            {stage2Date && (
                              <span className="text-[8px] leading-tight font-mono text-black block">
                                {stage2Date}
                              </span>
                            )}
                          </div>
                        ) : null}
                      </td>
                      <td className="h-12 border-r border-black w-[20%]"></td>
                      <td className="h-12 border-r border-black w-[20%] align-middle text-center px-1">
                        {approvedByName ? (
                          <span className="text-[10px] leading-tight font-bold text-black uppercase break-words block">
                            {approvedByName}
                          </span>
                        ) : null}
                      </td>
                      <td className="h-12 border-r border-black w-[20%] align-middle text-center px-1">
                        {(kasirApprovedBy || kasirPaidDate) ? (
                          <div className="space-y-0.5">
                            {kasirApprovedBy && (
                              <span className="text-[9px] leading-tight font-bold text-black uppercase break-words block">
                                {kasirApprovedBy}
                              </span>
                            )}
                            {kasirPaidDate && (
                              <span className="text-[8px] leading-tight font-mono text-black block">
                                {kasirPaidDate}
                              </span>
                            )}
                          </div>
                        ) : null}
                      </td>
                      <td className="h-12 w-[20%]"></td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* 6. AUDIT PRINTING METADATA */}
              <div className="text-right text-[10px] text-neutral-800 italic pt-1 font-sans">
                {language === 'en'
                  ? `Printed by: ${printerName}. Created on: ${createdTimestampFormatted} WIB, by ${creatorName}.`
                  : `Dicetak oleh: ${printerName}. Dibuat tanggal: ${createdTimestampFormatted} WIB, oleh ${creatorName}.`}
              </div>

            </div>
          )}
        </div>
      </div>

      {/* ── CSS PRINT STYLESHEET: 100% A4 ALIGNMENT, SYMMETRICAL 15mm MARGINS, ZERO OVERFLOW ── */}
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 0mm;
          }

          html, body {
            margin: 0 !important;
            padding: 0 !important;
            width: 210mm !important;
            height: 297mm !important;
            background: #ffffff !important;
            overflow: visible !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          /* Hide application root completely to avoid layout collision or sidebar offset */
          #root {
            display: none !important;
          }

          /* Hide action bar, buttons, and app elements */
          .bkk-modal-action-bar,
          .print\\:hidden {
            display: none !important;
          }

          /* Neutralize modal wrapper hierarchy */
          .bkk-print-modal-overlay {
            position: static !important;
            display: block !important;
            width: 210mm !important;
            height: 297mm !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            backdrop-filter: none !important;
            overflow: visible !important;
          }

          .bkk-print-modal-container {
            position: static !important;
            display: block !important;
            width: 210mm !important;
            height: auto !important;
            max-width: none !important;
            max-height: none !important;
            margin: 0 !important;
            padding: 0 !important;
            background: transparent !important;
            border: none !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            overflow: visible !important;
          }

          .bkk-print-modal-body {
            position: static !important;
            display: block !important;
            width: 210mm !important;
            height: auto !important;
            margin: 0 !important;
            padding: 0 !important;
            background: transparent !important;
            overflow: visible !important;
          }

          /* Printable document: exact A4 dimensions with symmetrical 15mm margins */
          #printable-bkk-document {
            display: block !important;
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 210mm !important;
            min-height: 297mm !important;
            margin: 0 !important;
            padding: 15mm 15mm 15mm 15mm !important;
            box-sizing: border-box !important;
            background: #ffffff !important;
            color: #000000 !important;
            box-shadow: none !important;
            border-radius: 0 !important;
            border: none !important;
            overflow: visible !important;
            page-break-after: avoid !important;
            page-break-inside: avoid !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
