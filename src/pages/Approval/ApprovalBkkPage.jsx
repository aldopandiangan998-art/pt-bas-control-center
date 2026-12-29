import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import Breadcrumbs from '../../components/layout/Breadcrumbs';
import SubmenuSwitcher from '../../components/layout/SubmenuSwitcher';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  AlertCircle,
  ArrowLeft,
  Search,
  Clock,
  TrendingUp,
  Receipt,
  Building2,
  Calendar,
  DollarSign,
  FileText,
  ChevronDown,
  ChevronUp,
  CheckSquare,
  Square,
  Eye,
  Filter,
  X,
  Lock,
  Layers,
  Banknote,
  Truck,
  RotateCcw,
  Printer,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { useApp } from '../../context/AppContext';
import { formatCurrency, formatCurrencyExact, formatExactNumber, formatVolume, formatDate } from '../../utils/formatters';
import { openAuthenticatedDocument } from '../../utils/documentPreview';
import { Button, Badge, Card, Modal, Select } from '../../components/ui';
import BkkPrintModal from '../../components/bkk/BkkPrintModal';
import BkkDetailWorkflowModal from '../../components/bkk/BkkDetailWorkflowModal';

export default function ApprovalBkkPage() {
  const navigate = useNavigate();
  const { isDark, language } = useApp();
  const tr = (id, en) => (language === 'en' ? en : id);
  const { currentUser, isSuperAdmin, roleLabel } = useAuth();
  const {
    bkkList,
    fetchBkk,
    approveBkk,
    rejectBkk,
    approveBkkVerification,
    rejectBkkVerification,
    rekapanList,
  } = useData();
  const { addToast } = useToast();

  // Navigation & Filter Tabs: 'pending' | 'verification' | 'revision' | 'approved' | 'paid' | 'rejected' | 'all'
  const [activeTab, setActiveTab] = useState('paid');
  const [searchQuery, setSearchQuery] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('NEWEST'); // 'NEWEST' | 'VALUE_DESC' | 'VOLUME_DESC'

  // Batch Selection
  const [selectedIds, setSelectedIds] = useState(new Set());

  // Modals state for Stage 2 (BKK Administrative Approval)
  const [approveConfirmData, setApproveConfirmData] = useState(null); // bkk item
  const [rejectModalData, setRejectModalData] = useState(null); // bkk item
  const [rejectionReason, setRejectionReason] = useState('');

  // Modals state for Stage 5 (Signed Physical Document Verification Approval / Rejection)
  const [verifyApproveModalData, setVerifyApproveModalData] = useState(null); // bkk item
  const [verifyRejectModalData, setVerifyRejectModalData] = useState(null); // bkk item
  const [verifyRejectReason, setVerifyRejectReason] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [workflowModalItem, setWorkflowModalItem] = useState(null);
  const [workflowModalTab, setWorkflowModalTab] = useState('summary');
  const [printModalItem, setPrintModalItem] = useState(null);
  const [batchApproveModalOpen, setBatchApproveModalOpen] = useState(false);

  // Status helper functions
  const isPendingStatus = (b) => {
    const s = String(b?.status || '').toLowerCase().trim();
    const hasValidated = Boolean(
      b?.journalUploaded &&
      b?.financeUploaded &&
      b?.bookkeepingStage1Done &&
      b?.bookkeepingStage2Done
    );
    return (s === 'pending_approval' || s === 'menunggu_approval' || s === 'pending') && hasValidated;
  };
  const isVerificationStatus = () => false;
  const isRevisionStatus = () => false;
  const isPaidStatus = (b) => {
    const s = String(b?.status || '').toLowerCase().trim();
    return s === 'paid' || s === 'approved' || b?.statusBayar === 'Lunas';
  };
  const isApprovedStatus = () => false;
  const isRejectedStatus = (b) => {
    const s = String(b?.status || '').toLowerCase().trim();
    return s === 'rejected' || s === 'ditolak';
  };

  // Distinct suppliers for filter dropdown
  const supplierOptions = useMemo(() => {
    const set = new Set();
    bkkList.forEach((b) => {
      if (b.perusahaan) set.add(b.perusahaan);
    });
    return Array.from(set).sort();
  }, [bkkList]);

  // Tab counts
  const counts = useMemo(() => {
    let pending = 0;
    let verification = 0;
    let revision = 0;
    let approved = 0;
    let paid = 0;
    let rejected = 0;

    bkkList.forEach((b) => {
      if (isPendingStatus(b)) pending++;
      else if (isVerificationStatus(b)) verification++;
      else if (isRevisionStatus(b)) revision++;
      else if (isPaidStatus(b)) paid++;
      else if (isApprovedStatus(b)) approved++;
      else if (isRejectedStatus(b)) rejected++;
    });

    return {
      pending,
      verification,
      revision,
      approved,
      paid,
      rejected,
      all: bkkList.length,
    };
  }, [bkkList]);

  // Executive KPI Metrics for Pending BKKs
  const pendingMetrics = useMemo(() => {
    const pendingList = bkkList.filter(isPendingStatus);
    const totalVolume = pendingList.reduce((acc, b) => acc + (Number(b.volume ?? b.kubikasi) || 0), 0);
    const totalNominal = pendingList.reduce((acc, b) => acc + (Number(b.amount) || 0), 0);
    const uniqueSuppliers = new Set(pendingList.map((b) => b.perusahaan || b.penerima).filter(Boolean)).size;

    return {
      count: pendingList.length,
      totalVolume,
      totalNominal,
      uniqueSuppliers,
    };
  }, [bkkList]);

  // Filtered and Sorted list
  const filteredList = useMemo(() => {
    const list = bkkList.filter((b) => {
      // 1. Status Filter
      if (activeTab === 'pending' && !isPendingStatus(b)) return false;
      if (activeTab === 'verification' && !isVerificationStatus(b)) return false;
      if (activeTab === 'revision' && !isRevisionStatus(b)) return false;
      if (activeTab === 'approved' && !isApprovedStatus(b)) return false;
      if (activeTab === 'paid' && !isPaidStatus(b)) return false;
      if (activeTab === 'rejected' && !isRejectedStatus(b)) return false;

      // 2. Supplier Filter
      if (supplierFilter !== 'ALL' && b.perusahaan !== supplierFilter) return false;

      // 3. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const code = (b.kodeTransaksi || b.id || '').toLowerCase();
        const ro = (b.nomorRO || '').toLowerCase();
        const po = (b.poNumber || '').toLowerCase();
        const sup = (b.perusahaan || '').toLowerCase();
        const cust = (b.customer || b.subDetail || '').toLowerCase();
        const pen = (b.penerima || '').toLowerCase();
        const mat = (b.material || '').toLowerCase();

        if (
          !code.includes(q) &&
          !ro.includes(q) &&
          !po.includes(q) &&
          !sup.includes(q) &&
          !cust.includes(q) &&
          !pen.includes(q) &&
          !mat.includes(q)
        ) {
          return false;
        }
      }

      return true;
    });

    // Sort logic
    return list.sort((a, b) => {
      if (sortBy === 'VALUE_DESC') {
        return (Number(b.amount) || 0) - (Number(a.amount) || 0);
      }
      if (sortBy === 'VOLUME_DESC') {
        return (Number(b.volume ?? b.kubikasi) || 0) - (Number(a.volume ?? a.kubikasi) || 0);
      }
      // 'NEWEST' default
      const dateA = new Date(a.tanggal || a.created_at || 0).getTime();
      const dateB = new Date(b.tanggal || b.created_at || 0).getTime();
      if (dateB !== dateA) return dateB - dateA;
      return String(b.id || '').localeCompare(String(a.id || ''));
    });
  }, [bkkList, activeTab, supplierFilter, searchQuery, sortBy]);

  // Toggle selection
  const toggleSelect = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllPending = () => {
    const pendingInView = filteredList.filter(isPendingStatus).map((b) => b.id);
    if (selectedIds.size === pendingInView.length && pendingInView.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(pendingInView));
    }
  };

  // Single Approve Action
  const handleApprove = async (bkk) => {
    setIsSubmitting(true);
    try {
      const approver = `${currentUser?.name || 'David Rusiah'} (Super Admin / Direktur)`;
      const res = await approveBkk(bkk.id, approver);
      if (res?.success) {
        setApproveConfirmData(null);
        setSelectedIds((prev) => {
          const next = new Set(prev);
          next.delete(bkk.id);
          return next;
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Single Reject Action
  const handleReject = async () => {
    if (!rejectModalData) return;
    if (!rejectionReason.trim()) {
      addToast(tr('Alasan penolakan BKK wajib diisi.', 'BKK rejection reason is required.'), 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const rejecter = `${currentUser?.name || 'David Rusiah'} (Super Admin / Direktur)`;
      const res = await rejectBkk(rejectModalData.id, rejectionReason.trim(), rejecter);
      if (res?.success) {
        setRejectModalData(null);
        setRejectionReason('');
        setSelectedIds((prev) => {
          const next = new Set(prev);
          next.delete(rejectModalData.id);
          return next;
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Batch Approve Action
  const handleBatchApprove = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;

    setIsSubmitting(true);
    let successCount = 0;
    const approver = `${currentUser?.name || 'David Rusiah'} (Super Admin / Direktur)`;

    try {
      for (const id of ids) {
        const res = await approveBkk(id, approver);
        if (res?.success) successCount++;
      }
      setSelectedIds(new Set());
      setBatchApproveModalOpen(false);
      addToast(tr(`${successCount} BKK (Cash Out) berhasil disetujui dan difinalisasi sekaligus!`, `${successCount} BKK (Cash Out) approved and finalized at once!`), 'success');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Direct Superadmin Verification Approval Action (Stage 5-A -> Final LUNAS)
  const handleDirectVerifyApprove = async (item) => {
    if (!item?.id) return;
    setIsSubmitting(true);
    try {
      const verifier = `${currentUser?.name || 'David Rusiah'} (Super Admin / Direktur)`;
      const res = await approveBkkVerification(item.id, { verifier });
      if (res?.success) {
        setVerifyApproveModalData(null);
        setSelectedIds((prev) => {
          const next = new Set(prev);
          next.delete(item.id);
          return next;
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Direct Superadmin Verification Rejection Action (Stage 5-B -> Revision Required)
  const handleDirectVerifyReject = async () => {
    if (!verifyRejectModalData?.id) return;
    if (!verifyRejectReason.trim()) {
      addToast(tr('Alasan penolakan / revisi dokumen fisik wajib diisi.', 'Physical document rejection / revision reason is required.'), 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const verifier = `${currentUser?.name || 'David Rusiah'} (Super Admin / Direktur)`;
      const res = await rejectBkkVerification(
        verifyRejectModalData.id,
        { reason: verifyRejectReason.trim(), verifier }
      );
      if (res?.success) {
        setVerifyRejectModalData(null);
        setVerifyRejectReason('');
        setSelectedIds((prev) => {
          const next = new Set(prev);
          next.delete(verifyRejectModalData.id);
          return next;
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Find linked journal recap for detailed preview
  const getLinkedJournal = (bkk) => {
    return (rekapanList || []).find(
      (r) => r.id === bkk.jurnalId || r.nomorRO === bkk.nomorRO || r.preOrderId === bkk.preOrderId
    );
  };

  return (
    <div className="w-full space-y-5 sm:space-y-6 pb-6">
      {/* ── HEADER ── */}
      <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b transition-colors ${
        isDark ? 'border-[#252A30]' : 'border-slate-200'
      }`}>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              isDark
                ? 'bg-[#1A1D21] hover:bg-[#252A30] border-[#2E353D] text-neutral-300 hover:text-white'
                : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900 shadow-2xs'
            }`}
            title={tr('Kembali', 'Back')}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="p-1.5 rounded-lg bg-[#F4511E]/10 border border-[#F4511E]/30 text-[#F4511E]">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h1 className={`text-xl sm:text-2xl font-black tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                {tr('Approval BKK (Cash Out)', 'BKK (Cash Out) Approval')}
              </h1>
              <Badge variant="warning" size="xs" className="font-mono">
                {tr('Khusus Super Admin', 'Super Admin Only')}
              </Badge>
            </div>
            <p className={`text-xs mt-0.5 ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
              {tr(
                'Otorisasi dan finalisasi Bukti Kas Keluar ke pemasok setelah pesanan selesai 100%',
                'Authorize and finalize Cash Out to suppliers once orders are 100% complete'
              )}
            </p>
          </div>
        </div>

        <SubmenuSwitcher modulePath="/bkk" className="self-start sm:self-auto shrink-0" />
      </div>

      <Breadcrumbs className="mb-0" />

      {/* ── KPI EXECUTIVE SUMMARY ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div className="p-4 rounded-2xl bg-[#14171A] border border-[#24282E] relative overflow-hidden">
          <div className="flex items-center justify-between text-neutral-400 text-xs">
            <span className="font-medium">{tr('Menunggu Approval BKK', 'Pending BKK Approval')}</span>
            <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-400 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-amber-400 font-mono">
              {counts.pending}
            </span>
            <span className="text-xs text-neutral-400 font-medium">{tr('berkas', 'files')}</span>
          </div>
          <p className="text-[11px] text-neutral-500 mt-1">
            {tr('BKK yang telah selesai upload Jurnal & Keuangan menunggu persetujuan', 'BKKs with completed Journal & Finance uploads awaiting approval')}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-[#14171A] border border-[#24282E] relative overflow-hidden">
          <div className="flex items-center justify-between text-neutral-400 text-xs">
            <span className="font-medium">{tr('Kas Keluar LUNAS', 'PAID Cash Out')}</span>
            <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-emerald-400 font-mono">
              {counts.paid}
            </span>
            <span className="text-xs text-neutral-400 font-medium">{tr('berkas final', 'final files')}</span>
          </div>
          <p className="text-[11px] text-neutral-500 mt-1">
            {tr('BKK telah diverifikasi sah & selesai dibayarkan', 'BKK validly verified & paid in full')}
          </p>
        </div>
      </div>

      {/* ── TABS & FILTER BAR ── */}
      <div className="bg-[#14171A] border border-[#24282E] rounded-2xl p-3.5 space-y-3">
        {/* Navigation Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-[#202428]">
          <button
            type="button"
            onClick={() => setActiveTab('pending')}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === 'pending'
                ? 'bg-[#F4511E] text-white shadow-sm'
                : 'text-neutral-400 hover:text-white hover:bg-[#1D2126]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>{tr('Approval BKK', 'BKK Approval')} ({counts.pending})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('paid')}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === 'paid'
                ? 'bg-[#F4511E] text-white shadow-sm'
                : 'text-neutral-400 hover:text-white hover:bg-[#1D2126]'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{tr('Selesai / LUNAS', 'Completed / PAID')} ({counts.paid})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('rejected')}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === 'rejected'
                ? 'bg-[#F4511E] text-white shadow-sm'
                : 'text-neutral-400 hover:text-white hover:bg-[#1D2126]'
            }`}
          >
            <XCircle className="w-3.5 h-3.5" />
            <span>{tr('Ditolak', 'Rejected')} ({counts.rejected})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === 'all'
                ? 'bg-[#F4511E] text-white shadow-sm'
                : 'text-neutral-400 hover:text-white hover:bg-[#1D2126]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>{tr('Semua Riwayat', 'All History')} ({counts.all})</span>
          </button>
        </div>

        {/* Search & Select Filters */}
        <div className="flex flex-col md:flex-row items-center gap-2.5">
          {/* Search box */}
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tr('Cari transaksi, No. RO, No. PO, customer, supplier, penerima...', 'Search transaction, RO No., PO No., customer, supplier, recipient...')}
              className="w-full bg-[#181B1E] border border-[#282D34] rounded-xl pl-9 pr-8 py-2 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-[#F4511E]"
            />
            {searchQuery && (
              <X
                className="w-3.5 h-3.5 absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white cursor-pointer"
                onClick={() => setSearchQuery('')}
              />
            )}
          </div>

          {/* Supplier dropdown */}
          <div className="w-full md:w-56 shrink-0">
            <Select
              value={supplierFilter}
              onChange={(e) => setSupplierFilter(e.target.value)}
              size="sm"
              searchPlaceholder={tr('Cari supplier...', 'Search supplier...')}
              className="rounded-xl"
            >
              <option value="ALL">{tr('Semua Supplier', 'All Suppliers')}</option>
              {supplierOptions.map((sup) => (
                <option key={sup} value={sup}>
                  {sup}
                </option>
              ))}
            </Select>
          </div>

          {/* Sort dropdown */}
          <div className="w-full md:w-48 shrink-0">
            <Select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              size="sm"
              align="right"
              searchPlaceholder={tr('Cari urutan...', 'Search sort...')}
              className="rounded-xl"
            >
              <option value="NEWEST">{tr('Terbaru', 'Newest')}</option>
              <option value="VALUE_DESC">{tr('Nominal Tertinggi', 'Highest Amount')}</option>
              <option value="VOLUME_DESC">{tr('Volume Terbesar', 'Largest Volume')}</option>
            </Select>
          </div>
        </div>

        {/* Batch Action Bar if items selected */}
        {activeTab === 'pending' && filteredList.some(isPendingStatus) && (
          <div className="pt-2 border-t border-[#202428] flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSelectAllPending}
                className="text-neutral-300 hover:text-white flex items-center gap-1.5 font-medium cursor-pointer"
              >
                {selectedIds.size > 0 && selectedIds.size === filteredList.filter(isPendingStatus).length ? (
                  <CheckSquare className="w-4 h-4 text-[#F4511E]" />
                ) : (
                  <Square className="w-4 h-4 text-neutral-500" />
                )}
                <span>{tr(`Pilih Semua Pending (${filteredList.filter(isPendingStatus).length})`, `Select All Pending (${filteredList.filter(isPendingStatus).length})`)}</span>
              </button>

              {selectedIds.size > 0 && (
                <span className="text-amber-400 font-bold ml-2">
                  {selectedIds.size} {tr('BKK dipilih', 'BKK selected')}
                </span>
              )}
            </div>

            {selectedIds.size > 0 && (
              <Button
                size="xs"
                variant="primary"
                icon={CheckCircle2}
                onClick={() => setBatchApproveModalOpen(true)}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
              >
                {tr(`Setujui ${selectedIds.size} BKK Sekaligus`, `Approve ${selectedIds.size} BKKs at Once`)}
              </Button>
            )}
          </div>
        )}
      </div>

      {/* ── BKK LIST ── */}
      {filteredList.length === 0 ? (
        <div className="p-12 text-center bg-[#14171A] border border-[#24282E] rounded-2xl space-y-3 font-mono">
          <Banknote className="w-12 h-12 text-neutral-500 mx-auto" />
          <div className="text-base text-neutral-300 font-bold">
            {tr('Tidak ada data BKK pada filter ini', 'No BKK data matches this filter')}
          </div>
          <p className="text-xs text-neutral-500 max-w-md mx-auto">
            {activeTab === 'pending'
              ? tr('Seluruh BKK dari order komplit telah selesai ditinjau dan disetujui.', 'All BKKs from completed orders have been reviewed and approved.')
              : tr('Silakan ubah filter status atau kata kunci pencarian.', 'Please change the status filter or search keywords.')}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredList.map((item) => {
            const isPending = isPendingStatus(item);
            const isVerification = isVerificationStatus(item);
            const isRevision = isRevisionStatus(item);
            const isApproved = isApprovedStatus(item);
            const isPaid = isPaidStatus(item);
            const isRejected = isRejectedStatus(item);
            const isSelected = selectedIds.has(item.id);
            const volumeNum = Number(item.volume ?? item.kubikasi) || 0;
            const amountNum = Number(item.amount) || 0;

            return (
              <div
                key={item.id}
                className={`p-4 rounded-2xl border transition-all ${
                  isPending
                    ? 'bg-[#16181B] border-amber-500/30 hover:border-amber-500/60'
                    : isVerification
                    ? 'bg-[#181512] border-[#F4511E]/40 hover:border-[#F4511E]/70 ring-1 ring-[#F4511E]/20'
                    : isRevision
                    ? 'bg-[#1A1414] border-rose-500/40 hover:border-rose-500/60'
                    : isPaid
                    ? 'bg-[#121614] border-emerald-500/30 hover:border-emerald-500/60'
                    : isRejected
                    ? 'bg-[#161414] border-rose-500/30 hover:border-rose-500/50'
                    : 'bg-[#121417] border-[#22262B] hover:border-[#323842]'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  {/* Left Column: Select box + Identification */}
                  <div className="flex items-start gap-3 min-w-0">
                    {isPending && (
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(item.id)}
                        className="mt-1 w-4 h-4 rounded border-[#3A404A] bg-[#16191D] accent-[#F4511E] cursor-pointer shrink-0"
                      />
                    )}

                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        {isPending && (
                          <span className="status-pill status-pill-warning">
                            <Lock className="w-3 h-3" />
                            {tr('Terkunci • Menunggu Approval', 'Locked • Pending Approval')}
                          </span>
                        )}
                        {isVerification && (
                          <span className="status-pill status-pill-primary">
                            <ShieldCheck className="w-3 h-3" />
                            {tr('Verifikasi Dokumen Fisik', 'Pending Physical Doc Verification')}
                          </span>
                        )}
                        {isRevision && (
                          <span className="status-pill status-pill-danger">
                            <RotateCcw className="w-3 h-3" />
                            {tr('Revisi TTD Fisik', 'Signature Revision Needed')}
                          </span>
                        )}
                        {isApproved && (
                          <span className="status-pill status-pill-info">
                            <Printer className="w-3 h-3" />
                            {tr('Disetujui (Siap Cetak)', 'Approved (Ready to Print)')}
                          </span>
                        )}
                        {isPaid && (
                          <span className="status-pill status-pill-success">
                            <CheckCircle2 className="w-3 h-3" />
                            {tr('Lunas (Terverifikasi)', 'Paid (Verified)')}
                          </span>
                        )}
                        {isRejected && (
                          <span className="status-pill status-pill-danger">
                            <XCircle className="w-3 h-3" />
                            {tr('Ditolak', 'Rejected')}
                          </span>
                        )}

                        <span className="text-xs font-mono font-bold text-white">
                          {item.kodeTransaksi || item.id}
                        </span>

                        <span className="text-[11px] font-mono text-neutral-400">
                          &bull; {tr('Dibuat oleh:', 'Created by:')} <strong className="text-neutral-200">{item.createdBy || 'Admin'}</strong>
                        </span>
                      </div>

                      <div className="flex items-center gap-3 text-xs text-neutral-300 font-mono flex-wrap">
                        <div>
                          RO:{' '}
                          <span className="text-white font-bold">{item.nomorRO || '-'}</span>
                        </div>
                        <div>
                          PO:{' '}
                          <span className="text-white font-bold">{item.poNumber || '-'}</span>
                        </div>
                        <div>
                          Customer:{' '}
                          <span className="text-neutral-200">{item.customer || item.subDetail || '-'}</span>
                        </div>
                        <div>
                          {tr('Tanggal:', 'Date:')}{' '}
                          <span className="text-neutral-400">{item.tanggal || item.timestamp?.slice(0, 10)}</span>
                        </div>
                      </div>

                      <div className="text-xs text-neutral-400 font-sans">
                        {tr('Penerima:', 'Recipient:')} <strong className="text-white">{item.penerima || item.perusahaan}</strong> &bull; {tr('Rekening:', 'Account:')} <span className="font-mono text-neutral-300">{item.rekeningTujuan || '-'}</span>
                      </div>

                      {Array.isArray(item.adjustments) && item.adjustments.length > 0 && (
                        <div className="mt-1.5 rounded-lg bg-[#14171A] border border-[#24282E] p-2 space-y-1">
                          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-neutral-400">
                            <span>{tr('Penyesuaian Keterangan', 'Description Adjustments')}</span>
                            <span className="text-[#F4511E] font-bold">
                              {tr('Net:', 'Net:')} {Number(item.totalAdjustment || 0) > 0 ? '+' : ''}
                              {formatCurrencyExact(Number(item.totalAdjustment || 0))}
                            </span>
                          </div>
                          {item.adjustments.map((adj, idx) => {
                            const isDed = adj.type === 'deduction';
                            const sign = isDed ? '−' : '+';
                            const opSym = adj.operator === 'x' ? '×' : (adj.operator || '×');
                            return (
                              <div key={adj.id || idx} className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                                <span className="text-neutral-300 truncate">
                                  <span className="text-[#F4511E] font-semibold">
                                    [{isDed ? tr('Potongan', 'Deduction') : tr('Tambahan', 'Addition')}]
                                  </span>{' '}
                                  {adj.periode ? `[${adj.periode}] ` : ''}
                                  {adj.deskripsi ? `${adj.deskripsi} — ` : ''}
                                  {formatExactNumber(adj.quantity)} m³ {opSym} {formatCurrencyExact(adj.price)}
                                </span>
                                <span className="font-bold shrink-0 text-[#F4511E]">
                                  {sign} {formatCurrencyExact(adj.amount)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {item.rejectionReason && (
                        <div className="mt-1.5 p-2 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">
                          <strong>{tr('Catatan Penolakan/Revisi:', 'Rejection/Revision Notes:')}</strong> {item.rejectionReason}
                        </div>
                      )}

                      {isApproved && item.approvedBy && (
                        <div className="text-[11px] text-blue-400 font-mono">
                          ✓ {tr('Disetujui administratif:', 'Administratively approved:')} {item.approvedBy} ({item.approvedAt ? formatDate(item.approvedAt) : '-'})
                        </div>
                      )}

                      {isPaid && (
                        <div className="text-[11px] text-emerald-400 font-mono">
                          ✓ {tr('Terverifikasi sah & Lunas', 'Officially verified & Paid')}
                        </div>
                      )}

                      {/* Prominent Signed Physical Document Alert Banner */}
                      {(isVerification || item.latestDocument) && (
                        <div className="mt-2.5 p-3 rounded-xl bg-[#1C1613] border border-[#F4511E]/40 shadow-sm space-y-2">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                              <div className="w-8 h-8 rounded-lg bg-[#F4511E]/20 text-[#F4511E] flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
                                <FileText className="w-4 h-4 text-[#F4511E]" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs font-mono font-bold text-white truncate max-w-[280px]">
                                    {item.latestDocument?.originalName || item.latestDocument?.fileName || tr('Dokumen Bertanda Tangan Fisik', 'Signed Physical Document')}
                                  </span>
                                  <span className="px-1.5 py-0.2 rounded text-[10px] font-mono font-bold bg-[#F4511E]/20 text-orange-200 border border-[#F4511E]/40">
                                    v{item.latestDocument?.version || 1}
                                  </span>
                                  <span className={`px-1.5 py-0.2 rounded text-[10px] font-mono font-bold ${
                                    item.latestDocument?.status === 'VERIFIED'
                                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                      : item.latestDocument?.status === 'REJECTED'
                                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                      : 'bg-[#F4511E]/20 text-orange-300 border border-[#F4511E]/40 animate-pulse'
                                  }`}>
                                    {item.latestDocument?.status === 'VERIFIED'
                                      ? tr('TERVERIFIKASI', 'VERIFIED')
                                      : item.latestDocument?.status === 'REJECTED'
                                      ? tr('DITOLAK', 'REJECTED')
                                      : tr('MENUNGGU VERIFIKASI', 'PENDING VERIFICATION')}
                                  </span>
                                </div>
                                <p className="text-[11px] text-neutral-400 font-sans mt-0.5">
                                  {tr('Diunggah oleh', 'Uploaded by')} <strong className="text-neutral-200">{item.latestDocument?.uploadedBy || 'Admin'}</strong>
                                  {item.latestDocument?.uploadedAt ? ` • ${formatDate(item.latestDocument.uploadedAt)}` : ''}
                                  {item.latestDocument?.fileSize ? ` (${(item.latestDocument.fileSize / 1024).toFixed(1)} KB)` : ''}
                                </p>
                              </div>
                            </div>

                            {/* View / Download Link */}
                            {item.latestDocument?.id && (
                              <button
                                type="button"
                                onClick={() => openAuthenticatedDocument(item.latestDocument, 'bkk')}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-bold bg-[#F4511E]/20 hover:bg-[#F4511E]/30 text-orange-200 hover:text-white border border-[#F4511E]/40 transition-colors w-fit shrink-0 cursor-pointer"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>{tr('Lihat Berkas PDF', 'View PDF File')}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Column: Values & Decision Buttons */}
                  <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-3 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-[#22262B]">
                    <div className="text-left sm:text-right">
                      <div className="text-lg font-black text-white font-mono">
                        {formatCurrencyExact(amountNum)}
                      </div>
                      <div className="text-xs font-mono text-neutral-400">
                        {volumeNum.toFixed(2)} {item.satuan || 'm³'} &bull; Rp {(Number(item.hargaSatuan) || 0).toLocaleString('id-ID')}/m³
                      </div>
                      {Array.isArray(item.adjustments) && item.adjustments.length > 0 && (
                        <div className="text-[10px] font-mono text-neutral-400 mt-0.5">
                          {tr('Dasar:', 'Base:')} {formatCurrencyExact(Number(item.totalBruto || 0) - Number(item.totalPotonganPph || 0))}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <Button
                        size="xs"
                        variant="ghost"
                        icon={Eye}
                        onClick={() => {
                          setWorkflowModalTab(isVerification ? 'document' : 'summary');
                          setWorkflowModalItem(item);
                        }}
                      >
                        {tr('Rincian', 'Details')}
                      </Button>

                      {isVerification && (
                        <>
                          <Button
                            size="xs"
                            variant="danger"
                            icon={XCircle}
                            onClick={() => {
                              setVerifyRejectModalData(item);
                              setVerifyRejectReason('');
                            }}
                          >
                            {tr('Tolak Revisi', 'Reject & Revise')}
                          </Button>
                          <Button
                            size="xs"
                            variant="primary"
                            icon={CheckCircle2}
                            onClick={() => setVerifyApproveModalData(item)}
                            className="bg-[#F4511E] hover:bg-[#D84315] text-white font-bold shadow-md shadow-orange-950/40"
                          >
                            {tr('Setujui Verifikasi & Lunasi', 'Approve Verification & Mark Paid')}
                          </Button>
                          <Button
                            size="xs"
                            variant="outline"
                            icon={ShieldCheck}
                            onClick={() => {
                              setWorkflowModalTab('document');
                              setWorkflowModalItem(item);
                            }}
                            className="text-[#F4511E] border-[#F4511E]/50 hover:bg-[#F4511E]/10"
                          >
                            {tr('Tinjau Berkas & Rincian', 'Review File & Details')}
                          </Button>
                        </>
                      )}

                      {isPending && (
                        <>
                          <Button
                            size="xs"
                            variant="danger"
                            icon={XCircle}
                            onClick={() => {
                              setRejectModalData(item);
                              setRejectionReason('');
                            }}
                          >
                            {tr('Tolak', 'Reject')}
                          </Button>
                          <Button
                            size="xs"
                            variant="primary"
                            icon={CheckCircle2}
                            onClick={() => setApproveConfirmData(item)}
                            className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                          >
                            {tr('Setujui BKK', 'Approve BKK')}
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── MODAL KONFIRMASI PERSETUJUAN (SINGLE) ── */}
      <Modal
        isOpen={Boolean(approveConfirmData)}
        onClose={() => setApproveConfirmData(null)}
        title={tr('Konfirmasi Persetujuan BKK', 'BKK Approval Confirmation')}
        subtitle={approveConfirmData?.kodeTransaksi}
      >
        {approveConfirmData && (
          <div className="p-4 space-y-4 font-sans text-xs text-neutral-300">
            <div className="p-3.5 rounded-xl bg-[#181B1E] border border-[#262A2F] space-y-2 font-mono">
              <div className="flex justify-between">
                <span className="text-neutral-500">{tr('Nomor BKK:', 'BKK Number:')}</span>
                <span className="text-white font-bold">{approveConfirmData.kodeTransaksi}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">{tr('Order Terhubung:', 'Linked Order:')}</span>
                <span className="text-white">{approveConfirmData.nomorRO} / {approveConfirmData.poNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">{tr('Supplier Vendor:', 'Supplier / Vendor:')}</span>
                <span className="text-white font-bold">{approveConfirmData.perusahaan}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">{tr('Volume Pengiriman:', 'Delivery Volume:')}</span>
                <span className="text-cyan-400 font-bold">{(Number(approveConfirmData.volume) || 0).toFixed(2)} m³</span>
              </div>
              <div className="flex justify-between pt-1 border-t border-[#262A2F]">
                <span className="text-neutral-400">{tr('Total Kas Keluar:', 'Total Cash Out:')}</span>
                <span className="text-[#F4511E] font-black text-sm">{formatCurrency(approveConfirmData.amount)}</span>
              </div>
            </div>

            <p className="text-neutral-400">
              {tr('Dengan menyetujui, BKK ini akan berstatus ', 'By approving, this BKK will have status ')}
              <strong className="text-emerald-400">APPROVED (Final)</strong>
              {tr(' dan dapat diproses untuk pelunasan kas keluar ke supplier.', ' and can be processed for cash out settlement to the supplier.')}
            </p>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#262A2F]">
              <Button variant="ghost" size="sm" onClick={() => setApproveConfirmData(null)}>
                {tr('Batal', 'Cancel')}
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={CheckCircle2}
                disabled={isSubmitting}
                onClick={() => handleApprove(approveConfirmData)}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
              >
                {isSubmitting ? tr('Memproses...', 'Processing...') : tr('Ya, Setujui & Finalisasi BKK', 'Yes, Approve & Finalize BKK')}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ── MODAL PENOLAKAN BKK ── */}
      <Modal
        isOpen={Boolean(rejectModalData)}
        onClose={() => setRejectModalData(null)}
        title={tr('Penolakan Pengajuan BKK', 'Reject BKK Submission')}
        subtitle={rejectModalData?.kodeTransaksi}
      >
        {rejectModalData && (
          <div className="p-4 space-y-3 font-sans text-xs">
            <p className="text-neutral-300">
              {tr('Silakan tuliskan alasan penolakan BKK ', 'Please state the rejection reason for BKK ')}
              <strong className="text-white">{rejectModalData.kodeTransaksi}</strong>
              {tr(' agar Admin dapat meninjau dan memperbaikinya:', ' so Admin can review and fix it:')}
            </p>

            <textarea
              rows={3}
              required
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder={tr(
                'Contoh: Nominal tidak sesuai dengan kesepakatan harga beli, mohon periksa kembali rincian nota...',
                'Example: Amount does not match the agreed purchase price, please re-check the receipt details...'
              )}
              className="w-full bg-[#181B1E] border border-[#282D34] rounded-xl p-3 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-rose-500"
            />

            <div className="flex justify-end gap-2 pt-2 border-t border-[#262A2F]">
              <Button variant="ghost" size="sm" onClick={() => setRejectModalData(null)}>
                {tr('Batal', 'Cancel')}
              </Button>
              <Button
                variant="danger"
                size="sm"
                icon={XCircle}
                disabled={isSubmitting || !rejectionReason.trim()}
                onClick={handleReject}
              >
                {isSubmitting ? tr('Memproses...', 'Processing...') : tr('Tolak BKK', 'Reject BKK')}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ── MODAL BATCH APPROVAL ── */}
      <Modal
        isOpen={batchApproveModalOpen}
        onClose={() => setBatchApproveModalOpen(false)}
        title={tr('Persetujuan Massal BKK (Batch Approve)', 'Bulk BKK Approval (Batch Approve)')}
        subtitle={tr(`${selectedIds.size} BKK Terpilih`, `${selectedIds.size} BKK Selected`)}
      >
        <div className="p-4 space-y-4 font-sans text-xs text-neutral-300">
          <p>
            {tr('Anda akan menyetujui sekaligus ', 'You are about to approve ')}
            <strong className="text-white font-bold">{selectedIds.size} {tr('berkas BKK', 'BKK files')}</strong>
            {tr(' yang sedang pending.', ' currently pending.')}
          </p>

          <div className="p-3 rounded-xl bg-[#181B1E] border border-[#262A2F] space-y-1.5 font-mono">
            <div className="flex justify-between">
              <span className="text-neutral-400">{tr('Total Berkas:', 'Total Files:')}</span>
              <span className="text-white font-bold">{selectedIds.size} BKK</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-400">{tr('Total Nominal Kas Keluar:', 'Total Cash Out Amount:')}</span>
              <span className="text-[#F4511E] font-bold">
                {formatCurrency(
                  bkkList
                    .filter((b) => selectedIds.has(b.id))
                    .reduce((sum, b) => sum + (Number(b.amount) || 0), 0)
                )}
              </span>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#262A2F]">
            <Button variant="ghost" size="sm" onClick={() => setBatchApproveModalOpen(false)}>
              {tr('Batal', 'Cancel')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={CheckCircle2}
              disabled={isSubmitting}
              onClick={handleBatchApprove}
              className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
            >
              {isSubmitting ? tr('Memproses...', 'Processing...') : tr(`Setujui ${selectedIds.size} BKK`, `Approve ${selectedIds.size} BKKs`)}
            </Button>
          </div>
        </div>
      </Modal>

      {/* ── MODAL KONFIRMASI VERIFIKASI DOKUMEN FISIK & PELUNASAN (SUPERADMIN) ── */}
      <Modal
        isOpen={Boolean(verifyApproveModalData)}
        onClose={() => setVerifyApproveModalData(null)}
        title={tr('Verifikasi Dokumen Fisik & Pelunasan BKK', 'Physical Document Verification & BKK Settlement')}
        subtitle={verifyApproveModalData?.kodeTransaksi}
      >
        {verifyApproveModalData && (
          <div className="p-4 space-y-4 font-sans text-xs text-neutral-300">
            <div className="p-3.5 rounded-xl bg-[#181B1E] border border-[#262A2F] space-y-2 font-mono">
              <div className="flex justify-between">
                <span className="text-neutral-500">{tr('Nomor BKK:', 'BKK Number:')}</span>
                <span className="text-white font-bold">{verifyApproveModalData.kodeTransaksi}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">{tr('Order Terhubung:', 'Linked Order:')}</span>
                <span className="text-white">{verifyApproveModalData.nomorRO} / {verifyApproveModalData.poNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">{tr('Supplier Vendor:', 'Supplier / Vendor:')}</span>
                <span className="text-white font-bold">{verifyApproveModalData.perusahaan}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">{tr('Berkas Fisik:', 'Physical File:')}</span>
                <span className="text-[#F4511E] font-bold truncate max-w-[220px]">
                  {verifyApproveModalData.latestDocument?.originalName || tr('Dokumen Bertanda Tangan', 'Signed Document')}
                </span>
              </div>
              <div className="flex justify-between pt-1 border-t border-[#262A2F]">
                <span className="text-neutral-400">{tr('Total Kas Keluar (LUNAS):', 'Total Cash Out (PAID):')}</span>
                <span className="text-emerald-400 font-black text-sm">{formatCurrency(verifyApproveModalData.amount)}</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#F4511E]/10 border border-[#F4511E]/30 text-orange-200 text-xs space-y-1">
              <p className="font-semibold flex items-center gap-1.5 text-[#F4511E]">
                <ShieldCheck className="w-4 h-4 text-[#F4511E] shrink-0" />
                {tr('Konfirmasi Keabsahan Dokumen Fisik 5 Tanda Tangan:', 'Confirm Validity of 5-Signature Physical Document:')}
              </p>
              <p className="text-[11px] text-neutral-300 leading-relaxed">
                {tr(
                  'Dengan menyetujui verifikasi ini, dokumen fisik bertanda tangan dinyatakan sah secara hukum perusahaan, status transaksi difinalisasi menjadi ',
                  'By approving this verification, the signed physical document is declared legally valid by the company, the transaction status is finalized as '
                )}
                <strong className="text-emerald-400">PAID (LUNAS)</strong>
                {tr(', dan seluruh rekaman tersimpan permanen dalam Audit Trail.', ', and all records are permanently stored in the Audit Trail.')}
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#262A2F]">
              <Button variant="ghost" size="sm" onClick={() => setVerifyApproveModalData(null)}>
                {tr('Batal', 'Cancel')}
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={CheckCircle2}
                disabled={isSubmitting}
                onClick={() => handleDirectVerifyApprove(verifyApproveModalData)}
                className="bg-[#F4511E] hover:bg-[#D84315] text-white font-bold"
              >
                {isSubmitting ? tr('Memverifikasi...', 'Verifying...') : tr('Ya, Setujui Verifikasi & Tandai LUNAS', 'Yes, Approve Verification & Mark PAID')}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ── MODAL PENOLAKAN VERIFIKASI DOKUMEN FISIK (SUPERADMIN) ── */}
      <Modal
        isOpen={Boolean(verifyRejectModalData)}
        onClose={() => setVerifyRejectModalData(null)}
        title={tr('Tolak Verifikasi & Minta Revisi Dokumen Fisik', 'Reject Verification & Request Physical Doc Revision')}
        subtitle={verifyRejectModalData?.kodeTransaksi}
      >
        {verifyRejectModalData && (
          <div className="p-4 space-y-3 font-sans text-xs">
            <p className="text-neutral-300">
              {tr('Silakan tuliskan alasan penolakan berkas fisik BKK ', 'Please state the rejection reason for physical BKK file ')}
              <strong className="text-white">{verifyRejectModalData.kodeTransaksi}</strong>
              {tr(' agar Admin dapat memperbaiki tanda tangan atau mengunggah ulang berkas fisik:', ' so Admin can fix the signature or re-upload the physical file:')}
            </p>

            <textarea
              rows={3}
              required
              value={verifyRejectReason}
              onChange={(e) => setVerifyRejectReason(e.target.value)}
              placeholder={tr(
                'Contoh: Tanda tangan bagian Mengetahui belum dibubuhkan, scan dokumen buram, atau lembar bukti tidak lengkap...',
                'Example: Acknowledged signature is missing, document scan is blurry, or supporting pages are incomplete...'
              )}
              className="w-full bg-[#181B1E] border border-[#282D34] rounded-xl p-3 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-rose-500"
            />

            <div className="flex justify-end gap-2 pt-2 border-t border-[#262A2F]">
              <Button variant="ghost" size="sm" onClick={() => setVerifyRejectModalData(null)}>
                {tr('Batal', 'Cancel')}
              </Button>
              <Button
                variant="danger"
                size="sm"
                icon={XCircle}
                disabled={isSubmitting || !verifyRejectReason.trim()}
                onClick={handleDirectVerifyReject}
              >
                {isSubmitting ? tr('Memproses...', 'Processing...') : tr('Tolak & Minta Revisi Admin', 'Reject & Request Admin Revision')}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ── MODAL WORKFLOW & VERIFIKASI DOKUMEN BKK ── */}
      <BkkDetailWorkflowModal
        isOpen={Boolean(workflowModalItem)}
        onClose={() => setWorkflowModalItem(null)}
        bkkItem={workflowModalItem}
        initialTab={workflowModalTab}
        onOpenPrintModal={(item) => setPrintModalItem(item)}
        onBkkUpdated={() => fetchBkk()}
      />

      {/* ── MODAL CETAK & EKSPOR PDF CASH-OUT (BKK) ── */}
      <BkkPrintModal
        isOpen={Boolean(printModalItem)}
        onClose={() => setPrintModalItem(null)}
        bkkItem={printModalItem}
      />
    </div>
  );
}
