import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import Breadcrumbs from '../../components/layout/Breadcrumbs';
import {
  ArrowLeft,
  Trash2,
  Info,
  RotateCw,
  CheckCircle2,
  Clock,
  Search,
  X,
  FileText,
  BookOpen,
  Receipt,
  Plus,
  ChevronDown,
  ChevronUp,
  User,
  ListFilter,
  Filter,
  Calendar,
  Lock,
  ShieldCheck,
  AlertTriangle,
  Check,
  Printer,
  Upload,
  LayoutList,
  LayoutGrid,
  Building2,
  Clock,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { useApp } from '../../context/AppContext';
import { formatCurrency } from '../../utils/formatters';
import { Modal, Button, Card, Badge, SearchBar, Checkbox, IndeterminateCheckbox, Select } from '../../components/ui';
import BkkPrintModal from '../../components/bkk/BkkPrintModal';
import BkkDetailWorkflowModal from '../../components/bkk/BkkDetailWorkflowModal';

// ─────────────────────────────────────────────────────────────────────────────
// Binary Icon (1011 / 001) matching reference screenshot
// ─────────────────────────────────────────────────────────────────────────────
function BinaryIcon({ className = 'text-neutral-500' }) {
  return (
    <div className={`font-mono text-[9px] font-bold leading-[9px] tracking-tighter select-none ${className}`}>
      <div>1011</div>
      <div>001</div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Status Badge Helper
// ─────────────────────────────────────────────────────────────────────────────
function getBkkStatusBadge(item, tr) {
  const isV2 = item.version === 2 || item.isRevision === 1;
  const s = String(item.status || '').toLowerCase();
  const isPaid = s === 'paid' || item.statusBayar === 'Lunas';
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {isV2 && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-500/20 text-purple-300 border border-purple-500/40 text-[10px] font-mono font-bold shrink-0" title={tr(`Adendum revisi selisih pengiriman final (Parent: ${item.parentDocId || '-'})`, `Final delivery variance addendum revision (Parent: ${item.parentDocId || '-'})`)}>
          <span>{tr('V2 ADENDUM', 'V2 ADDENDUM')}</span>
        </span>
      )}
      {isPaid ? (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] font-mono font-bold shrink-0">
          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
          <span>{tr('LUNAS', 'PAID')}</span>
        </span>
      ) : s === 'pending_verification' ? (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#F4511E]/15 text-orange-400 border border-[#F4511E]/30 text-[10px] font-mono font-bold shrink-0">
          <ShieldCheck className="w-3 h-3 text-orange-400" />
          <span>{tr('VERIFIKASI', 'VERIFICATION')}</span>
        </span>
      ) : s === 'revision_required' ? (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-400 border border-rose-500/30 text-[10px] font-mono font-bold shrink-0">
          <RotateCw className="w-3 h-3 text-rose-400" />
          <span>{tr('REVISI TTD', 'SIGN REVISION')}</span>
        </span>
      ) : s === 'approved' ? (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-400 border border-blue-500/30 text-[10px] font-mono font-bold shrink-0">
          <Printer className="w-3 h-3 text-blue-400" />
          <span>{tr('SIAP CETAK', 'READY TO PRINT')}</span>
        </span>
      ) : s === 'rejected' || s === 'ditolak' ? (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-400 border border-rose-500/30 text-[10px] font-mono font-bold shrink-0">
          <X className="w-3 h-3 text-rose-400" />
          <span>{tr('DITOLAK', 'REJECTED')}</span>
        </span>
      ) : s === 'pending' || s === 'pending_approval' || s === 'menunggu_approval' ? (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[10px] font-mono font-bold shrink-0">
          <Clock className="w-3 h-3 text-amber-400" />
          <span>{tr('APPROVAL', 'APPROVAL')}</span>
        </span>
      ) : ['pending', 'pending_approval', 'menunggu_approval'].includes(s) ? (
        item.hasSignedDocument || item.latestDocument || (item.documents && item.documents.length > 0) ? (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[10px] font-mono font-bold shrink-0">
            <Clock className="w-3 h-3 text-amber-400" />
            <span>MENUNGGU APPROVAL</span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-400 border border-cyan-500/30 text-[10px] font-mono font-bold shrink-0">
            <Printer className="w-3 h-3 text-cyan-400" />
            <span>SIAP CETAK &amp; UPLOAD</span>
          </span>
        )
      ) : (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[10px] font-mono font-bold shrink-0">
          <Lock className="w-3 h-3 text-amber-400" />
          <span>{tr('TERKUNCI', 'LOCKED')}</span>
        </span>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// CashOutCard (Balanced, Symmetrical Medium-Sized Layout)
// ─────────────────────────────────────────────────────────────────────────────
<<<<<<< HEAD
function CashOutCard({ item, onDelete, onInfo, canDelete = true, viewMode = 'list', tr }) {
=======
function CashOutCard({ item, onDelete, onInfo, onPrint, canDelete = true, viewMode = 'list' }) {
  const statusStr = String(item.status || '').toLowerCase();
  const canPrint =
    ['pending', 'pending_approval', 'menunggu_approval', 'approved', 'pending_verification', 'revision_required', 'paid'].includes(statusStr) ||
    String(item.statusBayar || '').toLowerCase() === 'lunas';
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
  const volumeNum = Number(item.volume ?? item.kubikasi) || 0;
  const formattedVolume = volumeNum.toFixed(2);
  const rawSatuan = item.satuan || 'm3';
  const satuan = rawSatuan === 'm3' ? 'm³' : rawSatuan;
  const material = (item.material || 'SIRTU')
    .replace(/\s*\(Curah\)/i, '')
    .replace(/\s*\(Padat\)/i, '');

  const dateDisplay = item.tanggal || (item.timestamp ? String(item.timestamp).slice(0, 10) : '-');
  const amountFormatted = `IDR ${(Number(item.amount) || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

  const docCode = item.kodeTransaksi || item.nomorRO || '-';
  const companyName = item.customer || item.perusahaan || '-';
  const supplierName = item.perusahaan;
  const journals = Array.isArray(item.journals) ? item.journals : [];
  const [showJournalsDropdown, setShowJournalsDropdown] = useState(false);
  const [openJurnalGiIds, setOpenJurnalGiIds] = useState(() => new Set());

  const toggleJurnalGi = (e, jId) => {
    e.stopPropagation();
    setOpenJurnalGiIds((prev) => {
      const next = new Set(prev);
      if (next.has(jId)) next.delete(jId);
      else next.add(jId);
      return next;
    });
  };

  const statusBadge = getBkkStatusBadge(item, tr);

  // ── GRID VIEW CARD (Symmetrical, Equal-height, Clean proportions)
  if (viewMode === 'grid') {
    return (
      <div
        onClick={onInfo}
        className="rounded-xl border border-[#22262B] hover:border-[#383E48] bg-[#121417] hover:bg-[#15171B] p-4 transition-all duration-200 select-none cursor-pointer flex flex-col justify-between group shadow-sm hover:shadow-md"
      >
        {/* Top Header: Code & Status */}
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#20242A]">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span
              className="font-mono text-xs font-bold text-neutral-200 bg-[#181B1F] border border-[#282D34] px-2.5 py-1 rounded-md tracking-tight truncate"
              title={docCode}
            >
              {docCode}
            </span>
            {item.parentDocId && (
              <span className="text-[10px] text-purple-400 font-mono truncate" title={tr(`Adendum selisih dari: ${item.parentDocId}`, `Variance addendum from: ${item.parentDocId}`)}>
                &rarr; {tr('Induk:', 'Parent:')} {item.parentDocId}
              </span>
            )}
          </div>
          <div className="shrink-0">{statusBadge}</div>
        </div>

        {/* Middle Body: Entity & Order Details */}
        <div className="py-3.5 space-y-3 flex-1 flex flex-col justify-between">
          {/* Companies (Customer & Supplier) */}
          <div className="space-y-1.5">
            <div>
              <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-500 block">
                {tr('Pelanggan (Customer)', 'Customer')}
              </span>
              <div
                className="font-bold text-sm text-white truncate group-hover:text-[#F4511E] transition-colors leading-snug mt-0.5"
                title={companyName}
              >
                {companyName}
              </div>
            </div>

            <div>
              <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-500 block">
                {tr('Supplier Vendor', 'Vendor Supplier')}
              </span>
              <div
                className="text-xs text-neutral-300 truncate leading-snug mt-0.5 font-medium"
                title={supplierName || '-'}
              >
                {supplierName || '-'}
              </div>
            </div>
          </div>

          {/* Symmetrical 2x2 Specs Grid */}
          <div className="grid grid-cols-2 gap-2 font-mono text-xs pt-1">
            <div className="bg-[#16191D] p-2 rounded-lg border border-[#22262B]">
              <span className="text-[10px] text-neutral-500 block uppercase font-medium">{tr('Nomor RO', 'RO Number')}</span>
              <span className="text-neutral-200 font-semibold truncate block mt-0.5" title={item.nomorRO || '-'}>
                {item.nomorRO || '-'}
              </span>
            </div>

            <div className="bg-[#16191D] p-2 rounded-lg border border-[#22262B]">
              <span className="text-[10px] text-neutral-500 block uppercase font-medium">{tr('Volume', 'Volume')}</span>
              <span className="text-neutral-200 font-semibold truncate block mt-0.5" title={`${formattedVolume} ${satuan}`}>
                {formattedVolume} {satuan}
              </span>
            </div>

            <div className="bg-[#16191D] p-2 rounded-lg border border-[#22262B]">
              <span className="text-[10px] text-neutral-500 block uppercase font-medium">{tr('Material', 'Material')}</span>
              <span className="text-neutral-200 font-semibold truncate block mt-0.5 uppercase" title={material || 'SIRTU'}>
                {material || 'SIRTU'}
              </span>
            </div>

            <div className="bg-[#16191D] p-2 rounded-lg border border-[#22262B]">
              <span className="text-[10px] text-neutral-500 block uppercase font-medium">{tr('Tanggal', 'Date')}</span>
              <span className="text-neutral-200 font-semibold truncate block mt-0.5" title={dateDisplay}>
                {dateDisplay}
              </span>
            </div>
          </div>

          {journals.length > 0 && (
            <div className="pt-1 font-mono text-[11px]">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowJournalsDropdown((p) => !p);
                }}
                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#16191D] border border-[#22262B] hover:border-neutral-600 text-neutral-300 cursor-pointer transition-colors"
              >
                <span className="text-[10px] uppercase tracking-wider text-neutral-400">
                  {tr('Jurnal Termasuk', 'Included Journals')} ({journals.length})
                </span>
                <ChevronDown className={`w-3.5 h-3.5 text-neutral-400 transition-transform ${showJournalsDropdown ? 'rotate-180' : ''}`} />
              </button>

              {showJournalsDropdown && (
                <div className="mt-1.5 space-y-1">
                  {journals.map((j) => {
                    const isGiOpen = openJurnalGiIds.has(j.jurnalId);
                    return (
                      <div key={j.jurnalId} className="bg-[#16191D] border border-[#24282E] rounded-lg px-2 py-1.5 space-y-1">
                        <button
                          type="button"
                          onClick={(e) => toggleJurnalGi(e, j.jurnalId)}
                          className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                        >
                          <span className="text-white font-semibold">{j.tanggal}</span>
                          <span className="flex items-center gap-1 text-amber-400">
                            <span>{j.giCount ?? (j.gis?.length || 0)} GI &bull; {Number(j.totalVolume || 0).toFixed(2)} m³</span>
                            <ChevronDown className={`w-3 h-3 text-neutral-400 transition-transform ${isGiOpen ? 'rotate-180' : ''}`} />
                          </span>
                        </button>
                        {isGiOpen && Array.isArray(j.gis) && j.gis.length > 0 && (
                          <div className="pt-1 border-t border-[#1F2328] space-y-0.5 text-[10px] text-neutral-400">
                            {j.gis.map((g, giIdx) => (
                              <div key={g.id || giIdx} className="flex items-center justify-between gap-2">
                                <span className="truncate">
                                  {g.nopol} &bull; {g.materialNama}
                                  {g.nomorNota ? ` (${tr('Nota:', 'Ticket:')} ${g.nomorNota})` : ''}
                                </span>
                                <span className="text-neutral-200 shrink-0">{Number(g.volume || 0).toFixed(2)} m³</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bottom Footer: Amount & Actions */}
        <div className="pt-3 border-t border-[#20242A] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[10px] text-neutral-500 font-mono uppercase tracking-wider block">
              {tr('Total Kas Keluar', 'Total Cash Out')}
            </span>
            <div className="text-base sm:text-lg font-black font-mono text-white tracking-tight leading-none mt-1 truncate">
              {amountFormatted}
            </div>

          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (canPrint && onPrint) onPrint();
              }}
              disabled={!canPrint}
              className={`h-8 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                canPrint
                  ? 'bg-[#181B1E] hover:bg-[#252A30] border-[#2A2E35] hover:border-neutral-500 text-neutral-300 hover:text-white cursor-pointer'
                  : 'bg-[#15171A] border-[#202327] text-neutral-600 cursor-not-allowed opacity-50'
              }`}
              title={canPrint ? 'Cetak Dokumen Cash Out' : 'Cash Out ditolak atau ditarik tidak dapat dicetak'}
            >
              <Printer className="w-3.5 h-3.5 text-[#F4511E]" />
              <span className="hidden sm:inline">Cetak</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onInfo();
              }}
              className="h-8 px-3 rounded-lg bg-[#181B1E] hover:bg-[#252A30] border border-[#2A2E35] hover:border-neutral-500 text-neutral-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              title={tr('Rincian Finansial', 'Financial Details')}
            >
              <Info className="w-3.5 h-3.5 text-[#F4511E]" />
              <span>{tr('Detail', 'Details')}</span>
            </button>

            {canDelete && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete();
                }}
                className="h-8 w-8 rounded-lg bg-[#181B1E] hover:bg-rose-500/10 border border-[#2A2E35] hover:border-rose-500/40 text-neutral-400 hover:text-[#F4511E] flex items-center justify-center transition-colors cursor-pointer"
                title={tr('Hapus Cash Out', 'Delete Cash Out')}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ── LIST VIEW CARD (Balanced Architectural 2-Column Layout)
  return (
    <div
      onClick={onInfo}
      className="rounded-xl border border-[#22262B] hover:border-[#383E48] bg-[#121417] hover:bg-[#15171B] p-4 transition-all duration-200 select-none cursor-pointer group shadow-sm hover:shadow-md"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Left Section: Information & Specifications */}
        <div className="min-w-0 flex-1 space-y-2.5">
          {/* Row 1: Code + Status Badge + Date */}
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="font-mono text-xs font-bold text-neutral-200 bg-[#181B1F] border border-[#282D34] px-2.5 py-1 rounded-md tracking-tight">
              {docCode}
            </span>
            {item.parentDocId && (
              <span className="text-[10px] text-purple-400 font-mono" title={tr(`Adendum selisih dari: ${item.parentDocId}`, `Variance addendum from: ${item.parentDocId}`)}>
                ({tr('Induk:', 'Parent:')} {item.parentDocId})
              </span>
            )}
            {statusBadge}
            <span className="inline-flex items-center gap-1 text-[11px] font-mono text-neutral-400">
              <Calendar className="w-3 h-3 text-neutral-500" />
              <span>{dateDisplay}</span>
            </span>
          </div>

          {/* Row 2: Customer Company Name & Supplier Vendor */}
          <div className="space-y-1">
            <h3
              className="font-bold text-sm sm:text-base text-white truncate max-w-xl group-hover:text-[#F4511E] transition-colors leading-snug"
              title={companyName}
            >
              {companyName}
            </h3>
            <div className="flex items-center gap-1.5 text-xs text-neutral-400 truncate">
              <Building2 className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
              <span>{tr('Vendor:', 'Vendor:')}</span>
              <span className="text-neutral-200 font-medium truncate" title={supplierName || '-'}>
                {supplierName || '-'}
              </span>
            </div>
          </div>

          {/* Row 3: Standardized Badges for Order Specs */}
          <div className="flex items-center gap-2 flex-wrap text-xs font-mono">
            <span className="inline-flex items-center gap-1.5 bg-[#16191D] border border-[#24282E] px-2.5 py-0.5 rounded-md text-neutral-300">
              <span className="text-neutral-500">RO:</span>
              <strong className="text-white font-semibold">{item.nomorRO || '-'}</strong>
            </span>

            {item.poNumber && item.poNumber !== '-' && (
              <span className="inline-flex items-center gap-1.5 bg-[#16191D] border border-[#24282E] px-2.5 py-0.5 rounded-md text-neutral-300">
                <span className="text-neutral-500">PO:</span>
                <strong className="text-white font-semibold">{item.poNumber}</strong>
              </span>
            )}

            <span className="inline-flex items-center gap-1.5 bg-[#16191D] border border-[#24282E] px-2.5 py-0.5 rounded-md text-neutral-300">
              <span className="text-neutral-500">Vol:</span>
              <strong className="text-white font-semibold">{formattedVolume} {satuan}</strong>
            </span>

            <span className="inline-flex items-center gap-1.5 bg-[#16191D] border border-[#24282E] px-2.5 py-0.5 rounded-md text-neutral-300 uppercase">
              <span className="text-neutral-500">Mat:</span>
              <strong className="text-white font-semibold">{material || 'SIRTU'}</strong>
            </span>

            {journals.length > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowJournalsDropdown((p) => !p);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border transition-colors cursor-pointer ${
                  showJournalsDropdown
                    ? 'bg-[#F4511E]/15 border-[#F4511E]/40 text-[#F4511E]'
                    : 'bg-[#16191D] border-[#24282E] hover:border-neutral-500 text-neutral-300'
                }`}
                title={tr('Klik untuk melihat daftar Jurnal & GI', 'Click to view Journals & GI list')}
              >
                <span className="text-neutral-500">{tr('Jurnal:', 'Journals:')}</span>
                <strong className="text-white font-semibold">{journals.length}</strong>
                <ChevronDown className={`w-3 h-3 transition-transform ${showJournalsDropdown ? 'rotate-180' : ''}`} />
              </button>
            )}
          </div>

          {/* Collapsible Journals & GIs Dropdown */}
          {journals.length > 0 && showJournalsDropdown && (
            <div className="bg-[#16191D] border border-[#24282E] rounded-lg p-2 space-y-1.5 font-mono text-[11px]">
              {journals.map((j) => {
                const isGiOpen = openJurnalGiIds.has(j.jurnalId);
                return (
                  <div key={j.jurnalId} className="bg-[#121417] border border-[#22262B] rounded-md px-2.5 py-1.5 space-y-1">
                    <button
                      type="button"
                      onClick={(e) => toggleJurnalGi(e, j.jurnalId)}
                      className="w-full flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-white font-bold">{j.tanggal}</span>
                        <span className="px-1.5 py-0.2 rounded text-[9px] bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-bold">
                          {j.statusLock || 'LOCKED'}
                        </span>
                      </div>
                      <span className="flex items-center gap-1.5 text-amber-400 font-semibold">
                        <span>{j.giCount ?? (j.gis?.length || 0)} GI &bull; {Number(j.totalVolume || 0).toFixed(2)} m³</span>
                        <ChevronDown className={`w-3.5 h-3.5 text-neutral-400 transition-transform ${isGiOpen ? 'rotate-180' : ''}`} />
                      </span>
                    </button>
                    {isGiOpen && Array.isArray(j.gis) && j.gis.length > 0 && (
                      <div className="pt-1 border-t border-[#1F2328] grid grid-cols-1 sm:grid-cols-2 gap-1 text-[10px] text-neutral-400">
                        {j.gis.map((g, giIdx) => (
                          <div
                            key={g.id || giIdx}
                            className="flex items-center justify-between gap-2 bg-[#16191D]/70 px-2 py-1 rounded border border-[#22262B]"
                          >
                            <span className="truncate">
                              <strong className="text-neutral-200">{g.nopol}</strong> &bull; {g.materialNama}
                              {g.nomorNota ? ` • ${tr('Nota:', 'Ticket:')} ${g.nomorNota}` : ''}
                            </span>
                            <span className="text-amber-300 font-semibold shrink-0">
                              {Number(g.volume || 0).toFixed(2)} m³
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Section: Amount & Action Buttons (Architectural Separation) */}
        <div className="flex sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between lg:justify-center gap-3 pt-3 lg:pt-0 border-t lg:border-t-0 border-[#20242A] lg:border-l lg:border-[#20242A] lg:pl-6 shrink-0">
          <div className="text-left lg:text-right">
            <span className="text-[10px] text-neutral-500 uppercase font-mono tracking-wider block">
              {tr('Total Kas Keluar', 'Total Cash Out')}
            </span>
            <div className="text-base sm:text-xl font-black font-mono text-white tracking-tight leading-none mt-1">
              {amountFormatted}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (canPrint && onPrint) onPrint();
              }}
              disabled={!canPrint}
              className={`h-8 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                canPrint
                  ? 'bg-[#181B1E] hover:bg-[#252A30] border-[#2A2E35] hover:border-neutral-500 text-neutral-300 hover:text-white cursor-pointer'
                  : 'bg-[#15171A] border-[#202327] text-neutral-600 cursor-not-allowed opacity-50'
              }`}
              title={canPrint ? 'Cetak Dokumen Cash Out' : 'Cash Out ditolak atau ditarik tidak dapat dicetak'}
            >
              <Printer className="w-3.5 h-3.5 text-[#F4511E]" />
              <span>Cetak</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onInfo();
              }}
              className="h-8 px-3 rounded-lg bg-[#181B1E] hover:bg-[#252A30] border border-[#2A2E35] hover:border-neutral-500 text-neutral-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              title={tr('Rincian Finansial', 'Financial Details')}
            >
              <Info className="w-3.5 h-3.5 text-[#F4511E]" />
              <span>{tr('Detail', 'Details')}</span>
            </button>

            {canDelete && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete();
                }}
                className="h-8 w-8 rounded-lg bg-[#181B1E] hover:bg-rose-500/10 border border-[#2A2E35] hover:border-rose-500/40 text-neutral-400 hover:text-[#F4511E] flex items-center justify-center transition-colors cursor-pointer"
                title={tr('Hapus Cash Out', 'Delete Cash Out')}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Keterangan Type Options
// ─────────────────────────────────────────────────────────────────────────────
const KETERANGAN_TYPES = [
  'general',
  'deduction',
  'addition',
];

// ─────────────────────────────────────────────────────────────────────────────
// BkkPage (Main Page matching Invoice placement layout)
// ─────────────────────────────────────────────────────────────────────────────
export default function BkkPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isSuperAdmin } = useAuth();
  const {
    bkkList,
    fetchBkk,
    createBkk,
    deleteBkk,
    suppliers,
    customers,
    preOrders,
    suratJalanList,
    generateNomorRO,
    rekapanList,
    fetchAvailableOrdersForBkk,
  } = useData();
  const { addToast } = useToast();
  const { language } = useApp();
  const tr = (id, en) => (language === 'en' ? en : id);
  const getKeteranganTypeLabel = (type) => {
    if (type === 'general') return tr('Umum', 'General');
    if (type === 'deduction') return tr('Potongan', 'Deduction');
    if (type === 'addition') return tr('Tambahan', 'Addition');
    return type;
  };

  // ── Tab: 'list' | 'create' (Like Invoice page placement)
  const [activeTab, setActiveTab] = useState(() => {
    const queryTab = new URLSearchParams(location.search).get('tab');
    if (queryTab === 'create' || location.state?.activeTab === 'create' || location.state?.fromRekapan) {
      return 'create';
    }
    return 'list';
  });

  useEffect(() => {
    const queryTab = new URLSearchParams(location.search).get('tab');
    if (queryTab === 'create' || queryTab === 'list') {
      setActiveTab(queryTab);
    } else if (!queryTab && !location.state?.activeTab && !location.state?.fromRekapan) {
      setActiveTab('list');
    }
  }, [location.search, location.state]);

  const switchBkkTab = (nextTab) => {
    setActiveTab(nextTab);
    navigate(`/bkk?tab=${nextTab}`, { replace: true });
  };

  // ── Form State
  const defaultCustomer = useMemo(() => {
    return customers.find((c) => c.name.includes('ASCO') || c.kodePrefix?.includes('ADM 044')) || customers[0] || null;
  }, [customers]);

  const defaultSupplier = useMemo(() => {
    return suppliers.find((s) => s.name.includes('ADITA') || s.rekeningAtasNama?.includes('ADITA')) || suppliers[0] || null;
  }, [suppliers]);

  const [formCustomerId, setFormCustomerId] = useState('');
  const [formSupplierId, setFormSupplierId] = useState('');
  const [formPoNumber, setFormPoNumber] = useState('');
  const [formRoNumber, setFormRoNumber] = useState('');
  const [formMaterial, setFormMaterial] = useState('SIRTU');
  const [formVolume, setFormVolume] = useState(0);
  const [formHargaBeli, setFormHargaBeli] = useState(0);
  const [formAmount, setFormAmount] = useState(0);
  const [formJurnalId, setFormJurnalId] = useState('');
  const [formPreOrderId, setFormPreOrderId] = useState('');
  const [selectedJurnalIds, setSelectedJurnalIds] = useState([]);

  const [keteranganList, setKeteranganList] = useState([
    { id: 1, type: 'general', deskripsi: '' },
  ]);

  // ── Available LOCKED Journal lines that DO NOT have an active BKK yet (live from database)
  const [availableOrders, setAvailableOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadAvailableOrders = useCallback(async (isInitial = false) => {
    if (isInitial || availableOrders.length === 0) {
      setLoadingOrders(true);
    }
    try {
      const orders = await fetchAvailableOrdersForBkk();
      const list = Array.isArray(orders) ? orders : [];
      setAvailableOrders((prev) => {
        if (JSON.stringify(prev) === JSON.stringify(list)) return prev;
        return list;
      });
    } catch (err) {
      console.error('Failed to load available orders:', err);
    } finally {
      setLoadingOrders(false);
    }
  }, [fetchAvailableOrdersForBkk]);

  // Load available orders ONLY when the user is on the create tab
  useEffect(() => {
    if (activeTab === 'create') {
      loadAvailableOrders(true);
    }
  }, [activeTab, loadAvailableOrders]);

  // Step 1: Unique PTs (Customers) that have available LOCKED Journals for BKK
  const availableCustomers = useMemo(() => {
    const map = new Map();
    for (const o of availableOrders) {
      const cid = o.customerId !== undefined && o.customerId !== null ? String(o.customerId) : o.customer;
      if (!cid) continue;
      if (!map.has(cid)) {
        const master = customers.find((c) => String(c.id) === String(o.customerId) || c.name === o.customer);
        map.set(cid, {
          id: master?.id ?? o.customerId ?? cid,
          name: master?.name || o.customer || '-',
          kodePrefix: master?.kodePrefix || '',
          roSet: new Set(),
          jurnalSet: new Set(),
        });
      }
      const entry = map.get(cid);
      if (o.nomorRO) entry.roSet.add(o.nomorRO);
      if (o.jurnalId) entry.jurnalSet.add(o.jurnalId);
    }
    return Array.from(map.values()).map((c) => ({
      ...c,
      roCount: c.roSet.size,
      jurnalCount: c.jurnalSet.size,
    }));
  }, [availableOrders, customers]);

  // Step 2: Unique ROs belonging to the selected PT (Customer)
  const availableRosForCustomer = useMemo(() => {
    if (!formCustomerId) return [];
    const selectedCust = customers.find((c) => String(c.id) === String(formCustomerId));
    const map = new Map();
    for (const o of availableOrders) {
      const matchById = o.customerId !== undefined && o.customerId !== null && String(o.customerId) === String(formCustomerId);
      const matchByName = selectedCust && o.customer && o.customer.toLowerCase() === selectedCust.name.toLowerCase();
      if (!matchById && !matchByName) continue;

      const roKey = o.nomorRO || String(o.preOrderId);
      if (!map.has(roKey)) {
        map.set(roKey, {
          nomorRO: o.nomorRO,
          preOrderId: o.preOrderId,
          poNumber: o.poNumber || '',
          customerId: o.customerId,
          customer: o.customer,
          supplierId: o.supplierId,
          defaultSupplierName: o.defaultSupplierName,
          jurnalSet: new Set(),
          totalVolume: 0,
        });
      }
      const grp = map.get(roKey);
      if (o.jurnalId) grp.jurnalSet.add(o.jurnalId);
      if (o.parentRoMaterialId === null || o.parentRoMaterialId === undefined) {
        grp.totalVolume = Number((grp.totalVolume + (Number(o.totalVolume) || 0)).toFixed(2));
      }
    }
    return Array.from(map.values()).map((r) => ({
      ...r,
      jurnalCount: r.jurnalSet.size,
    }));
  }, [availableOrders, formCustomerId, customers]);

  // Step 4: Available LOCKED Journals for the selected RO (grouped by jurnalId)
  const availableJurnalsForRo = useMemo(() => {
    if (!formRoNumber) return [];
    const map = new Map();
    for (const o of availableOrders) {
      if (o.nomorRO !== formRoNumber) continue;
      const jId = Number(o.jurnalId);
      if (!jId) continue;
      if (!map.has(jId)) {
        map.set(jId, {
          jurnalId: jId,
          tanggalJurnal: o.tanggalJurnal || '-',
          jumlahSj: Number(o.jumlahSj || 0),
          totalVolume: 0,
          totalNominalBeli: 0,
          materials: [],
          jurnalMaterialIds: [],
        });
      }
      const grp = map.get(jId);
      grp.jurnalMaterialIds.push(o.jurnalMaterialId);
      grp.totalNominalBeli += Number(o.nominalBeli || 0);
      if (o.parentRoMaterialId === null || o.parentRoMaterialId === undefined) {
        grp.totalVolume = Number((grp.totalVolume + (Number(o.totalVolume) || 0)).toFixed(2));
        if (Number(o.jumlahSj || 0) > grp.jumlahSj) grp.jumlahSj = Number(o.jumlahSj || 0);
      }
      if (o.material && !grp.materials.includes(o.material)) {
        grp.materials.push(o.material);
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      String(a.tanggalJurnal || '').localeCompare(String(b.tanggalJurnal || '')) || a.jurnalId - b.jurnalId
    );
  }, [availableOrders, formRoNumber]);

  const selectedJurnalsSummary = useMemo(() => {
    const selectedSet = new Set(selectedJurnalIds.map(Number));
    const chosen = availableJurnalsForRo.filter((j) => selectedSet.has(j.jurnalId));
    const totalVolume = Number(chosen.reduce((sum, j) => sum + j.totalVolume, 0).toFixed(2));
    const totalNominalBeli = chosen.reduce((sum, j) => sum + j.totalNominalBeli, 0);
    const mats = [...new Set(chosen.flatMap((j) => j.materials))];
    return {
      count: chosen.length,
      totalVolume,
      totalNominalBeli,
      materialLabel: mats.join(' + ') || formMaterial || 'SIRTU',
    };
  }, [availableJurnalsForRo, selectedJurnalIds, formMaterial]);

  // Current matched journal based on active form numbers
  const currentMatchedJournal = useMemo(() => {
    if (!formRoNumber && !formPoNumber) return null;
    return (
      availableOrders.find((r) => r.nomorRO === formRoNumber) ||
      (rekapanList || []).find(
        (r) =>
          (formRoNumber && r.nomorRO === formRoNumber) ||
          (formPoNumber && formPoNumber !== '-' && r.poNumber === formPoNumber)
      ) ||
      null
    );
  }, [availableOrders, rekapanList, formRoNumber, formPoNumber]);

  const handleSelectCustomer = (custId) => {
    setFormCustomerId(custId);
    setFormRoNumber('');
    setFormPreOrderId('');
    setFormPoNumber('');
    setFormJurnalId('');
    setSelectedJurnalIds([]);
    setFormVolume(0);
    setFormHargaBeli(0);
    setFormAmount(0);
  };

  // Select available RO from dropdown
  const handleSelectCompletedOrder = (roNumber) => {
    if (!roNumber) {
      setFormRoNumber('');
      setFormPoNumber('');
      setFormVolume(0);
      setFormHargaBeli(0);
      setFormAmount(0);
      setFormJurnalId('');
      setFormPreOrderId('');
      setSelectedJurnalIds([]);
      return;
    }

    const matchedRo = availableRosForCustomer.find((r) => r.nomorRO === roNumber);
    const matched = availableOrders.find((r) => r.nomorRO === roNumber) ||
      (rekapanList || []).find((r) => r.nomorRO === roNumber);
    if (!matched && !matchedRo) return;

    setFormRoNumber(roNumber);
    setFormPoNumber((matchedRo?.poNumber || matched?.poNumber || '').trim());
    setFormMaterial(matched?.material || 'SIRTU');
    setFormPreOrderId(matchedRo?.preOrderId || matched?.preOrderId || '');
    setSelectedJurnalIds([]);
    setFormJurnalId('');
    setFormVolume(0);
    setFormHargaBeli(Number(matched?.hargaBeli) || 0);
    setFormAmount(0);

    // Auto-match Supplier
    const supId = matchedRo?.supplierId || matched?.supplierId;
    if (supId) {
      setFormSupplierId(supId);
    } else if (matched?.defaultSupplierName) {
      const s = suppliers.find((x) => x.name.toLowerCase().includes(matched.defaultSupplierName.toLowerCase()));
      if (s) setFormSupplierId(s.id);
    }
  };

  const handleToggleJurnal = (jurnalId) => {
    const idNum = Number(jurnalId);
    setSelectedJurnalIds((prev) =>
      prev.includes(idNum) ? prev.filter((id) => id !== idNum) : [...prev, idNum]
    );
  };

  const handleSelectAllJurnals = () => {
    if (selectedJurnalIds.length === availableJurnalsForRo.length) {
      setSelectedJurnalIds([]);
    } else {
      setSelectedJurnalIds(availableJurnalsForRo.map((j) => j.jurnalId));
    }
  };

  useEffect(() => {
    if (!formSupplierId && defaultSupplier) {
      setFormSupplierId(defaultSupplier.id);
    }
  }, [defaultSupplier, formSupplierId]);

  // Handle incoming order state (e.g. from RekapanPage) - Run only once per navigation
  const locationOrderHandledRef = useRef(false);
  useEffect(() => {
    if (location.state?.order && !locationOrderHandledRef.current) {
      locationOrderHandledRef.current = true;
      const o = location.state.order;
      if (o.customerId) {
        setFormCustomerId(o.customerId);
      } else if (o.customer) {
        const c = customers.find((x) => x.name.toLowerCase().includes(o.customer.toLowerCase()));
        if (c) setFormCustomerId(c.id);
      }
      if (o.nomorRO) setFormRoNumber(o.nomorRO);
      setFormPoNumber((o.poNumber && !String(o.poNumber).startsWith('RO-') ? o.poNumber : '') || '');
      if (o.material) setFormMaterial(o.material);
      if (o.id) {
        setFormJurnalId(o.id);
        setSelectedJurnalIds([Number(o.id)].filter((x) => Number.isFinite(x)));
      }
      if (o.preOrderId) setFormPreOrderId(o.preOrderId);

      const matchedPo = (preOrders || []).find(
        (p) => (o.preOrderId && String(p.id) === String(o.preOrderId)) || (o.nomorRO && p.nomorRO === o.nomorRO)
      );
      const resolvedSupId = o.supplierId || matchedPo?.supplierId;
      if (resolvedSupId) {
        setFormSupplierId(resolvedSupId);
      }

      if (location.state?.fromRekapan || location.state?.activeTab === 'create') {
        setActiveTab('create');
      }
    }
  }, [location.state, customers, preOrders]);

  // Selected entities derived
  const selectedCustomer = useMemo(() => {
    return customers.find((c) => c.id === formCustomerId) || null;
  }, [customers, formCustomerId]);

  const selectedSupplier = useMemo(() => {
    return suppliers.find((s) => s.id === formSupplierId) || null;
  }, [suppliers, formSupplierId]);

  // Auto-filled bank & receiver data from selected supplier
  const nomorRekeningDisplay = selectedSupplier
    ? `${selectedSupplier.bank} - ${selectedSupplier.noRekening}`
    : '';
  const rekeningAtasNamaDisplay = selectedSupplier?.rekeningAtasNama || '';
  const penerimaDisplay = selectedSupplier?.penerima || '';

  // ── List & Search Filter State
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchFilter, setSearchFilter] = useState('');
  const [viewMode, setViewMode] = useState(() => {
    try {
      return localStorage.getItem('bkk_view_mode') || 'list';
    } catch (e) {
      return 'list';
    }
  });

  const handleSetViewMode = (mode) => {
    setViewMode(mode);
    try {
      localStorage.setItem('bkk_view_mode', mode);
    } catch (e) {}
  };

  // Counts by status
  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let verification = 0;
    let revision = 0;
    let paid = 0;

    bkkList.forEach((b) => {
      const s = String(b.status || '').toLowerCase();
      if (s === 'paid' || b.statusBayar === 'Lunas') paid++;
      else if (s === 'pending_verification') verification++;
      else if (s === 'revision_required') revision++;
      else if (s === 'approved') approved++;
      else if (s === 'pending' || s === 'pending_approval' || s === 'menunggu_approval') pending++;
    });

    return {
      pending,
      approved,
      verification,
      revision,
      paid,
      all: bkkList.length,
    };
  }, [bkkList]);

  // ── Modals
  const [workflowModalItem, setWorkflowModalItem] = useState(null);
  const [printModalItem, setPrintModalItem] = useState(null);
  const [deleteConfirmItem, setDeleteConfirmItem] = useState(null);
  const [deleteNoteTarget, setDeleteNoteTarget] = useState(null);

  // ── Reset handlers
  const handleResetCustomer = () => {
    setFormCustomerId('');
    addToast(tr('Pilihan pelanggan di-reset', 'Customer selection reset'), 'info');
  };

  const handleResetSupplier = () => {
    setFormSupplierId('');
    addToast(tr('Pilihan supplier di-reset', 'Supplier selection reset'), 'info');
  };

  const handleResetList = () => {
    setSearchFilter('');
    setStatusFilter('ALL');
    addToast(tr('Filter daftar berhasil di-reset', 'List filters reset'), 'info');
  };

  // ── Keterangan list handlers
  const handleAddKeterangan = () => {
    setKeteranganList((prev) => [
      ...prev,
      { id: Date.now(), type: 'general', deskripsi: '' },
    ]);
  };

  const handleRemoveKeterangan = (id) => {
    const target = keteranganList.find((k) => k.id === id);
    if (target && target.deskripsi && target.deskripsi.trim()) {
      setDeleteNoteTarget(target);
      return;
    }
    executeRemoveKeterangan(id);
  };

  const executeRemoveKeterangan = (id) => {
    if (keteranganList.length <= 1) {
      setKeteranganList([{ id: Date.now(), type: 'general', deskripsi: '' }]);
      setDeleteNoteTarget(null);
      return;
    }
    setKeteranganList((prev) => prev.filter((k) => k.id !== id));
    setDeleteNoteTarget(null);
  };

  const handleUpdateKeterangan = (id, field, value) => {
    setKeteranganList((prev) =>
      prev.map((k) => (k.id === id ? { ...k, [field]: value } : k))
    );
  };

  // ── Submit Buat Cash Out (Multi-Journal LOCKED selection)
  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!formCustomerId) {
      addToast(tr('Silakan pilih PT (Customer) terlebih dahulu.', 'Please select a Customer first.'), 'error');
      return;
    }

    if (!formRoNumber || !formPreOrderId) {
      addToast(tr('Silakan pilih Nomor RO terlebih dahulu.', 'Please select an RO Number first.'), 'error');
      return;
    }

    if (selectedJurnalIds.length === 0) {
      addToast(tr('Pilih minimal 1 Jurnal yang sudah berstatus LOCKED untuk diajukan BKK.', 'Select at least 1 LOCKED Journal to submit a BKK.'), 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const sup = selectedSupplier;
      const cust = selectedCustomer;
      const keteranganText = keteranganList
        .filter((k) => k.deskripsi)
        .map((k) => `[${k.type}] ${k.deskripsi}`)
        .join(' | ');

      const today = new Date().toISOString().split('T')[0];
      const resolvedVol = selectedJurnalsSummary.totalVolume;
      const resolvedAmount = selectedJurnalsSummary.totalNominalBeli;

      const newBkkData = {
        roId: Number(formPreOrderId),
        jurnalIds: selectedJurnalIds.map(Number),
        tanggal: today,
        timestamp: `${today} ${new Date().toTimeString().slice(0, 8)}`,
        supplierId: formSupplierId,
        penerima: sup?.penerima || sup?.name || '-',
        perusahaan: sup?.name || '-',
        rekeningTujuan: nomorRekeningDisplay
          ? `${nomorRekeningDisplay} a/n ${rekeningAtasNamaDisplay}`
          : '-',
        rekeningAtasNama: rekeningAtasNamaDisplay,
        customerId: formCustomerId,
        customer: cust?.name || currentMatchedJournal?.customer || '-',
        poNumber: formPoNumber.trim() || null,
        nomorRO: formRoNumber || currentMatchedJournal?.nomorRO,
        jurnalId: selectedJurnalIds[0] || null,
        preOrderId: Number(formPreOrderId),
        material: selectedJurnalsSummary.materialLabel,
        volume: resolvedVol,
        kubikasi: resolvedVol,
        satuan: currentMatchedJournal?.satuan || 'm³',
        amount: resolvedAmount,
        subDetail: keteranganText || `${cust?.name || currentMatchedJournal?.customer || 'Customer'} (${formRoNumber})`,
        statusBayar: 'Belum Dibayar',
        status: 'MENUNGGU_APPROVAL',
        periode: today.slice(0, 7),
      };

      const res = await createBkk(newBkkData);
      if (res?.success) {
        setFormRoNumber('');
        setFormPoNumber('');
        setFormVolume(0);
        setFormHargaBeli(0);
        setFormAmount(0);
        setFormJurnalId('');
        setFormPreOrderId('');
        setSelectedJurnalIds([]);
        await loadAvailableOrders(true);
        switchBkkTab('list');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const canDeleteBkkItem = (item) => {
    if (!isSuperAdmin || !item) return false;
    const s = String(item.status || '').toLowerCase();
    const isApprovedOrLunas =
      s === 'approved' ||
      s === 'paid' ||
      s === 'lunas' ||
      s === 'pending_verification' ||
      s === 'revision_required' ||
      item.statusBayar === 'Lunas';
    return !isApprovedOrLunas;
  };

  // ── Filtered BKK items
  const filteredBkk = useMemo(() => {
    return bkkList.filter((item) => {
      // Free text search
      const q = (searchFilter || '').toLowerCase().trim();
      const matchSearch =
        !q ||
        (item.kodeTransaksi && item.kodeTransaksi.toLowerCase().includes(q)) ||
        (item.nomorRO && item.nomorRO.toLowerCase().includes(q)) ||
        (item.poNumber && item.poNumber.toLowerCase().includes(q)) ||
        (item.perusahaan && item.perusahaan.toLowerCase().includes(q)) ||
        (item.customer && item.customer.toLowerCase().includes(q)) ||
        (item.material && item.material.toLowerCase().includes(q)) ||
        (item.subDetail && item.subDetail.toLowerCase().includes(q)) ||
        (item.penerima && item.penerima.toLowerCase().includes(q));

      // Status filter
      const s = String(item.status || '').toLowerCase();
      const isPaid = s === 'paid' || item.statusBayar === 'Lunas';

      const matchStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'PENDING' && (s === 'pending' || s === 'pending_approval' || s === 'menunggu_approval')) ||
        (statusFilter === 'APPROVED' && s === 'approved') ||
        (statusFilter === 'VERIFIKASI' && s === 'pending_verification') ||
        (statusFilter === 'REVISI' && s === 'revision_required') ||
        (statusFilter === 'LUNAS' && isPaid);

      return matchSearch && matchStatus;
    });
  }, [bkkList, searchFilter, statusFilter]);

  

  return (
    <div className="space-y-4 w-full pb-32">
      {/* ── TOP HEADER WITH TAB SWITCHER (Identical placement to Invoice page) ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#24282C]">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              if (window.history.length > 1) {
                navigate(-1);
              } else {
                navigate('/');
              }
            }}
            className="w-8 h-8 flex items-center justify-center rounded-full text-neutral-300 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
            title={tr('Kembali', 'Back')}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-white tracking-tight">
              {activeTab === 'list' ? tr('Daftar Bukti Kas Keluar', 'Cash Out List') : tr('Buat Bukti Kas Keluar', 'Create Cash Out')}
            </h1>
            <p className="text-[11px] text-neutral-400">
              {activeTab === 'list'
                ? tr('Daftar bukti kas keluar ke pemasok & pelunasan kas operasional', 'List of cash out disbursements to suppliers & operational cash settlements')
                : tr('Formulir pengeluaran kas pemasok & operasional tambang', 'Supplier cash disbursement & mining operational expense form')}
            </p>
          </div>
        </div>
      </div>

      <Breadcrumbs className="mb-0" />

      {/* ════════════════════════════════════════════════════════════════════════
          VIEW 1 — DAFTAR BKK (List of Cash Out transactions)
         ════════════════════════════════════════════════════════════════════════ */}
      {activeTab === 'list' && (
        <div className="space-y-3">
          {/* ── Toolbar Row 1: count + icon buttons ── */}
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] text-neutral-400 font-mono">
              {tr('Total', 'Total')} {filteredBkk.length} {tr('Bukti Kas Keluar (BKK)', 'Cash-Out Vouchers (BKK)')}
            </span>

            <div className="flex items-center gap-1">
              {/* Status cycle filter */}
              <button
                type="button"
                onClick={() =>
                  setStatusFilter((p) =>
                    p === 'ALL'
                      ? 'PENDING'
                      : p === 'PENDING'
                      ? 'APPROVED'
                      : p === 'APPROVED'
                      ? 'VERIFIKASI'
                      : p === 'VERIFIKASI'
                      ? 'REVISI'
                      : p === 'REVISI'
                      ? 'LUNAS'
                      : 'ALL'
                  )
                }
                className={`w-8 h-8 flex items-center justify-center rounded-full transition-colors cursor-pointer ${statusFilter !== 'ALL'
                  ? 'bg-[#F4511E]/20 text-[#F4511E]'
                  : 'text-neutral-300 hover:text-white hover:bg-neutral-800'
                  }`}
                title={tr(`Filter Status: ${statusFilter}`, `Status Filter: ${statusFilter}`)}
              >
                <Filter className="w-4 h-4" />
              </button>

              {/* Date button */}
              <button
                type="button"
                onClick={() => addToast(tr('Pilih rentang tanggal transaksi kas keluar', 'Select cash-out transaction date range'), 'info')}
                className="w-8 h-8 flex items-center justify-center rounded-full text-neutral-300 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
                title={tr('Rentang Tanggal', 'Date Range')}
              >
                <Calendar className="w-4 h-4" />
              </button>

              {/* Refresh */}
              <button
                type="button"
                onClick={handleResetList}
                className="w-8 h-8 flex items-center justify-center rounded-full text-neutral-300 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
                title={tr('Refresh Data', 'Refresh Data')}
              >
                <RotateCw className="w-4 h-4" />
              </button>

              {/* View Mode Toggle: List / Grid */}
              <div className="flex items-center bg-[#131518] p-0.5 rounded-xl border border-[#25292E] gap-1 shadow-xs ml-1.5">
                <button
                  type="button"
                  onClick={() => handleSetViewMode('list')}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer ${
                    viewMode === 'list'
                      ? 'bg-[#F4511E] text-white shadow-xs'
                      : 'text-neutral-400 hover:text-white hover:bg-neutral-800/60'
                  }`}
                  title={tr('Tampilan List', 'List View')}
                >
                  <LayoutList className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">List</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSetViewMode('grid')}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer ${
                    viewMode === 'grid'
                      ? 'bg-[#F4511E] text-white shadow-xs'
                      : 'text-neutral-400 hover:text-white hover:bg-neutral-800/60'
                  }`}
                  title={tr('Tampilan Grid', 'Grid View')}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Grid</span>
                </button>
              </div>
            </div>
          </div>

          {/* ── Search Input (Full width, standardized design) ── */}
          <SearchBar
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            onClear={() => setSearchFilter('')}
            placeholder={tr('Ketik nomor transaksi, customer, supplier, material...', 'Type transaction number, customer, supplier, material...')}
            size="md"
          />

          {/* ── Status Chips ── */}
          <div className="flex items-center gap-1.5 px-1 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer whitespace-nowrap ${statusFilter === 'ALL'
                ? 'bg-[#F4511E] text-white shadow-sm'
                : 'bg-[#181B1E] text-neutral-400 hover:text-white border border-[#262A30]'
                }`}
            >
              {tr('SEMUA', 'ALL')} ({counts.all})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('PENDING')}
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${statusFilter === 'PENDING'
                ? 'bg-[#F4511E] text-white shadow-sm'
                : 'bg-[#181B1E] text-neutral-400 hover:text-white border border-[#262A30]'
                }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{tr('APPROVAL', 'APPROVAL')} ({counts.pending})</span>
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('APPROVED')}
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${statusFilter === 'APPROVED'
                ? 'bg-[#F4511E] text-white shadow-sm'
                : 'bg-[#181B1E] text-neutral-400 hover:text-white border border-[#262A30]'
                }`}
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{tr('SIAP CETAK', 'READY TO PRINT')} ({counts.approved})</span>
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('VERIFIKASI')}
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${statusFilter === 'VERIFIKASI'
                ? 'bg-[#F4511E] text-white shadow-sm'
                : 'bg-[#181B1E] text-neutral-400 hover:text-white border border-[#262A30]'
                }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{tr('VERIFIKASI', 'VERIFICATION')} ({counts.verification})</span>
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('REVISI')}
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${statusFilter === 'REVISI'
                ? 'bg-[#F4511E] text-white shadow-sm'
                : 'bg-[#181B1E] text-neutral-400 hover:text-white border border-[#262A30]'
                }`}
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>{tr('REVISI', 'REVISION')} ({counts.revision})</span>
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('LUNAS')}
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${statusFilter === 'LUNAS'
                ? 'bg-[#F4511E] text-white shadow-sm'
                : 'bg-[#181B1E] text-neutral-400 hover:text-white border border-[#262A30]'
                }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{tr('LUNAS', 'PAID')} ({counts.paid})</span>
            </button>
          </div>

          {/* ── BKK Items List ── */}
          {filteredBkk.length === 0 ? (
            <div className="p-8 text-center bg-[#121417] border border-[#20242A] rounded-2xl space-y-3 font-mono">
              <Receipt className="w-10 h-10 text-neutral-500 mx-auto" />
              <div className="text-sm text-neutral-300 font-bold">
                {tr('Tidak ada data Bukti Kas Keluar yang sesuai filter', 'No Cash Out data matches your filters')}
              </div>
              <p className="text-xs text-neutral-500">
                {tr('Coba atur ulang filter pencarian untuk melihat data lainnya.', 'Try resetting search filters to see other records.')}
              </p>
              <div className="flex items-center justify-center gap-2 mt-2">
                <Button size="xs" variant="outline" onClick={handleResetList}>
                  {tr('Atur Ulang Filter', 'Reset Filters')}
                </Button>
              </div>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {filteredBkk.map((item) => (
                <CashOutCard
                  key={item.id}
                  item={item}
                  viewMode="grid"
                  onDelete={() => setDeleteConfirmItem(item)}
                  onInfo={() => setWorkflowModalItem(item)}
<<<<<<< HEAD
                  canDelete={isSuperAdmin}
                  tr={tr}
=======
                  onPrint={() => setPrintModalItem(item)}
                  canDelete={canDeleteBkkItem(item)}
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
                />
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredBkk.map((item) => (
                <CashOutCard
                  key={item.id}
                  item={item}
                  viewMode="list"
                  onDelete={() => setDeleteConfirmItem(item)}
                  onInfo={() => setWorkflowModalItem(item)}
<<<<<<< HEAD
                  canDelete={isSuperAdmin}
                  tr={tr}
=======
                  onPrint={() => setPrintModalItem(item)}
                  canDelete={canDeleteBkkItem(item)}
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════════
          VIEW 2 — BUAT CASH OUT FORM (Slim, Compact, Refined UI)
         ════════════════════════════════════════════════════════════════════════ */}
      {activeTab === 'create' && (
        <div className="max-w-xl mx-auto py-2">
          <Card className="p-4 sm:p-5 bg-[#14171A] border-[#24282C] rounded-2xl shadow-xl space-y-4">

            {/* Header Form */}
            <div className="pb-3 border-b border-[#22262B] flex items-center justify-between">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-white tracking-tight flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-[#F4511E]" />
                  <span>{tr('Formulir Pengajuan BKK (Cash Out)', 'BKK (Cash Out) Submission Form')}</span>
                </h2>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  {tr('Pilih pesanan yang telah komplit 100% untuk pengeluaran kas supplier', 'Select 100% completed orders for supplier cash disbursement')}
                </p>
              </div>
              <Badge variant="outline" size="xs" className="font-mono text-[#F4511E] border-[#F4511E]/30">
                {tr('Alur Sah PT BAS', 'Official PT BAS Flow')}
              </Badge>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-3.5">

              {/* 1. Pilih PT (Customer) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-neutral-300 flex items-center gap-1.5">
                    <span>{tr('1. PT (Customer)', '1. Company (Customer)')}</span>
                    <span className="text-[#F4511E]">*</span>
                  </label>
                  <span className="text-[10px] font-mono text-neutral-500">
                    {loadingOrders && availableOrders.length === 0
                      ? tr('Memuat database...', 'Loading database...')
                      : `${availableCustomers.length} ${tr('PT Tersedia', 'Customers Available')}`}
                  </span>
                </div>

                <Select
                  value={formCustomerId}
                  disabled={loadingOrders && availableOrders.length === 0}
                  onChange={(e) => handleSelectCustomer(e.target.value)}
                  searchPlaceholder={tr('Cari PT / Customer...', 'Search Company / Customer...')}
                  required
                  className="rounded-xl"
                >
                  <option value="">
                    {loadingOrders && availableOrders.length === 0
                      ? tr('— Sedang memeriksa database... —', '— Checking database... —')
                      : availableCustomers.length === 0
                        ? tr('— Tidak ada PT dengan Jurnal LOCKED tersedia —', '— No Customer with LOCKED Journals available —')
                        : tr('— Pilih PT (Customer) —', '— Select Company (Customer) —')}
                  </option>
                  {availableCustomers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.kodePrefix ? `${c.kodePrefix} - ${c.name}` : c.name} ({c.roCount} RO • {c.jurnalCount} {tr('Jurnal', 'Journals')})
                    </option>
                  ))}
                </Select>
              </div>

              {/* 2. Pilih Nomor RO & 3. Nomor PO */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-semibold text-neutral-300">
                      {tr('2. Nomor RO', '2. RO Number')} <span className="text-[#F4511E]">*</span>
                    </label>
                    {formCustomerId && (
                      <span className="text-[10px] font-mono text-neutral-500">
                        {availableRosForCustomer.length} {tr('RO Tersedia', 'ROs Available')}
                      </span>
                    )}
                  </div>
                  <Select
                    value={formRoNumber}
                    disabled={!formCustomerId || availableRosForCustomer.length === 0}
                    onChange={(e) => handleSelectCompletedOrder(e.target.value)}
                    searchPlaceholder={tr('Cari nomor RO...', 'Search RO number...')}
                    required
                    className="rounded-xl"
                  >
                    <option value="">
                      {!formCustomerId
                        ? tr('— Pilih PT terlebih dahulu —', '— Select Customer first —')
                        : availableRosForCustomer.length === 0
                          ? tr('— Tidak ada RO tersedia —', '— No ROs available —')
                          : tr('— Pilih Nomor RO —', '— Select RO Number —')}
                    </option>
                    {availableRosForCustomer.map((ro) => (
                      <option key={ro.nomorRO} value={ro.nomorRO}>
                        {ro.nomorRO} ({ro.jurnalCount} {tr('Jurnal', 'Journals')} • {ro.totalVolume} m³)
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-neutral-400">{tr('3. Nomor PO Customer (Opsional)', '3. Customer PO Number (Optional)')}</label>
                  <input
                    type="text"
                    value={formPoNumber}
                    onChange={(e) => setFormPoNumber(e.target.value)}
                    placeholder={tr('Belum ada PO (dapat diisi manual)', 'No PO yet (can be entered manually)')}
                    disabled={!formRoNumber}
                    className="w-full bg-[#181B1E] text-xs font-mono text-white rounded-xl px-3 py-2 border border-[#2B3037] focus:outline-none focus:border-[#F4511E] disabled:opacity-50"
                  />
                </div>
              </div>

              {/* 4. Pilih Jurnal Harian LOCKED (Multi-Select) */}
              <div className="space-y-2 pt-1 border-t border-[#22262B]">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-neutral-300 flex items-center gap-1.5">
                    <span>{tr('4. Pilih Jurnal Harian (Status LOCKED)', '4. Select Daily Journals (LOCKED Status)')}</span>
                    <span className="text-[#F4511E]">*</span>
                  </label>
                  {availableJurnalsForRo.length > 0 && (
                    <button
                      type="button"
                      onClick={handleSelectAllJurnals}
                      className="text-[11px] text-[#F4511E] hover:underline font-semibold cursor-pointer"
                    >
                      {selectedJurnalIds.length === availableJurnalsForRo.length ? tr('Batal Pilih Semua', 'Deselect All') : tr('Pilih Semua', 'Select All')}
                    </button>
                  )}
                </div>

                {!formRoNumber ? (
                  <div className="p-3 rounded-xl bg-[#181B1E]/60 border border-dashed border-[#2B3037] text-[11px] text-neutral-500 font-mono text-center">
                    {tr('Pilih PT dan Nomor RO terlebih dahulu untuk melihat daftar Jurnal LOCKED yang tersedia.', 'Select a Customer and RO Number first to view available LOCKED Journals.')}
                  </div>
                ) : availableJurnalsForRo.length === 0 ? (
                  <div className="p-3 rounded-xl bg-neutral-900/60 border border-neutral-800 text-[11px] text-neutral-400 flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>{tr('Tidak ada Jurnal LOCKED yang tersisa untuk RO ini (semua sudah masuk BKK atau masih OPEN).', 'No remaining LOCKED Journals for this RO (all are already in a BKK or still OPEN).')}</span>
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                    {availableJurnalsForRo.map((j) => {
                      const isChecked = selectedJurnalIds.includes(j.jurnalId);
                      return (
                        <label
                          key={j.jurnalId}
                          className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border cursor-pointer transition-colors font-mono text-xs ${
                            isChecked
                              ? 'bg-[#F4511E]/10 border-[#F4511E]/50 text-white'
                              : 'bg-[#181B1E] border-[#2B3037] text-neutral-300 hover:border-neutral-600'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => handleToggleJurnal(j.jurnalId)}
                              className="w-4 h-4 accent-[#F4511E] rounded cursor-pointer shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-white">{j.tanggalJurnal}</span>
                                <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-bold">
                                  LOCKED
                                </span>
                                <span className="text-[11px] text-amber-300 font-semibold truncate">
                                  {j.materials.join(' + ')}
                                </span>
                              </div>
                              <div className="text-[11px] text-neutral-400 mt-0.5">
                                {j.jumlahSj} GI &bull; <strong className="text-neutral-200">{j.totalVolume} m³</strong>
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="text-xs font-bold text-[#F4511E]">
                              {formatCurrency(j.totalNominalBeli)}
                            </span>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 5. Supplier & Rekening Pembayaran */}
              <div className="space-y-2 pt-1 border-t border-[#22262B]">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-neutral-400">{tr('Supplier Vendor', 'Vendor Supplier')}</label>
                  <Select
                    value={formSupplierId}
                    onChange={(e) => setFormSupplierId(e.target.value)}
                    searchPlaceholder={tr('Cari supplier...', 'Search supplier...')}
                    required
                    className="rounded-xl"
                  >
                    <option value="">{tr('— Pilih Supplier —', '— Select Supplier —')}</option>
                    {suppliers.filter((s) => s.aktif !== false).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                </div>

                {/* Info Rekening Bank & Penerima (Slim Readonly Card) */}
                <div className="bg-[#181B1E] border border-[#262A30] rounded-xl p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
                  <div>
                    <span className="text-[10px] text-neutral-500 block uppercase">{tr('Rekening Tujuan:', 'Destination Account:')}</span>
                    <span className="text-white font-medium">{nomorRekeningDisplay || '-'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-500 block uppercase">{tr('Atas Nama / Penerima:', 'Account Holder / Recipient:')}</span>
                    <span className="text-white font-medium truncate block">
                      {rekeningAtasNamaDisplay || penerimaDisplay || '-'}
                    </span>
                  </div>
                </div>
              </div>

              {/* 4. Daftar Keterangan (Slim) */}
              <div className="space-y-2 pt-1 border-t border-[#22262B]">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-medium text-neutral-400">{tr('Keterangan Transaksi', 'Transaction Notes')}</label>
                  <button
                    type="button"
                    onClick={handleAddKeterangan}
                    className="text-[11px] text-[#F4511E] hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{tr('Tambah Baris', 'Add Row')}</span>
                  </button>
                </div>

                <div className="space-y-1.5">
                  {keteranganList.map((ket) => (
                    <div key={ket.id} className="flex items-center gap-1.5">
                      <Select
                        value={ket.type}
                        onChange={(e) => handleUpdateKeterangan(ket.id, 'type', e.target.value)}
                        size="sm"
                        containerClassName="w-36 shrink-0"
                        searchPlaceholder={tr('Cari tipe...', 'Search type...')}
                        className="rounded-lg"
                      >
                        {KETERANGAN_TYPES.map((t) => (
                          <option key={t} value={t}>{getKeteranganTypeLabel(t)}</option>
                        ))}
                      </Select>
                      <input
                        type="text"
                        value={ket.deskripsi}
                        onChange={(e) => handleUpdateKeterangan(ket.id, 'deskripsi', e.target.value)}
                        placeholder={tr('Deskripsi keterangan...', 'Note description...')}
                        className="flex-1 bg-[#181B1E] text-white text-xs rounded-lg px-3 py-1.5 border border-[#2B3037] focus:outline-none focus:border-[#F4511E]"
                      />
                      {keteranganList.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveKeterangan(ket.id)}
                          className="w-7 h-7 rounded-lg bg-[#202428] hover:bg-rose-500/20 text-neutral-400 hover:text-rose-400 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                          title={tr('Hapus', 'Remove')}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* 5. Ringkasan Finansial (Slim 3-Column Box) */}
              <div className="p-3 bg-[#181B1E] border border-[#282C33] rounded-xl grid grid-cols-3 gap-2 text-center font-mono text-xs">
                <div>
                  <span className="text-[10px] text-neutral-500 block uppercase">{tr('Jurnal Dipilih', 'Selected Journals')}</span>
                  <span className="text-white font-bold">{selectedJurnalsSummary.count} {tr('Jurnal', 'Journals')}</span>
                </div>
                <div>
                  <span className="text-[10px] text-neutral-500 block uppercase">{tr('Volume Kirim', 'Delivery Volume')}</span>
                  <span className="text-white font-bold">{selectedJurnalsSummary.totalVolume} m³</span>
                </div>
                <div>
                  <span className="text-[10px] text-neutral-500 block uppercase">{tr('Total Nilai BKK', 'Total BKK Value')}</span>
                  <span className="text-[#F4511E] font-black text-sm">
                    {formatCurrency(selectedJurnalsSummary.totalNominalBeli)}
                  </span>
                </div>
              </div>

              {/* 6. Tombol Aksi */}
              <div className="pt-2 flex items-center">
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  icon={Lock}
                  disabled={!formCustomerId || !formRoNumber || selectedJurnalIds.length === 0 || isSubmitting}
                  className="w-full cursor-pointer"
                >
                  {isSubmitting ? tr('Mengajukan...', 'Submitting...') : tr('Ajukan Bukti Kas Keluar (Menunggu Persetujuan)', 'Submit Cash Out (Awaiting Approval)')}
                </Button>
              </div>

            </form>
          </Card>
        </div>
      )}

      

      {/* ── MODAL WORKFLOW & DETAIL CASH OUT (BKK) ── */}
      <BkkDetailWorkflowModal
        isOpen={Boolean(workflowModalItem)}
        onClose={() => setWorkflowModalItem(null)}
        bkkItem={workflowModalItem}
        onOpenPrintModal={(item) => {
          const s = String(item?.status || '').toLowerCase();
          const canPrint =
            ['pending', 'pending_approval', 'menunggu_approval', 'approved', 'pending_verification', 'revision_required', 'paid'].includes(s) ||
            item?.statusBayar === 'Lunas';
          if (!canPrint) {
<<<<<<< HEAD
            addToast(tr('Dokumen Cash-Out (BKK) belum dapat dicetak. Menunggu persetujuan Superadmin terlebih dahulu.', 'Cash-Out (BKK) document cannot be printed yet. Awaiting Superadmin approval first.'), 'warning');
=======
            addToast('Dokumen Cash-Out (BKK) berstatus ditolak atau ditarik tidak dapat dicetak.', 'warning');
>>>>>>> 56989dfc56709410a18ae760bc5fabc00b95f62d
            return;
          }
          setPrintModalItem(item);
        }}
        onBkkUpdated={() => {
          fetchBkk();
          loadAvailableOrders();
        }}
      />

      {/* ── MODAL KONFIRMASI HAPUS BKK ── */}
      <Modal
        isOpen={Boolean(deleteConfirmItem)}
        onClose={() => setDeleteConfirmItem(null)}
        title={tr('Hapus Bukti Kas Keluar', 'Delete Cash-Out Voucher')}
        subtitle={deleteConfirmItem?.kodeTransaksi}
      >
        <div className="p-4 space-y-4 font-sans">
          <p className="text-xs text-neutral-300">
            {tr('Apakah Anda yakin ingin menghapus data BKK Kas Keluar', 'Are you sure you want to delete Cash-Out Voucher')}{' '}
            <strong className="text-white">{deleteConfirmItem?.kodeTransaksi}</strong> (
            {deleteConfirmItem?.customer || deleteConfirmItem?.perusahaan}) {tr('senilai', 'worth')}{' '}
            <strong className="text-[#F4511E]">{formatCurrency(deleteConfirmItem?.amount)}</strong>?
          </p>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#262A2F]">
            <Button variant="ghost" size="sm" onClick={() => setDeleteConfirmItem(null)}>
              {tr('Batal', 'Cancel')}
            </Button>
            <Button
              variant="danger"
              size="sm"
              icon={Trash2}
              onClick={() => {
                deleteBkk(deleteConfirmItem.id);
                setDeleteConfirmItem(null);
              }}
            >
              {tr('Hapus BKK', 'Delete BKK')}
            </Button>
          </div>
        </div>
      </Modal>

      

      {/* ── MODAL CETAK & EKSPOR PDF CASH-OUT (BKK) ── */}
      <BkkPrintModal
        isOpen={Boolean(printModalItem)}
        onClose={() => setPrintModalItem(null)}
        bkkItem={printModalItem}
      />

      {/* ── MODAL KONFIRMASI HAPUS BARIS KETERANGAN ── */}
      <Modal
        isOpen={Boolean(deleteNoteTarget)}
        onClose={() => setDeleteNoteTarget(null)}
        title={tr('Hapus Baris Keterangan', 'Delete Note Row')}
        maxWidth="max-w-md"
      >
        {deleteNoteTarget && (
          <div className="p-4 space-y-4 font-sans text-xs">
            <p className="text-neutral-300 leading-relaxed">
              {tr('Apakah Anda yakin ingin menghapus baris keterangan', 'Are you sure you want to delete the note row')}{' '}
              &ldquo;<strong className="text-white">{deleteNoteTarget.deskripsi}</strong>&rdquo;?
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-[#262A2F]">
              <Button variant="ghost" size="sm" onClick={() => setDeleteNoteTarget(null)}>
                {tr('Batal', 'Cancel')}
              </Button>
              <Button
                variant="danger"
                size="sm"
                icon={Trash2}
                onClick={() => executeRemoveKeterangan(deleteNoteTarget.id)}
              >
                {tr('Ya, Hapus Baris', 'Yes, Delete Row')}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
