import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  FileText,
  CheckCircle2,
  Clock,
  Lock,
  ShieldCheck,
  Printer,
  History,
  XCircle,
  Info,
  Send,
  Database,
  Landmark,
  Copy,
  Check,
} from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { useApp } from '../../context/AppContext';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { Modal, Button } from '../../components/ui';

export default function InvoiceDetailWorkflowModal({
  isOpen = true,
  open,
  onClose,
  invoiceItem: propInvoiceItem,
  invoice: propInvoice,
  onOpenPrintModal,
  onInvoiceUpdated,
  onUpdated,
  initialTab,
}) {
  const effectiveIsOpen = isOpen !== undefined ? isOpen : (open !== undefined ? open : true);

  const {
    invoiceList,
    fetchInvoiceAuditTrail,
    uploadInvoiceToJournal,
    uploadInvoiceToFinance,
  } = useData();

  const invoiceItem = useMemo(() => {
    const raw = propInvoiceItem || propInvoice;
    if (!raw) return null;
    return (Array.isArray(invoiceList) ? invoiceList.find((inv) => inv.id === raw.id) : null) || raw;
  }, [propInvoiceItem, propInvoice, invoiceList]);

  const notifyUpdated = useCallback(() => {
    if (onInvoiceUpdated) onInvoiceUpdated();
    if (onUpdated) onUpdated();
  }, [onInvoiceUpdated, onUpdated]);

  const { addToast } = useToast();
  const { language } = useApp();
  const tr = (id, en) => (language === 'en' ? en : id);

  // Navigation tab state: 'summary' | 'audit'
  const [activeTab, setActiveTab] = useState('summary');
  const [auditLogs, setAuditLogs] = useState([]);
  const [loadingAudit, setLoadingAudit] = useState(false);

  // Sequential validation confirmation modal state: null | 'journal' | 'finance'
  const [confirmUploadStep, setConfirmUploadStep] = useState(null);
  const [isExecutingCommand, setIsExecutingCommand] = useState(false);
  const [copiedRefKey, setCopiedRefKey] = useState(null);

  // Track the Invoice ID to initialize modal state strictly ONCE per item opening
  const lastOpenedIdRef = useRef(null);

  useEffect(() => {
    if (effectiveIsOpen && invoiceItem?.id) {
      if (lastOpenedIdRef.current !== invoiceItem.id) {
        lastOpenedIdRef.current = invoiceItem.id;
        const defaultTab = initialTab === 'audit' ? 'audit' : 'summary';
        setActiveTab(defaultTab);
        setConfirmUploadStep(null);
        setIsExecutingCommand(false);
      }
    } else if (!effectiveIsOpen) {
      lastOpenedIdRef.current = null;
      setConfirmUploadStep(null);
      setIsExecutingCommand(false);
    }
  }, [effectiveIsOpen, invoiceItem?.id, initialTab]);

  const loadAuditTrail = useCallback(async () => {
    if (!invoiceItem?.id) return;
    setLoadingAudit(true);
    try {
      const logs = await fetchInvoiceAuditTrail(invoiceItem.id);
      setAuditLogs(Array.isArray(logs) ? logs : []);
    } catch (err) {
      console.error('Error fetching Invoice audit trail:', err);
    } finally {
      setLoadingAudit(false);
    }
  }, [invoiceItem?.id, fetchInvoiceAuditTrail]);

  useEffect(() => {
    if (effectiveIsOpen && invoiceItem?.id) {
      loadAuditTrail();
    }
  }, [effectiveIsOpen, invoiceItem?.id, loadAuditTrail]);

  if (!effectiveIsOpen || !invoiceItem) return null;

  // Normalized Status
  const statusStr = String(invoiceItem.status || '').toLowerCase();
  const isPaid =
    statusStr === 'paid' ||
    statusStr === 'approved' ||
    String(invoiceItem.statusBayar || '').toLowerCase() === 'lunas';
  const isPendingApproval =
    statusStr === 'pending' ||
    statusStr === 'pending_approval' ||
    statusStr === 'menunggu_approval' ||
    statusStr === 'pending_verification' ||
    statusStr === 'revision_required';
  const isRejected = statusStr === 'rejected' || statusStr === 'ditolak';
  const isWithdrawn = statusStr === 'ditarik';
  const canPrintInvoice = !isRejected && !isWithdrawn;

  const journalUploaded = Boolean(invoiceItem.journalUploaded);
  const financeUploaded = Boolean(invoiceItem.financeUploaded);
  const canUploadJournal = isPendingApproval && !journalUploaded && !isExecutingCommand;
  const canUploadFinance = isPendingApproval && journalUploaded && !financeUploaded && !isExecutingCommand;

  const grandTotal = Number(invoiceItem.totalTagihan || invoiceItem.nominal || invoiceItem.amount || 0);
  const subtotalDpp = Number(
    invoiceItem.dpp ||
      invoiceItem.totalDpp ||
      Number(invoiceItem.volume ?? invoiceItem.totalVolume ?? 0) * Number(invoiceItem.hargaSatuan || 0) ||
      0
  );
  const ppnVal = Number(invoiceItem.ppnNominal || invoiceItem.ppn || invoiceItem.totalPpn || 0);
  const pphVal = Number(invoiceItem.pphNominal || invoiceItem.pph || invoiceItem.totalPph || 0);

  const handleCopyRef = async (key, value) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedRefKey(key);
      addToast(tr('ID Transaksi berhasil disalin.', 'Transaction ID copied to clipboard.'), 'success');
      setTimeout(() => {
        setCopiedRefKey((prev) => (prev === key ? null : prev));
      }, 1500);
    } catch {
      addToast(tr('Gagal menyalin ID Transaksi.', 'Failed to copy Transaction ID.'), 'error');
    }
  };

  const handleConfirmUploadCommand = async () => {
    if (!confirmUploadStep || !invoiceItem?.id) return;
    setIsExecutingCommand(true);
    try {
      if (confirmUploadStep === 'journal') {
        const res = await uploadInvoiceToJournal(invoiceItem.id);
        if (res?.success) {
          addToast(
            tr(
              'Berhasil upload ke Program Jurnal. Langkah 2 (Program Manajemen Keuangan) kini aktif.',
              'Uploaded to Journal Program successfully. Step 2 (Financial Management Program) is now enabled.'
            ),
            'success'
          );
          setConfirmUploadStep(null);
          await loadAuditTrail();
          notifyUpdated();
        }
      } else if (confirmUploadStep === 'finance') {
        const res = await uploadInvoiceToFinance(invoiceItem.id);
        if (res?.success) {
          addToast(
            tr(
              'Berhasil upload ke Program Manajemen Keuangan. Invoice siap untuk Approval Super Admin.',
              'Uploaded to Financial Management Program successfully. Invoice is now ready for Super Admin Approval.'
            ),
            'success'
          );
          setConfirmUploadStep(null);
          await loadAuditTrail();
          notifyUpdated();
        }
      }
    } finally {
      setIsExecutingCommand(false);
    }
  };

  return (
    <>
      <Modal
        isOpen={effectiveIsOpen}
        onClose={onClose}
        title={tr('Detail & Validasi Faktur Invoice', 'Invoice Details & Validation')}
        subtitle={`${invoiceItem.nomorInvoice || invoiceItem.kodeTransaksi || invoiceItem.id} • ${invoiceItem.nomorRO || '-'}`}
        maxWidth="max-w-4xl"
      >
        <div className="space-y-5 pt-2">
          {/* TABS NAVIGATION */}
          <div className="flex items-center gap-2.5 border-b border-[#24282E] pt-1 pb-3.5 mb-2 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('summary')}
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'summary'
                  ? 'bg-[#F4511E] text-white shadow-sm'
                  : 'bg-[#181B1E] text-neutral-400 hover:text-white border border-[#262A30]'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{tr('Rincian Finansial', 'Financial Details')}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('audit')}
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'audit'
                  ? 'bg-[#F4511E] text-white shadow-sm'
                  : 'bg-[#181B1E] text-neutral-400 hover:text-white border border-[#262A30]'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>{tr('Jejak Audit', 'Audit Trail')} ({auditLogs.length})</span>
            </button>
          </div>

          {/* TAB 1: RINCIAN FINANSIAL & VALIDASI */}
          {activeTab === 'summary' && (
            <div className="space-y-4 font-mono text-xs text-neutral-300">
              {/* Amount & Key Metrics (Symmetrical 3-column layout matching BKK) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-[#181B1E] p-4 rounded-xl border border-[#262A2F] items-center">
                <div className="sm:text-left">
                  <span className="text-neutral-500 block text-[10px] uppercase font-bold mb-1">
                    {tr('Volume Tagihan', 'Invoiced Volume')}
                  </span>
                  <span className="text-white font-black text-base">
                    {(Number(invoiceItem.volume ?? invoiceItem.totalVolume) || 0).toFixed(2)}{' '}
                    {invoiceItem.satuan || 'm³'}
                  </span>
                </div>
                <div className="sm:text-center sm:border-x sm:border-[#262A2F] sm:px-4">
                  <span className="text-neutral-500 block text-[10px] uppercase font-bold mb-1">
                    {tr('Harga Satuan DPP', 'Unit Price (Tax Base)')}
                  </span>
                  <span className="text-neutral-200 font-bold text-base">
                    Rp {(Number(invoiceItem.hargaSatuan) || 0).toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="sm:text-right">
                  <span className="text-neutral-500 block text-[10px] uppercase font-bold mb-1">
                    {tr('Total Nilai Tagihan (Net)', 'Total Invoice Amount (Net)')}
                  </span>
                  <span className="text-[#F4511E] font-black text-lg sm:text-xl">
                    {formatCurrency(grandTotal)}
                  </span>
                </div>
              </div>

              {/* Tax Breakdown Details */}
              <div className="bg-[#181B1E] p-3.5 rounded-xl border border-[#262A2F] space-y-2">
                <div className="flex items-center justify-between border-b border-[#262A2F] pb-2">
                  <span className="text-[10px] text-neutral-500 block uppercase font-bold tracking-wider">
                    {tr('Komposisi Pajak & Perhitungan', 'Tax Breakdown & Calculation')}
                  </span>
                  <span className="text-neutral-400 text-[10px] font-mono">
                    {tr('UU Harmonisasi Peraturan Perpajakan (HPP)', 'Tax Regulation Harmonization Law (HPP)')}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div>
                    <span className="text-[10px] text-neutral-400 block">{tr('Subtotal DPP:', 'Subtotal (Tax Base):')}</span>
                    <span className="text-white font-bold">{formatCurrency(subtotalDpp)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-400 block">
                      {tr('PPN', 'VAT')} ({invoiceItem.ppnPercent || invoiceItem.tarifPpn || 11}%):
                    </span>
                    <span className="text-neutral-200 font-bold">+{formatCurrency(ppnVal)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-400 block">
                      {tr('PPh 23', 'WHT Art. 23')} ({invoiceItem.pphPercent || invoiceItem.tarifPph || 2}%):
                    </span>
                    <span className="text-neutral-200 font-bold">-{formatCurrency(pphVal)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-400 block">{tr('Total Tagihan Bersih:', 'Net Invoice Total:')}</span>
                    <span className="text-[#F4511E] font-black">{formatCurrency(grandTotal)}</span>
                  </div>
                </div>
              </div>

              {/* Rincian GI / Surat Jalan (1 row per GI) atau fallback per Jurnal */}
              {Array.isArray(invoiceItem.giTransactions) && invoiceItem.giTransactions.length > 0 ? (() => {
                const gis = invoiceItem.giTransactions;
                const totalGiVol = gis.reduce((s, g) => s + (Number(g.volume) || 0), 0);
                const totalRootDpp = gis.reduce((s, g) => s + (Number(g.rootDpp) || 0), 0);
                const totalJasaDpp = gis.reduce((s, g) => s + (Number(g.jasaAngkutDpp) || 0), 0);
                const totalDppSum = gis.reduce((s, g) => s + (Number(g.totalDpp) || 0), 0);
                const hasJasa = totalJasaDpp > 0 || gis.some((g) => Boolean(g.jasaAngkutNama));
                return (
                  <div className="bg-[#181B1E] rounded-xl border border-[#262A2F] overflow-hidden">
                    <div className="px-3.5 py-2 border-b border-[#262A2F] flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-neutral-400 uppercase font-bold tracking-wider">
                          {tr(
                            `Rincian GI / Surat Jalan (${gis.length} GI)`,
                            `GI / Surat Jalan Details (${gis.length} ${gis.length === 1 ? 'GI' : 'GIs'})`
                          )}
                        </span>
                        <span className="text-[9px] px-2 py-0.5 rounded-full border border-[#F4511E]/30 bg-[#F4511E]/10 text-[#FF8A65] font-semibold">
                          Per GI
                        </span>
                      </div>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-[11px] font-mono">
                        <thead>
                          <tr className="bg-[#14171A] text-[10px] text-neutral-500 uppercase border-b border-[#262A2F]">
                            <th className="py-2 px-3 whitespace-nowrap">{tr('No. Nota / GI', 'Ticket / GI No.')}</th>
                            <th className="py-2 px-3 whitespace-nowrap">{tr('Nopol', 'Plate No.')}</th>
                            <th className="py-2 px-3">{tr('Material / Layanan', 'Material / Service')}</th>
                            <th className="py-2 px-3 whitespace-nowrap">{tr('Tgl Nota', 'Nota Date')}</th>
                            <th className="py-2 px-3 whitespace-nowrap">{tr('Tgl Biaya', 'Expense Date')}</th>
                            <th className="py-2 px-3 text-right whitespace-nowrap">{tr('Volume', 'Volume')}</th>
                            <th className="py-2 px-3 text-right whitespace-nowrap">{tr('DPP', 'DPP')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#22262A]">
                          {gis.map((g, idx) => (
                            <tr key={g.suratJalanId || g.id || idx} className="hover:bg-[#1E2226]/60">
                              <td className="py-2 px-3 text-white font-semibold whitespace-nowrap">
                                <div>{g.nomorNota || g.nomorSuratJalan || `GI-${g.suratJalanId || g.id}`}</div>
                                {g.tanggalJurnal && (
                                  <div className="text-[10px] font-normal text-neutral-500">{tr('Jurnal:', 'Journal:')} {g.tanggalJurnal}</div>
                                )}
                              </td>
                              <td className="py-2 px-3 text-neutral-300 whitespace-nowrap">{g.nopol || '-'}</td>
                              <td className="py-2 px-3 text-white font-sans">
                                <div>
                                  <span className="font-semibold">{g.materialNama || '-'}</span>{' '}
                                  <span className="text-[10px] font-mono text-neutral-400">({formatCurrency(g.rootDpp)})</span>
                                </div>
                                {g.jasaAngkutNama && (
                                  <div className="text-[10px] text-neutral-400">
                                    + {g.jasaAngkutNama} <span className="font-mono">({formatCurrency(g.jasaAngkutDpp)})</span>
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-3 text-neutral-300 whitespace-nowrap">{g.notaDate || '-'}</td>
                              <td className="py-2 px-3 text-neutral-300 whitespace-nowrap">{g.expenseDate || '-'}</td>
                              <td className="py-2 px-3 text-right text-neutral-300 whitespace-nowrap">
                                {Number(g.volume || 0).toFixed(2)} m³
                              </td>
                              <td className="py-2 px-3 text-right font-bold text-amber-400 whitespace-nowrap">
                                {formatCurrency(g.totalDpp)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="bg-[#14171A] border-t-2 border-[#262A2F] font-semibold">
                            <td colSpan={3} className="py-2 px-3 text-[10px] text-neutral-400 font-sans">
                              <span className="font-bold text-white">{tr(`Total: ${gis.length} GI`, `Total: ${gis.length} ${gis.length === 1 ? 'GI' : 'GIs'}`)}</span>
                              {hasJasa && (
                                <span className="ml-2 font-mono">
                                  (Material: {formatCurrency(totalRootDpp)} + {tr('Jasa Angkut', 'Freight')}: {formatCurrency(totalJasaDpp)})
                                </span>
                              )}
                            </td>
                            <td colSpan={2} className="py-2 px-3 text-right text-[10px] text-neutral-500 uppercase font-sans">
                              {tr('Total DPP', 'Total DPP')}
                            </td>
                            <td className="py-2 px-3 text-right text-white font-bold whitespace-nowrap">
                              {totalGiVol.toFixed(2)} m³
                            </td>
                            <td className="py-2 px-3 text-right font-bold text-amber-400 whitespace-nowrap">
                              {formatCurrency(totalDppSum)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                );
              })() : Array.isArray(invoiceItem.lines) && invoiceItem.lines.length > 0 && (
                <div className="bg-[#181B1E] rounded-xl border border-[#262A2F] overflow-hidden">
                  <div className="px-3.5 py-2 border-b border-[#262A2F] flex items-center justify-between">
                    <span className="text-[10px] text-neutral-400 uppercase font-bold tracking-wider">
                      {tr(
                        `Rincian Kalkulasi Jurnal (${invoiceItem.lines.length} Baris)`,
                        `Journal Calculation Details (${invoiceItem.lines.length} Rows)`
                      )}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[11px] font-mono">
                      <thead>
                        <tr className="bg-[#14171A] text-[10px] text-neutral-500 uppercase border-b border-[#262A2F]">
                          <th className="py-2 px-3">{tr('Tgl Jurnal', 'Journal Date')}</th>
                          <th className="py-2 px-3">{tr('Item / Layanan', 'Item / Service')}</th>
                          <th className="py-2 px-3 text-right">{tr('Volume', 'Volume')}</th>
                          <th className="py-2 px-3 text-right">{tr('Harga Jual', 'Selling Price')}</th>
                          <th className="py-2 px-3 text-right">{tr('Subtotal', 'Subtotal')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#22262A]">
                        {invoiceItem.lines.map((ln, idx) => (
                          <tr key={ln.id || idx} className="hover:bg-[#1E2226]/60">
                            <td className="py-2 px-3 text-neutral-300">{ln.tanggalJurnal || '-'}</td>
                            <td className="py-2 px-3 text-white font-semibold">
                              {ln.materialNama || invoiceItem.material || '-'}
                            </td>
                            <td className="py-2 px-3 text-right text-neutral-300">
                              {Number(ln.volume || 0).toFixed(2)} m³
                            </td>
                            <td className="py-2 px-3 text-right text-neutral-300">
                              {formatCurrency(ln.hargaSatuan)}
                            </td>
                            <td className="py-2 px-3 text-right font-bold text-amber-400">
                              {formatCurrency(ln.dpp ?? ln.jumlahDpp ?? ln.jumlahBruto ?? ln.subtotal)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Two-Step Sequential Validation Panel (Matching BKK) */}
              <div className="bg-[#14171A] border border-[#262A30] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap border-b border-[#24282E] pb-2.5">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-white block">
                      {tr('Validasi Sinkronisasi Sistem Eksternal', 'External System Sync Validation')}
                    </span>
                    <span className="text-[11px] font-sans text-neutral-400">
                      {tr(
                        'Selesaikan kedua langkah secara berurutan sebelum Invoice diajukan untuk Approval Super Admin.',
                        'Complete both steps in order before this Invoice enters Super Admin Approval.'
                      )}
                    </span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                      journalUploaded && financeUploaded
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                        : journalUploaded
                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                          : 'bg-[#F4511E]/15 text-[#F4511E] border-[#F4511E]/40'
                    }`}
                  >
                    {journalUploaded && financeUploaded
                      ? tr('2/2 TERVALIDASI', '2/2 VALIDATED')
                      : journalUploaded
                        ? tr('1/2 JURNAL SELESAI', '1/2 JOURNAL DONE')
                        : tr('0/2 MENUNGGU UPLOAD', '0/2 PENDING UPLOAD')}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Step 1: Upload to Journal Program */}
                  <div
                    className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
                      journalUploaded
                        ? 'bg-emerald-950/20 border-emerald-500/40'
                        : 'bg-[#181B1E] border-[#F4511E]/40'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-bold text-white text-xs">
                          <Database className="w-4 h-4 text-[#F4511E] shrink-0" />
                          <span>{tr('1. Upload ke Program Jurnal', '1. Upload to Journal Program')}</span>
                        </span>
                        {journalUploaded ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] font-sans text-neutral-400">
                        {journalUploaded
                          ? tr(
                              `Selesai oleh ${invoiceItem.journalUploadedBy || 'Admin'} pada ${formatDate(invoiceItem.journalUploadedAt)}`,
                              `Completed by ${invoiceItem.journalUploadedBy || 'Admin'} on ${formatDate(invoiceItem.journalUploadedAt)}`
                            )
                          : tr(
                              'Langkah pertama yang wajib dijalankan setelah Invoice dibuat.',
                              'Mandatory first step after Invoice creation.'
                            )}
                      </p>
                    </div>

                    <Button
                      size="sm"
                      variant={journalUploaded ? 'outline' : 'primary'}
                      icon={journalUploaded ? CheckCircle2 : Send}
                      disabled={!canUploadJournal}
                      onClick={() => setConfirmUploadStep('journal')}
                      data-testid="invoice-upload-journal-btn"
                      className={
                        journalUploaded
                          ? 'w-full border-emerald-500/40 text-emerald-300 opacity-80 cursor-default'
                          : 'w-full bg-[#F4511E] hover:bg-[#E04418] text-white font-bold'
                      }
                    >
                      {journalUploaded
                        ? tr('Sudah Upload ke Program Jurnal', 'Uploaded to Journal Program')
                        : tr('Upload ke Program Jurnal', 'Upload to Journal Program')}
                    </Button>
                  </div>

                  {/* Step 2: Upload to Financial Management Program */}
                  <div
                    className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
                      financeUploaded
                        ? 'bg-emerald-950/20 border-emerald-500/40'
                        : journalUploaded
                          ? 'bg-[#181B1E] border-[#F4511E]/40'
                          : 'bg-[#16191D] border-[#262A30] opacity-75'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-bold text-white text-xs">
                          <Landmark className="w-4 h-4 text-[#F4511E] shrink-0" />
                          <span>{tr('2. Upload ke Manajemen Keuangan', '2. Upload to Financial Management')}</span>
                        </span>
                        {financeUploaded ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : !journalUploaded ? (
                          <Lock className="w-4 h-4 text-neutral-500 shrink-0" />
                        ) : (
                          <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] font-sans text-neutral-400">
                        {financeUploaded
                          ? tr(
                              `Selesai oleh ${invoiceItem.financeUploadedBy || 'Admin'} pada ${formatDate(invoiceItem.financeUploadedAt)}`,
                              `Completed by ${invoiceItem.financeUploadedBy || 'Admin'} on ${formatDate(invoiceItem.financeUploadedAt)}`
                            )
                          : !journalUploaded
                            ? tr(
                                'Terkunci: selesaikan Upload ke Program Jurnal terlebih dahulu.',
                                'Locked: complete Upload to Journal Program first.'
                              )
                            : tr(
                                'Siap dijalankan untuk menyelesaikan validasi Invoice.',
                                'Ready to execute to complete Invoice validation.'
                              )}
                      </p>
                    </div>

                    <Button
                      size="sm"
                      variant={financeUploaded ? 'outline' : 'primary'}
                      icon={financeUploaded ? CheckCircle2 : !journalUploaded ? Lock : Send}
                      disabled={!canUploadFinance}
                      onClick={() => setConfirmUploadStep('finance')}
                      data-testid="invoice-upload-finance-btn"
                      className={
                        financeUploaded
                          ? 'w-full border-emerald-500/40 text-emerald-300 opacity-80 cursor-default'
                          : !journalUploaded
                            ? 'w-full opacity-50 cursor-not-allowed'
                            : 'w-full bg-[#F4511E] hover:bg-[#E04418] text-white font-bold'
                      }
                    >
                      {financeUploaded
                        ? tr('Sudah Upload ke Manajemen Keuangan', 'Uploaded to Financial Management')
                        : tr('Upload ke Program Manajemen Keuangan', 'Upload to Financial Management Program')}
                    </Button>
                  </div>
                </div>

                {/* Read-Only Transaction ID / Reference Code Fields below Step 1 and Step 2 */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  {[
                    {
                      key: 'journal',
                      label: tr('ID Transaksi / Referensi Program Jurnal', 'Journal Program Transaction ID / Ref'),
                      value: invoiceItem.journalCommandRef,
                      testId: 'invoice-journal-ref-value',
                    },
                    {
                      key: 'finance',
                      label: tr('ID Transaksi / Referensi Manajemen Keuangan', 'Financial Management Transaction ID / Ref'),
                      value: invoiceItem.financeCommandRef,
                      testId: 'invoice-finance-ref-value',
                    },
                  ].map((refItem) => (
                    <div
                      key={refItem.key}
                      className="bg-[#181B1E] border border-[#262A30] rounded-lg px-3 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="text-[10px] text-neutral-500 uppercase font-bold block mb-0.5">
                          {refItem.label}
                        </span>
                        <span
                          data-testid={refItem.testId}
                          className={`font-mono text-xs font-bold block truncate ${
                            refItem.value ? 'text-emerald-400' : 'text-neutral-500'
                          }`}
                        >
                          {refItem.value || '-'}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={!refItem.value}
                        onClick={() => handleCopyRef(refItem.key, refItem.value)}
                        data-testid={`invoice-copy-${refItem.key}-ref-btn`}
                        title={tr('Salin ID Transaksi', 'Copy Transaction ID')}
                        className={`p-1.5 rounded-lg border transition-colors shrink-0 ${
                          refItem.value
                            ? 'bg-[#14171A] hover:bg-neutral-800 border-[#2B3037] text-neutral-300 hover:text-white cursor-pointer'
                            : 'bg-[#14171A] border-[#24282E] text-neutral-600 cursor-not-allowed opacity-50'
                        }`}
                      >
                        {copiedRefKey === refItem.key ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Entity Information (Customer & Order Reference) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-[#181B1E] p-3.5 rounded-xl border border-[#262A2F] space-y-2">
                  <span className="text-[10px] text-neutral-500 block uppercase font-bold tracking-wider">
                    {tr('Data Pelanggan (Customer) & Penagihan', 'Customer & Billing Details')}
                  </span>
                  <div>
                    <span className="text-[10px] text-neutral-400 block">{tr('Nama Pelanggan:', 'Customer Name:')}</span>
                    <span className="text-white font-bold text-sm">
                      {invoiceItem.customerName || invoiceItem.customer || invoiceItem.perusahaan || '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-400 block">{tr('Alamat Penagihan:', 'Billing Address:')}</span>
                    <span className="text-neutral-300 text-[11px] block">
                      {invoiceItem.customerAddress || invoiceItem.alamat || '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-400 block">{tr('NPWP Pelanggan:', 'Customer Tax ID (NPWP):')}</span>
                    <span className="text-neutral-200 font-mono font-medium">
                      {invoiceItem.customerNpwp || invoiceItem.npwp || '-'}
                    </span>
                  </div>
                  {invoiceItem.tempoHari && (
                    <div>
                      <span className="text-[10px] text-neutral-400 block">{tr('Jatuh Tempo:', 'Due Term:')}</span>
                      <span className="text-neutral-200 font-mono text-[11px]">
                        {invoiceItem.tempoHari} {tr('Hari', 'Days')}
                      </span>
                    </div>
                  )}
                </div>

                <div className="bg-[#181B1E] p-3.5 rounded-xl border border-[#262A2F] space-y-2">
                  <span className="text-[10px] text-neutral-500 block uppercase font-bold tracking-wider">
                    {tr('Data Pesanan & Rekening PT BAS', 'Order & PT BAS Bank Account Details')}
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-[10px] text-neutral-400 block">{tr('Nomor RO:', 'RO Number:')}</span>
                      <span className="text-neutral-200 font-bold font-mono">
                        {invoiceItem.nomorRO || '-'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-neutral-400 block">{tr('Nomor PO:', 'PO Number:')}</span>
                      <span className="text-neutral-200 font-mono">{invoiceItem.poNumber || '-'}</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-[10px] text-neutral-400 block">Material:</span>
                      <span className="text-neutral-300 font-bold uppercase">
                        {invoiceItem.material || 'SIRTU'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-neutral-400 block">{tr('Tanggal Faktur:', 'Invoice Date:')}</span>
                      <span className="text-neutral-200 font-mono">
                        {invoiceItem.tanggal || (invoiceItem.createdAt ? String(invoiceItem.createdAt).slice(0, 10) : '-')}
                      </span>
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-400 block">{tr('Rekening Pembayaran PT BAS:', 'PT BAS Payment Account:')}</span>
                    <span className="text-neutral-200 font-mono text-[11px] block mt-0.5">
                      {invoiceItem.bankAccount
                        ? `${invoiceItem.bankName || 'BCA'} - ${invoiceItem.bankAccount} a/n ${invoiceItem.accountName || 'PT BINTANG ANUGERAH SEJAHTERA'}`
                        : invoiceItem.kirimKeRekening || 'BCA - 822-091-8888 a/n PT BINTANG ANUGERAH SEJAHTERA'}
                    </span>
                  </div>
                  {invoiceItem.notes && (
                    <div>
                      <span className="text-[10px] text-neutral-400 block">{tr('Catatan Tagihan:', 'Billing Notes:')}</span>
                      <span className="text-neutral-300 text-[11px] block italic">
                        "{invoiceItem.notes}"
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Lifecycle & Status Audit */}
              <div className="bg-[#181B1E] p-3.5 rounded-xl border border-[#262A2F] space-y-2">
                <div className="flex items-center justify-between border-b border-[#262A2F] pb-2">
                  <span className="text-[10px] text-neutral-500 block uppercase font-bold tracking-wider">
                    {tr('Status & Otorisasi', 'Status & Authorization')}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      isPaid
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : isRejected
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                          : isWithdrawn
                            ? 'bg-neutral-500/20 text-neutral-300 border border-neutral-500/40'
                            : journalUploaded && financeUploaded
                              ? 'bg-blue-500/20 text-blue-300 border border-blue-500/40'
                              : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    }`}
                  >
                    {isPaid
                      ? tr('LUNAS (DISETUJUI)', 'PAID (APPROVED)')
                      : isRejected
                        ? tr('DITOLAK', 'REJECTED')
                        : isWithdrawn
                          ? tr('DITARIK', 'WITHDRAWN')
                          : journalUploaded && financeUploaded
                            ? tr('SIAP APPROVAL SUPER ADMIN', 'READY FOR SUPER ADMIN APPROVAL')
                            : journalUploaded
                              ? tr('MENUNGGU UPLOAD KEUANGAN', 'AWAITING FINANCE UPLOAD')
                              : tr('MENUNGGU UPLOAD JURNAL', 'AWAITING JOURNAL UPLOAD')}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-[10px] text-neutral-500 block">{tr('Dibuat Oleh:', 'Created By:')}</span>
                    <span className="text-neutral-300 font-medium">
                      {invoiceItem.createdBy || 'Admin'}
                    </span>
                    <span className="text-[10px] text-neutral-500 block">
                      {invoiceItem.timestamp || invoiceItem.tanggal || '-'}
                    </span>
                  </div>

                  <div>
                    <span className="text-[10px] text-neutral-500 block">{tr('Disetujui Oleh:', 'Approved By:')}</span>
                    <span className="text-neutral-300 font-medium">
                      {invoiceItem.approvedBy || '-'}
                    </span>
                    {invoiceItem.approvedAt && (
                      <span className="text-[10px] text-neutral-500 block">
                        {formatDate(invoiceItem.approvedAt)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: JEJAK AUDIT LENGKAP */}
          {activeTab === 'audit' && (
            <div className="space-y-3 font-mono text-xs">
              {loadingAudit ? (
                <div className="p-8 text-center text-neutral-500">
                  {tr('Memuat jejak audit...', 'Loading audit trail...')}
                </div>
              ) : !Array.isArray(auditLogs) || auditLogs.length === 0 ? (
                <div className="p-8 text-center bg-[#14171A] border border-[#24282E] rounded-xl text-neutral-400 space-y-2">
                  <History className="w-8 h-8 mx-auto text-neutral-500" />
                  <p>{tr('Belum ada rekaman jejak audit untuk Faktur Invoice ini.', 'No audit trail records for this Invoice yet.')}</p>
                </div>
              ) : (
                <div className="relative pl-6 space-y-4 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-[#282D35]">
                  {auditLogs.map((log) => {
                    let badgeColor = 'bg-neutral-800 text-neutral-300 border-neutral-700';
                    let icon = <Info className="w-3.5 h-3.5" />;

                    if (log.action === 'INVOICE_CREATED' || log.action === 'SUBMIT') {
                      badgeColor = 'bg-[#F4511E]/20 text-[#F4511E] border-[#F4511E]/40';
                      icon = <FileText className="w-3.5 h-3.5 text-[#F4511E]" />;
                    } else if (log.action === 'UPLOAD_JOURNAL_PROGRAM') {
                      badgeColor = 'bg-blue-500/20 text-blue-300 border-blue-500/40';
                      icon = <Database className="w-3.5 h-3.5 text-blue-400" />;
                    } else if (log.action === 'UPLOAD_FINANCIAL_MANAGEMENT') {
                      badgeColor = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
                      icon = <Landmark className="w-3.5 h-3.5 text-emerald-400" />;
                    } else if (
                      log.action === 'INVOICE_APPROVED' ||
                      log.action === 'APPROVE' ||
                      log.action === 'LUNAS'
                    ) {
                      badgeColor = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
                      icon = <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />;
                    } else if (log.action === 'DOCUMENT_PRINTED' || log.action === 'PRINT') {
                      badgeColor = 'bg-neutral-800 text-neutral-200 border-neutral-600';
                      icon = <Printer className="w-3.5 h-3.5 text-neutral-300" />;
                    } else if (
                      log.action === 'INVOICE_REJECTED' ||
                      log.action === 'REJECT' ||
                      log.action === 'TOLAK'
                    ) {
                      badgeColor = 'bg-rose-500/20 text-rose-300 border-rose-500/40';
                      icon = <XCircle className="w-3.5 h-3.5 text-rose-400" />;
                    }

                    return (
                      <div key={log.id} className="relative">
                        <div className="absolute -left-6 top-1 w-5 h-5 rounded-full bg-[#181B1E] border border-[#3A404A] flex items-center justify-center text-neutral-300">
                          {icon}
                        </div>

                        <div className="p-3 rounded-xl bg-[#181B1E] border border-[#262A30] space-y-1">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${badgeColor}`}>
                              {log.action}
                            </span>
                            <span className="text-[10px] text-neutral-400">
                              {log.timestamp ? formatDate(log.timestamp) : '-'}
                            </span>
                          </div>

                          <div className="text-xs text-white">
                            {tr('Oleh:', 'By:')}{' '}
                            <strong className="text-neutral-200">{log.actorName || tr('Sistem', 'System')}</strong>{' '}
                            <span className="text-[10px] text-neutral-400">({log.actorRole || 'System'})</span>
                          </div>

                          {log.details != null && (
                            <div className="text-[11px] text-neutral-300 font-sans mt-1 bg-[#14171A] p-2 rounded-lg border border-[#24282E]">
                              {typeof log.details === 'string' ? (
                                <span>{log.details}</span>
                              ) : typeof log.details === 'object' ? (
                                <div className="space-y-0.5 font-mono text-[10px]">
                                  {Object.entries(log.details).map(([k, v]) => (
                                    <div key={k} className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-neutral-500 uppercase">{k}:</span>
                                      <span className="text-neutral-200">
                                        {typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <span>{String(log.details)}</span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* BOTTOM CONTROLS (Matching BKK Modal) */}
          <div className="flex items-center justify-between pt-3 border-t border-[#24282E] gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!canPrintInvoice}
                onClick={() => canPrintInvoice && onOpenPrintModal && onOpenPrintModal(invoiceItem)}
                className={`p-2 sm:px-3 sm:py-2 rounded-xl bg-[#181B1E] border border-[#2B3037] transition-colors flex items-center gap-2 group text-xs font-mono ${
                  canPrintInvoice
                    ? 'hover:bg-neutral-800 text-neutral-300 hover:text-white cursor-pointer'
                    : 'opacity-40 text-neutral-500 cursor-not-allowed'
                }`}
                title={
                  canPrintInvoice
                    ? tr('Cetak Dokumen Fisik A4', 'Print Physical A4 Document')
                    : tr('Invoice ditolak atau ditarik tidak dapat dicetak', 'Rejected or withdrawn invoice cannot be printed')
                }
              >
                <Printer className="w-4 h-4 text-[#F4511E]" />
                <span className="hidden sm:inline">{tr('Cetak Dokumen Fisik', 'Print Physical Document')}</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <Button variant="primary" size="sm" onClick={onClose}>
                {tr('Tutup', 'Close')}
              </Button>
            </div>
          </div>
        </div>
      </Modal>

      {/* Confirmation Modal for Step 1 (Journal Program) / Step 2 (Financial Management Program) */}
      <Modal
        isOpen={Boolean(confirmUploadStep)}
        onClose={() => !isExecutingCommand && setConfirmUploadStep(null)}
        title={
          confirmUploadStep === 'journal'
            ? tr('Konfirmasi Upload ke Program Jurnal', 'Confirm Upload to Journal Program')
            : tr('Konfirmasi Upload ke Program Manajemen Keuangan', 'Confirm Upload to Financial Management Program')
        }
        subtitle={`${invoiceItem.nomorInvoice || invoiceItem.kodeTransaksi || invoiceItem.id} • ${invoiceItem.customerName || invoiceItem.customer || invoiceItem.perusahaan || '-'}`}
        maxWidth="max-w-md"
      >
        <div className="p-4 space-y-4 font-sans text-xs">
          <div className="p-3 rounded-lg bg-[#14171A] border border-[#F4511E]/30 text-neutral-200 flex items-start gap-2.5">
            {confirmUploadStep === 'journal' ? (
              <Database className="w-4 h-4 shrink-0 text-[#F4511E] mt-0.5" />
            ) : (
              <Landmark className="w-4 h-4 shrink-0 text-[#F4511E] mt-0.5" />
            )}
            <p className="leading-relaxed">
              {confirmUploadStep === 'journal'
                ? tr(
                    'Jalankan perintah upload data Invoice ini ke Program Jurnal? Setelah berhasil, tombol Upload ke Program Manajemen Keuangan akan diaktifkan.',
                    'Execute the command to upload this Invoice to the Journal Program? Once completed, the Upload to Financial Management Program button will be enabled.'
                  )
                : tr(
                    'Jalankan perintah upload data Invoice ini ke Program Manajemen Keuangan? Setelah berhasil, Invoice akan masuk ke antrean Approval Super Admin.',
                    'Execute the command to upload this Invoice to the Financial Management Program? Once completed, this Invoice will enter the Super Admin Approval queue.'
                  )}
            </p>
          </div>
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#24282E]">
            <Button
              size="sm"
              variant="ghost"
              disabled={isExecutingCommand}
              onClick={() => setConfirmUploadStep(null)}
            >
              {tr('Batal', 'Cancel')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              icon={Send}
              isLoading={isExecutingCommand}
              onClick={handleConfirmUploadCommand}
              data-testid="invoice-confirm-upload-command-btn"
              className="bg-[#F4511E] hover:bg-[#E04418] text-white font-bold"
            >
              {confirmUploadStep === 'journal'
                ? tr('Ya, Upload ke Program Jurnal', 'Yes, Upload to Journal Program')
                : tr('Ya, Upload ke Manajemen Keuangan', 'Yes, Upload to Financial Management')}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
