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
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { useApp } from '../../context/AppContext';
import {
  formatCurrency,
  formatCurrencyExact,
  formatExactNumber,
  formatDate,
  formatDateTime,
  deriveGiDates,
  summarizeDateRange,
  exactAdd,
  exactMultiply,
  exactSum,
} from '../../utils/formatters';
import { Modal, Button, Select, WorkflowStageNav } from '../../components/ui';

export default function BkkDetailWorkflowModal({
  isOpen,
  onClose,
  bkkItem: propBkkItem,
  onOpenPrintModal,
  onBkkUpdated,
  initialTab,
}) {
  const { isSuperAdmin } = useAuth();
  const {
    bkkList,
    bankAccounts,
    suppliers,
    fetchBkkAuditTrail,
    requestBkkFinanceApproval,
    updateBkkSupplier,
    updateBkkAdjustments,
    updateBkkBookkeeping,
  } = useData();

  const bkkItem = useMemo(() => {
    if (!propBkkItem) return null;
    return (Array.isArray(bkkList) ? bkkList.find((b) => b.id === propBkkItem.id) : null) || propBkkItem;
  }, [propBkkItem, bkkList]);

  const { addToast } = useToast();
  const { isDark, language } = useApp();
  const tr = (id, en) => (language === 'en' ? en : id);

  // Shared visual tokens (Single-tone #F4511E + neutral grays/slate, Dark/Light aware)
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

  // Editable Bookkeeping states (active while PENDING)
  const [bookkeepingForm, setBookkeepingForm] = useState({
    tanggalPembukuanTahap1: '',
    rekeningSumber: '',
    rekeningSumberAtasNama: '',
    nomorReferensiPembukuan: '',
    tanggalPembukuanTahap2: '',
  });
  const [isSavingBookkeeping, setIsSavingBookkeeping] = useState(false);

  // Editable Supplier state (active while PENDING)
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [isSavingSupplier, setIsSavingSupplier] = useState(false);

  // Track the BKK ID to initialize modal state strictly ONCE per item opening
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
    if (!isOpen) {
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
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && bkkItem?.id) {
      if (lastOpenedIdRef.current !== bkkItem.id) {
        lastOpenedIdRef.current = bkkItem.id;
        const defaultTab = initialTab === 'audit' ? 'audit' : 'summary';
        setActiveTab(defaultTab);
        setConfirmUploadStep(null);
        setIsExecutingCommand(false);
      }
      const matchingBank = Array.isArray(bankAccounts)
        ? bankAccounts.find((acc) => `${acc.bank} - ${acc.nomorRekening}` === bkkItem.rekeningSumber || acc.nomorRekening === bkkItem.rekeningSumber)
        : null;
      setBookkeepingForm({
        tanggalPembukuanTahap1: bkkItem.tanggalPembukuanTahap1 || '',
        rekeningSumber: bkkItem.rekeningSumber || '',
        rekeningSumberAtasNama:
          bkkItem.rekeningSumberAtasNama ||
          matchingBank?.rekeningAtasNama ||
          matchingBank?.atasNama ||
          matchingBank?.pemilik ||
          '',
        nomorReferensiPembukuan: bkkItem.nomorReferensiPembukuan || '',
        tanggalPembukuanTahap2: bkkItem.tanggalPembukuanTahap2 || '',
      });
      setSelectedSupplierId(bkkItem.supplierId ? String(bkkItem.supplierId) : '');
    } else if (!isOpen) {
      lastOpenedIdRef.current = null;
      setConfirmUploadStep(null);
      setIsExecutingCommand(false);
    }
  }, [
    isOpen,
    bkkItem?.id,
    bkkItem?.tanggalPembukuanTahap1,
    bkkItem?.rekeningSumber,
    bkkItem?.rekeningSumberAtasNama,
    bkkItem?.nomorReferensiPembukuan,
    bkkItem?.tanggalPembukuanTahap2,
    bkkItem?.supplierId,
    bankAccounts,
    initialTab,
  ]);

  const loadAuditTrail = useCallback(async () => {
    if (!bkkItem?.id) return;
    setLoadingAudit(true);
    try {
      const logs = await fetchBkkAuditTrail(bkkItem.id);
      setAuditLogs(Array.isArray(logs) ? logs : []);
    } catch (err) {
      console.error('Error fetching BKK audit trail:', err);
    } finally {
      setLoadingAudit(false);
    }
  }, [bkkItem?.id, fetchBkkAuditTrail]);

  useEffect(() => {
    if (isOpen && bkkItem?.id) {
      loadAuditTrail();
    }
  }, [isOpen, bkkItem?.id, loadAuditTrail]);

  const [isEditingAdjustments, setIsEditingAdjustments] = useState(false);
  const [adjustmentDrafts, setAdjustmentDrafts] = useState([]);
  const [isSavingAdjustments, setIsSavingAdjustments] = useState(false);

  useEffect(() => {
    setIsEditingAdjustments(false);
    setAdjustmentDrafts([]);
  }, [bkkItem?.id]);

  const adjustmentPeriods = useMemo(() => {
    const set = new Set();
    const sourceLines = Array.isArray(bkkItem?.giTransactions) && bkkItem.giTransactions.length > 0
      ? bkkItem.giTransactions
      : (Array.isArray(bkkItem?.lines) ? bkkItem.lines : []);
    for (const ln of sourceLines) {
      const derived = deriveGiDates({
        notaDate: ln.notaDate,
        tanggalGi: ln.sjTanggalGi || ln.tanggalJurnal,
        tanggalDibuat: ln.sjTanggalDibuat,
      });
      const expDate = ln.expenseDate || derived.expenseDate || ln.notaDate || ln.tanggalJurnal;
      if (expDate) set.add(String(expDate).slice(0, 7));
    }
    const list = Array.from(set).sort();
    return {
      periods: list,
      isMultiMonth: list.length > 1,
      latestPeriod: list[list.length - 1] || '',
    };
  }, [bkkItem]);

  const adjustmentEditSummary = useMemo(() => {
    const baseNet = exactAdd(Number(bkkItem?.totalBruto || 0), -Number(bkkItem?.totalPotonganPph || 0));
    if (!isEditingAdjustments) {
      return {
        baseNet,
        netAdjustment: Number(bkkItem?.totalAdjustment || 0),
        finalTotal: Number(bkkItem?.totalNetto ?? bkkItem?.amount ?? baseNet),
        rowResults: new Map(),
        hasInvalidRows: false,
        isTotalNonPositive: false,
      };
    }

    const rowResults = new Map();
    const signedValues = [];
    let hasInvalidRows = false;

    for (const row of adjustmentDrafts) {
      const qtyStr = String(row.quantity ?? '').trim();
      const priceStr = String(row.price ?? '').trim();
      const qtyNum = Number(qtyStr);
      const priceNum = Number(priceStr);
      const validQty = qtyStr !== '' && Number.isFinite(qtyNum) && qtyNum > 0;
      const validPrice = priceStr !== '' && Number.isFinite(priceNum) && priceNum > 0;

      if (!validQty || !validPrice) {
        hasInvalidRows = true;
        rowResults.set(row.key, { valid: false, validQty, validPrice, amount: 0 });
        continue;
      }
      const amount = exactMultiply(qtyStr, priceStr);
      const signed = row.type === 'deduction' ? -amount : amount;
      rowResults.set(row.key, { valid: true, validQty: true, validPrice: true, amount, signed });
      signedValues.push(signed);
    }

    const netAdjustment = exactSum(signedValues);
    const finalTotal = exactAdd(baseNet, netAdjustment);
    return {
      baseNet,
      netAdjustment,
      finalTotal,
      rowResults,
      hasInvalidRows,
      isTotalNonPositive: finalTotal <= 0,
    };
  }, [bkkItem, isEditingAdjustments, adjustmentDrafts]);

  if (!isOpen || !bkkItem) return null;

  // Normalized Status
  const statusStr = String(bkkItem.status || '').toLowerCase();
  const isPaid =
    statusStr === 'paid' ||
    statusStr === 'approved' ||
    String(bkkItem.statusBayar || '').toLowerCase() === 'lunas';
  const isPendingApproval = statusStr === 'pending' || statusStr === 'pending_approval' || statusStr === 'menunggu_approval';
  const isRejected = statusStr === 'rejected' || statusStr === 'ditolak';
  const isWithdrawn = statusStr === 'ditarik';

  const journalUploaded = Boolean(bkkItem.journalUploaded);
  const financeUploaded = Boolean(bkkItem.financeUploaded);
  const financeSyncStatus = String(
    bkkItem.financeSyncStatus || (financeUploaded && journalUploaded ? 'APPROVED' : 'NONE')
  ).toUpperCase();
  const isFinanceSyncPending = financeSyncStatus === 'PENDING_APPROVAL';
  const isFinanceSyncApproved = financeSyncStatus === 'APPROVED' || (financeUploaded && journalUploaded);
  const isFinanceSyncRejected = financeSyncStatus === 'REJECTED';
  const canRequestFinanceApproval =
    isPendingApproval && !isFinanceSyncPending && !isFinanceSyncApproved && !isExecutingCommand;
  const canEditSupplier =
    (isPendingApproval || statusStr === 'approved') && !financeUploaded && !isFinanceSyncPending;
  const hasFinanceRequestSubmitted =
    financeSyncStatus !== 'NONE' ||
    financeUploaded ||
    journalUploaded ||
    Boolean(bkkItem.financeCommandRef) ||
    Boolean(bkkItem.journalCommandRef) ||
    (Array.isArray(bkkItem.financeRequests) && bkkItem.financeRequests.length > 0);
  const canEditAdjustments = Boolean(isSuperAdmin) && isPendingApproval && !hasFinanceRequestSubmitted;

  const openAdjustmentsEditor = () => {
    const existing = Array.isArray(bkkItem?.adjustments) ? bkkItem.adjustments : [];
    if (existing.length > 0) {
      setAdjustmentDrafts(
        existing.map((a, idx) => ({
          key: a.id || `existing-${idx}`,
          type: a.type === 'addition' ? 'addition' : 'deduction',
          deskripsi: a.deskripsi || '',
          quantity: String(a.quantity ?? ''),
          operator: a.operator || 'x',
          price: String(a.price ?? ''),
          periode: a.periode || '',
        }))
      );
    } else {
      setAdjustmentDrafts([
        {
          key: `new-${Date.now()}`,
          type: 'deduction',
          deskripsi: '',
          quantity: '',
          operator: 'x',
          price: '',
          periode: '',
        },
      ]);
    }
    setIsEditingAdjustments(true);
  };

  const handleAddAdjustmentDraft = () => {
    setAdjustmentDrafts((prev) => [
      ...prev,
      {
        key: `new-${Date.now()}-${prev.length}`,
        type: 'deduction',
        deskripsi: '',
        quantity: '',
        operator: 'x',
        price: '',
        periode: '',
      },
    ]);
  };

  const handleUpdateAdjustmentDraft = (key, field, value) => {
    setAdjustmentDrafts((prev) =>
      prev.map((row) => (row.key === key ? { ...row, [field]: value } : row))
    );
  };

  const handleRemoveAdjustmentDraft = (key) => {
    setAdjustmentDrafts((prev) => prev.filter((row) => row.key !== key));
  };

  const handleSaveAdjustments = async () => {
    if (!canEditAdjustments || isSavingAdjustments) return;
    if (adjustmentEditSummary.hasInvalidRows) {
      addToast(
        tr(
          'Setiap baris Potongan/Tambahan wajib mengisi Qty (> 0) dan Harga (> 0).',
          'Every Deduction/Addition row must have Qty (> 0) and Price (> 0).'
        ),
        'error'
      );
      return;
    }
    if (adjustmentEditSummary.isTotalNonPositive) {
      addToast(
        tr(
          'Total Keseluruhan harus lebih besar dari 0 setelah penyesuaian.',
          'Grand Total must be greater than 0 after adjustments.'
        ),
        'error'
      );
      return;
    }

    setIsSavingAdjustments(true);
    try {
      const payload = adjustmentDrafts.map((row) => ({
        type: row.type,
        deskripsi: String(row.deskripsi || '').trim(),
        quantity: String(row.quantity ?? '').trim(),
        operator: row.operator || 'x',
        price: String(row.price ?? '').trim(),
        periode: row.periode && adjustmentPeriods.periods.includes(row.periode) ? row.periode : null,
      }));
      const res = await updateBkkAdjustments(bkkItem.id, payload);
      if (res?.success) {
        addToast(
          tr('Penyesuaian BKK berhasil disimpan.', 'BKK adjustments saved successfully.'),
          'success'
        );
        setIsEditingAdjustments(false);
        setAdjustmentDrafts([]);
        if (onBkkUpdated && res.bkk) onBkkUpdated(res.bkk);
        loadAuditTrail();
      }
    } finally {
      setIsSavingAdjustments(false);
    }
  };
  const stage1Done = Boolean(bkkItem.bookkeepingStage1Done);
  const stage2Done = Boolean(bkkItem.bookkeepingStage2Done);
  const settlementApprovedBy = bkkItem.financeApprovedBy || null;
  const settlementPaidDate = bkkItem.financePaidDate || bkkItem.tanggalLunas || null;
  const settlementPaidTimeFallback =
    bkkItem.financeUploadedAt ||
    bkkItem.journalUploadedAt ||
    bkkItem.approvedAt ||
    null;
  const isFinanceSettled = isPaid || financeUploaded || Boolean(bkkItem.financeApprovedBy && bkkItem.financePaidDate);
  const uploadsCompleted = financeUploaded && journalUploaded;
  const canEditStage1 = isPendingApproval && uploadsCompleted && !stage1Done && !isSavingBookkeeping;
  const canEditStage2 = isPendingApproval && uploadsCompleted && stage1Done && !stage2Done && !isSavingBookkeeping;
  const isStage1FormValid = Boolean(
    String(bookkeepingForm.tanggalPembukuanTahap1 || '').trim() &&
    String(bookkeepingForm.nomorReferensiPembukuan || '').trim() &&
    String(bookkeepingForm.rekeningSumber || '').trim()
  );
  const isStage2FormValid = Boolean(
    String(bookkeepingForm.tanggalPembukuanTahap2 || '').trim()
  );
  const canSaveStage1 = canEditStage1 && isStage1FormValid;
  const canSaveStage2 = canEditStage2 && isStage2FormValid;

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

  const selectedResubmitPeriode =
    typeof confirmUploadStep === 'object' && confirmUploadStep?.periode
      ? confirmUploadStep.periode
      : null;

  const handleConfirmUploadCommand = async () => {
    if (!confirmUploadStep || !bkkItem?.id) return;
    setIsExecutingCommand(true);
    try {
      const res = await requestBkkFinanceApproval(
        bkkItem.id,
        selectedResubmitPeriode ? { periode: selectedResubmitPeriode } : undefined
      );
      if (res?.success) {
        addToast(
          tr(
            'Permintaan persetujuan berhasil dikirim ke Program Manajemen Keuangan. Menunggu respon Tim Keuangan.',
            'Approval request sent to Financial Management Program. Awaiting Finance team response.'
          ),
          'success'
        );
        setConfirmUploadStep(null);
        await loadAuditTrail();
        if (onBkkUpdated) onBkkUpdated();
      }
    } finally {
      setIsExecutingCommand(false);
    }
  };

  const renderRefBox = ({ key, label, value, testId }) => (
    <div className={`border rounded-lg px-3 py-2 flex items-center justify-between gap-2 ${tileSurface}`}>
      <div className="min-w-0 flex-1">
        <span className={`text-[10px] uppercase font-semibold tracking-wider block mb-0.5 ${mutedText}`}>
          {label}
        </span>
        <span
          data-testid={testId}
          className={`font-mono tabular-nums text-xs font-bold block truncate ${value ? 'text-[#F4511E]' : mutedText
            }`}
        >
          {value || '-'}
        </span>
      </div>
      <button
        type="button"
        disabled={!value}
        onClick={() => handleCopyRef(key, value)}
        data-testid={`bkk-copy-${key}-ref-btn`}
        title={tr('Salin ID Transaksi', 'Copy Transaction ID')}
        className={`p-1.5 rounded-md border transition-colors shrink-0 ${value
          ? isDark
            ? 'bg-[#171A1E] hover:bg-[#22262B] border-[#2A2E35] text-neutral-300 hover:text-[#F4511E] cursor-pointer'
            : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-600 hover:text-[#F4511E] cursor-pointer'
          : `${tileSurface} ${mutedText} cursor-not-allowed opacity-40`
          }`}
      >
        {copiedRefKey === key ? (
          <Check className="w-3.5 h-3.5 text-[#F4511E]" />
        ) : (
          <Copy className="w-3.5 h-3.5" />
        )}
      </button>
    </div>
  );

  const renderInlineCopy = (key, value) => {
    if (!value || value === '-') return null;
    return (
      <button
        type="button"
        onClick={() => handleCopyRef(key, value)}
        title={tr('Salin ID', 'Copy ID')}
        className={`p-1 rounded border transition-colors cursor-pointer shrink-0 ${isDark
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

  const deliveryPeriodText = Array.isArray(bkkItem.lines) && bkkItem.lines.length > 0
    ? [...new Set(bkkItem.lines.map((l) => l.tanggalJurnal).filter(Boolean))].join(', ')
    : (bkkItem.periode || (bkkItem.tanggal ? bkkItem.tanggal.slice(0, 7) : '-'));

  const handleSourceBankChange = (val) => {
    const matched = Array.isArray(bankAccounts)
      ? bankAccounts.find((acc) => `${acc.bank} - ${acc.nomorRekening}` === val)
      : null;
    setBookkeepingForm((prev) => ({
      ...prev,
      rekeningSumber: val,
      rekeningSumberAtasNama:
        matched?.rekeningAtasNama || matched?.atasNama || matched?.pemilik || '',
    }));
  };

  const handleSaveSupplier = async () => {
    if (!canEditSupplier || isSavingSupplier || !selectedSupplierId) return;
    if (String(selectedSupplierId) === String(bkkItem.supplierId || '')) return;
    setIsSavingSupplier(true);
    try {
      const res = await updateBkkSupplier(bkkItem.id, Number(selectedSupplierId));
      if (res?.success) {
        await loadAuditTrail();
        if (onBkkUpdated) onBkkUpdated();
      }
    } finally {
      setIsSavingSupplier(false);
    }
  };

  const activeSuppliers = Array.isArray(suppliers)
    ? suppliers.filter(
      (s) =>
        s.aktif === 1 ||
        s.aktif === true ||
        String(s.id) === String(bkkItem.supplierId || '')
    )
    : [];

  const selectedSupplierObj = Array.isArray(suppliers)
    ? suppliers.find((s) => String(s.id) === String(selectedSupplierId))
    : null;

  const isSupplierChanged =
    Boolean(selectedSupplierId) &&
    String(selectedSupplierId) !== String(bkkItem.supplierId || '');

  const displaySupBankRek = isSupplierChanged && selectedSupplierObj
    ? `${selectedSupplierObj.bank || '-'} - ${selectedSupplierObj.noRekening || '-'}`
    : bkkItem.bank && bkkItem.noRekening
      ? `${bkkItem.bank} - ${bkkItem.noRekening}`
      : bkkItem.supplierBank && bkkItem.supplierNoRekening
        ? `${bkkItem.supplierBank} - ${bkkItem.supplierNoRekening}`
        : (bkkItem.rekeningTujuan || '-');

  const displaySupAtasNama = isSupplierChanged && selectedSupplierObj
    ? (selectedSupplierObj.rekeningAtasNama || selectedSupplierObj.name || '-')
    : (bkkItem.rekeningAtasNama || bkkItem.supplierRekeningAtasNama || bkkItem.perusahaan || '-');

  const displaySupPenerima = isSupplierChanged && selectedSupplierObj
    ? (selectedSupplierObj.penerima || selectedSupplierObj.rekeningAtasNama || selectedSupplierObj.name || '-')
    : (bkkItem.penerima || bkkItem.rekeningAtasNama || bkkItem.supplierRekeningAtasNama || '-');

  const displaySupMasterId = isSupplierChanged && selectedSupplierObj
    ? (selectedSupplierObj.idProgram || selectedSupplierObj.id || '-')
    : (bkkItem.supplierIdProgram || selectedSupplierObj?.idProgram || bkkItem.supplierId || '-');

  const handleSaveBookkeepingStage = async (stage) => {
    if (stage === 1 && !canSaveStage1) return;
    if (stage === 2 && !canSaveStage2) return;
    setIsSavingBookkeeping(true);
    try {
      const payload =
        stage === 1
          ? {
            stage: 1,
            tanggalPembukuanTahap1: String(bookkeepingForm.tanggalPembukuanTahap1 || '').trim(),
            rekeningSumber: String(bookkeepingForm.rekeningSumber || '').trim(),
            rekeningSumberAtasNama: String(bookkeepingForm.rekeningSumberAtasNama || '').trim() || null,
            nomorReferensiPembukuan: String(bookkeepingForm.nomorReferensiPembukuan || '').trim(),
          }
          : {
            stage: 2,
            tanggalPembukuanTahap2: String(bookkeepingForm.tanggalPembukuanTahap2 || '').trim(),
          };

      const res = await updateBkkBookkeeping(bkkItem.id, payload);
      if (res?.success) {
        addToast(
          stage === 1
            ? tr(
              'Pembukuan Tahap 1 berhasil disimpan. Tahap 3 (Pembukuan Tahap 2) kini aktif.',
              'Bookkeeping Stage 1 saved. Stage 3 (Bookkeeping Stage 2) is now enabled.'
            )
            : tr(
              'Pembukuan Tahap 2 berhasil disimpan. Seluruh 3 tahap selesai — status Cashout otomatis berubah menjadi Lunas (Paid).',
              'Bookkeeping Stage 2 saved. All 3 stages completed — Cashout status is now Paid.'
            ),
          'success'
        );
        await loadAuditTrail();
        if (onBkkUpdated) onBkkUpdated();
      }
    } finally {
      setIsSavingBookkeeping(false);
    }
  };

  const renderStatusLabel = () => {
    const label = isFinanceSettled
      ? tr('Selesai', 'Completed')
      : tr('Belum Selesai', 'Not Completed');
    const badgeClass = isFinanceSettled
      ? 'bg-[#F4511E] border-[#F4511E] text-white'
      : neutralPill;

    return (
      <span
        data-testid="bkk-status-validation-indicator"
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-sans font-semibold ${badgeClass}`}
      >
        {isFinanceSettled ? (
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Clock className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>{label}</span>
      </span>
    );
  };

  const stageNavBadgeClass = (isDone) =>
    `inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${
      isDone ? 'bg-[#F4511E] border-[#F4511E] text-white' : accentNotice
    }`;

  const workflowStages = [
    {
      id: 'stage-1',
      stageLabel: tr('Tahap 1', 'Stage 1'),
      title: tr('Sinkronisasi Eksternal', 'External System Sync'),
      status: isFinanceSyncApproved
        ? 'completed'
        : isFinanceSyncRejected
          ? 'rejected'
          : isFinanceSyncPending
            ? 'pending'
            : 'active',
      testId: 'bkk-nav-stage-1',
    },
    {
      id: 'stage-2',
      stageLabel: tr('Tahap 2', 'Stage 2'),
      title: tr('Pembukuan Tahap 1', 'Bookkeeping Stage 1'),
      status: stage1Done ? 'completed' : !uploadsCompleted ? 'locked' : 'active',
      testId: 'bkk-nav-stage-2',
    },
    {
      id: 'stage-3',
      stageLabel: tr('Tahap 3', 'Stage 3'),
      title: tr('Pembukuan Tahap 2', 'Bookkeeping Stage 2'),
      status: stage2Done
        ? 'completed'
        : !uploadsCompleted || !stage1Done
          ? 'locked'
          : 'active',
      testId: 'bkk-nav-stage-3',
    },
  ];

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={tr('Detail & Validasi Bukti Kas Keluar', 'Cash Out Details & Validation')}
        subtitle={`${bkkItem.kodeTransaksi || bkkItem.id} • ${bkkItem.nomorRO || '-'}`}
        headerExtra={
          <WorkflowStageNav
            stages={workflowStages}
            activeStageId={highlightedStage}
            onSelectStage={handleNavigateToStage}
            ariaLabel={tr('Navigasi tahapan alur kerja Cashout', 'Cashout workflow stage navigation')}
          />
        }
        maxWidth="max-w-4xl"
      >
        <div className="p-5 space-y-5 font-sans text-xs">
          {/* TABS NAVIGATION */}
          <div className={`flex items-center gap-2 border-b pb-3 overflow-x-auto ${dividerClass}`}>
            <button
              type="button"
              onClick={() => setActiveTab('summary')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap border ${activeTab === 'summary'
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
              className={`h-8 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap border ${activeTab === 'audit'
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

          {/* TAB 1: FLATTENED, SYMMETRICAL 5-BLOCK LAYOUT */}
          {activeTab === 'summary' && (
            <div className="space-y-4">
              {/* BLOCK 1: Hero 3-Column KPI Strip (single source of truth for totals) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className={`border rounded-xl p-3.5 ${cardSurface}`}>
                  <span className={`text-[10px] font-semibold uppercase tracking-wider block ${mutedText}`}>
                    {tr('Volume Kirim', 'Delivery Volume')}
                  </span>
                  <div className="mt-1 flex items-baseline gap-1.5">
                    <span className={`text-lg font-mono tabular-nums font-bold ${strongText}`}>
                      {(Number(bkkItem.volume ?? bkkItem.kubikasi) || 0).toFixed(2)}
                    </span>
                    <span className={`text-xs font-medium ${mutedText}`}>
                      {bkkItem.satuan || 'm³'}
                    </span>
                  </div>
                </div>

                <div className={`border rounded-xl p-3.5 ${cardSurface}`}>
                  <span className={`text-[10px] font-semibold uppercase tracking-wider block ${mutedText}`}>
                    {tr('Harga Satuan Beli', 'Purchase Unit Price')}
                  </span>
                  <div className={`mt-1 text-lg font-mono tabular-nums font-bold ${strongText}`}>
                    Rp {(Number(bkkItem.hargaSatuan) || 0).toLocaleString('id-ID')}
                  </div>
                </div>

                <div className={`border rounded-xl p-3.5 ${accentNotice}`}>
                  <span className="text-[10px] font-semibold uppercase tracking-wider block">
                    {tr('Total Nilai Kas Keluar', 'Total Cash-Out Value')}
                  </span>
                  <div className="mt-1 text-lg font-mono tabular-nums font-bold text-[#F4511E]">
                    {formatCurrency(bkkItem.amount)}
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
                      <span className={`text-[10px] block ${mutedText}`}>{tr('ID Cash Out', 'Cash Out ID')}</span>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className={`font-mono tabular-nums font-semibold truncate ${strongText}`}>
                          {bkkItem.kodeTransaksi || bkkItem.id || '-'}
                        </span>
                        {renderInlineCopy('bkkCode', bkkItem.kodeTransaksi || bkkItem.id)}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('Dibuat Oleh', 'Created By')}</span>
                      <span className={`font-medium truncate block mt-0.5 ${strongText}`}>
                        {bkkItem.createdBy || 'Admin'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('Tgl-Wkt Dibuat', 'Created At')}</span>
                      <span className={`font-mono tabular-nums block mt-0.5 ${strongText}`}>
                        {bkkItem.createdAt || bkkItem.timestamp || bkkItem.tanggal || '-'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('Pelanggan', 'Customer')}</span>
                      <span className={`font-bold truncate block mt-0.5 ${strongText}`} title={bkkItem.customer || '-'}>
                        {bkkItem.customer || '-'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('ID Purchase Order', 'Purchase Order ID')}</span>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className={`font-mono tabular-nums truncate ${strongText}`}>{bkkItem.poNumber || '-'}</span>
                        {renderInlineCopy('poNumber', bkkItem.poNumber)}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('ID Received Order', 'Received Order ID')}</span>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className={`font-mono tabular-nums font-semibold truncate ${strongText}`}>
                          {bkkItem.nomorRO || '-'}
                        </span>
                        {renderInlineCopy('roNumber', bkkItem.nomorRO)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right: Billing & Reference IDs (no duplicate Volume / Total!) */}
                <div className={`space-y-3 md:border-l md:pl-6 ${dividerClass}`}>
                  <span className={`text-[10px] font-bold uppercase tracking-wider block pb-1.5 border-b ${dividerClass} ${mutedText}`}>
                    {tr('Rincian Tagihan & Referensi', 'Billing & Reference IDs')}
                  </span>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('Tanggal Nota (Nota Date)', 'Nota Date')}</span>
                      <span className={`font-mono tabular-nums block mt-0.5 ${strongText}`}>
                        {(() => {
                          const dates = (bkkItem.giTransactions?.length > 0
                            ? bkkItem.giTransactions.map((g) => g.notaDate)
                            : (bkkItem.lines || []).map((l) => l.notaDate || deriveGiDates({ tanggalGi: l.tanggalJurnal }).notaDate)
                          );
                          const summary = summarizeDateRange(dates);
                          return summary.count > 1 ? `${summary.label} (${summary.count})` : summary.label;
                        })()}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('Tanggal Biaya (Expense Date)', 'Expense Date')}</span>
                      <span className={`font-mono tabular-nums block mt-0.5 ${strongText}`}>
                        {(() => {
                          const dates = (bkkItem.giTransactions?.length > 0
                            ? bkkItem.giTransactions.map((g) => g.expenseDate)
                            : (bkkItem.lines || []).map((l) => l.expenseDate || deriveGiDates({ tanggalGi: l.tanggalJurnal }).expenseDate)
                          );
                          const summary = summarizeDateRange(dates);
                          return summary.count > 1 ? `${summary.label} (${summary.count})` : summary.label;
                        })()}
                      </span>
                    </div>
                    <div className="col-span-2 min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('Periode Pengiriman', 'Delivery Period')}</span>
                      <span className={`font-mono tabular-nums break-words block mt-0.5 ${strongText}`}>
                        {deliveryPeriodText}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('Nama Material', 'Material Name')}</span>
                      <span className={`font-bold uppercase truncate block mt-0.5 ${strongText}`}>
                        {bkkItem.material || '-'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('Jenis Layanan', 'Service Type')}</span>
                      {(() => {
                        const cleanMat = (bkkItem.material || 'MATERIAL')
                          .replace(/\s*\(Curah\)/i, '')
                          .replace(/\s*\(Padat\)/i, '')
                          .replace(/\s*\+\s*JASA\s+ANGKUT/gi, '')
                          .replace(/JASA\s+ANGKUT(\s*\+)?\s*/gi, '')
                          .trim()
                          .toUpperCase();
                        const orderType = /BORONG/i.test(bkkItem.jenis || '') ? 'BORONG' : 'CURAH';
                        const cleanJenis = `${cleanMat} | ${orderType}`;
                        return (
                          <span className={`font-medium truncate block mt-0.5 ${strongText}`} title={cleanJenis}>
                            {cleanJenis}
                          </span>
                        );
                      })()}
                    </div>
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('ID Transaksi Keuangan', 'Finance Tx ID')}</span>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-[#F4511E] font-mono tabular-nums font-semibold truncate">{bkkItem.financeCommandRef || '-'}</span>
                        {renderInlineCopy('finTx', bkkItem.financeCommandRef)}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('ID UMH Jurnal', 'Journal UMH ID')}</span>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-[#F4511E] font-mono tabular-nums font-semibold truncate">{bkkItem.journalCommandRef || '-'}</span>
                        {renderInlineCopy('umhJournal', bkkItem.journalCommandRef)}
                      </div>
                    </div>
                    <div className="col-span-2 min-w-0">
                      <span className={`text-[10px] block ${mutedText}`}>{tr('ID Jurnal BKK', 'Journal BKK ID')}</span>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-[#F4511E] font-mono tabular-nums font-semibold truncate">{bkkItem.journalBkkRef || '-'}</span>
                        {renderInlineCopy('journalBkk', bkkItem.journalBkkRef)}
                      </div>
                    </div>
                    {(() => {
                      if (!bkkItem.subDetail || bkkItem.subDetail === '-') return null;
                      const generalNotes = String(bkkItem.subDetail)
                        .split('|')
                        .map((part) => part.trim())
                        .filter((part) => part && !/^\[(addition|tambahan|deduction|potongan)\]/i.test(part))
                        .map((part) => part.replace(/\[(general|umum)\]/gi, tr('[umum]', '[general]')))
                        .join(' | ');
                      if (!generalNotes) return null;
                      return (
                        <div className="col-span-2 min-w-0">
                          <span className={`text-[10px] block ${mutedText}`}>{tr('Keterangan', 'Notes')}</span>
                          <span className={`text-[11px] block mt-0.5 ${mutedText}`}>{generalNotes}</span>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>

              {/* BLOCK 2B: Editable Supplier Details Card (locked after Stage 1 Upload to Finance) */}
              <div className={`border rounded-xl p-4 space-y-3 ${cardSurface}`}>
                <div className={`flex items-center justify-between gap-2 pb-1.5 border-b ${dividerClass}`}>
                  <span className={`text-[10px] font-bold uppercase tracking-wider ${mutedText}`}>
                    {tr('Rincian Supplier', 'Supplier Details')}
                  </span>
                  {!canEditSupplier && (
                    <span
                      data-testid="bkk-supplier-locked-badge"
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap ${neutralPill}`}
                    >
                      <Lock className="w-3 h-3 shrink-0" />
                      <span>{tr('Terkunci', 'Locked')}</span>
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div className={`border rounded-lg px-3 py-2 ${tileSurface}`}>
                    <label className={`text-[10px] font-semibold uppercase tracking-wider block mb-1 ${mutedText}`}>
                      {tr('Supplier', 'Supplier')}
                    </label>
                    <select
                      disabled={!canEditSupplier || isSavingSupplier}
                      value={selectedSupplierId}
                      onChange={(e) => setSelectedSupplierId(e.target.value)}
                      data-testid="bkk-supplier-select"
                      className={`w-full h-8 border rounded-md px-2 text-xs font-semibold uppercase focus:outline-none focus:border-[#F4511E] disabled:opacity-60 disabled:cursor-not-allowed ${inputSurface}`}
                    >
                      {(!selectedSupplierId || !activeSuppliers.some((s) => String(s.id) === String(selectedSupplierId))) && (
                        <option value={selectedSupplierId || ''}>
                          {bkkItem.perusahaan || bkkItem.supplierNama || '-'}
                        </option>
                      )}
                      {activeSuppliers.map((sup) => (
                        <option key={sup.id} value={String(sup.id)}>
                          {sup.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className={`border rounded-lg px-3 py-2 flex flex-col justify-center ${tileSurface}`}>
                    <span className={`text-[10px] font-semibold uppercase tracking-wider block mb-0.5 ${mutedText}`}>
                      {tr('Nomor Rekening (Auto)', 'Account Number (Auto)')}
                    </span>
                    <span
                      data-testid="bkk-supplier-rekening-auto"
                      className={`font-mono tabular-nums text-xs font-semibold block truncate ${strongText}`}
                    >
                      {displaySupBankRek}
                    </span>
                  </div>

                  <div className={`border rounded-lg px-3 py-2 flex flex-col justify-center ${tileSurface}`}>
                    <span className={`text-[10px] font-semibold uppercase tracking-wider block mb-0.5 ${mutedText}`}>
                      {tr('Rekening Atas Nama (Auto)', 'Account Holder (Auto)')}
                    </span>
                    <span
                      data-testid="bkk-supplier-atas-nama-auto"
                      className={`text-xs font-semibold block truncate uppercase ${strongText}`}
                    >
                      {displaySupAtasNama}
                    </span>
                  </div>

                  <div className={`border rounded-lg px-3 py-2 flex flex-col justify-center ${tileSurface}`}>
                    <span className={`text-[10px] font-semibold uppercase tracking-wider block mb-0.5 ${mutedText}`}>
                      {tr('Penerima Pembayaran (Auto)', 'Payment Recipient (Auto)')}
                    </span>
                    <span
                      data-testid="bkk-supplier-penerima-auto"
                      className={`text-xs font-semibold block truncate uppercase ${strongText}`}
                    >
                      {displaySupPenerima}
                    </span>
                  </div>

                  <div className={`border rounded-lg px-3 py-2 flex flex-col justify-center sm:col-span-2 ${tileSurface}`}>
                    <span className={`text-[10px] font-semibold uppercase tracking-wider block mb-0.5 ${mutedText}`}>
                      {tr('ID Supplier Master Keuangan', 'Financial Master Supplier ID')}
                    </span>
                    <span
                      data-testid="bkk-supplier-master-id-auto"
                      className="text-[#F4511E] font-mono tabular-nums text-xs font-bold block truncate"
                    >
                      {displaySupMasterId}
                    </span>
                  </div>
                </div>

                <div className={`pt-2 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${dividerClass}`}>
                  <span className={`text-[11px] ${mutedText}`}>
                    {financeUploaded
                      ? tr(
                        'Supplier tidak dapat diubah setelah disetujui oleh Manajemen Keuangan.',
                        'Supplier cannot be changed after Finance approval.'
                      )
                      : isFinanceSyncPending
                        ? tr(
                          'Supplier dikunci sementara menunggu persetujuan Tim Keuangan.',
                          'Supplier is locked while awaiting Finance team approval.'
                        )
                        : !canEditSupplier
                          ? tr('Supplier terkunci untuk status Cashout ini.', 'Supplier is locked for this Cashout status.')
                          : tr(
                            'Supplier dapat diubah sebelum permintaan persetujuan dikirim ke Manajemen Keuangan.',
                            'Supplier can be edited before sending the approval request to Finance.'
                          )}
                  </span>
                  <Button
                    size="sm"
                    variant={isSupplierChanged && canEditSupplier ? 'primary' : 'outline'}
                    icon={Save}
                    isLoading={isSavingSupplier}
                    disabled={!canEditSupplier || !isSupplierChanged || isSavingSupplier}
                    onClick={handleSaveSupplier}
                    data-testid="bkk-save-supplier-btn"
                    className={`h-9 px-3.5 text-xs whitespace-nowrap ${isSupplierChanged && canEditSupplier
                      ? 'bg-[#F4511E] hover:bg-[#D84315] border-[#F4511E] text-white font-semibold'
                      : 'opacity-60 cursor-not-allowed'
                      }`}
                  >
                    {tr('Simpan Perubahan Supplier', 'Save Supplier Changes')}
                  </Button>
                </div>
              </div>

              {/* BLOCK 3: Unified GI / Surat Jalan Calculation Table (1 row per GI) */}
              {Array.isArray(bkkItem.giTransactions) && bkkItem.giTransactions.length > 0 ? (() => {
                const gis = bkkItem.giTransactions;
                const journalCount = new Set(gis.map((g) => g.jurnalId || g.tanggalJurnal).filter(Boolean)).size;
                const totalGiVolume = gis.reduce((sum, g) => sum + (Number(g.volume) || 0), 0);
                const totalRootAmount = gis.reduce((sum, g) => sum + (Number(g.rootAmount) || 0), 0);
                const rootPotonganPph = Number(bkkItem.totalPotonganPph || 0);
                const effectiveTotalAdjustment = Number(bkkItem.totalAdjustment || 0);
                const hasAdjustments = Array.isArray(bkkItem.adjustments) && bkkItem.adjustments.length > 0;
                const grandTotalAfterAdj = exactAdd(
                  exactAdd(totalRootAmount, -rootPotonganPph),
                  effectiveTotalAdjustment
                );
                return (
                  <div className={`border rounded-xl overflow-hidden ${cardSurface}`}>
                    <div className={`px-4 py-2.5 border-b flex items-center justify-between gap-2 flex-wrap ${dividerClass}`}>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`text-[10px] font-bold uppercase tracking-wider ${mutedText}`}>
                          {tr(
                            `Rincian GI / Surat Jalan (${gis.length} GI${journalCount > 0 ? ` • ${journalCount} Jurnal` : ''})`,
                            `GI / Surat Jalan Details (${gis.length} ${gis.length === 1 ? 'GI' : 'GIs'}${journalCount > 0 ? ` • ${journalCount} ${journalCount === 1 ? 'Journal' : 'Journals'}` : ''})`
                          )}
                        </span>
                        {bkkItem.bkkMode === 'PER_GI' && (
                          <span className={`text-[9px] px-2 py-0.5 rounded-full border font-semibold ${accentNotice}`}>
                            Per GI
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        {Number(bkkItem.totalPotonganPph) > 0 && (
                          <span className={`text-[11px] font-mono tabular-nums font-semibold px-2 py-0.5 rounded-full border ${accentNotice}`}>
                            {tr('Potongan PPh:', 'PPh Deduction:')} -{formatCurrency(bkkItem.totalPotonganPph)}
                          </span>
                        )}
                        {canEditAdjustments && !isEditingAdjustments && (
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            icon={Array.isArray(bkkItem.adjustments) && bkkItem.adjustments.length > 0 ? Pencil : Plus}
                            onClick={openAdjustmentsEditor}
                            data-testid="bkk-edit-adjustments-btn"
                            className="h-7 px-2.5 text-[10px] font-semibold border-[#F4511E]/40 text-[#F4511E] hover:bg-[#F4511E]/10"
                          >
                            {Array.isArray(bkkItem.adjustments) && bkkItem.adjustments.length > 0
                              ? tr('Edit Penyesuaian', 'Edit / Add Adjustments')
                              : tr('Tambah Penyesuaian', 'Add Adjustments')}
                          </Button>
                        )}
                      </div>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs font-sans">
                        <thead>
                          <tr className={`text-[10px] font-semibold uppercase tracking-wider border-b ${dividerClass} ${isDark ? 'bg-[#121518] text-neutral-400' : 'bg-white text-slate-500'}`}>
                            <th className="py-2.5 px-3.5 whitespace-nowrap">{tr('No. Nota / GI', 'Ticket / GI No.')}</th>
                            <th className="py-2.5 px-3.5 whitespace-nowrap">{tr('Nopol', 'Plate No.')}</th>
                            <th className="py-2.5 px-3.5">{tr('Material / Layanan', 'Material / Service')}</th>
                            <th className="py-2.5 px-3.5 whitespace-nowrap">{tr('Tgl Nota', 'Nota Date')}</th>
                            <th className="py-2.5 px-3.5 whitespace-nowrap">{tr('Tgl Biaya', 'Expense Date')}</th>
                            <th className="py-2.5 px-3.5 text-right whitespace-nowrap">{tr('Harga Beli', 'Purchase Price')}</th>
                            <th className="py-2.5 px-3.5 text-right whitespace-nowrap">{tr('Volume', 'Volume')}</th>
                            <th className="py-2.5 px-3.5 text-right whitespace-nowrap">{tr('Total', 'Total')}</th>
                          </tr>
                        </thead>
                        <tbody className={`divide-y ${isDark ? 'divide-[#22262A]' : 'divide-slate-200'}`}>
                          {gis.map((g, idx) => {
                            const { notaDate, expenseDate } = deriveGiDates(g);
                            const rootTax = g.rootJenisPajak && g.rootJenisPajak !== 'NONE' ? g.rootJenisPajak : null;
                            const jasaTax = g.jasaAngkutJenisPajak && g.jasaAngkutJenisPajak !== 'NONE' ? g.jasaAngkutJenisPajak : null;
                            return (
                              <tr key={g.suratJalanId || g.id || idx} className={isDark ? 'hover:bg-white/[0.025]' : 'hover:bg-white/80'}>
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
                                    <span className="font-semibold">{g.materialNama || '-'}</span>
                                    <span className={`text-[10px] font-mono tabular-nums ${mutedText}`}>
                                      ({formatCurrency(g.rootAmount)})
                                    </span>
                                    {rootTax && (
                                      <span className={`text-[9px] px-1.5 py-0.5 rounded-full border font-semibold ${neutralPill}`}>
                                        {rootTax}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className={`py-2.5 px-3.5 font-mono tabular-nums whitespace-nowrap ${strongText}`}>
                                  {notaDate ? formatDate(notaDate) : '-'}
                                </td>
                                <td className={`py-2.5 px-3.5 font-mono tabular-nums whitespace-nowrap ${strongText}`}>
                                  {expenseDate ? formatDate(expenseDate) : '-'}
                                </td>
                                <td className={`py-2.5 px-3.5 text-right font-mono tabular-nums whitespace-nowrap ${strongText}`}>
                                  {formatCurrency(g.rootHargaSatuan ?? g.hargaSatuan ?? 0)}
                                </td>
                                <td className={`py-2.5 px-3.5 text-right font-mono tabular-nums whitespace-nowrap ${mutedText}`}>
                                  {Number(g.volume || 0).toFixed(2)} m³
                                </td>
                                <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-bold text-[#F4511E] whitespace-nowrap">
                                  {formatCurrency(g.rootAmount)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          {(hasAdjustments || isEditingAdjustments || rootPotonganPph > 0) && (
                            <tr className={`border-t font-semibold ${dividerClass} ${isDark ? 'bg-[#121518]' : 'bg-white'}`}>
                              <td colSpan={6} className={`py-2 px-3.5 text-right text-[10px] uppercase tracking-wider ${mutedText}`}>
                                {tr('Subtotal (Material)', 'Subtotal (Material)')}
                              </td>
                              <td className={`py-2 px-3.5 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${strongText}`}>
                                {totalGiVolume.toFixed(2)} m³
                              </td>
                              <td className={`py-2 px-3.5 text-right font-mono tabular-nums font-bold whitespace-nowrap ${strongText}`}>
                                {formatCurrency(totalRootAmount)}
                              </td>
                            </tr>
                          )}
                          {isEditingAdjustments ? (
                            <tr className={`border-t border-dashed ${dividerClass} ${isDark ? 'bg-[#15181C]' : 'bg-slate-50'}`}>
                              <td colSpan={8} className="p-3.5 space-y-2.5">
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                  <span className={`text-[10px] font-bold uppercase tracking-wider ${mutedText}`}>
                                    {tr('Edit Rincian Penyesuaian (Potongan / Tambahan)', 'Edit Adjustments Breakdown (Deduction / Addition)')}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={handleAddAdjustmentDraft}
                                    className="text-[11px] text-[#F4511E] hover:underline font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>{tr('Tambah Baris', 'Add Row')}</span>
                                  </button>
                                </div>

                                {adjustmentDrafts.length === 0 ? (
                                  <div className={`text-[11px] py-2 text-center ${mutedText}`}>
                                    {tr('Tidak ada penyesuaian. Klik "Simpan" untuk menghapus semua penyesuaian atau "+ Tambah Baris".', 'No adjustments. Click "Save" to clear all adjustments or "+ Add Row".')}
                                  </div>
                                ) : (
                                  <div className="space-y-2.5">
                                    {adjustmentDrafts.map((row) => {
                                      const rowRes = adjustmentEditSummary.rowResults.get(row.key);
                                      const isDed = row.type === 'deduction';
                                      const sign = isDed ? '−' : '+';
                                      return (
                                        <div key={row.key} className={`rounded-xl border p-3 space-y-2.5 ${tileSurface}`}>
                                          <div className="grid grid-cols-[136px_minmax(0,1fr)_36px] gap-2 items-center">
                                            <Select
                                              value={row.type}
                                              onChange={(e) => handleUpdateAdjustmentDraft(row.key, 'type', e.target.value)}
                                              searchable={false}
                                              className="h-9 rounded-lg"
                                            >
                                              <option value="deduction">{tr('Potongan', 'Deduction')}</option>
                                              <option value="addition">{tr('Tambahan', 'Addition')}</option>
                                            </Select>
                                            <input
                                              type="text"
                                              value={row.deskripsi}
                                              onChange={(e) => handleUpdateAdjustmentDraft(row.key, 'deskripsi', e.target.value)}
                                              placeholder={tr('Deskripsi penyesuaian...', 'Adjustment description...')}
                                              className={`w-full h-9 text-xs rounded-lg px-3 border focus:outline-none focus:border-[#F4511E] focus:ring-1 focus:ring-[#F4511E]/30 ${inputSurface}`}
                                            />
                                            <button
                                              type="button"
                                              onClick={() => handleRemoveAdjustmentDraft(row.key)}
                                              className={`w-9 h-9 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${isDark ? 'border-[#252A32] text-neutral-400 hover:border-[#F4511E] hover:text-[#F4511E]' : 'border-slate-300 text-slate-500 hover:border-[#F4511E] hover:text-[#F4511E]'}`}
                                              title={tr('Hapus', 'Remove')}
                                            >
                                              <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                          </div>
                                          <div className={`grid gap-2 items-end pt-2 border-t ${dividerClass} ${
                                            adjustmentPeriods.isMultiMonth
                                              ? 'grid-cols-2 sm:grid-cols-[minmax(0,1fr)_80px_minmax(0,1fr)_120px_minmax(0,1.2fr)]'
                                              : 'grid-cols-2 sm:grid-cols-[minmax(0,1fr)_84px_minmax(0,1fr)_minmax(0,1.2fr)]'
                                          }`}>
                                            <div className="min-w-0">
                                              <label className={`text-[10px] font-semibold uppercase tracking-wider block mb-1 leading-none ${mutedText}`}>
                                                {tr('Qty (m³)', 'Qty (m³)')} <span className="text-[#F4511E]">*</span>
                                              </label>
                                              <input
                                                type="number"
                                                step="any"
                                                min="0"
                                                value={row.quantity}
                                                onChange={(e) => handleUpdateAdjustmentDraft(row.key, 'quantity', e.target.value)}
                                                placeholder="0.00"
                                                className={`w-full h-9 text-xs font-mono tabular-nums rounded-lg px-2.5 border focus:outline-none focus:border-[#F4511E] ${rowRes && !rowRes.validQty ? 'border-[#F4511E]' : ''} ${inputSurface}`}
                                              />
                                            </div>
                                            <div className="min-w-0">
                                              <label className={`text-[10px] font-semibold uppercase tracking-wider block mb-1 leading-none text-center ${mutedText}`}>
                                                {tr('Op', 'Operator')}
                                              </label>
                                              <Select
                                                value={row.operator || 'x'}
                                                onChange={(e) => handleUpdateAdjustmentDraft(row.key, 'operator', e.target.value)}
                                                searchable={false}
                                                className="h-9 rounded-lg font-mono font-bold"
                                              >
                                                <option value="x">x</option>
                                                <option value="-">-</option>
                                                <option value="+">+</option>
                                              </Select>
                                            </div>
                                            <div className="min-w-0">
                                              <label className={`text-[10px] font-semibold uppercase tracking-wider block mb-1 leading-none ${mutedText}`}>
                                                {tr('Harga (per m³)', 'Price (per m³)')} <span className="text-[#F4511E]">*</span>
                                              </label>
                                              <input
                                                type="number"
                                                step="any"
                                                min="0"
                                                value={row.price}
                                                onChange={(e) => handleUpdateAdjustmentDraft(row.key, 'price', e.target.value)}
                                                placeholder="0.00"
                                                className={`w-full h-9 text-xs font-mono tabular-nums rounded-lg px-2.5 border focus:outline-none focus:border-[#F4511E] ${rowRes && !rowRes.validPrice ? 'border-[#F4511E]' : ''} ${inputSurface}`}
                                              />
                                            </div>
                                            {adjustmentPeriods.isMultiMonth && (
                                              <div className="min-w-0">
                                                <label className={`text-[10px] font-semibold uppercase tracking-wider block mb-1 leading-none ${mutedText}`}>
                                                  {tr('Periode', 'Period')}
                                                </label>
                                                <Select
                                                  value={row.periode || ''}
                                                  onChange={(e) => handleUpdateAdjustmentDraft(row.key, 'periode', e.target.value)}
                                                  searchable={false}
                                                  className="h-9 rounded-lg font-mono"
                                                >
                                                  <option value="">{adjustmentPeriods.latestPeriod}</option>
                                                  {adjustmentPeriods.periods.map((p) => (
                                                    <option key={p} value={p}>{p}</option>
                                                  ))}
                                                </Select>
                                              </div>
                                            )}
                                            <div className="min-w-0 col-span-2 sm:col-span-1">
                                              <label className={`text-[10px] font-semibold uppercase tracking-wider block mb-1 leading-none text-right ${mutedText}`}>
                                                {tr('Subtotal', 'Amount')}
                                              </label>
                                              <div className={`h-9 px-2.5 rounded-lg border flex items-center justify-end font-mono tabular-nums text-xs whitespace-nowrap overflow-hidden ${rowRes?.valid ? `${accentNotice} font-bold text-[#F4511E]` : `${tileSurface} ${mutedText}`}`}>
                                                <span className="truncate">
                                                  {rowRes?.valid ? `${sign} ${formatCurrencyExact(rowRes.amount)}` : 'IDR 0.00'}
                                                </span>
                                              </div>
                                            </div>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}

                                {adjustmentEditSummary.isTotalNonPositive && (
                                  <div className={`rounded-lg border px-3 py-2 text-[11px] ${accentNotice}`}>
                                    {tr(
                                      'Total Keseluruhan harus lebih besar dari 0 setelah penyesuaian.',
                                      'Grand Total must be greater than 0 after adjustments.'
                                    )}
                                  </div>
                                )}

                                <div className="flex items-center justify-end gap-2 pt-1">
                                  <Button
                                    type="button"
                                    size="xs"
                                    variant="outline"
                                    icon={X}
                                    disabled={isSavingAdjustments}
                                    onClick={() => {
                                      setIsEditingAdjustments(false);
                                      setAdjustmentDrafts([]);
                                    }}
                                    className="h-8 px-3 text-[11px]"
                                  >
                                    {tr('Batal', 'Cancel')}
                                  </Button>
                                  <Button
                                    type="button"
                                    size="xs"
                                    variant="primary"
                                    icon={Save}
                                    disabled={
                                      isSavingAdjustments ||
                                      adjustmentEditSummary.hasInvalidRows ||
                                      adjustmentEditSummary.isTotalNonPositive
                                    }
                                    onClick={handleSaveAdjustments}
                                    data-testid="bkk-save-adjustments-btn"
                                    className="h-8 px-3.5 text-[11px] bg-[#F4511E] hover:bg-[#D84315] border-[#F4511E] text-white"
                                  >
                                    {isSavingAdjustments ? tr('Menyimpan...', 'Saving...') : tr('Simpan Penyesuaian', 'Save Adjustments')}
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          ) : Array.isArray(bkkItem.adjustments) && bkkItem.adjustments.length > 0 && (
                            <>
                              <tr className={`border-t border-dashed ${dividerClass} ${isDark ? 'bg-[#15181C]' : 'bg-slate-50'}`}>
                                <td colSpan={8} className="py-1.5 px-3.5">
                                  <span className={`text-[10px] font-bold uppercase tracking-wider ${mutedText}`}>
                                    {tr('Rincian Penyesuaian (Potongan / Tambahan)', 'Adjustments Breakdown (Deduction / Addition)')}
                                  </span>
                                </td>
                              </tr>
                              {bkkItem.adjustments.map((adj, idx) => {
                                const isDed = adj.type === 'deduction';
                                const sign = isDed ? '−' : '+';
                                const opSym = adj.operator === 'x' ? '×' : (adj.operator || '×');
                                return (
                                  <tr
                                    key={adj.id || `adj-${idx}`}
                                    className={`border-t ${dividerClass} ${isDark ? 'bg-[#15181C]' : 'bg-slate-50'}`}
                                  >
                                    <td colSpan={5} className="py-2 px-3.5">
                                      <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                                        <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase border ${accentNotice}`}>
                                          {isDed ? tr('Potongan', 'Deduction') : tr('Tambahan', 'Addition')}
                                        </span>
                                        <span className={`font-medium ${strongText}`}>{adj.deskripsi || '-'}</span>
                                        {adj.periode && (
                                          <span className={`text-[10px] font-mono tabular-nums ${mutedText}`}>
                                            ({adj.periode})
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                    <td className={`py-2 px-3.5 font-mono tabular-nums text-[11px] whitespace-nowrap ${mutedText}`}>
                                      {opSym} {formatCurrencyExact(adj.price)}
                                    </td>
                                    <td className={`py-2 px-3.5 text-right font-mono tabular-nums text-[11px] whitespace-nowrap ${mutedText}`}>
                                      {formatExactNumber(adj.quantity)} m³
                                    </td>
                                    <td className="py-2 px-3.5 text-right font-mono tabular-nums font-bold text-[#F4511E] whitespace-nowrap">
                                      {sign} {formatCurrencyExact(adj.amount)}
                                    </td>
                                  </tr>
                                );
                              })}
                            </>
                          )}
                          <tr className={`border-t-2 font-semibold ${dividerClass} ${isDark ? 'bg-[#121518]' : 'bg-white'}`}>
                            <td colSpan={4} className={`py-2.5 px-3.5 text-[11px] ${mutedText}`}>
                              <span className={`font-bold ${strongText}`}>
                                {tr(`Total: ${gis.length} GI`, `Total: ${gis.length} ${gis.length === 1 ? 'GI' : 'GIs'}`)}
                              </span>
                              {journalCount > 0 && (
                                <span> &bull; {journalCount} {tr('Jurnal', journalCount === 1 ? 'Journal' : 'Journals')}</span>
                              )}
                            </td>
                            <td colSpan={2} className={`py-2.5 px-3.5 text-right text-[10px] uppercase tracking-wider ${mutedText}`}>
                              {tr('Total Keseluruhan', 'Grand Total')}
                            </td>
                            <td className={`py-2.5 px-3.5 text-right font-mono tabular-nums font-bold whitespace-nowrap ${strongText}`}>
                              {totalGiVolume.toFixed(2)} m³
                            </td>
                            <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-bold text-[#F4511E] whitespace-nowrap">
                              {formatCurrency(grandTotalAfterAdj)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                );
              })() : Array.isArray(bkkItem.lines) && bkkItem.lines.length > 0 && (
                <div className={`border rounded-xl overflow-hidden ${cardSurface}`}>
                  <div className={`px-4 py-2.5 border-b flex items-center justify-between gap-2 flex-wrap ${dividerClass}`}>
                    <span className={`text-[10px] font-bold uppercase tracking-wider ${mutedText}`}>
                      {tr(`Rincian Kalkulasi Jurnal (${bkkItem.lines.length} Baris)`, `Journal Calculation Details (${bkkItem.lines.length} Rows)`)}
                    </span>
                    {Number(bkkItem.totalPotonganPph) > 0 && (
                      <span className={`text-[11px] font-mono tabular-nums font-semibold px-2 py-0.5 rounded-full border ${accentNotice}`}>
                        {tr('Potongan PPh:', 'PPh Deduction:')} -{formatCurrency(bkkItem.totalPotonganPph)}
                      </span>
                    )}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs font-sans">
                      <thead>
                        <tr className={`text-[10px] font-semibold uppercase tracking-wider border-b ${dividerClass} ${isDark ? 'bg-[#121518] text-neutral-400' : 'bg-white text-slate-500'}`}>
                          <th className="py-2.5 px-3.5 whitespace-nowrap">{tr('Tgl Jurnal', 'Journal Date')}</th>
                          <th className="py-2.5 px-3.5 whitespace-nowrap">{tr('Tgl Nota', 'Nota Date')}</th>
                          <th className="py-2.5 px-3.5 whitespace-nowrap">{tr('Tgl Biaya', 'Expense Date')}</th>
                          <th className="py-2.5 px-3.5">{tr('Item / Layanan', 'Item / Service')}</th>
                          <th className="py-2.5 px-3.5 text-right whitespace-nowrap">{tr('Volume', 'Volume')}</th>
                          <th className="py-2.5 px-3.5 text-right whitespace-nowrap">{tr('Harga Beli', 'Purchase Price')}</th>
                          <th className="py-2.5 px-3.5 text-right whitespace-nowrap">{tr('Subtotal', 'Subtotal')}</th>
                        </tr>
                      </thead>
                      <tbody className={`divide-y ${isDark ? 'divide-[#22262A]' : 'divide-slate-200'}`}>
                        {bkkItem.lines.map((ln, idx) => {
                          const { notaDate, expenseDate } = deriveGiDates({
                            notaDate: ln.notaDate,
                            tanggalGi: ln.sjTanggalGi || ln.tanggalJurnal,
                            tanggalDibuat: ln.sjTanggalDibuat,
                          });
                          return (
                            <tr key={ln.id || idx} className={isDark ? 'hover:bg-white/[0.025]' : 'hover:bg-white/80'}>
                              <td className={`py-2.5 px-3.5 font-mono tabular-nums whitespace-nowrap ${mutedText}`}>{ln.tanggalJurnal}</td>
                              <td className={`py-2.5 px-3.5 font-mono tabular-nums whitespace-nowrap ${strongText}`}>
                                {notaDate ? formatDate(notaDate) : '-'}
                              </td>
                              <td className={`py-2.5 px-3.5 font-mono tabular-nums whitespace-nowrap ${strongText}`}>
                                {expenseDate ? formatDate(expenseDate) : '-'}
                              </td>
                              <td className={`py-2.5 px-3.5 font-semibold ${strongText}`}>
                                {ln.materialNama}
                                {ln.jenisPajak && ln.jenisPajak !== 'NONE' && (
                                  <span className={`ml-1.5 text-[9px] px-1.5 py-0.5 rounded-full border font-semibold ${neutralPill}`}>
                                    {ln.jenisPajak}
                                  </span>
                                )}
                              </td>
                              <td className={`py-2.5 px-3.5 text-right font-mono tabular-nums whitespace-nowrap ${mutedText}`}>
                                {Number(ln.volume || 0).toFixed(2)} m³
                              </td>
                              <td className={`py-2.5 px-3.5 text-right font-mono tabular-nums whitespace-nowrap ${mutedText}`}>
                                {formatCurrency(ln.hargaSatuan)}
                              </td>
                              <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-bold text-[#F4511E] whitespace-nowrap">
                                {formatCurrency(ln.jumlahBruto)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      {Array.isArray(bkkItem.adjustments) && bkkItem.adjustments.length > 0 && (
                        <tfoot>
                          <tr className={`border-t border-dashed ${dividerClass} ${isDark ? 'bg-[#15181C]' : 'bg-slate-50'}`}>
                            <td colSpan={7} className="py-1.5 px-3.5">
                              <span className={`text-[10px] font-bold uppercase tracking-wider ${mutedText}`}>
                                {tr('Rincian Penyesuaian (Potongan / Tambahan)', 'Adjustments Breakdown (Deduction / Addition)')}
                              </span>
                            </td>
                          </tr>
                          {bkkItem.adjustments.map((adj, idx) => {
                            const isDed = adj.type === 'deduction';
                            const sign = isDed ? '−' : '+';
                            const opSym = adj.operator === 'x' ? '×' : (adj.operator || '×');
                            return (
                              <tr
                                key={adj.id || `adj-${idx}`}
                                className={`border-t ${dividerClass} ${isDark ? 'bg-[#15181C]' : 'bg-slate-50'}`}
                              >
                                <td colSpan={4} className="py-2 px-3.5">
                                  <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                                    <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase border ${accentNotice}`}>
                                      {isDed ? tr('Potongan', 'Deduction') : tr('Tambahan', 'Addition')}
                                    </span>
                                    <span className={`font-medium ${strongText}`}>{adj.deskripsi || '-'}</span>
                                    {adj.periode && (
                                      <span className={`text-[10px] font-mono tabular-nums ${mutedText}`}>
                                        ({adj.periode})
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className={`py-2 px-3.5 text-right font-mono tabular-nums text-[11px] whitespace-nowrap ${mutedText}`}>
                                  {formatExactNumber(adj.quantity)} m³
                                </td>
                                <td className={`py-2 px-3.5 text-right font-mono tabular-nums text-[11px] whitespace-nowrap ${mutedText}`}>
                                  {opSym} {formatCurrencyExact(adj.price)}
                                </td>
                                <td className="py-2 px-3.5 text-right font-mono tabular-nums font-bold text-[#F4511E] whitespace-nowrap">
                                  {sign} {formatCurrencyExact(adj.amount)}
                                </td>
                              </tr>
                            );
                          })}
                          <tr className={`border-t-2 font-semibold ${dividerClass} ${isDark ? 'bg-[#121518]' : 'bg-white'}`}>
                            <td colSpan={6} className={`py-2.5 px-3.5 text-right text-[10px] uppercase tracking-wider ${mutedText}`}>
                              {tr('Total Keseluruhan', 'Grand Total')}
                            </td>
                            <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-bold text-[#F4511E] whitespace-nowrap">
                              {formatCurrencyExact(Number(bkkItem.totalNetto ?? bkkItem.amount ?? 0))}
                            </td>
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                </div>
              )}

              {/* BLOCK 4: External Sync Validation — Stage 1 (Unified Finance & Journal Approval Request + 3-col IDs + Settlement strip) */}
              <div
                ref={(el) => { stageRefs.current['stage-1'] = el; }}
                className={`border rounded-xl p-4 space-y-3.5 scroll-mt-4 transition-all duration-300 ${cardSurface} ${
                  highlightedStage === 'stage-1' ? 'ring-2 ring-[#F4511E]/70' : ''
                }`}
              >
                <div className={`flex items-center justify-between gap-2 flex-wrap pb-2.5 border-b ${dividerClass}`}>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        data-testid="bkk-stage-nav-badge-1"
                        className={stageNavBadgeClass(isFinanceSyncApproved)}
                      >
                        {tr('Tahap 1', 'Stage 1')}
                      </span>
                      <span className={`text-xs font-bold uppercase tracking-wider ${strongText}`}>
                        {tr('Validasi Sinkronisasi Sistem Eksternal', 'External System Sync Validation')}
                      </span>
                    </div>
                    <span className={`text-[11px] block mt-0.5 ${mutedText}`}>
                      {tr(
                        'Kirim permintaan persetujuan ke Program Manajemen Keuangan. Setelah disetujui, ID Keuangan, Journal UMH, dan Journal BKK akan terisi otomatis untuk membuka Pembukuan Tahap 2 & 3.',
                        'Send an approval request to the Financial Management Program. Once approved, Finance ID, Journal UMH ID, and Journal BKK ID sync automatically to unlock Bookkeeping Stages 2 & 3.'
                      )}
                    </span>
                  </div>
                  <span
                    data-testid="bkk-finance-sync-status-badge"
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap ${isFinanceSyncApproved
                      ? 'bg-[#F4511E] border-[#F4511E] text-white'
                      : isFinanceSyncPending || isFinanceSyncRejected
                        ? accentNotice
                        : neutralPill
                      }`}
                  >
                    {isFinanceSyncApproved
                      ? tr('Disetujui & Tersinkronisasi', 'Approved & Synced')
                      : isFinanceSyncPending
                        ? tr('Menunggu Persetujuan Keuangan', 'Pending Finance Approval')
                        : isFinanceSyncRejected
                          ? tr('Ditolak Tim Keuangan', 'Rejected by Finance')
                          : tr('Menunggu Pengajuan', 'Awaiting Request')}
                  </span>
                </div>

                {/* Rejection Banner when Finance team rejects */}
                {isFinanceSyncRejected && (
                  <div
                    data-testid="bkk-finance-rejection-banner"
                    className={`p-3.5 rounded-xl border flex items-start gap-2.5 ${accentNotice}`}
                  >
                    <XCircle className="w-4 h-4 shrink-0 text-[#F4511E] mt-0.5" />
                    <div className="min-w-0 flex-1 space-y-1">
                      <span className={`text-[11px] font-bold uppercase tracking-wider block ${strongText}`}>
                        {tr('Alasan Penolakan dari Tim Keuangan', 'Finance Team Rejection Reason')}
                      </span>
                      <p className={`text-xs leading-relaxed ${isDark ? 'text-neutral-200' : 'text-slate-800'}`}>
                        {bkkItem.financeRejectionReason || '-'}
                      </p>
                      {(bkkItem.financeRejectedBy || bkkItem.financeRejectedAt) && (
                        <span className={`text-[10px] block font-mono tabular-nums ${mutedText}`}>
                          {[
                            bkkItem.financeRejectedBy ? `${tr('Oleh', 'By')}: ${bkkItem.financeRejectedBy}` : null,
                            bkkItem.financeRejectedAt ? formatDate(bkkItem.financeRejectedAt) : null,
                          ]
                            .filter(Boolean)
                            .join(' • ')}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Multi-Month Split Notice (before or after sending when BKK covers 2+ distinct expense months) */}
                {(() => {
                  const finReqs = Array.isArray(bkkItem.financeRequests) ? bkkItem.financeRequests : [];
                  const expMonths = Array.isArray(bkkItem.expenseMonths) ? bkkItem.expenseMonths : [];
                  const isMulti = finReqs.length > 1 || expMonths.length > 1;
                  if (!isMulti) return null;
                  const count = finReqs.length > 1 ? finReqs.length : expMonths.length;
                  const label = (finReqs.length > 1 ? finReqs.map((r) => r.periode) : expMonths).join(', ');
                  return (
                    <div className={`p-3 rounded-xl border flex items-start gap-2.5 text-[11px] ${accentNotice}`}>
                      <Info className="w-4 h-4 shrink-0 text-[#F4511E] mt-0.5" />
                      <span>
                        {tr(
                          `Cashout ini mencakup ${count} bulan berbeda (${label}). Sistem otomatis menghasilkan ${count} ID Transaksi Keuangan (1 per bulan) dalam 1 dokumen BKK.`,
                          `This Cashout covers ${count} different months (${label}). The system automatically generates ${count} Finance Transaction IDs (1 per month) within 1 BKK document.`
                        )}
                      </span>
                    </div>
                  );
                })()}

                {/* External Reference IDs: per-month cards for multi-month BKK, or unified 3-column layout for single-month */}
                {Array.isArray(bkkItem.financeRequests) && bkkItem.financeRequests.length > 1 ? (
                  <div className="space-y-2.5">
                    {bkkItem.financeRequests.map((req) => {
                      const reqStatus = String(req.syncStatus || 'PENDING_APPROVAL').toUpperCase();
                      const reqBadgeClass = reqStatus === 'APPROVED'
                        ? 'bg-[#F4511E] border-[#F4511E] text-white'
                        : reqStatus === 'REJECTED'
                          ? accentNotice
                          : neutralPill;
                      const reqBadgeLabel = reqStatus === 'APPROVED'
                        ? tr('Disetujui', 'Approved')
                        : reqStatus === 'REJECTED'
                          ? tr('Ditolak', 'Rejected')
                          : tr('Menunggu', 'Pending');
                      return (
                        <div key={req.id || req.periode} className={`border rounded-xl p-3 space-y-2.5 ${tileSurface}`}>
                          <div className={`flex flex-wrap items-center justify-between gap-2 pb-2 border-b ${dividerClass}`}>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={`font-mono font-bold text-xs ${strongText}`}>
                                {tr('Periode', 'Period')} {req.periode}
                              </span>
                              <span className={`text-[10px] font-mono tabular-nums ${mutedText}`}>
                                {req.noDokumen}
                              </span>
                              <span className={`text-[10px] font-mono tabular-nums ${mutedText}`}>
                                &bull; {tr('Nota:', 'Nota:')} {req.tanggalNota ? formatDate(req.tanggalNota) : '-'}
                              </span>
                              <span className={`text-[10px] font-mono tabular-nums ${mutedText}`}>
                                &bull; {tr('Beban:', 'Expense:')} {req.tanggalBeban ? formatDate(req.tanggalBeban) : '-'}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono tabular-nums font-bold text-xs text-[#F4511E]">
                                {formatCurrency(req.nominal)}
                              </span>
                              <span className={`px-2 py-0.5 rounded-full text-[9px] font-semibold border whitespace-nowrap ${reqBadgeClass}`}>
                                {reqBadgeLabel}
                              </span>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 items-stretch">
                            {renderRefBox({
                              key: `finance-${req.periode}`,
                              label: tr('ID Transaksi Keuangan', 'Finance ID'),
                              value: req.financeCommandRef,
                              testId: `bkk-finance-ref-value-${req.periode}`,
                            })}
                            {renderRefBox({
                              key: `journal-${req.periode}`,
                              label: tr('ID Journal UMH', 'Journal UMH ID'),
                              value: req.journalCommandRef,
                              testId: `bkk-journal-ref-value-${req.periode}`,
                            })}
                            {renderRefBox({
                              key: `journalBkk-${req.periode}`,
                              label: tr('ID Journal BKK', 'Journal BKK ID'),
                              value: req.journalBkkRef,
                              testId: `bkk-journal-bkk-ref-value-${req.periode}`,
                            })}
                          </div>
                          {reqStatus === 'REJECTED' && (
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-1">
                              {req.rejectionReason ? (
                                <div className={`text-[11px] px-2.5 py-1.5 rounded-lg border flex-1 ${accentNotice}`}>
                                  {tr('Alasan Penolakan:', 'Rejection Reason:')} {req.rejectionReason}
                                </div>
                              ) : (
                                <div />
                              )}
                              {canRequestFinanceApproval && (
                                <Button
                                  size="sm"
                                  variant="primary"
                                  icon={Send}
                                  disabled={isExecutingCommand}
                                  onClick={() => setConfirmUploadStep({ mode: 'unified', periode: req.periode })}
                                  data-testid={`bkk-resubmit-period-btn-${req.periode}`}
                                  className="h-8 px-3 text-[11px] whitespace-nowrap justify-center shrink-0 bg-[#F4511E] hover:bg-[#D84315] border-[#F4511E] text-white font-semibold"
                                >
                                  {tr(`Kirim Ulang ${req.periode}`, `Re-submit ${req.periode}`)}
                                </Button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-stretch">
                    {renderRefBox({
                      key: 'finance',
                      label: tr('ID Transaksi Keuangan', 'Finance ID'),
                      value: bkkItem.financeCommandRef,
                      testId: 'bkk-finance-ref-value',
                    })}
                    {renderRefBox({
                      key: 'journal',
                      label: tr('ID Journal UMH', 'Journal UMH ID'),
                      value: bkkItem.journalCommandRef,
                      testId: 'bkk-journal-ref-value',
                    })}
                    {renderRefBox({
                      key: 'journalBkk',
                      label: tr('ID Journal BKK', 'Journal BKK ID'),
                      value: bkkItem.journalBkkRef,
                      testId: 'bkk-journal-bkk-ref-value',
                    })}
                  </div>
                )}

                {/* Single Unified Upload / Approval Request Action */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <p className={`text-[11px] leading-relaxed ${mutedText}`}>
                    {isFinanceSyncApproved
                      ? tr(
                        `Disinkronkan oleh ${bkkItem.financeUploadedBy || 'Financial Management System'} pada ${formatDate(bkkItem.financeUploadedAt)}. Pembukuan Tahap 2 & 3 kini aktif.`,
                        `Synced by ${bkkItem.financeUploadedBy || 'Financial Management System'} on ${formatDate(bkkItem.financeUploadedAt)}. Bookkeeping Stages 2 & 3 are now active.`
                      )
                      : isFinanceSyncPending
                        ? tr(
                          'Permintaan telah dikirim. Menunggu Tim Keuangan menyetujui atau menolak melalui Program Manajemen Keuangan.',
                          'Request has been sent. Waiting for the Finance team to approve or reject in the Financial Management Program.'
                        )
                        : isFinanceSyncRejected
                          ? tr(
                            'Perbaiki data yang diperlukan (misalnya rincian supplier) lalu kirim ulang permintaan persetujuan.',
                            'Review and update any required details (such as supplier info), then re-submit the approval request.'
                          )
                          : tr(
                            'Satu pengajuan untuk sinkronisasi Manajemen Keuangan dan Program Jurnal (UMH & BKK).',
                            'Single request covering both Financial Management and Journal Program (UMH & BKK).'
                          )}
                  </p>

                  <Button
                    size="sm"
                    variant={isFinanceSyncApproved || isFinanceSyncPending ? 'outline' : 'primary'}
                    icon={
                      isFinanceSyncApproved
                        ? CheckCircle2
                        : isFinanceSyncPending
                          ? Clock
                          : Send
                    }
                    disabled={!canRequestFinanceApproval}
                    onClick={() => setConfirmUploadStep('unified')}
                    data-testid="bkk-request-finance-approval-btn"
                    className={`h-9 px-4 text-xs whitespace-nowrap justify-center shrink-0 ${isFinanceSyncApproved
                      ? 'border-[#F4511E]/40 text-[#F4511E] opacity-80 cursor-default'
                      : isFinanceSyncPending
                        ? 'opacity-70 cursor-default'
                        : !canRequestFinanceApproval
                          ? 'opacity-50 cursor-not-allowed'
                          : 'bg-[#F4511E] hover:bg-[#D84315] border-[#F4511E] text-white font-semibold'
                      }`}
                  >
                    {isFinanceSyncApproved
                      ? tr('Disetujui & Tersinkronisasi', 'Approved & Synced')
                      : isFinanceSyncPending
                        ? tr('Menunggu Persetujuan Keuangan', 'Waiting for Finance Approval')
                        : isFinanceSyncRejected
                          ? tr('Kirim Ulang ke Keuangan', 'Re-submit to Finance')
                          : tr('Ajukan ke Keuangan & Jurnal', 'Request Finance & Journal Approval')}
                  </Button>
                </div>

                {/* Settlement Details — Full-Width Symmetrical 3-Column Strip */}
                <div className={`border rounded-xl p-3.5 space-y-2.5 ${tileSurface}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-[10px] font-bold uppercase tracking-wider ${mutedText}`}>
                      {tr('Rincian Pelunasan', 'Settlement Details')}
                    </span>
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${neutralPill}`}>
                      {bkkItem.financeApprovedBy
                        ? tr('Platform Keuangan', 'Finance Platform')
                        : tr('Menunggu Sync', 'Awaiting Sync')}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                    <div>
                      <span className={`text-[10px] block ${mutedText}`}>
                        {tr('Disahkan Oleh (Auto)', 'Approved By (Auto)')}
                      </span>
                      <div
                        data-testid="bkk-finance-approved-by"
                        className={`text-xs font-semibold mt-0.5 truncate ${strongText}`}
                      >
                        {settlementApprovedBy || '-'}
                      </div>
                    </div>

                    <div>
                      <span className={`text-[10px] block ${mutedText}`}>
                        {tr('Tanggal Lunas (Auto)', 'Paid Date (Auto)')}
                      </span>
                      <div
                        data-testid="bkk-finance-paid-date"
                        className={`text-xs font-mono tabular-nums font-semibold mt-0.5 ${strongText}`}
                      >
                        {settlementPaidDate
                          ? formatDateTime(settlementPaidDate, settlementPaidTimeFallback)
                          : '-'}
                      </div>
                    </div>

                    <div className="flex items-center sm:justify-end gap-2">
                      <span className={`text-[10px] font-semibold uppercase tracking-wider ${mutedText}`}>
                        {tr('Status', 'Status')}
                      </span>
                      {renderStatusLabel()}
                    </div>
                  </div>
                </div>
              </div>

              {/* BLOCK 5: Bookkeeping Stages 2 & 3 (Clean Symmetrical Cards) */}
              <div className={`border rounded-xl p-4 space-y-3.5 ${cardSurface}`}>
                <div className={`pb-2.5 border-b ${dividerClass}`}>
                  <span className={`text-xs font-bold uppercase tracking-wider block ${strongText}`}>
                    {tr('Pembukuan Tahap 2 & 3', 'Bookkeeping Stages 2 & 3')}
                  </span>
                  <span className={`text-[11px] block mt-0.5 ${mutedText}`}>
                    {tr(
                      'Selesaikan Tahap 1 terlebih dahulu. Setelah Tahap 2 dan Tahap 3 selesai secara berurutan, status Cashout otomatis berubah menjadi Lunas (Paid).',
                      'Complete Stage 1 first. Once Stages 2 and 3 are completed in order, Cashout status automatically updates to Paid.'
                    )}
                  </span>
                </div>

                <div className="space-y-3">
                  {/* Stage 2: Bookkeeping Stage 1 (Balanced 2-col grid + completion badge & locking) */}
                  <div
                    ref={(el) => { stageRefs.current['stage-2'] = el; }}
                    className={`p-3.5 rounded-xl border space-y-3 scroll-mt-4 transition-all duration-300 ${
                      highlightedStage === 'stage-2' ? 'ring-2 ring-[#F4511E]/70' : ''
                    } ${stage1Done
                      ? `${tileSurface} border-[#F4511E]/40`
                      : !uploadsCompleted
                        ? `${tileSurface} opacity-75`
                        : tileSurface
                      }`}
                  >
                    <div className={`flex items-center justify-between gap-2 pb-2 border-b ${dividerClass}`}>
                      <span className={`inline-flex items-center gap-2 font-bold text-xs flex-wrap ${strongText}`}>
                        <span
                          data-testid="bkk-stage-nav-badge-2"
                          className={stageNavBadgeClass(stage1Done)}
                        >
                          {tr('Tahap 2', 'Stage 2')}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Landmark className="w-4 h-4 text-[#F4511E] shrink-0" />
                          <span>{tr('Pembukuan Tahap 1', 'Bookkeeping Stage 1')}</span>
                        </span>
                      </span>
                      <span
                        data-testid="bkk-stage-1-status-badge"
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap ${stage1Done
                          ? 'bg-[#F4511E] border-[#F4511E] text-white'
                          : neutralPill
                          }`}
                      >
                        {stage1Done ? (
                          <>
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                            <span>{tr('Selesai', 'Completed')}</span>
                          </>
                        ) : !uploadsCompleted ? (
                          <>
                            <Lock className="w-3 h-3 shrink-0" />
                            <span>{tr('Terkunci', 'Locked')}</span>
                          </>
                        ) : (
                          <>
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>{tr('Belum Selesai', 'Not Completed')}</span>
                          </>
                        )}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={`text-[10px] font-semibold uppercase tracking-wider block mb-1 ${mutedText}`}>
                          {tr('Tanggal Pembukuan', 'Bookkeeping Date')} <span className="text-[#F4511E]">*</span>
                        </label>
                        <input
                          type="date"
                          required
                          disabled={!canEditStage1}
                          value={bookkeepingForm.tanggalPembukuanTahap1}
                          onChange={(e) =>
                            setBookkeepingForm((prev) => ({
                              ...prev,
                              tanggalPembukuanTahap1: e.target.value,
                            }))
                          }
                          className={`w-full h-9 px-3 rounded-lg border text-xs font-mono tabular-nums focus:outline-none focus:border-[#F4511E] disabled:opacity-60 disabled:cursor-not-allowed ${inputSurface}`}
                        />
                      </div>

                      <div>
                        <label className={`text-[10px] font-semibold uppercase tracking-wider block mb-1 ${mutedText}`}>
                          {tr('Nomor Referensi', 'Reference Number')} <span className="text-[#F4511E]">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          disabled={!canEditStage1}
                          value={bookkeepingForm.nomorReferensiPembukuan}
                          onChange={(e) =>
                            setBookkeepingForm((prev) => ({
                              ...prev,
                              nomorReferensiPembukuan: e.target.value,
                            }))
                          }
                          placeholder={tr('Masukkan nomor referensi...', 'Enter reference number...')}
                          className={`w-full h-9 px-3 rounded-lg border text-xs font-mono tabular-nums focus:outline-none focus:border-[#F4511E] disabled:opacity-60 disabled:cursor-not-allowed ${inputSurface}`}
                        />
                      </div>

                      <div>
                        <label className={`text-[10px] font-semibold uppercase tracking-wider block mb-1 ${mutedText}`}>
                          {tr('Kirim dari Rekening', 'Send from Account')} <span className="text-[#F4511E]">*</span>
                        </label>
                        <select
                          required
                          disabled={!canEditStage1}
                          value={bookkeepingForm.rekeningSumber}
                          onChange={(e) => handleSourceBankChange(e.target.value)}
                          className={`w-full h-9 px-3 rounded-lg border text-xs font-mono tabular-nums focus:outline-none focus:border-[#F4511E] disabled:opacity-60 disabled:cursor-not-allowed ${inputSurface}`}
                        >
                          <option value="">{tr('-- Pilih Rekening PT BAS --', '-- Select PT BAS Account --')}</option>
                          {(Array.isArray(bankAccounts) ? bankAccounts : []).map((acc) => {
                            const val = `${acc.bank} - ${acc.nomorRekening}`;
                            return (
                              <option key={acc.id || val} value={val}>
                                {val}
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      <div>
                        <span className={`text-[10px] font-semibold uppercase tracking-wider block mb-1 ${mutedText}`}>
                          {tr('Rekening Atas Nama (Auto)', 'Account Holder (Auto)')}
                        </span>
                        <div className={`h-9 px-3 flex items-center rounded-lg border text-xs font-medium truncate ${cardSurface} ${strongText}`}>
                          {bookkeepingForm.rekeningSumberAtasNama || '-'}
                        </div>
                      </div>

                      <div>
                        <span className={`text-[10px] font-semibold uppercase tracking-wider block mb-1 ${mutedText}`}>
                          {tr('Tahap 1 Dibukukan Oleh (Auto)', 'Stage 1 Booked By (Auto)')}
                        </span>
                        <div
                          data-testid="bkk-stage-1-booked-by"
                          className={`h-9 px-3 flex items-center rounded-lg border text-xs font-medium truncate ${cardSurface} ${strongText}`}
                        >
                          {stage1Done ? (bkkItem.bookkeepingStage1By || '-') : '-'}
                        </div>
                      </div>
                    </div>

                    <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2.5 border-t ${dividerClass}`}>
                      <span className={`text-[11px] ${mutedText}`}>
                        {stage1Done
                          ? tr(
                            `Selesai oleh ${bkkItem.bookkeepingStage1By || 'Admin'} pada ${formatDate(bkkItem.bookkeepingStage1At)}`,
                            `Completed by ${bkkItem.bookkeepingStage1By || 'Admin'} on ${formatDate(bkkItem.bookkeepingStage1At)}`
                          )
                          : !uploadsCompleted
                            ? tr(
                              'Terkunci: selesaikan Tahap 1 (Validasi Sinkronisasi Sistem Eksternal) terlebih dahulu.',
                              'Locked: complete Stage 1 (External System Sync Validation) first.'
                            )
                            : !isStage1FormValid
                              ? tr(
                                'Wajib isi Tanggal Pembukuan, Nomor Referensi, dan Kirim dari Rekening untuk mengaktifkan Simpan.',
                                'Bookkeeping Date, Reference Number, and Send from Account are required to enable Save.'
                              )
                              : tr('Siap disimpan — klik Simpan untuk menyelesaikan Tahap 2.', 'Ready to save — click Save to complete Stage 2.')}
                      </span>
                      <Button
                        size="sm"
                        variant={stage1Done ? 'outline' : 'primary'}
                        icon={stage1Done ? CheckCircle2 : !uploadsCompleted ? Lock : Save}
                        isLoading={isSavingBookkeeping}
                        disabled={!canSaveStage1}
                        onClick={() => handleSaveBookkeepingStage(1)}
                        data-testid="bkk-save-stage-1-btn"
                        className={`h-9 px-3.5 text-xs whitespace-nowrap ${stage1Done
                          ? 'border-[#F4511E]/40 text-[#F4511E] opacity-80 cursor-not-allowed'
                          : canSaveStage1
                            ? 'bg-[#F4511E] hover:bg-[#D84315] border-[#F4511E] text-white font-semibold'
                            : 'opacity-50 cursor-not-allowed'
                          }`}
                      >
                        {stage1Done ? tr('Tersimpan', 'Saved') : tr('Simpan', 'Save')}
                      </Button>
                    </div>
                  </div>

                  {/* Stage 3: Bookkeeping Stage 2 (Balanced 2-col row + completion badge & locking) */}
                  <div
                    ref={(el) => { stageRefs.current['stage-3'] = el; }}
                    className={`p-3.5 rounded-xl border space-y-3 scroll-mt-4 transition-all duration-300 ${
                      highlightedStage === 'stage-3' ? 'ring-2 ring-[#F4511E]/70' : ''
                    } ${stage2Done
                      ? `${tileSurface} border-[#F4511E]/40`
                      : !uploadsCompleted || !stage1Done
                        ? `${tileSurface} opacity-75`
                        : tileSurface
                      }`}
                  >
                    <div className={`flex items-center justify-between gap-2 pb-2 border-b ${dividerClass}`}>
                      <span className={`inline-flex items-center gap-2 font-bold text-xs flex-wrap ${strongText}`}>
                        <span
                          data-testid="bkk-stage-nav-badge-3"
                          className={stageNavBadgeClass(stage2Done)}
                        >
                          {tr('Tahap 3', 'Stage 3')}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Database className="w-4 h-4 text-[#F4511E] shrink-0" />
                          <span>{tr('Pembukuan Tahap 2', 'Bookkeeping Stage 2')}</span>
                        </span>
                      </span>
                      <span
                        data-testid="bkk-stage-2-status-badge"
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap ${stage2Done
                          ? 'bg-[#F4511E] border-[#F4511E] text-white'
                          : neutralPill
                          }`}
                      >
                        {stage2Done ? (
                          <>
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                            <span>{tr('Selesai', 'Completed')}</span>
                          </>
                        ) : !uploadsCompleted || !stage1Done ? (
                          <>
                            <Lock className="w-3 h-3 shrink-0" />
                            <span>{tr('Terkunci', 'Locked')}</span>
                          </>
                        ) : (
                          <>
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>{tr('Belum Selesai', 'Not Completed')}</span>
                          </>
                        )}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={`text-[10px] font-semibold uppercase tracking-wider block mb-1 ${mutedText}`}>
                          {tr('Tanggal Pembukuan', 'Bookkeeping Date')} <span className="text-[#F4511E]">*</span>
                        </label>
                        <input
                          type="date"
                          required
                          disabled={!canEditStage2}
                          value={bookkeepingForm.tanggalPembukuanTahap2}
                          onChange={(e) =>
                            setBookkeepingForm((prev) => ({
                              ...prev,
                              tanggalPembukuanTahap2: e.target.value,
                            }))
                          }
                          className={`w-full h-9 px-3 rounded-lg border text-xs font-mono tabular-nums focus:outline-none focus:border-[#F4511E] disabled:opacity-60 disabled:cursor-not-allowed ${inputSurface}`}
                        />
                      </div>

                      <div>
                        <span className={`text-[10px] font-semibold uppercase tracking-wider block mb-1 ${mutedText}`}>
                          {tr('Tahap 2 Dibukukan Oleh (Auto)', 'Stage 2 Booked By (Auto)')}
                        </span>
                        <div
                          data-testid="bkk-stage-2-booked-by"
                          className={`h-9 px-3 flex items-center rounded-lg border text-xs font-medium truncate ${cardSurface} ${strongText}`}
                        >
                          {stage2Done ? (bkkItem.bookkeepingStage2By || '-') : '-'}
                        </div>
                      </div>
                    </div>

                    <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2.5 border-t ${dividerClass}`}>
                      <span className={`text-[11px] ${mutedText}`}>
                        {stage2Done
                          ? tr(
                            `Selesai oleh ${bkkItem.bookkeepingStage2By || 'Admin'} pada ${formatDate(bkkItem.bookkeepingStage2At)}`,
                            `Completed by ${bkkItem.bookkeepingStage2By || 'Admin'} on ${formatDate(bkkItem.bookkeepingStage2At)}`
                          )
                          : !uploadsCompleted
                            ? tr(
                              'Terkunci: selesaikan Tahap 1 (Validasi Sinkronisasi Sistem Eksternal) terlebih dahulu.',
                              'Locked: complete Stage 1 (External System Sync Validation) first.'
                            )
                            : !stage1Done
                              ? tr(
                                'Terkunci: selesaikan Tahap 2 (Pembukuan Tahap 1) terlebih dahulu.',
                                'Locked: complete Stage 2 (Bookkeeping Stage 1) first.'
                              )
                              : !isStage2FormValid
                                ? tr(
                                  'Wajib isi Tanggal Pembukuan untuk mengaktifkan Simpan.',
                                  'Bookkeeping Date is required to enable Save.'
                                )
                                : tr('Siap disimpan — klik Simpan untuk menyelesaikan Tahap 3.', 'Ready to save — click Save to complete Stage 3.')}
                      </span>
                      <Button
                        size="sm"
                        variant={stage2Done ? 'outline' : 'primary'}
                        icon={stage2Done ? CheckCircle2 : !uploadsCompleted || !stage1Done ? Lock : Save}
                        isLoading={isSavingBookkeeping}
                        disabled={!canSaveStage2}
                        onClick={() => handleSaveBookkeepingStage(2)}
                        data-testid="bkk-save-stage-2-btn"
                        className={`h-9 px-3.5 text-xs whitespace-nowrap ${stage2Done
                          ? 'border-[#F4511E]/40 text-[#F4511E] opacity-80 cursor-not-allowed'
                          : canSaveStage2
                            ? 'bg-[#F4511E] hover:bg-[#D84315] border-[#F4511E] text-white font-semibold'
                            : 'opacity-50 cursor-not-allowed'
                          }`}
                      >
                        {stage2Done ? tr('Tersimpan', 'Saved') : tr('Simpan', 'Save')}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: AUDIT TRAIL (Single-tone clean timeline) */}
          {activeTab === 'audit' && (
            <div className="space-y-3 font-sans text-xs">
              {loadingAudit ? (
                <div className={`p-10 text-center rounded-xl border ${cardSurface} ${mutedText}`}>
                  {tr('Memuat jejak audit...', 'Loading audit trail...')}
                </div>
              ) : (!Array.isArray(auditLogs) || auditLogs.length === 0) ? (
                <div className={`p-10 text-center rounded-xl border border-dashed space-y-2 ${cardSurface} ${mutedText}`}>
                  <History className="w-7 h-7 mx-auto opacity-40" />
                  <p>{tr('Belum ada rekaman jejak audit untuk Bukti Kas Keluar ini.', 'No audit trail records for this Cash Out yet.')}</p>
                </div>
              ) : (
                <div className={`relative pl-6 space-y-3 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-px ${isDark ? 'before:bg-[#282D35]' : 'before:bg-slate-200'}`}>
                  {auditLogs.map((log) => {
                    const isAccentAction =
                      log.action === 'BKK_CREATED' ||
                      log.action === 'SUBMIT' ||
                      log.action === 'UPLOAD_JOURNAL_PROGRAM' ||
                      log.action === 'UPLOAD_FINANCIAL_MANAGEMENT' ||
                      log.action === 'BKK_APPROVED' ||
                      log.action === 'APPROVE';

                    let icon = <Info className={`w-3.5 h-3.5 ${mutedText}`} />;
                    if (log.action === 'BKK_CREATED' || log.action === 'SUBMIT') {
                      icon = <FileText className="w-3.5 h-3.5 text-[#F4511E]" />;
                    } else if (log.action === 'UPLOAD_JOURNAL_PROGRAM') {
                      icon = <Database className="w-3.5 h-3.5 text-[#F4511E]" />;
                    } else if (log.action === 'UPLOAD_FINANCIAL_MANAGEMENT') {
                      icon = <Landmark className="w-3.5 h-3.5 text-[#F4511E]" />;
                    } else if (log.action === 'BKK_APPROVED' || log.action === 'APPROVE') {
                      icon = <ShieldCheck className="w-3.5 h-3.5 text-[#F4511E]" />;
                    } else if (log.action === 'DOCUMENT_PRINTED' || log.action === 'PRINT') {
                      icon = <Printer className={`w-3.5 h-3.5 ${mutedText}`} />;
                    } else if (log.action === 'BKK_REJECTED' || log.action === 'REJECT') {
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
                              {(() => {
                                if (!log.timestamp) return '-';
                                const d = new Date(log.timestamp.includes('T') ? log.timestamp : log.timestamp.replace(' ', 'T'));
                                if (isNaN(d.getTime())) return log.timestamp;
                                const pad = (n) => String(n).padStart(2, '0');
                                return `${formatDate(log.timestamp)} • ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())} WIB`;
                              })()}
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

          {/* BOTTOM CONTROLS: Close left, Print right */}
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
              onClick={() => onOpenPrintModal && onOpenPrintModal(bkkItem)}
              className="h-9 px-3.5 text-xs whitespace-nowrap justify-center w-full sm:w-auto hover:border-[#F4511E] hover:text-[#F4511E]"
              title={tr('Cetak Dokumen Fisik A4', 'Print Physical A4 Document')}
            >
              {tr('Cetak Dokumen Fisik', 'Print Physical Document')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Confirmation Modal for Unified Finance & Journal Approval Request */}
      <Modal
        isOpen={Boolean(confirmUploadStep)}
        onClose={() => !isExecutingCommand && setConfirmUploadStep(null)}
        title={
          isFinanceSyncRejected
            ? tr('Konfirmasi Kirim Ulang ke Manajemen Keuangan', 'Confirm Re-submit to Financial Management')
            : tr('Konfirmasi Pengajuan ke Keuangan & Jurnal', 'Confirm Request to Finance & Journal')
        }
        subtitle={`${bkkItem.kodeTransaksi || bkkItem.id} • ${bkkItem.perusahaan || '-'}`}
        maxWidth="max-w-md"
      >
        <div className="p-5 space-y-4 font-sans text-xs">
          <div className={`p-3.5 rounded-xl border flex items-start gap-2.5 leading-relaxed ${accentNotice}`}>
            <Landmark className="w-4 h-4 shrink-0 text-[#F4511E] mt-0.5" />
            <p className={isDark ? 'text-neutral-200' : 'text-slate-700'}>
              {selectedResubmitPeriode
                ? tr(
                  `Kirim ulang pengajuan persetujuan khusus untuk periode ${selectedResubmitPeriode} ke Program Manajemen Keuangan? Periode lain yang sudah disetujui atau masih menunggu tidak akan dikirim ulang.`,
                  `Re-submit the approval request specifically for period ${selectedResubmitPeriode} to the Financial Management Program? Other approved or pending periods will not be re-submitted.`
                )
                : tr(
                  'Kirim permintaan persetujuan Cashout ini ke Program Manajemen Keuangan? Setelah Tim Keuangan menyetujui, ID Keuangan, Journal UMH, dan Journal BKK akan terisi otomatis dan Pembukuan Tahap 2 & 3 akan aktif.',
                  'Send this Cashout approval request to the Financial Management Program? Once approved by the Finance team, Finance ID, Journal UMH ID, and Journal BKK ID will be populated automatically and Bookkeeping Stages 2 & 3 will unlock.'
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
              data-testid="bkk-confirm-upload-command-btn"
              className="h-9 px-3.5 text-xs whitespace-nowrap justify-center w-full sm:w-auto bg-[#F4511E] hover:bg-[#D84315] border-[#F4511E] text-white font-semibold"
            >
              {isFinanceSyncRejected
                ? tr('Ya, Kirim Ulang', 'Yes, Re-submit')
                : tr('Ya, Kirim Pengajuan', 'Yes, Send Request')}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
