import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  FileText,
  CheckCircle2,
  Clock,
  Lock,
  ShieldCheck,
  AlertTriangle,
  Upload,
  Printer,
  Download,
  Eye,
  RotateCw,
  History,
  FileCheck,
  XCircle,
  ExternalLink,
  Info,
  Check,
  User,
  Trash2,
  Calendar,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { useApp } from '../../context/AppContext';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { openAuthenticatedDocument } from '../../utils/documentPreview';
import DocumentPreviewPanel from '../common/DocumentPreviewPanel';
import { Modal, Button, Badge } from '../../components/ui';

export default function BkkDetailWorkflowModal({
  isOpen,
  onClose,
  bkkItem: propBkkItem,
  onOpenPrintModal,
  onBkkUpdated,
  initialTab,
}) {
  const { isSuperAdmin, currentUser } = useAuth();
  const {
    bkkList,
    uploadBkkDocument,
    submitBkkDocumentForVerification,
    approveBkkVerification,
    rejectBkkVerification,
    fetchBkkDocuments,
    fetchBkkAuditTrail,
    deleteBkk,
  } = useData();
  const bkkItem = useMemo(() => {
    if (!propBkkItem) return null;
    return (Array.isArray(bkkList) ? bkkList.find((b) => b.id === propBkkItem.id) : null) || propBkkItem;
  }, [propBkkItem, bkkList]);
  const { addToast } = useToast();
  const { language } = useApp();
  const tr = (id, en) => (language === 'en' ? en : id);

  // Navigation tab state - defaults to financial details overview
  const [activeTab, setActiveTab] = useState('summary'); // 'summary' | 'document' | 'history' | 'audit'
  const [documents, setDocuments] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [loadingAudit, setLoadingAudit] = useState(false);

  // Upload Form State
  const [selectedFile, setSelectedFile] = useState(null);
  const [fileBase64, setFileBase64] = useState('');
  const [uploadNotes, setUploadNotes] = useState('');
  const [isUploading, setIsUploading] = useState(false);

  // Verification Decision State (Superadmin)
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [verificationRejectReason, setVerificationRejectReason] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [confirmVerifyModalOpen, setConfirmVerifyModalOpen] = useState(false);

  // Track the BKK ID to initialize modal state strictly ONCE per item opening
  const lastOpenedIdRef = useRef(null);

  // 1. Initialize modal state when opened for a new BKK record
  useEffect(() => {
    if (isOpen && bkkItem?.id) {
      if (lastOpenedIdRef.current !== bkkItem.id) {
        lastOpenedIdRef.current = bkkItem.id;
        const defaultTab = initialTab || (bkkItem?.status === 'pending_verification' ? 'document' : 'summary');
        setActiveTab(defaultTab);
        setSelectedFile(null);
        setFileBase64('');
        setUploadNotes('');
        setShowRejectBox(false);
        setVerificationRejectReason('');
        setConfirmVerifyModalOpen(false);
      }
    } else if (!isOpen) {
      lastOpenedIdRef.current = null;
      setConfirmVerifyModalOpen(false);
    }
  }, [isOpen, bkkItem?.id, initialTab]);

  // 2. Fetch documents and audit trail independently without resetting user navigation
  const loadData = useCallback(async () => {
    if (!bkkItem?.id) return;
    setLoadingDocs(true);
    setLoadingAudit(true);
    try {
      const [docs, logs] = await Promise.all([
        fetchBkkDocuments(bkkItem.id),
        fetchBkkAuditTrail(bkkItem.id),
      ]);
      setDocuments(Array.isArray(docs) ? docs : []);
      setAuditLogs(Array.isArray(logs) ? logs : []);
    } catch (err) {
      console.error('Error fetching BKK workflow details:', err);
    } finally {
      setLoadingDocs(false);
      setLoadingAudit(false);
    }
  }, [bkkItem?.id, fetchBkkDocuments, fetchBkkAuditTrail]);

  useEffect(() => {
    if (isOpen && bkkItem?.id) {
      loadData();
    }
  }, [isOpen, bkkItem?.id, loadData]);

  if (!isOpen || !bkkItem) return null;

  // Normalized Status
  const statusStr = String(bkkItem.status || '').toLowerCase();
  const isPaid =
    statusStr === 'paid' ||
    String(bkkItem.statusBayar || '').toLowerCase() === 'lunas';
  const isPendingVerification = statusStr === 'pending_verification';
  const isRevisionRequired = statusStr === 'revision_required';
  const isApproved = statusStr === 'approved' || isPaid;
  const isPendingApproval = statusStr === 'pending' || statusStr === 'pending_approval' || statusStr === 'menunggu_approval';
  const isRejected = statusStr === 'rejected' || statusStr === 'ditolak';
  const isWithdrawn = statusStr === 'ditarik';

  // Latest Document (ordered version DESC, id DESC)
  const latestDocument = documents.length > 0 ? documents[0] : (bkkItem.latestDocument || null);
  const hasSignedDoc = documents.length > 0 || Boolean(bkkItem.hasSignedDocument || bkkItem.latestDocument);

  // Once uploaded & submitted for approval (or no longer PENDING), uploading another file is disabled
  const isUploadLocked = hasSignedDoc || isApproved || isPaid || isPendingVerification || isRejected || isWithdrawn;
  const canUploadDocument = !loadingDocs && isPendingApproval && !isUploadLocked;

  // Stepper Current Step (1 - 4):
  // 1. Pembuatan -> 2. Cetak & TTD -> 3. Unggah Berkas -> 4. Approval & Lunas
  let currentStep = 1;
  if (isRejected) {
    currentStep = 1;
  } else if (isApproved || isPaid) {
    currentStep = 4;
  } else if (isPendingApproval && hasSignedDoc) {
    currentStep = 4;
  } else if (isPendingApproval) {
    currentStep = 2;
  }

  // Helper to attach auth token to document preview URLs
  const getDocumentFileUrl = (docId, hash = '') => {
    let token = '';
    try {
      const raw = sessionStorage.getItem('ptbas_auth_session_v1') || localStorage.getItem('ptbas_auth_session_v1');
      token = raw ? JSON.parse(raw)?.token || '' : '';
    } catch { }
    const qs = token ? `?token=${encodeURIComponent(token)}` : '';
    return `/api/bkk/documents/file/${docId}${qs}${hash}`;
  };

  // Helper to read file as Data URL Promise
  const readFileAsDataUrl = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = (err) => reject(err);
      reader.readAsDataURL(file);
    });
  };

  // Handle File Input Selection
  const handleFileChange = (e) => {
    if (!canUploadDocument) {
      addToast('Pengunggahan berkas dinonaktifkan karena berkas sudah diajukan untuk approval.', 'error');
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 25 * 1024 * 1024) {
      addToast(tr('Ukuran berkas melebihi batas 25MB.', 'File size exceeds 25MB limit.'), 'error');
      return;
    }

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    const isImage =
      ['image/png', 'image/jpeg', 'image/jpg'].includes(file.type) ||
      /\.(png|jpe?g)$/i.test(file.name);

    if (!isPdf && !isImage) {
      addToast(tr('Format berkas harus PDF, PNG, atau JPG.', 'File format must be PDF, PNG, or JPG.'), 'error');
      return;
    }

    setSelectedFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      setFileBase64(reader.result);
    };
    reader.readAsDataURL(file);
  };

  // Upload Document & optionally submit directly
  const handleUploadAndSubmit = async (autoSubmit = true) => {
    if (!canUploadDocument) {
      addToast('Pengunggahan berkas dinonaktifkan karena berkas sudah diajukan untuk approval.', 'error');
      return;
    }
    if (!selectedFile) {
      addToast(tr('Pilih berkas fisik bertanda tangan terlebih dahulu.', 'Please select a signed physical document first.'), 'error');
      return;
    }

    setIsUploading(true);
    try {
      // Ensure base64 string is ready even if reader hasn't completed
      let base64 = fileBase64;
      if (!base64 && selectedFile) {
        base64 = await readFileAsDataUrl(selectedFile);
        setFileBase64(base64);
      }

      if (!base64) {
        throw new Error(tr('Gagal membaca isi berkas dokumen.', 'Failed to read document file contents.'));
      }

      const fileType =
        selectedFile.type ||
        (selectedFile.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream');

      const uploadRes = await uploadBkkDocument(bkkItem.id, {
        fileBase64: base64,
        fileData: base64,
        fileName: selectedFile.name,
        originalName: selectedFile.name,
        fileType,
        fileSize: selectedFile.size,
        notes: uploadNotes.trim() || undefined,
      });

      if (!uploadRes?.success) {
        throw new Error(uploadRes?.message || tr('Gagal mengunggah dokumen.', 'Failed to upload document.'));
      }

<<<<<<< HEAD
      if (autoSubmit) {
        const submitRes = await submitBkkDocumentForVerification(
          bkkItem.id,
          uploadRes.data?.id || uploadRes.document?.id
        );
        if (submitRes?.success) {
          addToast(tr('Dokumen fisik berhasil diunggah & diajukan ke Superadmin!', 'Physical document uploaded & submitted to Superadmin!'), 'success');
        }
      } else {
        addToast(tr('Dokumen berhasil disimpan sebagai draf.', 'Document saved as draft.'), 'success');
      }
=======
      addToast('Dokumen fisik bertanda tangan berhasil diunggah & diajukan untuk Approval Super Admin!', 'success');
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d

      setSelectedFile(null);
      setFileBase64('');
      setUploadNotes('');
      await loadData();
      if (onBkkUpdated) onBkkUpdated();
    } catch (err) {
      addToast(err.message || tr('Terjadi kesalahan saat mengunggah dokumen.', 'An error occurred while uploading the document.'), 'error');
    } finally {
      setIsUploading(false);
    }
  };

  // Superadmin: Approve Document Verification (Stage 5-A -> Stage 6 LUNAS)
  const handleApproveVerification = async () => {
    setIsVerifying(true);
    try {
      const verifier = `${currentUser?.name || 'David Rusiah'} (Super Admin / Direktur)`;
      const res = await approveBkkVerification(bkkItem.id, { verifier });
      if (res?.success) {
        setConfirmVerifyModalOpen(false);
        addToast(tr('Verifikasi fisik disetujui! Status Bukti Kas Keluar resmi menjadi LUNAS.', 'Physical verification approved! Cash Out status is now officially PAID.'), 'success');
        await loadData();
        if (onBkkUpdated) onBkkUpdated();
      }
    } finally {
      setIsVerifying(false);
    }
  };

  // Superadmin: Reject Document Verification (Stage 5-B -> Stage 4 Revision)
  const handleRejectVerification = async () => {
    if (!verificationRejectReason.trim()) {
      addToast(tr('Alasan penolakan / revisi dokumen wajib diisi.', 'Rejection / document revision reason is required.'), 'error');
      return;
    }

    setIsVerifying(true);
    try {
      const verifier = `${currentUser?.name || 'David Rusiah'} (Super Admin / Direktur)`;
      const res = await rejectBkkVerification(
        bkkItem.id,
        { reason: verificationRejectReason.trim(), verifier }
      );
      if (res?.success) {
        addToast(tr('Dokumen fisik ditolak. Status Bukti Kas Keluar menjadi Perlu Revisi.', 'Physical document rejected. Cash Out status changed to Revision Required.'), 'info');
        setShowRejectBox(false);
        setVerificationRejectReason('');
        await loadData();
        if (onBkkUpdated) onBkkUpdated();
      }
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <>
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={tr('Alur Lengkap & Berkas Bukti Kas Keluar', 'Complete Workflow & Cash Out Files')}
      subtitle={`${bkkItem.kodeTransaksi || bkkItem.id} • ${bkkItem.nomorRO || '-'}`}
      maxWidth="max-w-4xl"
    >
      <div className="space-y-4">
        {/* ══════════════════════════════════════════════════════════════════════
            1. 6-STAGE WORKFLOW STEPPER (Refined with Primary Accent & Cohesive Neutrals)
           ══════════════════════════════════════════════════════════════════════ */}
        <div className="bg-[#14171A] border border-[#24282E] rounded-2xl p-4">
          <div className="text-[11px] font-mono text-neutral-400 mb-3 flex items-center justify-between">
            <span className="font-bold uppercase tracking-wider text-neutral-300">
              {tr('Alur Bisnis Bukti Kas Keluar PT BAS', 'PT BAS Cash Out Business Workflow')}
            </span>
            <span className="text-[#F4511E] font-bold">
<<<<<<< HEAD
              {isPaid
                ? tr('Tahap 6/6: LUNAS', 'Stage 6/6: PAID')
                : isPendingVerification
                ? tr('Tahap 5/6: Menunggu Verifikasi', 'Stage 5/6: Awaiting Verification')
                : isRevisionRequired
                ? tr('Tahap 4/6: Perlu Revisi TTD', 'Stage 4/6: Signature Revision Required')
                : isApproved
                ? documents.length > 0
                  ? tr('Tahap 4/6: Siap Diajukan', 'Stage 4/6: Ready to Submit')
                  : tr('Tahap 3/6: Cetak & TTD Fisik', 'Stage 3/6: Print & Physical Sign')
                : isRejected
                ? tr('Pengajuan Ditolak', 'Submission Rejected')
                : tr('Tahap 1/6: Menunggu Approval', 'Stage 1/6: Awaiting Approval')}
=======
              {isRejected
                ? 'Pengajuan Ditolak'
                : isApproved || isPaid
                  ? 'Tahap 4/4: Disetujui & LUNAS'
                  : hasSignedDoc
                    ? 'Tahap 4/4: Menunggu Approval Super Admin'
                    : 'Tahap 2-3/4: Cetak & Unggah Berkas TTD'}
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            {/* Step 1: Pembuatan */}
            <div className="p-2.5 rounded-xl border transition-all text-xs bg-[#181B1E] border-emerald-500/40 text-emerald-300">
              <div className="flex items-center gap-1.5 font-bold mb-1">
<<<<<<< HEAD
                <CheckCircle2 className={`w-3.5 h-3.5 ${currentStep > 1 ? 'text-emerald-400' : 'text-[#F4511E]'} shrink-0`} />
                <span>{tr('1. Pembuatan', '1. Creation')}</span>
=======
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>1. Pembuatan</span>
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
              </div>
              <p className="text-[10px] text-neutral-400 font-sans">
                {tr('Order selesai 100% dari Rekapan Jurnal', '100% completed order from Journal Recap')}
              </p>
            </div>

            {/* Step 2: Cetak & TTD */}
            <div
<<<<<<< HEAD
              className={`p-2.5 rounded-xl border transition-all text-xs ${
                isRejected
                  ? 'bg-rose-950/20 border-rose-500/40 text-rose-300'
                  : currentStep === 2
                  ? 'bg-[#F4511E]/10 border-[#F4511E]/60 text-white ring-1 ring-[#F4511E]/30'
                  : currentStep > 2
                  ? 'bg-[#181B1E] border-emerald-500/40 text-emerald-300'
                  : isPendingApproval
                  ? 'bg-[#F4511E]/10 border-[#F4511E]/50 text-white ring-1 ring-[#F4511E]/30'
                  : 'bg-[#181B1E] border-[#262A30] text-neutral-400'
              }`}
            >
              <div className="flex items-center gap-1.5 font-bold mb-1">
                {isRejected ? (
                  <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                ) : currentStep > 2 ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-[#F4511E] shrink-0" />
                )}
                <span>{tr('2. Approval', '2. Approval')}</span>
              </div>
              <p className="text-[10px] text-neutral-400 font-sans">
                {tr('Otorisasi administratif oleh Direksi', 'Administrative authorization by Directors')}
              </p>
            </div>

            {/* Step 3: Cetak Dokumen A4 */}
            <div
              className={`p-2.5 rounded-xl border transition-all text-xs ${
                currentStep === 3
                  ? 'bg-[#F4511E]/10 border-[#F4511E]/60 text-white ring-1 ring-[#F4511E]/30'
                  : currentStep > 3
=======
              className={`p-2.5 rounded-xl border transition-all text-xs ${currentStep === 2
                ? 'bg-[#F4511E]/10 border-[#F4511E]/60 text-white ring-1 ring-[#F4511E]/30'
                : currentStep > 2
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
                  ? 'bg-[#181B1E] border-emerald-500/40 text-emerald-300'
                  : 'bg-[#181B1E] border-[#262A30] text-neutral-400'
                }`}
            >
              <div className="flex items-center gap-1.5 font-bold mb-1">
                {currentStep > 2 ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <Printer className="w-3.5 h-3.5 text-[#F4511E] shrink-0" />
                )}
<<<<<<< HEAD
                <span>{tr('3. Cetak & TTD', '3. Print & Sign')}</span>
              </div>
              <p className="text-[10px] text-neutral-400 font-sans">
                {tr('Cetak fisik & kumpulkan 5 tanda tangan', 'Print physical copy & collect 5 signatures')}
=======
                <span>2. Cetak &amp; TTD</span>
              </div>
              <p className="text-[10px] text-neutral-400 font-sans">
                Cetak fisik &amp; kumpulkan tanda tangan
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
              </p>
            </div>

            {/* Step 3: Unggah Berkas */}
            <div
              className={`p-2.5 rounded-xl border transition-all text-xs ${currentStep === 2
                ? 'bg-[#F4511E]/10 border-[#F4511E]/50 text-white ring-1 ring-[#F4511E]/30'
                : hasSignedDoc || isApproved || isPaid
                  ? 'bg-[#181B1E] border-emerald-500/40 text-emerald-300'
                  : 'bg-[#181B1E] border-[#262A30] text-neutral-400'
                }`}
            >
              <div className="flex items-center gap-1.5 font-bold mb-1">
                {hasSignedDoc || isApproved || isPaid ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <Upload className="w-3.5 h-3.5 text-[#F4511E] shrink-0" />
                )}
<<<<<<< HEAD
                <span>{tr('4. Unggah', '4. Upload')}</span>
              </div>
              <p className="text-[10px] text-neutral-400 font-sans">
                {isRevisionRequired
                  ? tr('Revisi scan bertanda tangan', 'Revise signed scan')
                  : tr('Unggah berkas bertanda tangan', 'Upload signed document')}
=======
                <span>3. Unggah Berkas</span>
              </div>
              <p className="text-[10px] text-neutral-400 font-sans">
                Unggah scan bertanda tangan untuk ajukan approval
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
              </p>
            </div>

            {/* Step 4: Approval & Lunas */}
            <div
<<<<<<< HEAD
              className={`p-2.5 rounded-xl border transition-all text-xs ${
                currentStep === 5
                  ? 'bg-[#F4511E]/10 border-[#F4511E]/60 text-white ring-1 ring-[#F4511E]/30'
                  : currentStep > 5
                  ? 'bg-[#181B1E] border-emerald-500/40 text-emerald-300'
                  : 'bg-[#181B1E] border-[#262A30] text-neutral-400'
              }`}
            >
              <div className="flex items-center gap-1.5 font-bold mb-1">
                {currentStep > 5 ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5 text-[#F4511E] shrink-0" />
                )}
                <span>{tr('5. Verifikasi', '5. Verification')}</span>
              </div>
              <p className="text-[10px] text-neutral-400 font-sans">
                {tr('Super Admin audit keabsahan berkas', 'Super Admin audits document validity')}
              </p>
            </div>

            {/* Step 6: LUNAS */}
            <div
              className={`p-2.5 rounded-xl border transition-all text-xs ${
                isPaid
=======
              className={`p-2.5 rounded-xl border transition-all text-xs ${isRejected
                ? 'bg-rose-950/20 border-rose-500/40 text-rose-300'
                : isApproved || isPaid
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
                  ? 'bg-emerald-950/30 border-emerald-500/70 text-emerald-300 ring-1 ring-emerald-500/50'
                  : hasSignedDoc
                    ? 'bg-[#F4511E]/10 border-[#F4511E]/60 text-white ring-1 ring-[#F4511E]/30'
                    : 'bg-[#181B1E] border-[#262A30] text-neutral-400'
                }`}
            >
              <div className="flex items-center gap-1.5 font-bold mb-1">
                {isRejected ? (
                  <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                ) : isApproved || isPaid ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : hasSignedDoc ? (
                  <ShieldCheck className="w-3.5 h-3.5 text-[#F4511E] shrink-0" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                )}
<<<<<<< HEAD
                <span>{tr('6. Lunas', '6. Paid')}</span>
              </div>
              <p className="text-[10px] text-neutral-400 font-sans">
                {tr('Kas keluar resmi selesai & terkunci', 'Cash-out officially completed & locked')}
=======
                <span>4. Approval &amp; Lunas</span>
              </div>
              <p className="text-[10px] text-neutral-400 font-sans">
                Otorisasi Super Admin &amp; pelunasan kas keluar
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
              </p>
            </div>
          </div>
        </div>

        {/* ══════════════════════════════════════════════════════════════════════
            2. TABS NAVIGATION (Unified with Primary Brand Color #F4511E)
           ══════════════════════════════════════════════════════════════════════ */}
        <div className="flex items-center gap-2 border-b border-[#24282E] pb-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('summary')}
            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${activeTab === 'summary'
              ? 'bg-[#F4511E] text-white shadow-sm'
              : 'bg-[#181B1E] text-neutral-400 hover:text-white border border-[#262A30]'
              }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{tr('Rincian Finansial', 'Financial Details')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('document')}
            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap relative ${activeTab === 'document'
              ? 'bg-[#F4511E] text-white shadow-sm'
              : 'bg-[#181B1E] text-neutral-400 hover:text-white border border-[#262A30]'
              }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{tr('Dokumen Fisik Bertanda Tangan', 'Signed Physical Document')}</span>
            {documents.length > 0 && (
              <span className={`w-1.5 h-1.5 rounded-full inline-block ml-1 ${activeTab === 'document' ? 'bg-white' : 'bg-[#F4511E]'}`} />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${activeTab === 'history'
              ? 'bg-[#F4511E] text-white shadow-sm'
              : 'bg-[#181B1E] text-neutral-400 hover:text-white border border-[#262A30]'
              }`}
          >
            <FileCheck className="w-3.5 h-3.5" />
            <span>{tr('Riwayat Versi Dokumen', 'Document Version History')} ({documents.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${activeTab === 'audit'
              ? 'bg-[#F4511E] text-white shadow-sm'
              : 'bg-[#181B1E] text-neutral-400 hover:text-white border border-[#262A30]'
              }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>{tr('Jejak Audit', 'Audit Trail')} ({auditLogs.length})</span>
          </button>
        </div>

        {/* ══════════════════════════════════════════════════════════════════════
            TAB 1: RINCIAN FINANSIAL (FINANCIAL DETAILS)
           ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'summary' && (
          <div className="space-y-3 font-mono text-xs text-neutral-300">
            {/* Amount & Key Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-[#181B1E] p-3.5 rounded-xl border border-[#262A2F]">
              <div>
                <span className="text-neutral-500 block text-[10px] uppercase font-bold">
                  {tr('Volume Kirim', 'Delivery Volume')}
                </span>
                <span className="text-white font-black text-base">
                  {(Number(bkkItem.volume ?? bkkItem.kubikasi) || 0).toFixed(2)}{' '}
                  {bkkItem.satuan || 'm³'}
                </span>
              </div>
              <div>
                <span className="text-neutral-500 block text-[10px] uppercase font-bold">
                  {tr('Harga Satuan Beli', 'Purchase Unit Price')}
                </span>
                <span className="text-neutral-200 font-bold text-sm">
                  Rp {(Number(bkkItem.hargaSatuan) || 0).toLocaleString('id-ID')}
                </span>
              </div>
              <div className="col-span-2">
                <span className="text-neutral-500 block text-[10px] uppercase font-bold">
                  {tr('Total Nilai Kas Keluar', 'Total Cash-Out Value')}
                </span>
                <span className="text-[#F4511E] font-black text-lg sm:text-xl">
                  {formatCurrency(bkkItem.amount)}
                </span>
              </div>
            </div>

            {/* Rincian Kalkulasi per Jurnal & Item */}
            {Array.isArray(bkkItem.lines) && bkkItem.lines.length > 0 && (
              <div className="bg-[#181B1E] rounded-xl border border-[#262A2F] overflow-hidden">
                <div className="px-3.5 py-2 border-b border-[#262A2F] flex items-center justify-between">
                  <span className="text-[10px] text-neutral-400 uppercase font-bold tracking-wider">
                    {tr(`Rincian Kalkulasi Jurnal (${bkkItem.lines.length} Baris)`, `Journal Calculation Details (${bkkItem.lines.length} Rows)`)}
                  </span>
                  {Number(bkkItem.totalPotonganPph) > 0 && (
                    <span className="text-[10px] text-amber-400 font-semibold">
                      {tr('Potongan PPh:', 'PPh Deduction:')} -{formatCurrency(bkkItem.totalPotonganPph)}
                    </span>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[11px] font-mono">
                    <thead>
                      <tr className="bg-[#14171A] text-[10px] text-neutral-500 uppercase border-b border-[#262A2F]">
                        <th className="py-2 px-3">{tr('Tgl Jurnal', 'Journal Date')}</th>
                        <th className="py-2 px-3">{tr('Item / Layanan', 'Item / Service')}</th>
                        <th className="py-2 px-3 text-right">{tr('Volume', 'Volume')}</th>
                        <th className="py-2 px-3 text-right">{tr('Harga Beli', 'Purchase Price')}</th>
                        <th className="py-2 px-3 text-right">{tr('Subtotal', 'Subtotal')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#22262A]">
                      {bkkItem.lines.map((ln, idx) => (
                        <tr key={ln.id || idx} className="hover:bg-[#1E2226]/60">
                          <td className="py-2 px-3 text-neutral-300">{ln.tanggalJurnal}</td>
                          <td className="py-2 px-3 text-white font-semibold">
                            {ln.materialNama}
                            {ln.jenisPajak && ln.jenisPajak !== 'NONE' && (
                              <span className="ml-1.5 text-[9px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                {ln.jenisPajak}
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right text-neutral-300">
                            {Number(ln.volume || 0).toFixed(2)} m³
                          </td>
                          <td className="py-2 px-3 text-right text-neutral-300">
                            {formatCurrency(ln.hargaSatuan)}
                          </td>
                          <td className="py-2 px-3 text-right font-bold text-amber-400">
                            {formatCurrency(ln.jumlahBruto)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Entity Information (Supplier, Customer, Order & Transaction Details) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-[#181B1E] p-3.5 rounded-xl border border-[#262A2F] space-y-2">
                <span className="text-[10px] text-neutral-500 block uppercase font-bold tracking-wider">
                  {tr('Data Pemasok & Pembayaran', 'Supplier & Payment Details')}
                </span>
                <div>
                  <span className="text-[10px] text-neutral-400 block">{tr('Nama Pemasok (Perusahaan):', 'Supplier Name (Company):')}</span>
                  <span className="text-white font-bold text-sm">
                    {bkkItem.perusahaan || '-'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-neutral-400 block">{tr('Penerima / Atas Nama:', 'Recipient / Account Holder:')}</span>
                  <span className="text-neutral-200">
                    {bkkItem.penerima || bkkItem.rekeningAtasNama || '-'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-neutral-400 block">{tr('Rekening Bank Tujuan:', 'Destination Bank Account:')}</span>
                  <span className="text-white font-mono font-medium">
                    {bkkItem.rekeningTujuan || '-'}
                  </span>
                </div>
                {bkkItem.rekeningSumber && (
                  <div>
                    <span className="text-[10px] text-neutral-400 block">{tr('Rekening Sumber PT BAS:', 'PT BAS Source Account:')}</span>
                    <span className="text-emerald-400 font-mono text-[11px]">
                      {bkkItem.rekeningSumber}
                    </span>
                  </div>
                )}
              </div>

              <div className="bg-[#181B1E] p-3.5 rounded-xl border border-[#262A2F] space-y-2">
                <span className="text-[10px] text-neutral-500 block uppercase font-bold tracking-wider">
                  {tr('Data Pesanan & Pelanggan', 'Order & Customer Details')}
                </span>
                <div>
                  <span className="text-[10px] text-neutral-400 block">{tr('Pelanggan (Perusahaan):', 'Customer (Company):')}</span>
                  <span className="text-white font-bold">
                    {bkkItem.customer || '-'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-[10px] text-neutral-400 block">{tr('Kode Transaksi:', 'Transaction Code:')}</span>
                    <span className="text-neutral-200 font-bold font-mono">
                      {bkkItem.kodeTransaksi || bkkItem.id || '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-400 block">{tr('Nomor Pesanan:', 'Order Number:')}</span>
                    <span className="text-neutral-200 font-bold font-mono">
                      {bkkItem.nomorRO || '-'}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-[10px] text-neutral-400 block">{tr('Nomor PO:', 'PO Number:')}</span>
                    <span className="text-neutral-200 font-mono">{bkkItem.poNumber || '-'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-400 block">{tr('Periode:', 'Period:')}</span>
                    <span className="text-neutral-200 font-mono">
                      {bkkItem.periode || (bkkItem.tanggal ? bkkItem.tanggal.slice(0, 7) : '-')}
                    </span>
                  </div>
                </div>
                <div>
                  <span className="text-[10px] text-neutral-400 block">{tr('Material:', 'Material:')}</span>
                  <span className="text-neutral-300 font-bold uppercase">
                    {bkkItem.material || 'SIRTU'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-neutral-400 block">{tr('Jenis Layanan / Keterangan:', 'Service Type / Notes:')}</span>
                  <span className="text-neutral-300 text-[11px] block">
                    {bkkItem.jenis || 'CURAH | JASA ANGKUT + MATERIAL'}
                    {bkkItem.subDetail && bkkItem.subDetail !== '-' && ` • ${bkkItem.subDetail}`}
                  </span>
                </div>
              </div>
            </div>

            {/* Lifecycle & Status Audit */}
            <div className="bg-[#181B1E] p-3.5 rounded-xl border border-[#262A2F] space-y-2">
              <div className="flex items-center justify-between border-b border-[#262A2F] pb-2">
                <span className="text-[10px] text-neutral-500 block uppercase font-bold tracking-wider">
                  {tr('Status & Otorisasi', 'Status & Authorization')}
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${isPaid
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : isPendingVerification
                      ? 'bg-[#F4511E]/20 text-[#F4511E] border border-[#F4511E]/40'
                      : isRevisionRequired
                        ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                        : isApproved
                          ? 'bg-blue-500/20 text-blue-300 border border-blue-500/40'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    }`}
                >
                  {isPaid
                    ? tr('LUNAS (TERVERIFIKASI SAH)', 'PAID (OFFICIALLY VERIFIED)')
                    : isPendingVerification
<<<<<<< HEAD
                    ? tr('MENUNGGU VERIFIKASI SUPERADMIN', 'AWAITING SUPERADMIN VERIFICATION')
                    : isRevisionRequired
                    ? tr('PERLU REVISI DOKUMEN TTD', 'SIGNATURE REVISION REQUIRED')
                    : isApproved
                    ? tr('DISETUJUI (SIAP CETAK & TTD)', 'APPROVED (READY TO PRINT & SIGN)')
                    : tr('MENUNGGU APPROVAL', 'AWAITING APPROVAL')}
=======
                      ? 'MENUNGGU VERIFIKASI SUPERADMIN'
                      : isRevisionRequired
                        ? 'PERLU REVISI DOKUMEN TTD'
                        : isApproved
                          ? 'DISETUJUI (SIAP CETAK & TTD)'
                          : 'MENUNGGU APPROVAL'}
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <div>
                  <span className="text-[10px] text-neutral-500 block">{tr('Dibuat Oleh:', 'Created By:')}</span>
                  <span className="text-neutral-300 font-medium">
                    {bkkItem.createdBy || 'Admin'}
                  </span>
                  <span className="text-[10px] text-neutral-500 block">
                    {bkkItem.timestamp || bkkItem.tanggal || '-'}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-neutral-500 block">{tr('Disetujui Oleh:', 'Approved By:')}</span>
                  <span className="text-neutral-300 font-medium">
                    {bkkItem.approvedBy || '-'}
                  </span>
                  {bkkItem.approvedAt && (
                    <span className="text-[10px] text-neutral-500 block">
                      {formatDate(bkkItem.approvedAt)}
                    </span>
                  )}
                </div>

                <div>
                  <span className="text-[10px] text-neutral-500 block">{tr('Diverifikasi Oleh:', 'Verified By:')}</span>
                  <span className="text-emerald-400 font-medium">
                    {latestDocument?.verifiedBy || (isPaid ? 'Super Admin' : '-')}
                  </span>
                  {latestDocument?.verifiedAt && (
                    <span className="text-[10px] text-neutral-500 block">
                      {formatDate(latestDocument.verifiedAt)}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Uploaded Document Preview in Summary Detail View */}
            {latestDocument && (
              <div className="bg-[#181B1E] p-3.5 rounded-xl border border-[#262A2F] space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap border-b border-[#262A2F] pb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileCheck className="w-4 h-4 text-[#F4511E] shrink-0" />
                    <div className="min-w-0">
                      <span className="text-[10px] text-neutral-400 uppercase font-bold tracking-wider block">
                        Pratinjau Berkas Fisik Bertanda Tangan (v{latestDocument.version})
                      </span>
                      <span className="text-xs text-white font-bold truncate block">
                        {latestDocument.originalName || latestDocument.fileName}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveTab('document')}
                      className="px-2.5 py-1 rounded-lg bg-[#202428] hover:bg-neutral-700 text-neutral-200 text-[11px] font-mono cursor-pointer transition-colors"
                    >
                      Tab Dokumen
                    </button>
                    <button
                      type="button"
                      onClick={() => openAuthenticatedDocument(latestDocument, 'bkk')}
                      className="px-2.5 py-1 rounded-lg bg-[#F4511E]/20 hover:bg-[#F4511E]/30 text-orange-200 border border-[#F4511E]/40 text-[11px] font-mono inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Buka</span>
                    </button>
                  </div>
                </div>
                <DocumentPreviewPanel
                  doc={latestDocument}
                  moduleType="bkk"
                  heightClass="h-[340px]"
                  maxImageHeightClass="max-h-[320px]"
                />
              </div>
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════
            TAB 2: DOKUMEN FISIK BERTANDA TANGAN
           ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'document' && (
          <div className="space-y-4">
            {/* Notice Banners */}
            {isPendingApproval && !hasSignedDoc && (
              <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-500/40 text-amber-300 text-xs flex items-start gap-3">
                <Printer className="w-5 h-5 shrink-0 text-amber-400 mt-0.5" />
                <div className="space-y-1">
<<<<<<< HEAD
                  <div className="font-bold">{tr('Bukti Kas Keluar Belum Disetujui Super Admin', 'Cash Out Not Yet Approved by Super Admin')}</div>
                  <p className="text-neutral-300">
                    {tr(
                      'Sesuai alur resmi PT BAS, dokumen kas keluar fisik baru dapat dicetak dan ditandatangani setelah Bukti Kas Keluar disetujui secara administratif oleh Super Admin.',
                      'Per official PT BAS workflow, the physical cash-out document can only be printed and signed after Cash Out is administratively approved by Super Admin.'
                    )}
=======
                  <div className="font-bold">Siap Cetak &amp; Unggah Berkas Bertanda Tangan</div>
                  <p className="text-neutral-300">
                    Silakan cetak dokumen Cash-Out ini, kumpulkan tanda tangan fisik, lalu unggah di
                    bawah ini untuk mengajukan Approval ke Super Admin.
                  </p>
                </div>
              </div>
            )}

            {isPendingApproval && hasSignedDoc && (
              <div className="p-3.5 rounded-xl bg-blue-950/30 border border-blue-500/40 text-blue-300 text-xs flex items-start gap-3">
                <Clock className="w-5 h-5 shrink-0 text-blue-400 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-bold">Menunggu Approval &amp; Pelunasan Super Admin</div>
                  <p className="text-neutral-300">
                    Berkas fisik bertanda tangan telah diunggah dan masuk ke antrean Approval Super
                    Admin.
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
                  </p>
                </div>
              </div>
            )}

            {isRevisionRequired && (
              <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/50 text-rose-300 text-xs flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 shrink-0 text-rose-400 mt-0.5" />
                <div className="space-y-1 flex-1">
                  <div className="font-bold text-sm">{tr('Dokumen Memerlukan Revisi Tanda Tangan', 'Document Requires Signature Revision')}</div>
                  <div className="bg-[#14171A] p-2.5 rounded-lg border border-rose-500/30 mt-1">
                    <span className="text-[10px] uppercase font-mono text-rose-400 block font-bold">
                      {tr('Catatan Penolakan Super Admin:', 'Super Admin Rejection Notes:')}
                    </span>
                    <p className="text-white font-medium mt-0.5">
                      {latestDocument?.rejectionReason || tr('Tanda tangan belum lengkap atau tidak jelas.', 'Signatures are incomplete or unclear.')}
                    </p>
                  </div>
                  <p className="text-neutral-300 text-[11px] pt-1">
                    {tr(
                      'Silakan pastikan 5 tanda tangan fisik lengkap (PEMBUKUAN, MENGETAHUI, MENYETUJUI, KASIR, PENERIMA), lalu unggah berkas fisik perbaikan di bawah ini.',
                      'Please ensure all 5 physical signatures are complete (ACCOUNTING, ACKNOWLEDGED, APPROVED, CASHIER, RECIPIENT), then upload the revised physical file below.'
                    )}
                  </p>
                </div>
              </div>
            )}

            {isPendingVerification && (
              <div className="p-3.5 rounded-xl bg-neutral-900 border border-[#2D3339] text-neutral-300 text-xs flex items-start gap-3">
                <Clock className="w-5 h-5 shrink-0 text-[#F4511E] mt-0.5" />
                <div className="space-y-1">
                  <div className="font-bold text-white">{tr('Dokumen Sedang Ditinjau Super Admin', 'Document Under Super Admin Review')}</div>
                  <p className="text-neutral-400">
                    {tr(
                      'Berkas telah diajukan dan terkunci. Menunggu verifikasi keabsahan 5 tanda tangan fisik oleh Super Admin untuk finalisasi pelunasan kas keluar.',
                      'File has been submitted and locked. Awaiting validity verification of the 5 physical signatures by Super Admin to finalize cash-out settlement.'
                    )}
                  </p>
                </div>
              </div>
            )}

            {isPaid && (
              <div className="p-3.5 rounded-xl bg-emerald-950/30 border border-emerald-500/40 text-emerald-300 text-xs flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-400 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-bold">{tr('Dokumen Fisik Telah Diverifikasi Sah & Selesai', 'Physical Document Verified & Completed')}</div>
                  <p className="text-neutral-300">
                    {language === 'en' ? (
                      <>
                        Super Admin has verified all physical signatures. Cash Out status is officially{' '}
                        <strong className="text-emerald-400 font-bold">PAID</strong> and all transaction details are permanently locked.
                      </>
                    ) : (
                      <>
                        Super Admin telah memverifikasi seluruh tanda tangan fisik. Status Bukti Kas Keluar resmi{' '}
                        <strong className="text-emerald-400 font-bold">LUNAS</strong> dan seluruh rincian
                        transaksi terkunci permanen.
                      </>
                    )}
                  </p>
                </div>
              </div>
            )}

            {/* Upload Box (Only when PENDING and no signed document has been uploaded yet) */}
            {canUploadDocument && (
              <div className="bg-[#181B1E] border border-[#262A30] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                    {isRevisionRequired
                      ? tr('Unggah Berkas Revisi (Versi Baru)', 'Upload Revised File (New Version)')
                      : tr('Unggah Berkas Fisik Bertanda Tangan', 'Upload Signed Physical Document')}
                  </span>
                  <span className="text-[10px] text-neutral-400 font-mono">
                    {tr('Format: PDF, PNG, JPG (Maks 25MB)', 'Format: PDF, PNG, JPG (Max 25MB)')}
                  </span>
                </div>

                {/* Dropzone / File Picker */}
                <div className="border-2 border-dashed border-[#343A44] hover:border-[#F4511E]/70 rounded-xl p-5 text-center transition-colors">
                  <input
                    type="file"
                    id="bkk-file-upload"
                    accept=".pdf,.png,.jpg,.jpeg"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <label
                    htmlFor="bkk-file-upload"
                    className="cursor-pointer flex flex-col items-center justify-center space-y-2"
                  >
                    <div className="w-10 h-10 rounded-full bg-[#202428] text-neutral-300 flex items-center justify-center">
                      <Upload className="w-5 h-5 text-[#F4511E]" />
                    </div>
                    {selectedFile ? (
                      <div>
                        <div className="text-xs font-bold text-emerald-400 font-mono">
                          {selectedFile.name}
                        </div>
                        <div className="text-[10px] text-neutral-400">
                          {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB • {tr('Klik untuk ganti berkas', 'Click to change file')}
                        </div>
                      </div>
                    ) : (
                      <div>
                        <span className="text-xs font-semibold text-white">
                          {tr('Pilih berkas scan / foto dokumen fisik', 'Select scanned / photographed physical document')}
                        </span>
                        <p className="text-[10px] text-neutral-500 mt-0.5">
                          {tr('Klik untuk menelusuri dari komputer Anda', 'Click to browse from your computer')}
                        </p>
                      </div>
                    )}
                  </label>
                </div>

                {/* Notes Input */}
                <div>
                  <label className="text-[11px] font-mono text-neutral-400 block mb-1">
                    {tr('Catatan Unggahan (Opsional):', 'Upload Notes (Optional):')}
                  </label>
                  <input
                    type="text"
                    value={uploadNotes}
                    onChange={(e) => setUploadNotes(e.target.value)}
                    placeholder={tr(
                      'Contoh: Dokumen lengkap telah ditandatangani 5 pihak di kantor Gresik...',
                      'Example: Complete document signed by all 5 parties at Gresik office...'
                    )}
                    className="w-full bg-[#14171A] border border-[#282D34] rounded-lg px-3 py-2 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-[#F4511E]"
                  />
                </div>

                {/* Action Submit Button */}
                <div className="flex items-center justify-end gap-2 pt-2">
                  <Button
                    size="sm"
                    variant="primary"
                    icon={Upload}
                    disabled={!selectedFile || isUploading}
                    onClick={() => handleUploadAndSubmit(true)}
                    className="bg-[#F4511E] hover:bg-[#E04418] text-white font-bold"
                  >
<<<<<<< HEAD
                    {isUploading
                      ? tr('Mengunggah & Mengajukan...', 'Uploading & Submitting...')
                      : tr('Unggah & Ajukan Verifikasi ke Super Admin', 'Upload & Submit Verification to Super Admin')}
=======
                    {isUploading ? 'Mengunggah...' : 'Unggah & Ajukan Approval'}
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
                  </Button>
                </div>
              </div>
            )}

            {/* Locked Upload Notice once document has been uploaded and submitted for approval */}
            {hasSignedDoc && !canUploadDocument && (
              <div
                data-testid="bkk-upload-disabled"
                className="bg-[#14171A] border border-[#262A30] rounded-xl p-3.5 flex items-center justify-between gap-3 opacity-85"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#1C2026] border border-[#2B3038] flex items-center justify-center shrink-0">
                    <Lock className="w-4 h-4 text-neutral-400" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-neutral-200 font-mono">
                      Unggah Berkas Dinonaktifkan
                    </div>
                    <p className="text-[11px] text-neutral-400">
                      Dokumen fisik bertanda tangan telah diunggah dan diajukan untuk approval. Admin tidak dapat mengunggah berkas lain.
                    </p>
                  </div>
                </div>
                <Button
                  size="xs"
                  variant="outline"
                  icon={Lock}
                  disabled
                  className="shrink-0 opacity-60 cursor-not-allowed"
                >
                  Terkunci
                </Button>
              </div>
            )}

            {/* Currently Submitted / Verified Document Display */}
            {latestDocument && (
              <div className="bg-[#181B1E] border border-[#262A30] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-[#24282E] pb-2">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#F4511E]" />
                    <span className="text-xs font-mono font-bold text-white">
                      {tr(`Berkas Aktif: Versi ${latestDocument.version} (${latestDocument.originalName})`, `Active File: Version ${latestDocument.version} (${latestDocument.originalName})`)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${latestDocument.status === 'VERIFIED'
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : latestDocument.status === 'REJECTED'
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                          : 'bg-[#F4511E]/20 text-[#F4511E] border border-[#F4511E]/40'
                        }`}
                    >
                      {latestDocument.status === 'VERIFIED'
                        ? tr('TERVERIFIKASI SAH', 'VERIFIED')
                        : latestDocument.status === 'REJECTED'
<<<<<<< HEAD
                        ? tr('DITOLAK / REVISI', 'REJECTED / REVISION')
                        : tr('MENUNGGU VERIFIKASI', 'AWAITING VERIFICATION')}
                    </span>
                    <a
                      href={`/api/bkk/documents/file/${latestDocument.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-lg bg-[#202428] hover:bg-neutral-700 text-neutral-300 hover:text-white transition-colors"
                      title={tr('Buka di tab baru', 'Open in new tab')}
=======
                          ? 'DITOLAK / REVISI'
                          : 'MENUNGGU VERIFIKASI'}
                    </span>
                    <button
                      type="button"
                      onClick={() => openAuthenticatedDocument(latestDocument, 'bkk')}
                      className="p-1.5 rounded-lg bg-[#202428] hover:bg-neutral-700 text-neutral-300 hover:text-white transition-colors cursor-pointer"
                      title="Buka di tab baru"
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono text-neutral-400">
                  <div>
                    <span className="block text-[9px] uppercase text-neutral-500">{tr('Ukuran:', 'Size:')}</span>
                    <span className="text-neutral-200">
                      {(latestDocument.fileSize / (1024 * 1024)).toFixed(2)} MB
                    </span>
                  </div>
                  <div>
                    <span className="block text-[9px] uppercase text-neutral-500">{tr('Tipe Berkas:', 'File Type:')}</span>
                    <span className="text-neutral-200">{latestDocument.fileType || 'PDF/Image'}</span>
                  </div>
                  <div>
                    <span className="block text-[9px] uppercase text-neutral-500">{tr('Diunggah Oleh:', 'Uploaded By:')}</span>
                    <span className="text-neutral-200">{latestDocument.uploadedBy}</span>
                  </div>
                  <div>
                    <span className="block text-[9px] uppercase text-neutral-500">{tr('Waktu Unggah:', 'Uploaded At:')}</span>
                    <span className="text-neutral-200">{formatDate(latestDocument.uploadedAt)}</span>
                  </div>
                </div>

                {latestDocument.notes && (
                  <div className="p-2 rounded bg-[#14171A] border border-[#24282E] text-xs text-neutral-300">
                    <span className="text-[10px] text-neutral-500 uppercase font-mono block">{tr('Catatan Pengunggah:', 'Uploader Notes:')}</span>
                    {latestDocument.notes}
                  </div>
                )}

                {/* Embedded Viewer (PDF / Image) */}
<<<<<<< HEAD
                <div className="border border-[#2A2E35] rounded-xl overflow-hidden bg-[#111315] min-h-[360px] max-h-[500px] flex items-center justify-center">
                  {latestDocument.fileType?.includes('pdf') || latestDocument.originalName?.toLowerCase().endsWith('.pdf') ? (
                    <iframe
                      src={`/api/bkk/documents/file/${latestDocument.id}#toolbar=0`}
                      title={tr('Preview Dokumen Bertanda Tangan', 'Signed Document Preview')}
                      className="w-full h-[450px] border-0"
                    />
                  ) : (
                    <div className="p-3 text-center">
                      <img
                        src={`/api/bkk/documents/file/${latestDocument.id}`}
                        alt={tr('Preview Dokumen Bertanda Tangan', 'Signed Document Preview')}
                        className="max-h-[420px] max-w-full mx-auto object-contain rounded-lg"
                      />
                    </div>
                  )}
                </div>
=======
                <DocumentPreviewPanel
                  doc={latestDocument}
                  moduleType="bkk"
                  heightClass="h-[450px]"
                  maxImageHeightClass="max-h-[420px]"
                />
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d

                {/* ── SUPERADMIN VERIFICATION DECISION PANEL (Inline, No Nested Modal) ── */}
                {isSuperAdmin && isPendingVerification && (
                  <div className="p-4 rounded-xl bg-[#14171A] border border-[#F4511E]/40 space-y-3 mt-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="w-5 h-5 text-[#F4511E]" />
                        <div>
                          <h4 className="text-xs font-bold text-white font-mono uppercase">
                            {tr('Panel Otorisasi Direksi (Super Admin)', 'Directors Authorization Panel (Super Admin)')}
                          </h4>
                          <p className="text-[11px] text-neutral-400">
                            {tr('Periksa kelengkapan 5 tanda tangan fisik pada dokumen di atas.', 'Verify completeness of the 5 physical signatures on the document above.')}
                          </p>
                        </div>
                      </div>
                    </div>

                    {showRejectBox ? (
                      <div className="p-3 bg-[#181B1E] border border-rose-500/40 rounded-xl space-y-2.5">
                        <label className="text-xs font-bold text-rose-300 block">
                          {tr('Alasan Penolakan / Permintaan Revisi Dokumen:', 'Rejection / Document Revision Reason:')}
                        </label>
                        <textarea
                          rows={2}
                          value={verificationRejectReason}
                          onChange={(e) => setVerificationRejectReason(e.target.value)}
                          placeholder={tr(
                            'Contoh: Tanda tangan Kasir dan Penerima belum ada, stempel basah belum terbaca jelas...',
                            'Example: Cashier and Recipient signatures are missing, wet stamp is not legible...'
                          )}
                          className="w-full bg-[#14171A] border border-[#282D34] rounded-lg p-2.5 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-rose-500"
                        />
                        <div className="flex justify-end gap-2">
                          <Button size="xs" variant="ghost" onClick={() => setShowRejectBox(false)}>
                            {tr('Batal', 'Cancel')}
                          </Button>
                          <Button
                            size="xs"
                            variant="danger"
                            icon={XCircle}
                            disabled={isVerifying || !verificationRejectReason.trim()}
                            onClick={handleRejectVerification}
                          >
                            {isVerifying
                              ? tr('Memproses...', 'Processing...')
                              : tr('Kirim Penolakan & Minta Revisi', 'Send Rejection & Request Revision')}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#262A30]">
                        <Button
                          size="sm"
                          variant="danger"
                          icon={XCircle}
                          disabled={isVerifying}
                          onClick={() => setShowRejectBox(true)}
                        >
                          {tr('Tolak / Minta Revisi', 'Reject / Request Revision')}
                        </Button>
                        <Button
                          size="sm"
                          variant="primary"
                          icon={CheckCircle2}
                          disabled={isVerifying}
                          onClick={() => setConfirmVerifyModalOpen(true)}
                          className="bg-[#F4511E] hover:bg-[#E04418] text-white font-bold"
                        >
                          {isVerifying
                            ? tr('Memproses...', 'Processing...')
                            : tr('Setujui Verifikasi & Tandai LUNAS', 'Approve Verification & Mark PAID')}
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════
            TAB 3: RIWAYAT VERSI DOKUMEN
           ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'history' && (
          <div className="space-y-3 font-mono text-xs">
            {loadingDocs ? (
              <div className="p-8 text-center text-neutral-500">{tr('Memuat riwayat berkas...', 'Loading file history...')}</div>
            ) : documents.length === 0 ? (
              <div className="p-8 text-center bg-[#14171A] border border-[#24282E] rounded-xl text-neutral-400 space-y-2">
                <FileText className="w-8 h-8 mx-auto text-neutral-500" />
                <p>{tr('Belum ada berkas fisik yang diunggah untuk Bukti Kas Keluar ini.', 'No physical files uploaded for this Cash Out yet.')}</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="p-3.5 rounded-xl bg-[#181B1E] border border-[#262A30] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-neutral-800 text-white font-bold text-[10px]">
                          {tr('Versi', 'Version')} {doc.version}
                        </span>
                        <span className="font-bold text-white text-xs">{doc.originalName}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${doc.status === 'VERIFIED'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : doc.status === 'REJECTED'
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-[#F4511E]/20 text-[#F4511E]'
                            }`}
                        >
                          {doc.status}
                        </span>
                      </div>
                      <div className="text-[11px] text-neutral-400 flex items-center gap-3">
                        <span>{tr('Oleh:', 'By:')} <strong className="text-neutral-200">{doc.uploadedBy}</strong></span>
                        <span>&bull;</span>
                        <span>{formatDate(doc.uploadedAt)}</span>
                        <span>&bull;</span>
                        <span>{(doc.fileSize / (1024 * 1024)).toFixed(2)} MB</span>
                      </div>
                      {doc.rejectionReason && (
                        <div className="mt-1 p-2 rounded bg-rose-500/10 border border-rose-500/20 text-rose-300 text-[11px]">
                          <strong>{tr('Alasan Ditolak:', 'Rejection Reason:')}</strong> {doc.rejectionReason}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openAuthenticatedDocument(doc, 'bkk')}
                        className="px-3 py-1.5 rounded-lg bg-[#202428] hover:bg-neutral-700 text-neutral-300 hover:text-white transition-colors text-xs flex items-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
<<<<<<< HEAD
                        <span>{tr('Lihat Berkas', 'View File')}</span>
                      </a>
=======
                        <span>Lihat Berkas</span>
                      </button>
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════
            TAB 4: JEJAK AUDIT LENGKAP (Robust error handling & safe details rendering)
           ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'audit' && (
          <div className="space-y-3 font-mono text-xs">
            {loadingAudit ? (
              <div className="p-8 text-center text-neutral-500">{tr('Memuat jejak audit...', 'Loading audit trail...')}</div>
            ) : (!Array.isArray(auditLogs) || auditLogs.length === 0) ? (
              <div className="p-8 text-center bg-[#14171A] border border-[#24282E] rounded-xl text-neutral-400 space-y-2">
                <History className="w-8 h-8 mx-auto text-neutral-500" />
                <p>{tr('Belum ada rekaman jejak audit untuk Bukti Kas Keluar ini.', 'No audit trail records for this Cash Out yet.')}</p>
              </div>
            ) : (
              <div className="relative pl-6 space-y-4 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-[#282D35]">
                {auditLogs.map((log) => {
                  let badgeColor = 'bg-neutral-800 text-neutral-300 border-neutral-700';
                  let icon = <Info className="w-3.5 h-3.5" />;

                  if (log.action === 'BKK_CREATED') {
                    badgeColor = 'bg-[#F4511E]/20 text-[#F4511E] border-[#F4511E]/40';
                    icon = <FileText className="w-3.5 h-3.5 text-[#F4511E]" />;
                  } else if (log.action === 'BKK_APPROVED') {
                    badgeColor = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
                    icon = <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />;
                  } else if (log.action === 'DOCUMENT_PRINTED') {
                    badgeColor = 'bg-neutral-800 text-neutral-200 border-neutral-600';
                    icon = <Printer className="w-3.5 h-3.5 text-neutral-300" />;
                  } else if (log.action === 'DOCUMENT_UPLOADED' || log.action === 'REVISED_DOCUMENT_UPLOADED') {
                    badgeColor = 'bg-[#F4511E]/20 text-[#F4511E] border-[#F4511E]/40';
                    icon = <Upload className="w-3.5 h-3.5 text-[#F4511E]" />;
                  } else if (log.action === 'DOCUMENT_SUBMITTED') {
                    badgeColor = 'bg-neutral-800 text-neutral-200 border-neutral-600';
                    icon = <Lock className="w-3.5 h-3.5 text-neutral-300" />;
                  } else if (log.action === 'VERIFICATION_APPROVED' || log.action === 'CASHOUT_FINALIZED') {
                    badgeColor = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
                    icon = <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />;
                  } else if (log.action === 'VERIFICATION_REJECTED' || log.action === 'BKK_REJECTED') {
                    badgeColor = 'bg-rose-500/20 text-rose-300 border-rose-500/40';
                    icon = <XCircle className="w-3.5 h-3.5 text-rose-400" />;
                  }

                  return (
                    <div key={log.id} className="relative">
                      {/* Timeline dot */}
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
                          {tr('Oleh:', 'By:')} <strong className="text-neutral-200">{log.actorName || tr('Sistem', 'System')}</strong>{' '}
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

        {/* ══════════════════════════════════════════════════════════════════════
            BOTTOM CONTROLS
           ══════════════════════════════════════════════════════════════════════ */}
        <div className="flex items-center justify-between pt-3 border-t border-[#24282E] gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenPrintModal && onOpenPrintModal(bkkItem)}
              className="p-2 sm:px-3 sm:py-2 rounded-xl bg-[#181B1E] hover:bg-neutral-800 border border-[#2B3037] text-neutral-300 hover:text-white transition-colors cursor-pointer flex items-center gap-2 group text-xs font-mono"
              title={tr('Cetak Dokumen Fisik A4', 'Print Physical A4 Document')}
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

    {/* Verification Finalization Confirmation Modal */}
    <Modal
      isOpen={confirmVerifyModalOpen}
      onClose={() => !isVerifying && setConfirmVerifyModalOpen(false)}
      title={tr('Konfirmasi Verifikasi Sah & Pelunasan', 'Confirm Verification & Payment Settlement')}
      subtitle={`${bkkItem.kodeTransaksi || bkkItem.id} • ${bkkItem.perusahaan || '-'}`}
      maxWidth="max-w-md"
    >
      <div className="p-4 space-y-4 font-sans text-xs">
        <div className="p-3 rounded-lg bg-emerald-950/20 border border-emerald-900/30 text-emerald-200 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
          <p className="text-neutral-200 leading-relaxed">
            {tr(
              'Apakah seluruh 5 tanda tangan fisik sudah lengkap dan sah? Setelah disetujui, status Bukti Kas Keluar resmi menjadi LUNAS dan terkunci permanen.',
              'Are all 5 physical signatures complete and valid? Once approved, Cash Out status will permanently change to PAID and lock all transaction details.'
            )}
          </p>
        </div>
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#24282E]">
          <Button size="sm" variant="ghost" disabled={isVerifying} onClick={() => setConfirmVerifyModalOpen(false)}>
            {tr('Batal', 'Cancel')}
          </Button>
          <Button
            size="sm"
            variant="primary"
            icon={CheckCircle2}
            isLoading={isVerifying}
            onClick={handleApproveVerification}
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
          >
            {tr('Ya, Tandai LUNAS', 'Yes, Mark PAID')}
          </Button>
        </div>
      </div>
    </Modal>
    </>
  );
}
