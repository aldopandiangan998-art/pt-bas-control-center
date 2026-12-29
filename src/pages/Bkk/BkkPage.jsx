import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import Breadcrumbs from '../../components/layout/Breadcrumbs';
import SubmenuSwitcher from '../../components/layout/SubmenuSwitcher';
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
  deriveGiDates,
  exactAdd,
  exactMultiply,
  exactSum,
} from '../../utils/formatters';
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
// Single-Tone Status Badge Helper (#F4511E + neutral slate/gray, Dark/Light aware)
// ─────────────────────────────────────────────────────────────────────────────
function getBkkStatusBadge(item, tr, isDark = true) {
  const isV2 = item.version === 2 || item.isRevision === 1;
  const s = String(item.status || '').toLowerCase();
  const isPaid = s === 'paid' || s === 'approved' || item.statusBayar === 'Lunas';
  const isPending = s === 'pending' || s === 'pending_approval' || s === 'menunggu_approval';
  const journalUploaded = Boolean(item.journalUploaded);
  const financeUploaded = Boolean(item.financeUploaded);

  const base = 'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold leading-none tracking-tight whitespace-nowrap shrink-0';
  const filledAccent = `${base} bg-[#F4511E] border-[#F4511E] text-white`;
  const tintedAccent = isDark
    ? `${base} bg-[#F4511E]/12 border-[#F4511E]/35 text-[#FF8A65]`
    : `${base} bg-[#F4511E]/10 border-[#F4511E]/30 text-[#C2410C]`;
  const neutralSolid = isDark
    ? `${base} bg-neutral-500/15 border-neutral-500/35 text-neutral-300`
    : `${base} bg-slate-100 border-slate-300 text-slate-700`;
  const neutralMuted = isDark
    ? `${base} bg-transparent border-[#2D3339] text-neutral-400`
    : `${base} bg-white border-slate-300 text-slate-500`;

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {isV2 && (
        <span
          className={tintedAccent}
          title={tr(`Adendum revisi selisih pengiriman final (Parent: ${item.parentDocId || '-'})`, `Final delivery variance addendum revision (Parent: ${item.parentDocId || '-'})`)}
        >
          <span>{tr('V2 Adendum', 'V2 Addendum')}</span>
        </span>
      )}
      {isPaid ? (
        <span className={neutralSolid}>
          <CheckCircle2 className="w-3 h-3" />
          <span>{tr('Lunas', 'Paid')}</span>
        </span>
      ) : s === 'rejected' || s === 'ditolak' ? (
        <span className={neutralMuted}>
          <X className="w-3 h-3" />
          <span>{tr('Ditolak', 'Rejected')}</span>
        </span>
      ) : s === 'ditarik' ? (
        <span className={neutralMuted}>
          <RotateCw className="w-3 h-3" />
          <span>{tr('Ditarik', 'Withdrawn')}</span>
        </span>
      ) : isPending && journalUploaded && financeUploaded ? (
        <span className={filledAccent}>
          <ShieldCheck className="w-3 h-3" />
          <span>{tr('Siap Approval', 'Ready for Approval')}</span>
        </span>
      ) : isPending && financeUploaded ? (
        <span className={tintedAccent}>
          <Clock className="w-3 h-3" />
          <span>{tr('Upload Jurnal', 'Journal Upload')}</span>
        </span>
      ) : isPending ? (
        <span className={tintedAccent}>
          <Upload className="w-3 h-3" />
          <span>{tr('Upload Keuangan', 'Finance Upload')}</span>
        </span>
      ) : (
        <span className={neutralSolid}>
          <Lock className="w-3 h-3" />
          <span>{tr('TERKUNCI', 'LOCKED')}</span>
        </span>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// CashOutCard (Balanced, Symmetrical, Single-Tone, Dark/Light Aware)
// ─────────────────────────────────────────────────────────────────────────────
function CashOutCard({ item, onDelete, onInfo, onPrint, canDelete = true, viewMode = 'list', tr, isDark = true }) {
  const statusStr = String(item.status || '').toLowerCase();
  const canPrint =
    ['pending', 'pending_approval', 'menunggu_approval', 'approved', 'pending_verification', 'revision_required', 'paid'].includes(statusStr) ||
    String(item.statusBayar || '').toLowerCase() === 'lunas';
  const volumeNum = Number(item.volume ?? item.kubikasi) || 0;
  const formattedVolume = volumeNum.toFixed(2);
  const rawSatuan = item.satuan || 'm3';
  const satuan = rawSatuan === 'm3' ? 'm³' : rawSatuan;
  const material = (item.material || 'SIRTU')
    .replace(/\s*\(Curah\)/i, '')
    .replace(/\s*\(Padat\)/i, '');

  const dateDisplay = item.tanggal || (item.timestamp ? String(item.timestamp).slice(0, 10) : '-');
  const amountFormatted = formatCurrencyExact(Number(item.amount) || 0);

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

  const statusBadge = getBkkStatusBadge(item, tr, isDark);

  const cardSurface = isDark
    ? 'border-[#22262B] hover:border-[#323842] bg-[#14171A] hover:bg-[#171A1E] shadow-sm'
    : 'border-slate-200 hover:border-slate-300 bg-white hover:bg-slate-50/70 shadow-xs';
  const subBox = isDark
    ? 'bg-[#181B1F] border-[#252A32]'
    : 'bg-slate-50 border-slate-200';
  const innerBox = isDark
    ? 'bg-[#121518] border-[#22262B]'
    : 'bg-white border-slate-200';
  const divider = isDark ? 'border-[#22262A]' : 'border-slate-200';
  const mutedText = isDark ? 'text-neutral-400' : 'text-slate-500';
  const strongText = isDark ? 'text-white' : 'text-slate-900';
  const accentChip = isDark
    ? 'bg-[#F4511E]/10 border-[#F4511E]/30 text-[#FF8A65]'
    : 'bg-[#F4511E]/8 border-[#F4511E]/25 text-[#C2410C]';
  const neutralChip = isDark
    ? 'bg-neutral-500/15 border-neutral-500/35 text-neutral-300'
    : 'bg-slate-100 border-slate-300 text-slate-700';
  const actionBtnClass = isDark
    ? 'bg-[#181B1F] hover:bg-[#22262B] border-[#2A2E35] hover:border-[#F4511E] text-neutral-300 hover:text-[#F4511E]'
    : 'bg-white hover:bg-slate-50 border-slate-200 hover:border-[#F4511E] text-slate-600 hover:text-[#F4511E]';

  // ── GRID VIEW CARD (Symmetrical, Equal-height)
  if (viewMode === 'grid') {
    return (
      <div
        onClick={onInfo}
        className={`rounded-xl border p-4 transition-all duration-150 select-none cursor-pointer flex flex-col justify-between group font-sans ${cardSurface}`}
      >
        {/* Top Header: Code & Status */}
        <div className={`flex items-start justify-between gap-2 pb-3 border-b ${divider}`}>
          <div className="flex flex-col gap-0.5 min-w-0">
            <span
              className={`font-mono tabular-nums text-xs font-bold border px-2.5 py-1 rounded-md tracking-tight truncate ${subBox} ${strongText}`}
              title={docCode}
            >
              {docCode}
            </span>
            {item.parentDocId && (
              <span className={`text-[10px] font-mono tabular-nums truncate ${mutedText}`} title={tr(`Adendum selisih dari: ${item.parentDocId}`, `Variance addendum from: ${item.parentDocId}`)}>
                &rarr; {tr('Induk:', 'Parent:')} {item.parentDocId}
              </span>
            )}
            {item.bkkMode === 'PER_GI' && (
              <span className={`px-2 py-0.5 rounded-full text-[9px] font-semibold border ${accentChip}`}>
                {tr('Per GI', 'Per GI')}
              </span>
            )}
          </div>
          <div className="shrink-0">{statusBadge}</div>
        </div>

        {/* Middle Body: Entity & Order Details */}
        <div className="py-3.5 space-y-3 flex-1 flex flex-col justify-between">
          <div className="space-y-2">
            <div>
              <span className={`text-[10px] font-semibold uppercase tracking-wider block ${mutedText}`}>
                {tr('Pelanggan (Customer)', 'Customer')}
              </span>
              <div
                className={`font-bold text-sm truncate group-hover:text-[#F4511E] transition-colors leading-snug mt-0.5 ${strongText}`}
                title={companyName}
              >
                {companyName}
              </div>
            </div>

            <div>
              <span className={`text-[10px] font-semibold uppercase tracking-wider block ${mutedText}`}>
                {tr('Supplier Vendor', 'Vendor Supplier')}
              </span>
              <div
                className={`text-xs truncate leading-snug mt-0.5 font-medium ${isDark ? 'text-neutral-300' : 'text-slate-700'}`}
                title={supplierName || '-'}
              >
                {supplierName || '-'}
              </div>
            </div>
          </div>

          {/* Symmetrical 2x2 Specs Grid */}
          <div className="grid grid-cols-2 gap-2 text-xs pt-1">
            <div className={`p-2.5 rounded-lg border ${subBox}`}>
              <span className={`text-[10px] block uppercase font-semibold tracking-wider ${mutedText}`}>{tr('Nomor RO', 'RO Number')}</span>
              <span className={`font-mono tabular-nums font-semibold truncate block mt-0.5 ${strongText}`} title={item.nomorRO || '-'}>
                {item.nomorRO || '-'}
              </span>
            </div>

            <div className={`p-2.5 rounded-lg border ${subBox}`}>
              <span className={`text-[10px] block uppercase font-semibold tracking-wider ${mutedText}`}>{tr('Volume', 'Volume')}</span>
              <span className={`font-mono tabular-nums font-semibold truncate block mt-0.5 ${strongText}`} title={`${formattedVolume} ${satuan}`}>
                {formattedVolume} {satuan}
              </span>
            </div>

            <div className={`p-2.5 rounded-lg border ${subBox}`}>
              <span className={`text-[10px] block uppercase font-semibold tracking-wider ${mutedText}`}>{tr('Material', 'Material')}</span>
              <span className={`font-semibold truncate block mt-0.5 uppercase ${strongText}`} title={material || 'SIRTU'}>
                {material || 'SIRTU'}
              </span>
            </div>

            <div className={`p-2.5 rounded-lg border ${subBox}`}>
              <span className={`text-[10px] block uppercase font-semibold tracking-wider ${mutedText}`}>{tr('Tanggal', 'Date')}</span>
              <span className={`font-mono tabular-nums font-semibold truncate block mt-0.5 ${strongText}`} title={dateDisplay}>
                {dateDisplay}
              </span>
            </div>
          </div>

          {(item.financeCommandRef || item.journalCommandRef) && (
            <div className="flex flex-wrap gap-1.5 text-[10px]">
              {item.financeCommandRef && (
                <span className={`inline-flex items-center gap-1 border px-2 py-0.5 rounded-md truncate max-w-full ${accentChip}`} title={item.financeCommandRef}>
                  <span className={mutedText}>{tr('Keuangan:', 'Finance:')}</span>
                  <strong className="font-mono tabular-nums font-semibold truncate">{item.financeCommandRef}</strong>
                </span>
              )}
              {item.journalCommandRef && (
                <span className={`inline-flex items-center gap-1 border px-2 py-0.5 rounded-md truncate max-w-full ${neutralChip}`} title={item.journalCommandRef}>
                  <span className={mutedText}>{tr('Jurnal:', 'Journal:')}</span>
                  <strong className="font-mono tabular-nums font-semibold truncate">{item.journalCommandRef}</strong>
                </span>
              )}
            </div>
          )}

          {journals.length > 0 && (
            <div className="pt-1 text-[11px]">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowJournalsDropdown((p) => !p);
                }}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg border cursor-pointer transition-colors ${subBox} ${isDark ? 'hover:border-[#F4511E]/50 text-neutral-300' : 'hover:border-[#F4511E]/50 text-slate-700'}`}
              >
                <span className={`text-[10px] font-semibold uppercase tracking-wider ${mutedText}`}>
                  {tr('Jurnal Termasuk', 'Included Journals')} (<span className="font-mono tabular-nums">{journals.length}</span>)
                </span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showJournalsDropdown ? 'rotate-180' : ''}`} />
              </button>

              {showJournalsDropdown && (
                <div className="mt-1.5 space-y-1">
                  {journals.map((j) => {
                    const isGiOpen = openJurnalGiIds.has(j.jurnalId);
                    return (
                      <div key={j.jurnalId} className={`border rounded-lg px-2.5 py-1.5 space-y-1 ${innerBox}`}>
                        <button
                          type="button"
                          onClick={(e) => toggleJurnalGi(e, j.jurnalId)}
                          className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                        >
                          <span className={`font-mono tabular-nums font-semibold ${strongText}`}>{j.tanggal}</span>
                          <span className="flex items-center gap-1 font-mono tabular-nums text-[#F4511E] font-medium">
                            <span>{j.giCount ?? (j.gis?.length || 0)} GI &bull; {Number(j.totalVolume || 0).toFixed(2)} m³</span>
                            <ChevronDown className={`w-3 h-3 transition-transform ${mutedText} ${isGiOpen ? 'rotate-180' : ''}`} />
                          </span>
                        </button>
                        {isGiOpen && Array.isArray(j.gis) && j.gis.length > 0 && (
                          <div className={`pt-1 border-t space-y-1 text-[10px] ${divider} ${mutedText}`}>
                            {j.gis.map((g, giIdx) => {
                              const { notaDate, expenseDate } = deriveGiDates(g);
                              return (
                                <div key={g.id || giIdx} className="space-y-0.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="truncate">
                                      <span className={`font-mono ${strongText}`}>{g.nopol}</span> &bull; {g.materialNama}
                                      {g.nomorNota ? ` (${tr('Nota:', 'Ticket:')} ${g.nomorNota})` : ''}
                                    </span>
                                    <span className={`font-mono tabular-nums shrink-0 ${strongText}`}>{Number(g.volume || 0).toFixed(2)} m³</span>
                                  </div>
                                  <div className="flex items-center justify-between gap-2 text-[9px] opacity-85">
                                    <span>{tr('Tgl Nota:', 'Nota:')} <span className="font-mono">{notaDate ? formatDate(notaDate) : '-'}</span></span>
                                    <span>{tr('Tgl Biaya:', 'Expense:')} <span className="font-mono">{expenseDate ? formatDate(expenseDate) : '-'}</span></span>
                                  </div>
                                </div>
                              );
                            })}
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
        <div className={`pt-3 border-t flex items-center justify-between gap-3 ${divider}`}>
          <div className="min-w-0">
            <span className={`text-[10px] font-semibold uppercase tracking-wider block ${mutedText}`}>
              {tr('Total Kas Keluar', 'Total Cash Out')}
            </span>
            <div className="text-base font-bold font-mono tabular-nums text-[#F4511E] tracking-tight leading-none mt-1 truncate">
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
                  ? `${actionBtnClass} cursor-pointer`
                  : `${innerBox} ${mutedText} cursor-not-allowed opacity-50`
              }`}
              title={canPrint ? tr('Cetak Dokumen Cash Out', 'Print Cash Out Document') : tr('Cash Out ditolak atau ditarik tidak dapat dicetak', 'Rejected or withdrawn Cash Out cannot be printed')}
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{tr('Cetak', 'Print')}</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onInfo();
              }}
              className={`h-8 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${actionBtnClass}`}
              title={tr('Rincian Finansial', 'Financial Details')}
            >
              <Info className="w-3.5 h-3.5" />
              <span>{tr('Detail', 'Details')}</span>
            </button>

            {canDelete && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete();
                }}
                className={`h-8 w-8 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${actionBtnClass}`}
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
      className={`rounded-xl border p-4 transition-all duration-150 select-none cursor-pointer group font-sans ${cardSurface}`}
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Left Section: Information & Specifications */}
        <div className="min-w-0 flex-1 space-y-2.5">
          {/* Row 1: Code + Status Badge + Date */}
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className={`font-mono tabular-nums text-xs font-bold border px-2.5 py-1 rounded-md tracking-tight ${subBox} ${strongText}`}>
              {docCode}
            </span>
            {item.parentDocId && (
              <span className={`text-[10px] font-mono tabular-nums ${mutedText}`} title={tr(`Adendum selisih dari: ${item.parentDocId}`, `Variance addendum from: ${item.parentDocId}`)}>
                ({tr('Induk:', 'Parent:')} {item.parentDocId})
              </span>
            )}
            {statusBadge}
            <span className={`inline-flex items-center gap-1 text-[11px] font-mono tabular-nums ${mutedText}`}>
              <Calendar className="w-3 h-3 shrink-0" />
              <span>{dateDisplay}</span>
            </span>
          </div>

          {/* Row 2: Customer Company Name & Supplier Vendor */}
          <div className="space-y-0.5">
            <h3
              className={`font-bold text-sm sm:text-base truncate max-w-xl group-hover:text-[#F4511E] transition-colors leading-snug ${strongText}`}
              title={companyName}
            >
              {companyName}
            </h3>
            <div className={`flex items-center gap-1.5 text-xs truncate ${mutedText}`}>
              <Building2 className="w-3.5 h-3.5 shrink-0" />
              <span>{tr('Vendor:', 'Vendor:')}</span>
              <span className={`font-medium truncate ${isDark ? 'text-neutral-200' : 'text-slate-700'}`} title={supplierName || '-'}>
                {supplierName || '-'}
              </span>
            </div>
          </div>

          {/* Row 3: Standardized Spec Chips */}
          <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
            <span className={`inline-flex items-center gap-1 border px-2.5 py-0.5 rounded-md ${subBox}`}>
              <span className={mutedText}>RO:</span>
              <strong className={`font-mono tabular-nums font-semibold ${strongText}`}>{item.nomorRO || '-'}</strong>
            </span>

            {item.poNumber && item.poNumber !== '-' && (
              <span className={`inline-flex items-center gap-1 border px-2.5 py-0.5 rounded-md ${subBox}`}>
                <span className={mutedText}>PO:</span>
                <strong className={`font-mono tabular-nums font-semibold ${strongText}`}>{item.poNumber}</strong>
              </span>
            )}

            <span className={`inline-flex items-center gap-1 border px-2.5 py-0.5 rounded-md ${subBox}`}>
              <span className={mutedText}>Vol:</span>
              <strong className={`font-mono tabular-nums font-semibold ${strongText}`}>{formattedVolume} {satuan}</strong>
            </span>

            <span className={`inline-flex items-center gap-1 border px-2.5 py-0.5 rounded-md uppercase ${subBox}`}>
              <span className={`normal-case ${mutedText}`}>Mat:</span>
              <strong className={`font-semibold ${strongText}`}>{material || 'SIRTU'}</strong>
            </span>

            {item.financeCommandRef && (
              <span className={`inline-flex items-center gap-1 border px-2.5 py-0.5 rounded-md ${accentChip}`}>
                <span className={mutedText}>{tr('Keuangan:', 'Finance:')}</span>
                <strong className="font-mono tabular-nums font-semibold">{item.financeCommandRef}</strong>
              </span>
            )}

            {item.journalCommandRef && (
              <span className={`inline-flex items-center gap-1 border px-2.5 py-0.5 rounded-md ${neutralChip}`}>
                <span className={mutedText}>{tr('Jurnal:', 'Journal:')}</span>
                <strong className="font-mono tabular-nums font-semibold">{item.journalCommandRef}</strong>
              </span>
            )}

            {item.bkkMode === 'PER_GI' && (
              <span className={`inline-flex items-center gap-1 border px-2 py-0.5 rounded-md font-semibold ${accentChip}`}>
                Per GI
              </span>
            )}

            {journals.length > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowJournalsDropdown((p) => !p);
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border transition-colors cursor-pointer ${
                  showJournalsDropdown
                    ? accentChip
                    : `${subBox} ${isDark ? 'hover:border-[#F4511E]/50 text-neutral-300' : 'hover:border-[#F4511E]/50 text-slate-700'}`
                }`}
                title={tr('Klik untuk melihat daftar Jurnal & GI', 'Click to view Journals & GI list')}
              >
                <span className={mutedText}>{tr('Jurnal:', 'Journals:')}</span>
                <strong className={`font-mono tabular-nums font-semibold ${showJournalsDropdown ? '' : strongText}`}>{journals.length}</strong>
                <ChevronDown className={`w-3 h-3 transition-transform ${showJournalsDropdown ? 'rotate-180' : ''}`} />
              </button>
            )}
          </div>

          {/* Collapsible Journals & GIs Dropdown */}
          {journals.length > 0 && showJournalsDropdown && (
            <div className={`border rounded-lg p-2 space-y-1.5 text-[11px] ${subBox}`}>
              {journals.map((j) => {
                const isGiOpen = openJurnalGiIds.has(j.jurnalId);
                return (
                  <div key={j.jurnalId} className={`border rounded-md px-2.5 py-1.5 space-y-1 ${innerBox}`}>
                    <button
                      type="button"
                      onClick={(e) => toggleJurnalGi(e, j.jurnalId)}
                      className="w-full flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <span className={`font-mono tabular-nums font-semibold ${strongText}`}>{j.tanggal}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[9px] font-semibold border ${neutralChip}`}>
                          {j.statusLock || 'LOCKED'}
                        </span>
                      </div>
                      <span className="flex items-center gap-1.5 font-mono tabular-nums text-[#F4511E] font-semibold">
                        <span>{j.giCount ?? (j.gis?.length || 0)} GI &bull; {Number(j.totalVolume || 0).toFixed(2)} m³</span>
                        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${mutedText} ${isGiOpen ? 'rotate-180' : ''}`} />
                      </span>
                    </button>
                    {isGiOpen && Array.isArray(j.gis) && j.gis.length > 0 && (
                      <div className={`pt-1.5 border-t grid grid-cols-1 sm:grid-cols-2 gap-1 text-[10px] ${divider} ${mutedText}`}>
                        {j.gis.map((g, giIdx) => {
                          const { notaDate, expenseDate } = deriveGiDates(g);
                          return (
                            <div
                              key={g.id || giIdx}
                              className={`flex flex-col gap-0.5 px-2 py-1 rounded border ${subBox}`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate">
                                  <strong className={`font-mono ${strongText}`}>{g.nopol}</strong> &bull; {g.materialNama}
                                  {g.nomorNota ? ` • ${tr('Nota:', 'Ticket:')} ${g.nomorNota}` : ''}
                                </span>
                                <span className={`font-mono tabular-nums font-semibold shrink-0 ${strongText}`}>
                                  {Number(g.volume || 0).toFixed(2)} m³
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 text-[9px] opacity-85">
                                <span>{tr('Tgl Nota:', 'Nota:')} <span className="font-mono">{notaDate ? formatDate(notaDate) : '-'}</span></span>
                                <span>{tr('Tgl Biaya:', 'Expense:')} <span className="font-mono">{expenseDate ? formatDate(expenseDate) : '-'}</span></span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Section: Amount & Action Buttons */}
        <div className={`flex sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between lg:justify-center gap-3 pt-3 lg:pt-0 border-t lg:border-t-0 lg:border-l lg:pl-6 shrink-0 ${divider}`}>
          <div className="text-left lg:text-right">
            <span className={`text-[10px] font-semibold uppercase tracking-wider block ${mutedText}`}>
              {tr('Total Kas Keluar', 'Total Cash Out')}
            </span>
            <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-[#F4511E] tracking-tight leading-none mt-1">
              {amountFormatted}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (canPrint && onPrint) onPrint();
              }}
              disabled={!canPrint}
              className={`h-8 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                canPrint
                  ? `${actionBtnClass} cursor-pointer`
                  : `${innerBox} ${mutedText} cursor-not-allowed opacity-50`
              }`}
              title={canPrint ? tr('Cetak Dokumen Cash Out', 'Print Cash Out Document') : tr('Cash Out ditolak atau ditarik tidak dapat dicetak', 'Rejected or withdrawn Cash Out cannot be printed')}
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{tr('Cetak', 'Print')}</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onInfo();
              }}
              className={`h-8 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${actionBtnClass}`}
              title={tr('Rincian Finansial', 'Financial Details')}
            >
              <Info className="w-3.5 h-3.5" />
              <span>{tr('Detail', 'Details')}</span>
            </button>

            {canDelete && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete();
                }}
                className={`h-8 w-8 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${actionBtnClass}`}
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
  const { isDark, language } = useApp();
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
  const [selectionMode, setSelectionMode] = useState('PER_JOURNAL'); // 'PER_JOURNAL' | 'PER_GI'
  const [selectedJurnalIds, setSelectedJurnalIds] = useState([]);
  const [selectedGiIds, setSelectedGiIds] = useState([]);
  const [expandedCreateJurnalIds, setExpandedCreateJurnalIds] = useState(() => new Set());

  const [keteranganList, setKeteranganList] = useState([
    { id: 1, type: 'general', deskripsi: '', quantity: '', operator: 'x', price: '', periode: '' },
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

  // Step 2: Available LOCKED Journals for the selected RO (grouped by jurnalId, with per-GI details)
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
          totalGiCount: Number(o.totalGiCount || 0),
          availableGiCount: Number(o.availableGiCount || 0),
          cashedOutGiCount: Number(o.cashedOutGiCount || 0),
          isPartiallyCashedOut: Boolean(o.isPartiallyCashedOut),
          totalVolume: 0,
          totalNominalBeli: 0,
          materials: [],
          jurnalMaterialIds: [],
          gis: [],
          _seenGiIds: new Set(),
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
      if (Array.isArray(o.gis)) {
        for (const g of o.gis) {
          const gid = Number(g.suratJalanId || g.id);
          if (!gid || grp._seenGiIds.has(gid)) continue;
          grp._seenGiIds.add(gid);
          const { notaDate, expenseDate } = deriveGiDates(g);
          grp.gis.push({
            ...g,
            id: gid,
            suratJalanId: gid,
            notaDate,
            expenseDate,
          });
        }
      }
    }
    return Array.from(map.values())
      .map((grp) => {
        const sortedGis = [...grp.gis].sort((a, b) => a.id - b.id);
        const totalGi = grp.totalGiCount || sortedGis.length;
        const availGis = sortedGis.filter((g) => g.isAvailable !== false);
        const availCount = grp.availableGiCount || availGis.length;
        const cashedCount = grp.cashedOutGiCount || Math.max(0, totalGi - availCount);
        return {
          ...grp,
          gis: sortedGis,
          totalGiCount: totalGi,
          availableGiCount: availCount,
          cashedOutGiCount: cashedCount,
          isPartiallyCashedOut: grp.isPartiallyCashedOut || (cashedCount > 0 && availCount > 0),
        };
      })
      .sort((a, b) =>
        String(a.tanggalJurnal || '').localeCompare(String(b.tanggalJurnal || '')) || a.jurnalId - b.jurnalId
      );
  }, [availableOrders, formRoNumber]);

  const allAvailableGisForRo = useMemo(() => {
    return availableJurnalsForRo.flatMap((j) => j.gis.filter((g) => g.isAvailable !== false));
  }, [availableJurnalsForRo]);

  const selectedJurnalsSummary = useMemo(() => {
    if (selectionMode === 'PER_GI') {
      const selectedGiSet = new Set(selectedGiIds.map(Number));
      const chosenGis = allAvailableGisForRo.filter((g) => selectedGiSet.has(Number(g.suratJalanId || g.id)));
      const totalVolume = Number(chosenGis.reduce((sum, g) => sum + Number(g.volume || 0), 0).toFixed(2));
      const totalNominalBeli = chosenGis.reduce((sum, g) => sum + Number(g.totalNominalBeli || g.rootNominalBeli || 0), 0);
      const mats = [...new Set(chosenGis.map((g) => g.materialNama).filter(Boolean))];
      const hasJasa = chosenGis.some((g) => Boolean(g.pairedJasaAngkut));
      const jSet = new Set(chosenGis.map((g) => g.jurnalId));
      return {
        mode: 'PER_GI',
        count: chosenGis.length,
        journalCount: jSet.size,
        giCount: chosenGis.length,
        totalVolume,
        totalNominalBeli,
        materialLabel: (mats.join(' + ') || formMaterial || 'SIRTU') + (hasJasa ? ' + JASA ANGKUT' : ''),
      };
    }

    const selectedSet = new Set(selectedJurnalIds.map(Number));
    const chosen = availableJurnalsForRo.filter((j) => selectedSet.has(j.jurnalId));
    const totalVolume = Number(chosen.reduce((sum, j) => sum + j.totalVolume, 0).toFixed(2));
    const totalNominalBeli = chosen.reduce((sum, j) => sum + j.totalNominalBeli, 0);
    const giCount = chosen.reduce((sum, j) => sum + (j.availableGiCount || j.jumlahSj || 0), 0);
    const mats = [...new Set(chosen.flatMap((j) => j.materials))];
    return {
      mode: 'PER_JOURNAL',
      count: chosen.length,
      journalCount: chosen.length,
      giCount,
      totalVolume,
      totalNominalBeli,
      materialLabel: mats.join(' + ') || formMaterial || 'SIRTU',
    };
  }, [selectionMode, availableJurnalsForRo, allAvailableGisForRo, selectedJurnalIds, selectedGiIds, formMaterial]);

  // Distinct expense months & base nominal per period for selected locked journals/GIs
  const selectedPeriodBreakdown = useMemo(() => {
    const byPeriod = new Map();
    const addAmount = (periodKey, amount) => {
      if (!periodKey) return;
      byPeriod.set(periodKey, exactAdd(byPeriod.get(periodKey) || 0, Number(amount || 0)));
    };

    if (selectionMode === 'PER_GI') {
      const selectedGiSet = new Set(selectedGiIds.map(Number));
      const chosenGis = allAvailableGisForRo.filter((g) => selectedGiSet.has(Number(g.suratJalanId || g.id)));
      for (const g of chosenGis) {
        const derived = deriveGiDates({
          notaDate: g.notaDate,
          tanggalGi: g.tanggalGi || g.tanggalJurnal,
          tanggalDibuat: g.tanggalDibuat,
        });
        const expDate = g.expenseDate || derived.expenseDate || g.notaDate || g.tanggalJurnal;
        const pKey = expDate ? String(expDate).slice(0, 7) : '';
        addAmount(pKey, Number(g.totalNominalBeli || g.rootNominalBeli || 0));
      }
    } else {
      const selectedSet = new Set(selectedJurnalIds.map(Number));
      const chosen = availableJurnalsForRo.filter((j) => selectedSet.has(j.jurnalId));
      for (const j of chosen) {
        const jGis = Array.isArray(j.gis) ? j.gis.filter((g) => g.isAvailable !== false) : [];
        if (jGis.length > 0) {
          for (const g of jGis) {
            const derived = deriveGiDates({
              notaDate: g.notaDate,
              tanggalGi: g.tanggalGi || g.tanggalJurnal || j.tanggalJurnal,
              tanggalDibuat: g.tanggalDibuat,
            });
            const expDate = g.expenseDate || derived.expenseDate || g.notaDate || j.tanggalJurnal;
            const pKey = expDate ? String(expDate).slice(0, 7) : '';
            addAmount(pKey, Number(g.totalNominalBeli || g.rootNominalBeli || 0));
          }
        } else {
          const derived = deriveGiDates({ tanggalGi: j.tanggalJurnal });
          const pKey = (derived.expenseDate || j.tanggalJurnal || '').slice(0, 7);
          addAmount(pKey, Number(j.totalNominalBeli || 0));
        }
      }
    }

    const periods = Array.from(byPeriod.keys()).sort();
    return {
      periods,
      isMultiMonth: periods.length > 1,
      latestPeriod: periods[periods.length - 1] || '',
      byPeriod,
    };
  }, [selectionMode, availableJurnalsForRo, allAvailableGisForRo, selectedJurnalIds, selectedGiIds]);

  // Live adjustment calculations & validation (exact decimal arithmetic, no rounding)
  const adjustmentSummary = useMemo(() => {
    const baseTotal = Number(selectedJurnalsSummary.totalNominalBeli || 0);
    const adjRows = keteranganList.filter((k) => k.type === 'deduction' || k.type === 'addition');
    const rowResults = new Map();
    const invalidRowIds = [];
    const additions = [];
    const deductions = [];
    const periodTotals = new Map(selectedPeriodBreakdown.byPeriod);

    for (const row of adjRows) {
      const qtyStr = String(row.quantity ?? '').trim();
      const priceStr = String(row.price ?? '').trim();
      const qtyNum = Number(qtyStr);
      const priceNum = Number(priceStr);
      const validQty = qtyStr !== '' && Number.isFinite(qtyNum) && qtyNum > 0;
      const validPrice = priceStr !== '' && Number.isFinite(priceNum) && priceNum > 0;

      if (!validQty || !validPrice) {
        invalidRowIds.push(row.id);
        rowResults.set(row.id, { valid: false, validQty, validPrice, amount: 0, signedAmount: 0 });
        continue;
      }

      const amount = exactMultiply(qtyStr, priceStr);
      const signedAmount = row.type === 'deduction' ? -amount : amount;
      rowResults.set(row.id, { valid: true, validQty: true, validPrice: true, amount, signedAmount });

      if (row.type === 'deduction') {
        deductions.push(amount);
      } else {
        additions.push(amount);
      }

      if (selectedPeriodBreakdown.periods.length > 0) {
        const chosenPeriod =
          row.periode && selectedPeriodBreakdown.byPeriod.has(row.periode)
            ? row.periode
            : selectedPeriodBreakdown.latestPeriod;
        if (chosenPeriod) {
          periodTotals.set(chosenPeriod, exactAdd(periodTotals.get(chosenPeriod) || 0, signedAmount));
        }
      }
    }

    const totalAddition = exactSum(additions);
    const totalDeduction = exactSum(deductions);
    const netAdjustment = exactAdd(totalAddition, -totalDeduction);
    const finalTotalCashOut = exactAdd(baseTotal, netAdjustment);

    const invalidPeriods = [];
    if (selectedPeriodBreakdown.isMultiMonth) {
      for (const [pKey, pVal] of periodTotals.entries()) {
        if (pVal <= 0) invalidPeriods.push({ periode: pKey, nominal: pVal });
      }
    }

    const hasSelection =
      selectionMode === 'PER_GI' ? selectedGiIds.length > 0 : selectedJurnalIds.length > 0;

    return {
      baseTotal,
      adjustmentCount: adjRows.length,
      totalAddition,
      totalDeduction,
      netAdjustment,
      finalTotalCashOut,
      rowResults,
      invalidRowIds,
      hasInvalidRows: invalidRowIds.length > 0,
      isTotalNonPositive: hasSelection && finalTotalCashOut <= 0,
      invalidPeriods,
      periodTotals,
    };
  }, [
    keteranganList,
    selectedJurnalsSummary.totalNominalBeli,
    selectedPeriodBreakdown,
    selectionMode,
    selectedGiIds.length,
    selectedJurnalIds.length,
  ]);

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
    setSelectedGiIds([]);
    setExpandedCreateJurnalIds(new Set());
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
      setSelectedGiIds([]);
      setExpandedCreateJurnalIds(new Set());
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
    setSelectedGiIds([]);
    setExpandedCreateJurnalIds(new Set());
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

  const handleChangeSelectionMode = (nextMode) => {
    if (nextMode === selectionMode) return;
    setSelectionMode(nextMode);
    if (nextMode === 'PER_GI') {
      // Auto-expand journals so individual GI rows are immediately visible
      setExpandedCreateJurnalIds(new Set(availableJurnalsForRo.map((j) => j.jurnalId)));
      // Carry over selected journals' available GIs as convenience
      if (selectedJurnalIds.length > 0 && selectedGiIds.length === 0) {
        const jSet = new Set(selectedJurnalIds.map(Number));
        const carried = availableJurnalsForRo
          .filter((j) => jSet.has(j.jurnalId))
          .flatMap((j) => j.gis.filter((g) => g.isAvailable !== false).map((g) => Number(g.suratJalanId || g.id)));
        setSelectedGiIds([...new Set(carried)]);
      }
    }
  };

  const handleToggleCreateJurnalExpand = (jurnalId) => {
    setExpandedCreateJurnalIds((prev) => {
      const next = new Set(prev);
      if (next.has(jurnalId)) next.delete(jurnalId);
      else next.add(jurnalId);
      return next;
    });
  };

  const handleToggleJurnal = (jurnalId) => {
    const idNum = Number(jurnalId);
    setSelectedJurnalIds((prev) =>
      prev.includes(idNum) ? prev.filter((id) => id !== idNum) : [...prev, idNum]
    );
  };

  const handleToggleGi = (giId) => {
    const idNum = Number(giId);
    setSelectedGiIds((prev) =>
      prev.includes(idNum) ? prev.filter((id) => id !== idNum) : [...prev, idNum]
    );
  };

  const handleToggleAllGisInJurnal = (jurnal) => {
    const availIds = jurnal.gis.filter((g) => g.isAvailable !== false).map((g) => Number(g.suratJalanId || g.id));
    if (availIds.length === 0) return;
    const allSelected = availIds.every((id) => selectedGiIds.includes(id));
    if (allSelected) {
      const removeSet = new Set(availIds);
      setSelectedGiIds((prev) => prev.filter((id) => !removeSet.has(id)));
    } else {
      setSelectedGiIds((prev) => [...new Set([...prev, ...availIds])]);
    }
  };

  const handleSelectAllJurnals = () => {
    if (selectionMode === 'PER_GI') {
      const allAvailIds = allAvailableGisForRo.map((g) => Number(g.suratJalanId || g.id));
      if (allAvailIds.length > 0 && selectedGiIds.length === allAvailIds.length) {
        setSelectedGiIds([]);
      } else {
        setSelectedGiIds(allAvailIds);
      }
      return;
    }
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
    } catch (e) { }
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
      { id: Date.now(), type: 'general', deskripsi: '', quantity: '', operator: 'x', price: '', periode: '' },
    ]);
  };

  const handleRemoveKeterangan = (id) => {
    const target = keteranganList.find((k) => k.id === id);
    const hasContent =
      (target?.deskripsi && target.deskripsi.trim()) ||
      (target?.quantity !== '' && target?.quantity !== undefined) ||
      (target?.price !== '' && target?.price !== undefined);
    if (target && hasContent) {
      setDeleteNoteTarget(target);
      return;
    }
    executeRemoveKeterangan(id);
  };

  const executeRemoveKeterangan = (id) => {
    if (keteranganList.length <= 1) {
      setKeteranganList([{ id: Date.now(), type: 'general', deskripsi: '', quantity: '', operator: 'x', price: '', periode: '' }]);
      setDeleteNoteTarget(null);
      return;
    }
    setKeteranganList((prev) => prev.filter((k) => k.id !== id));
    setDeleteNoteTarget(null);
  };

  const handleUpdateKeterangan = (id, field, value) => {
    setKeteranganList((prev) =>
      prev.map((k) => {
        if (k.id !== id) return k;
        if (field === 'type') {
          return {
            ...k,
            type: value,
            operator: k.operator || 'x',
          };
        }
        return { ...k, [field]: value };
      })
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

    if (selectionMode === 'PER_GI') {
      if (selectedGiIds.length === 0) {
        addToast(tr('Pilih minimal 1 GI (Surat Jalan) yang tersedia untuk diajukan BKK.', 'Select at least 1 available GI (Surat Jalan) to submit a BKK.'), 'error');
        return;
      }
    } else if (selectedJurnalIds.length === 0) {
      addToast(tr('Pilih minimal 1 Jurnal yang sudah berstatus LOCKED untuk diajukan BKK.', 'Select at least 1 LOCKED Journal to submit a BKK.'), 'error');
      return;
    }

    if (adjustmentSummary.hasInvalidRows) {
      addToast(
        tr(
          'Setiap baris Potongan/Tambahan wajib mengisi Material Quantity (> 0) dan Price (> 0).',
          'Every Deduction/Addition row must have Material Quantity (> 0) and Price (> 0).'
        ),
        'error'
      );
      return;
    }

    if (adjustmentSummary.isTotalNonPositive) {
      addToast(
        tr(
          'Total Nilai Cash-Out harus lebih besar dari 0 setelah penyesuaian.',
          'Total Cash-Out Value must be greater than 0 after adjustments.'
        ),
        'error'
      );
      return;
    }

    if (adjustmentSummary.invalidPeriods.length > 0) {
      const firstInv = adjustmentSummary.invalidPeriods[0];
      addToast(
        tr(
          `Nominal periode ${firstInv.periode} harus lebih besar dari 0 setelah penyesuaian.`,
          `Period ${firstInv.periode} total must be greater than 0 after adjustments.`
        ),
        'error'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const sup = selectedSupplier;
      const cust = selectedCustomer;
      const structuredAdjustments = keteranganList
        .filter((k) => k.type === 'deduction' || k.type === 'addition')
        .map((k) => {
          const validPeriode =
            k.periode && selectedPeriodBreakdown.byPeriod.has(k.periode) ? k.periode : null;
          return {
            type: k.type,
            deskripsi: String(k.deskripsi || '').trim(),
            quantity: String(k.quantity ?? '').trim(),
            operator: 'x',
            price: String(k.price ?? '').trim(),
            periode: validPeriode,
          };
        });

      const keteranganText = keteranganList
        .filter((k) => k.deskripsi || k.type === 'deduction' || k.type === 'addition')
        .map((k) => {
          if (k.type === 'deduction' || k.type === 'addition') {
            const res = adjustmentSummary.rowResults.get(k.id);
            const sign = k.type === 'deduction' ? '-' : '+';
            const opLabel = k.operator === 'x' ? '×' : (k.operator || '×');
            const desc = String(k.deskripsi || '').trim();
            const periodTag = k.periode ? ` [${k.periode}]` : '';
            const calcStr = res?.valid
              ? `(${formatExactNumber(k.quantity)} m³ ${opLabel} ${formatCurrencyExact(k.price)} = ${sign}${formatCurrencyExact(res.amount)})`
              : '';
            return `[${k.type}]${periodTag} ${desc ? `${desc} ` : ''}${calcStr}`.trim();
          }
          return `[${k.type}] ${k.deskripsi}`;
        })
        .join(' | ');

      const today = new Date().toISOString().split('T')[0];
      const resolvedVol = selectedJurnalsSummary.totalVolume;
      const resolvedAmount = adjustmentSummary.finalTotalCashOut;

      const newBkkData = {
        roId: Number(formPreOrderId),
        mode: selectionMode,
        ...(selectionMode === 'PER_GI'
          ? { suratJalanIds: selectedGiIds.map(Number) }
          : { jurnalIds: selectedJurnalIds.map(Number) }),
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
        jurnalId: selectionMode === 'PER_JOURNAL' ? (selectedJurnalIds[0] || null) : null,
        preOrderId: Number(formPreOrderId),
        material: selectedJurnalsSummary.materialLabel,
        volume: resolvedVol,
        kubikasi: resolvedVol,
        satuan: currentMatchedJournal?.satuan || 'm³',
        amount: resolvedAmount,
        adjustments: structuredAdjustments,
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
        setSelectedGiIds([]);
        setExpandedCreateJurnalIds(new Set());
        setKeteranganList([
          { id: Date.now(), type: 'general', deskripsi: '', quantity: '', operator: 'x', price: '', periode: '' },
        ]);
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



  // Shared visual tokens (Single-tone #F4511E + neutral grays/slate, Dark/Light aware)
  const sectionCardClass = isDark
    ? 'bg-[#14171A] border-[#22262A]'
    : 'bg-white border-slate-200 shadow-xs';
  const subSurfaceClass = isDark
    ? 'bg-[#171A1E] border-[#252A32]'
    : 'bg-slate-50 border-slate-200';
  const tileClass = isDark
    ? 'bg-[#121518] border-[#252A32]'
    : 'bg-white border-slate-200';
  const labelMutedClass = isDark ? 'text-neutral-400' : 'text-slate-500';
  const textStrongClass = isDark ? 'text-white' : 'text-slate-900';
  const dividerLineClass = isDark ? 'border-[#22262A]' : 'border-slate-200';
  const accentNoticeClass = isDark
    ? 'bg-[#F4511E]/10 border-[#F4511E]/30 text-[#FF8A65]'
    : 'bg-[#F4511E]/8 border-[#F4511E]/25 text-[#C2410C]';
  const neutralPillClass = isDark
    ? 'bg-neutral-500/15 border-neutral-500/35 text-neutral-300'
    : 'bg-slate-100 border-slate-300 text-slate-700';

  return (
    <div className="w-full space-y-5 pb-8 font-sans">
      {/* ── TOP HEADER WITH TAB SWITCHER ── */}
      <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b transition-colors ${dividerLineClass}`}>
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              if (window.history.length > 1) {
                navigate(-1);
              } else {
                navigate('/');
              }
            }}
            className={`w-9 h-9 flex items-center justify-center rounded-lg transition-colors cursor-pointer shrink-0 ${
              isDark
                ? 'text-neutral-300 hover:text-white hover:bg-white/5'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
            }`}
            title={tr('Kembali', 'Back')}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className={`text-base sm:text-lg font-bold tracking-tight ${textStrongClass}`}>
              {activeTab === 'list' ? tr('Daftar Bukti Kas Keluar', 'Cash Out List') : tr('Buat Bukti Kas Keluar', 'Create Cash Out')}
            </h1>
            <p className={`text-xs mt-0.5 ${labelMutedClass}`}>
              {activeTab === 'list'
                ? tr('Daftar bukti kas keluar ke pemasok & pelunasan kas operasional', 'List of cash out disbursements to suppliers & operational cash settlements')
                : tr('Formulir pengeluaran kas pemasok & operasional tambang', 'Supplier cash disbursement & mining operational expense form')}
            </p>
          </div>
        </div>

        <SubmenuSwitcher modulePath="/bkk" className="self-start sm:self-auto shrink-0" />
      </div>

      <Breadcrumbs className="mb-0" />

      {/* ════════════════════════════════════════════════════════════════════════
          VIEW 1 — DAFTAR BKK (List of Cash Out transactions)
         ════════════════════════════════════════════════════════════════════════ */}
      {activeTab === 'list' && (
        <div className="space-y-3">
          {/* ── Search Input ── */}
          <SearchBar
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            onClear={() => setSearchFilter('')}
            placeholder={tr('Ketik nomor transaksi, customer, supplier, material...', 'Type transaction number, customer, supplier, material...')}
            size="md"
          />

          {/* ── Toolbar: count + controls ── */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-0.5">
            <span className={`text-xs ${labelMutedClass}`}>
              {tr('Total', 'Total')} <strong className={`font-mono tabular-nums ${textStrongClass}`}>{filteredBkk.length}</strong> {tr('Bukti Kas Keluar (BKK)', 'Cash-Out Vouchers (BKK)')}
            </span>

            <div className="flex items-center gap-1.5">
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
                className={`w-8 h-8 flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                  statusFilter !== 'ALL'
                    ? accentNoticeClass
                    : isDark
                      ? 'border-[#262A30] bg-[#14171A] text-neutral-300 hover:border-[#F4511E] hover:text-[#F4511E]'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-[#F4511E] hover:text-[#F4511E]'
                }`}
                title={tr(`Filter Status: ${statusFilter}`, `Status Filter: ${statusFilter}`)}
              >
                <Filter className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => addToast(tr('Pilih rentang tanggal transaksi kas keluar', 'Select cash-out transaction date range'), 'info')}
                className={`w-8 h-8 flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                  isDark
                    ? 'border-[#262A30] bg-[#14171A] text-neutral-300 hover:border-[#F4511E] hover:text-[#F4511E]'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-[#F4511E] hover:text-[#F4511E]'
                }`}
                title={tr('Rentang Tanggal', 'Date Range')}
              >
                <Calendar className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={handleResetList}
                className={`w-8 h-8 flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                  isDark
                    ? 'border-[#262A30] bg-[#14171A] text-neutral-300 hover:border-[#F4511E] hover:text-[#F4511E]'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-[#F4511E] hover:text-[#F4511E]'
                }`}
                title={tr('Refresh Data', 'Refresh Data')}
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>

              {/* View Mode Toggle: List / Grid */}
              <div className={`flex items-center p-0.5 rounded-lg border gap-0.5 ml-1 ${subSurfaceClass}`}>
                <button
                  type="button"
                  onClick={() => handleSetViewMode('list')}
                  className={`flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                    viewMode === 'list'
                      ? 'bg-[#F4511E] text-white shadow-xs'
                      : isDark
                        ? 'text-neutral-400 hover:text-white'
                        : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title={tr('Tampilan List', 'List View')}
                >
                  <LayoutList className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">List</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSetViewMode('grid')}
                  className={`flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                    viewMode === 'grid'
                      ? 'bg-[#F4511E] text-white shadow-xs'
                      : isDark
                        ? 'text-neutral-400 hover:text-white'
                        : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title={tr('Tampilan Grid', 'Grid View')}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Grid</span>
                </button>
              </div>
            </div>
          </div>

          {/* ── Status Chips ── */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {[
              { id: 'ALL', label: tr('Semua', 'All'), count: counts.all, Icon: null },
              { id: 'PENDING', label: tr('Approval', 'Approval'), count: counts.pending, Icon: Lock },
              { id: 'APPROVED', label: tr('Siap Cetak', 'Ready to Print'), count: counts.approved, Icon: Printer },
              { id: 'VERIFIKASI', label: tr('Verifikasi', 'Verification'), count: counts.verification, Icon: ShieldCheck },
              { id: 'REVISI', label: tr('Revisi', 'Revision'), count: counts.revision, Icon: RotateCw },
              { id: 'LUNAS', label: tr('Lunas', 'Paid'), count: counts.paid, Icon: CheckCircle2 },
            ].map(({ id, label, count, Icon }) => {
              const active = statusFilter === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setStatusFilter(id)}
                  className={`h-8 px-3 rounded-full border text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                    active
                      ? 'bg-[#F4511E] border-[#F4511E] text-white shadow-xs'
                      : isDark
                        ? 'bg-[#14171A] border-[#262A30] text-neutral-400 hover:text-white hover:border-[#F4511E]/50'
                        : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:border-[#F4511E]/50'
                  }`}
                >
                  {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
                  <span>{label}</span>
                  <span className="font-mono tabular-nums opacity-85">({count})</span>
                </button>
              );
            })}
          </div>

          {/* ── BKK Items List ── */}
          {filteredBkk.length === 0 ? (
            <div className={`p-10 text-center border rounded-2xl space-y-3 ${sectionCardClass}`}>
              <Receipt className={`w-10 h-10 opacity-40 mx-auto ${labelMutedClass}`} />
              <div className={`text-sm font-bold ${textStrongClass}`}>
                {tr('Tidak ada data Bukti Kas Keluar yang sesuai filter', 'No Cash Out data matches your filters')}
              </div>
              <p className={`text-xs ${labelMutedClass}`}>
                {tr('Coba atur ulang filter pencarian untuk melihat data lainnya.', 'Try resetting search filters to see other records.')}
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                <Button size="sm" variant="outline" onClick={handleResetList} className="h-8 px-3 text-xs">
                  {tr('Atur Ulang Filter', 'Reset Filters')}
                </Button>
              </div>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredBkk.map((item) => (
                <CashOutCard
                  key={item.id}
                  item={item}
                  viewMode="grid"
                  onDelete={() => setDeleteConfirmItem(item)}
                  onInfo={() => setWorkflowModalItem(item)}
                  onPrint={() => setPrintModalItem(item)}
                  canDelete={canDeleteBkkItem(item)}
                  tr={tr}
                  isDark={isDark}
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
                  onPrint={() => setPrintModalItem(item)}
                  canDelete={canDeleteBkkItem(item)}
                  tr={tr}
                  isDark={isDark}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════════
          VIEW 2 — CREATE CASHOUT FORM (Symmetrical 4-Section Layout, max-w-2xl)
         ════════════════════════════════════════════════════════════════════════ */}
      {activeTab === 'create' && (
        <div className="max-w-2xl mx-auto py-1">
          <form onSubmit={handleCreateSubmit} className="space-y-4 font-sans">
            {/* Form Title Strip */}
            <div className={`border rounded-xl p-4 sm:p-5 flex items-center justify-between gap-3 flex-wrap ${sectionCardClass}`}>
              <div className="min-w-0">
                <h2 className={`text-sm sm:text-base font-bold tracking-tight flex items-center gap-2 ${textStrongClass}`}>
                  <Receipt className="w-4 h-4 text-[#F4511E] shrink-0" />
                  <span>{tr('Formulir Pengajuan BKK (Cash Out)', 'BKK (Cash Out) Submission Form')}</span>
                </h2>
                <p className={`text-xs mt-0.5 ${labelMutedClass}`}>
                  {tr('Pilih pesanan yang telah memiliki Jurnal LOCKED untuk pengeluaran kas supplier', 'Select orders with LOCKED Journals for supplier cash disbursement')}
                </p>
              </div>
              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap ${accentNoticeClass}`}>
                {tr('Alur Sah PT BAS', 'Official PT BAS Flow')}
              </span>
            </div>

            {/* ── SECTION 1: CUSTOMER & ORDER ── */}
            <div className={`border rounded-xl p-4 sm:p-5 space-y-3.5 ${sectionCardClass}`}>
              <div className={`flex items-center justify-between gap-2 pb-2.5 border-b ${dividerLineClass}`}>
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-md bg-[#F4511E] text-white text-[11px] font-mono tabular-nums font-bold inline-flex items-center justify-center shrink-0">
                    1
                  </span>
                  <h3 className={`text-xs font-bold uppercase tracking-wider ${textStrongClass}`}>
                    {tr('Pelanggan & Pesanan', 'Customer & Order')}
                  </h3>
                </div>
                <span className={`text-[11px] font-mono tabular-nums ${labelMutedClass}`}>
                  {loadingOrders && availableOrders.length === 0
                    ? tr('Memuat...', 'Loading...')
                    : `${availableCustomers.length} ${tr('PT Tersedia', 'Available')}`}
                </span>
              </div>

              <div className="space-y-1">
                <label className={`text-[11px] font-semibold block ${isDark ? 'text-neutral-300' : 'text-slate-700'}`}>
                  {tr('PT (Customer)', 'Company (Customer)')} <span className="text-[#F4511E]">*</span>
                </label>
                <Select
                  value={formCustomerId}
                  disabled={loadingOrders && availableOrders.length === 0}
                  onChange={(e) => handleSelectCustomer(e.target.value)}
                  searchPlaceholder={tr('Cari PT / Customer...', 'Search Company / Customer...')}
                  required
                  className="rounded-lg"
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className={`text-[11px] font-semibold ${isDark ? 'text-neutral-300' : 'text-slate-700'}`}>
                      {tr('Nomor RO', 'RO Number')} <span className="text-[#F4511E]">*</span>
                    </label>
                    {formCustomerId && (
                      <span className={`text-[10px] font-mono tabular-nums ${labelMutedClass}`}>
                        {availableRosForCustomer.length} {tr('tersedia', 'available')}
                      </span>
                    )}
                  </div>
                  <Select
                    value={formRoNumber}
                    disabled={!formCustomerId || availableRosForCustomer.length === 0}
                    onChange={(e) => handleSelectCompletedOrder(e.target.value)}
                    searchPlaceholder={tr('Cari nomor RO...', 'Search RO number...')}
                    required
                    className="rounded-lg"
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
                  <label className={`text-[11px] font-semibold block ${isDark ? 'text-neutral-300' : 'text-slate-700'}`}>
                    {tr('Nomor PO Customer', 'Customer PO Number')}{' '}
                    <span className={`font-normal ${labelMutedClass}`}>({tr('Opsional', 'Optional')})</span>
                  </label>
                  <input
                    type="text"
                    value={formPoNumber}
                    onChange={(e) => setFormPoNumber(e.target.value)}
                    placeholder={tr('Belum ada PO (opsional)', 'No PO yet (optional)')}
                    disabled={!formRoNumber}
                    className={`w-full h-9 text-xs font-mono tabular-nums rounded-lg px-3 border focus:outline-none focus:border-[#F4511E] focus:ring-1 focus:ring-[#F4511E]/30 disabled:opacity-50 transition-colors ${
                      isDark
                        ? 'bg-[#121518] border-[#252A32] text-white placeholder-neutral-500'
                        : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                    }`}
                  />
                </div>
              </div>
            </div>

            {/* ── SECTION 2: LOCKED DAILY JOURNALS ── */}
            <div className={`border rounded-xl p-4 sm:p-5 space-y-3 ${sectionCardClass}`}>
              <div className={`flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b ${dividerLineClass}`}>
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-md bg-[#F4511E] text-white text-[11px] font-mono tabular-nums font-bold inline-flex items-center justify-center shrink-0">
                    2
                  </span>
                  <h3 className={`text-xs font-bold uppercase tracking-wider ${textStrongClass}`}>
                    {tr('Jurnal Harian (Status LOCKED)', 'Daily Journals (LOCKED Status)')} <span className="text-[#F4511E]">*</span>
                  </h3>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {/* Mode Toggle: Per Journal / Per GI */}
                  <div className={`inline-flex rounded-lg border p-0.5 text-[11px] font-semibold ${subSurfaceClass}`}>
                    <button
                      type="button"
                      onClick={() => handleChangeSelectionMode('PER_JOURNAL')}
                      className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                        selectionMode === 'PER_JOURNAL'
                          ? 'bg-[#F4511E] text-white shadow-sm'
                          : isDark ? 'text-neutral-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tr('Per Jurnal', 'Per Journal')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleChangeSelectionMode('PER_GI')}
                      className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                        selectionMode === 'PER_GI'
                          ? 'bg-[#F4511E] text-white shadow-sm'
                          : isDark ? 'text-neutral-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tr('Per GI (Surat Jalan)', 'Per GI (Surat Jalan)')}
                    </button>
                  </div>

                  {availableJurnalsForRo.length > 0 && (
                    <button
                      type="button"
                      onClick={handleSelectAllJurnals}
                      className="text-xs text-[#F4511E] hover:underline font-semibold cursor-pointer"
                    >
                      {selectionMode === 'PER_GI'
                        ? (allAvailableGisForRo.length > 0 && selectedGiIds.length === allAvailableGisForRo.length
                          ? tr('Batal Pilih Semua GI', 'Deselect All GIs')
                          : tr(`Pilih Semua GI (${allAvailableGisForRo.length})`, `Select All GIs (${allAvailableGisForRo.length})`))
                        : (selectedJurnalIds.length === availableJurnalsForRo.length
                          ? tr('Batal Pilih Semua', 'Deselect All')
                          : tr('Pilih Semua', 'Select All'))}
                    </button>
                  )}
                </div>
              </div>

              {!formRoNumber ? (
                <div className={`p-4 rounded-xl border border-dashed text-xs text-center ${subSurfaceClass} ${labelMutedClass}`}>
                  {tr('Pilih PT dan Nomor RO terlebih dahulu untuk melihat daftar Jurnal LOCKED yang tersedia.', 'Select a Customer and RO Number first to view available LOCKED Journals.')}
                </div>
              ) : availableJurnalsForRo.length === 0 ? (
                <div className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${subSurfaceClass} ${labelMutedClass}`}>
                  <CheckCircle2 className="w-4 h-4 text-[#F4511E] shrink-0" />
                  <span>{tr('Tidak ada Jurnal LOCKED yang tersisa untuk RO ini (semua sudah masuk BKK atau masih OPEN).', 'No remaining LOCKED Journals for this RO (all are already in a BKK or still OPEN).')}</span>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[28rem] overflow-y-auto custom-scrollbar pr-0.5">
                  {availableJurnalsForRo.map((j) => {
                    const isExpanded = expandedCreateJurnalIds.has(j.jurnalId);
                    const availGis = j.gis.filter((g) => g.isAvailable !== false);
                    const availGiIds = availGis.map((g) => Number(g.suratJalanId || g.id));
                    const selectedInJournalCount = availGiIds.filter((id) => selectedGiIds.includes(id)).length;
                    const isAllGisInJournalSelected = availGiIds.length > 0 && selectedInJournalCount === availGiIds.length;
                    const isJournalChecked = selectionMode === 'PER_GI'
                      ? isAllGisInJournalSelected
                      : selectedJurnalIds.includes(j.jurnalId);
                    const isJournalPartialSelected = selectionMode === 'PER_GI' && selectedInJournalCount > 0 && !isAllGisInJournalSelected;

                    return (
                      <div
                        key={j.jurnalId}
                        className={`rounded-xl border transition-colors text-xs overflow-hidden ${
                          isJournalChecked || isJournalPartialSelected
                            ? accentNoticeClass
                            : isDark
                              ? 'bg-[#171A1E] border-[#252A32] text-neutral-300'
                              : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        {/* Journal Header Row */}
                        <div className="flex items-center justify-between gap-3 p-3">
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <input
                              type="checkbox"
                              checked={isJournalChecked}
                              ref={(el) => {
                                if (el) el.indeterminate = isJournalPartialSelected;
                              }}
                              onChange={() =>
                                selectionMode === 'PER_GI'
                                  ? handleToggleAllGisInJurnal(j)
                                  : handleToggleJurnal(j.jurnalId)
                              }
                              className="w-4 h-4 accent-[#F4511E] rounded cursor-pointer shrink-0"
                            />
                            <button
                              type="button"
                              onClick={() => handleToggleCreateJurnalExpand(j.jurnalId)}
                              className="min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className={`font-mono tabular-nums font-bold ${textStrongClass}`}>{j.tanggalJurnal}</span>
                                <span className={`px-2 py-0.5 rounded-full text-[9px] font-semibold border ${neutralPillClass}`}>
                                  LOCKED
                                </span>
                                {j.isPartiallyCashedOut && (
                                  <span className="px-2 py-0.5 rounded-full text-[9px] font-semibold border border-amber-500/40 bg-amber-500/10 text-amber-500">
                                    {tr(`${j.availableGiCount}/${j.totalGiCount} GI tersedia`, `${j.availableGiCount}/${j.totalGiCount} GIs available`)}
                                  </span>
                                )}
                                <span className={`text-[11px] font-semibold truncate ${labelMutedClass}`}>
                                  {j.materials.join(' + ')}
                                </span>
                              </div>
                              <div className={`text-[11px] mt-0.5 ${labelMutedClass}`}>
                                <span className="font-mono tabular-nums">
                                  {selectionMode === 'PER_GI' && selectedInJournalCount > 0
                                    ? tr(`${selectedInJournalCount}/${j.availableGiCount} GI dipilih`, `${selectedInJournalCount}/${j.availableGiCount} GIs selected`)
                                    : `${j.availableGiCount || j.jumlahSj} GI`}
                                </span>{' '}
                                &bull; <strong className={`font-mono tabular-nums ${textStrongClass}`}>{j.totalVolume} m³</strong>
                              </div>
                            </button>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs font-mono tabular-nums font-bold text-[#F4511E]">
                              {formatCurrency(j.totalNominalBeli)}
                            </span>
                            {j.gis.length > 0 && (
                              <button
                                type="button"
                                onClick={() => handleToggleCreateJurnalExpand(j.jurnalId)}
                                className={`p-1 rounded-md border transition-colors cursor-pointer ${subSurfaceClass}`}
                                title={tr('Lihat rincian GI / Surat Jalan', 'Toggle GI / Surat Jalan details')}
                              >
                                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Expandable GI / Surat Jalan List */}
                        {isExpanded && j.gis.length > 0 && (
                          <div className={`border-t px-3 py-2 space-y-1.5 ${dividerLineClass} ${isDark ? 'bg-[#121518]/60' : 'bg-white/70'}`}>
                            {j.gis.map((g) => {
                              const gid = Number(g.suratJalanId || g.id);
                              const isAvail = g.isAvailable !== false;
                              const isGiChecked = selectionMode === 'PER_GI'
                                ? selectedGiIds.includes(gid)
                                : (isAvail && selectedJurnalIds.includes(j.jurnalId));
                              const { notaDate, expenseDate } = deriveGiDates(g);
                              const giDisplayNo = g.nomorNota || g.nomorSuratJalan || `GI-${gid}`;

                              return (
                                <label
                                  key={gid}
                                  className={`flex items-start justify-between gap-2.5 p-2 rounded-lg border text-[11px] transition-colors ${
                                    !isAvail
                                      ? isDark
                                        ? 'bg-[#171A1E]/40 border-[#252A32]/60 text-neutral-500 opacity-65 cursor-not-allowed'
                                        : 'bg-slate-100 border-slate-200 text-slate-400 opacity-75 cursor-not-allowed'
                                      : isGiChecked
                                        ? isDark
                                          ? 'bg-[#F4511E]/10 border-[#F4511E]/50 text-white cursor-pointer'
                                          : 'bg-orange-50 border-orange-300 text-slate-900 cursor-pointer'
                                        : isDark
                                          ? 'bg-[#171A1E] border-[#252A32] text-neutral-300 hover:border-[#F4511E]/40 cursor-pointer'
                                          : 'bg-white border-slate-200 text-slate-700 hover:border-[#F4511E]/40 cursor-pointer'
                                  }`}
                                >
                                  <div className="flex items-start gap-2 min-w-0">
                                    <input
                                      type="checkbox"
                                      checked={isGiChecked}
                                      disabled={!isAvail || selectionMode !== 'PER_GI'}
                                      onChange={() => handleToggleGi(gid)}
                                      className="w-3.5 h-3.5 mt-0.5 accent-[#F4511E] rounded cursor-pointer disabled:cursor-not-allowed shrink-0"
                                    />
                                    <div className="min-w-0 space-y-0.5">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className={`font-mono font-bold ${isAvail ? textStrongClass : ''}`}>{giDisplayNo}</span>
                                        {g.nopol && (
                                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-mono border ${neutralPillClass}`}>
                                            {g.nopol}
                                          </span>
                                        )}
                                        <span className="truncate font-medium">{g.materialNama}</span>
                                        {!isAvail && (
                                          <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                                            {tr('Sudah BKK:', 'Cashed Out:')} {g.activeNomorBkk || 'BKK'}
                                          </span>
                                        )}
                                      </div>
                                      <div className={`flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] ${labelMutedClass}`}>
                                        <span>
                                          Vol: <strong className={`font-mono tabular-nums ${isAvail ? textStrongClass : ''}`}>{Number(g.volume || 0).toFixed(2)} m³</strong>
                                        </span>
                                        <span>
                                          {tr('Tgl Nota:', 'Nota Date:')} <strong className="font-mono tabular-nums">{notaDate ? formatDate(notaDate) : '-'}</strong>
                                        </span>
                                        <span>
                                          {tr('Tgl Biaya:', 'Expense Date:')} <strong className="font-mono tabular-nums">{expenseDate ? formatDate(expenseDate) : '-'}</strong>
                                        </span>
                                      </div>
                                      {g.pairedJasaAngkut && (
                                        <div className={`text-[9px] ${labelMutedClass}`}>
                                          {tr('Termasuk', 'Includes')} {g.pairedJasaAngkut.materialNama}:{' '}
                                          <span className="font-mono tabular-nums">{formatCurrency(g.pairedJasaAngkut.nominalBeli)}</span>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <span className={`font-mono tabular-nums font-bold ${isAvail ? 'text-[#F4511E]' : ''}`}>
                                      {formatCurrency(g.totalNominalBeli || g.rootNominalBeli || 0)}
                                    </span>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* ── SECTION 3: SUPPLIER & BANK ACCOUNT ── */}
            <div className={`border rounded-xl p-4 sm:p-5 space-y-3 ${sectionCardClass}`}>
              <div className={`flex items-center justify-between gap-2 pb-2.5 border-b ${dividerLineClass}`}>
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-md bg-[#F4511E] text-white text-[11px] font-mono tabular-nums font-bold inline-flex items-center justify-center shrink-0">
                    3
                  </span>
                  <h3 className={`text-xs font-bold uppercase tracking-wider ${textStrongClass}`}>
                    {tr('Supplier & Rekening Pembayaran', 'Supplier & Payment Account')}
                  </h3>
                </div>
              </div>

              <div className="space-y-1">
                <label className={`text-[11px] font-semibold block ${isDark ? 'text-neutral-300' : 'text-slate-700'}`}>
                  {tr('Supplier Vendor', 'Vendor Supplier')} <span className="text-[#F4511E]">*</span>
                </label>
                <Select
                  value={formSupplierId}
                  onChange={(e) => setFormSupplierId(e.target.value)}
                  searchPlaceholder={tr('Cari supplier...', 'Search supplier...')}
                  required
                  className="rounded-lg"
                >
                  <option value="">{tr('— Pilih Supplier —', '— Select Supplier —')}</option>
                  {suppliers.filter((s) => s.aktif !== false).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div className={`border rounded-xl p-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs ${subSurfaceClass}`}>
                <div>
                  <span className={`text-[10px] font-semibold uppercase tracking-wider block ${labelMutedClass}`}>
                    {tr('Rekening Tujuan', 'Destination Account')}
                  </span>
                  <span className={`font-mono tabular-nums font-semibold block mt-0.5 ${textStrongClass}`}>
                    {nomorRekeningDisplay || '-'}
                  </span>
                </div>
                <div>
                  <span className={`text-[10px] font-semibold uppercase tracking-wider block ${labelMutedClass}`}>
                    {tr('Atas Nama / Penerima', 'Account Holder / Recipient')}
                  </span>
                  <span className={`font-semibold truncate block mt-0.5 ${textStrongClass}`}>
                    {rekeningAtasNamaDisplay || penerimaDisplay || '-'}
                  </span>
                </div>
              </div>
            </div>

            {/* ── SECTION 4: TRANSACTION NOTES & SUMMARY ── */}
            <div className={`border rounded-xl p-4 sm:p-5 space-y-4 ${sectionCardClass}`}>
              <div className={`flex items-center justify-between gap-2 pb-2.5 border-b ${dividerLineClass}`}>
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-md bg-[#F4511E] text-white text-[11px] font-mono tabular-nums font-bold inline-flex items-center justify-center shrink-0">
                    4
                  </span>
                  <h3 className={`text-xs font-bold uppercase tracking-wider ${textStrongClass}`}>
                    {tr('Keterangan & Ringkasan', 'Notes & Summary')}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={handleAddKeterangan}
                  className="text-xs text-[#F4511E] hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{tr('Tambah Baris', 'Add Row')}</span>
                </button>
              </div>

              <div className="space-y-3">
                {keteranganList.map((ket) => {
                  const isAdjustment = ket.type === 'deduction' || ket.type === 'addition';
                  const isDeduction = ket.type === 'deduction';
                  const calcRes = isAdjustment ? adjustmentSummary.rowResults.get(ket.id) : null;
                  const effectiveSign = isDeduction ? '−' : '+';
                  const canRemove = keteranganList.length > 1;
                  return (
                    <div
                      key={ket.id}
                      className={`rounded-xl border transition-colors ${
                        isAdjustment
                          ? isDark
                            ? 'bg-[#121518] border-[#252A32] p-3.5 space-y-3'
                            : 'bg-slate-50/80 border-slate-200 p-3.5 space-y-3'
                          : 'border-transparent'
                      }`}
                    >
                      {/* Row 1: Type | Description | Remove (all exact h-9) */}
                      <div className={`grid gap-2.5 items-center ${canRemove ? 'grid-cols-[144px_minmax(0,1fr)_36px]' : 'grid-cols-[144px_minmax(0,1fr)]'}`}>
                        <Select
                          value={ket.type}
                          onChange={(e) => handleUpdateKeterangan(ket.id, 'type', e.target.value)}
                          searchable={false}
                          className="h-9 rounded-lg"
                        >
                          {KETERANGAN_TYPES.map((t) => (
                            <option key={t} value={t}>{getKeteranganTypeLabel(t)}</option>
                          ))}
                        </Select>
                        <input
                          type="text"
                          value={ket.deskripsi}
                          onChange={(e) => handleUpdateKeterangan(ket.id, 'deskripsi', e.target.value)}
                          placeholder={
                            isAdjustment
                              ? isDeduction
                                ? tr('Keterangan potongan (mis. susut muatan)...', 'Deduction description...')
                                : tr('Keterangan tambahan (mis. biaya ekstra)...', 'Addition description...')
                              : tr('Deskripsi keterangan...', 'Note description...')
                          }
                          className={`w-full h-9 text-xs rounded-lg px-3 border focus:outline-none focus:border-[#F4511E] focus:ring-1 focus:ring-[#F4511E]/30 transition-colors ${
                            isDark
                              ? 'bg-[#14171A] border-[#252A32] text-white placeholder-neutral-500'
                              : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                          }`}
                        />
                        {canRemove && (
                          <button
                            type="button"
                            onClick={() => handleRemoveKeterangan(ket.id)}
                            className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                              isDark
                                ? 'bg-[#14171A] border-[#252A32] text-neutral-400 hover:border-[#F4511E] hover:text-[#F4511E]'
                                : 'bg-white border-slate-300 text-slate-500 hover:border-[#F4511E] hover:text-[#F4511E]'
                            }`}
                            title={tr('Hapus', 'Remove')}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {/* Row 2: Symmetrical Calculation Grid (Qty | Operator | Price | Period? | Amount) */}
                      {isAdjustment && (
                        <div
                          className={`grid gap-2.5 items-end pt-3 border-t ${dividerLineClass} ${
                            selectedPeriodBreakdown.isMultiMonth
                              ? 'grid-cols-2 sm:grid-cols-[minmax(0,1fr)_84px_minmax(0,1fr)_128px_minmax(0,1.2fr)]'
                              : 'grid-cols-2 sm:grid-cols-[minmax(0,1fr)_88px_minmax(0,1fr)_minmax(0,1.2fr)]'
                          }`}
                        >
                          <div className="min-w-0">
                            <label className={`text-[10px] font-semibold uppercase tracking-wider block mb-1.5 leading-none ${labelMutedClass}`}>
                              {tr('Qty (m³)', 'Qty (m³)')} <span className="text-[#F4511E]">*</span>
                            </label>
                            <input
                              type="number"
                              step="any"
                              min="0"
                              value={ket.quantity ?? ''}
                              onChange={(e) => handleUpdateKeterangan(ket.id, 'quantity', e.target.value)}
                              placeholder="0.00"
                              required
                              className={`w-full h-9 text-xs font-mono tabular-nums rounded-lg px-3 border focus:outline-none focus:border-[#F4511E] focus:ring-1 focus:ring-[#F4511E]/30 ${
                                calcRes && !calcRes.validQty
                                  ? 'border-[#F4511E]'
                                  : isDark
                                    ? 'border-[#252A32]'
                                    : 'border-slate-300'
                              } ${isDark ? 'bg-[#14171A] text-white placeholder-neutral-500' : 'bg-white text-slate-900 placeholder-slate-400'}`}
                            />
                          </div>

                          <div className="min-w-0">
                            <label className={`text-[10px] font-semibold uppercase tracking-wider block mb-1.5 leading-none text-center ${labelMutedClass}`}>
                              {tr('Op', 'Operator')}
                            </label>
                            <Select
                              value="x"
                              disabled
                              searchable={false}
                              hideArrow
                              className="h-9 rounded-lg font-mono font-bold text-center justify-center"
                            >
                              <option value="x">X</option>
                            </Select>
                          </div>

                          <div className="min-w-0">
                            <label className={`text-[10px] font-semibold uppercase tracking-wider block mb-1.5 leading-none ${labelMutedClass}`}>
                              {tr('Harga (per m³)', 'Price (per m³)')} <span className="text-[#F4511E]">*</span>
                            </label>
                            <input
                              type="number"
                              step="any"
                              min="0"
                              value={ket.price ?? ''}
                              onChange={(e) => handleUpdateKeterangan(ket.id, 'price', e.target.value)}
                              placeholder="0.00"
                              required
                              className={`w-full h-9 text-xs font-mono tabular-nums rounded-lg px-3 border focus:outline-none focus:border-[#F4511E] focus:ring-1 focus:ring-[#F4511E]/30 ${
                                calcRes && !calcRes.validPrice
                                  ? 'border-[#F4511E]'
                                  : isDark
                                    ? 'border-[#252A32]'
                                    : 'border-slate-300'
                              } ${isDark ? 'bg-[#14171A] text-white placeholder-neutral-500' : 'bg-white text-slate-900 placeholder-slate-400'}`}
                            />
                          </div>

                          {selectedPeriodBreakdown.isMultiMonth && (
                            <div className="min-w-0">
                              <label className={`text-[10px] font-semibold uppercase tracking-wider block mb-1.5 leading-none ${labelMutedClass}`}>
                                {tr('Periode', 'Period')}
                              </label>
                              <Select
                                value={ket.periode || ''}
                                onChange={(e) => handleUpdateKeterangan(ket.id, 'periode', e.target.value)}
                                searchable={false}
                                className="h-9 rounded-lg font-mono"
                              >
                                <option value="">{selectedPeriodBreakdown.latestPeriod}</option>
                                {selectedPeriodBreakdown.periods.map((p) => (
                                  <option key={p} value={p}>{p}</option>
                                ))}
                              </Select>
                            </div>
                          )}

                          <div className={`min-w-0 ${selectedPeriodBreakdown.isMultiMonth ? 'col-span-2 sm:col-span-1' : 'col-span-2 sm:col-span-1'}`}>
                            <label className={`text-[10px] font-semibold uppercase tracking-wider block mb-1.5 leading-none text-right ${labelMutedClass}`}>
                              {tr('Subtotal', 'Amount')}
                            </label>
                            <div
                              title={calcRes?.valid ? `${effectiveSign} ${formatCurrencyExact(calcRes.amount)}` : ''}
                              className={`h-9 px-3 rounded-lg border flex items-center justify-end font-mono tabular-nums text-xs whitespace-nowrap overflow-hidden ${
                                calcRes?.valid
                                  ? `${accentNoticeClass} font-bold text-[#F4511E]`
                                  : isDark
                                    ? 'bg-[#14171A] border-[#252A32] text-neutral-500'
                                    : 'bg-white border-slate-300 text-slate-400'
                              }`}
                            >
                              <span className="truncate">
                                {calcRes?.valid
                                  ? `${effectiveSign} ${formatCurrencyExact(calcRes.amount)}`
                                  : 'IDR 0.00'}
                              </span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {(adjustmentSummary.isTotalNonPositive || adjustmentSummary.invalidPeriods.length > 0) && (
                <div className={`rounded-xl border p-3 text-xs flex items-start gap-2 ${accentNoticeClass}`}>
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#F4511E]" />
                  <div className="space-y-0.5">
                    {adjustmentSummary.isTotalNonPositive && (
                      <p>
                        {tr(
                          'Total Nilai Cash-Out harus lebih besar dari 0 setelah penyesuaian.',
                          'Total Cash-Out Value must be greater than 0 after adjustments.'
                        )}
                      </p>
                    )}
                    {adjustmentSummary.invalidPeriods.map((ip) => (
                      <p key={ip.periode}>
                        {tr(
                          `Nominal periode ${ip.periode} menjadi ${formatCurrencyExact(ip.nominal)} (harus > 0).`,
                          `Period ${ip.periode} total is ${formatCurrencyExact(ip.nominal)} (must be > 0).`
                        )}
                      </p>
                    ))}
                  </div>
                </div>
              )}

              {/* Compact Base + Adjustment Strip (keeps all 3 KPI cards strictly equal height) */}
              {adjustmentSummary.adjustmentCount > 0 && (
                <div className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-lg border text-[11px] font-mono tabular-nums ${subSurfaceClass}`}>
                  <div className="flex items-center gap-1.5">
                    <span className={labelMutedClass}>{tr('Nilai Dasar:', 'Base Value:')}</span>
                    <span className={`font-semibold ${textStrongClass}`}>
                      {formatCurrencyExact(adjustmentSummary.baseTotal)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className={labelMutedClass}>
                      {tr(`Penyesuaian (${adjustmentSummary.adjustmentCount}):`, `Adjustments (${adjustmentSummary.adjustmentCount}):`)}
                    </span>
                    <span className="font-bold text-[#F4511E]">
                      {adjustmentSummary.netAdjustment > 0 ? '+' : adjustmentSummary.netAdjustment < 0 ? '−' : ''}
                      {formatCurrencyExact(Math.abs(adjustmentSummary.netAdjustment))}
                    </span>
                  </div>
                </div>
              )}

              {/* Equal 3-Column Financial Summary (strictly symmetrical 2-line cards) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className={`border rounded-xl p-3.5 min-h-[74px] flex flex-col items-center justify-center text-center ${subSurfaceClass}`}>
                  <span className={`text-[10px] font-semibold uppercase tracking-wider leading-none ${labelMutedClass}`}>
                    {selectionMode === 'PER_GI'
                      ? tr('GI Dipilih', 'Selected GIs')
                      : tr('Jurnal Dipilih', 'Selected Journals')}
                  </span>
                  <span className={`text-sm font-mono tabular-nums font-bold mt-2 leading-none ${textStrongClass}`}>
                    {selectionMode === 'PER_GI'
                      ? `${selectedJurnalsSummary.giCount} (${selectedJurnalsSummary.journalCount} J)`
                      : selectedJurnalsSummary.journalCount}
                  </span>
                </div>
                <div className={`border rounded-xl p-3.5 min-h-[74px] flex flex-col items-center justify-center text-center ${subSurfaceClass}`}>
                  <span className={`text-[10px] font-semibold uppercase tracking-wider leading-none ${labelMutedClass}`}>
                    {tr('Volume Kirim', 'Delivery Volume')}
                  </span>
                  <span className={`text-sm font-mono tabular-nums font-bold mt-2 leading-none ${textStrongClass}`}>
                    {selectedJurnalsSummary.totalVolume} m³
                  </span>
                </div>
                <div className={`border rounded-xl p-3.5 min-h-[74px] flex flex-col items-center justify-center text-center ${accentNoticeClass}`}>
                  <span className="text-[10px] font-semibold uppercase tracking-wider leading-none">
                    {tr('Total Nilai Cash-Out', 'Total Cash-Out Value')}
                  </span>
                  <span className="text-sm font-mono tabular-nums font-bold text-[#F4511E] mt-2 leading-none truncate max-w-full">
                    {formatCurrencyExact(adjustmentSummary.finalTotalCashOut)}
                  </span>
                </div>
              </div>

              <Button
                type="submit"
                variant="primary"
                size="sm"
                icon={Lock}
                disabled={
                  !formCustomerId ||
                  !formRoNumber ||
                  (selectionMode === 'PER_GI' ? selectedGiIds.length === 0 : selectedJurnalIds.length === 0) ||
                  adjustmentSummary.hasInvalidRows ||
                  adjustmentSummary.isTotalNonPositive ||
                  adjustmentSummary.invalidPeriods.length > 0 ||
                  isSubmitting
                }
                className="w-full h-10 text-xs font-semibold justify-center bg-[#F4511E] hover:bg-[#D84315] border-[#F4511E] text-white cursor-pointer"
              >
                {isSubmitting ? tr('Mengajukan...', 'Submitting...') : tr('Ajukan Bukti Kas Keluar (Menunggu Persetujuan)', 'Submit Cash Out (Awaiting Approval)')}
              </Button>
            </div>
          </form>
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
            addToast(tr('Dokumen Cash-Out (BKK) berstatus ditolak atau ditarik tidak dapat dicetak.', 'Rejected or withdrawn Cash-Out (BKK) document cannot be printed.'), 'warning');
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
        maxWidth="max-w-md"
      >
        <div className="p-5 space-y-4 font-sans text-xs">
          <div className={`p-3.5 rounded-xl border flex items-start gap-2.5 leading-relaxed ${accentNoticeClass}`}>
            <Trash2 className="w-4 h-4 shrink-0 text-[#F4511E] mt-0.5" />
            <p className={isDark ? 'text-neutral-200' : 'text-slate-700'}>
              {tr('Apakah Anda yakin ingin menghapus data BKK Kas Keluar', 'Are you sure you want to delete Cash-Out Voucher')}{' '}
              <strong className={`font-mono tabular-nums ${textStrongClass}`}>{deleteConfirmItem?.kodeTransaksi}</strong> (
              {deleteConfirmItem?.customer || deleteConfirmItem?.perusahaan}) {tr('senilai', 'worth')}{' '}
              <strong className="font-mono tabular-nums text-[#F4511E]">{formatCurrency(deleteConfirmItem?.amount)}</strong>?
            </p>
          </div>
          <div className={`flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t ${dividerLineClass}`}>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteConfirmItem(null)}
              className="h-9 px-3.5 text-xs whitespace-nowrap justify-center w-full sm:w-auto"
            >
              {tr('Batal', 'Cancel')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={Trash2}
              onClick={() => {
                deleteBkk(deleteConfirmItem.id);
                setDeleteConfirmItem(null);
              }}
              className="h-9 px-3.5 text-xs whitespace-nowrap justify-center w-full sm:w-auto bg-[#F4511E] hover:bg-[#D84315] border-[#F4511E] text-white"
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
          <div className="p-5 space-y-4 font-sans text-xs">
            <div className={`p-3.5 rounded-xl border flex items-start gap-2.5 leading-relaxed ${accentNoticeClass}`}>
              <Trash2 className="w-4 h-4 shrink-0 text-[#F4511E] mt-0.5" />
              <p className={isDark ? 'text-neutral-200' : 'text-slate-700'}>
                {tr('Apakah Anda yakin ingin menghapus baris keterangan', 'Are you sure you want to delete the note row')}{' '}
                &ldquo;<strong className={textStrongClass}>{deleteNoteTarget.deskripsi}</strong>&rdquo;?
              </p>
            </div>
            <div className={`flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t ${dividerLineClass}`}>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDeleteNoteTarget(null)}
                className="h-9 px-3.5 text-xs whitespace-nowrap justify-center w-full sm:w-auto"
              >
                {tr('Batal', 'Cancel')}
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={Trash2}
                onClick={() => executeRemoveKeterangan(deleteNoteTarget.id)}
                className="h-9 px-3.5 text-xs whitespace-nowrap justify-center w-full sm:w-auto bg-[#F4511E] hover:bg-[#D84315] border-[#F4511E] text-white"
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
