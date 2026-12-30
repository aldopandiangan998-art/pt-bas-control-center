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
import { formatCurrency, formatDate, deriveGiDates } from '../../utils/formatters';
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
  const finSync = String(item.financeSyncStatus || 'NONE').toUpperCase();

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
      ) : isPending && finSync === 'REJECTED' ? (
        <span className={neutralMuted}>
          <X className="w-3 h-3" />
          <span>{tr('Ditolak Keuangan', 'Finance Rejected')}</span>
        </span>
      ) : isPending && finSync === 'APPROVED' ? (
        <span className={filledAccent}>
          <CheckCircle2 className="w-3 h-3" />
          <span>{tr('Disetujui Keuangan', 'Finance Approved')}</span>
        </span>
      ) : isPending && finSync === 'PENDING_APPROVAL' ? (
        <span className={tintedAccent}>
          <Clock className="w-3 h-3" />
          <span>{tr('Menunggu Keuangan', 'Awaiting Finance')}</span>
        </span>
      ) : isPending ? (
        <span className={neutralSolid}>
          <Upload className="w-3 h-3" />
          <span>{tr('Belum Diajukan', 'Not Submitted')}</span>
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

  const statusBadge = getBkkStatusBadge(item, tr, isDark);

  const cardSurface = isDark
    ? 'border-[#22262A] hover:border-[#323842] bg-[#14171A]'
    : 'border-slate-200 hover:border-slate-300 bg-white shadow-xs';
  const zone2Surface = isDark ? 'bg-[#111315]/50' : 'bg-slate-50/60';
  const subBox = isDark
    ? 'bg-[#121518] border-[#252A32]'
    : 'bg-white border-slate-200';
  const innerBox = isDark
    ? 'bg-[#171A1E] border-[#252A32]'
    : 'bg-slate-50 border-slate-200';
  const divider = isDark ? 'border-[#22262A]' : 'border-slate-200';
  const verticalDivider = isDark ? 'bg-[#24282C]' : 'bg-slate-200';
  const mutedText = isDark ? 'text-neutral-400' : 'text-slate-500';
  const strongText = isDark ? 'text-white' : 'text-slate-900';
  const accentChip = isDark
    ? 'bg-[#F4511E]/10 border-[#F4511E]/30 text-[#FF8A65]'
    : 'bg-[#F4511E]/8 border-[#F4511E]/25 text-[#C2410C]';
  const neutralChip = isDark
    ? 'bg-neutral-500/15 border-neutral-500/35 text-neutral-300'
    : 'bg-slate-100 border-slate-300 text-slate-700';
  const actionBtnClass = isDark
    ? 'bg-[#121518] hover:bg-[#1E2228] border-[#2A2E35] hover:border-[#F4511E] text-neutral-300 hover:text-[#F4511E]'
    : 'bg-white hover:bg-slate-50 border-slate-200 hover:border-[#F4511E] text-slate-600 hover:text-[#F4511E]';

  // ── GRID VIEW CARD (2-Zone Journal Recap Surface, Equal-height)
  if (viewMode === 'grid') {
    return (
      <div
        onClick={onInfo}
        className={`rounded-xl border overflow-hidden transition-colors select-none cursor-pointer flex flex-col justify-between group font-sans ${cardSurface}`}
      >
        {/* Zone 1: Card Header — Identity & Status */}
        <div className={`p-3.5 sm:p-4 border-b flex items-start justify-between gap-2 ${divider}`}>
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={`inline-flex items-center gap-1.5 text-sm font-mono tabular-nums font-bold truncate ${strongText}`}
                title={docCode}
              >
                <FileText className="w-3.5 h-3.5 text-[#F4511E] shrink-0" />
                <span className="truncate">{docCode}</span>
              </span>
              {item.bkkMode === 'PER_GI' && (
                <span className={`px-2 py-0.5 rounded-full text-[9px] font-semibold border whitespace-nowrap ${accentChip}`}>
                  {tr('Per GI', 'Per GI')}
                </span>
              )}
            </div>
            {item.parentDocId && (
              <span
                className={`text-[10px] font-mono tabular-nums block truncate ${mutedText}`}
                title={tr(`Adendum selisih dari: ${item.parentDocId}`, `Variance addendum from: ${item.parentDocId}`)}
              >
                &rarr; {tr('Induk:', 'Parent:')} {item.parentDocId}
              </span>
            )}
            <div className={`flex items-center gap-1.5 flex-wrap text-xs ${mutedText}`}>
              {item.nomorRO && (
                <span className="font-mono tabular-nums font-semibold text-[#F4511E]">
                  {item.nomorRO}
                </span>
              )}
              {item.nomorRO && <span>&bull;</span>}
              <span className={`font-semibold truncate group-hover:text-[#F4511E] transition-colors ${strongText}`} title={companyName}>
                {companyName}
              </span>
            </div>
          </div>
          <div className="shrink-0">{statusBadge}</div>
        </div>

        {/* Zone 2: Tinted Body — Specs, Refs & Footer */}
        <div className={`px-3.5 sm:px-4 py-3 space-y-3 flex-1 flex flex-col justify-between ${zone2Surface}`}>
          <div className="space-y-2.5">
            <div className={`flex items-center gap-1.5 text-xs min-w-0 ${mutedText}`}>
              <Building2 className="w-3.5 h-3.5 shrink-0" />
              <span className={`font-medium truncate ${isDark ? 'text-neutral-300' : 'text-slate-700'}`} title={supplierName || '-'}>
                {supplierName || '-'}
              </span>
            </div>

            {/* Symmetrical 2x2 Specs Grid */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className={`p-2 rounded-lg border ${subBox}`}>
                <span className={`text-[10px] block uppercase font-semibold tracking-wider ${mutedText}`}>{tr('Material', 'Material')}</span>
                <span className={`font-semibold truncate block mt-0.5 uppercase ${strongText}`} title={material || 'SIRTU'}>
                  {material || 'SIRTU'}
                </span>
              </div>

              <div className={`p-2 rounded-lg border ${subBox}`}>
                <span className={`text-[10px] block uppercase font-semibold tracking-wider ${mutedText}`}>{tr('Volume', 'Volume')}</span>
                <span className={`font-mono tabular-nums font-semibold truncate block mt-0.5 ${strongText}`} title={`${formattedVolume} ${satuan}`}>
                  {formattedVolume} {satuan}
                </span>
              </div>

              <div className={`p-2 rounded-lg border ${subBox}`}>
                <span className={`text-[10px] block uppercase font-semibold tracking-wider ${mutedText}`}>{tr('Tanggal', 'Date')}</span>
                <span className={`font-mono tabular-nums font-semibold truncate block mt-0.5 ${strongText}`} title={dateDisplay}>
                  {dateDisplay}
                </span>
              </div>

              <div className={`p-2 rounded-lg border ${subBox}`}>
                <span className={`text-[10px] block uppercase font-semibold tracking-wider ${mutedText}`}>{tr('PO', 'PO')}</span>
                <span className={`font-mono tabular-nums font-semibold truncate block mt-0.5 ${strongText}`} title={item.poNumber || '-'}>
                  {item.poNumber || '-'}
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
              <div className="text-[11px]">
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
                    {journals.map((j) => (
                      <div key={j.jurnalId} className={`border rounded-lg px-2.5 py-1.5 space-y-1 ${subBox}`}>
                        <div className="w-full flex items-center justify-between gap-2 text-left">
                          <span className={`font-mono tabular-nums font-semibold ${strongText}`}>{j.tanggal}</span>
                          <span className="flex items-center gap-1 font-mono tabular-nums text-[#F4511E] font-medium">
                            <span>{j.giCount ?? (j.gis?.length || 0)} GI &bull; {Number(j.totalVolume || 0).toFixed(2)} m³</span>
                          </span>
                        </div>
                        {Array.isArray(j.gis) && j.gis.length > 0 && (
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
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bottom Row: Amount & Horizontal Action Strip */}
          <div className={`pt-2.5 border-t flex items-center justify-between gap-2 ${divider}`}>
            <div className="min-w-0">
              <span className={`text-[10px] font-semibold uppercase tracking-wider block ${mutedText}`}>
                {tr('Total Kas Keluar', 'Total Cash Out')}
              </span>
              <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-[#F4511E] tracking-tight leading-none mt-1 truncate">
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
                className={`h-8 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors ${canPrint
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
      </div>
    );
  }

  // ── LIST VIEW CARD (2-Zone Journal Recap Layout Pattern)
  return (
    <div
      onClick={onInfo}
      className={`rounded-xl border overflow-hidden transition-colors select-none cursor-pointer group font-sans ${cardSurface}`}
    >
      {/* Zone 1: Card Header — Identity & Financial Summary */}
      <div className={`p-3.5 sm:p-4 border-b flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${divider}`}>
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 text-xs flex-wrap">
            <span className={`inline-flex items-center gap-1.5 text-sm font-mono tabular-nums font-bold ${strongText}`}>
              <FileText className="w-3.5 h-3.5 text-[#F4511E] shrink-0" />
              <span>{docCode}</span>
            </span>
            {statusBadge}
            {item.bkkMode === 'PER_GI' && (
              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap ${accentChip}`}>
                Per GI
              </span>
            )}
            {item.parentDocId && (
              <span
                className={`text-[10px] font-mono tabular-nums ${mutedText}`}
                title={tr(`Adendum selisih dari: ${item.parentDocId}`, `Variance addendum from: ${item.parentDocId}`)}
              >
                ({tr('Induk:', 'Parent:')} {item.parentDocId})
              </span>
            )}
          </div>

          <div className={`flex items-center gap-1.5 flex-wrap text-xs ${mutedText}`}>
            {item.nomorRO && (
              <span className="font-mono tabular-nums font-semibold text-[#F4511E]">
                {item.nomorRO}
              </span>
            )}
            {item.nomorRO && <span>&bull;</span>}
            <span className={`font-semibold truncate group-hover:text-[#F4511E] transition-colors ${strongText}`} title={companyName}>
              {companyName}
            </span>
            {material && (
              <>
                <span>&bull;</span>
                <span className={`font-medium uppercase ${mutedText}`}>{material}</span>
              </>
            )}
          </div>
        </div>

        {/* Symmetrical 2-Metric Financial Summary */}
        <div className="grid grid-cols-2 lg:flex lg:items-center gap-2.5 lg:gap-5 shrink-0">
          <div className={`lg:bg-transparent border lg:border-0 rounded-lg px-2.5 py-1.5 lg:p-0 lg:text-right ${subBox}`}>
            <span className={`block text-[10px] font-semibold uppercase tracking-wider ${mutedText}`}>
              {tr('Volume', 'Volume')}
            </span>
            <strong className={`text-xs sm:text-sm font-mono tabular-nums font-bold ${strongText}`}>
              {formattedVolume} {satuan}
            </strong>
          </div>
          <div className={`hidden lg:block w-px h-7 ${verticalDivider}`} />
          <div className={`lg:bg-transparent border lg:border-0 rounded-lg px-2.5 py-1.5 lg:p-0 lg:text-right ${subBox}`}>
            <span className={`block text-[10px] font-semibold uppercase tracking-wider ${mutedText}`}>
              {tr('Total Kas Keluar', 'Total Cash Out')}
            </span>
            <strong className="text-xs sm:text-sm font-mono tabular-nums font-bold text-[#F4511E]">
              {amountFormatted}
            </strong>
          </div>
        </div>
      </div>

      {/* Zone 2: Card Body — Metadata, Ref Chips & Horizontal Actions */}
      <div className={`px-3.5 sm:px-4 py-3 space-y-2.5 ${zone2Surface}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className={`flex items-center gap-2 flex-wrap ${mutedText}`}>
            {item.poNumber && item.poNumber !== '-' && (
              <span className={`border px-2 py-0.5 rounded-md font-mono tabular-nums text-[11px] ${subBox} ${strongText}`}>
                PO: {item.poNumber}
              </span>
            )}
            {item.poNumber && item.poNumber !== '-' && <span>&bull;</span>}
            <span className={`inline-flex items-center gap-1.5 font-medium truncate ${strongText}`} title={supplierName || '-'}>
              <Building2 className={`w-3.5 h-3.5 shrink-0 ${mutedText}`} />
              <span className="truncate">{supplierName || '-'}</span>
            </span>
          </div>

          <div className="flex items-center gap-1.5 text-xs shrink-0">
            <Calendar className={`w-3.5 h-3.5 shrink-0 ${mutedText}`} />
            <span className={`font-mono tabular-nums font-medium ${mutedText}`}>{dateDisplay}</span>
          </div>
        </div>

        {/* Chips & Horizontal Action Buttons */}
        <div className={`flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pt-2.5 border-t ${divider}`}>
          <div className="flex items-center gap-1.5 flex-wrap min-w-0 text-[11px]">
            {item.financeCommandRef && (
              <span className={`inline-flex items-center gap-1 border px-2 py-0.5 rounded-md ${accentChip}`}>
                <span className={mutedText}>{tr('Keuangan:', 'Finance:')}</span>
                <strong className="font-mono tabular-nums font-semibold">{item.financeCommandRef}</strong>
              </span>
            )}

            {item.journalCommandRef && (
              <span className={`inline-flex items-center gap-1 border px-2 py-0.5 rounded-md ${neutralChip}`}>
                <span className={mutedText}>{tr('Jurnal:', 'Journal:')}</span>
                <strong className="font-mono tabular-nums font-semibold">{item.journalCommandRef}</strong>
              </span>
            )}

            {journals.length > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowJournalsDropdown((p) => !p);
                }}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border transition-colors cursor-pointer ${showJournalsDropdown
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

          <div className="grid grid-cols-2 sm:flex sm:items-center sm:flex-wrap lg:flex-nowrap justify-end gap-1.5 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (canPrint && onPrint) onPrint();
              }}
              disabled={!canPrint}
              className={`h-8 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${canPrint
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
              className={`h-8 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${actionBtnClass}`}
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
                className={`h-8 px-2.5 sm:w-8 sm:px-0 rounded-lg border flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${actionBtnClass}`}
                title={tr('Hapus Cash Out', 'Delete Cash Out')}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="sm:hidden text-xs font-semibold">{tr('Hapus', 'Delete')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Journals & GIs Dropdown */}
        {journals.length > 0 && showJournalsDropdown && (
          <div className={`border rounded-lg p-2 space-y-1.5 text-[11px] ${innerBox}`}>
            {journals.map((j) => {
              const isGiOpen = openJurnalGiIds.has(j.jurnalId);
              return (
                <div key={j.jurnalId} className={`border rounded-md px-2.5 py-1.5 space-y-1 ${subBox}`}>
                  <div className="w-full flex flex-wrap items-center justify-between gap-2 text-left">
                    <div className="flex items-center gap-2">
                      <span className={`font-mono tabular-nums font-semibold ${strongText}`}>{j.tanggal}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[9px] font-semibold border ${neutralChip}`}>
                        {j.statusLock || 'LOCKED'}
                      </span>
                    </div>
                    <span className="flex items-center gap-1.5 font-mono tabular-nums text-[#F4511E] font-semibold">
                      <span>{j.giCount ?? (j.gis?.length || 0)} GI &bull; {Number(j.totalVolume || 0).toFixed(2)} m³</span>
                    </span>
                  </div>
                  {Array.isArray(j.gis) && j.gis.length > 0 && (
                    <div className={`pt-1.5 border-t space-y-1 text-[10px] ${divider} ${mutedText}`}>
                      {j.gis.map((g, giIdx) => {
                        const { notaDate, expenseDate } = deriveGiDates(g);
                        return (
                          <div
                            key={g.id || giIdx}
                            className={`flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded border ${innerBox}`}
                          >
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 min-w-0">
                              <span className="truncate">
                                <strong className={`font-mono ${strongText}`}>{g.nopol}</strong> &bull; {g.materialNama}
                                {g.nomorNota ? ` • ${tr('Nota:', 'Ticket:')} ${g.nomorNota}` : ''}
                              </span>
                              <span className="text-[9px] opacity-85">
                                {tr('Tgl Nota:', 'Nota:')} <span className="font-mono">{notaDate ? formatDate(notaDate) : '-'}</span>
                                {' • '}
                                {tr('Tgl Biaya:', 'Expense:')} <span className="font-mono">{expenseDate ? formatDate(expenseDate) : '-'}</span>
                              </span>
                            </div>
                            <span className={`font-mono tabular-nums font-semibold shrink-0 ${strongText}`}>
                              {Number(g.volume || 0).toFixed(2)} m³
                            </span>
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

  // Refresh BKK list whenever visiting the page or switching to list tab
  useEffect(() => {
    if (activeTab === 'list') {
      fetchBkk();
    }
  }, [activeTab, fetchBkk]);

  // Keep available orders fresh if another session creates a BKK while on the create tab
  const bkkIdsKey = useMemo(() => (Array.isArray(bkkList) ? bkkList.map((b) => b.id).join(',') : ''), [bkkList]);
  const prevBkkIdsKeyRef = useRef(bkkIdsKey);
  useEffect(() => {
    if (prevBkkIdsKeyRef.current !== bkkIdsKey) {
      prevBkkIdsKeyRef.current = bkkIdsKey;
      if (activeTab === 'create') {
        loadAvailableOrders();
      }
    }
  }, [bkkIdsKey, activeTab, loadAvailableOrders]);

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

  const handleResetList = async () => {
    setSearchFilter('');
    setStatusFilter('ALL');
    await fetchBkk();
    addToast(tr('Daftar BKK berhasil diperbarui', 'BKK list refreshed'), 'info');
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

    if (selectionMode === 'PER_GI') {
      if (selectedGiIds.length === 0) {
        addToast(tr('Pilih minimal 1 GI (Surat Jalan) yang tersedia untuk diajukan BKK.', 'Select at least 1 available GI (Surat Jalan) to submit a BKK.'), 'error');
        return;
      }
    } else if (selectedJurnalIds.length === 0) {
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
            className={`w-9 h-9 flex items-center justify-center rounded-lg transition-colors cursor-pointer shrink-0 ${isDark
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
                className={`w-8 h-8 flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${statusFilter !== 'ALL'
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
                className={`w-8 h-8 flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${isDark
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
                className={`w-8 h-8 flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${isDark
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
                  className={`flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${viewMode === 'list'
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
                  className={`flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${viewMode === 'grid'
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
                  className={`h-8 px-3 rounded-full border text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${active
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
                    className={`w-full h-9 text-xs font-mono tabular-nums rounded-lg px-3 border focus:outline-none focus:border-[#F4511E] focus:ring-1 focus:ring-[#F4511E]/30 disabled:opacity-50 transition-colors ${isDark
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
                      className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${selectionMode === 'PER_JOURNAL'
                        ? 'bg-[#F4511E] text-white shadow-sm'
                        : isDark ? 'text-neutral-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                      {tr('Per Jurnal', 'Per Journal')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleChangeSelectionMode('PER_GI')}
                      className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${selectionMode === 'PER_GI'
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
                        className={`rounded-xl border transition-colors text-xs overflow-hidden ${isJournalChecked || isJournalPartialSelected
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
                                  className={`flex items-start justify-between gap-2.5 p-2 rounded-lg border text-[11px] transition-colors ${!isAvail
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

              <div className="space-y-2">
                {keteranganList.map((ket) => (
                  <div key={ket.id} className="flex items-center gap-2">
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
                      className={`flex-1 h-9 text-xs rounded-lg px-3 border focus:outline-none focus:border-[#F4511E] focus:ring-1 focus:ring-[#F4511E]/30 transition-colors ${isDark
                        ? 'bg-[#121518] border-[#252A32] text-white placeholder-neutral-500'
                        : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                        }`}
                    />
                    {keteranganList.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveKeterangan(ket.id)}
                        className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${isDark
                          ? 'bg-[#171A1E] border-[#252A32] text-neutral-400 hover:border-[#F4511E] hover:text-[#F4511E]'
                          : 'bg-white border-slate-200 text-slate-500 hover:border-[#F4511E] hover:text-[#F4511E]'
                          }`}
                        title={tr('Hapus', 'Remove')}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* Equal 3-Column Financial Summary */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className={`border rounded-xl p-3 text-center ${subSurfaceClass}`}>
                  <span className={`text-[10px] font-semibold uppercase tracking-wider block ${labelMutedClass}`}>
                    {selectionMode === 'PER_GI'
                      ? tr('GI Dipilih', 'Selected GIs')
                      : tr('Jurnal Dipilih', 'Selected Journals')}
                  </span>
                  <span className={`text-sm font-mono tabular-nums font-bold block mt-1 ${textStrongClass}`}>
                    {selectionMode === 'PER_GI'
                      ? `${selectedJurnalsSummary.giCount} (${selectedJurnalsSummary.journalCount} J)`
                      : selectedJurnalsSummary.journalCount}
                  </span>
                </div>
                <div className={`border rounded-xl p-3 text-center ${subSurfaceClass}`}>
                  <span className={`text-[10px] font-semibold uppercase tracking-wider block ${labelMutedClass}`}>
                    {tr('Volume Kirim', 'Delivery Volume')}
                  </span>
                  <span className={`text-sm font-mono tabular-nums font-bold block mt-1 ${textStrongClass}`}>
                    {selectedJurnalsSummary.totalVolume} m³
                  </span>
                </div>
                <div className={`border rounded-xl p-3 text-center ${accentNoticeClass}`}>
                  <span className="text-[10px] font-semibold uppercase tracking-wider block">
                    {tr('Total Nilai BKK', 'Total BKK Value')}
                  </span>
                  <span className="text-sm font-mono tabular-nums font-bold text-[#F4511E] block mt-1 truncate">
                    {formatCurrency(selectedJurnalsSummary.totalNominalBeli)}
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
