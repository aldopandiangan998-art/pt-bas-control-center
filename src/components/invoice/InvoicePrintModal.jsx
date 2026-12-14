import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useApp } from '../../context/AppContext';
import { terbilangRupiah } from '../../utils/formatters';

function buildInitialPrintData(invoiceItem) {
  if (!invoiceItem) return null;
  const vol = Number(invoiceItem.volume) || 0;
  const harga = Number(invoiceItem.hargaSatuan) || 0;
  const subtotal = Number(invoiceItem.subtotalJasa || invoiceItem.dpp) || Math.round(vol * harga);
  const ppn = Number(invoiceItem.ppnNominal || invoiceItem.ppn) || 0;
  const pph = Number(invoiceItem.pphNominal || invoiceItem.pph) || 0;
  const total = Number(invoiceItem.amount) || (subtotal + ppn - pph);

  return {
    invoiceId: invoiceItem.id,
    invoiceNumber: invoiceItem.nomorInvoice || invoiceItem.kodeTransaksi || invoiceItem.id,
    kodeTransaksi: invoiceItem.kodeTransaksi || invoiceItem.id,
    nomorFakturPajak: invoiceItem.nomorFakturPajak || '-',
    tanggal: invoiceItem.tanggal || new Date().toISOString().split('T')[0],
    timestamp: invoiceItem.timestamp || invoiceItem.created_at,
    periode: invoiceItem.periode || (invoiceItem.tanggal ? `Periode: [${invoiceItem.tanggal}]` : '-'),
    customer: {
      id: invoiceItem.customerId,
      name: invoiceItem.customer || invoiceItem.perusahaan || 'PT CUSTOMER',
      address: invoiceItem.customerAddress || '-',
      npwp: invoiceItem.npwp || '-',
      phone: invoiceItem.customerTelepon || '-',
    },
    poNumber: invoiceItem.poNumber || '-',
    nomorRO: invoiceItem.nomorRO || '-',
    material: invoiceItem.material || 'SIRTU',
    materialType: invoiceItem.materialType || 'Curah',
    jenis: invoiceItem.jenis || 'JASA ANGKUT + MATERIAL',
    volume: vol,
    satuan: invoiceItem.satuan || 'm3',
    hargaSatuan: harga,
    subtotalJasa: subtotal,
    dpp: subtotal,
    tarifPpn: Number(invoiceItem.tarifPpn ?? 11),
    ppnNominal: ppn,
    tarifPph: Number(invoiceItem.tarifPph ?? 0),
    pphNominal: pph,
    amount: total,
    status: invoiceItem.status,
    statusBayar: invoiceItem.statusBayar,
    rekeningTujuan: invoiceItem.kirimKeRekening || 'BCA - 0188920199 a/n PT Berkah Alam Semesta',
    rekeningAtasNama: invoiceItem.rekeningAtasNama || 'PT Berkah Alam Semesta',
    createdBy: invoiceItem.createdBy || 'Admin',
    approvedBy: invoiceItem.approvedBy,
    approvedAt: invoiceItem.approvedAt,
    verifiedBy: invoiceItem.verifiedBy,
    verifiedAt: invoiceItem.verifiedAt,
    suratJalanList: [
      {
        id: 'SJ-1',
        nomorSuratJalan: invoiceItem.nomorRO || 'SJ-001',
        tanggal: invoiceItem.tanggal || '-',
        waktu: '10:00',
        nopol: '-',
        driver: '-',
        material: invoiceItem.material || 'SIRTU',
        volume: vol,
        satuan: invoiceItem.satuan || 'm3',
      },
    ],
  };
}

export default function InvoicePrintModal({
  isOpen = true,
  open,
  onClose,
  invoiceItem: propInvoiceItem,
  invoice: propInvoice,
}) {
  const effectiveIsOpen = isOpen !== undefined ? isOpen : (open !== undefined ? open : true);
  const invoiceItem = propInvoiceItem || propInvoice;
  const { currentUser } = useAuth();
  const { fetchInvoicePrintData, recordInvoicePrint } = useData();
  const { language } = useApp();
  const tr = (id, en) => (language === 'en' ? en : id);
  const [printData, setPrintData] = useState(() => buildInitialPrintData(invoiceItem));
  const [loading, setLoading] = useState(false);
  const printAreaRef = useRef(null);
  const lastFetchedIdRef = useRef(null);

  // Lock background scroll when modal is open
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

  // Fetch verified print data with daily SJ delivery breakdown
  useEffect(() => {
    if (!effectiveIsOpen || !invoiceItemId) {
      lastFetchedIdRef.current = null;
      return;
    }

    if (lastFetchedIdRef.current === invoiceItemId) return;
    lastFetchedIdRef.current = invoiceItemId;

    let isMounted = true;
    setPrintData((prev) => (prev?.invoiceId === invoiceItemId ? prev : buildInitialPrintData(invoiceItem)));

    (async () => {
      try {
        setLoading(true);
        const data = await fetchInvoicePrintData(invoiceItemId);
        if (isMounted && data) {
          setPrintData(data);
        }
      } catch (err) {
        console.error('Error fetching Invoice print data:', err);
      } finally {
        if (isMounted) setLoading(false);
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [effectiveIsOpen, invoiceItemId, fetchInvoicePrintData, invoiceItem]);

  if (!effectiveIsOpen || !invoiceItem) return null;

  const creatorName = printData?.createdBy || invoiceItem.createdBy || 'Admin Penjualan';
  const approverName = printData?.approvedBy || invoiceItem.approvedBy || 'David Rusiah (Direktur)';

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

  const createdTimestampFormatted = formatTimestamp(printData?.timestamp || invoiceItem.timestamp || invoiceItem.created_at);

  const handlePrint = () => {
    if (invoiceItem?.id && recordInvoicePrint) {
      recordInvoicePrint(invoiceItem.id);
    }
    setTimeout(() => {
      window.print();
    }, 100);
  };

  const grandTotalAmount = Number(printData?.amount || invoiceItem.amount || 0);
  const amountInWords = terbilangRupiah(grandTotalAmount);

  const formatIdr = (val) => {
    return `IDR ${(Number(val) || 0).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const invNumber = printData?.invoiceNumber || invoiceItem.nomorInvoice || invoiceItem.kodeTransaksi || '-';
  const customerName = printData?.customer?.name || invoiceItem.customer || invoiceItem.perusahaan || 'PT CUSTOMER';
  const poNumber = printData?.poNumber || invoiceItem.poNumber || '-';
  const roNumber = printData?.nomorRO || invoiceItem.nomorRO || '-';
  const subtotalDpp = Number(printData?.dpp || printData?.subtotalJasa || invoiceItem.subtotalJasa || 0);
  const ppnVal = Number(printData?.ppnNominal || invoiceItem.ppnNominal || 0);
  const pphVal = Number(printData?.pphNominal || invoiceItem.pphNominal || 0);

  const modalContent = (
    <div className="bkk-print-modal-overlay fixed inset-0 z-[70] overflow-y-auto bg-black/85 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      {/* ── MODAL CONTAINER ── */}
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
                  {tr('Template Cetak Berkas Tagihan Invoice', 'Invoice Billing Document Print Template')}
                </h2>
                <span className="hidden sm:inline-block px-2 py-0.5 rounded text-[10px] font-mono bg-[#202428] text-neutral-300 border border-[#2E3339]">
                  A4 &bull; 210 &times; 297 mm
                </span>
              </div>
              <p className="text-[11px] font-mono text-neutral-400 mt-0.5">
                {invNumber} &bull; {customerName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              disabled={loading || !canPrint}
              className={`px-3.5 py-1.5 sm:px-4 sm:py-2 rounded-xl text-white text-xs font-bold transition-all shadow-md flex items-center gap-2 ${
                canPrint
                  ? 'bg-[#F4511E] hover:bg-[#E04418] shadow-[#F4511E]/20 cursor-pointer'
                  : 'bg-neutral-800 text-neutral-400 border border-neutral-700 opacity-50 cursor-not-allowed shadow-none'
              }`}
              title={canPrint ? tr('Cetak Dokumen', 'Print Document') : tr('Pencetakan tidak diizinkan untuk Invoice ditolak/ditarik', 'Printing is not allowed for rejected/withdrawn Invoice')}
            >
              {canPrint ? <Printer className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5 text-rose-400" />}
              <span>{canPrint ? tr('Cetak Invoice', 'Print Invoice') : tr('Pencetakan Terkunci', 'Printing Locked')}</span>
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
              <div>{tr('Memuat data rincian Faktur Invoice...', 'Loading Sales Invoice details...')}</div>
            </div>
          ) : (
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
                  </div>
                  <table className="w-full text-[11px]">
                    <tbody>
                      <tr>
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
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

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
                </div>
                <table className="w-full border-collapse border border-black text-xs font-mono">
                  <thead>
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
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-neutral-300">
                      <td className="border-r border-neutral-300 p-2 text-center">1</td>
                      <td className="border-r border-neutral-300 p-2">
                        <div className="font-bold text-black">{printData?.material || 'SIRTU'} ({printData?.materialType || 'Curah'})</div>
                        <div className="text-[10px] text-neutral-600 font-sans mt-0.5">{printData?.jenis || 'JASA ANGKUT + MATERIAL'}</div>
                        <div className="text-[10px] text-neutral-500 font-sans">RO: {roNumber} | PO: {poNumber}</div>
                      </td>
                      <td className="border-r border-neutral-300 p-2 text-center font-bold">
                        {Number(printData?.volume || 0).toFixed(2)}
                      </td>
                      <td className="border-r border-neutral-300 p-2 text-center uppercase">
                        {printData?.satuan === 'm3' ? 'm³' : printData?.satuan || 'm³'}
                      </td>
                      <td className="border-r border-neutral-300 p-2 text-right font-medium">
                        {formatIdr(printData?.hargaSatuan || 0)}
                      </td>
                      <td className="p-2 text-right font-bold text-black">
                        {formatIdr(subtotalDpp)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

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
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
