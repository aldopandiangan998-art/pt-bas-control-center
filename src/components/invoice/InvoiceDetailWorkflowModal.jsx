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
  RotateCw,
  History,
  FileCheck,
  XCircle,
  ExternalLink,
  Info,
  Building2,
  Receipt,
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
  const { isSuperAdmin, currentUser } = useAuth();
  const {
    invoiceList,
    uploadInvoiceDocument,
    submitInvoiceDocumentForVerification,
    approveInvoiceVerification,
    rejectInvoiceVerification,
    fetchInvoiceDocuments,
    fetchInvoiceAuditTrail,
  } = useData();
  const invoiceItem = useMemo(() => {
    const raw = propInvoiceItem || propInvoice;
    if (!raw) return null;
    return (Array.isArray(invoiceList) ? invoiceList.find((inv) => inv.id === raw.id) : null) || raw;
  }, [propInvoiceItem, propInvoice, invoiceList]);
  const notifyUpdated = () => {
    if (onInvoiceUpdated) onInvoiceUpdated();
    if (onUpdated) onUpdated();
  };
  const { addToast } = useToast();
  const { language } = useApp();
  const tr = (id, en) => (language === 'en' ? en : id);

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

  const lastOpenedIdRef = useRef(null);

  useEffect(() => {
    if (effectiveIsOpen && invoiceItem?.id) {
      if (lastOpenedIdRef.current !== invoiceItem.id) {
        lastOpenedIdRef.current = invoiceItem.id;
        const defaultTab = initialTab || (invoiceItem?.status === 'pending_verification' ? 'document' : 'summary');
        setActiveTab(defaultTab);
        setSelectedFile(null);
        setFileBase64('');
        setUploadNotes('');
        setShowRejectBox(false);
        setVerificationRejectReason('');
        setConfirmVerifyModalOpen(false);
      }
    } else if (!effectiveIsOpen) {
      lastOpenedIdRef.current = null;
      setConfirmVerifyModalOpen(false);
    }
  }, [effectiveIsOpen, invoiceItem?.id, initialTab]);

  const loadData = useCallback(async () => {
    if (!invoiceItem?.id) return;
    setLoadingDocs(true);
    setLoadingAudit(true);
    try {
      const [docs, logs] = await Promise.all([
        fetchInvoiceDocuments(invoiceItem.id),
        fetchInvoiceAuditTrail(invoiceItem.id),
      ]);
      setDocuments(Array.isArray(docs) ? docs : []);
      setAuditLogs(Array.isArray(logs) ? logs : []);
    } catch (err) {
      console.error('Error fetching Invoice workflow details:', err);
    } finally {
      setLoadingDocs(false);
      setLoadingAudit(false);
    }
  }, [invoiceItem?.id, fetchInvoiceDocuments, fetchInvoiceAuditTrail]);

  useEffect(() => {
    if (effectiveIsOpen && invoiceItem?.id) {
      loadData();
    }
  }, [effectiveIsOpen, invoiceItem?.id, loadData]);

  if (!effectiveIsOpen || !invoiceItem) return null;

  // Normalized Status
  const statusStr = String(invoiceItem.status || '').toLowerCase();
  const isPaid =
    statusStr === 'paid' ||
    String(invoiceItem.statusBayar || '').toLowerCase() === 'lunas';
  const isPendingVerification = statusStr === 'pending_verification';
  const isRevisionRequired = statusStr === 'revision_required';
  const isApproved = statusStr === 'approved' || isPaid;
  const isPendingApproval = statusStr === 'pending' || statusStr === 'pending_approval' || statusStr === 'menunggu_approval';
  const isRejected = statusStr === 'rejected' || statusStr === 'ditolak';
  const isWithdrawn = statusStr === 'ditarik';
  const canPrintInvoice = !isRejected && !isWithdrawn;

  const latestDocument = documents.length > 0 ? documents[0] : (invoiceItem.latestDocument || null);
  const hasSignedDoc = documents.length > 0 || Boolean(invoiceItem.hasSignedDocument || invoiceItem.latestDocument);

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

  const getDocumentFileUrl = (docId, hash = '') => {
    let token = '';
    try {
      const raw = sessionStorage.getItem('ptbas_auth_session_v1') || localStorage.getItem('ptbas_auth_session_v1');
      token = raw ? JSON.parse(raw)?.token || '' : '';
    } catch { }
    const qs = token ? `?token=${encodeURIComponent(token)}` : '';
    return `/api/invoices/documents/file/${docId}${qs}${hash}`;
  };

  const readFileAsDataUrl = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = (error) => reject(error);
      reader.readAsDataURL(file);
    });
  };

  const handleFileChange = async (e) => {
    if (!canUploadDocument) {
      addToast('Pengunggahan berkas dinonaktifkan karena berkas sudah diajukan untuk approval.', 'error');
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 15 * 1024 * 1024) {
      addToast(tr('Ukuran berkas melebihi batas 15 MB.', 'File size exceeds the 15 MB limit.'), 'error');
      return;
    }

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    const isImage =
      ['image/png', 'image/jpeg', 'image/jpg'].includes(file.type) ||
      /\.(png|jpe?g)$/i.test(file.name);

    if (!isPdf && !isImage) {
      addToast('Format berkas harus PDF, PNG, atau JPG.', 'error');
      return;
    }

    try {
      const b64 = await readFileAsDataUrl(file);
      setSelectedFile(file);
      setFileBase64(b64);
    } catch {
      addToast(tr('Gagal memproses file.', 'Failed to process file.'), 'error');
    }
  };

  const handleUploadDocument = async (autoSubmit = true) => {
    if (!canUploadDocument) {
      addToast('Pengunggahan berkas dinonaktifkan karena berkas sudah diajukan untuk approval.', 'error');
      return;
    }
    if (!selectedFile || !fileBase64) {
      addToast(tr('Pilih berkas tanda tangan fisik terlebih dahulu.', 'Please select a signed document file first.'), 'error');
      return;
    }

    setIsUploading(true);
    try {
      const uploadRes = await uploadInvoiceDocument(invoiceItem.id, {
        fileName: selectedFile.name,
        originalName: selectedFile.name,
        fileSize: selectedFile.size,
        fileType: selectedFile.type,
        fileBase64: fileBase64,
        notes: uploadNotes,
        uploader: `${currentUser?.name || 'Admin Logistik'} (${currentUser?.role || 'Staff'})`,
      });

      if (!uploadRes?.success) {
        throw new Error(uploadRes?.message || tr('Gagal mengunggah dokumen.', 'Failed to upload document.'));
      }

<<<<<<< HEAD
      if (autoSubmit) {
        const submitRes = await submitInvoiceDocumentForVerification(invoiceItem.id);
        if (submitRes?.success) {
          addToast(tr('Dokumen fisik berhasil diunggah & diajukan ke Superadmin!', 'Signed document uploaded & submitted to Super Admin!'), 'success');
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
      notifyUpdated();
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
      const res = await approveInvoiceVerification(invoiceItem.id, { verifier });
      if (res?.success) {
        setConfirmVerifyModalOpen(false);
        addToast(tr('Verifikasi fisik disetujui! Status Invoice resmi menjadi LUNAS.', 'Physical verification approved! Invoice status is now PAID.'), 'success');
        await loadData();
        notifyUpdated();
      }
    } finally {
      setIsVerifying(false);
    }
  };

  // Superadmin: Reject Document Verification (Stage 5-B -> Stage 4 Revision)
  const handleRejectVerification = async () => {
    if (!verificationRejectReason.trim()) {
      addToast(tr('Alasan penolakan / revisi dokumen wajib diisi.', 'Document rejection / revision reason is required.'), 'error');
      return;
    }

    setIsVerifying(true);
    try {
      const verifier = `${currentUser?.name || 'David Rusiah'} (Super Admin / Direktur)`;
      const res = await rejectInvoiceVerification(
        invoiceItem.id,
        { reason: verificationRejectReason.trim(), verifier }
      );
      if (res?.success) {
        addToast(tr('Dokumen fisik ditolak. Status Invoice dikembalikan ke Admin untuk perbaikan tanda tangan.', 'Signed document rejected. Invoice returned to Admin for signature revision.'), 'info');
        setShowRejectBox(false);
        setVerificationRejectReason('');
        await loadData();
        notifyUpdated();
      }
    } finally {
      setIsVerifying(false);
    }
  };

  const grandTotal = Number(invoiceItem.totalTagihan || invoiceItem.nominal || invoiceItem.amount || 0);
  const subtotalDpp = Number(
    invoiceItem.dpp || (Number(invoiceItem.volume ?? invoiceItem.totalVolume ?? 0) * Number(invoiceItem.hargaSatuan || 0)) || 0
  );
  const ppnVal = Number(invoiceItem.ppnNominal || invoiceItem.ppn || 0);
  const pphVal = Number(invoiceItem.pphNominal || invoiceItem.pph || 0);

  return (
    <>
    <Modal
      isOpen={effectiveIsOpen}
      onClose={onClose}
      title={tr('Alur Lengkap & Berkas Faktur Invoice', 'Complete Invoice Workflow & Documents')}
      subtitle={`${invoiceItem.nomorInvoice || invoiceItem.kodeTransaksi || invoiceItem.id} • ${invoiceItem.nomorRO || '-'}`}
      maxWidth="max-w-4xl"
    >
      <div className="space-y-4">
        {/* ══════════════════════════════════════════════════════════════════════
            1. 6-STAGE WORKFLOW STEPPER (Refined matching BKK Modal)
           ══════════════════════════════════════════════════════════════════════ */}
        <div className="bg-[#14171A] border border-[#24282E] rounded-2xl p-4">
          <div className="text-[11px] font-mono text-neutral-400 mb-3 flex items-center justify-between">
            <span className="font-bold uppercase tracking-wider text-neutral-300">
              {tr('Alur Bisnis Faktur Invoice PT BAS', 'PT BAS Invoice Business Workflow')}
            </span>
            <span className="text-[#F4511E] font-bold">
<<<<<<< HEAD
              {isPaid
                ? tr('Tahap 6/6: LUNAS', 'Stage 6/6: PAID')
                : isPendingVerification
                ? tr('Tahap 5/6: Menunggu Verifikasi', 'Stage 5/6: Pending Verification')
                : isRevisionRequired
                ? tr('Tahap 4/6: Perlu Revisi TTD', 'Stage 4/6: Signature Revision Needed')
                : isApproved
                ? documents.length > 0
                  ? tr('Tahap 4/6: Siap Diajukan', 'Stage 4/6: Ready to Submit')
                  : tr('Tahap 3/6: Cetak & TTD Fisik', 'Stage 3/6: Print & Physical Sign')
                : isRejected
                ? tr('Pengajuan Ditolak', 'Submission Rejected')
                : tr('Tahap 1/6: Menunggu Approval', 'Stage 1/6: Pending Approval')}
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
                <CheckCircle2 className={`w-3.5 h-3.5 ${currentStep > 1 ? 'text-[#F4511E]' : 'text-[#F4511E]'} shrink-0`} />
                <span>{tr('1. Pembuatan', '1. Creation')}</span>
=======
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>1. Pembuatan</span>
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
              </div>
              <p className="text-[10px] text-neutral-400 font-sans">
                {tr('Order 100% selesai dikirim', 'Order 100% delivered')}
              </p>
            </div>

            {/* Step 2: Cetak & TTD */}
            <div
              className={`p-2.5 rounded-xl border transition-all text-xs ${currentStep === 2
                ? 'bg-[#F4511E]/10 border-[#F4511E]/60 text-white ring-1 ring-[#F4511E]/30'
                : currentStep > 2
                  ? 'bg-[#181B1E] border-emerald-500/40 text-emerald-300'
                  : 'bg-[#181B1E] border-[#262A30] text-neutral-400'
                }`}
            >
              <div className="flex items-center gap-1.5 font-bold mb-1">
<<<<<<< HEAD
                {isRejected ? (
                  <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                ) : currentStep > 2 ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#F4511E]" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-[#F4511E] shrink-0" />
                )}
                <span>2. Approval</span>
              </div>
              <p className="text-[10px] text-neutral-400 font-sans">
                {tr('Otorisasi oleh Direksi', 'Authorization by Directors')}
              </p>
            </div>

            {/* Step 3: Cetak Dokumen A4 */}
            <div
              className={`p-2.5 rounded-xl border transition-all text-xs ${
                currentStep === 3
                  ? 'bg-[#F4511E]/10 border-[#F4511E]/60 text-white ring-1 ring-[#F4511E]/30'
                  : currentStep > 3
                  ? 'bg-[#181B1E] border-neutral-700/60 text-neutral-200'
                  : 'bg-[#181B1E] border-[#262A30] text-neutral-400'
              }`}
            >
              <div className="flex items-center gap-1.5 font-bold mb-1">
                {currentStep > 3 ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#F4511E]" />
                ) : (
                  <Printer className="w-3.5 h-3.5 text-[#F4511E] shrink-0" />
                )}
                <span>{tr('3. Cetak & TTD', '3. Print & Sign')}</span>
=======
                {currentStep > 2 ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <Printer className="w-3.5 h-3.5 text-[#F4511E] shrink-0" />
                )}
                <span>2. Cetak &amp; TTD</span>
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
              </div>
              <p className="text-[10px] text-neutral-400 font-sans">
                {tr('Cetak fisik & tanda tangan', 'Physical print & signature')}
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
                {isRevisionRequired ? tr('Revisi scan bertanda tangan', 'Revise signed scan') : tr('Unggah berkas bertanda tangan', 'Upload signed document')}
=======
                <span>3. Unggah Berkas</span>
              </div>
              <p className="text-[10px] text-neutral-400 font-sans">
                Unggah berkas bertanda tangan
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
              </p>
            </div>

            {/* Step 4: Approval & Lunas */}
            <div
              className={`p-2.5 rounded-xl border transition-all text-xs ${isRejected
                ? 'bg-rose-950/20 border-rose-500/40 text-rose-300'
                : isApproved || isPaid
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
                <span>{tr('5. Verifikasi', '5. Verification')}</span>
              </div>
              <p className="text-[10px] text-neutral-400 font-sans">
                {tr('Super Admin audit keabsahan', 'Super Admin validity audit')}
              </p>
            </div>

            {/* Step 6: LUNAS */}
            <div
              className={`p-2.5 rounded-xl border transition-all text-xs ${
                isPaid
                  ? 'bg-[#F4511E]/10 border-[#F4511E]/60 text-white ring-1 ring-[#F4511E]/30'
                  : 'bg-[#181B1E] border-[#262A30] text-neutral-400'
              }`}
            >
              <div className="flex items-center gap-1.5 font-bold mb-1">
                <CheckCircle2 className={`w-3.5 h-3.5 ${isPaid ? 'text-[#F4511E]' : 'text-neutral-500'} shrink-0`} />
                <span>{tr('6. Lunas', '6. Paid')}</span>
              </div>
              <p className="text-[10px] text-neutral-400 font-sans">
                {isPaid ? tr('Status Sah & Selesai', 'Valid & Completed') : tr('Menunggu Pelunasan', 'Awaiting Payment')}
=======
                <span>4. Approval &amp; Lunas</span>
              </div>
              <p className="text-[10px] text-neutral-400 font-sans">
                Otorisasi Super Admin &amp; pelunasan
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
              </p>
            </div>
          </div>
        </div>

        {/* ══════════════════════════════════════════════════════════════════════
            2. REVISION REQUIRED / REJECTION ALERT
           ══════════════════════════════════════════════════════════════════════ */}
        {isRevisionRequired && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/40 text-rose-300 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <div className="font-bold">{tr('Permintaan Revisi Tanda Tangan Dokumen Fisik', 'Physical Document Signature Revision Request')}</div>
              <p className="text-neutral-300 font-sans">
                {tr('Super Admin meminta perbaikan dokumen:', 'Super Admin requested document revision:')}{' '}
                <span className="font-semibold text-rose-200 font-mono">"{invoiceItem.rejectionReason || tr('Tanda tangan belum lengkap', 'Incomplete signatures')}"</span>.{' '}
                {tr('Silakan cetak ulang / perbaiki tanda tangan fisik, lalu unggah berkas yang baru di tab Berkas & Tanda Tangan.', 'Please reprint / fix the physical signatures, then upload the new file in the Documents & Signatures tab.')}
              </p>
            </div>
          </div>
        )}

        {isRejected && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/40 text-rose-300 flex items-start gap-3">
            <XCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <div className="font-bold">{tr('Invoice Ditolak pada Tahap Otorisasi', 'Invoice Rejected at Authorization Stage')}</div>
              <p className="text-neutral-300 font-sans">
                {tr('Alasan penolakan:', 'Rejection reason:')}{' '}
                <span className="font-semibold text-rose-200 font-mono">"{invoiceItem.rejectionReason || tr('Ditolak oleh Direksi', 'Rejected by Directors')}"</span>.
              </p>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════
            3. TAB NAVIGATION (Matching BKK Modal)
           ══════════════════════════════════════════════════════════════════════ */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-[#24282E]">
          <button
            type="button"
            onClick={() => setActiveTab('summary')}
            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${activeTab === 'summary'
              ? 'bg-[#F4511E] text-white shadow-sm'
              : 'bg-[#181B1E] text-neutral-400 hover:text-white border border-[#262A30]'
              }`}
          >
            <Info className="w-3.5 h-3.5 text-[#F4511E]" />
            <span>{tr('Rincian Finansial', 'Financial Details')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('document')}
            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${activeTab === 'document'
              ? 'bg-[#F4511E] text-white shadow-sm'
              : 'bg-[#181B1E] text-neutral-400 hover:text-white border border-[#262A30]'
              }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{tr('Berkas & Tanda Tangan', 'Documents & Signatures')}</span>
            {documents.length > 0 && (
              <span className="ml-1 px-1.5 py-0.2 rounded-full text-[9px] bg-white/20 text-white">
                v{documents[0].version}
              </span>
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
            <span>{tr(`Riwayat Versi Dokumen (${documents.length})`, `Document Versions (${documents.length})`)}</span>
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
            <span>{tr(`Jejak Audit (${auditLogs.length})`, `Audit Trail (${auditLogs.length})`)}</span>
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
                  {tr('Volume Tagihan', 'Invoiced Volume')}
                </span>
                <span className="text-white font-black text-base">
                  {(Number(invoiceItem.volume ?? invoiceItem.totalVolume) || 0).toFixed(2)} m³
                </span>
              </div>
              <div>
                <span className="text-neutral-500 block text-[10px] uppercase font-bold">
                  {tr('Harga Satuan DPP', 'Unit Price (Tax Base)')}
                </span>
                <span className="text-neutral-200 font-bold text-sm">
                  Rp {(Number(invoiceItem.hargaSatuan) || 0).toLocaleString('id-ID')}
                </span>
              </div>
              <div className="col-span-2">
                <span className="text-neutral-500 block text-[10px] uppercase font-bold">
                  {tr('Total Nilai Tagihan (Net)', 'Total Invoice Amount (Net)')}
                </span>
                <span className="text-[#F4511E] font-black text-lg sm:text-xl">
                  {formatCurrency(grandTotal)}
                </span>
              </div>
            </div>

            {/* Tax Breakdown Details (Clean Cohesive Neutrals) */}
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
                  <span className="text-[10px] text-neutral-400 block">{tr('PPN', 'VAT')} ({invoiceItem.ppnPercent || 11}%):</span>
                  <span className="text-neutral-200 font-bold">+{formatCurrency(ppnVal)}</span>
                </div>
                <div>
                  <span className="text-[10px] text-neutral-400 block">{tr('PPh 23', 'WHT Art. 23')} ({invoiceItem.pphPercent || 2}%):</span>
                  <span className="text-neutral-200 font-bold">-{formatCurrency(pphVal)}</span>
                </div>
                <div>
                  <span className="text-[10px] text-neutral-400 block">{tr('Total Tagihan Bersih:', 'Net Invoice Total:')}</span>
                  <span className="text-[#F4511E] font-black">{formatCurrency(grandTotal)}</span>
                </div>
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
                    ? tr('LUNAS (TERVERIFIKASI SAH)', 'PAID (VERIFIED)')
                    : isPendingVerification
<<<<<<< HEAD
                    ? tr('MENUNGGU VERIFIKASI SUPERADMIN', 'PENDING SUPER ADMIN VERIFICATION')
                    : isRevisionRequired
                    ? tr('PERLU REVISI DOKUMEN TTD', 'SIGNATURE REVISION REQUIRED')
                    : isApproved
                    ? tr('DISETUJUI (SIAP CETAK & TTD)', 'APPROVED (READY TO PRINT & SIGN)')
                    : tr('MENUNGGU APPROVAL', 'PENDING APPROVAL')}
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
                  <span className="text-[10px] text-neutral-400 block">{tr('Status Pelunasan:', 'Payment Status:')}</span>
                  <span className="text-neutral-200 font-medium">
                    {isPaid ? tr('Lunas', 'Paid') : tr('Belum Lunas', 'Unpaid')}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-neutral-400 block">{tr('Status Dokumen Fisik:', 'Physical Document Status:')}</span>
                  <span className="text-neutral-200">
                    {latestDocument
                      ? `${tr('Ada', 'Uploaded')} (v${latestDocument.version} - ${latestDocument.status})`
                      : tr('Belum Diunggah', 'Not Uploaded')}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-neutral-400 block">{tr('Tanggal Pelunasan:', 'Payment Date:')}</span>
                  <span className="text-neutral-300">
                    {invoiceItem.tanggalBayar || (isPaid ? tr('Terverifikasi', 'Verified') : tr('Menunggu Pelunasan', 'Awaiting Payment'))}
                  </span>
                </div>
              </div>
            </div>

            {/* Print Action Shortcut */}
            <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#181B1E] border border-[#262A2F]">
              <div className="text-xs font-sans text-neutral-300">
                <div className="font-bold text-white flex items-center gap-2">
                  <Printer className="w-4 h-4 text-[#F4511E]" />
                  <span>{tr('Cetak Dokumen Fisik Faktur A4', 'Print A4 Physical Invoice Document')}</span>
                </div>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  {tr('Gunakan template resmi PT BAS untuk proses tanda tangan basah dan arsip penagihan.', 'Use the official PT BAS template for wet signatures and billing archives.')}
                </p>
              </div>
              <Button
                size="sm"
                variant="primary"
                icon={Printer}
<<<<<<< HEAD
                onClick={onOpenPrintModal}
                disabled={isPendingApproval}
                title={isPendingApproval ? tr('Invoice harus disetujui Superadmin terlebih dahulu', 'Invoice must be approved by Super Admin first') : tr('Buka dialog cetak', 'Open print dialog')}
=======
                onClick={() => onOpenPrintModal && onOpenPrintModal(invoiceItem)}
                disabled={!canPrintInvoice}
                title={canPrintInvoice ? 'Buka dialog cetak' : 'Invoice ditolak atau ditarik tidak dapat dicetak'}
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
              >
                {tr('Cetak Faktur', 'Print Invoice')}
              </Button>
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
                      onClick={() => openAuthenticatedDocument(latestDocument, 'invoice')}
                      className="px-2.5 py-1 rounded-lg bg-[#F4511E]/20 hover:bg-[#F4511E]/30 text-orange-200 border border-[#F4511E]/40 text-[11px] font-mono inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Buka</span>
                    </button>
                  </div>
                </div>
                <DocumentPreviewPanel
                  doc={latestDocument}
                  moduleType="invoice"
                  heightClass="h-[340px]"
                  maxImageHeightClass="max-h-[320px]"
                />
              </div>
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════
            TAB 2: BERKAS & TANDA TANGAN (Physical Document Management)
           ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'document' && (
          <div className="space-y-4">
            {/* Notice Banner when already uploaded and pending approval */}
            {isPendingApproval && hasSignedDoc && (
              <div className="p-3.5 rounded-xl bg-blue-950/30 border border-blue-500/40 text-blue-300 text-xs flex items-start gap-3">
                <Clock className="w-5 h-5 shrink-0 text-blue-400 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-bold">Menunggu Approval &amp; Pelunasan Super Admin</div>
                  <p className="text-neutral-300">
                    Berkas fisik bertanda tangan telah diunggah dan masuk ke antrean Approval Super Admin.
                  </p>
                </div>
              </div>
            )}

            {/* Active Document Preview */}
            {latestDocument ? (
              <div className="bg-[#181B1E] border border-[#262A2F] p-4 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FileCheck className="w-5 h-5 text-[#F4511E]" />
                    <div>
                      <div className="font-bold text-white text-xs font-mono">
                        {latestDocument.originalName || latestDocument.fileName}
                      </div>
                      <div className="text-[11px] text-neutral-400 font-mono">
                        {tr('Versi', 'Version')} {latestDocument.version} &bull; {tr('Diunggah oleh', 'Uploaded by')} {latestDocument.uploadedBy} {tr('pada', 'on')} {formatDate(latestDocument.uploadedAt)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${latestDocument.status === 'VERIFIED'
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : latestDocument.status === 'SUBMITTED'
                          ? 'bg-[#F4511E]/20 text-orange-300 border border-[#F4511E]/40'
                          : latestDocument.status === 'REJECTED'
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                            : 'bg-neutral-800 text-neutral-300'
                        }`}
                    >
                      {latestDocument.status}
                    </span>

                    <button
                      type="button"
                      onClick={() => openAuthenticatedDocument(latestDocument, 'invoice')}
                      className="p-1.5 rounded-lg bg-[#24282F] hover:bg-[#2F343E] text-neutral-300 hover:text-white transition-colors cursor-pointer"
                      title={tr('Buka berkas di tab baru', 'Open file in new tab')}
                    >
                      <ExternalLink className="w-4 h-4" />
                    </button>
                  </div>
                </div>

<<<<<<< HEAD
                {/* Inline Preview if Image */}
                {latestDocument.fileType?.startsWith('image/') && (
                  <div className="rounded-lg overflow-hidden border border-[#2A2E34] bg-black/50 max-h-96 flex items-center justify-center p-2">
                    <img
                      src={latestDocument.fileUrl}
                      alt={tr('Pratinjau Dokumen Bertanda Tangan', 'Signed Document Preview')}
                      className="max-h-80 object-contain rounded"
                    />
                  </div>
                )}

                {/* PDF Notice */}
                {latestDocument.fileType?.includes('pdf') && (
                  <div className="p-3 bg-[#16191D] rounded-lg border border-[#24282E] flex items-center justify-between text-xs font-mono text-neutral-300">
                    <span className="flex items-center gap-2">
                      <FileText className="w-4 h-4 text-neutral-400" />
                      {tr('Berkas PDF Terverifikasi', 'Verified PDF File')} ({((latestDocument.fileSize || 0) / 1024).toFixed(1)} KB)
                    </span>
                    <a
                      href={latestDocument.fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#F4511E] hover:underline font-bold"
                    >
                      {tr('Buka Dokumen PDF', 'Open PDF Document')} &rarr;
                    </a>
                  </div>
                )}
=======
                {/* Inline Preview (PDF & Image) */}
                <DocumentPreviewPanel
                  doc={latestDocument}
                  moduleType="invoice"
                  heightClass="h-[450px]"
                  maxImageHeightClass="max-h-[420px]"
                />
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d

                {/* Superadmin Decision Actions */}
                {isSuperAdmin && isPendingVerification && (
                  <div className="p-4 bg-[#14171A] rounded-xl border border-[#F4511E]/30 space-y-3 mt-4">
                    <div className="flex items-center gap-2 text-xs font-bold text-white font-mono">
                      <ShieldCheck className="w-4 h-4 text-[#F4511E]" />
                      <span>{tr('Keputusan Verifikasi Fisik Dokumen (Super Admin / Direksi)', 'Physical Document Verification Decision (Super Admin / Directors)')}</span>
                    </div>
                    <p className="text-[11px] text-neutral-400 font-sans">
                      {tr('Pastikan keabsahan tanda tangan pihak terkait pada fisik faktur invoice sebelum mengesahkan pelunasan.', 'Verify the authenticity of all signatures on the physical invoice document before confirming payment.')}
                    </p>

                    {showRejectBox ? (
                      <div className="space-y-2 bg-[#181B1E] p-3 rounded-lg border border-rose-500/40">
                        <label className="text-xs font-bold text-rose-300 block font-mono">
                          {tr('Alasan Penolakan / Permintaan Revisi Dokumen:', 'Document Rejection / Revision Reason:')}
                        </label>
                        <textarea
                          value={verificationRejectReason}
                          onChange={(e) => setVerificationRejectReason(e.target.value)}
                          placeholder={tr('Contoh: Tanda tangan stempel customer tidak terbaca / kurang tanda tangan direktur...', 'e.g.: Customer stamp/signature unreadable / missing director signature...')}
                          rows={2}
                          className="w-full bg-[#14171A] border border-[#2E3339] rounded-lg p-2 text-xs text-white focus:outline-hidden focus:border-rose-500 font-sans"
                        />
                        <div className="flex items-center gap-2 justify-end">
                          <button
                            type="button"
                            onClick={() => setShowRejectBox(false)}
                            className="px-3 py-1 rounded-lg text-neutral-400 hover:text-white text-xs cursor-pointer font-mono"
                          >
                            {tr('Batal', 'Cancel')}
                          </button>
                          <Button
                            size="xs"
                            variant="danger"
                            onClick={handleRejectVerification}
                            disabled={isVerifying || !verificationRejectReason.trim()}
                          >
                            {tr('Kirim Penolakan ke Admin', 'Send Rejection to Admin')}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-3">
                        <Button
                          size="sm"
                          variant="primary"
                          icon={CheckCircle2}
                          onClick={() => setConfirmVerifyModalOpen(true)}
                          disabled={isVerifying}
                        >
                          {tr('Verifikasi Sah & Tandai LUNAS', 'Verify & Mark PAID')}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          icon={RotateCw}
                          onClick={() => setShowRejectBox(true)}
                          disabled={isVerifying}
                          className="text-rose-400 border-rose-500/40 hover:bg-rose-500/10"
                        >
                          {tr('Minta Revisi Dokumen', 'Request Document Revision')}
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-6 text-center border border-dashed border-[#2A2E34] rounded-xl text-neutral-400 text-xs font-mono space-y-1">
                <FileText className="w-8 h-8 text-neutral-600 mx-auto mb-2" />
                <div>{tr('Belum ada dokumen fisik bertanda tangan yang diunggah.', 'No signed physical document has been uploaded yet.')}</div>
                <div className="text-[11px] text-neutral-500">
<<<<<<< HEAD
                  {isApproved
                    ? tr('Silakan cetak faktur, kumpulkan tanda tangan fisik, lalu unggah di bawah ini.', 'Please print the invoice, collect physical signatures, and upload below.')
                    : tr('Faktur harus disetujui Superadmin terlebih dahulu sebelum proses penandatanganan fisik.', 'Invoice must be approved by Super Admin first before physical signing.')}
=======
                  Silakan cetak faktur, kumpulkan tanda tangan fisik, lalu unggah di bawah ini untuk mengajukan Approval Super Admin.
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
                </div>
              </div>
            )}

            {/* Upload Section (Only when PENDING and no signed document has been uploaded yet) */}
            {canUploadDocument && (
              <div className="bg-[#181B1E] border border-[#262A2F] p-4 rounded-xl space-y-3">
                <div className="text-xs font-bold text-white uppercase font-mono flex items-center gap-2">
                  <Upload className="w-4 h-4 text-[#F4511E]" />
                  <span>{tr('Unggah Berkas Faktur Bertanda Tangan Fisik', 'Upload Signed Physical Invoice Document')}</span>
                </div>

                <div className="space-y-2 text-xs">
                  <div>
                    <input
                      type="file"
                      accept=".pdf,image/png,image/jpeg,image/jpg"
                      onChange={handleFileChange}
                      className="block w-full text-xs text-neutral-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#F4511E]/20 file:text-[#F4511E] hover:file:bg-[#F4511E]/30 cursor-pointer"
                    />
                    <span className="text-[10px] text-neutral-500 font-mono mt-1 block">
                      {tr('Maksimal 15 MB • Format: PDF, PNG, JPG (Pastikan tanda tangan & stempel terbaca jelas)', 'Max 15 MB • Formats: PDF, PNG, JPG (Ensure signatures & stamps are clearly legible)')}
                    </span>
                  </div>

                  {selectedFile && (
                    <div className="space-y-2 pt-2">
                      <input
                        type="text"
                        value={uploadNotes}
                        onChange={(e) => setUploadNotes(e.target.value)}
                        placeholder={tr("Catatan dokumen (opsional, misal: 'Ditandatangani oleh Pak David & Customer')", "Document notes (optional, e.g.: 'Signed by Mr. David & Customer')")}
                        className="w-full bg-[#14171A] border border-[#2E3339] rounded-lg p-2 text-xs text-white focus:outline-hidden focus:border-[#F4511E] font-sans"
                      />

                      <div className="flex items-center gap-2 justify-end pt-1">
                        <Button
                          size="sm"
<<<<<<< HEAD
                          variant="ghost"
                          onClick={() => handleUploadDocument(false)}
                          disabled={isUploading}
                        >
                          {tr('Simpan Draf Dokumen', 'Save Document Draft')}
                        </Button>
                        <Button
                          size="sm"
=======
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
                          variant="primary"
                          icon={Upload}
                          onClick={() => handleUploadDocument(true)}
                          disabled={isUploading}
                        >
<<<<<<< HEAD
                          {tr('Unggah & Ajukan ke Superadmin', 'Upload & Submit to Super Admin')}
=======
                          {isUploading ? 'Mengunggah...' : 'Unggah & Ajukan Approval'}
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Locked Upload Notice once document has been uploaded and submitted for approval */}
            {hasSignedDoc && !canUploadDocument && (
              <div
                data-testid="invoice-upload-disabled"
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
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════
            TAB 3: RIWAYAT VERSI DOKUMEN
           ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'history' && (
          <div className="space-y-3">
            {documents.length === 0 ? (
              <div className="py-12 text-center text-xs font-mono text-neutral-500">
                {tr('Belum ada riwayat dokumen yang tercatat.', 'No document history recorded yet.')}
              </div>
            ) : (
              <div className="divide-y divide-[#262A2F] border border-[#262A2F] rounded-xl overflow-hidden bg-[#181B1E]">
                {documents.map((doc) => (
                  <div key={doc.id} className="p-3.5 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-3">
                      <div className="w-7 h-7 rounded-lg bg-[#14171A] border border-[#2A2E34] text-neutral-300 font-mono font-bold flex items-center justify-center text-[11px]">
                        v{doc.version}
                      </div>
                      <div>
                        <div className="font-bold text-white font-mono">{doc.originalName || doc.fileName}</div>
                        <div className="text-[11px] text-neutral-400 font-mono">
                          {tr('Diunggah oleh', 'Uploaded by')} {doc.uploadedBy} &bull; {formatDate(doc.uploadedAt)}
                          {doc.notes && ` • "${doc.notes}"`}
                        </div>
                        {doc.rejectionReason && (
                          <div className="text-[11px] text-rose-400 font-sans mt-0.5">
                            {tr('Alasan revisi:', 'Revision reason:')} "{doc.rejectionReason}"
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${doc.status === 'VERIFIED'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : doc.status === 'SUBMITTED'
                            ? 'bg-[#F4511E]/20 text-orange-300 border border-[#F4511E]/40'
                            : doc.status === 'REJECTED'
                              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                              : 'bg-neutral-800 text-neutral-300'
                          }`}
                      >
                        {doc.status}
                      </span>
<<<<<<< HEAD
                      <a
                        href={doc.fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-lg bg-[#24282F] hover:bg-[#2F343E] text-neutral-400 hover:text-white transition-colors"
                        title={tr('Unduh / Lihat Berkas', 'Download / View File')}
=======
                      <button
                        type="button"
                        onClick={() => openAuthenticatedDocument(doc, 'invoice')}
                        className="p-1.5 rounded-lg bg-[#24282F] hover:bg-[#2F343E] text-neutral-400 hover:text-white transition-colors cursor-pointer"
                        title="Unduh / Lihat Berkas"
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════
            TAB 4: JEJAK AUDIT
           ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'audit' && (
          <div className="space-y-3">
            {auditLogs.length === 0 ? (
              <div className="py-12 text-center text-xs font-mono text-neutral-500">
                {tr('Belum ada catatan aktivitas audit trail.', 'No audit trail activity recorded yet.')}
              </div>
            ) : (
              <div className="space-y-2">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3 rounded-xl bg-[#181B1E] border border-[#262A2F] text-xs font-mono flex items-start gap-3"
                  >
                    <div className="w-2 h-2 rounded-full bg-[#F4511E] mt-1.5 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white uppercase tracking-wider text-[11px]">
                          {log.action}
                        </span>
                        <span className="text-[10px] text-neutral-500">
                          {log.timestamp ? log.timestamp.replace('T', ' ').slice(0, 19) : '-'}
                        </span>
                      </div>
                      <div className="text-[11px] text-neutral-400 mt-0.5">
                        {tr('Aktor:', 'Actor:')} <span className="text-neutral-200">{log.actorName}</span> ({log.actorRole})
                      </div>
                      {log.details && (
                        <div className="text-[10px] text-neutral-400 bg-[#14171A] p-2 rounded mt-1.5 font-mono overflow-x-auto">
                          {typeof log.details === 'object' ? JSON.stringify(log.details) : log.details}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Modal Bottom Footer */}
        <div className="pt-3 border-t border-[#24282C] flex items-center justify-between">
          <div className="text-[11px] font-mono text-neutral-400">
            ID: {invoiceItem.id} &bull; {tr('Dibuat oleh', 'Created by')} {invoiceItem.createdBy || 'Admin'}
          </div>
          <Button size="sm" variant="outline" onClick={onClose}>
            {tr('Tutup', 'Close')}
          </Button>
        </div>
      </div>
    </Modal>

    {/* Verification Finalization Confirmation Modal */}
    <Modal
      isOpen={confirmVerifyModalOpen}
      onClose={() => !isVerifying && setConfirmVerifyModalOpen(false)}
      title={tr('Konfirmasi Verifikasi Sah & Pelunasan', 'Confirm Verification & Payment Settlement')}
      subtitle={`${invoiceItem.nomorInvoice || invoiceItem.kodeTransaksi || invoiceItem.id} • ${invoiceItem.customerName || invoiceItem.customer || '-'}`}
      maxWidth="max-w-md"
    >
      <div className="p-4 space-y-4 font-sans text-xs">
        <div className="p-3 rounded-lg bg-emerald-950/20 border border-emerald-900/30 text-emerald-200 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
          <p className="text-neutral-200 leading-relaxed">
            {tr(
              'Apakah tanda tangan fisik pada faktur sudah lengkap dan sah? Setelah disetujui, status Faktur resmi menjadi LUNAS dan terkunci permanen.',
              'Are all physical signatures on the invoice complete and valid? Once approved, Invoice status will permanently change to PAID and lock all transaction details.'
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
