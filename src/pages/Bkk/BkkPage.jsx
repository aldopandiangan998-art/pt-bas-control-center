import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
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
import { formatCurrency } from '../../utils/formatters';
import { Modal, Button, Card, Badge, SearchBar, Checkbox, IndeterminateCheckbox } from '../../components/ui';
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
function getBkkStatusBadge(item) {
  const isV2 = item.version === 2 || item.isRevision === 1;
  const s = String(item.status || '').toLowerCase();
  const isPaid = s === 'paid' || item.statusBayar === 'Lunas';
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {isV2 && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-500/20 text-purple-300 border border-purple-500/40 text-[10px] font-mono font-bold shrink-0" title={`Adendum revisi selisih pengiriman final (Parent: ${item.parentDocId || '-'})`}>
          <span>V2 ADENDUM</span>
        </span>
      )}
      {isPaid ? (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] font-mono font-bold shrink-0">
          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
          <span>LUNAS</span>
        </span>
      ) : s === 'pending_verification' ? (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#F4511E]/15 text-orange-400 border border-[#F4511E]/30 text-[10px] font-mono font-bold shrink-0">
          <ShieldCheck className="w-3 h-3 text-orange-400" />
          <span>VERIFIKASI</span>
        </span>
      ) : s === 'revision_required' ? (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-400 border border-rose-500/30 text-[10px] font-mono font-bold shrink-0">
          <RotateCw className="w-3 h-3 text-rose-400" />
          <span>REVISI TTD</span>
        </span>
      ) : s === 'approved' ? (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-400 border border-blue-500/30 text-[10px] font-mono font-bold shrink-0">
          <Printer className="w-3 h-3 text-blue-400" />
          <span>SIAP CETAK</span>
        </span>
      ) : s === 'rejected' || s === 'ditolak' ? (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-400 border border-rose-500/30 text-[10px] font-mono font-bold shrink-0">
          <X className="w-3 h-3 text-rose-400" />
          <span>DITOLAK</span>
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
          <span>TERKUNCI</span>
        </span>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// CashOutCard (Balanced, Symmetrical Medium-Sized Layout)
// ─────────────────────────────────────────────────────────────────────────────
function CashOutCard({ item, onDelete, onInfo, onPrint, canDelete = true, viewMode = 'list' }) {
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

  const statusBadge = getBkkStatusBadge(item);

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
              <span className="text-[10px] text-purple-400 font-mono truncate" title={`Adendum selisih dari: ${item.parentDocId}`}>
                &rarr; Induk: {item.parentDocId}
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
                Pelanggan (Customer)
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
                Supplier Vendor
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
              <span className="text-[10px] text-neutral-500 block uppercase font-medium">Nomor RO</span>
              <span className="text-neutral-200 font-semibold truncate block mt-0.5" title={item.nomorRO || '-'}>
                {item.nomorRO || '-'}
              </span>
            </div>

            <div className="bg-[#16191D] p-2 rounded-lg border border-[#22262B]">
              <span className="text-[10px] text-neutral-500 block uppercase font-medium">Volume</span>
              <span className="text-neutral-200 font-semibold truncate block mt-0.5" title={`${formattedVolume} ${satuan}`}>
                {formattedVolume} {satuan}
              </span>
            </div>

            <div className="bg-[#16191D] p-2 rounded-lg border border-[#22262B]">
              <span className="text-[10px] text-neutral-500 block uppercase font-medium">Material</span>
              <span className="text-neutral-200 font-semibold truncate block mt-0.5 uppercase" title={material || 'SIRTU'}>
                {material || 'SIRTU'}
              </span>
            </div>

            <div className="bg-[#16191D] p-2 rounded-lg border border-[#22262B]">
              <span className="text-[10px] text-neutral-500 block uppercase font-medium">Tanggal</span>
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
                  Jurnal Termasuk ({journals.length})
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
                                  {g.nomorNota ? ` (Nota: ${g.nomorNota})` : ''}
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
              Total Kas Keluar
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
              title="Rincian Finansial (Financial Details)"
            >
              <Info className="w-3.5 h-3.5 text-[#F4511E]" />
              <span>Detail</span>
            </button>

            {canDelete && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete();
                }}
                className="h-8 w-8 rounded-lg bg-[#181B1E] hover:bg-rose-500/10 border border-[#2A2E35] hover:border-rose-500/40 text-neutral-400 hover:text-[#F4511E] flex items-center justify-center transition-colors cursor-pointer"
                title="Hapus Cash Out"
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
              <span className="text-[10px] text-purple-400 font-mono" title={`Adendum selisih dari: ${item.parentDocId}`}>
                (Induk: {item.parentDocId})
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
              <span>Vendor:</span>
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
                title="Klik untuk melihat daftar Jurnal & GI"
              >
                <span className="text-neutral-500">Jurnal:</span>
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
                              {g.nomorNota ? ` • Nota: ${g.nomorNota}` : ''}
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
              Total Kas Keluar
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
              title="Rincian Finansial (Financial Details)"
            >
              <Info className="w-3.5 h-3.5 text-[#F4511E]" />
              <span>Detail</span>
            </button>

            {canDelete && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete();
                }}
                className="h-8 w-8 rounded-lg bg-[#181B1E] hover:bg-rose-500/10 border border-[#2A2E35] hover:border-rose-500/40 text-neutral-400 hover:text-[#F4511E] flex items-center justify-center transition-colors cursor-pointer"
                title="Hapus Cash Out"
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

  // ── Tab: 'list' | 'create' (Like Invoice page placement)
  const [activeTab, setActiveTab] = useState(() => {
    if (location.state?.activeTab === 'create' || location.state?.fromRekapan) {
      return 'create';
    }
    return 'list';
  });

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
      else if (s === 'pending_approval' || s === 'menunggu_approval') pending++;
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

  // ── Reset handlers
  const handleResetCustomer = () => {
    setFormCustomerId('');
    addToast('Pilihan pelanggan di-reset', 'info');
  };

  const handleResetSupplier = () => {
    setFormSupplierId('');
    addToast('Pilihan supplier di-reset', 'info');
  };

  const handleResetList = () => {
    setSearchFilter('');
    setStatusFilter('ALL');
    addToast('Filter daftar berhasil di-reset', 'info');
  };

  // ── Keterangan list handlers
  const handleAddKeterangan = () => {
    setKeteranganList((prev) => [
      ...prev,
      { id: Date.now(), type: 'general', deskripsi: '' },
    ]);
  };

  const handleRemoveKeterangan = (id) => {
    if (keteranganList.length <= 1) {
      setKeteranganList([{ id: Date.now(), type: 'general', deskripsi: '' }]);
      return;
    }
    setKeteranganList((prev) => prev.filter((k) => k.id !== id));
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
      addToast('Silakan pilih PT (Customer) terlebih dahulu.', 'error');
      return;
    }

    if (!formRoNumber || !formPreOrderId) {
      addToast('Silakan pilih Nomor RO terlebih dahulu.', 'error');
      return;
    }

    if (selectedJurnalIds.length === 0) {
      addToast('Pilih minimal 1 Jurnal yang sudah berstatus LOCKED untuk diajukan BKK.', 'error');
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
        setActiveTab('list');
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
        (statusFilter === 'PENDING' && (s === 'pending_approval' || s === 'menunggu_approval')) ||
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
              if (activeTab === 'create') {
                setActiveTab('list');
              } else if (window.history.length > 1) {
                navigate(-1);
              } else {
                navigate('/');
              }
            }}
            className="w-8 h-8 flex items-center justify-center rounded-full text-neutral-300 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
            title="Kembali"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-white tracking-tight">
              {activeTab === 'list' ? 'Data BKK' : 'Buat Cash Out'}
            </h1>
            <p className="text-[11px] text-neutral-400">
              {activeTab === 'list'
                ? 'Daftar bukti kas keluar ke supplier & pelunasan kas operasional'
                : 'Formulir pengeluaran kas vendor & operasional tambang'}
            </p>
          </div>
        </div>

        {/* Tab switcher: [Daftar BKK (X)]  [+ Input BKK] */}
        <div className="flex items-center gap-1.5 bg-[#131517] p-1 rounded-md border border-[#24282C] self-start sm:self-auto">
          <Button
            size="xs"
            variant={activeTab === 'list' ? 'primary' : 'ghost'}
            onClick={() => setActiveTab('list')}
          >
            Daftar BKK ({bkkList.length})
          </Button>
          <Button
            size="xs"
            variant={activeTab === 'create' ? 'primary' : 'ghost'}
            icon={Plus}
            onClick={() => setActiveTab('create')}
          >
            Input BKK
          </Button>
        </div>
      </div>

      {/* ════════════════════════════════════════════════════════════════════════
          VIEW 1 — DAFTAR BKK (List of Cash Out transactions)
         ════════════════════════════════════════════════════════════════════════ */}
      {activeTab === 'list' && (
        <div className="space-y-3">
          {/* ── Toolbar Row 1: count + icon buttons ── */}
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] text-neutral-400 font-mono">
              Total {filteredBkk.length} Bukti Kas Keluar (BKK)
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
                title={`Filter Status: ${statusFilter}`}
              >
                <Filter className="w-4 h-4" />
              </button>

              {/* Date button */}
              <button
                type="button"
                onClick={() => addToast('Pilih rentang tanggal transaksi kas keluar', 'info')}
                className="w-8 h-8 flex items-center justify-center rounded-full text-neutral-300 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
                title="Rentang Tanggal"
              >
                <Calendar className="w-4 h-4" />
              </button>

              {/* Refresh */}
              <button
                type="button"
                onClick={handleResetList}
                className="w-8 h-8 flex items-center justify-center rounded-full text-neutral-300 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
                title="Refresh Data"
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
                  title="Tampilan List"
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
                  title="Tampilan Grid"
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
            placeholder="Ketik nomor transaksi, customer, supplier, material..."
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
              SEMUA ({counts.all})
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
              <span>APPROVAL ({counts.pending})</span>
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
              <span>SIAP CETAK ({counts.approved})</span>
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
              <span>VERIFIKASI ({counts.verification})</span>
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
              <span>REVISI ({counts.revision})</span>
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
              <span>LUNAS ({counts.paid})</span>
            </button>
          </div>

          {/* ── BKK Items List ── */}
          {filteredBkk.length === 0 ? (
            <div className="p-8 text-center bg-[#121417] border border-[#20242A] rounded-2xl space-y-3 font-mono">
              <Receipt className="w-10 h-10 text-neutral-500 mx-auto" />
              <div className="text-sm text-neutral-300 font-bold">
                Tidak ada data Cash Out yang sesuai filter
              </div>
              <p className="text-xs text-neutral-500">
                Coba reset filter atau buat bukti kas keluar baru.
              </p>
              <div className="flex items-center justify-center gap-2 mt-2">
                <Button size="xs" variant="outline" onClick={handleResetList}>
                  Reset Filter
                </Button>
                <Button
                  size="xs"
                  variant="primary"
                  icon={Plus}
                  onClick={() => setActiveTab('create')}
                >
                  Input BKK Baru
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
                  onPrint={() => setPrintModalItem(item)}
                  canDelete={canDeleteBkkItem(item)}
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
                  <span>Formulir Pengajuan BKK (Cash Out)</span>
                </h2>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  Pilih pesanan yang telah komplit 100% untuk pengeluaran kas supplier
                </p>
              </div>
              <Badge variant="outline" size="xs" className="font-mono text-[#F4511E] border-[#F4511E]/30">
                Alur Sah PT BAS
              </Badge>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-3.5">

              {/* 1. Pilih PT (Customer) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-neutral-300 flex items-center gap-1.5">
                    <span>1. PT (Customer)</span>
                    <span className="text-[#F4511E]">*</span>
                  </label>
                  <span className="text-[10px] font-mono text-neutral-500">
                    {loadingOrders && availableOrders.length === 0 ? 'Memuat database...' : `${availableCustomers.length} PT Tersedia`}
                  </span>
                </div>

                <div className="relative">
                  <select
                    value={formCustomerId}
                    disabled={loadingOrders && availableOrders.length === 0}
                    onChange={(e) => handleSelectCustomer(e.target.value)}
                    className="w-full bg-[#181B1E] text-white text-xs sm:text-sm font-medium rounded-xl px-3 py-2.5 border border-[#2B3037] focus:outline-none focus:border-[#F4511E] appearance-none pr-8 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    required
                  >
                    <option value="" className="text-neutral-500">
                      {loadingOrders && availableOrders.length === 0
                        ? '— Sedang memeriksa database... —'
                        : availableCustomers.length === 0
                          ? '— Tidak ada PT dengan Jurnal LOCKED tersedia —'
                          : '— Pilih PT (Customer) —'}
                    </option>
                    {availableCustomers.map((c) => (
                      <option key={c.id} value={c.id} className="bg-[#181B1E]">
                        {c.kodePrefix ? `${c.kodePrefix} - ${c.name}` : c.name} ({c.roCount} RO • {c.jurnalCount} Jurnal)
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-neutral-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              {/* 2. Pilih Nomor RO & 3. Nomor PO */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-semibold text-neutral-300">
                      2. Nomor RO <span className="text-[#F4511E]">*</span>
                    </label>
                    {formCustomerId && (
                      <span className="text-[10px] font-mono text-neutral-500">
                        {availableRosForCustomer.length} RO Tersedia
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <select
                      value={formRoNumber}
                      disabled={!formCustomerId || availableRosForCustomer.length === 0}
                      onChange={(e) => handleSelectCompletedOrder(e.target.value)}
                      className="w-full bg-[#181B1E] text-white text-xs font-medium rounded-xl px-3 py-2 border border-[#2B3037] focus:outline-none focus:border-[#F4511E] appearance-none pr-8 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      required
                    >
                      <option value="" className="text-neutral-500">
                        {!formCustomerId
                          ? '— Pilih PT terlebih dahulu —'
                          : availableRosForCustomer.length === 0
                            ? '— Tidak ada RO tersedia —'
                            : '— Pilih Nomor RO —'}
                      </option>
                      {availableRosForCustomer.map((ro) => (
                        <option key={ro.nomorRO} value={ro.nomorRO} className="bg-[#181B1E]">
                          {ro.nomorRO} ({ro.jurnalCount} Jurnal • {ro.totalVolume} m³)
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-neutral-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-neutral-400">3. Nomor PO Customer (Opsional)</label>
                  <input
                    type="text"
                    value={formPoNumber}
                    onChange={(e) => setFormPoNumber(e.target.value)}
                    placeholder="Belum ada PO (dapat diisi manual)"
                    disabled={!formRoNumber}
                    className="w-full bg-[#181B1E] text-xs font-mono text-white rounded-xl px-3 py-2 border border-[#2B3037] focus:outline-none focus:border-[#F4511E] disabled:opacity-50"
                  />
                </div>
              </div>

              {/* 4. Pilih Jurnal Harian LOCKED (Multi-Select) */}
              <div className="space-y-2 pt-1 border-t border-[#22262B]">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-neutral-300 flex items-center gap-1.5">
                    <span>4. Pilih Jurnal Harian (Status LOCKED)</span>
                    <span className="text-[#F4511E]">*</span>
                  </label>
                  {availableJurnalsForRo.length > 0 && (
                    <button
                      type="button"
                      onClick={handleSelectAllJurnals}
                      className="text-[11px] text-[#F4511E] hover:underline font-semibold cursor-pointer"
                    >
                      {selectedJurnalIds.length === availableJurnalsForRo.length ? 'Batal Pilih Semua' : 'Pilih Semua'}
                    </button>
                  )}
                </div>

                {!formRoNumber ? (
                  <div className="p-3 rounded-xl bg-[#181B1E]/60 border border-dashed border-[#2B3037] text-[11px] text-neutral-500 font-mono text-center">
                    Pilih PT dan Nomor RO terlebih dahulu untuk melihat daftar Jurnal LOCKED yang tersedia.
                  </div>
                ) : availableJurnalsForRo.length === 0 ? (
                  <div className="p-3 rounded-xl bg-neutral-900/60 border border-neutral-800 text-[11px] text-neutral-400 flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>Tidak ada Jurnal LOCKED yang tersisa untuk RO ini (semua sudah masuk BKK atau masih OPEN).</span>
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
                  <label className="text-[11px] font-medium text-neutral-400">Supplier Vendor</label>
                  <div className="relative">
                    <select
                      value={formSupplierId}
                      onChange={(e) => setFormSupplierId(e.target.value)}
                      className="w-full bg-[#181B1E] text-white text-xs font-medium rounded-xl px-3 py-2 border border-[#2B3037] focus:outline-none focus:border-[#F4511E] appearance-none pr-8 cursor-pointer truncate"
                      required
                    >
                      <option value="" className="text-neutral-500">— Pilih Supplier —</option>
                      {suppliers.filter((s) => s.aktif !== false).map((s) => (
                        <option key={s.id} value={s.id} className="bg-[#181B1E]">
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-neutral-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                {/* Info Rekening Bank & Penerima (Slim Readonly Card) */}
                <div className="bg-[#181B1E] border border-[#262A30] rounded-xl p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
                  <div>
                    <span className="text-[10px] text-neutral-500 block uppercase">Rekening Tujuan:</span>
                    <span className="text-white font-medium">{nomorRekeningDisplay || '-'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-500 block uppercase">Atas Nama / Penerima:</span>
                    <span className="text-white font-medium truncate block">
                      {rekeningAtasNamaDisplay || penerimaDisplay || '-'}
                    </span>
                  </div>
                </div>
              </div>

              {/* 4. Daftar Keterangan (Slim) */}
              <div className="space-y-2 pt-1 border-t border-[#22262B]">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-medium text-neutral-400">Keterangan Transaksi</label>
                  <button
                    type="button"
                    onClick={handleAddKeterangan}
                    className="text-[11px] text-[#F4511E] hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Tambah Baris</span>
                  </button>
                </div>

                <div className="space-y-1.5">
                  {keteranganList.map((ket) => (
                    <div key={ket.id} className="flex items-center gap-1.5">
                      <select
                        value={ket.type}
                        onChange={(e) => handleUpdateKeterangan(ket.id, 'type', e.target.value)}
                        className="w-32 bg-[#181B1E] text-neutral-200 text-xs rounded-lg px-2.5 py-1.5 border border-[#2B3037] focus:outline-none focus:border-[#F4511E] cursor-pointer"
                      >
                        {KETERANGAN_TYPES.map((t) => (
                          <option key={t} value={t} className="bg-[#181B1E]">{t}</option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={ket.deskripsi}
                        onChange={(e) => handleUpdateKeterangan(ket.id, 'deskripsi', e.target.value)}
                        placeholder="Deskripsi keterangan..."
                        className="flex-1 bg-[#181B1E] text-white text-xs rounded-lg px-3 py-1.5 border border-[#2B3037] focus:outline-none focus:border-[#F4511E]"
                      />
                      {keteranganList.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveKeterangan(ket.id)}
                          className="w-7 h-7 rounded-lg bg-[#202428] hover:bg-rose-500/20 text-neutral-400 hover:text-rose-400 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                          title="Hapus"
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
                  <span className="text-[10px] text-neutral-500 block uppercase">Jurnal Dipilih</span>
                  <span className="text-white font-bold">{selectedJurnalsSummary.count} Jurnal</span>
                </div>
                <div>
                  <span className="text-[10px] text-neutral-500 block uppercase">Volume Kirim</span>
                  <span className="text-white font-bold">{selectedJurnalsSummary.totalVolume} m³</span>
                </div>
                <div>
                  <span className="text-[10px] text-neutral-500 block uppercase">Total Nilai BKK</span>
                  <span className="text-[#F4511E] font-black text-sm">
                    {formatCurrency(selectedJurnalsSummary.totalNominalBeli)}
                  </span>
                </div>
              </div>

              {/* 6. Tombol Aksi */}
              <div className="pt-2 flex flex-col sm:flex-row items-center gap-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  icon={Lock}
                  disabled={!formCustomerId || !formRoNumber || selectedJurnalIds.length === 0 || isSubmitting}
                  className="w-full sm:flex-1 cursor-pointer"
                >
                  {isSubmitting ? 'Mengajukan...' : 'Ajukan BKK (Menunggu Approval)'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  onClick={() => setActiveTab('list')}
                  className="w-full sm:w-auto cursor-pointer"
                >
                  Kembali ke Daftar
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
            addToast('Dokumen Cash-Out (BKK) berstatus ditolak atau ditarik tidak dapat dicetak.', 'warning');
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
        title="Hapus Bukti Kas Keluar"
        subtitle={deleteConfirmItem?.kodeTransaksi}
      >
        <div className="p-4 space-y-4 font-sans">
          <p className="text-xs text-neutral-300">
            Apakah Anda yakin ingin menghapus data BKK Kas Keluar{' '}
            <strong className="text-white">{deleteConfirmItem?.kodeTransaksi}</strong> (
            {deleteConfirmItem?.customer || deleteConfirmItem?.perusahaan}) senilai{' '}
            <strong className="text-[#F4511E]">{formatCurrency(deleteConfirmItem?.amount)}</strong>?
          </p>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#262A2F]">
            <Button variant="ghost" size="sm" onClick={() => setDeleteConfirmItem(null)}>
              Batal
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
              Hapus BKK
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
    </div>
  );
}
