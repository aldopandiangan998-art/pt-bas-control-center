import { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Lock, Printer, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useApp } from '../../context/AppContext';
import { terbilangRupiah } from '../../utils/formatters';
import { buildQrMatrix } from '../../utils/qrSvg';

const SLANTED_HEADER_STYLE = {
  clipPath: 'polygon(0 0, 100% 0, calc(100% - 14px) 100%, 0 100%)',
};

function formatNumber(val, decimals = 2) {
  return (Number(val) || 0).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatIdr(val) {
  return `IDR ${formatNumber(val, 2)}`;
}

function formatPrintDateTime(rawTs) {
  const pad = (n) => String(n).padStart(2, '0');
  const d = rawTs
    ? new Date(String(rawTs).includes('T') ? rawTs : String(rawTs).replace(' ', 'T'))
    : new Date();
  const target = isNaN(d.getTime()) ? new Date() : d;
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())} ${pad(target.getHours())}:${pad(target.getMinutes())}:${pad(target.getSeconds())}`;
}

function formatTglWkt(rawTs, fallbackDate) {
  if (!rawTs) return fallbackDate || '-';
  const s = String(rawTs).replace('T', ' ');
  return s.slice(0, 16);
}

function buildInitialPrintData(invoiceItem) {
  if (!invoiceItem) return null;
  const vol = Number(invoiceItem.volume ?? invoiceItem.totalVolume) || 0;
  const dpp = Number(invoiceItem.dpp ?? invoiceItem.subtotalJasa) || 0;
  const ppn = Number(invoiceItem.ppnNominal ?? invoiceItem.ppn) || 0;
  const pph = Number(invoiceItem.pphNominal ?? invoiceItem.pph) || 0;
  const total = Number(invoiceItem.amount ?? invoiceItem.totalTagihan) || (dpp + ppn - pph);

  const lines = Array.isArray(invoiceItem.lines) ? invoiceItem.lines.filter((l) => l.aktif !== 0) : [];
  const deliveryDates = [...new Set(lines.map((l) => l.tanggalJurnal).filter(Boolean))].sort();
  if (deliveryDates.length === 0 && invoiceItem.tanggal) {
    deliveryDates.push(invoiceItem.tanggal);
  }

  return {
    invoiceId: invoiceItem.id,
    invoiceNumber: invoiceItem.nomorInvoice || invoiceItem.kodeTransaksi || invoiceItem.id,
    nomorInvoice: invoiceItem.nomorInvoice || invoiceItem.kodeTransaksi || invoiceItem.id,
    tanggal: invoiceItem.tanggal || new Date().toISOString().slice(0, 10),
    createdAt: invoiceItem.createdAt || invoiceItem.timestamp || invoiceItem.created_at,
    createdBy: invoiceItem.createdBy || 'Admin',
    approvedBy: invoiceItem.approvedBy || 'DAVID RUSIAH YUNUS',
    status: invoiceItem.status,
    statusBayar: invoiceItem.statusBayar,
    nomorRO: invoiceItem.nomorRO || '-',
    poNumber: invoiceItem.poNumber || invoiceItem.nomorPoCustomer || '-',
    jenisPO:
      invoiceItem.jenisRO === 'JASA_ANGKUT_MATERIAL'
        ? 'MATERIAL + JASA ANGKUT'
        : String(invoiceItem.jenisRO || 'MATERIAL + JASA ANGKUT').replace(/_/g, ' '),
    bentukMuatan: invoiceItem.bentukMuatan || 'CURAH',
    material: invoiceItem.material || 'SIRTU',
    jatuhTempo: invoiceItem.roTop || '-',
    company: {
      name: invoiceItem.rekeningAtasNama || 'PT BERKAH ALAM SEMESTA',
    },
    customer: {
      id: invoiceItem.customerId,
      name: invoiceItem.customer || invoiceItem.perusahaan || invoiceItem.customerNama || '-',
      address: invoiceItem.customerAddress || invoiceItem.customerAlamat || '-',
      npwp: invoiceItem.npwp || '-',
      phone: invoiceItem.customerTelepon || '-',
    },
    payment: {
      transferMelalui: 'BCA - BANK CENTRAL ASIA',
      atasNama: invoiceItem.rekeningAtasNama || 'PT Berkah Alam Semesta',
      kodeSwift: 'CENAIDJA',
      kodeBank: '014',
      nomorRekening: invoiceItem.kirimKeRekening || '-',
    },
    deliveryDates,
    totalVolume: vol,
    aggregatedItems:
      lines.length > 0
        ? Object.values(
            lines.reduce((acc, l) => {
              const key = `${l.itemType || 'MATERIAL'}::${l.materialNama}`;
              if (!acc[key]) {
                acc[key] = {
                  itemType: l.itemType || 'MATERIAL',
                  materialNama: l.materialNama,
                  hargaSatuan: Number(l.hargaSatuan || 0),
                  volume: 0,
                  dpp: 0,
                  ppnNominal: 0,
                  pphNominal: 0,
                };
              }
              acc[key].volume += Number(l.volume || 0);
              acc[key].dpp += Number(l.dpp || 0);
              acc[key].ppnNominal += Number(l.ppnNominal || 0);
              acc[key].pphNominal += Number(l.pphNominal || 0);
              return acc;
            }, {})
          )
        : [
            {
              itemType: 'MATERIAL',
              materialNama: invoiceItem.material || 'SIRTU',
              hargaSatuan: Number(invoiceItem.hargaSatuan) || 0,
              volume: vol,
              dpp,
              ppnNominal: ppn,
              pphNominal: pph,
            },
          ],
    dpp,
    ppnNominal: ppn,
    pphNominal: pph,
    amount: total,
    jurnalGroups: [],
    rekapitulasiRows: [],
  };
}

function TandaTerimaBlock({
  companyName,
  customerName,
  invNumber,
  grandTotal,
  material,
  bentukMuatan,
  deliveryDatesStr,
  totalVolume,
  invoiceDate,
  creatorName,
}) {
  return (
    <div className="text-[11px] leading-[1.45] text-black">
      {/* Company Kop */}
      <div className="mb-4">
        <div className="text-[13px] font-black text-[#DC2626] uppercase tracking-tight">
          {companyName}
        </div>
        <div className="font-bold text-black text-[11px]">
          General Contractor, Earthworks and Put &amp; Fill
        </div>
        <div className="text-black text-[11px]">
          Jalan Raya Abar-Abir No. 10, Bungah, Gresik
        </div>
      </div>

      {/* Title */}
      <div className="font-bold underline uppercase text-[11px] mb-3 tracking-wide">
        TANDA TERIMA
      </div>

      {/* Details Table */}
      <table className="w-full border-collapse text-[11px] mb-5">
        <tbody>
          <tr>
            <td className="w-28 py-0.5 align-top">Penerima</td>
            <td className="w-4 py-0.5 align-top text-center">:</td>
            <td className="py-0.5 align-top uppercase">{customerName}</td>
          </tr>
          <tr>
            <td className="py-0.5 align-top">Dari</td>
            <td className="py-0.5 align-top text-center">:</td>
            <td className="py-0.5 align-top uppercase">{companyName}</td>
          </tr>
          <tr>
            <td className="py-0.5 align-top">Berupa</td>
            <td className="py-0.5 align-top text-center">:</td>
            <td className="py-0.5 align-top">
              <div>Berkas Tagihan / Invoice</div>
              <table className="border-collapse text-[11px] mt-0.5">
                <tbody>
                  <tr>
                    <td className="w-28 py-0.5">No. Invoice</td>
                    <td className="w-4 py-0.5 text-center">:</td>
                    <td className="py-0.5 font-bold">{invNumber}</td>
                  </tr>
                  <tr>
                    <td className="py-0.5">Nilai Invoice</td>
                    <td className="py-0.5 text-center">:</td>
                    <td className="py-0.5 font-bold">{formatIdr(grandTotal)}</td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>
          <tr>
            <td className="py-0.5 align-top">Lampiran</td>
            <td className="py-0.5 align-top text-center">:</td>
            <td className="py-0.5 align-top">
              Surat Jalan, Data Rekap Pengiriman dan Kuitansi Pembayaran
            </td>
          </tr>
          <tr>
            <td className="py-0.5 align-top">Keterangan</td>
            <td className="py-0.5 align-top text-center">:</td>
            <td className="py-0.5 align-top">
              <div>Pengiriman: {material} {bentukMuatan},</div>
              <div>Tanggal: {deliveryDatesStr},</div>
              <div>Total Kubikasi: {Number(totalVolume || 0).toFixed(2)} m3</div>
            </td>
          </tr>
        </tbody>
      </table>

      {/* Signatures */}
      <div className="grid grid-cols-2 text-center text-[11px] mt-3">
        <div>
          <div className="mb-10">Yang menyerahkan,</div>
          <div className="font-medium">{creatorName}</div>
        </div>
        <div>
          <div className="text-[11px] mb-0.5">Gresik, {invoiceDate}</div>
          <div className="mb-10">Yang menerima,</div>
          <div>..................</div>
        </div>
      </div>
    </div>
  );
}

export default function InvoicePrintModal({
  isOpen = true,
  open,
  onClose,
  invoiceItem: propInvoiceItem,
  invoice: propInvoice,
}) {
  const effectiveIsOpen = isOpen !== undefined ? isOpen : open !== undefined ? open : true;
  const invoiceItem = propInvoiceItem || propInvoice;
  const { currentUser } = useAuth();
  const { fetchInvoicePrintData, recordInvoicePrint } = useData();
  const { language } = useApp();
  const tr = (id, en) => (language === 'en' ? en : id);
  const [printData, setPrintData] = useState(() => buildInitialPrintData(invoiceItem));
  const [loading, setLoading] = useState(false);
  const printAreaRef = useRef(null);

  useEffect(() => {
    if (effectiveIsOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [effectiveIsOpen]);

  const invoiceItemId = invoiceItem?.id;

  useEffect(() => {
    if (!effectiveIsOpen || !invoiceItemId) {
      return undefined;
    }

    let cancelled = false;
    setPrintData((prev) => (prev?.invoiceId === invoiceItemId ? prev : buildInitialPrintData(invoiceItem)));

    (async () => {
      try {
        setLoading(true);
        const data = await fetchInvoicePrintData(invoiceItemId);
        if (!cancelled && data) {
          setPrintData(data);
        }
      } catch (err) {
        console.error('Error fetching Invoice print data:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveIsOpen, invoiceItemId, fetchInvoicePrintData]);

  const invNumber = printData?.invoiceNumber || invoiceItem?.nomorInvoice || '-';
  const customerName = printData?.customer?.name || invoiceItem?.customer || '-';
  const poNumber = printData?.poNumber || invoiceItem?.poNumber || '-';
  const grandTotalAmount = Number(printData?.amount ?? invoiceItem?.amount ?? 0);

  const qrMatrix = useMemo(() => {
    const payload = JSON.stringify({
      inv: invNumber,
      po: poNumber,
      customer: customerName,
      total: Math.round(grandTotalAmount),
    });
    return buildQrMatrix(payload);
  }, [invNumber, poNumber, customerName, grandTotalAmount]);

  if (!effectiveIsOpen || !invoiceItem) return null;

  const statusStr = String(invoiceItem?.status || printData?.status || '').toLowerCase();
  const isPendingApproval = ['pending', 'pending_approval', 'menunggu_approval'].includes(statusStr);
  const canPrint =
    isPendingApproval ||
    ['approved', 'pending_verification', 'revision_required', 'paid'].includes(statusStr) ||
    String(invoiceItem?.statusBayar || '').toLowerCase() === 'lunas';

  const handlePrint = () => {
    if (!canPrint) return;
    if (invoiceItem?.id && recordInvoicePrint) {
      recordInvoicePrint(invoiceItem.id);
    }
    setTimeout(() => {
      window.print();
    }, 100);
  };

  const companyName = String(printData?.company?.name || 'PT BERKAH ALAM SEMESTA').toUpperCase();
  const creatorName = printData?.createdBy || invoiceItem.createdBy || 'Admin Penjualan';
  const approverName = String(
    printData?.approvedBy || invoiceItem.approvedBy || 'DAVID RUSIAH YUNUS'
  ).toUpperCase();
  const printerName = currentUser?.name || 'Admin';
  const printedAtFormatted = formatPrintDateTime();

  const invoiceDate = printData?.tanggal || invoiceItem.tanggal || '-';
  const tglWkt = formatTglWkt(printData?.createdAt || invoiceItem.createdAt, invoiceDate);
  const jenisPO = printData?.jenisPO || 'MATERIAL + JASA ANGKUT';
  const bentukMuatan = printData?.bentukMuatan || 'CURAH';
  const materialLabel = printData?.material || 'SIRTU';
  const jatuhTempo = printData?.jatuhTempo || '-';
  const customerAddress = printData?.customer?.address || '-';

  const deliveryDates = printData?.deliveryDates || [];
  const deliveryDatesStr = deliveryDates.length > 0 ? deliveryDates.join(', ') : invoiceDate;
  const totalVolume = Number(printData?.totalVolume ?? invoiceItem.volume ?? 0);

  const aggregatedItems = printData?.aggregatedItems || [];
  const subtotalDpp = Number(printData?.dpp ?? invoiceItem.dpp ?? 0);
  const ppnVal = Number(printData?.ppnNominal ?? invoiceItem.ppn ?? 0);
  const pphVal = Number(printData?.pphNominal ?? invoiceItem.pph ?? 0);
  const roundedGrandTotal = Math.round(grandTotalAmount);
  const amountInWords = terbilangRupiah(roundedGrandTotal);

  const payment = printData?.payment || {};
  const jurnalGroups = printData?.jurnalGroups || [];
  const rekapRows = printData?.rekapitulasiRows || [];

  const recapTotals = rekapRows.reduce(
    (acc, r) => ({
      rit: acc.rit + Number(r.rit || 0),
      cbm: acc.cbm + Number(r.cbm || 0),
      totalMaterial: acc.totalMaterial + Number(r.totalMaterial || 0),
      totalJasa: acc.totalJasa + Number(r.totalJasa || 0),
      ppnNominal: acc.ppnNominal + Number(r.ppnNominal || 0),
      pph23JasaNominal: acc.pph23JasaNominal + Number(r.pph23JasaNominal || 0),
      diterima: acc.diterima + Number(r.diterima || 0),
    }),
    { rit: 0, cbm: 0, totalMaterial: 0, totalJasa: 0, ppnNominal: 0, pph23JasaNominal: 0, diterima: 0 }
  );

  const modalContent = (
    <div className="bkk-print-modal-overlay fixed inset-0 z-[70] overflow-y-auto bg-black/85 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bkk-print-modal-container bg-[#14171A] border border-[#2A2E33] rounded-2xl w-full max-w-6xl max-h-[96vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Modal Action Bar */}
        <div className="bkk-modal-action-bar p-3 sm:p-4 bg-[#181B1E] border-b border-[#24282C] flex items-center justify-between gap-3 shrink-0 print:hidden">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#F4511E]/15 text-[#F4511E] flex items-center justify-center shrink-0">
              <Printer className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-white leading-tight">
<<<<<<< HEAD
                  {tr('Template Cetak Faktur Invoice Penjualan', 'Sales Invoice Print Template')}
=======
                  Template Cetak Berkas Tagihan Invoice
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
                </h2>
                <span className="hidden sm:inline-block px-2 py-0.5 rounded text-[10px] font-mono bg-[#202428] text-neutral-300 border border-[#2E3339]">
                  A4 &bull; Tanda Terima, Invoice, Jurnal SJ, Rekap &amp; Kuitansi
                </span>
              </div>
              <p className="text-[11px] font-mono text-neutral-400 mt-0.5">
                {invNumber} &bull; {customerName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!canPrint && (
              <div className="px-2.5 py-1 rounded-lg bg-rose-950/40 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-1.5 font-medium">
                <Lock className="w-3.5 h-3.5 text-rose-400" />
                <span className="hidden md:inline">Dokumen Ditolak / Ditarik</span>
              </div>
            )}
            {canPrint && isPendingApproval && (
              <div className="px-2.5 py-1 rounded-lg bg-amber-950/40 border border-amber-500/40 text-amber-300 text-xs flex items-center gap-1.5 font-mono font-bold">
                <span>MENUNGGU APPROVAL</span>
              </div>
            )}
            <button
              type="button"
              onClick={handlePrint}
<<<<<<< HEAD
              disabled={loading}
              className="px-3.5 py-1.5 sm:px-4 sm:py-2 rounded-xl bg-[#F4511E] hover:bg-[#E04418] text-white text-xs font-bold transition-all shadow-md shadow-[#F4511E]/20 flex items-center gap-2 cursor-pointer disabled:opacity-50"
              title={tr('Cetak Dokumen', 'Print Document')}
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{tr('Cetak Invoice', 'Print Invoice')}</span>
=======
              disabled={loading || !canPrint}
              className={`px-3.5 py-1.5 sm:px-4 sm:py-2 rounded-xl text-white text-xs font-bold transition-all shadow-md flex items-center gap-2 ${
                canPrint
                  ? 'bg-[#F4511E] hover:bg-[#E04418] shadow-[#F4511E]/20 cursor-pointer'
                  : 'bg-neutral-800 text-neutral-400 border border-neutral-700 opacity-50 cursor-not-allowed shadow-none'
              }`}
              title={canPrint ? 'Cetak Dokumen' : 'Pencetakan tidak diizinkan untuk Invoice ditolak/ditarik'}
            >
              {canPrint ? <Printer className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5 text-rose-400" />}
              <span>{canPrint ? 'Cetak Invoice' : 'Pencetakan Terkunci'}</span>
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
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

        {/* Scrollable Preview Area */}
        <div
          ref={printAreaRef}
          className="bkk-print-modal-body flex-1 overflow-auto p-4 sm:p-8 bg-[#0B0D0F] flex flex-col items-center gap-6"
        >
          {loading && !printData ? (
            <div className="py-24 text-center font-mono text-xs text-neutral-400 space-y-2">
              <div className="w-6 h-6 border-2 border-[#F4511E] border-t-transparent rounded-full animate-spin mx-auto" />
              <div>{tr('Memuat data rincian Faktur Invoice...', 'Loading Sales Invoice details...')}</div>
            </div>
          ) : (
<<<<<<< HEAD
            /* ══════════════════════════════════════════════════════════════════
               PRINTABLE DOCUMENT CANVAS (Standard A4 Portrait)
               ══════════════════════════════════════════════════════════════════ */
            <div
              id="printable-invoice-document"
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
              {/* 1. KOP SURAT PT BAS */}
              <div className="border-b-2 border-black pb-4 mb-6">
                <div className="flex items-start justify-between">
                  <div>
                    <h1 className="text-xl sm:text-2xl font-black text-black tracking-tight leading-none uppercase">
                      PT. BERKAH ALAM SEMESTA
                    </h1>
                    <p className="text-xs text-neutral-700 mt-1">
                      General Trading, Supplier Pasir, Sirtu, Limestone, & Material Tambang
                    </p>
                    <p className="text-[11px] text-neutral-600">
                      Office: Kawasan Industri & Pergudangan Tambak Langon Indah, Surabaya | Telp: (031) 7490001
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="inline-block px-3 py-1 bg-black text-white font-mono font-bold text-xs uppercase tracking-widest rounded-sm">
                      {tr('FAKTUR INVOICE', 'SALES INVOICE')}
                    </span>
                    <div className="text-xs font-mono font-bold mt-2 text-neutral-900">
                      NO: {invNumber}
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. INVOICE META & BILL TO SECTION */}
              <div className="grid grid-cols-2 gap-8 mb-6 text-xs">
                {/* Left: Pelanggan (Bill To) */}
                <div className="border border-neutral-300 rounded p-3">
                  <div className="font-bold uppercase tracking-wider text-neutral-500 text-[10px] mb-1.5 border-b pb-1">
                    {tr('TAGIHAN KEPADA (CUSTOMER)', 'BILL TO (CUSTOMER)')}
                  </div>
                  <div className="font-bold text-sm text-black mb-1">{customerName}</div>
                  <div className="text-neutral-700 text-[11px] space-y-0.5">
                    <div><span className="font-semibold">{tr('Alamat:', 'Address:')}</span> {printData?.customer?.address || '-'}</div>
                    <div><span className="font-semibold">NPWP:</span> {printData?.customer?.npwp || '-'}</div>
                    <div><span className="font-semibold">{tr('Telepon:', 'Phone:')}</span> {printData?.customer?.phone || '-'}</div>
                  </div>
                </div>

                {/* Right: Order & Invoice Reference */}
                <div className="border border-neutral-300 rounded p-3">
                  <div className="font-bold uppercase tracking-wider text-neutral-500 text-[10px] mb-1.5 border-b pb-1">
                    {tr('DETAIL PESANAN & TRANSAKSI', 'ORDER & TRANSACTION DETAILS')}
=======
            <>
              {/* ════════════════════════════════════════════════════════════════
                  PAGE 1: TANDA TERIMA (2 Identical Receipts on A4 Portrait)
                 ════════════════════════════════════════════════════════════════ */}
              <div
                className="invoice-print-sheet invoice-page-portrait bg-white text-black shadow-2xl select-text shrink-0 flex flex-col justify-center gap-8"
                style={{
                  width: '210mm',
                  minHeight: '297mm',
                  padding: '14mm 15mm',
                  boxSizing: 'border-box',
                  fontFamily: 'Arial, Helvetica, sans-serif',
                }}
              >
                <TandaTerimaBlock
                  companyName={companyName}
                  customerName={customerName}
                  invNumber={invNumber}
                  grandTotal={roundedGrandTotal}
                  material={materialLabel}
                  bentukMuatan={bentukMuatan}
                  deliveryDatesStr={deliveryDatesStr}
                  totalVolume={totalVolume}
                  invoiceDate={invoiceDate}
                  creatorName={creatorName}
                />

                <div className="border-t border-dashed border-neutral-300 print:border-transparent" />

                <TandaTerimaBlock
                  companyName={companyName}
                  customerName={customerName}
                  invNumber={invNumber}
                  grandTotal={roundedGrandTotal}
                  material={materialLabel}
                  bentukMuatan={bentukMuatan}
                  deliveryDatesStr={deliveryDatesStr}
                  totalVolume={totalVolume}
                  invoiceDate={invoiceDate}
                  creatorName={creatorName}
                />
              </div>

              {/* ════════════════════════════════════════════════════════════════
                  PAGE 2: INVOICE (A4 Portrait)
                 ════════════════════════════════════════════════════════════════ */}
              <div
                className="invoice-print-sheet invoice-page-portrait bg-white text-black shadow-2xl select-text shrink-0 flex flex-col justify-between"
                style={{
                  width: '210mm',
                  minHeight: '297mm',
                  padding: '15mm',
                  boxSizing: 'border-box',
                  fontFamily: 'Arial, Helvetica, sans-serif',
                }}
              >
                <div>
                  {/* Header + QR Code */}
                  <div className="flex items-start justify-between mb-6">
                    <div>
                      <h1 className="text-[28px] font-black tracking-tight text-black uppercase leading-none">
                        INVOICE
                      </h1>
                    </div>

                    {qrMatrix && (
                      <div className="shrink-0">
                        <svg
                          width="82"
                          height="82"
                          viewBox={`0 0 ${qrMatrix.size + 2} ${qrMatrix.size + 2}`}
                          shapeRendering="crispEdges"
                          aria-label="QR Verifikasi Invoice"
                        >
                          <rect x="0" y="0" width={qrMatrix.size + 2} height={qrMatrix.size + 2} fill="#ffffff" />
                          {qrMatrix.cells.map((cell, idx) => (
                            <rect
                              key={idx}
                              x={cell.c + 1}
                              y={cell.r + 1}
                              width="1"
                              height="1"
                              fill="#000000"
                            />
                          ))}
                        </svg>
                      </div>
                    )}
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
                  </div>

                  {/* DITAGIH KE & DETAIL TAGIHAN */}
                  <div className="grid grid-cols-2 gap-8 mb-6 text-[11px]">
                    {/* Left: DITAGIH KE */}
                    <div>
                      <div
                        className="w-full bg-[#68707A] text-white font-bold text-[11px] px-3 py-1 tracking-wider uppercase mb-2"
                        style={SLANTED_HEADER_STYLE}
                      >
                        DITAGIH KE
                      </div>
                      <table className="w-full border-collapse text-[11px]">
                        <tbody>
                          <tr>
                            <td className="w-20 py-0.5 align-top">Nama</td>
                            <td className="w-3 py-0.5 align-top text-center">:</td>
                            <td className="py-0.5 align-top uppercase font-medium">{customerName}</td>
                          </tr>
                          <tr>
                            <td className="py-0.5 align-top">Alamat</td>
                            <td className="py-0.5 align-top text-center">:</td>
                            <td className="py-0.5 align-top leading-snug">{customerAddress}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* Right: DETAIL TAGIHAN */}
                    <div>
                      <div
                        className="w-full bg-[#68707A] text-white font-bold text-[11px] px-3 py-1 tracking-wider uppercase mb-2"
                        style={SLANTED_HEADER_STYLE}
                      >
                        DETAIL TAGIHAN
                      </div>
                      <table className="w-full border-collapse text-[11px]">
                        <tbody>
                          <tr>
                            <td className="w-28 py-0.5 align-top">Nomor Tagihan</td>
                            <td className="w-3 py-0.5 align-top text-center">:</td>
                            <td className="py-0.5 align-top font-bold">{invNumber}</td>
                          </tr>
                          <tr>
                            <td className="py-0.5 align-top">No. PO</td>
                            <td className="py-0.5 align-top text-center">:</td>
                            <td className="py-0.5 align-top">{poNumber}</td>
                          </tr>
                          <tr>
                            <td className="py-0.5 align-top">Tgl-Wkt</td>
                            <td className="py-0.5 align-top text-center">:</td>
                            <td className="py-0.5 align-top">{tglWkt}</td>
                          </tr>
                          <tr>
                            <td className="py-0.5 align-top">Jenis PO</td>
                            <td className="py-0.5 align-top text-center">:</td>
                            <td className="py-0.5 align-top uppercase">{jenisPO}</td>
                          </tr>
                          <tr>
                            <td className="py-0.5 align-top">Jatuh Tempo</td>
                            <td className="py-0.5 align-top text-center">:</td>
                            <td className="py-0.5 align-top">{jatuhTempo}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Items & Financial Summary Table */}
                  <table className="w-full border-collapse text-[11px] mb-5">
                    <thead>
                      <tr className="border-t border-b border-black">
                        <th className="py-1.5 px-1 text-left font-bold">Item# / Deskripsi</th>
                        <th className="py-1.5 px-1 text-right font-bold w-28">Harga Satuan</th>
                        <th className="py-1.5 px-1 text-center font-bold w-24">Jumlah (CBM)</th>
                        <th className="py-1.5 px-1 text-right font-bold w-28">Pajak</th>
                        <th className="py-1.5 px-1 text-right font-bold w-32">Jumlah</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
<<<<<<< HEAD
                        <td className="text-neutral-600 py-0.5 w-32 font-medium">{tr('Tanggal Invoice', 'Invoice Date')}</td>
                        <td className="font-bold font-mono text-black">: {printData?.tanggal || '-'}</td>
                      </tr>
                      <tr>
                        <td className="text-neutral-600 py-0.5 font-medium">{tr('Nomor Purchase Order', 'Purchase Order No.')}</td>
                        <td className="font-bold font-mono text-black">: {poNumber}</td>
                      </tr>
                      <tr>
                        <td className="text-neutral-600 py-0.5 font-medium">{tr('Nomor Received Order', 'Received Order No.')}</td>
                        <td className="font-bold font-mono text-black">: {roNumber}</td>
                      </tr>
                      <tr>
                        <td className="text-neutral-600 py-0.5 font-medium">{tr('Faktur Pajak DJP', 'Tax Invoice No.')}</td>
                        <td className="font-bold font-mono text-black">: {printData?.nomorFakturPajak || '-'}</td>
                      </tr>
                      <tr>
                        <td className="text-neutral-600 py-0.5 font-medium">{tr('Periode Pengiriman', 'Delivery Period')}</td>
                        <td className="font-medium text-black">: {printData?.periode || '-'}</td>
=======
                        <td colSpan={5} className="pt-2 pb-2 px-1 text-[11px] leading-snug">
                          Pengiriman Tanggal: {deliveryDatesStr}
                        </td>
                      </tr>

                      {aggregatedItems.map((item, idx) => (
                        <tr key={idx}>
                          <td className="py-1.5 px-1 uppercase">{item.materialNama}</td>
                          <td className="py-1.5 px-1 text-right">{formatIdr(item.hargaSatuan)}</td>
                          <td className="py-1.5 px-1 text-center">{Number(item.volume || 0).toFixed(2)}</td>
                          <td className="py-1.5 px-1 text-right">{formatIdr(item.ppnNominal)}</td>
                          <td className="py-1.5 px-1 text-right">{formatIdr(item.dpp)}</td>
                        </tr>
                      ))}

                      {/* Summary Subtotal / Taxes */}
                      <tr className="border-t border-black">
                        <td colSpan={3} />
                        <td className="pt-2 pb-0.5 px-1 text-right">Sub Total :</td>
                        <td className="pt-2 pb-0.5 px-1 text-right">{formatIdr(subtotalDpp)}</td>
                      </tr>
                      <tr>
                        <td colSpan={3} />
                        <td className="py-0.5 px-1 text-right">Diskon :</td>
                        <td className="py-0.5 px-1 text-right">IDR 0</td>
                      </tr>
                      <tr>
                        <td colSpan={3} />
                        <td className="py-0.5 px-1 text-right">PPN 11% :</td>
                        <td className="py-0.5 px-1 text-right">{formatIdr(ppnVal)}</td>
                      </tr>
                      <tr>
                        <td colSpan={3} />
                        <td className="py-0.5 px-1 text-right">PPh 23 :</td>
                        <td className="py-0.5 px-1 text-right">
                          {pphVal > 0 ? `(${formatIdr(pphVal)})` : 'IDR 0.00'}
                        </td>
                      </tr>
                      <tr>
                        <td colSpan={3} />
                        <td className="pt-0.5 pb-2 px-1 text-right font-bold">Total Tagihan:</td>
                        <td className="pt-0.5 pb-2 px-1 text-right font-bold">{formatIdr(grandTotalAmount)}</td>
                      </tr>

                      {/* Rounded Total Highlight Row */}
                      <tr className="bg-[#E5E7EB] border-t border-b border-black">
                        <td colSpan={3} />
                        <td className="py-2 px-2 text-center font-bold leading-tight uppercase text-[10.5px]">
                          TOTAL TAGIHAN
                          <br />
                          (PEMBULATAN)
                        </td>
                        <td className="py-2 px-2 text-right font-black text-[11.5px]">
                          {formatIdr(roundedGrandTotal)}
                        </td>
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
                      </tr>
                    </tbody>
                  </table>

                  {/* TERBILANG */}
                  <div className="mb-5">
                    <div
                      className="w-48 bg-[#68707A] text-white font-bold text-[11px] px-3 py-1 tracking-wider uppercase mb-2"
                      style={SLANTED_HEADER_STYLE}
                    >
                      TERBILANG
                    </div>
                    <div className="text-[11px] font-bold">
                      {amountInWords} Rupiah
                    </div>
                  </div>

                  {/* DETAIL PEMBAYARAN & CATATAN */}
                  <div className="grid grid-cols-2 gap-8 text-[10.5px]">
                    <div>
                      <div
                        className="w-full bg-[#68707A] text-white font-bold text-[11px] px-3 py-1 tracking-wider uppercase mb-2"
                        style={SLANTED_HEADER_STYLE}
                      >
                        DETAIL PEMBAYARAN
                      </div>
                      <table className="w-full border-collapse text-[10.5px]">
                        <tbody>
                          <tr>
                            <td className="w-28 py-0.5">Transfer Melalui</td>
                            <td className="w-3 py-0.5 text-center">:</td>
                            <td className="py-0.5 font-medium">{payment.transferMelalui || '-'}</td>
                          </tr>
                          <tr>
                            <td className="py-0.5">Atas Nama</td>
                            <td className="py-0.5 text-center">:</td>
                            <td className="py-0.5 uppercase font-medium">{payment.atasNama || companyName}</td>
                          </tr>
                          <tr>
                            <td className="py-0.5">Kode SWIFT</td>
                            <td className="py-0.5 text-center">:</td>
                            <td className="py-0.5 font-medium">{payment.kodeSwift || '-'}</td>
                          </tr>
                          <tr>
                            <td className="py-0.5">Kode Bank</td>
                            <td className="py-0.5 text-center">:</td>
                            <td className="py-0.5 font-medium">{payment.kodeBank || '-'}</td>
                          </tr>
                          <tr>
                            <td className="py-0.5">No. Rekening</td>
                            <td className="py-0.5 text-center">:</td>
                            <td className="py-0.5 font-medium">{payment.nomorRekening || '-'}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    <div>
                      <div
                        className="w-full bg-[#68707A] text-white font-bold text-[11px] px-3 py-1 tracking-wider uppercase mb-2"
                        style={SLANTED_HEADER_STYLE}
                      >
                        CATATAN
                      </div>
                      <ol className="list-decimal pl-4 space-y-1 text-[10px] leading-snug">
                        <li>Invoice ini sah dan diproses oleh komputer.</li>
                        <li>
                          Apabila Anda membutuhkan bantuan, silakan hubungi kami melalui WA: 081335376111 / 085105164000.
                        </li>
                        <li>
                          Bukti transfer dan PPh 23 (apabila tersedia) dikirim ke email:{' '}
                          <span className="font-bold">bintang.andalan.semesta@gmail.com</span>
                        </li>
                      </ol>
                    </div>
                  </div>
                </div>

                {/* Printed Timestamp Footer */}
                <div className="pt-6 text-right text-[10px] italic text-black">
                  Dicetak tanggal: {printedAtFormatted}, oleh: {printerName}
                </div>
              </div>

<<<<<<< HEAD
              {/* 3. TABLE OF DELIVERIES & LINE ITEMS */}
              <div className="mb-6">
                <div className="text-xs font-bold text-black uppercase mb-2">
                  {tr('Rincian Penjualan Material & Jasa Angkut', 'Material Sales & Freight Service Breakdown')}
=======
              {/* ════════════════════════════════════════════════════════════════
                  PAGES 3-4: JURNAL SURAT JALAN (A4 Portrait)
                  - Column headers appear ONCE at top of table & repeat on page breaks
                  - Each Journal's date appears ONCE directly below header separator line
                 ════════════════════════════════════════════════════════════════ */}
              <div
                className="invoice-print-sheet invoice-page-portrait bg-white text-black shadow-2xl select-text shrink-0"
                style={{
                  width: '210mm',
                  minHeight: '297mm',
                  padding: '15mm',
                  boxSizing: 'border-box',
                  fontFamily: 'Arial, Helvetica, sans-serif',
                }}
              >
                <div className="text-center mb-3">
                  <h2 className="text-[20px] font-black uppercase tracking-tight text-black leading-tight">
                    JURNAL SURAT JALAN
                  </h2>
                  <div className="border-t border-black my-2.5" />
                  <div className="text-[10.5px] font-semibold uppercase tracking-wide">
                    {customerName} &ndash; PO: {poNumber} &ndash; {materialLabel} | {bentukMuatan}
                  </div>
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
                </div>

                <table className="w-full border-collapse text-[10px] jurnal-sj-table">
                  <thead>
<<<<<<< HEAD
                    <tr className="bg-neutral-100 border-b border-black text-black">
                      <th className="border-r border-black p-2 text-center w-10">NO</th>
                      <th className="border-r border-black p-2 text-left">{tr('DESKRIPSI MATERIAL / LAYANAN', 'MATERIAL / SERVICE DESCRIPTION')}</th>
                      <th className="border-r border-black p-2 text-center w-24">VOLUME</th>
                      <th className="border-r border-black p-2 text-center w-16">{tr('SATUAN', 'UNIT')}</th>
                      <th className="border-r border-black p-2 text-right w-32">{tr('HARGA SATUAN', 'UNIT PRICE')}</th>
                      <th className="p-2 text-right w-36">SUBTOTAL (DPP)</th>
=======
                    <tr className="border-t border-b-2 border-black bg-[#F5F5F5]">
                      <th className="border-x border-black py-1 px-1.5 text-center font-bold w-9">No.</th>
                      <th className="border-r border-black py-1 px-1.5 text-center font-bold w-24">ID</th>
                      <th className="border-r border-black py-1 px-1.5 text-center font-bold w-24">NOPOL</th>
                      <th className="border-r border-black py-1 px-1 text-center font-bold w-12">P</th>
                      <th className="border-r border-black py-1 px-1 text-center font-bold w-12">L</th>
                      <th className="border-r border-black py-1 px-1 text-center font-bold w-12">T</th>
                      <th className="border-r border-black py-1 px-1 text-center font-bold w-12">K</th>
                      <th className="border-r border-black py-1 px-1 text-center font-bold w-12">TK</th>
                      <th className="border-r border-black py-1 px-1.5 text-center font-bold w-16">CBM</th>
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
                    </tr>
                  </thead>
                  <tbody>
                    {jurnalGroups.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="border border-black py-4 text-center text-neutral-500">
                          Tidak ada data Surat Jalan untuk invoice ini.
                        </td>
                      </tr>
                    ) : (
                      jurnalGroups.map((group) => (
                        <FragmentGroup key={group.jurnalId || group.tanggal} group={group} />
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* ════════════════════════════════════════════════════════════════
                  PAGE 5: REKAPITULASI JURNAL SURAT JALAN (A4 Landscape)
                 ════════════════════════════════════════════════════════════════ */}
              <div
                className="invoice-print-sheet invoice-page-landscape bg-white text-black shadow-2xl select-text shrink-0"
                style={{
                  width: '297mm',
                  minHeight: '210mm',
                  padding: '12mm 14mm',
                  boxSizing: 'border-box',
                  fontFamily: 'Arial, Helvetica, sans-serif',
                }}
              >
                <div className="text-center mb-3">
                  <h2 className="text-[20px] font-black uppercase tracking-tight text-black leading-tight">
                    REKAPITULASI JURNAL SURAT JALAN
                  </h2>
                  <div className="border-t border-black my-2.5" />
                  <div className="text-[10.5px] font-semibold uppercase tracking-wide">
                    {customerName} &ndash; PO: {poNumber} &ndash; {materialLabel} | {bentukMuatan}
                  </div>
                </div>

                <table className="w-full border-collapse text-[10px]">
                  <thead>
                    <tr className="bg-[#F5F5F5] border-t border-b border-black">
                      <th rowSpan={2} className="border-x border-black py-1 px-1.5 text-center font-bold w-9">No.</th>
                      <th rowSpan={2} className="border-r border-black py-1 px-2 text-center font-bold w-24">Tgl.</th>
                      <th rowSpan={2} className="border-r border-black py-1 px-1.5 text-center font-bold w-12">Rit</th>
                      <th rowSpan={2} className="border-r border-black py-1 px-2 text-center font-bold w-16">CBM</th>
                      <th colSpan={2} className="border-r border-b border-black py-1 px-2 text-center font-bold">
                        Harga Per CBM
                      </th>
                      <th colSpan={2} className="border-r border-b border-black py-1 px-2 text-center font-bold">
                        Total Harga Per CBM
                      </th>
                      <th colSpan={2} className="border-r border-b border-black py-1 px-2 text-center font-bold">
                        Pajak
                      </th>
                      <th rowSpan={2} className="border-r border-black py-1 px-2 text-center font-bold w-32">Diterima</th>
                    </tr>
                    <tr className="bg-[#F5F5F5] border-b border-black">
                      <th className="border-r border-black py-1 px-1.5 text-center font-bold">Material</th>
                      <th className="border-r border-black py-1 px-1.5 text-center font-bold">Jasa Angkut</th>
                      <th className="border-r border-black py-1 px-1.5 text-center font-bold">Material</th>
                      <th className="border-r border-black py-1 px-1.5 text-center font-bold">Jasa Angkut</th>
                      <th className="border-r border-black py-1 px-1.5 text-center font-bold">PPN 11%</th>
                      <th className="border-r border-black py-1 px-1.5 text-center font-bold">PPH 23 Jasa</th>
                    </tr>
                    <tr className="border-b border-black text-[9.5px] font-bold">
                      <th className="border-x border-black py-1 px-1 text-center">(1)</th>
                      <th className="border-r border-black py-1 px-1 text-center">(2)</th>
                      <th className="border-r border-black py-1 px-1 text-center">(3)</th>
                      <th className="border-r border-black py-1 px-1 text-center">(4)</th>
                      <th className="border-r border-black py-1 px-1 text-center">(5)</th>
                      <th className="border-r border-black py-1 px-1 text-center">(6)</th>
                      <th className="border-r border-black py-1 px-1 text-center">(7 = 4 x 5)</th>
                      <th className="border-r border-black py-1 px-1 text-center">(8 = 4 x 6)</th>
                      <th className="border-r border-black py-1 px-1 text-center">(9 = 11% x (7 + 8))</th>
                      <th className="border-r border-black py-1 px-1 text-center">(10 = 2% x 8)</th>
                      <th className="border-r border-black py-1 px-1 text-center">(11 = (7 + 8 + 9) - 10)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* Blank spacer row matching reference PDF */}
                    <tr className="border-b border-black">
                      <td colSpan={11} className="border-x border-black h-3" />
                    </tr>

                    {rekapRows.map((row, idx) => (
                      <tr key={row.tanggal || idx} className="border-b border-black">
                        <td className="border-x border-black py-1 px-1.5 text-center">{idx + 1}</td>
                        <td className="border-r border-black py-1 px-2 text-center">{row.tanggal}</td>
                        <td className="border-r border-black py-1 px-1.5 text-center">{row.rit}</td>
                        <td className="border-r border-black py-1 px-2 text-center">{Number(row.cbm || 0).toFixed(2)}</td>
                        <td className="border-r border-black py-1 px-2 text-right">{formatNumber(row.hargaMaterialPerCbm)}</td>
                        <td className="border-r border-black py-1 px-2 text-right">{formatNumber(row.hargaJasaPerCbm)}</td>
                        <td className="border-r border-black py-1 px-2 text-right">{formatNumber(row.totalMaterial)}</td>
                        <td className="border-r border-black py-1 px-2 text-right">{formatNumber(row.totalJasa)}</td>
                        <td className="border-r border-black py-1 px-2 text-right">{formatNumber(row.ppnNominal)}</td>
                        <td className="border-r border-black py-1 px-2 text-right">{formatNumber(row.pph23JasaNominal)}</td>
                        <td className="border-r border-black py-1 px-2 text-right">{formatNumber(row.diterima)}</td>
                      </tr>
                    ))}

                    <tr className="border-b border-black">
                      <td colSpan={11} className="border-x border-black h-3" />
                    </tr>

                    {/* Totals Row */}
                    <tr className="border-b border-black">
                      <td className="border-x border-black py-1 px-1.5" />
                      <td className="border-r border-black py-1 px-2" />
                      <td className="border-r border-black py-1 px-1.5 text-center">{recapTotals.rit}</td>
                      <td className="border-r border-black py-1 px-2 text-center">{recapTotals.cbm.toFixed(2)}</td>
                      <td className="border-r border-black py-1 px-2" />
                      <td className="border-r border-black py-1 px-2" />
                      <td className="border-r border-black py-1 px-2 text-right">{formatNumber(recapTotals.totalMaterial)}</td>
                      <td className="border-r border-black py-1 px-2 text-right">{formatNumber(recapTotals.totalJasa)}</td>
                      <td className="border-r border-black py-1 px-2 text-right">{formatNumber(recapTotals.ppnNominal)}</td>
                      <td className="border-r border-black py-1 px-2 text-right">{formatNumber(recapTotals.pph23JasaNominal)}</td>
                      <td className="border-r border-black py-1 px-2 text-right">{formatNumber(recapTotals.diterima)}</td>
                    </tr>

                    {/* Final TOTAL Row */}
                    <tr className="border-b border-black font-bold">
                      <td colSpan={10} className="border-x border-black py-1.5 px-2 text-center uppercase">
                        TOTAL
                      </td>
                      <td className="border-r border-black py-1.5 px-2 text-right">
                        {formatIdr(recapTotals.diterima || grandTotalAmount)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

<<<<<<< HEAD
              {/* 4. TOTALS & TAX BREAKDOWN */}
              <div className="grid grid-cols-2 gap-8 mb-6">
                {/* Left: Terbilang & Catatan Pembayaran */}
                <div className="border border-neutral-300 rounded p-3 text-xs flex flex-col justify-between">
                  <div>
                    <div className="font-bold text-neutral-500 uppercase text-[10px] mb-1">
                      {tr('TERBILANG NILAI TOTAL:', 'TOTAL AMOUNT IN WORDS:')}
                    </div>
                    <div className="italic font-serif font-bold text-neutral-800 text-xs bg-neutral-50 p-2 rounded border border-neutral-200">
                      "{amountInWords} Rupiah"
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-neutral-200">
                    <div className="font-bold uppercase text-[10px] text-neutral-500 mb-1">
                      {tr('INSTRUKSI PEMBAYARAN TRANSFER:', 'BANK TRANSFER PAYMENT INSTRUCTIONS:')}
                    </div>
                    <div className="text-[11px] text-neutral-800 space-y-0.5 font-mono">
                      <div><span className="font-semibold font-sans">{tr('Bank Tujuan:', 'Beneficiary Bank:')}</span> BCA (Bank Central Asia)</div>
                      <div><span className="font-semibold font-sans">{tr('No. Rekening:', 'Account No.:')}</span> 0188920199</div>
                      <div><span className="font-semibold font-sans">{tr('Atas Nama:', 'Account Name:')}</span> PT Berkah Alam Semesta</div>
                    </div>
                  </div>
                </div>

                {/* Right: Financial Summary Box */}
                <div className="border border-black rounded p-3 text-xs font-mono space-y-1.5">
                  <div className="flex justify-between text-neutral-700">
                    <span>{tr('Subtotal Jasa (DPP):', 'Service Subtotal (Tax Base):')}</span>
                    <span className="font-bold text-black">{formatIdr(subtotalDpp)}</span>
                  </div>
                  <div className="flex justify-between text-neutral-700">
                    <span>{tr('PPN (11%):', 'VAT (11%):')}</span>
                    <span className="font-medium text-black">{ppnVal > 0 ? `+ ${formatIdr(ppnVal)}` : 'IDR 0.00'}</span>
                  </div>
                  <div className="flex justify-between text-neutral-700">
                    <span>{tr('PPh 23', 'Withholding Tax Art. 23')} ({printData?.tarifPph || (printData?.materialType === 'Curah' ? '2.0' : '2.65')}%):</span>
                    <span className="font-medium text-neutral-600">{pphVal > 0 ? `- ${formatIdr(pphVal)}` : 'IDR 0.00'}</span>
                  </div>
                  <div className="border-t-2 border-black pt-2 mt-2 flex justify-between text-sm font-black text-black">
                    <span className="uppercase">{tr('TOTAL TAGIHAN:', 'TOTAL INVOICE:')}</span>
                    <span className="text-base">{formatIdr(grandTotalAmount)}</span>
                  </div>
                </div>
              </div>

              {/* 5. SIGNATURE SECTION (3 Column Corporate Standard) */}
              <div className="pt-6 border-t border-neutral-300">
                <div className="grid grid-cols-3 gap-6 text-center text-xs">
                  {/* Kolom 1: Disiapkan Admin */}
                  <div>
                    <div className="text-[11px] text-neutral-600 mb-1">{tr('Disiapkan Oleh,', 'Prepared By,')}</div>
                    <div className="font-semibold text-black uppercase">{tr('Admin Penjualan', 'Sales Admin')}</div>
                    <div className="h-20 border-b border-black mx-4 mt-2 flex items-center justify-center">
                      <span className="text-[10px] text-neutral-400 italic font-mono">{tr('[Tanda Tangan Fisik]', '[Physical Signature]')}</span>
                    </div>
                    <div className="font-bold text-black mt-2 font-mono text-[11px] truncate">
                      {creatorName}
                    </div>
                    <div className="text-[10px] text-neutral-500">PT Berkah Alam Semesta</div>
                  </div>

                  {/* Kolom 2: Disetujui Direktur */}
                  <div>
                    <div className="text-[11px] text-neutral-600 mb-1">{tr('Disetujui Oleh,', 'Approved By,')}</div>
                    <div className="font-semibold text-black uppercase">{tr('Direktur Operasional', 'Operations Director')}</div>
                    <div className="h-20 border-b border-black mx-4 mt-2 flex items-center justify-center">
                      <span className="text-[10px] text-neutral-400 italic font-mono">{tr('[Tanda Tangan & Cap]', '[Signature & Stamp]')}</span>
                    </div>
                    <div className="font-bold text-black mt-2 font-mono text-[11px] truncate">
                      {approverName}
                    </div>
                    <div className="text-[10px] text-neutral-500">PT Berkah Alam Semesta</div>
                  </div>

                  {/* Kolom 3: Diterima Customer */}
                  <div>
                    <div className="text-[11px] text-neutral-600 mb-1">{tr('Diterima & Disetujui,', 'Received & Approved By,')}</div>
                    <div className="font-semibold text-black uppercase">{tr('Pelanggan / Customer', 'Customer / Client')}</div>
                    <div className="h-20 border-b border-black mx-4 mt-2 flex items-center justify-center">
                      <span className="text-[10px] text-neutral-400 italic font-mono">{tr('[Tanda Tangan & Cap PT]', '[Signature & Company Stamp]')}</span>
                    </div>
                    <div className="font-bold text-black mt-2 font-mono text-[11px] truncate">
                      {customerName}
                    </div>
                    <div className="text-[10px] text-neutral-500">{tr('Penerima Tagihan', 'Invoice Recipient')}</div>
                  </div>
                </div>
              </div>

              {/* 6. FOOTER AUDIT METADATA */}
              <div className="mt-8 pt-3 border-t border-neutral-200 flex justify-between items-center text-[9px] text-neutral-400 font-mono">
                <div>
                  {tr('Dicetak pada:', 'Printed on:')} {createdTimestampFormatted} &bull; {tr('Dicetak oleh:', 'Printed by:')} {currentUser?.name || 'Admin'}
                </div>
                <div>
                  PT Berkah Alam Semesta Control Center &bull; {tr('Halaman 1 dari 1', 'Page 1 of 1')}
                </div>
              </div>

            </div>
=======
              {/* ════════════════════════════════════════════════════════════════
                  PAGE 6: KUITANSI (A4 Portrait)
                 ════════════════════════════════════════════════════════════════ */}
              <div
                className="invoice-print-sheet invoice-page-portrait invoice-page-last bg-white text-black shadow-2xl select-text shrink-0"
                style={{
                  width: '210mm',
                  minHeight: '297mm',
                  padding: '15mm',
                  boxSizing: 'border-box',
                  fontFamily: 'Arial, Helvetica, sans-serif',
                }}
              >
                <div className="text-center font-bold underline uppercase text-[13px] mb-5 tracking-wide">
                  KUITANSI
                </div>

                <table className="w-full border-collapse text-[11px] mb-6">
                  <tbody>
                    <tr>
                      <td className="w-40 py-1 align-top uppercase">NOMOR</td>
                      <td className="w-5 py-1 align-top text-center">:</td>
                      <td className="py-1 align-top font-medium">{invNumber}</td>
                    </tr>
                    <tr>
                      <td className="py-1 align-top uppercase">SUDAH TERIMA DARI</td>
                      <td className="py-1 align-top text-center">:</td>
                      <td className="py-1 align-top uppercase">{customerName}</td>
                    </tr>
                    <tr>
                      <td className="py-1 align-top uppercase">BANYAKNYA UANG</td>
                      <td className="py-1 align-top text-center">:</td>
                      <td className="py-1 align-top">{amountInWords} Rupiah</td>
                    </tr>
                    <tr>
                      <td className="py-1 align-top uppercase">UNTUK PEMBAYARAN</td>
                      <td className="py-1 align-top text-center">:</td>
                      <td className="py-1 align-top leading-snug">
                        <div>Pengiriman: {materialLabel} {bentukMuatan},</div>
                        <div>Tanggal: {deliveryDatesStr},</div>
                        <div>Total Kubikasi: {Number(totalVolume || 0).toFixed(2)} m3</div>
                      </td>
                    </tr>
                  </tbody>
                </table>

                <div className="flex justify-end mb-12 text-[11px]">
                  <div className="w-64 text-center">Gresik, {invoiceDate}</div>
                </div>

                <div className="flex items-center justify-between gap-8 mb-5">
                  <div className="border border-black px-3 py-1.5 text-[11px] font-bold w-80">
                    <span>TERBILANG : </span>
                    <span>{formatIdr(roundedGrandTotal)}</span>
                  </div>
                  <div className="w-64 text-center text-[11px] uppercase">
                    {approverName}
                  </div>
                </div>

                <div className="border-t border-b border-black py-1.5 text-[10px] italic">
                  Kuitansi ini dianggap sah apabila telah diterima pembayaran via giro/cek/transfer/tunai.
                </div>
              </div>
            </>
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}

function FragmentGroup({ group }) {
  const items = group.items || [];
  return (
    <>
      {/* Date Section Header Row: appears once directly below header separator line */}
      <tr className="bg-[#F3F4F6] border-b border-black">
        <td colSpan={9} className="border-x border-black py-1 px-2 text-left font-bold text-black">
          Tanggal: {group.tanggal}
        </td>
      </tr>

      {items.map((sj, idx) => (
        <tr key={sj.id || idx} className="border-b border-black">
          <td className="border-x border-black py-0.5 px-1.5 text-center">{idx + 1}</td>
          <td className="border-r border-black py-0.5 px-1.5 text-center">{sj.displayId}</td>
          <td className="border-r border-black py-0.5 px-1.5 text-center">{sj.nopol}</td>
          <td className="border-r border-black py-0.5 px-1 text-center">{sj.p}</td>
          <td className="border-r border-black py-0.5 px-1 text-center">{sj.l}</td>
          <td className="border-r border-black py-0.5 px-1 text-center">{sj.t}</td>
          <td className="border-r border-black py-0.5 px-1 text-center">{sj.k}</td>
          <td className="border-r border-black py-0.5 px-1 text-center">{sj.tk}</td>
          <td className="border-r border-black py-0.5 px-1.5 text-center">{Number(sj.volume || 0).toFixed(2)}</td>
        </tr>
      ))}

      <tr className="border-b-2 border-black font-bold">
        <td colSpan={8} className="border-x border-black py-0.5 px-2 text-center">
          TOTAL
        </td>
        <td className="border-r border-black py-0.5 px-1.5 text-center">
          {Number(group.totalCbm || 0).toFixed(2)}
        </td>
      </tr>
    </>
  );
}
