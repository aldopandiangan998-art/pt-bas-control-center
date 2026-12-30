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
import { useAuth } from '../../context/AuthContext';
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
    bankAccounts = [],
    fetchInvoices,
    fetchInvoiceAuditTrail,
    uploadInvoiceToJournal,
    uploadInvoiceToFinance,
  } = useData();
  const { currentUser } = useAuth();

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

  // Rincian Tagihan / Rekalkulasi, Serah Terima, & Pelunasan state
  const [useRecalc, setUseRecalc] = useState(false);
  const [diskonInput, setDiskonInput] = useState(0);
  const [tanggalSerahTerima, setTanggalSerahTerima] = useState('');
  const [selectedBankAccountId, setSelectedBankAccountId] = useState('');
  const [nomorReferensi, setNomorReferensi] = useState('');
  const [tanggalLunas, setTanggalLunas] = useState('');
  const [isSavingDetails, setIsSavingDetails] = useState(false);
  const [showGoodIssueList, setShowGoodIssueList] = useState(false);

  useEffect(() => {
    if (!invoiceItem) return;
    setUseRecalc(Boolean(invoiceItem.isRecalculated));
    setDiskonInput(Number(invoiceItem.diskon || 0));
    setTanggalSerahTerima(invoiceItem.tanggalSerahTerima || '');
    setSelectedBankAccountId(invoiceItem.bankAccountId ? String(invoiceItem.bankAccountId) : '');
    setNomorReferensi(invoiceItem.nomorReferensi || '');
    setTanggalLunas(invoiceItem.tanggalBayar || '');
  }, [invoiceItem]);

  const selectedBankAcc = useMemo(
    () => bankAccounts.find((b) => String(b.id) === String(selectedBankAccountId)),
    [bankAccounts, selectedBankAccountId]
  );

  const handleSaveDetails = async (overrides = {}) => {
    if (!invoiceItem?.id) return;
    setIsSavingDetails(true);
    try {
      const token = localStorage.getItem('ptbas_auth_token');
      const res = await fetch(`/api/invoices/${invoiceItem.id}/details`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          tanggalSerahTerima: overrides.tanggalSerahTerima ?? tanggalSerahTerima,
          disahkanOleh: invoiceItem.disahkanOleh || currentUser?.name || 'Admin',
          bankAccountId: overrides.bankAccountId ?? selectedBankAccountId,
          nomorReferensi: overrides.nomorReferensi ?? nomorReferensi,
          tanggalBayar: overrides.tanggalLunas ?? tanggalLunas,
          diskon: overrides.diskon ?? Number(diskonInput || 0),
          isRecalculated: overrides.isRecalculated ?? useRecalc,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.message || tr('Gagal menyimpan rincian invoice.', 'Failed to save invoice details.'));
      }
      addToast(tr('Rincian invoice berhasil disimpan.', 'Invoice details saved.'), 'success');
      if (fetchInvoices) await fetchInvoices();
      notifyUpdated();
    } catch (err) {
      addToast(err.message || tr('Gagal menyimpan rincian.', 'Failed to save details.'), 'error');
    } finally {
      setIsSavingDetails(false);
    }
  };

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

          {/* TAB 1: RINCIAN INVOICE */}
          {activeTab === 'summary' && (() => {
            const gis = Array.isArray(invoiceItem.giTransactions) ? invoiceItem.giTransactions : [];
            const lines = Array.isArray(invoiceItem.lines) ? invoiceItem.lines : [];
            const matPrice =
              lines.find((l) => !l.parentRoMaterialId)?.hargaSatuan ||
              gis[0]?.rootHargaSatuan ||
              invoiceItem.hargaSatuan ||
              0;
            const jasaPrice =
              lines.find((l) => l.parentRoMaterialId)?.hargaSatuan ||
              gis[0]?.jasaAngkutHargaSatuan ||
              0;
            const ritCount = gis.length > 0 ? gis.length : lines.length;
            const periodeList = [...new Set(lines.map((l) => l.tanggalJurnal).filter(Boolean))];
            const periodeLabel = periodeList.length > 0
              ? `[${periodeList.join(', ')}]`
              : (invoiceItem.periodePengiriman ? `[${invoiceItem.periodePengiriman}]` : '-');
            const totalKubikasi = Number(invoiceItem.totalVolume ?? invoiceItem.volume ?? 0);
            const finalTagihan = Math.max(0, grandTotal - Number(diskonInput || 0));
            const selisihTagihan = Number(invoiceItem.selisihTagihan || 0);
            const dueText = invoiceItem.tanggalJatuhTempo
              ? `${invoiceItem.tanggalJatuhTempo}${invoiceItem.tempoHari ? ` (${invoiceItem.tempoHari} hari)` : ''}`
              : (invoiceItem.tempoHari ? `${invoiceItem.tempoHari} hari` : '-');

            return (
              <div className="space-y-4 font-mono text-xs text-neutral-300">
                {/* 1. RINCIAN DATA */}
                <div className="bg-[#181B1E] p-4 rounded-xl border border-[#262A2F] space-y-2.5">
                  <span className="text-[11px] text-neutral-400 block uppercase font-bold tracking-wider pb-1.5 border-b border-[#262A2F]">
                    {tr('Rincian Data', 'Data Details')}
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-400">{tr('Nomor ID Invoice', 'Invoice ID')}</span>
                      <span className="flex items-center gap-1.5 text-white font-bold">
                        <span>{invoiceItem.nomorInvoice || '-'}</span>
                        {invoiceItem.nomorInvoice && (
                          <button
                            type="button"
                            onClick={() => handleCopyRef('inv', invoiceItem.nomorInvoice)}
                            className="p-1 rounded hover:bg-white/10 text-neutral-400 hover:text-white cursor-pointer"
                            title={tr('Salin Nomor Invoice', 'Copy Invoice Number')}
                          >
                            {copiedRefKey === 'inv' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                          </button>
                        )}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-400">{tr('Periode Pengiriman', 'Delivery Period')}</span>
                      <span className="text-neutral-200 font-semibold">{periodeLabel}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-400">{tr('Nama Material', 'Material Name')}</span>
                      <span className="text-white font-bold uppercase">{invoiceItem.material || 'SIRTU'}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-400">{tr('Harga Jual Material', 'Material Selling Price')}</span>
                      <span className="text-neutral-200 font-bold">{formatCurrency(matPrice)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-400">{tr('Harga Jasa Kirim', 'Freight Price')}</span>
                      <span className="text-neutral-200 font-bold">{formatCurrency(jasaPrice)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-400">{tr('Dibuat Oleh', 'Created By')}</span>
                      <span className="text-neutral-200 font-medium">{invoiceItem.createdBy || '-'}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-400">{tr('Tgl-Wkt Dibuat', 'Created At')}</span>
                      <span className="text-neutral-200">{invoiceItem.createdAt || invoiceItem.timestamp || invoiceItem.tanggal || '-'}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-400">{tr('Customer', 'Customer')}</span>
                      <span className="text-white font-bold">{invoiceItem.customerName || invoiceItem.customer || '-'}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-400">{tr('Tanggal PO', 'PO Date')}</span>
                      <span className="text-neutral-200">{invoiceItem.tanggalRO || '-'}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-400">{tr('Jenis PO', 'PO Type')}</span>
                      <span className="text-neutral-200 font-semibold uppercase">{invoiceItem.jenisRO || 'MATERIAL + JASA ANGKUT'}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-400">{tr('Jatuh Tempo', 'Due Date')}</span>
                      <span className="text-neutral-200">{dueText}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-400">{tr('Jumlah Rit', 'Trip Count')}</span>
                      <span className="text-white font-bold">{ritCount}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-400">{tr('Nomor ID PO', 'PO ID')}</span>
                      <span className="flex items-center gap-1.5 text-neutral-200">
                        <span>{invoiceItem.poNumber || '-'}</span>
                        {invoiceItem.poNumber && invoiceItem.poNumber !== '-' && (
                          <button
                            type="button"
                            onClick={() => handleCopyRef('po', invoiceItem.poNumber)}
                            className="p-1 rounded hover:bg-white/10 text-neutral-400 hover:text-white cursor-pointer"
                            title={tr('Salin Nomor PO', 'Copy PO Number')}
                          >
                            {copiedRefKey === 'po' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                          </button>
                        )}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-400">{tr('Nomor ID RO', 'RO ID')}</span>
                      <span className="flex items-center gap-1.5 text-neutral-200 font-bold">
                        <span>{invoiceItem.nomorRO || '-'}</span>
                        {invoiceItem.nomorRO && (
                          <button
                            type="button"
                            onClick={() => handleCopyRef('ro', invoiceItem.nomorRO)}
                            className="p-1 rounded hover:bg-white/10 text-neutral-400 hover:text-white cursor-pointer"
                            title={tr('Salin Nomor RO', 'Copy RO Number')}
                          >
                            {copiedRefKey === 'ro' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                          </button>
                        )}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 2. RINCIAN TAGIHAN DEFAULT VS REKALKULASI */}
                <div className="bg-[#181B1E] p-4 rounded-xl border border-[#262A2F] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-[#262A2F]">
                    <div className="flex flex-wrap items-center gap-4">
                      <label className="inline-flex items-center gap-2 text-xs text-neutral-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={!useRecalc}
                          onChange={() => {
                            setUseRecalc(false);
                            handleSaveDetails({ isRecalculated: false });
                          }}
                          className="accent-[#F4511E] w-3.5 h-3.5 cursor-pointer"
                        />
                        <span>{tr('Gunakan Rincian Tagihan Default', 'Use Default Billing')}</span>
                      </label>
                      <label className="inline-flex items-center gap-2 text-xs text-neutral-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={useRecalc}
                          onChange={(e) => {
                            const next = e.target.checked;
                            setUseRecalc(next);
                            handleSaveDetails({ isRecalculated: next });
                          }}
                          className="accent-[#F4511E] w-3.5 h-3.5 cursor-pointer"
                        />
                        <span>{tr('Gunakan Rincian Rekalkulasi', 'Use Recalculated Billing')}</span>
                      </label>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleSaveDetails()}
                      disabled={isSavingDetails}
                    >
                      {tr('Refresh Data Rekalkulasi', 'Refresh Recalculation Data')}
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-400">{tr('Total Kubikasi', 'Total Volume')}</span>
                      <span className="text-white font-bold">{totalKubikasi.toFixed(2)} m³</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-400">{tr('Sub Total', 'Sub Total')}</span>
                      <span className="text-white font-bold">{formatCurrency(subtotalDpp)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-400">{tr('Diskon', 'Discount')}</span>
                      <input
                        type="number"
                        min="0"
                        value={diskonInput}
                        onChange={(e) => setDiskonInput(e.target.value)}
                        className="w-32 text-right px-2 py-0.5 rounded bg-[#121518] border border-[#2D3339] text-neutral-200 text-xs font-mono"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-400">{tr('PPN', 'VAT')} {invoiceItem.ppnPercent || invoiceItem.tarifPpn || 11}%</span>
                      <span className="text-neutral-200 font-bold">{formatCurrency(ppnVal)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-400">PPh23</span>
                      <span className="text-neutral-200 font-bold">({formatCurrency(pphVal)})</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-400">{tr('Total Tagihan', 'Grand Total')}</span>
                      <span className="text-[#F4511E] font-black">{formatCurrency(finalTagihan)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-400">{tr('Selisih Total Tagihan', 'Total Variance')}</span>
                      <span className="text-neutral-200 font-bold">{formatCurrency(selisihTagihan)}</span>
                    </div>
                  </div>
                </div>

                {/* 3. RINCIAN SERAH TERIMA & 4. RINCIAN PELUNASAN */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="bg-[#181B1E] p-4 rounded-xl border border-[#262A2F] space-y-2.5">
                    <span className="text-[11px] text-neutral-400 block uppercase font-bold tracking-wider">
                      {tr('Rincian Serah Terima', 'Handover Details')}
                    </span>
                    <div>
                      <span className="text-[10px] text-neutral-400 block">{tr('Disahkan Oleh (auto)', 'Authorized By (auto)')}</span>
                      <div className="mt-1 px-2.5 py-1.5 rounded-lg bg-[#121518] border border-[#262A2F] text-xs text-neutral-200 font-medium">
                        {invoiceItem.disahkanOleh || invoiceItem.approvedBy || currentUser?.name || '-'}
                      </div>
                    </div>
                    <div>
                      <span className="text-[10px] text-neutral-400 block">{tr('Tanggal Serah Terima', 'Handover Date')}</span>
                      <input
                        type="date"
                        value={tanggalSerahTerima}
                        onChange={(e) => setTanggalSerahTerima(e.target.value)}
                        className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-[#121518] border border-[#2D3339] text-xs text-neutral-200 font-mono"
                      />
                    </div>
                  </div>

                  <div className="bg-[#181B1E] p-4 rounded-xl border border-[#262A2F] space-y-2.5">
                    <span className="text-[11px] text-neutral-400 block uppercase font-bold tracking-wider">
                      {tr('Rincian Pelunasan', 'Payment Settlement Details')}
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <span className="text-[10px] text-neutral-400 block">{tr('Kirim ke Rekening', 'Transfer to Account')}</span>
                        <select
                          value={selectedBankAccountId}
                          onChange={(e) => setSelectedBankAccountId(e.target.value)}
                          className="w-full mt-1 px-2 py-1.5 rounded-lg bg-[#121518] border border-[#2D3339] text-xs text-neutral-200"
                        >
                          <option value="">{tr('-- Pilih Rekening --', '-- Select Account --')}</option>
                          {bankAccounts.filter((b) => b.aktif !== 0).map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.bank} - {b.nomorRekening}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <span className="text-[10px] text-neutral-400 block">{tr('Rekening Atas Nama (auto)', 'Account Name (auto)')}</span>
                        <div className="mt-1 px-2.5 py-1.5 rounded-lg bg-[#121518] border border-[#262A2F] text-xs text-neutral-200 truncate">
                          {selectedBankAcc?.rekeningAtasNama || invoiceItem.rekeningAtasNama || 'PT BINTANG ANDALAN SEMESTA'}
                        </div>
                      </div>
                    </div>
                    <div>
                      <span className="text-[10px] text-neutral-400 block">{tr('Disahkan Oleh (auto)', 'Authorized By (auto)')}</span>
                      <div className="mt-1 px-2.5 py-1.5 rounded-lg bg-[#121518] border border-[#262A2F] text-xs text-neutral-200 font-medium">
                        {invoiceItem.paidMarkedBy || (tanggalLunas ? (currentUser?.name || '-') : '-')}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <span className="text-[10px] text-neutral-400 block">{tr('Nomor Referensi', 'Reference Number')}</span>
                        <input
                          type="text"
                          value={nomorReferensi}
                          onChange={(e) => setNomorReferensi(e.target.value)}
                          placeholder={tr('No. Ref Transfer', 'Transfer Ref No.')}
                          className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-[#121518] border border-[#2D3339] text-xs text-neutral-200 font-mono"
                        />
                      </div>
                      <div>
                        <span className="text-[10px] text-neutral-400 block">{tr('Tanggal Lunas', 'Paid Date')}</span>
                        <input
                          type="date"
                          value={tanggalLunas}
                          onChange={(e) => setTanggalLunas(e.target.value)}
                          className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-[#121518] border border-[#2D3339] text-xs text-neutral-200 font-mono"
                        />
                      </div>
                    </div>
                    <div className="pt-1 flex justify-end">
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => handleSaveDetails()}
                        disabled={isSavingDetails}
                      >
                        {isSavingDetails
                          ? tr('Menyimpan...', 'Saving...')
                          : tr('Simpan Rincian Pelunasan', 'Save Settlement Details')}
                      </Button>
                    </div>
                  </div>
                </div>

                {/* 5. LIHAT DAFTAR GOOD ISSUE */}
                {gis.length > 0 && (
                  <div className="bg-[#181B1E] rounded-xl border border-[#262A2F] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowGoodIssueList((p) => !p)}
                      className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-bold text-neutral-200 hover:bg-white/5 cursor-pointer"
                    >
                      <span>{tr(`Lihat Daftar Good Issue (${gis.length} GI)`, `View Good Issue List (${gis.length} GI)`)}</span>
                      <span className="text-[#F4511E]">{showGoodIssueList ? '▲' : '▼'}</span>
                    </button>
                    {showGoodIssueList && (
                      <div className="overflow-x-auto border-t border-[#262A2F]">
                        <table className="w-full text-left border-collapse text-[11px]">
                          <thead>
                            <tr className="bg-[#14171A] text-neutral-400 border-b border-[#262A2F]">
                              <th className="py-2 px-3">{tr('No. GI / Nota', 'GI / Ticket No.')}</th>
                              <th className="py-2 px-3">{tr('Nopol', 'Plate No.')}</th>
                              <th className="py-2 px-3">{tr('Material / Layanan', 'Material / Service')}</th>
                              <th className="py-2 px-3">{tr('Tgl Nota', 'Nota Date')}</th>
                              <th className="py-2 px-3 text-right">{tr('Volume', 'Volume')}</th>
                              <th className="py-2 px-3 text-right">{tr('Total DPP', 'Total Tax Base')}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#22262A]">
                            {gis.map((g, giIdx) => (
                              <tr key={g.suratJalanId || g.id || giIdx} className="hover:bg-[#1E2226]/60">
                                <td className="py-2 px-3 text-white font-semibold">{g.nomorNota || g.nomorSuratJalan || '-'}</td>
                                <td className="py-2 px-3 text-neutral-300">{g.nopol || '-'}</td>
                                <td className="py-2 px-3 text-neutral-300">
                                  {g.materialNama || invoiceItem.material || '-'}
                                  {g.jasaAngkutNama ? ` + ${g.jasaAngkutNama}` : ''}
                                </td>
                                <td className="py-2 px-3 text-neutral-300">{g.notaDate ? formatDate(g.notaDate) : '-'}</td>
                                <td className="py-2 px-3 text-right text-neutral-300">{Number(g.volume || 0).toFixed(2)} m³</td>
                                <td className="py-2 px-3 text-right font-bold text-[#F4511E]">{formatCurrency(g.totalDpp)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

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
