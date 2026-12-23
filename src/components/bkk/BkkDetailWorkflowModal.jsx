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
} from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { useApp } from '../../context/AppContext';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { Modal, Button } from '../../components/ui';

export default function BkkDetailWorkflowModal({
  isOpen,
  onClose,
  bkkItem: propBkkItem,
  onOpenPrintModal,
  onBkkUpdated,
  initialTab,
}) {
  const {
    bkkList,
    bankAccounts,
    suppliers,
    fetchBkkAuditTrail,
    uploadBkkToJournal,
    uploadBkkToFinance,
    updateBkkSupplier,
    updateBkkBookkeeping,
  } = useData();

  const bkkItem = useMemo(() => {
    if (!propBkkItem) return null;
    return (Array.isArray(bkkList) ? bkkList.find((b) => b.id === propBkkItem.id) : null) || propBkkItem;
  }, [propBkkItem, bkkList]);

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
          bkkItem.rekeningSumberAtasNama || matchingBank?.rekeningAtasNama || '',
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
  const stage1Done = Boolean(bkkItem.bookkeepingStage1Done);
  const stage2Done = Boolean(bkkItem.bookkeepingStage2Done);
  const settlementApprovedBy = bkkItem.financeApprovedBy || bkkItem.approvedBy || null;
  const settlementPaidDate = bkkItem.financePaidDate || bkkItem.tanggalLunas || null;
  const isFinanceSettled = isPaid || Boolean(bkkItem.financeApprovedBy && bkkItem.financePaidDate);
  const canUploadFinance = isPendingApproval && !financeUploaded && !isExecutingCommand;
  const canUploadJournal = isPendingApproval && financeUploaded && !journalUploaded && !isExecutingCommand;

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
    if (!confirmUploadStep || !bkkItem?.id) return;
    setIsExecutingCommand(true);
    try {
      if (confirmUploadStep === 'finance') {
        const res = await uploadBkkToFinance(bkkItem.id);
        if (res?.success) {
          addToast(
            tr(
              'Berhasil upload ke Program Manajemen Keuangan. Langkah 2 (Program Jurnal) kini aktif.',
              'Uploaded to Financial Management Program successfully. Step 2 (Journal Program) is now enabled.'
            ),
            'success'
          );
          setConfirmUploadStep(null);
          await loadAuditTrail();
          if (onBkkUpdated) onBkkUpdated();
        }
      } else if (confirmUploadStep === 'journal') {
        const res = await uploadBkkToJournal(bkkItem.id);
        if (res?.success) {
          addToast(
            tr(
              'Berhasil upload ke Program Jurnal. Cashout siap untuk Approval Super Admin.',
              'Uploaded to Journal Program successfully. Cashout is now ready for Super Admin Approval.'
            ),
            'success'
          );
          setConfirmUploadStep(null);
          await loadAuditTrail();
          if (onBkkUpdated) onBkkUpdated();
        }
      }
    } finally {
      setIsExecutingCommand(false);
    }
  };  

  const renderRefBox = ({ key, label, value, testId }) => (
    <div className="bg-[#14171A] border border-[#262A30] rounded-lg px-3 py-2 flex items-center justify-between gap-2">
      <div className="min-w-0 flex-1">
        <span className="text-[10px] text-neutral-500 uppercase font-bold block mb-0.5">
          {label}
        </span>
        <span
          data-testid={testId}
          className={`font-mono text-xs font-bold block truncate ${value ? 'text-[#F4511E]' : 'text-neutral-500'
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
        className={`p-1.5 rounded-lg border transition-colors shrink-0 ${value
          ? 'bg-[#181B1E] hover:bg-neutral-800 border-[#2B3037] text-neutral-300 hover:text-white cursor-pointer'
          : 'bg-[#181B1E] border-[#24282E] text-neutral-600 cursor-not-allowed opacity-50'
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
        className="p-1 rounded bg-[#14171A] hover:bg-neutral-800 border border-[#2B3037] text-neutral-400 hover:text-white transition-colors cursor-pointer shrink-0"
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
      rekeningSumberAtasNama: matched?.rekeningAtasNama || '',
    }));
  };

  const handleSaveSupplier = async () => {
    if (!isPendingApproval || isSavingSupplier || !selectedSupplierId) return;
    if (String(selectedSupplierId) === String(bkkItem.supplierId || '')) return;
    setIsSavingSupplier(true);
    try {
      const res = await updateBkkSupplier(bkkItem.id, Number(selectedSupplierId));
      if (res?.success) {
        addToast(
          tr('Perubahan supplier berhasil disimpan.', 'Supplier changes saved successfully.'),
          'success'
        );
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
    if (!isPendingApproval || isSavingBookkeeping) return;
    setIsSavingBookkeeping(true);
    try {
      const payload =
        stage === 1
          ? {
              stage: 1,
              tanggalPembukuanTahap1: bookkeepingForm.tanggalPembukuanTahap1 || null,
              rekeningSumber: bookkeepingForm.rekeningSumber || null,
              rekeningSumberAtasNama: bookkeepingForm.rekeningSumberAtasNama || null,
              nomorReferensiPembukuan: bookkeepingForm.nomorReferensiPembukuan || null,
            }
          : {
              stage: 2,
              tanggalPembukuanTahap2: bookkeepingForm.tanggalPembukuanTahap2 || null,
            };

      const res = await updateBkkBookkeeping(bkkItem.id, payload);
      if (res?.success) {
        addToast(
          stage === 1
            ? tr('Pembukuan Tahap 1 berhasil disimpan.', 'Bookkeeping Stage 1 saved.')
            : tr('Pembukuan Tahap 2 berhasil disimpan.', 'Bookkeeping Stage 2 saved.'),
          'success'
        );
        await loadAuditTrail();
        if (onBkkUpdated) onBkkUpdated();
      }
    } finally {
      setIsSavingBookkeeping(false);
    }
  };

  const renderToggleSwitch = ({ checked, disabled, onClick, labelOn, labelOff, testId }) => (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={onClick}
      data-testid={testId}
      className={`inline-flex items-center gap-2 text-[11px] font-sans font-semibold ${
        disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      <span
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
          checked
            ? 'bg-[#F4511E] border-[#F4511E]'
            : 'bg-[#101215] border-[#323842]'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
            checked ? 'translate-x-4' : 'translate-x-0.5'
          }`}
        />
      </span>
      <span className={checked ? 'text-[#F4511E]' : 'text-neutral-400'}>
        {checked ? labelOn : labelOff}
      </span>
    </button>
  );

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={tr('Detail & Validasi Bukti Kas Keluar', 'Cash Out Details & Validation')}
        subtitle={`${bkkItem.kodeTransaksi || bkkItem.id} • ${bkkItem.nomorRO || '-'}`}
        maxWidth="max-w-4xl"
      >
        <div className="space-y-5 pt-2">
          {/* TABS NAVIGATION */}
          <div className="flex items-center gap-2.5 border-b border-[#24282E] pt-1 pb-3.5 mb-2 overflow-x-auto">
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

          {/* TAB 1: RINCIAN FINANSIAL & VALIDASI */}
          {activeTab === 'summary' && (
            <div className="space-y-4 font-mono text-xs text-neutral-300">
              {/* Rincian Data & Rincian Tagihan */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-[#181B1E] p-3.5 rounded-xl border border-[#262A2F] space-y-2">
                  <span className="text-[10px] text-neutral-500 block uppercase font-bold tracking-wider border-b border-[#262A2F] pb-1.5">
                    {tr('Rincian Data', 'Data Details')}
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-[10px] text-neutral-400 block">{tr('ID Cash Out:', 'Cash Out ID:')}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-neutral-200 font-bold font-mono truncate">
                          {bkkItem.kodeTransaksi || bkkItem.id || '-'}
                        </span>
                        {renderInlineCopy('bkkCode', bkkItem.kodeTransaksi || bkkItem.id)}
                      </div>
                    </div>
                    <div>
                      <span className="text-[10px] text-neutral-400 block">{tr('Dibuat Oleh:', 'Created By:')}</span>
                      <span className="text-neutral-200 font-medium truncate block">
                        {bkkItem.createdBy || 'Admin'}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-[10px] text-neutral-400 block">{tr('Tgl-Wkt Dibuat:', 'Created At:')}</span>
                      <span className="text-neutral-200 font-mono">
                        {bkkItem.createdAt || bkkItem.timestamp || bkkItem.tanggal || '-'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-neutral-400 block">{tr('Customer:', 'Customer:')}</span>
                      <span className="text-white font-bold block truncate">
                        {bkkItem.customer || '-'}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-[10px] text-neutral-400 block">{tr('ID Purchase Order:', 'Purchase Order ID:')}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-neutral-200 font-mono truncate">{bkkItem.poNumber || '-'}</span>
                        {renderInlineCopy('poNumber', bkkItem.poNumber)}
                      </div>
                    </div>
                    <div>
                      <span className="text-[10px] text-neutral-400 block">{tr('ID Received Order:', 'Received Order ID:')}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-neutral-200 font-bold font-mono truncate">
                          {bkkItem.nomorRO || '-'}
                        </span>
                        {renderInlineCopy('roNumber', bkkItem.nomorRO)}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-[10px] text-neutral-400 block">{tr('ID UMH Jurnal:', 'Journal UMH ID:')}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[#F4511E] font-mono truncate">{bkkItem.journalCommandRef || '-'}</span>
                        {renderInlineCopy('umhJournal', bkkItem.journalCommandRef)}
                      </div>
                    </div>
                    <div>
                      <span className="text-[10px] text-neutral-400 block">{tr('ID Transaksi Keuangan:', 'Finance Tx ID:')}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[#F4511E] font-mono truncate">{bkkItem.financeCommandRef || '-'}</span>
                        {renderInlineCopy('finTx', bkkItem.financeCommandRef)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="bg-[#181B1E] p-3.5 rounded-xl border border-[#262A2F] space-y-2">
                  <span className="text-[10px] text-neutral-500 block uppercase font-bold tracking-wider border-b border-[#262A2F] pb-1.5">
                    {tr('Rincian Tagihan', 'Billing Details')}
                  </span>
                  <div>
                    <span className="text-[10px] text-neutral-400 block">{tr('Periode Pengiriman:', 'Delivery Period:')}</span>
                    <span className="text-neutral-200 font-mono break-words">
                      {deliveryPeriodText}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-400 block">{tr('Nama Material:', 'Material Name:')}</span>
                    <span className="text-white font-bold uppercase">
                      {bkkItem.material || '-'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-[10px] text-neutral-400 block">{tr('Total Kubikasi:', 'Total Volume:')}</span>
                      <span className="text-white font-bold">
                        {(Number(bkkItem.volume ?? bkkItem.kubikasi) || 0).toFixed(2)}{' '}
                        {bkkItem.satuan || 'm³'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-neutral-400 block">{tr('Total Tagihan:', 'Total Billing:')}</span>
                      <span className="text-[#F4511E] font-black">
                        {formatCurrency(bkkItem.amount)}
                      </span>
                    </div>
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

              {/* Rincian Supplier */}
              <div className="bg-[#181B1E] p-3.5 rounded-xl border border-[#262A2F] space-y-2.5">
                <span className="text-[10px] text-neutral-500 block uppercase font-bold tracking-wider border-b border-[#262A2F] pb-1.5">
                  {tr('Rincian Supplier', 'Supplier Details')}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  <div className="bg-[#14171A] border border-[#24282E] rounded-lg px-2.5 py-2">
                    <label className="text-[10px] text-neutral-400 block mb-1">
                      {tr('Supplier', 'Supplier')}
                    </label>
                    <select
                      disabled={!isPendingApproval || isSavingSupplier}
                      value={selectedSupplierId}
                      onChange={(e) => setSelectedSupplierId(e.target.value)}
                      data-testid="bkk-supplier-select"
                      className="w-full bg-[#181B1E] border border-[#2B3037] rounded-md px-2 py-1 text-xs font-bold text-white uppercase focus:outline-none focus:border-[#F4511E] disabled:opacity-60 disabled:cursor-not-allowed"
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
                  <div className="bg-[#14171A] border border-[#24282E] rounded-lg px-2.5 py-2">
                    <span className="text-[10px] text-neutral-400 block mb-0.5">
                      {tr('Nomor Rekening (Auto)', 'Account Number (Auto)')}
                    </span>
                    <span
                      data-testid="bkk-supplier-rekening-auto"
                      className="text-neutral-200 font-mono text-xs font-medium block truncate"
                    >
                      {displaySupBankRek}
                    </span>
                  </div>
                  <div className="bg-[#14171A] border border-[#24282E] rounded-lg px-2.5 py-2">
                    <span className="text-[10px] text-neutral-400 block mb-0.5">
                      {tr('Rekening Atas Nama (Auto)', 'Account Holder (Auto)')}
                    </span>
                    <span
                      data-testid="bkk-supplier-atas-nama-auto"
                      className="text-neutral-200 text-xs font-medium block truncate uppercase"
                    >
                      {displaySupAtasNama}
                    </span>
                  </div>
                  <div className="bg-[#14171A] border border-[#24282E] rounded-lg px-2.5 py-2">
                    <span className="text-[10px] text-neutral-400 block mb-0.5">
                      {tr('Penerima Pembayaran (Auto)', 'Payment Recipient (Auto)')}
                    </span>
                    <span
                      data-testid="bkk-supplier-penerima-auto"
                      className="text-neutral-200 text-xs font-medium block truncate uppercase"
                    >
                      {displaySupPenerima}
                    </span>
                  </div>
                  <div className="bg-[#14171A] border border-[#24282E] rounded-lg px-2.5 py-2 sm:col-span-2 lg:col-span-2">
                    <span className="text-[10px] text-neutral-400 block mb-0.5">
                      {tr('ID Supplier Master Keuangan', 'Financial Master Supplier ID')}
                    </span>
                    <span
                      data-testid="bkk-supplier-master-id-auto"
                      className="text-[#F4511E] font-mono text-xs font-bold block truncate"
                    >
                      {displaySupMasterId}
                    </span>
                  </div>
                </div>
                <div className="pt-1 flex justify-end">
                  <Button
                    size="sm"
                    variant={isSupplierChanged ? 'primary' : 'outline'}
                    icon={Save}
                    isLoading={isSavingSupplier}
                    disabled={!isPendingApproval || !isSupplierChanged || isSavingSupplier}
                    onClick={handleSaveSupplier}
                    data-testid="bkk-save-supplier-btn"
                    className={
                      isSupplierChanged && isPendingApproval
                        ? 'bg-[#F4511E] hover:bg-[#E04418] text-white font-bold'
                        : 'border-[#2B3037] text-neutral-400 opacity-60'
                    }
                  >
                    {tr('Simpan Perubahan Supplier', 'Save Supplier Changes')}
                  </Button>
                </div>
              </div>

              {/* Amount & Key Metrics (Symmetrical 3-column layout) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-[#181B1E] p-4 rounded-xl border border-[#262A2F] items-center">
                <div className="sm:text-left">
                  <span className="text-neutral-500 block text-[10px] uppercase font-bold mb-1">
                    {tr('Volume Kirim', 'Delivery Volume')}
                  </span>
                  <span className="text-white font-black text-base">
                    {(Number(bkkItem.volume ?? bkkItem.kubikasi) || 0).toFixed(2)}{' '}
                    {bkkItem.satuan || 'm³'}
                  </span>
                </div>
                <div className="sm:text-center sm:border-x sm:border-[#262A2F] sm:px-4">
                  <span className="text-neutral-500 block text-[10px] uppercase font-bold mb-1">
                    {tr('Harga Satuan Beli', 'Purchase Unit Price')}
                  </span>
                  <span className="text-neutral-200 font-bold text-base">
                    Rp {(Number(bkkItem.hargaSatuan) || 0).toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="sm:text-right">
                  <span className="text-neutral-500 block text-[10px] uppercase font-bold mb-1">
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

              {/* Two-Step Sequential Validation Panel (Directly below Journal Calculation Details) */}
              <div className="bg-[#14171A] border border-[#262A30] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap border-b border-[#24282E] pb-2.5">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-white block">
                      {tr('Validasi Sinkronisasi Sistem Eksternal', 'External System Sync Validation')}
                    </span>
                    <span className="text-[11px] font-sans text-neutral-400">
                      {tr(
                        'Selesaikan kedua langkah secara berurutan sebelum Cashout diajukan untuk Approval Super Admin.',
                        'Complete both steps in order before this Cashout enters Super Admin Approval.'
                      )}
                    </span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold border ${journalUploaded && financeUploaded
                      ? 'bg-[#F4511E]/15 text-[#F4511E] border-[#F4511E]/40'
                      : financeUploaded
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                        : 'bg-[#F4511E]/15 text-[#F4511E] border-[#F4511E]/40'
                      }`}
                  >
                    {journalUploaded && financeUploaded
                      ? tr('2/2 TERVALIDASI', '2/2 VALIDATED')
                      : financeUploaded
                        ? tr('1/2 KEUANGAN SELESAI', '1/2 FINANCE DONE')
                        : tr('0/2 MENUNGGU UPLOAD', '0/2 PENDING UPLOAD')}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Step 1: Upload to Financial Management Program */}
                  <div
                    className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-3 ${financeUploaded
                      ? 'bg-[#F4511E]/10 border-[#F4511E]/40'
                      : 'bg-[#181B1E] border-[#F4511E]/40'
                      }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-bold text-white text-xs">
                          <Landmark className="w-4 h-4 text-[#F4511E] shrink-0" />
                          <span>{tr('1. Upload ke Manajemen Keuangan', '1. Upload to Financial Management')}</span>
                        </span>
                        {financeUploaded ? (
                          <CheckCircle2 className="w-4 h-4 text-[#F4511E] shrink-0" />
                        ) : (
                          <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] font-sans text-neutral-400">
                        {financeUploaded
                          ? tr(
                            `Selesai oleh ${bkkItem.financeUploadedBy || 'Admin'} pada ${formatDate(bkkItem.financeUploadedAt)}`,
                            `Completed by ${bkkItem.financeUploadedBy || 'Admin'} on ${formatDate(bkkItem.financeUploadedAt)}`
                          )
                          : tr(
                            'Langkah pertama yang wajib dijalankan setelah Cashout dibuat.',
                            'Mandatory first step after Cashout creation.'
                          )}
                      </p>
                    </div>

                    {renderRefBox({
                      key: 'finance',
                      label: tr('ID Transaksi / Referensi Manajemen Keuangan', 'Financial Management Transaction ID / Ref'),
                      value: bkkItem.financeCommandRef,
                      testId: 'bkk-finance-ref-value',
                    })}

                    <Button
                      size="sm"
                      variant={financeUploaded ? 'outline' : 'primary'}
                      icon={financeUploaded ? CheckCircle2 : Send}
                      disabled={!canUploadFinance}
                      onClick={() => setConfirmUploadStep('finance')}
                      data-testid="bkk-upload-finance-btn"
                      className={
                        financeUploaded
                          ? 'w-full border-[#F4511E]/40 text-[#F4511E] opacity-80 cursor-default'
                          : 'w-full bg-[#F4511E] hover:bg-[#E04418] text-white font-bold'
                      }
                    >
                      {financeUploaded
                        ? tr('Sudah Upload ke Manajemen Keuangan', 'Uploaded to Financial Management')
                        : tr('Upload ke Program Manajemen Keuangan', 'Upload to Financial Management Program')}
                    </Button>

                    {/* Rincian Pelunasan (Sinkronisasi Platform Keuangan Eksternal) */}
                    <div className="pt-3 mt-1 border-t border-[#262A30] space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-300">
                          {tr('Rincian Pelunasan', 'Settlement Details')}
                        </span>
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#14171A] border border-[#2B3037] text-neutral-400">
                          {bkkItem.financeApprovedBy
                            ? tr('Platform Keuangan', 'Finance Platform')
                            : tr('Menunggu Sync', 'Awaiting Sync')}
                        </span>
                      </div>

                      <div>
                        <span className="text-[10px] text-neutral-400 block mb-1">
                          {tr('Disahkan Oleh (Auto)', 'Approved By (Auto)')}
                        </span>
                        <div
                          data-testid="bkk-finance-approved-by"
                          className="px-2.5 py-1.5 rounded-lg bg-[#14171A] border border-[#24282E] text-xs text-neutral-200 font-medium"
                        >
                          {settlementApprovedBy || '-'}
                        </div>
                      </div>

                      <div>
                        <span className="text-[10px] text-neutral-400 block mb-1">
                          {tr('Tanggal Lunas (Auto)', 'Paid Date (Auto)')}
                        </span>
                        <div
                          data-testid="bkk-finance-paid-date"
                          className="px-2.5 py-1.5 rounded-lg bg-[#14171A] border border-[#24282E] text-xs text-neutral-200 font-mono"
                        >
                          {settlementPaidDate ? formatDate(settlementPaidDate) : '-'}
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] text-neutral-300 font-sans font-semibold">
                          {tr('Validasi Status :', 'Status Validation :')}
                        </span>
                        {renderToggleSwitch({
                          checked: isFinanceSettled,
                          disabled: true,
                          onClick: () => {},
                          labelOn: tr('Lunas', 'Paid'),
                          labelOff: isRejected
                            ? tr('Ditolak', 'Rejected')
                            : isWithdrawn
                              ? tr('Ditarik', 'Withdrawn')
                              : tr('Belum Lunas', 'Unpaid'),
                          testId: 'bkk-status-validation-indicator',
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Step 2: Upload to Journal Program */}
                  <div
                    className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-3 ${journalUploaded
                      ? 'bg-[#F4511E]/10 border-[#F4511E]/40'
                      : financeUploaded
                        ? 'bg-[#181B1E] border-[#F4511E]/40'
                        : 'bg-[#16191D] border-[#262A30] opacity-75'
                      }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-bold text-white text-xs">
                          <Database className="w-4 h-4 text-[#F4511E] shrink-0" />
                          <span>{tr('2. Upload ke Program Jurnal', '2. Upload to Journal Program')}</span>
                        </span>
                        {journalUploaded ? (
                          <CheckCircle2 className="w-4 h-4 text-[#F4511E] shrink-0" />
                        ) : !financeUploaded ? (
                          <Lock className="w-4 h-4 text-neutral-500 shrink-0" />
                        ) : (
                          <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] font-sans text-neutral-400">
                        {journalUploaded
                          ? tr(
                            `Selesai oleh ${bkkItem.journalUploadedBy || 'Admin'} pada ${formatDate(bkkItem.journalUploadedAt)}`,
                            `Completed by ${bkkItem.journalUploadedBy || 'Admin'} on ${formatDate(bkkItem.journalUploadedAt)}`
                          )
                          : !financeUploaded
                            ? tr(
                              'Terkunci: selesaikan Upload ke Manajemen Keuangan terlebih dahulu.',
                              'Locked: complete Upload to Financial Management first.'
                            )
                            : tr(
                              'Siap dijalankan untuk menyelesaikan validasi Cashout.',
                              'Ready to execute to complete Cashout validation.'
                            )}
                      </p>
                    </div>

                    {renderRefBox({
                      key: 'journal',
                      label: tr('ID Transaksi / Referensi Program Jurnal', 'Journal Program Transaction ID / Ref'),
                      value: bkkItem.journalCommandRef,
                      testId: 'bkk-journal-ref-value',
                    })}

                    <Button
                      size="sm"
                      variant={journalUploaded ? 'outline' : 'primary'}
                      icon={journalUploaded ? CheckCircle2 : !financeUploaded ? Lock : Send}
                      disabled={!canUploadJournal}
                      onClick={() => setConfirmUploadStep('journal')}
                      data-testid="bkk-upload-journal-btn"
                      className={
                        journalUploaded
                          ? 'w-full border-[#F4511E]/40 text-[#F4511E] opacity-80 cursor-default'
                          : !financeUploaded
                            ? 'w-full opacity-50 cursor-not-allowed'
                            : 'w-full bg-[#F4511E] hover:bg-[#E04418] text-white font-bold'
                      }
                    >
                      {journalUploaded
                        ? tr('Sudah Upload ke Program Jurnal', 'Uploaded to Journal Program')
                        : tr('Upload ke Program Jurnal', 'Upload to Journal Program')}
                    </Button>
                  </div>
                </div>
              </div>

              {/* Pembukuan Tahap 3 & Tahap 4 (Terpisah dari kolom Upload) */}
              <div className="bg-[#14171A] border border-[#262A30] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap border-b border-[#24282E] pb-2.5">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-white block">
                      {tr('Pembukuan Tahap 3 & 4', 'Bookkeeping Stages 3 & 4')}
                    </span>
                    <span className="text-[11px] font-sans text-neutral-400">
                      {tr(
                        'Isi rincian pembukuan keuangan dan jurnal lalu aktifkan toggle Selesai.',
                        'Fill in finance and journal bookkeeping details, then toggle Completed.'
                      )}
                    </span>
                  </div>
                </div>

                <div className="space-y-3">
                  {/* 3. Pembukuan Tahap 1 */}
                  <div
                    className={`p-3.5 rounded-xl border space-y-3 transition-all ${stage1Done
                      ? 'bg-[#F4511E]/10 border-[#F4511E]/40'
                      : 'bg-[#181B1E] border-[#262A2F]'
                      }`}
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-[#262A30] pb-2">
                      <span className="inline-flex items-center gap-1.5 font-bold text-white text-xs">
                        <Landmark className="w-4 h-4 text-[#F4511E] shrink-0" />
                        <span>{tr('3. Pembukuan Tahap 1', '3. Bookkeeping Stage 1')}</span>
                      </span>
                      <span
                        data-testid="bkk-stage-1-status-badge"
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border ${stage1Done
                          ? 'bg-[#F4511E]/15 text-[#F4511E] border-[#F4511E]/40'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                          }`}
                      >
                        {stage1Done ? (
                          <>
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                            <span>{tr('Selesai', 'Completed')}</span>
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
                        <label className="text-[10px] text-neutral-400 block mb-1">
                          {tr('Tanggal Pembukuan', 'Bookkeeping Date')}
                        </label>
                        <input
                          type="date"
                          disabled={!isPendingApproval || stage1Done || isSavingBookkeeping}
                          value={bookkeepingForm.tanggalPembukuanTahap1}
                          onChange={(e) =>
                            setBookkeepingForm((prev) => ({
                              ...prev,
                              tanggalPembukuanTahap1: e.target.value,
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#14171A] border border-[#2B3037] text-xs text-white font-mono focus:outline-none focus:border-[#F4511E] disabled:opacity-60 disabled:cursor-not-allowed"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] text-neutral-400 block mb-1">
                          {tr('Nomor Referensi', 'Reference Number')}
                        </label>
                        <input
                          type="text"
                          disabled={!isPendingApproval || stage1Done || isSavingBookkeeping}
                          value={bookkeepingForm.nomorReferensiPembukuan}
                          onChange={(e) =>
                            setBookkeepingForm((prev) => ({
                              ...prev,
                              nomorReferensiPembukuan: e.target.value,
                            }))
                          }
                          placeholder={tr('Masukkan nomor referensi...', 'Enter reference number...')}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#14171A] border border-[#2B3037] text-xs text-white font-mono focus:outline-none focus:border-[#F4511E] disabled:opacity-60 disabled:cursor-not-allowed"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] text-neutral-400 block mb-1">
                          {tr('Kirim dari Rekening', 'Send from Account')}
                        </label>
                        <select
                          disabled={!isPendingApproval || stage1Done || isSavingBookkeeping}
                          value={bookkeepingForm.rekeningSumber}
                          onChange={(e) => handleSourceBankChange(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#14171A] border border-[#2B3037] text-xs text-white font-mono focus:outline-none focus:border-[#F4511E] disabled:opacity-60 disabled:cursor-not-allowed"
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
                        <span className="text-[10px] text-neutral-400 block mb-1">
                          {tr('Tahap 1 Dibukukan Oleh (Auto)', 'Stage 1 Booked By (Auto)')}
                        </span>
                        <div className="px-2.5 py-1.5 rounded-lg bg-[#121518] border border-[#24282E] text-xs text-neutral-200 font-medium">
                          {bkkItem.bookkeepingStage1By || '-'}
                        </div>
                      </div>

                      <div>
                        <span className="text-[10px] text-neutral-400 block mb-1">
                          {tr('Rekening Atas Nama (Auto)', 'Account Holder (Auto)')}
                        </span>
                        <div className="px-2.5 py-1.5 rounded-lg bg-[#121518] border border-[#24282E] text-xs text-neutral-200 font-mono">
                          {bookkeepingForm.rekeningSumberAtasNama || '-'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#262A30] flex-wrap">
                      <span className="text-[11px] font-sans text-neutral-400">
                        {stage1Done
                          ? tr(
                              `Selesai oleh ${bkkItem.bookkeepingStage1By || 'Admin'} pada ${formatDate(bkkItem.bookkeepingStage1At)}`,
                              `Completed by ${bkkItem.bookkeepingStage1By || 'Admin'} on ${formatDate(bkkItem.bookkeepingStage1At)}`
                            )
                          : tr('Belum Selesai — isi data lalu klik Simpan.', 'Not Completed — fill details then click Save.')}
                      </span>
                      <Button
                        size="sm"
                        variant={stage1Done ? 'outline' : 'primary'}
                        icon={stage1Done ? CheckCircle2 : Save}
                        isLoading={isSavingBookkeeping}
                        disabled={!isPendingApproval || stage1Done || isSavingBookkeeping}
                        onClick={() => handleSaveBookkeepingStage(1)}
                        data-testid="bkk-save-stage-1-btn"
                        className={
                          stage1Done
                            ? 'border-[#F4511E]/40 text-[#F4511E] opacity-80 cursor-not-allowed'
                            : isPendingApproval
                              ? 'bg-[#F4511E] hover:bg-[#E04418] text-white font-bold'
                              : 'opacity-60 cursor-not-allowed'
                        }
                      >
                        {stage1Done ? tr('Tersimpan', 'Saved') : tr('Simpan', 'Save')}
                      </Button>
                    </div>
                  </div>

                  {/* 4. Pembukuan Tahap 2 (di bawah Pembukuan Tahap 1) */}
                  <div
                    className={`p-3.5 rounded-xl border space-y-3 transition-all ${stage2Done
                      ? 'bg-[#F4511E]/10 border-[#F4511E]/40'
                      : 'bg-[#181B1E] border-[#262A2F]'
                      }`}
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-[#262A30] pb-2">
                      <span className="inline-flex items-center gap-1.5 font-bold text-white text-xs">
                        <Database className="w-4 h-4 text-[#F4511E] shrink-0" />
                        <span>{tr('4. Pembukuan Tahap 2', '4. Bookkeeping Stage 2')}</span>
                      </span>
                      <span
                        data-testid="bkk-stage-2-status-badge"
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border ${stage2Done
                          ? 'bg-[#F4511E]/15 text-[#F4511E] border-[#F4511E]/40'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                          }`}
                      >
                        {stage2Done ? (
                          <>
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                            <span>{tr('Selesai', 'Completed')}</span>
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
                        <label className="text-[10px] text-neutral-400 block mb-1">
                          {tr('Tanggal Pembukuan', 'Bookkeeping Date')}
                        </label>
                        <input
                          type="date"
                          disabled={!isPendingApproval || stage2Done || isSavingBookkeeping}
                          value={bookkeepingForm.tanggalPembukuanTahap2}
                          onChange={(e) =>
                            setBookkeepingForm((prev) => ({
                              ...prev,
                              tanggalPembukuanTahap2: e.target.value,
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#14171A] border border-[#2B3037] text-xs text-white font-mono focus:outline-none focus:border-[#F4511E] disabled:opacity-60 disabled:cursor-not-allowed"
                        />
                      </div>

                      <div>
                        <span className="text-[10px] text-neutral-400 block mb-1">
                          {tr('Tahap 2 Dibukukan Oleh (Auto)', 'Stage 2 Booked By (Auto)')}
                        </span>
                        <div className="px-2.5 py-1.5 rounded-lg bg-[#121518] border border-[#24282E] text-xs text-neutral-200 font-medium">
                          {bkkItem.bookkeepingStage2By || '-'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#262A30] flex-wrap">
                      <span className="text-[11px] font-sans text-neutral-400">
                        {stage2Done
                          ? tr(
                              `Selesai oleh ${bkkItem.bookkeepingStage2By || 'Admin'} pada ${formatDate(bkkItem.bookkeepingStage2At)}`,
                              `Completed by ${bkkItem.bookkeepingStage2By || 'Admin'} on ${formatDate(bkkItem.bookkeepingStage2At)}`
                            )
                          : tr('Belum Selesai — isi tanggal lalu klik Simpan.', 'Not Completed — fill date then click Save.')}
                      </span>
                      <Button
                        size="sm"
                        variant={stage2Done ? 'outline' : 'primary'}
                        icon={stage2Done ? CheckCircle2 : Save}
                        isLoading={isSavingBookkeeping}
                        disabled={!isPendingApproval || stage2Done || isSavingBookkeeping}
                        onClick={() => handleSaveBookkeepingStage(2)}
                        data-testid="bkk-save-stage-2-btn"
                        className={
                          stage2Done
                            ? 'border-[#F4511E]/40 text-[#F4511E] opacity-80 cursor-not-allowed'
                            : isPendingApproval
                              ? 'bg-[#F4511E] hover:bg-[#E04418] text-white font-bold'
                              : 'opacity-60 cursor-not-allowed'
                        }
                      >
                        {stage2Done ? tr('Tersimpan', 'Saved') : tr('Simpan', 'Save')}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: JEJAK AUDIT LENGKAP */}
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

                    if (log.action === 'BKK_CREATED' || log.action === 'SUBMIT') {
                      badgeColor = 'bg-[#F4511E]/20 text-[#F4511E] border-[#F4511E]/40';
                      icon = <FileText className="w-3.5 h-3.5 text-[#F4511E]" />;
                    } else if (log.action === 'UPLOAD_JOURNAL_PROGRAM') {
                      badgeColor = 'bg-blue-500/20 text-blue-300 border-blue-500/40';
                      icon = <Database className="w-3.5 h-3.5 text-blue-400" />;
                    } else if (log.action === 'UPLOAD_FINANCIAL_MANAGEMENT') {
                      badgeColor = 'bg-[#F4511E]/20 text-[#F4511E] border-[#F4511E]/40';
                      icon = <Landmark className="w-3.5 h-3.5 text-[#F4511E]" />;
                    } else if (log.action === 'BKK_APPROVED' || log.action === 'APPROVE') {
                      badgeColor = 'bg-[#F4511E]/20 text-[#F4511E] border-[#F4511E]/40';
                      icon = <ShieldCheck className="w-3.5 h-3.5 text-[#F4511E]" />;
                    } else if (log.action === 'DOCUMENT_PRINTED' || log.action === 'PRINT') {
                      badgeColor = 'bg-neutral-800 text-neutral-200 border-neutral-600';
                      icon = <Printer className="w-3.5 h-3.5 text-neutral-300" />;
                    } else if (log.action === 'BKK_REJECTED' || log.action === 'REJECT') {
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

          {/* BOTTOM CONTROLS (Keep existing Print functionality) */}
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

      {/* Confirmation Modal for Step 1 (Journal Program) / Step 2 (Financial Management Program) */}
      <Modal
        isOpen={Boolean(confirmUploadStep)}
        onClose={() => !isExecutingCommand && setConfirmUploadStep(null)}
        title={
          confirmUploadStep === 'journal'
            ? tr('Konfirmasi Upload ke Program Jurnal', 'Confirm Upload to Journal Program')
            : tr('Konfirmasi Upload ke Program Manajemen Keuangan', 'Confirm Upload to Financial Management Program')
        }
        subtitle={`${bkkItem.kodeTransaksi || bkkItem.id} • ${bkkItem.perusahaan || '-'}`}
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
              {confirmUploadStep === 'finance'
                ? tr(
                  'Jalankan perintah upload data Cashout ini ke Program Manajemen Keuangan? Setelah berhasil, tombol Upload ke Program Jurnal akan diaktifkan.',
                  'Execute the command to upload this Cashout to the Financial Management Program? Once completed, the Upload to Journal Program button will be enabled.'
                )
                : tr(
                  'Jalankan perintah upload data Cashout ini ke Program Jurnal? Setelah berhasil, Cashout akan masuk ke antrean Approval Super Admin.',
                  'Execute the command to upload this Cashout to the Journal Program? Once completed, this Cashout will enter the Super Admin Approval queue.'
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
              data-testid="bkk-confirm-upload-command-btn"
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
