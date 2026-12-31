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
  Save,
  ChevronDown,
  RotateCw,
  Truck,
} from 'lucide-react';
import { useData, getAuthHeaders } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, formatDate, formatDateTime } from '../../utils/formatters';
import { Modal, Button, WorkflowStageNav } from '../../components/ui';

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
  const { isDark, language } = useApp();
  const tr = (id, en) => (language === 'en' ? en : id);

  // Shared visual tokens (Single-tone #F4511E + neutral grays/slate, matching BkkDetailWorkflowModal)
  const cardSurface = isDark
    ? 'bg-[#171A1E] border-[#252A32]'
    : 'bg-slate-50 border-slate-200';
  const tileSurface = isDark
    ? 'bg-[#121518] border-[#252A32]'
    : 'bg-white border-slate-200';
  const dividerClass = isDark ? 'border-[#252A32]' : 'border-slate-200';
  const mutedText = isDark ? 'text-neutral-400' : 'text-slate-500';
  const strongText = isDark ? 'text-white' : 'text-slate-900';
  const accentNotice = isDark
    ? 'bg-[#F4511E]/10 border-[#F4511E]/30 text-[#FF8A65]'
    : 'bg-[#F4511E]/8 border-[#F4511E]/25 text-[#C2410C]';
  const neutralPill = isDark
    ? 'bg-neutral-500/15 border-neutral-500/35 text-neutral-300'
    : 'bg-slate-100 border-slate-300 text-slate-700';
  const inputSurface = isDark
    ? 'bg-[#121518] border-[#252A32] text-white placeholder-neutral-500'
    : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400';

  // Navigation tab state: 'summary' | 'audit'
  const [activeTab, setActiveTab] = useState('summary');
  const [auditLogs, setAuditLogs] = useState([]);
  const [loadingAudit, setLoadingAudit] = useState(false);

  // Sequential validation confirmation modal state: null | 'journal' | 'finance'
  const [confirmUploadStep, setConfirmUploadStep] = useState(null);
  const [isExecutingCommand, setIsExecutingCommand] = useState(false);
  const [copiedRefKey, setCopiedRefKey] = useState(null);

  // Editable handover & settlement state
  const [tanggalSerahTerima, setTanggalSerahTerima] = useState('');
  const [selectedBankAccountId, setSelectedBankAccountId] = useState('');
  const [nomorReferensi, setNomorReferensi] = useState('');
  const [tanggalLunas, setTanggalLunas] = useState('');
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [isSavingHandover, setIsSavingHandover] = useState(false);
  const [isSavingSettlement, setIsSavingSettlement] = useState(false);
  const [showGoodIssueList, setShowGoodIssueList] = useState(true);

  const lastSyncedIdRef = useRef(null);

  useEffect(() => {
    if (!effectiveIsOpen || !invoiceItem?.id) {
      if (!effectiveIsOpen) lastSyncedIdRef.current = null;
      return;
    }

    const isNewInvoice = lastSyncedIdRef.current !== invoiceItem.id;
    const savedHandover = Boolean(invoiceItem.tanggalSerahTerima);
    const savedSettlement =
      String(invoiceItem.statusBayar || '').toLowerCase() === 'lunas' ||
      Boolean(invoiceItem.tanggalBayar && invoiceItem.nomorReferensi);

    if (isNewInvoice) {
      lastSyncedIdRef.current = invoiceItem.id;
      setTanggalSerahTerima(invoiceItem.tanggalSerahTerima || '');
      setSelectedBankAccountId(invoiceItem.bankAccountId ? String(invoiceItem.bankAccountId) : '');
      setNomorReferensi(invoiceItem.nomorReferensi || '');
      setTanggalLunas(invoiceItem.tanggalBayar || '');
      return;
    }

    // Never overwrite unsaved draft inputs during background 10s polling;
    // only sync fields once persisted/locked on the server.
    if (savedHandover) {
      setTanggalSerahTerima(invoiceItem.tanggalSerahTerima || '');
    }
    if (savedSettlement) {
      setSelectedBankAccountId(invoiceItem.bankAccountId ? String(invoiceItem.bankAccountId) : '');
      setNomorReferensi(invoiceItem.nomorReferensi || '');
      setTanggalLunas(invoiceItem.tanggalBayar || '');
    }
  }, [
    effectiveIsOpen,
    invoiceItem?.id,
    invoiceItem?.tanggalSerahTerima,
    invoiceItem?.bankAccountId,
    invoiceItem?.nomorReferensi,
    invoiceItem?.tanggalBayar,
    invoiceItem?.statusBayar,
  ]);

  const selectedBankAcc = useMemo(
    () => bankAccounts.find((b) => String(b.id) === String(selectedBankAccountId)),
    [bankAccounts, selectedBankAccountId]
  );

  const patchInvoiceDetails = useCallback(
    async (payload, successMsg) => {
      if (!invoiceItem?.id) return false;
      const res = await fetch(`/api/invoices/${invoiceItem.id}/details`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.message || tr('Gagal menyimpan rincian invoice.', 'Failed to save invoice details.'));
      }
      if (successMsg) addToast(successMsg, 'success');
      if (fetchInvoices) await fetchInvoices();
      notifyUpdated();
      return true;
    },
    [invoiceItem?.id, addToast, fetchInvoices, notifyUpdated]
  );

  const handleToggleRecalc = async (nextIsRecalc) => {
    const savedHandover = Boolean(invoiceItem?.tanggalSerahTerima);
    const savedSettlement =
      String(invoiceItem?.statusBayar || '').toLowerCase() === 'lunas' ||
      Boolean(invoiceItem?.tanggalBayar && invoiceItem?.nomorReferensi);
    if (!invoiceItem?.id || isRecalculating || savedHandover || savedSettlement) return;
    setIsRecalculating(true);
    try {
      await patchInvoiceDetails(
        { isRecalculated: nextIsRecalc, recalculate: true },
        nextIsRecalc
          ? tr('Kalkulasi diperbarui ke mode Rekalkulasi.', 'Switched to Recalculated calculation mode.')
          : tr('Kalkulasi diperbarui ke mode Default.', 'Switched to Default calculation mode.')
      );
    } catch (err) {
      addToast(err.message || tr('Gagal memperbarui kalkulasi.', 'Failed to update calculation.'), 'error');
    } finally {
      setIsRecalculating(false);
    }
  };

  const handleSaveHandover = async () => {
    if (!invoiceItem?.id || isSavingHandover || Boolean(invoiceItem.tanggalSerahTerima)) return;
    if (!String(tanggalSerahTerima || '').trim()) {
      addToast(tr('Tanggal Serah Terima wajib diisi.', 'Handover Date is required.'), 'error');
      return;
    }
    setIsSavingHandover(true);
    try {
      await patchInvoiceDetails(
        {
          tanggalSerahTerima: String(tanggalSerahTerima).trim(),
          disahkanOleh: invoiceItem.disahkanOleh || currentUser?.name || 'Admin',
        },
        tr('Rincian Serah Terima berhasil disimpan. Tahap 2 (Rincian Pelunasan) kini aktif.', 'Handover Details saved. Stage 2 (Payment Settlement) is now unlocked.')
      );
    } catch (err) {
      addToast(err.message || tr('Gagal menyimpan rincian serah terima.', 'Failed to save handover details.'), 'error');
    } finally {
      setIsSavingHandover(false);
    }
  };

  const handleSaveSettlement = async () => {
    const alreadySettled =
      String(invoiceItem?.statusBayar || '').toLowerCase() === 'lunas' ||
      Boolean(invoiceItem?.tanggalBayar && invoiceItem?.nomorReferensi);
    if (!invoiceItem?.id || isSavingSettlement || alreadySettled) return;
    if (!invoiceItem.tanggalSerahTerima) {
      addToast(
        tr(
          'Selesaikan Tahap 1 (Rincian Serah Terima) terlebih dahulu.',
          'Complete Stage 1 (Handover Details) first.'
        ),
        'error'
      );
      return;
    }
    if (
      !String(selectedBankAccountId || '').trim() ||
      !String(nomorReferensi || '').trim() ||
      !String(tanggalLunas || '').trim()
    ) {
      addToast(
        tr(
          'Rekening Tujuan, Nomor Referensi, dan Tanggal Lunas wajib diisi lengkap.',
          'Transfer Account, Reference Number, and Paid Date are all required.'
        ),
        'error'
      );
      return;
    }
    setIsSavingSettlement(true);
    try {
      await patchInvoiceDetails(
        {
          bankAccountId: String(selectedBankAccountId).trim(),
          nomorReferensi: String(nomorReferensi).trim(),
          tanggalBayar: String(tanggalLunas).trim(),
        },
        tr('Rincian Pelunasan berhasil disimpan. Status invoice kini Lunas.', 'Payment Settlement details saved. Invoice status is now Paid.')
      );
    } catch (err) {
      addToast(err.message || tr('Gagal menyimpan rincian pelunasan.', 'Failed to save settlement details.'), 'error');
    } finally {
      setIsSavingSettlement(false);
    }
  };

  // Track the Invoice ID to initialize modal state strictly ONCE per item opening
  const lastOpenedIdRef = useRef(null);

  // Workflow stage navigation refs & highlight state
  const stageRefs = useRef({});
  const highlightTimerRef = useRef(null);
  const [pendingScrollStage, setPendingScrollStage] = useState(null);
  const [highlightedStage, setHighlightedStage] = useState(null);

  const handleNavigateToStage = useCallback((stageId) => {
    setActiveTab('summary');
    setPendingScrollStage(stageId);
  }, []);

  useEffect(() => {
    if (!pendingScrollStage || activeTab !== 'summary') return;
    const rafId = window.requestAnimationFrame(() => {
      const targetEl = stageRefs.current[pendingScrollStage];
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setHighlightedStage(pendingScrollStage);
        if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
        highlightTimerRef.current = setTimeout(() => {
          setHighlightedStage((prev) => (prev === pendingScrollStage ? null : prev));
        }, 1800);
      }
      setPendingScrollStage(null);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [pendingScrollStage, activeTab]);

  useEffect(() => {
    if (!effectiveIsOpen) {
      setPendingScrollStage(null);
      setHighlightedStage(null);
      if (highlightTimerRef.current) {
        clearTimeout(highlightTimerRef.current);
        highlightTimerRef.current = null;
      }
    }
    return () => {
      if (highlightTimerRef.current) {
        clearTimeout(highlightTimerRef.current);
        highlightTimerRef.current = null;
      }
    };
  }, [effectiveIsOpen]);

  useEffect(() => {
    if (effectiveIsOpen && invoiceItem?.id) {
      if (lastOpenedIdRef.current !== invoiceItem.id) {
        lastOpenedIdRef.current = invoiceItem.id;
        const defaultTab = initialTab === 'audit' ? 'audit' : 'summary';
        setActiveTab(defaultTab);
        setShowGoodIssueList(true);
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
  const isRejected = statusStr === 'rejected' || statusStr === 'ditolak';
  const isWithdrawn = statusStr === 'ditarik';
  const canPrintInvoice = !isRejected && !isWithdrawn;

  const isRecalcActive = Boolean(invoiceItem.isRecalculated);
  const calcSummary = invoiceItem.calculationSummary || null;
  const activeCalc = calcSummary
    ? (isRecalcActive ? calcSummary.recalculated : calcSummary.default)
    : null;
  const diskonVal = Number(invoiceItem.diskon ?? calcSummary?.diskon ?? 0);
  const subtotalDpp = Number(
    activeCalc?.dpp ??
      invoiceItem.dpp ??
      invoiceItem.totalDpp ??
      Number(invoiceItem.volume ?? invoiceItem.totalVolume ?? 0) * Number(invoiceItem.hargaSatuan || 0)
  );
  const ppnVal = Number(activeCalc?.ppn ?? invoiceItem.ppnNominal ?? invoiceItem.ppn ?? invoiceItem.totalPpn ?? 0);
  const pphVal = Number(activeCalc?.pph ?? invoiceItem.pphNominal ?? invoiceItem.pph ?? invoiceItem.totalPph ?? 0);
  const finalTagihan = Number(activeCalc?.total ?? invoiceItem.totalTagihan ?? invoiceItem.nominal ?? invoiceItem.amount ?? 0);
  const selisihTagihan = Number(calcSummary?.selisihTagihan ?? invoiceItem.selisihTagihan ?? 0);
  const ppnRate = invoiceItem.ppnPercent || invoiceItem.tarifPpn || 11;
  const pphRates = Array.isArray(calcSummary?.pphRates) && calcSummary.pphRates.length > 0
    ? calcSummary.pphRates
    : [
        ...new Set(
          (Array.isArray(invoiceItem.lines) ? invoiceItem.lines : [])
            .map((l) => Number(l.tarifPphBp || 0) / 100)
            .filter((r) => r > 0)
        ),
      ].sort((a, b) => a - b);
  const pphLabel =
    pphRates.length > 1
      ? `PPh (${pphRates.map((r) => `${r}%`).join(', ')})`
      : pphRates.length === 1
        ? (pphRates[0] === 2 ? 'PPh 23 (2%)' : `PPh (${pphRates[0]}%)`)
        : 'PPh';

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

  const renderInlineCopy = (key, value) => {
    if (!value || value === '-') return null;
    return (
      <button
        type="button"
        onClick={() => handleCopyRef(key, value)}
        title={tr('Salin ID', 'Copy ID')}
        className={`p-1 rounded border transition-colors cursor-pointer shrink-0 ${
          isDark
            ? 'bg-[#121518] hover:bg-[#22262B] border-[#2A2E35] text-neutral-400 hover:text-[#F4511E]'
            : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-400 hover:text-[#F4511E]'
        }`}
      >
        {copiedRefKey === key ? (
          <Check className="w-3 h-3 text-[#F4511E]" />
        ) : (
          <Copy className="w-3 h-3" />
        )}
      </button>
    );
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
  const periodeLabel =
    periodeList.length > 0
      ? periodeList.join(', ')
      : (invoiceItem.periodePengiriman || '-');
  const totalKubikasi = Number(invoiceItem.totalVolume ?? invoiceItem.volume ?? 0);
  const dueText = invoiceItem.tanggalJatuhTempo
    ? `${formatDate(invoiceItem.tanggalJatuhTempo)}${invoiceItem.tempoHari ? ` (${invoiceItem.tempoHari} ${tr('hari', 'days')})` : ''}`
    : (invoiceItem.tempoHari ? `${invoiceItem.tempoHari} ${tr('hari', 'days')}` : '-');

  const totalGiVolume = gis.reduce((sum, g) => sum + (Number(g.volume) || 0), 0);
  const totalGiDpp = gis.reduce((sum, g) => sum + (Number(g.totalDpp) || 0), 0);
  const totalGiJasaDpp = gis.reduce((sum, g) => sum + (Number(g.jasaAngkutDpp) || 0), 0);
  const totalGiMaterialDpp = Math.max(0, totalGiDpp - totalGiJasaDpp);
  const hasGiShipping = totalGiJasaDpp > 0 || gis.some((g) => Boolean(g.jasaAngkutNama));

  const renderStatusPill = (done, doneLabel, pendingLabel) => (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap ${
        done ? 'bg-[#F4511E] border-[#F4511E] text-white' : neutralPill
      }`}
    >
      {done ? <CheckCircle2 className="w-3 h-3 shrink-0" /> : <Clock className="w-3 h-3 shrink-0" />}
      <span>{done ? doneLabel : pendingLabel}</span>
    </span>
  );

  const isHandoverSaved = Boolean(invoiceItem.tanggalSerahTerima);
  const isSettlementDone = Boolean(
    isPaid || (invoiceItem.tanggalBayar && invoiceItem.nomorReferensi)
  );
  const canToggleRecalc = !isHandoverSaved && !isSettlementDone && !isRecalculating;
  const canEditHandover = !isHandoverSaved && !isSavingHandover;
  const canSaveHandover = canEditHandover && Boolean(String(tanggalSerahTerima || '').trim());
  const canEditSettlement = isHandoverSaved && !isSettlementDone && !isSavingSettlement;
  const isSettlementFormValid = Boolean(
    String(selectedBankAccountId || '').trim() &&
    String(nomorReferensi || '').trim() &&
    String(tanggalLunas || '').trim()
  );
  const canSaveSettlement = canEditSettlement && isSettlementFormValid;

  const stageNavBadgeClass = (isDone) =>
    `inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${
      isDone ? 'bg-[#F4511E] border-[#F4511E] text-white' : accentNotice
    }`;

  const workflowStages = [
    {
      id: 'stage-1',
      stageLabel: tr('Tahap 1', 'Stage 1'),
      title: tr('Rincian Serah Terima', 'Handover Details'),
      status: isHandoverSaved ? 'completed' : 'active',
      testId: 'invoice-nav-stage-1',
    },
    {
      id: 'stage-2',
      stageLabel: tr('Tahap 2', 'Stage 2'),
      title: tr('Rincian Pelunasan', 'Payment Settlement'),
      status: isSettlementDone ? 'completed' : !isHandoverSaved ? 'locked' : 'active',
      testId: 'invoice-nav-stage-2',
    },
  ];

  return (
    <>
      <Modal
        isOpen={effectiveIsOpen}
        onClose={onClose}
        title={tr('Detail & Validasi Faktur Invoice', 'Invoice Details & Validation')}
        subtitle={`${invoiceItem.nomorInvoice || invoiceItem.kodeTransaksi || invoiceItem.id} • ${invoiceItem.nomorRO || '-'}`}
        headerExtra={
          <WorkflowStageNav
            stages={workflowStages}
            activeStageId={highlightedStage}
            onSelectStage={handleNavigateToStage}
            ariaLabel={tr('Navigasi tahapan alur kerja Invoice', 'Invoice workflow stage navigation')}
          />
        }
        maxWidth="max-w-4xl"
      >
        <div className="p-5 space-y-5 font-sans text-xs">
          {/* TABS NAVIGATION (matching BkkDetailWorkflowModal) */}
          <div className={`flex items-center gap-2 border-b pb-3 overflow-x-auto ${dividerClass}`}>
            <button
              type="button"
              onClick={() => setActiveTab('summary')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap border ${
                activeTab === 'summary'
                  ? 'bg-[#F4511E] border-[#F4511E] text-white shadow-xs'
                  : isDark
                    ? 'bg-[#171A1E] border-[#252A32] text-neutral-400 hover:text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span>{tr('Rincian Finansial', 'Financial Details')}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('audit')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap border ${
                activeTab === 'audit'
                  ? 'bg-[#F4511E] border-[#F4511E] text-white shadow-xs'
                  : isDark
                    ? 'bg-[#171A1E] border-[#252A32] text-neutral-400 hover:text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-3.5 h-3.5 shrink-0" />
              <span>{tr('Jejak Audit', 'Audit Trail')}</span>
              <span className="font-mono tabular-nums opacity-85">({auditLogs.length})</span>
            </button>
          </div>

          {/* TAB 1: SYMMETRICAL 5-BLOCK LAYOUT */}
          {activeTab === 'summary' && (
            <div className="space-y-4">
              {/* BLOCK 1: Hero 3-Column KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className={`border rounded-xl p-3.5 ${cardSurface}`}>
                  <span className={`text-[10px] font-semibold uppercase tracking-wider block ${mutedText}`}>
                    {tr('Total Volume Kirim', 'Total Delivery Volume')}
                  </span>
                  <div className="mt-1 flex items-baseline gap-1.5">
                    <span className={`text-lg font-mono tabular-nums font-bold ${strongText}`}>
                      {totalKubikasi.toFixed(2)}
                    </span>
                    <span className={`text-xs font-medium ${mutedText}`}>m³</span>
                  </div>
                </div>

                <div className={`border rounded-xl p-3.5 ${cardSurface}`}>
                  <span className={`text-[10px] font-semibold uppercase tracking-wider block ${mutedText}`}>
                    {tr('Subtotal DPP (Material + Kirim)', 'Subtotal Tax Base (Material + Shipping)')}
                  </span>
                  <div className={`mt-1 text-lg font-mono tabular-nums font-bold ${strongText}`}>
                    {formatCurrency(subtotalDpp)}
                  </div>
                </div>

                <div className={`border rounded-xl p-3.5 ${accentNotice}`}>
                  <span className="text-[10px] font-semibold uppercase tracking-wider block">
                    {tr('Total Tagihan Net', 'Total Net Bill')}
                  </span>
                  <div className="mt-1 text-lg font-mono tabular-nums font-bold text-[#F4511E]">
                    {formatCurrency(finalTagihan)}
                  </div>
                </div>
              </div>

              {/* BLOCK 2: Single Unified Order & Document Info Card (Balanced 2-col) */}
              <div className={`border rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6 ${cardSurface}`}>
                {/* Left: Data Details */}
                <div className="space-y-3">
                  <span className={`text-[10px] font-bold uppercase tracking-wider block pb-1.5 border-b ${dividerClass} ${mutedText}`}>
                    {tr('Rincian Data', 'Data Details')}
                  </span>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('ID Invoice', 'Invoice ID')}</span>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className={`font-mono tabular-nums font-semibold truncate ${strongText}`}>
                          {invoiceItem.nomorInvoice || '-'}
                        </span>
                        {renderInlineCopy('inv', invoiceItem.nomorInvoice)}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('Dibuat Oleh', 'Created By')}</span>
                      <span className={`font-medium truncate block mt-0.5 ${strongText}`}>
                        {invoiceItem.createdBy || 'Admin'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('Tgl-Wkt Dibuat', 'Created At')}</span>
                      <span className={`font-mono tabular-nums block mt-0.5 ${strongText}`}>
                        {invoiceItem.createdAt || invoiceItem.timestamp || invoiceItem.tanggal || '-'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('Pelanggan', 'Customer')}</span>
                      <span
                        className={`font-bold truncate block mt-0.5 ${strongText}`}
                        title={invoiceItem.customerName || invoiceItem.customer || '-'}
                      >
                        {invoiceItem.customerName || invoiceItem.customer || '-'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('ID Purchase Order', 'Purchase Order ID')}</span>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className={`font-mono tabular-nums truncate ${strongText}`}>
                          {invoiceItem.poNumber || '-'}
                        </span>
                        {invoiceItem.poNumber && invoiceItem.poNumber !== '-' && renderInlineCopy('po', invoiceItem.poNumber)}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('ID Received Order', 'Received Order ID')}</span>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className={`font-mono tabular-nums font-semibold truncate ${strongText}`}>
                          {invoiceItem.nomorRO || '-'}
                        </span>
                        {renderInlineCopy('ro', invoiceItem.nomorRO)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right: Billing & Reference (includes Shipping Service / Freight Price) */}
                <div className={`space-y-3 md:border-l md:pl-6 ${dividerClass}`}>
                  <span className={`text-[10px] font-bold uppercase tracking-wider block pb-1.5 border-b ${dividerClass} ${mutedText}`}>
                    {tr('Rincian Tagihan & Referensi', 'Billing & Reference')}
                  </span>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('Nama Material', 'Material Name')}</span>
                      <span className={`font-bold uppercase truncate block mt-0.5 ${strongText}`}>
                        {invoiceItem.material || 'SIRTU'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('Jenis PO', 'PO Type')}</span>
                      <span className={`font-medium uppercase truncate block mt-0.5 ${strongText}`}>
                        {String(invoiceItem.jenisRO || 'MATERIAL + JASA ANGKUT').replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('Harga Jual Material', 'Material Selling Price')}</span>
                      <span className={`font-mono tabular-nums font-semibold block mt-0.5 ${strongText}`}>
                        {formatCurrency(matPrice)}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>
                        {tr('Harga Jasa Kirim', 'Shipping / Freight Price')}
                      </span>
                      <span className={`font-mono tabular-nums font-semibold block mt-0.5 ${jasaPrice > 0 ? 'text-[#F4511E]' : strongText}`}>
                        {formatCurrency(jasaPrice)}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('Tanggal PO', 'PO Date')}</span>
                      <span className={`font-mono tabular-nums block mt-0.5 ${strongText}`}>
                        {invoiceItem.tanggalRO ? formatDate(invoiceItem.tanggalRO) : '-'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('Jatuh Tempo', 'Due Date')}</span>
                      <span className={`font-mono tabular-nums block mt-0.5 ${strongText}`}>
                        {dueText}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('Jumlah Rit', 'Trip Count')}</span>
                      <span className={`font-mono tabular-nums font-semibold block mt-0.5 ${strongText}`}>
                        {ritCount} {tr('Rit', ritCount === 1 ? 'Trip' : 'Trips')}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('Periode Pengiriman', 'Delivery Period')}</span>
                      <span className={`font-mono tabular-nums break-words block mt-0.5 ${strongText}`}>
                        {periodeLabel}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* BLOCK 3: Billing Breakdown & Recalculation Card (Read-Only Informational) */}
              <div className={`border rounded-xl p-4 space-y-3.5 ${cardSurface}`}>
                <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b ${dividerClass}`}>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-[10px] font-bold uppercase tracking-wider ${mutedText}`}>
                      {tr('Rincian Kalkulasi Tagihan', 'Billing Calculation Breakdown')}
                    </span>
                    <div className={`inline-flex items-center gap-1 p-0.5 rounded-lg border ${tileSurface}`}>
                      <button
                        type="button"
                        disabled={!canToggleRecalc}
                        onClick={() => handleToggleRecalc(false)}
                        className={`h-7 px-2.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed ${
                          canToggleRecalc ? 'cursor-pointer' : ''
                        } ${
                          !isRecalcActive
                            ? 'bg-[#F4511E] text-white'
                            : isDark
                              ? 'text-neutral-400 hover:text-white'
                              : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        {tr('Default', 'Default')}
                      </button>
                      <button
                        type="button"
                        disabled={!canToggleRecalc}
                        onClick={() => handleToggleRecalc(true)}
                        className={`h-7 px-2.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed ${
                          canToggleRecalc ? 'cursor-pointer' : ''
                        } ${
                          isRecalcActive
                            ? 'bg-[#F4511E] text-white'
                            : isDark
                              ? 'text-neutral-400 hover:text-white'
                              : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        {tr('Rekalkulasi', 'Recalculated')}
                      </button>
                    </div>
                  </div>

                  <Button
                    size="xs"
                    variant="outline"
                    icon={!canToggleRecalc && !isRecalculating ? Lock : RotateCw}
                    isLoading={isRecalculating}
                    disabled={!canToggleRecalc}
                    onClick={() => handleToggleRecalc(isRecalcActive)}
                    className={`h-8 px-3 text-[11px] ${
                      canToggleRecalc
                        ? 'hover:border-[#F4511E] hover:text-[#F4511E]'
                        : 'opacity-50 cursor-not-allowed'
                    }`}
                  >
                    {!canToggleRecalc && !isRecalculating
                      ? tr('Terkunci', 'Locked')
                      : tr('Refresh Rekalkulasi', 'Refresh Recalculation')}
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div className={`border rounded-lg px-3 py-2.5 ${tileSurface}`}>
                    <span className={`text-[10px] font-semibold uppercase tracking-wider block ${mutedText}`}>
                      {tr('Sub Total (DPP)', 'Sub Total (Tax Base)')}
                    </span>
                    <span className={`font-mono tabular-nums font-bold text-xs block mt-1 ${strongText}`}>
                      {formatCurrency(subtotalDpp)}
                    </span>
                  </div>

                  <div className={`border rounded-lg px-3 py-2.5 ${tileSurface}`}>
                    <span className={`text-[10px] font-semibold uppercase tracking-wider block ${mutedText}`}>
                      {tr('PPN', 'VAT')} {ppnRate}%
                    </span>
                    <span className={`font-mono tabular-nums font-bold text-xs block mt-1 ${strongText}`}>
                      +{formatCurrency(ppnVal)}
                    </span>
                  </div>

                  <div className={`border rounded-lg px-3 py-2.5 ${tileSurface}`}>
                    <span className={`text-[10px] font-semibold uppercase tracking-wider block ${mutedText}`}>
                      {pphLabel}
                    </span>
                    <span className={`font-mono tabular-nums font-bold text-xs block mt-1 ${strongText}`}>
                      −{formatCurrency(pphVal)}
                    </span>
                  </div>

                  <div className={`border rounded-lg px-3 py-2.5 ${tileSurface}`}>
                    <span className={`text-[10px] font-semibold uppercase tracking-wider block ${mutedText}`}>
                      {tr('Diskon', 'Discount')}
                    </span>
                    <span className={`font-mono tabular-nums font-bold text-xs block mt-1 ${strongText}`}>
                      {diskonVal > 0 ? `−${formatCurrency(diskonVal)}` : formatCurrency(0)}
                    </span>
                  </div>

                  <div className={`border rounded-lg px-3 py-2.5 flex flex-col justify-center ${tileSurface}`}>
                    <span className={`text-[10px] font-semibold uppercase tracking-wider block ${mutedText}`}>
                      {tr('Selisih Total Tagihan', 'Total Variance')}
                    </span>
                    <span className={`font-mono tabular-nums font-bold text-xs block mt-1 ${selisihTagihan !== 0 ? 'text-[#F4511E]' : strongText}`}>
                      {selisihTagihan > 0 ? `+${formatCurrency(selisihTagihan)}` : formatCurrency(selisihTagihan)}
                    </span>
                  </div>

                  <div className={`border rounded-lg px-3 py-2.5 flex flex-col justify-center ${accentNotice}`}>
                    <span className="text-[10px] font-semibold uppercase tracking-wider block">
                      {tr('Total Tagihan Akhir', 'Grand Total')}
                    </span>
                    <span className="font-mono tabular-nums font-bold text-sm text-[#F4511E] block mt-1">
                      {formatCurrency(finalTagihan)}
                    </span>
                  </div>
                </div>
              </div>

              {/* BLOCK 4: Good Issue / Surat Jalan Table (Expanded by default, collapsible; includes Shipping Service) */}
              {gis.length > 0 && (
                <div className={`border rounded-xl overflow-hidden ${cardSurface}`}>
                  <button
                    type="button"
                    onClick={() => setShowGoodIssueList((p) => !p)}
                    className={`w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                      showGoodIssueList ? `border-b ${dividerClass}` : ''
                    } ${isDark ? 'hover:bg-white/[0.02]' : 'hover:bg-slate-100/70'}`}
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-[10px] font-bold uppercase tracking-wider ${mutedText}`}>
                        {tr(
                          `Rincian GI / Surat Jalan (${gis.length} GI)`,
                          `GI / Surat Jalan Details (${gis.length} ${gis.length === 1 ? 'GI' : 'GIs'})`
                        )}
                      </span>
                      {hasGiShipping && (
                        <span className={`inline-flex items-center gap-1 text-[9px] px-2 py-0.5 rounded-full border font-semibold ${accentNotice}`}>
                          <Truck className="w-2.5 h-2.5 shrink-0" />
                          <span>{tr('Termasuk Jasa Angkut', 'Includes Shipping Service')}</span>
                        </span>
                      )}
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 shrink-0 transition-transform ${mutedText} ${showGoodIssueList ? 'rotate-180' : ''}`}
                    />
                  </button>

                  {showGoodIssueList && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs font-sans">
                        <thead>
                          <tr className={`text-[10px] font-semibold uppercase tracking-wider border-b ${dividerClass} ${isDark ? 'bg-[#121518] text-neutral-400' : 'bg-white text-slate-500'}`}>
                            <th className="py-2.5 px-3.5 whitespace-nowrap">{tr('No. Nota / GI', 'Ticket / GI No.')}</th>
                            <th className="py-2.5 px-3.5 whitespace-nowrap">{tr('Nopol', 'Plate No.')}</th>
                            <th className="py-2.5 px-3.5">{tr('Material / Jasa Kirim', 'Material / Shipping Service')}</th>
                            <th className="py-2.5 px-3.5 whitespace-nowrap">{tr('Tgl Nota', 'Nota Date')}</th>
                            <th className="py-2.5 px-3.5 text-right whitespace-nowrap">{tr('Volume', 'Volume')}</th>
                            <th className="py-2.5 px-3.5 text-right whitespace-nowrap">{tr('Total DPP', 'Total Tax Base')}</th>
                          </tr>
                        </thead>
                        <tbody className={`divide-y ${isDark ? 'divide-[#22262A]' : 'divide-slate-200'}`}>
                          {gis.map((g, giIdx) => {
                            const rowJasaDpp = Number(g.jasaAngkutDpp || 0);
                            const rowMatDpp = Math.max(0, Number(g.totalDpp || 0) - rowJasaDpp);
                            return (
                              <tr
                                key={g.suratJalanId || g.id || giIdx}
                                className={isDark ? 'hover:bg-white/[0.025]' : 'hover:bg-white/80'}
                              >
                                <td className="py-2.5 px-3.5 whitespace-nowrap">
                                  <div className={`font-mono tabular-nums font-semibold ${strongText}`}>
                                    {g.nomorNota || g.nomorSuratJalan || `GI-${g.suratJalanId || g.id}`}
                                  </div>
                                  {g.tanggalJurnal && (
                                    <div className={`text-[10px] font-mono tabular-nums ${mutedText}`}>
                                      {tr('Jurnal:', 'Journal:')} {g.tanggalJurnal}
                                    </div>
                                  )}
                                </td>
                                <td className={`py-2.5 px-3.5 font-mono tabular-nums whitespace-nowrap ${mutedText}`}>
                                  {g.nopol || '-'}
                                </td>
                                <td className={`py-2.5 px-3.5 ${strongText}`}>
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-semibold">{g.materialNama || invoiceItem.material || '-'}</span>
                                    <span className={`text-[10px] font-mono tabular-nums ${mutedText}`}>
                                      ({formatCurrency(rowMatDpp)})
                                    </span>
                                  </div>
                                  {g.jasaAngkutNama && (
                                    <div className={`flex items-center gap-1.5 flex-wrap text-[10px] mt-0.5 ${mutedText}`}>
                                      <span>+ {g.jasaAngkutNama}</span>
                                      <span className="font-mono tabular-nums">
                                        ({formatCurrency(rowJasaDpp)})
                                      </span>
                                    </div>
                                  )}
                                </td>
                                <td className={`py-2.5 px-3.5 font-mono tabular-nums whitespace-nowrap ${strongText}`}>
                                  {g.notaDate ? formatDate(g.notaDate) : '-'}
                                </td>
                                <td className={`py-2.5 px-3.5 text-right font-mono tabular-nums whitespace-nowrap ${mutedText}`}>
                                  {Number(g.volume || 0).toFixed(2)} m³
                                </td>
                                <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-bold text-[#F4511E] whitespace-nowrap">
                                  {formatCurrency(g.totalDpp)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr className={`border-t-2 font-semibold ${dividerClass} ${isDark ? 'bg-[#121518]' : 'bg-white'}`}>
                            <td colSpan={3} className={`py-2.5 px-3.5 text-[11px] ${mutedText}`}>
                              <span className={`font-bold ${strongText}`}>
                                {tr(`Total: ${gis.length} GI`, `Total: ${gis.length} ${gis.length === 1 ? 'GI' : 'GIs'}`)}
                              </span>
                              {hasGiShipping && (
                                <span className="block sm:inline sm:ml-2 font-mono tabular-nums text-[10px]">
                                  (Material: {formatCurrency(totalGiMaterialDpp)} + {tr('Jasa Kirim', 'Shipping')}: {formatCurrency(totalGiJasaDpp)})
                                </span>
                              )}
                            </td>
                            <td className={`py-2.5 px-3.5 text-right text-[10px] uppercase tracking-wider ${mutedText}`}>
                              {tr('Total DPP', 'Total Tax Base')}
                            </td>
                            <td className={`py-2.5 px-3.5 text-right font-mono tabular-nums font-bold whitespace-nowrap ${strongText}`}>
                              {totalGiVolume.toFixed(2)} m³
                            </td>
                            <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-bold text-[#F4511E] whitespace-nowrap">
                              {formatCurrency(totalGiDpp)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* BLOCK 5: Handover & Payment Settlement (Two distinct stacked sequential rows) */}
              <div className={`border rounded-xl p-4 space-y-3.5 ${cardSurface}`}>
                <div className={`pb-2.5 border-b ${dividerClass}`}>
                  <span className={`text-xs font-bold uppercase tracking-wider block ${strongText}`}>
                    {tr('Serah Terima & Pelunasan Pembayaran', 'Handover & Payment Settlement')}
                  </span>
                </div>

                <div className="space-y-3.5">
                  {/* Stage 1: Handover Details */}
                  <div
                    ref={(el) => { stageRefs.current['stage-1'] = el; }}
                    className={`p-3.5 rounded-xl border space-y-3 scroll-mt-4 transition-all duration-300 ${
                      highlightedStage === 'stage-1' ? 'ring-2 ring-[#F4511E]/70' : ''
                    } ${isHandoverSaved ? `${tileSurface} border-[#F4511E]/40` : tileSurface}`}
                  >
                    <div className={`flex items-center justify-between gap-2 pb-2 border-b ${dividerClass}`}>
                      <span className={`inline-flex items-center gap-2 font-bold text-xs flex-wrap ${strongText}`}>
                        <span
                          data-testid="invoice-stage-nav-badge-1"
                          className={stageNavBadgeClass(isHandoverSaved)}
                        >
                          {tr('Tahap 1', 'Stage 1')}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <FileText className="w-4 h-4 text-[#F4511E] shrink-0" />
                          <span>{tr('Rincian Serah Terima', 'Handover Details')}</span>
                        </span>
                      </span>
                      {renderStatusPill(isHandoverSaved, tr('Selesai', 'Completed'), tr('Belum Selesai', 'Pending'))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <span className={`text-[10px] font-semibold uppercase tracking-wider block mb-1 ${mutedText}`}>
                          {tr('Disahkan Oleh (Auto)', 'Authorized By (Auto)')}
                        </span>
                        <div className={`h-9 px-3 flex items-center rounded-lg border text-xs font-medium truncate ${cardSurface} ${strongText}`}>
                          {invoiceItem.disahkanOleh || (tanggalSerahTerima ? (currentUser?.name || '-') : '-')}
                        </div>
                      </div>

                      <div>
                        <label className={`text-[10px] font-semibold uppercase tracking-wider block mb-1 ${mutedText}`}>
                          {tr('Tanggal Serah Terima', 'Handover Date')} <span className="text-[#F4511E]">*</span>
                        </label>
                        <input
                          type="date"
                          required
                          disabled={!canEditHandover}
                          value={tanggalSerahTerima}
                          onChange={(e) => setTanggalSerahTerima(e.target.value)}
                          className={`w-full h-9 px-3 rounded-lg border text-xs font-mono tabular-nums focus:outline-none focus:border-[#F4511E] disabled:opacity-60 disabled:cursor-not-allowed ${inputSurface}`}
                        />
                      </div>
                    </div>

                    <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2.5 border-t ${dividerClass}`}>
                      <span className={`text-[11px] ${mutedText}`}>
                        {isHandoverSaved
                          ? tr(
                              `Selesai pada ${formatDate(invoiceItem.tanggalSerahTerima)}. Tahap 2 (Rincian Pelunasan) telah terbuka.`,
                              `Completed on ${formatDate(invoiceItem.tanggalSerahTerima)}. Stage 2 (Payment Settlement) is unlocked.`
                            )
                          : tanggalSerahTerima
                            ? tr('Siap disimpan — klik Simpan untuk mengunci Tahap 1 dan membuka Tahap 2.', 'Ready to save — click Save to lock Stage 1 and unlock Stage 2.')
                            : tr('Wajib isi Tanggal Serah Terima untuk membuka Tahap 2.', 'Handover Date is required to unlock Stage 2.')}
                      </span>
                      <Button
                        size="sm"
                        variant={isHandoverSaved ? 'outline' : 'primary'}
                        icon={isHandoverSaved ? CheckCircle2 : Save}
                        isLoading={isSavingHandover}
                        disabled={!canSaveHandover}
                        onClick={handleSaveHandover}
                        data-testid="invoice-save-handover-btn"
                        className={`h-9 px-3.5 text-xs whitespace-nowrap ${
                          isHandoverSaved
                            ? 'border-[#F4511E]/40 text-[#F4511E] opacity-80 cursor-not-allowed'
                            : canSaveHandover
                              ? 'bg-[#F4511E] hover:bg-[#D84315] border-[#F4511E] text-white font-semibold'
                              : 'opacity-50 cursor-not-allowed'
                        }`}
                      >
                        {isHandoverSaved ? tr('Tersimpan', 'Saved') : tr('Simpan Serah Terima', 'Save Handover')}
                      </Button>
                    </div>
                  </div>

                  {/* Stage 2: Payment Settlement Details (Locked until Stage 1 Handover is saved) */}
                  <div
                    ref={(el) => { stageRefs.current['stage-2'] = el; }}
                    className={`p-3.5 rounded-xl border space-y-3 scroll-mt-4 transition-all duration-300 ${
                      highlightedStage === 'stage-2' ? 'ring-2 ring-[#F4511E]/70' : ''
                    } ${
                      isSettlementDone
                        ? `${tileSurface} border-[#F4511E]/40`
                        : !isHandoverSaved
                          ? `${tileSurface} opacity-75`
                          : tileSurface
                    }`}
                  >
                    <div className={`flex items-center justify-between gap-2 pb-2 border-b ${dividerClass}`}>
                      <span className={`inline-flex items-center gap-2 font-bold text-xs flex-wrap ${strongText}`}>
                        <span
                          data-testid="invoice-stage-nav-badge-2"
                          className={stageNavBadgeClass(isSettlementDone)}
                        >
                          {tr('Tahap 2', 'Stage 2')}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Landmark className="w-4 h-4 text-[#F4511E] shrink-0" />
                          <span>{tr('Rincian Pelunasan', 'Payment Settlement Details')}</span>
                        </span>
                      </span>
                      <span
                        data-testid="invoice-settlement-status-badge"
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap ${
                          isSettlementDone ? 'bg-[#F4511E] border-[#F4511E] text-white' : neutralPill
                        }`}
                      >
                        {isSettlementDone ? (
                          <>
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                            <span>{tr('Lunas', 'Paid')}</span>
                          </>
                        ) : !isHandoverSaved ? (
                          <>
                            <Lock className="w-3 h-3 shrink-0" />
                            <span>{tr('Terkunci', 'Locked')}</span>
                          </>
                        ) : (
                          <>
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>{tr('Belum Lunas', 'Unpaid')}</span>
                          </>
                        )}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <div>
                        <label className={`text-[10px] font-semibold uppercase tracking-wider block mb-1 ${mutedText}`}>
                          {tr('Kirim ke Rekening', 'Transfer to Account')}
                        </label>
                        <select
                          disabled={!canEditSettlement}
                          value={selectedBankAccountId}
                          onChange={(e) => setSelectedBankAccountId(e.target.value)}
                          className={`w-full h-9 px-2.5 rounded-lg border text-xs focus:outline-none focus:border-[#F4511E] disabled:opacity-60 disabled:cursor-not-allowed ${inputSurface}`}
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
                        <span className={`text-[10px] font-semibold uppercase tracking-wider block mb-1 ${mutedText}`}>
                          {tr('Atas Nama (Auto)', 'Account Name (Auto)')}
                        </span>
                        <div className={`h-9 px-3 flex items-center rounded-lg border text-xs font-medium truncate ${cardSurface} ${strongText}`}>
                          {selectedBankAcc?.rekeningAtasNama || invoiceItem.rekeningAtasNama || 'PT BINTANG ANDALAN SEMESTA'}
                        </div>
                      </div>

                      <div>
                        <span className={`text-[10px] font-semibold uppercase tracking-wider block mb-1 ${mutedText}`}>
                          {tr('Disahkan Oleh (Auto)', 'Authorized By (Auto)')}
                        </span>
                        <div className={`h-9 px-3 flex items-center rounded-lg border text-xs font-medium truncate ${cardSurface} ${strongText}`}>
                          {invoiceItem.paidMarkedBy || (selectedBankAccountId && nomorReferensi && tanggalLunas ? (currentUser?.name || '-') : '-')}
                        </div>
                      </div>

                      <div className="sm:col-span-2 lg:col-span-2">
                        <label className={`text-[10px] font-semibold uppercase tracking-wider block mb-1 ${mutedText}`}>
                          {tr('Nomor Referensi', 'Reference Number')}
                        </label>
                        <input
                          type="text"
                          disabled={!canEditSettlement}
                          value={nomorReferensi}
                          onChange={(e) => setNomorReferensi(e.target.value)}
                          placeholder={tr('No. Ref Transfer', 'Transfer Ref No.')}
                          className={`w-full h-9 px-3 rounded-lg border text-xs font-mono tabular-nums focus:outline-none focus:border-[#F4511E] disabled:opacity-60 disabled:cursor-not-allowed ${inputSurface}`}
                        />
                      </div>

                      <div>
                        <label className={`text-[10px] font-semibold uppercase tracking-wider block mb-1 ${mutedText}`}>
                          {tr('Tanggal Lunas', 'Paid Date')}
                        </label>
                        <input
                          type="date"
                          disabled={!canEditSettlement}
                          value={tanggalLunas}
                          onChange={(e) => setTanggalLunas(e.target.value)}
                          className={`w-full h-9 px-3 rounded-lg border text-xs font-mono tabular-nums focus:outline-none focus:border-[#F4511E] disabled:opacity-60 disabled:cursor-not-allowed ${inputSurface}`}
                        />
                      </div>
                    </div>

                    <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2.5 border-t ${dividerClass}`}>
                      <span className={`text-[11px] ${mutedText}`}>
                        {!isHandoverSaved
                          ? tr(
                              'Terkunci: selesaikan Tahap 1 (Rincian Serah Terima) terlebih dahulu.',
                              'Locked: complete Stage 1 (Handover Details) first.'
                            )
                          : isSettlementDone
                            ? tr(
                                `Selesai pada ${formatDate(invoiceItem.tanggalBayar || tanggalLunas)}. Rincian pelunasan terkunci secara permanen.`,
                                `Completed on ${formatDate(invoiceItem.tanggalBayar || tanggalLunas)}. Payment settlement is permanently locked.`
                              )
                            : !isSettlementFormValid
                              ? tr(
                                  'Wajib isi Rekening Tujuan, Nomor Referensi, dan Tanggal Lunas untuk mengaktifkan Simpan.',
                                  'Transfer Account, Reference Number, and Paid Date are required to enable Save.'
                                )
                              : tr('Siap disimpan — klik Simpan untuk menyelesaikan dan mengunci pelunasan.', 'Ready to save — click Save to complete and lock settlement.')}
                      </span>
                      <Button
                        variant={isSettlementDone ? 'outline' : 'primary'}
                        size="sm"
                        icon={isSettlementDone ? CheckCircle2 : !isHandoverSaved ? Lock : Save}
                        isLoading={isSavingSettlement}
                        disabled={!canSaveSettlement}
                        onClick={handleSaveSettlement}
                        data-testid="invoice-save-settlement-btn"
                        className={`h-9 px-3.5 text-xs whitespace-nowrap ${
                          isSettlementDone
                            ? 'border-[#F4511E]/40 text-[#F4511E] opacity-80 cursor-not-allowed'
                            : canSaveSettlement
                              ? 'bg-[#F4511E] hover:bg-[#D84315] border-[#F4511E] text-white font-semibold'
                              : 'opacity-50 cursor-not-allowed'
                        }`}
                      >
                        {isSettlementDone
                          ? tr('Tersimpan', 'Saved')
                          : isSavingSettlement
                            ? tr('Menyimpan...', 'Saving...')
                            : tr('Simpan Rincian Pelunasan', 'Save Settlement Details')}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: AUDIT TRAIL (Single-tone clean timeline matching BkkDetailWorkflowModal) */}
          {activeTab === 'audit' && (
            <div className="space-y-3 font-sans text-xs">
              {loadingAudit ? (
                <div className={`p-10 text-center rounded-xl border ${cardSurface} ${mutedText}`}>
                  {tr('Memuat jejak audit...', 'Loading audit trail...')}
                </div>
              ) : !Array.isArray(auditLogs) || auditLogs.length === 0 ? (
                <div className={`p-10 text-center rounded-xl border border-dashed space-y-2 ${cardSurface} ${mutedText}`}>
                  <History className="w-7 h-7 mx-auto opacity-40" />
                  <p>{tr('Belum ada rekaman jejak audit untuk Faktur Invoice ini.', 'No audit trail records for this Invoice yet.')}</p>
                </div>
              ) : (
                <div className={`relative pl-6 space-y-3 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-px ${isDark ? 'before:bg-[#282D35]' : 'before:bg-slate-200'}`}>
                  {auditLogs.map((log) => {
                    const isAccentAction =
                      log.action === 'INVOICE_CREATED' ||
                      log.action === 'SUBMIT' ||
                      log.action === 'UPLOAD_JOURNAL_PROGRAM' ||
                      log.action === 'UPLOAD_FINANCIAL_MANAGEMENT' ||
                      log.action === 'INVOICE_APPROVED' ||
                      log.action === 'APPROVE' ||
                      log.action === 'LUNAS';

                    let icon = <Info className={`w-3.5 h-3.5 ${mutedText}`} />;
                    if (log.action === 'INVOICE_CREATED' || log.action === 'SUBMIT') {
                      icon = <FileText className="w-3.5 h-3.5 text-[#F4511E]" />;
                    } else if (log.action === 'UPLOAD_JOURNAL_PROGRAM') {
                      icon = <Database className="w-3.5 h-3.5 text-[#F4511E]" />;
                    } else if (log.action === 'UPLOAD_FINANCIAL_MANAGEMENT') {
                      icon = <Landmark className="w-3.5 h-3.5 text-[#F4511E]" />;
                    } else if (
                      log.action === 'INVOICE_APPROVED' ||
                      log.action === 'APPROVE' ||
                      log.action === 'LUNAS'
                    ) {
                      icon = <ShieldCheck className="w-3.5 h-3.5 text-[#F4511E]" />;
                    } else if (log.action === 'DOCUMENT_PRINTED' || log.action === 'PRINT') {
                      icon = <Printer className={`w-3.5 h-3.5 ${mutedText}`} />;
                    } else if (
                      log.action === 'INVOICE_REJECTED' ||
                      log.action === 'REJECT' ||
                      log.action === 'TOLAK'
                    ) {
                      icon = <XCircle className={`w-3.5 h-3.5 ${mutedText}`} />;
                    }

                    return (
                      <div key={log.id} className="relative">
                        <div className={`absolute -left-6 top-2 w-5 h-5 rounded-full border flex items-center justify-center ${tileSurface}`}>
                          {icon}
                        </div>

                        <div className={`p-3.5 rounded-xl border space-y-2 ${cardSurface}`}>
                          <div className={`flex items-center justify-between gap-2 pb-2 border-b ${dividerClass}`}>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap ${isAccentAction ? accentNotice : neutralPill}`}>
                              {log.action}
                            </span>
                            <span className={`text-[11px] font-mono tabular-nums ${mutedText}`}>
                              {log.timestamp ? `${formatDateTime(log.timestamp)} WIB` : '-'}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className={mutedText}>
                              {tr('Oleh:', 'By:')}{' '}
                              <strong className={strongText}>{log.actorName || tr('Sistem', 'System')}</strong>
                            </span>
                            <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${neutralPill}`}>
                              {log.actorRole || 'System'}
                            </span>
                          </div>

                          {log.details != null && (
                            <div className={`p-2.5 rounded-lg border text-[11px] ${tileSurface}`}>
                              {typeof log.details === 'string' ? (
                                <span className={mutedText}>{log.details}</span>
                              ) : typeof log.details === 'object' ? (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                                  {Object.entries(log.details).map(([k, v]) => (
                                    <div key={k} className="flex items-start justify-between gap-2 min-w-0">
                                      <span className={`shrink-0 capitalize ${mutedText}`}>
                                        {k.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ')}
                                      </span>
                                      <span className={`font-mono tabular-nums text-right truncate ${strongText}`}>
                                        {typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <span className={mutedText}>{String(log.details)}</span>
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

          {/* BOTTOM CONTROLS: Close left, Print right (matching BkkDetailWorkflowModal) */}
          <div className={`flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between pt-3.5 border-t gap-2 ${dividerClass}`}>
            <Button
              variant="outline"
              size="sm"
              onClick={onClose}
              className="h-9 px-3.5 text-xs whitespace-nowrap justify-center w-full sm:w-auto"
            >
              {tr('Tutup', 'Close')}
            </Button>

            <Button
              variant="outline"
              size="sm"
              icon={Printer}
              disabled={!canPrintInvoice}
              onClick={() => canPrintInvoice && onOpenPrintModal && onOpenPrintModal(invoiceItem)}
              className={`h-9 px-3.5 text-xs whitespace-nowrap justify-center w-full sm:w-auto ${
                canPrintInvoice
                  ? 'hover:border-[#F4511E] hover:text-[#F4511E]'
                  : 'opacity-40 cursor-not-allowed'
              }`}
              title={
                canPrintInvoice
                  ? tr('Cetak Dokumen Fisik A4', 'Print Physical A4 Document')
                  : tr('Invoice ditolak atau ditarik tidak dapat dicetak', 'Rejected or withdrawn invoice cannot be printed')
              }
            >
              {tr('Cetak Dokumen Fisik', 'Print Physical Document')}
            </Button>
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
        <div className="p-5 space-y-4 font-sans text-xs">
          <div className={`p-3.5 rounded-xl border flex items-start gap-2.5 leading-relaxed ${accentNotice}`}>
            {confirmUploadStep === 'journal' ? (
              <Database className="w-4 h-4 shrink-0 text-[#F4511E] mt-0.5" />
            ) : (
              <Landmark className="w-4 h-4 shrink-0 text-[#F4511E] mt-0.5" />
            )}
            <p className={isDark ? 'text-neutral-200' : 'text-slate-700'}>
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
          <div className={`flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t ${dividerClass}`}>
            <Button
              size="sm"
              variant="outline"
              disabled={isExecutingCommand}
              onClick={() => setConfirmUploadStep(null)}
              className="h-9 px-3.5 text-xs whitespace-nowrap justify-center w-full sm:w-auto"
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
              className="h-9 px-3.5 text-xs whitespace-nowrap justify-center w-full sm:w-auto bg-[#F4511E] hover:bg-[#D84315] border-[#F4511E] text-white font-semibold"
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
