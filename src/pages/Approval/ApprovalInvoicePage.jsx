import { useState, useMemo, useEffect } from 'react';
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
  RotateCw,
  Info,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { useApp } from '../../context/AppContext';
import { formatCurrency, formatVolume, formatDate } from '../../utils/formatters';
import { Button, Badge, Card, Modal, Select } from '../../components/ui';
import InvoicePrintModal from '../../components/invoice/InvoicePrintModal';
import InvoiceDetailWorkflowModal from '../../components/invoice/InvoiceDetailWorkflowModal';

export default function ApprovalInvoicePage() {
  const navigate = useNavigate();
  const { isDark, language } = useApp();
  const tr = (id, en) => (language === 'en' ? en : id);
  const { currentUser, isSuperAdmin, roleLabel } = useAuth();
  const {
    invoiceList,
    fetchInvoices,
    approveInvoice,
    rejectInvoice,
    approveInvoiceVerification,
    rejectInvoiceVerification,
    rekapanList,
  } = useData();
  const { addToast } = useToast();

  // Navigation & Filter Tabs: 'pending' | 'verification' | 'revision' | 'approved' | 'paid' | 'rejected' | 'all'
  const [activeTab, setActiveTab] = useState('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [customerFilter, setCustomerFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('NEWEST'); // 'NEWEST' | 'VALUE_DESC' | 'VOLUME_DESC'

  // Batch Selection
  const [selectedIds, setSelectedIds] = useState(new Set());

  // Modals state for Stage 2 (Invoice Administrative Approval)
  const [approveConfirmData, setApproveConfirmData] = useState(null);
  const [rejectModalData, setRejectModalData] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');

  // Modals state for Stage 5 (Signed Physical Document Verification Approval / Rejection)
  const [verifyApproveModalData, setVerifyApproveModalData] = useState(null);
  const [verifyRejectModalData, setVerifyRejectModalData] = useState(null);
  const [verifyRejectReason, setVerifyRejectReason] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [workflowModalItem, setWorkflowModalItem] = useState(null);
  const [workflowModalTab, setWorkflowModalTab] = useState('summary');
  const [printModalItem, setPrintModalItem] = useState(null);
  const [batchApproveModalOpen, setBatchApproveModalOpen] = useState(false);

  useEffect(() => {
    if (fetchInvoices) {
      fetchInvoices();
    }
  }, [fetchInvoices]);

  // Safe list reference
  const safeInvoiceList = useMemo(() => {
    return Array.isArray(invoiceList) ? invoiceList : [];
  }, [invoiceList]);

  // Status helper functions
  const isPendingStatus = (inv) => {
    const s = String(inv?.status || '').toLowerCase().trim();
    const hasDoc = Boolean(inv?.hasSignedDocument || inv?.latestDocument || (Array.isArray(inv?.documents) && inv.documents.length > 0));
    return (s === 'pending_approval' || s === 'menunggu_approval' || s === 'pending') && hasDoc;
  };
  const isVerificationStatus = (inv) => {
    const s = String(inv?.status || '').toLowerCase().trim();
    return (
      s === 'pending_verification' ||
      s === 'menunggu_verifikasi' ||
      (s === 'approved' && inv?.latestDocument?.status === 'SUBMITTED')
    );
  };
  const isRevisionStatus = (inv) => {
    const s = String(inv?.status || '').toLowerCase().trim();
    return s === 'revision_required' || (inv?.latestDocument?.status === 'REJECTED' && s !== 'paid');
  };
  const isPaidStatus = (inv) => {
    const s = String(inv?.status || '').toLowerCase().trim();
    return s === 'paid' || String(inv?.statusBayar || '').toLowerCase().trim() === 'lunas';
  };
  const isApprovedStatus = (inv) => {
    const s = String(inv?.status || '').toLowerCase().trim();
    return s === 'approved' && !isPaidStatus(inv) && !isVerificationStatus(inv) && !isRevisionStatus(inv);
  };
  const isRejectedStatus = (inv) => {
    const s = String(inv?.status || '').toLowerCase().trim();
    return s === 'rejected' || s === 'ditolak';
  };

  // Distinct customers for filter dropdown
  const customerOptions = useMemo(() => {
    const set = new Set();
    safeInvoiceList.forEach((inv) => {
      const name = inv.customer || inv.perusahaan;
      if (name) set.add(name);
    });
    return Array.from(set).sort();
  }, [safeInvoiceList]);

  // Tab counts
  const counts = useMemo(() => {
    let pending = 0;
    let verification = 0;
    let revision = 0;
    let approved = 0;
    let paid = 0;
    let rejected = 0;

    safeInvoiceList.forEach((inv) => {
      if (isPendingStatus(inv)) pending++;
      else if (isVerificationStatus(inv)) verification++;
      else if (isRevisionStatus(inv)) revision++;
      else if (isPaidStatus(inv)) paid++;
      else if (isApprovedStatus(inv)) approved++;
      else if (isRejectedStatus(inv)) rejected++;
    });

    return {
      pending,
      verification,
      revision,
      approved,
      paid,
      rejected,
      all: safeInvoiceList.length,
    };
  }, [safeInvoiceList]);

  // Executive KPI Metrics
  const metrics = useMemo(() => {
    const pendingInvs = safeInvoiceList.filter(isPendingStatus);
    const verificationInvs = safeInvoiceList.filter(isVerificationStatus);

    const totalActionValue = [...pendingInvs, ...verificationInvs].reduce(
      (sum, item) => sum + (Number(item.amount) || 0),
      0
    );
    const totalVolume = [...pendingInvs, ...verificationInvs].reduce(
      (sum, item) => sum + (Number(item.volume) || 0),
      0
    );

    return {
      totalActionValue,
      totalVolume,
      pendingCount: pendingInvs.length,
      verificationCount: verificationInvs.length,
    };
  }, [safeInvoiceList]);

  // Filter & Sort
  const filteredInvoices = useMemo(() => {
    let list = safeInvoiceList.filter((inv) => {
      // Tab filter
      if (activeTab === 'pending' && !isPendingStatus(inv)) return false;
      if (activeTab === 'verification' && !isVerificationStatus(inv)) return false;
      if (activeTab === 'revision' && !isRevisionStatus(inv)) return false;
      if (activeTab === 'approved' && !isApprovedStatus(inv)) return false;
      if (activeTab === 'paid' && !isPaidStatus(inv)) return false;
      if (activeTab === 'rejected' && !isRejectedStatus(inv)) return false;

      // Customer filter
      if (customerFilter !== 'ALL') {
        const cName = inv.customer || inv.perusahaan;
        if (cName !== customerFilter) return false;
      }

      // Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const searchable = [
          inv.kodeTransaksi,
          inv.nomorInvoice,
          inv.nomorRO,
          inv.poNumber,
          inv.customer,
          inv.perusahaan,
          inv.material,
          inv.id,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!searchable.includes(q)) return false;
      }

      return true;
    });

    // Sorting
    list = [...list].sort((a, b) => {
      if (sortBy === 'VALUE_DESC') {
        return (Number(b.amount) || 0) - (Number(a.amount) || 0);
      }
      if (sortBy === 'VOLUME_DESC') {
        return (Number(b.volume) || 0) - (Number(a.volume) || 0);
      }
      // NEWEST
      const tA = new Date(a.timestamp || a.created_at || 0).getTime();
      const tB = new Date(b.timestamp || b.created_at || 0).getTime();
      return tB - tA;
    });

    return list;
  }, [safeInvoiceList, activeTab, customerFilter, searchQuery, sortBy]);

  // Batch toggle
  const toggleSelect = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filteredInvoices.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredInvoices.map((i) => i.id)));
    }
  };

  // Actions: Stage 2 Initial Approval
  const handleConfirmApprove = async () => {
    if (!approveConfirmData) return;
    setIsSubmitting(true);
    try {
      const res = await approveInvoice(
        approveConfirmData.id,
        `${currentUser?.name || 'David Rusiah'} (Direktur)`
      );
      if (res?.success) {
        setApproveConfirmData(null);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectModalData) return;
    if (!rejectionReason.trim()) {
      addToast(tr('Alasan penolakan invoice wajib diisi.', 'Invoice rejection reason is required.'), 'error');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await rejectInvoice(rejectModalData.id, rejectionReason.trim());
      if (res?.success) {
        setRejectModalData(null);
        setRejectionReason('');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Actions: Stage 5 Document Verification
  const handleConfirmVerifyApprove = async () => {
    if (!verifyApproveModalData) return;
    setIsSubmitting(true);
    try {
      const verifier = `${currentUser?.name || 'David Rusiah'} (Super Admin / Direktur)`;
      const res = await approveInvoiceVerification(verifyApproveModalData.id, { verifier });
      if (res?.success) {
        setVerifyApproveModalData(null);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmVerifyReject = async () => {
    if (!verifyRejectModalData) return;
    if (!verifyRejectReason.trim()) {
      addToast(tr('Alasan penolakan dokumen wajib diisi.', 'Document rejection reason is required.'), 'error');
      return;
    }
    setIsSubmitting(true);
    try {
      const verifier = `${currentUser?.name || 'David Rusiah'} (Super Admin / Direktur)`;
      const res = await rejectInvoiceVerification(
        verifyRejectModalData.id,
        { reason: verifyRejectReason.trim(), verifier }
      );
      if (res?.success) {
        setVerifyRejectModalData(null);
        setVerifyRejectReason('');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Batch approve action
  const handleBatchApprove = async () => {
    if (selectedIds.size === 0) return;
    setIsSubmitting(true);
    try {
      let successCount = 0;
      for (const id of selectedIds) {
        const item = safeInvoiceList.find((i) => i.id === id);
        if (isPendingStatus(item)) {
          const res = await approveInvoice(id, `${currentUser?.name || 'David Rusiah'} (Direktur)`);
          if (res?.success) successCount++;
        } else if (isVerificationStatus(item)) {
          const res = await approveInvoiceVerification(id, {
            verifier: `${currentUser?.name || 'David Rusiah'} (Super Admin / Direktur)`,
          });
          if (res?.success) successCount++;
        }
      }
      addToast(tr(`${successCount} Faktur Invoice berhasil disetujui sekaligus!`, `${successCount} Invoices approved at once!`), 'success');
      setSelectedIds(new Set());
      setBatchApproveModalOpen(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full space-y-5 sm:space-y-6 pb-6">
      {/* ── TOP HEADER ── */}
      <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b transition-colors ${
        isDark ? 'border-[#24282C]' : 'border-slate-200'
      }`}>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
            className={`w-9 h-9 flex items-center justify-center rounded-xl border transition-colors cursor-pointer shrink-0 ${
              isDark
                ? 'bg-[#14171A] border-[#24282E] text-neutral-300 hover:text-white hover:border-[#F4511E]/40'
                : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:border-[#F4511E]/40 shadow-2xs'
            }`}
            title={tr('Kembali', 'Back')}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className={`text-base sm:text-lg font-bold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                {tr('Persetujuan Faktur Invoice & Verifikasi Fisik', 'Invoice Approval & Physical Verification')}
              </h1>
              <Badge variant="primary" size="xs" className="font-mono">
                Super Admin
              </Badge>
            </div>
            <p className={`text-[11px] mt-0.5 ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
              {tr(
                'Portal otorisasi invoice dua tahap: Approval Cetak & Verifikasi Tanda Tangan Fisik Pelunasan',
                'Two-stage invoice authorization portal: Print Approval & Physical Signature Settlement Verification'
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <SubmenuSwitcher modulePath="/invoices" />
          {selectedIds.size > 0 && (
            <Button
              size="sm"
              variant="primary"
              icon={CheckCircle2}
              onClick={() => setBatchApproveModalOpen(true)}
              className="bg-emerald-600 hover:bg-emerald-500"
            >
              {tr(`Setujui Terpilih (${selectedIds.size})`, `Approve Selected (${selectedIds.size})`)}
            </Button>
          )}
        </div>
      </div>

      <Breadcrumbs className="mb-0" />

      {/* ── EXECUTIVE KPI METRICS ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#121417] border border-[#24282E] rounded-2xl p-4 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider block">
              {tr('Total Tagihan Menunggu', 'Total Pending Billing')}
            </span>
            <div className="text-lg font-bold font-mono text-white mt-1">
              {formatCurrency(metrics.totalActionValue)}
            </div>
            <span className="text-[10px] text-neutral-500 font-mono mt-0.5 block">
              {tr('Persetujuan & Verifikasi', 'Approval & Verification')}
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#F4511E]/10 border border-[#F4511E]/30 text-[#F4511E] flex items-center justify-center shrink-0">
            <DollarSign className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-[#121417] border border-[#24282E] rounded-2xl p-4 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider block">
              {tr('Volume Material Tagihan', 'Billed Material Volume')}
            </span>
            <div className="text-lg font-bold font-mono text-white mt-1">
              {metrics.totalVolume.toFixed(2)} m³
            </div>
            <span className="text-[10px] text-neutral-500 font-mono mt-0.5 block">
              {tr('Realisasi Pengiriman Terpenuhi', 'Fulfilled Delivery Realization')}
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-blue-500/10 border border-blue-500/30 text-blue-400 flex items-center justify-center shrink-0">
            <Truck className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-[#121417] border border-[#24282E] rounded-2xl p-4 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider block">
              {tr('Menunggu Approval Cetak', 'Pending Print Approval')}
            </span>
            <div className="text-lg font-bold font-mono text-amber-300 mt-1">
              {metrics.pendingCount} Invoice
            </div>
            <span className="text-[10px] text-neutral-500 font-mono mt-0.5 block">
              {tr('Tahap 2: Otorisasi Direksi', 'Stage 2: Director Authorization')}
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-[#121417] border border-[#24282E] rounded-2xl p-4 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider block">
              {tr('Menunggu Verifikasi Fisik', 'Pending Physical Verification')}
            </span>
            <div className="text-lg font-bold font-mono text-[#F4511E] mt-1">
              {metrics.verificationCount} {tr('Dokumen', 'Documents')}
            </div>
            <span className="text-[10px] text-neutral-500 font-mono mt-0.5 block">
              {tr('Tahap 5: Menuju LUNAS', 'Stage 5: Towards PAID')}
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#F4511E]/10 border border-[#F4511E]/30 text-[#F4511E] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* ── WORKFLOW TABS ── */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-[#24282C] text-xs font-mono">
        <button
          type="button"
          onClick={() => { setActiveTab('pending'); setSelectedIds(new Set()); }}
          className={`px-3.5 py-2 rounded-xl font-bold transition-all cursor-pointer flex items-center gap-2 shrink-0 ${
            activeTab === 'pending'
              ? 'bg-[#F4511E] text-white shadow-md shadow-[#F4511E]/20'
              : 'bg-[#14171A] text-neutral-400 hover:text-white border border-[#24282E]'
          }`}
        >
          <Lock className="w-3.5 h-3.5" />
          <span>{tr('Menunggu Approval', 'Pending Approval')} ({counts.pending})</span>
        </button>

        <button
          type="button"
          onClick={() => { setActiveTab('verification'); setSelectedIds(new Set()); }}
          className={`px-3.5 py-2 rounded-xl font-bold transition-all cursor-pointer flex items-center gap-2 shrink-0 ${
            activeTab === 'verification'
              ? 'bg-[#F4511E] text-white shadow-md shadow-[#F4511E]/20'
              : 'bg-[#14171A] text-neutral-400 hover:text-white border border-[#24282E]'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>{tr('Verifikasi Dokumen Fisik', 'Physical Doc Verification')} ({counts.verification})</span>
        </button>

        <button
          type="button"
          onClick={() => { setActiveTab('revision'); setSelectedIds(new Set()); }}
          className={`px-3.5 py-2 rounded-xl font-bold transition-all cursor-pointer flex items-center gap-2 shrink-0 ${
            activeTab === 'revision'
              ? 'bg-[#F4511E] text-white shadow-md shadow-[#F4511E]/20'
              : 'bg-[#14171A] text-neutral-400 hover:text-white border border-[#24282E]'
          }`}
        >
          <RotateCw className="w-3.5 h-3.5" />
          <span>{tr('Perlu Revisi TTD', 'Signature Revision Needed')} ({counts.revision})</span>
        </button>

        <button
          type="button"
          onClick={() => { setActiveTab('approved'); setSelectedIds(new Set()); }}
          className={`px-3.5 py-2 rounded-xl font-bold transition-all cursor-pointer flex items-center gap-2 shrink-0 ${
            activeTab === 'approved'
              ? 'bg-[#F4511E] text-white shadow-md shadow-[#F4511E]/20'
              : 'bg-[#14171A] text-neutral-400 hover:text-white border border-[#24282E]'
          }`}
        >
          <Printer className="w-3.5 h-3.5" />
          <span>{tr('Siap Cetak', 'Ready to Print')} ({counts.approved})</span>
        </button>

        <button
          type="button"
          onClick={() => { setActiveTab('paid'); setSelectedIds(new Set()); }}
          className={`px-3.5 py-2 rounded-xl font-bold transition-all cursor-pointer flex items-center gap-2 shrink-0 ${
            activeTab === 'paid'
              ? 'bg-[#F4511E] text-white shadow-md shadow-[#F4511E]/20'
              : 'bg-[#14171A] text-neutral-400 hover:text-white border border-[#24282E]'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>{tr('Lunas', 'Paid')} ({counts.paid})</span>
        </button>

        <button
          type="button"
          onClick={() => { setActiveTab('all'); setSelectedIds(new Set()); }}
          className={`px-3.5 py-2 rounded-xl font-bold transition-all cursor-pointer flex items-center gap-2 shrink-0 ${
            activeTab === 'all'
              ? 'bg-[#F4511E] text-white shadow-md shadow-[#F4511E]/20'
              : 'bg-[#14171A] text-neutral-400 hover:text-white border border-[#24282E]'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>{tr('Semua', 'All')} ({counts.all})</span>
        </button>
      </div>

      {/* ── TOOLBAR: SEARCH & FILTERS ── */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-[#121417] p-3 rounded-2xl border border-[#22262B]">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tr('Cari Invoice, Nomor RO, PO, Pelanggan, atau Material...', 'Search Invoice, RO No., PO, Customer, or Material...')}
              className="w-full bg-[#181B1E] border border-[#282C32] rounded-xl pl-9 pr-3 py-1.5 text-xs text-white placeholder-neutral-500 focus:outline-hidden focus:border-[#F4511E] font-mono"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="shrink-0 flex items-center gap-2 flex-wrap sm:flex-nowrap w-full md:w-auto">
            <Select
              value={customerFilter}
              onChange={(e) => setCustomerFilter(e.target.value)}
              size="sm"
              containerClassName="w-full sm:w-auto sm:min-w-[165px]"
              searchPlaceholder={tr('Cari pelanggan...', 'Search customer...')}
              className="rounded-xl font-mono"
            >
              <option value="ALL">{tr('Semua Pelanggan', 'All Customers')}</option>
              {customerOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>

            <Select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              size="sm"
              align="right"
              containerClassName="w-full sm:w-auto sm:min-w-[155px]"
              searchPlaceholder={tr('Cari urutan...', 'Search sort...')}
              className="rounded-xl font-mono"
            >
              <option value="NEWEST">{tr('Terbaru', 'Newest')}</option>
              <option value="VALUE_DESC">{tr('Nilai Tertinggi', 'Highest Value')}</option>
              <option value="VOLUME_DESC">{tr('Volume Terbesar', 'Largest Volume')}</option>
            </Select>
          </div>
        </div>

        {filteredInvoices.length > 0 && (
          <div className="flex items-center gap-2 text-xs font-mono text-neutral-400 self-end sm:self-auto">
            <button
              type="button"
              onClick={toggleSelectAll}
              className="px-2.5 py-1 rounded-lg bg-[#181B1E] border border-[#282C32] hover:text-white flex items-center gap-1.5 cursor-pointer"
            >
              {selectedIds.size === filteredInvoices.length ? (
                <CheckSquare className="w-3.5 h-3.5 text-[#F4511E]" />
              ) : (
                <Square className="w-3.5 h-3.5 text-neutral-500" />
              )}
              <span>{tr(`Pilih Semua (${filteredInvoices.length})`, `Select All (${filteredInvoices.length})`)}</span>
            </button>
          </div>
        )}
      </div>

      {/* ── CARD LIST ── */}
      {filteredInvoices.length === 0 ? (
        <div className="py-24 text-center border border-dashed border-[#262A30] rounded-2xl bg-[#101214] space-y-2">
          <Receipt className="w-10 h-10 text-neutral-600 mx-auto" />
          <div className="text-sm font-bold text-neutral-300 font-mono">
            {tr('Tidak ada faktur invoice yang memerlukan tindakan pada tab ini.', 'No invoices require action in this tab.')}
          </div>
          <p className="text-xs text-neutral-500 font-sans max-w-md mx-auto">
            {tr('Semua tagihan sudah diproses atau gunakan filter lain untuk melihat riwayat data.', 'All invoices have been processed or use another filter to view historical data.')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredInvoices.map((item) => {
            const isSelected = selectedIds.has(item.id);
            const isPending = isPendingStatus(item);
            const isVerification = isVerificationStatus(item);
            const isRevision = isRevisionStatus(item);
            const isApproved = isApprovedStatus(item);
            const isPaid = isPaidStatus(item);
            const isRejected = isRejectedStatus(item);

            const vol = Number(item.volume || 0).toFixed(2);
            const amt = formatCurrency(item.amount);
            const dpp = formatCurrency(item.dpp || item.subtotalJasa);
            const ppn = formatCurrency(item.ppnNominal || item.ppn);
            const pph = formatCurrency(item.pphNominal || item.pph);

            return (
              <div
                key={item.id}
                className={`bg-[#121417] border rounded-2xl p-4 transition-all flex flex-col justify-between select-none ${
                  isSelected
                    ? 'border-[#F4511E]/70 ring-1 ring-[#F4511E]/40 bg-[#161413]'
                    : 'border-[#22262B] hover:border-[#323842]'
                }`}
              >
                <div>
                  {/* Top Bar: Checkbox + Timestamp + Status Badge */}
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#202428]">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(item.id)}
                        className="cursor-pointer shrink-0"
                      />
                      <span className="text-[11px] font-mono text-neutral-400">
                        {item.tanggal || item.timestamp?.slice(0, 10) || '-'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {isPaid && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[9px] font-mono font-bold">
                          <CheckCircle2 className="w-2.5 h-2.5" />
                          {tr('LUNAS', 'PAID')}
                        </span>
                      )}
                      {isVerification && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F4511E]/20 text-orange-300 border border-[#F4511E]/40 text-[9px] font-mono font-bold">
                          <ShieldCheck className="w-2.5 h-2.5" />
                          {tr('VERIFIKASI FISIK', 'PHYSICAL VERIFICATION')}
                        </span>
                      )}
                      {isRevision && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 text-[9px] font-mono font-bold">
                          <RotateCw className="w-2.5 h-2.5" />
                          {tr('REVISI TTD', 'SIGNATURE REVISION')}
                        </span>
                      )}
                      {isApproved && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-500/20 text-blue-300 border border-blue-500/40 text-[9px] font-mono font-bold">
                          <Printer className="w-2.5 h-2.5" />
                          {tr('SIAP CETAK', 'READY TO PRINT')}
                        </span>
                      )}
                      {isRejected && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 text-[9px] font-mono font-bold">
                          {tr('DITOLAK', 'REJECTED')}
                        </span>
                      )}
                      {isPending && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[9px] font-mono font-bold">
                          <Lock className="w-2.5 h-2.5" />
                          {tr('MENUNGGU APPROVAL', 'PENDING APPROVAL')}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Main Grid: Left (Volume & Specs) - Right (Customer, Code, Amount) */}
                  <div className="flex items-start gap-4 py-3">
                    {/* Left Column: Volume & Material */}
                    <div className="w-28 sm:w-32 shrink-0 flex flex-col justify-start">
                      <div className="text-2xl font-black font-mono text-white tracking-tight leading-none">
                        {vol}
                      </div>
                      <div className="text-xs font-semibold font-mono text-neutral-300 mt-1">
                        {item.satuan === 'm3' ? 'm³' : item.satuan || 'm³'}
                      </div>
                      <div className="text-xs font-bold font-mono text-white uppercase tracking-wider mt-2 truncate" title={item.material}>
                        {item.material || 'SIRTU'}
                      </div>
                      <div className="text-[10px] text-neutral-400 font-mono uppercase mt-0.5 leading-tight">
                        {item.materialType || tr('CURAH', 'BULK')} | {tr('JASA', 'SERVICE')}
                      </div>
                    </div>

                    {/* Right Column: Key Invoice Info */}
                    <div className="flex-1 min-w-0">
                      {/* Prominent Amount */}
                      <div className="text-base sm:text-lg font-black font-mono text-white tracking-tight leading-tight">
                        {amt}
                      </div>

                      {/* Invoice Code */}
                      <div className="text-xs font-mono font-bold text-neutral-300 mt-1 truncate" title={item.kodeTransaksi || item.nomorInvoice}>
                        {item.kodeTransaksi || item.nomorInvoice || '-'}
                      </div>

                      {/* Customer Name */}
                      <div className="text-xs font-bold font-mono text-neutral-100 uppercase mt-0.5 truncate" title={item.customer || item.perusahaan}>
                        {item.customer || item.perusahaan || '-'}
                      </div>

                      {/* Order Ref & Taxes */}
                      <div className="text-[11px] font-mono text-neutral-400 mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                        <span>RO: {item.nomorRO || '-'}</span>
                        <span>PO: {item.poNumber || '-'}</span>
                      </div>

                      <div className="text-[10px] font-mono text-neutral-500 mt-1">
                        DPP: {dpp} &bull; PPN: +{ppn} &bull; PPh: -{pph}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Bottom Action Row */}
                <div className="border-t border-[#202428] pt-3 flex items-center justify-between gap-2 mt-1">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setWorkflowModalItem(item);
                        setWorkflowModalTab('summary');
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-[#16191D] hover:bg-[#20242A] border border-[#262A2F] text-neutral-300 hover:text-white text-xs font-mono flex items-center gap-1 cursor-pointer transition-colors"
                      title={tr('Lihat Detail & Berkas', 'View Details & Files')}
                    >
                      <Info className="w-3.5 h-3.5" />
                      <span>{tr('Detail', 'Details')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPrintModalItem(item)}
                      disabled={isPending}
                      className="px-2.5 py-1.5 rounded-xl bg-[#16191D] hover:bg-[#20242A] border border-[#262A2F] text-neutral-300 hover:text-white text-xs font-mono flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-40"
                      title={isPending ? tr('Harus disetujui dahulu sebelum cetak', 'Must be approved first before printing') : tr('Buka dialog cetak', 'Open print dialog')}
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>{tr('Cetak', 'Print')}</span>
                    </button>
                  </div>

                  {/* Primary Workflow Actions for Superadmin */}
                  <div className="flex items-center gap-1.5">
                    {isPending && (
                      <>
                        <button
                          type="button"
                          onClick={() => setRejectModalData(item)}
                          className="px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-bold font-mono transition-colors cursor-pointer"
                        >
                          {tr('Tolak', 'Reject')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setApproveConfirmData(item)}
                          className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold font-mono transition-colors cursor-pointer shadow-sm"
                        >
                          {tr('Setujui', 'Approve')}
                        </button>
                      </>
                    )}

                    {isVerification && (
                      <>
                        <button
                          type="button"
                          onClick={() => setVerifyRejectModalData(item)}
                          className="px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-bold font-mono transition-colors cursor-pointer"
                        >
                          {tr('Minta Revisi', 'Request Revision')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setVerifyApproveModalData(item)}
                          className="px-3.5 py-1.5 rounded-xl bg-[#F4511E] hover:bg-[#E04418] text-white text-xs font-bold font-mono transition-colors cursor-pointer shadow-sm"
                        >
                          {tr('Sahkan Lunas', 'Verify & Mark Paid')}
                        </button>
                      </>
                    )}

                    {isRevision && (
                      <button
                        type="button"
                        onClick={() => {
                          setWorkflowModalItem(item);
                          setWorkflowModalTab('document');
                        }}
                        className="px-3 py-1.5 rounded-xl bg-[#16191D] hover:bg-[#20242A] text-neutral-300 border border-[#262A2F] text-xs font-mono transition-colors cursor-pointer"
                      >
                        {tr('Lihat Revisi', 'View Revision')}
                      </button>
                    )}

                    {isApproved && (
                      <button
                        type="button"
                        onClick={() => {
                          setWorkflowModalItem(item);
                          setWorkflowModalTab('document');
                        }}
                        className="px-3 py-1.5 rounded-xl bg-[#16191D] hover:bg-[#20242A] text-blue-300 border border-blue-500/30 text-xs font-mono transition-colors cursor-pointer"
                      >
                        {item.hasSignedDocument ? tr('Lihat Berkas', 'View File') : tr('Unggah TTD', 'Upload Signed Doc')}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          MODALS & DIALOGS
         ══════════════════════════════════════════════════════════════════════ */}

      {/* Modal 1: Konfirmasi Setujui Invoice (Stage 2) */}
      <Modal
        isOpen={Boolean(approveConfirmData)}
        onClose={() => setApproveConfirmData(null)}
        title={tr('Otorisasi & Persetujuan Faktur Invoice', 'Invoice Authorization & Approval')}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div className="p-3 bg-[#121417] rounded-xl border border-[#22262B] space-y-1.5 text-xs font-mono">
            <div className="flex justify-between text-neutral-400">
              <span>{tr('Nomor Invoice:', 'Invoice Number:')}</span>
              <span className="font-bold text-white">{approveConfirmData?.kodeTransaksi || approveConfirmData?.nomorInvoice}</span>
            </div>
            <div className="flex justify-between text-neutral-400">
              <span>Customer:</span>
              <span className="font-bold text-white">{approveConfirmData?.customer || approveConfirmData?.perusahaan}</span>
            </div>
            <div className="flex justify-between text-neutral-400">
              <span>{tr('Total Tagihan:', 'Total Billed:')}</span>
              <span className="font-bold text-[#F4511E] text-sm">{formatCurrency(approveConfirmData?.amount)}</span>
            </div>
          </div>

          <p className="text-xs text-neutral-300 font-sans">
            {tr(
              'Dengan menyetujui faktur ini, status invoice akan resmi disahkan (APPROVED) dan Admin diperbolehkan untuk mencetak dokumen fisik untuk penandatanganan basah.',
              'By approving this invoice, the invoice status will be officially authorized (APPROVED) and Admin will be permitted to print the physical document for wet signature.'
            )}
          </p>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#24282E]">
            <Button size="sm" variant="ghost" onClick={() => setApproveConfirmData(null)}>
              {tr('Batal', 'Cancel')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              icon={CheckCircle2}
              onClick={handleConfirmApprove}
              disabled={isSubmitting}
              className="bg-emerald-600 hover:bg-emerald-500"
            >
              {tr('Setujui Invoice', 'Approve Invoice')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal 2: Tolak Invoice (Stage 2) */}
      <Modal
        isOpen={Boolean(rejectModalData)}
        onClose={() => { setRejectModalData(null); setRejectionReason(''); }}
        title={tr('Tolak Pengajuan Faktur Invoice', 'Reject Invoice Submission')}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div className="p-3 bg-[#121417] rounded-xl border border-[#22262B] text-xs font-mono space-y-1">
            <div className="font-bold text-white">{rejectModalData?.kodeTransaksi}</div>
            <div className="text-neutral-400">{rejectModalData?.customer || rejectModalData?.perusahaan}</div>
          </div>

          <div>
            <label className="text-xs font-bold text-white block mb-1.5 font-mono">
              {tr('Alasan Penolakan:', 'Rejection Reason:')}
            </label>
            <textarea
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder={tr('Jelaskan alasan penolakan invoice ini kepada Admin...', 'Explain the reason for rejecting this invoice to Admin...')}
              rows={3}
              className="w-full bg-[#121417] border border-[#282C32] rounded-xl p-2.5 text-xs text-white focus:outline-hidden focus:border-rose-500 font-sans"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#24282E]">
            <Button size="sm" variant="ghost" onClick={() => { setRejectModalData(null); setRejectionReason(''); }}>
              {tr('Batal', 'Cancel')}
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={handleConfirmReject}
              disabled={isSubmitting || !rejectionReason.trim()}
            >
              {tr('Tolak Invoice', 'Reject Invoice')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal 3: Verifikasi Dokumen Fisik & Sahkan LUNAS (Stage 5) */}
      <Modal
        isOpen={Boolean(verifyApproveModalData)}
        onClose={() => setVerifyApproveModalData(null)}
        title={tr('Verifikasi Dokumen Fisik & Pengesahan LUNAS', 'Physical Document Verification & PAID Settlement')}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div className="p-3 bg-[#121417] rounded-xl border border-[#22262B] space-y-1.5 text-xs font-mono">
            <div className="flex justify-between text-neutral-400">
              <span>Invoice:</span>
              <span className="font-bold text-white">{verifyApproveModalData?.kodeTransaksi}</span>
            </div>
            <div className="flex justify-between text-neutral-400">
              <span>Customer:</span>
              <span className="font-bold text-white">{verifyApproveModalData?.customer || verifyApproveModalData?.perusahaan}</span>
            </div>
            <div className="flex justify-between text-neutral-400">
              <span>{tr('Nominal Pelunasan:', 'Settlement Amount:')}</span>
              <span className="font-bold text-emerald-400 text-sm">{formatCurrency(verifyApproveModalData?.amount)}</span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-sans space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>{tr('Verifikasi Keabsahan Fisik Selesai', 'Physical Validity Verification Complete')}</span>
            </div>
            <p className="text-[11px] text-neutral-300">
              {tr('Dokumen fisik bertanda tangan dinyatakan valid. Status faktur akan secara permanen berubah menjadi ', 'The signed physical document is declared valid. Invoice status will permanently change to ')}
              <strong className="text-white">LUNAS (PAID)</strong>.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#24282E]">
            <Button size="sm" variant="ghost" onClick={() => setVerifyApproveModalData(null)}>
              {tr('Batal', 'Cancel')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              icon={CheckCircle2}
              onClick={handleConfirmVerifyApprove}
              disabled={isSubmitting}
              className="bg-emerald-600 hover:bg-emerald-500"
            >
              {tr('Sahkan Menjadi LUNAS', 'Confirm & Mark PAID')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal 4: Minta Revisi Dokumen Fisik (Stage 5) */}
      <Modal
        isOpen={Boolean(verifyRejectModalData)}
        onClose={() => { setVerifyRejectModalData(null); setVerifyRejectReason(''); }}
        title={tr('Minta Revisi Dokumen Bertanda Tangan', 'Request Signed Document Revision')}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div className="p-3 bg-[#121417] rounded-xl border border-[#22262B] text-xs font-mono space-y-1">
            <div className="font-bold text-white">{verifyRejectModalData?.kodeTransaksi}</div>
            <div className="text-neutral-400">{verifyRejectModalData?.customer || verifyRejectModalData?.perusahaan}</div>
          </div>

          <div>
            <label className="text-xs font-bold text-white block mb-1.5 font-mono">
              {tr('Alasan Penolakan / Permintaan Revisi:', 'Rejection / Revision Request Reason:')}
            </label>
            <textarea
              value={verifyRejectReason}
              onChange={(e) => setVerifyRejectReason(e.target.value)}
              placeholder={tr('Contoh: Tanda tangan stempel customer buram / kurang paraf...', 'Example: Customer stamp/signature is blurry / missing initials...')}
              rows={3}
              className="w-full bg-[#121417] border border-[#282C32] rounded-xl p-2.5 text-xs text-white focus:outline-hidden focus:border-rose-500 font-sans"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#24282E]">
            <Button size="sm" variant="ghost" onClick={() => { setVerifyRejectModalData(null); setVerifyRejectReason(''); }}>
              {tr('Batal', 'Cancel')}
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={handleConfirmVerifyReject}
              disabled={isSubmitting || !verifyRejectReason.trim()}
            >
              {tr('Minta Revisi ke Admin', 'Request Revision from Admin')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal 5: Batch Approve Confirmation */}
      <Modal
        isOpen={batchApproveModalOpen}
        onClose={() => setBatchApproveModalOpen(false)}
        title={tr('Persetujuan Massal (Batch Approval)', 'Bulk Approval (Batch Approval)')}
        maxWidth="max-w-md"
      >
        <div className="space-y-4 text-xs font-sans">
          <p className="text-neutral-300">
            {tr('Anda akan menyetujui sekaligus ', 'You are about to approve ')}
            <strong className="text-white font-mono">{selectedIds.size}</strong>
            {tr(
              ' invoice yang dipilih. Sistem akan secara otomatis menjalankan otorisasi sesuai status masing-masing transaksi (Approval administratif atau Verifikasi berkas fisik).',
              ' selected invoices. The system will automatically execute authorization according to each transaction status (Administrative approval or Physical document verification).'
            )}
          </p>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#24282E]">
            <Button size="sm" variant="ghost" onClick={() => setBatchApproveModalOpen(false)}>
              {tr('Batal', 'Cancel')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              icon={CheckCircle2}
              onClick={handleBatchApprove}
              disabled={isSubmitting}
              className="bg-emerald-600 hover:bg-emerald-500"
            >
              {tr('Eksekusi Setujui Semua', 'Approve All Selected')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal 6: Print Modal */}
      {printModalItem && (
        <InvoicePrintModal
          isOpen={Boolean(printModalItem)}
          onClose={() => setPrintModalItem(null)}
          invoiceItem={printModalItem}
        />
      )}

      {/* Modal 7: Detail Workflow Modal */}
      {workflowModalItem && (
        <InvoiceDetailWorkflowModal
          isOpen={Boolean(workflowModalItem)}
          onClose={() => setWorkflowModalItem(null)}
          invoiceItem={workflowModalItem}
          initialTab={workflowModalTab}
          onOpenPrintModal={(inv) => {
            const item = inv && inv.id ? inv : workflowModalItem;
            setWorkflowModalItem(null);
            setPrintModalItem(item);
          }}
          onInvoiceUpdated={fetchInvoices}
        />
      )}
    </div>
  );
}
