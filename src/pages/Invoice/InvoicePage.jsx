import { useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import Breadcrumbs from '../../components/layout/Breadcrumbs';
import SubmenuSwitcher from '../../components/layout/SubmenuSwitcher';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { useApp } from '../../context/AppContext';

import {
  FileText,
  Search,
  Plus,
  RotateCw,
  Printer,
  CheckCircle2,
  Clock,
  AlertTriangle,
  X,
  Building2,
  Calendar,
  ShieldCheck,
  Info,
  LayoutList,
  LayoutGrid,
  Filter,
  Sparkles,
  ArrowLeft,
  Layers,
  ChevronDown,
  Receipt,
} from 'lucide-react';
import { Button } from '../../components/ui';
import InvoicePrintModal from '../../components/invoice/InvoicePrintModal';
import InvoiceDetailWorkflowModal from '../../components/invoice/InvoiceDetailWorkflowModal';

// ─────────────────────────────────────────────────────────────────────────────
// Format Currency Helper
// ─────────────────────────────────────────────────────────────────────────────
const formatCurrency = (val) => {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(val || 0);
};

// ─────────────────────────────────────────────────────────────────────────────
// Status Badge Helper (Matching Journal Recap & BKK Pill Style)
// ─────────────────────────────────────────────────────────────────────────────
function getInvoiceStatusBadge(item, tr, isDark = true) {
  const isV2 = item.version === 2 || item.isRevision === 1;
  const s = String(item.status || 'draft').toLowerCase();
  const isPaid = s === 'paid' || item.statusBayar === 'Lunas';

  const base = 'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold leading-none tracking-tight whitespace-nowrap shrink-0';
  const filledAccent = `${base} bg-[#F4511E] border-[#F4511E] text-white`;
  const tintedAccent = isDark
    ? `${base} bg-[#F4511E]/10 border-[#F4511E]/30 text-[#FF8A65]`
    : `${base} bg-[#F4511E]/8 border-[#F4511E]/25 text-[#C2410C]`;
  const neutralSolid = isDark
    ? `${base} bg-neutral-500/15 border-neutral-500/35 text-neutral-300`
    : `${base} bg-slate-100 border-slate-300 text-slate-700`;
  const neutralMuted = isDark
    ? `${base} bg-transparent border-[#2D3339] text-neutral-400`
    : `${base} bg-white border-slate-300 text-slate-500`;

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {isV2 && (
        <span className={tintedAccent} title={tr(`Adendum revisi selisih pengiriman final (Parent: ${item.parentDocId || '-'})`, `Final delivery variance addendum revision (Parent: ${item.parentDocId || '-'})`)}>
          <span>{tr('V2 Adendum', 'V2 Addendum')}</span>
        </span>
      )}
      {isPaid ? (
        <span className={neutralSolid}>
          <CheckCircle2 className="w-3 h-3" />
          <span>{tr('Lunas', 'Paid')}</span>
        </span>
      ) : s === 'pending_verification' ? (
        <span className={filledAccent}>
          <ShieldCheck className="w-3 h-3" />
          <span>{tr('Verifikasi', 'Verification')}</span>
        </span>
      ) : s === 'revision_required' ? (
        <span className={neutralMuted}>
          <RotateCw className="w-3 h-3" />
          <span>{tr('Revisi TTD', 'Sign Revision')}</span>
        </span>
      ) : s === 'approved' ? (
        <span className={filledAccent}>
          <Printer className="w-3 h-3" />
          <span>{tr('Siap Cetak', 'Ready to Print')}</span>
        </span>
      ) : s === 'rejected' || s === 'ditolak' ? (
        <span className={neutralMuted}>
          <X className="w-3 h-3" />
          <span>{tr('Ditolak', 'Rejected')}</span>
        </span>
      ) : s === 'pending' || s === 'pending_approval' || s === 'menunggu_approval' ? (
        item.hasSignedDocument || item.latestDocument || (item.documents && item.documents.length > 0) ? (
          <span className={tintedAccent}>
            <Clock className="w-3 h-3" />
            <span>{tr('Menunggu Approval', 'Awaiting Approval')}</span>
          </span>
        ) : (
          <span className={tintedAccent}>
            <Printer className="w-3 h-3" />
            <span>{tr('Siap Cetak & Unggah', 'Ready to Print & Upload')}</span>
          </span>
        )
      ) : (
        <span className={neutralSolid}>
          <Clock className="w-3 h-3" />
          <span>{tr('DRAFT', 'DRAFT')}</span>
        </span>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// InvoiceCard (2-Zone Journal Recap Pattern, Dark/Light Aware)
// ─────────────────────────────────────────────────────────────────────────────
function InvoiceCard({ inv, onInfo, onPrint, viewMode = 'list', language, tr, isDark = true }) {
  const normalizedStatus = (inv.status || 'draft').toLowerCase();
  const isApprovedOrBeyond = ['approved', 'pending_verification', 'revision_required', 'paid'].includes(normalizedStatus);
  const canPrintInvoice =
    ['pending', 'pending_approval', 'menunggu_approval'].includes(normalizedStatus) ||
    isApprovedOrBeyond ||
    inv.statusBayar === 'Lunas';
  const isPaid = normalizedStatus === 'paid' || inv.statusBayar === 'Lunas';
  const statusBadge = getInvoiceStatusBadge(inv, tr, isDark);

  const docCode = inv.nomorInvoice || '-';
  const customerName = inv.customerName || inv.customer || '-';
  const volumeNum = Number(inv.volume ?? inv.totalVolume) || 0;
  const formattedVolume = volumeNum.toFixed(2);
  const satuan = 'm³';
  const material = (inv.material || 'SIRTU')
    .replace(/\s*\(Curah\)/i, '')
    .replace(/\s*\(Padat\)/i, '');

  const dateDisplay = inv.createdAt
    ? new Date(inv.createdAt).toLocaleDateString(language === 'en' ? 'en-US' : 'id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
    : inv.tanggal || '-';

  const amountNet = Number(inv.totalTagihan || inv.nominal || inv.amount) || 0;
  const amountFormatted = `IDR ${amountNet.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

  const dppVal = Number(inv.dpp || (volumeNum * (inv.hargaSatuan || 0))) || 0;
  const ppnVal = Number(inv.ppn) || 0;
  const pphVal = Number(inv.pph) || 0;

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
              {inv.hasSignedDocument && (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-semibold border whitespace-nowrap ${accentChip}`}
                  title={tr('Berkas TTD Fisik Terunggah', 'Signed Physical Document Uploaded')}
                >
                  <ShieldCheck className="w-2.5 h-2.5" />
                  <span>{tr('TTD FISIK', 'SIGNED DOC')}</span>
                </span>
              )}
            </div>
            {inv.parentDocId && (
              <span
                className={`text-[10px] font-mono tabular-nums block truncate ${mutedText}`}
                title={tr(`Adendum selisih dari: ${inv.parentDocId}`, `Variance addendum from: ${inv.parentDocId}`)}
              >
                &rarr; {tr('Induk:', 'Parent:')} {inv.parentDocId}
              </span>
            )}
            <div className={`flex items-center gap-1.5 flex-wrap text-xs ${mutedText}`}>
              {inv.nomorRO && (
                <span className="font-mono tabular-nums font-semibold text-[#F4511E]">
                  {inv.nomorRO}
                </span>
              )}
              {inv.nomorRO && <span>&bull;</span>}
              <span className={`font-semibold truncate group-hover:text-[#F4511E] transition-colors ${strongText}`} title={customerName}>
                {customerName}
              </span>
            </div>
          </div>
          <div className="shrink-0">{statusBadge}</div>
        </div>

        {/* Zone 2: Tinted Body — Specs, Tax Chips & Footer */}
        <div className={`px-3.5 sm:px-4 py-3 space-y-3 flex-1 flex flex-col justify-between ${zone2Surface}`}>
          <div className="space-y-2.5">
            {inv.customerAddress && (
              <div className={`flex items-center gap-1.5 text-xs min-w-0 ${mutedText}`}>
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate" title={inv.customerAddress}>
                  {inv.customerAddress}
                </span>
              </div>
            )}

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
                <span className={`text-[10px] block uppercase font-semibold tracking-wider ${mutedText}`}>{tr('Status', 'Status')}</span>
                <span className={`font-semibold truncate block mt-0.5 ${strongText}`}>
                  {isPaid ? tr('Lunas', 'Paid') : tr('Belum Lunas', 'Unpaid')}
                </span>
              </div>
            </div>

            {/* Tax Summary Chips */}
            <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
              <span className={`inline-flex items-center gap-1 border px-2 py-0.5 rounded-md ${subBox}`}>
                <span className={mutedText}>DPP:</span>
                <strong className={`font-mono tabular-nums font-semibold ${strongText}`}>{formatCurrency(dppVal)}</strong>
              </span>
              <span className={`inline-flex items-center gap-1 border px-2 py-0.5 rounded-md ${neutralChip}`}>
                <span className={mutedText}>PPN:</span>
                <strong className={`font-mono tabular-nums font-semibold ${strongText}`}>+{formatCurrency(ppnVal)}</strong>
              </span>
              <span className={`inline-flex items-center gap-1 border px-2 py-0.5 rounded-md ${neutralChip}`}>
                <span className={mutedText}>PPh:</span>
                <strong className={`font-mono tabular-nums font-semibold ${strongText}`}>-{formatCurrency(pphVal)}</strong>
              </span>
            </div>
          </div>

          {/* Bottom Row: Amount & Horizontal Action Strip */}
          <div className={`pt-2.5 border-t flex items-center justify-between gap-2 ${divider}`}>
            <div className="min-w-0">
              <span className={`text-[10px] font-semibold uppercase tracking-wider block ${mutedText}`}>
                {tr('Total Tagihan Net', 'Total Net Bill')}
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
                  if (canPrintInvoice) onPrint();
                }}
                disabled={!canPrintInvoice}
                className={`h-8 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  canPrintInvoice
                    ? `${actionBtnClass} cursor-pointer`
                    : `${innerBox} ${mutedText} cursor-not-allowed opacity-50`
                }`}
                title={canPrintInvoice ? tr('Cetak Faktur', 'Print Invoice') : tr('Faktur ditolak atau ditarik tidak dapat dicetak', 'Rejected or withdrawn invoice cannot be printed')}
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
                title={tr('Rincian Faktur Invoice', 'Invoice Details')}
              >
                <Info className="w-3.5 h-3.5" />
                <span>{tr('Detail', 'Details')}</span>
              </button>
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
            {Boolean(inv.isRecalculated) && (
              <span className="inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold leading-none bg-[#F4511E]/12 border-[#F4511E]/35 text-[#FF8A65]">
                {tr('Direkalkulasi', 'Recalculated')}
              </span>
            )}
            <span className="inline-flex items-center gap-1 text-[11px] font-mono text-neutral-400">
              <Calendar className="w-3 h-3 text-neutral-500" />
              <span>{dateDisplay}</span>
            </span>
            {inv.periodePengiriman && (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono text-neutral-400">
                <span>{tr('Periode:', 'Period:')} [{inv.periodePengiriman}]</span>
              </span>
            )}
            {inv.hasSignedDocument && (
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap ${accentChip}`}>
                <ShieldCheck className="w-3 h-3" />
                <span>{tr('TTD FISIK', 'SIGNED DOC')}</span>
              </span>
            )}
            {inv.parentDocId && (
              <span
                className={`text-[10px] font-mono tabular-nums ${mutedText}`}
                title={tr(`Adendum selisih dari: ${inv.parentDocId}`, `Variance addendum from: ${inv.parentDocId}`)}
              >
                ({tr('Induk:', 'Parent:')} {inv.parentDocId})
              </span>
            )}
          </div>

          <div className={`flex items-center gap-1.5 flex-wrap text-xs ${mutedText}`}>
            {inv.nomorRO && (
              <span className="font-mono tabular-nums font-semibold text-[#F4511E]">
                {inv.nomorRO}
              </span>
            )}
            {inv.nomorRO && <span>&bull;</span>}
            <span className={`font-semibold truncate group-hover:text-[#F4511E] transition-colors ${strongText}`} title={customerName}>
              {customerName}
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
              DPP
            </span>
            <strong className={`text-xs sm:text-sm font-mono tabular-nums font-bold ${strongText}`}>
              {formatCurrency(dppVal)}
            </strong>
          </div>
          <div className={`hidden lg:block w-px h-7 ${verticalDivider}`} />
          <div className={`lg:bg-transparent border lg:border-0 rounded-lg px-2.5 py-1.5 lg:p-0 lg:text-right ${subBox}`}>
            <span className={`block text-[10px] font-semibold uppercase tracking-wider ${mutedText}`}>
              {tr('Total Tagihan Net', 'Total Net Bill')}
            </span>
            <strong className="text-xs sm:text-sm font-mono tabular-nums font-bold text-[#F4511E]">
              {amountFormatted}
            </strong>
          </div>
        </div>
      </div>

      {/* Zone 2: Card Body — Metadata, Tax Chips & Horizontal Actions */}
      <div className={`px-3.5 sm:px-4 py-3 space-y-2.5 ${zone2Surface}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className={`flex items-center gap-2 flex-wrap min-w-0 ${mutedText}`}>
            {inv.poNumber && inv.poNumber !== '-' && (
              <span className={`border px-2 py-0.5 rounded-md font-mono tabular-nums text-[11px] ${subBox} ${strongText}`}>
                PO: {inv.poNumber}
              </span>
            )}
            {inv.poNumber && inv.poNumber !== '-' && inv.customerAddress && <span>&bull;</span>}
            {inv.customerAddress && (
              <span className="inline-flex items-center gap-1.5 min-w-0 truncate" title={inv.customerAddress}>
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{inv.customerAddress}</span>
              </span>
            )}
          </div>

          <div className={`flex items-center gap-2 flex-wrap text-xs shrink-0 ${mutedText}`}>
            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <span>{dateDisplay}</span>
            </span>
            <span>&bull;</span>
            <span className={`font-mono tabular-nums font-semibold ${strongText}`}>
              {formattedVolume} {satuan}
            </span>
            <span>&bull;</span>
            <span className={`font-semibold ${isPaid ? strongText : mutedText}`}>
              {isPaid ? tr('Lunas', 'Paid') : tr('Belum Lunas', 'Unpaid')}
            </span>
          </div>
        </div>

        {/* Tax Chips & Horizontal Action Buttons */}
        <div className={`flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pt-2.5 border-t ${divider}`}>
          <div className="flex items-center gap-1.5 flex-wrap min-w-0 text-[11px]">
            <span className={`inline-flex items-center gap-1 border px-2 py-0.5 rounded-md ${subBox}`}>
              <span className={mutedText}>PPN:</span>
              <strong className={`font-mono tabular-nums font-semibold ${strongText}`}>+{formatCurrency(ppnVal)}</strong>
            </span>
            <span className={`inline-flex items-center gap-1 border px-2 py-0.5 rounded-md ${subBox}`}>
              <span className={mutedText}>PPh:</span>
              <strong className={`font-mono tabular-nums font-semibold ${strongText}`}>-{formatCurrency(pphVal)}</strong>
            </span>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:items-center sm:flex-wrap lg:flex-nowrap justify-end gap-1.5 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (canPrintInvoice) onPrint();
              }}
              disabled={!canPrintInvoice}
              className={`h-8 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                canPrintInvoice
                  ? `${actionBtnClass} cursor-pointer`
                  : `${innerBox} ${mutedText} cursor-not-allowed opacity-50`
              }`}
              title={canPrintInvoice ? tr('Cetak Faktur Resmi', 'Print Official Invoice') : tr('Faktur ditolak atau ditarik tidak dapat dicetak', 'Rejected or withdrawn invoice cannot be printed')}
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
              title={tr('Rincian Faktur Invoice', 'Invoice Details')}
            >
              <Info className="w-3.5 h-3.5" />
              <span>{tr('Detail', 'Details')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// InvoicePage Main Component
// ─────────────────────────────────────────────────────────────────────────────
export default function InvoicePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const {
    invoiceList,
    fetchInvoices,
    fetchAvailableOrdersForInvoice,
    createInvoice,
  } = useData();
  const { addToast } = useToast();
  const { isDark, language } = useApp();
  const tr = (id, en) => (language === 'en' ? en : id);

  const [activeTab, setActiveTab] = useState(() => {
    if (location.state?.activeTab === 'create' || location.state?.fromRekapan) {
      return location.state?.activeTab || 'create';
    }
    return 'list';
  }); // 'list' | 'create'
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'PENDING' | 'APPROVED' | 'VERIFIKASI' | 'REVISI' | 'LUNAS'
  const [selectedInvoiceForModal, setSelectedInvoiceForModal] = useState(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [selectedInvoiceForPrint, setSelectedInvoiceForPrint] = useState(null);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);

  // View mode state with localStorage persistence
  const [viewMode, setViewMode] = useState(() => {
    try {
      return localStorage.getItem('invoice_view_mode') || 'list';
    } catch {
      return 'list';
    }
  });

  const handleSetViewMode = (mode) => {
    setViewMode(mode);
    try {
      localStorage.setItem('invoice_view_mode', mode);
    } catch {}
  };

  // Available completed orders for Invoice creation
  const [availableOrders, setAvailableOrders] = useState([]);
  const [isLoadingAvailable, setIsLoadingAvailable] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [createSubmitting, setCreateSubmitting] = useState(false);
  const [createSuccessMsg, setCreateSuccessMsg] = useState('');
  const [createErrorMsg, setCreateErrorMsg] = useState('');

  // Invoice creation form state
  const [formData, setFormData] = useState({
    ppnPercent: 11,
    pphType: '2%', // '2%' or '2.65%' or 'none'
    bankName: 'BCA (Bank Central Asia)',
    bankAccount: '822-091-8888',
    accountName: 'PT BINTANG ANUGERAH SEJAHTERA',
    tempoHari: 14,
    notes: '',
  });

  // Reload data
  useEffect(() => {
    fetchInvoices();
  }, [fetchInvoices]);

  useEffect(() => {
    if (activeTab === 'create') {
      loadAvailableOrders();
    }
  }, [activeTab]);

  const loadAvailableOrders = async () => {
    setIsLoadingAvailable(true);
    try {
      const res = await fetchAvailableOrdersForInvoice();
      if (res.success) {
        const orders = res.data || [];
        setAvailableOrders(orders);
        const navOrder = location.state?.order;
        setSelectedOrder((prev) => {
          if (prev && orders.some((o) => o.jurnalId === prev.jurnalId && o.nomorRO === prev.nomorRO)) {
            return orders.find((o) => o.jurnalId === prev.jurnalId && o.nomorRO === prev.nomorRO);
          }
          if (navOrder) {
            const matchedNav = orders.find(
              (o) =>
                (navOrder.nomorRO && o.nomorRO === navOrder.nomorRO) ||
                (navOrder.preOrderId && o.preOrderId === navOrder.preOrderId) ||
                (navOrder.id && o.jurnalId === navOrder.id)
            );
            if (matchedNav) return matchedNav;
          }
          return orders[0] || null;
        });
      }
    } catch (err) {
      console.error('Failed to load available orders:', err);
    } finally {
      setIsLoadingAvailable(false);
    }
  };

  // Counts by status (matching BkkPage counts structure)
  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let verification = 0;
    let revision = 0;
    let paid = 0;

    invoiceList.forEach((inv) => {
      const s = String(inv.status || '').toLowerCase();
      if (s === 'paid' || inv.statusBayar === 'Lunas') paid++;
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
      all: invoiceList.length,
    };
  }, [invoiceList]);

  // Filtered invoices (matching BkkPage filter logic)
  const filteredInvoices = useMemo(() => {
    return invoiceList
      .filter((inv) => {
        // Free text search
        const q = (searchQuery || '').toLowerCase().trim();
        const matchSearch =
          !q ||
          (inv.nomorInvoice && inv.nomorInvoice.toLowerCase().includes(q)) ||
          (inv.customerName && inv.customerName.toLowerCase().includes(q)) ||
          (inv.customer && inv.customer.toLowerCase().includes(q)) ||
          (inv.nomorRO && inv.nomorRO.toLowerCase().includes(q)) ||
          (inv.poNumber && inv.poNumber.toLowerCase().includes(q)) ||
          (inv.id && String(inv.id).toLowerCase().includes(q)) ||
          (inv.material && inv.material.toLowerCase().includes(q));

        // Status filter
        const s = String(inv.status || '').toLowerCase();
        const isPaid = s === 'paid' || inv.statusBayar === 'Lunas';

        const matchStatus =
          statusFilter === 'ALL' ||
          (statusFilter === 'PENDING' && (s === 'pending' || s === 'pending_approval' || s === 'menunggu_approval')) ||
          (statusFilter === 'APPROVED' && s === 'approved') ||
          (statusFilter === 'VERIFIKASI' && s === 'pending_verification') ||
          (statusFilter === 'REVISI' && s === 'revision_required') ||
          (statusFilter === 'LUNAS' && isPaid);

        return matchSearch && matchStatus;
      })
      .sort((a, b) => new Date(b.createdAt || b.tanggal || 0) - new Date(a.createdAt || a.tanggal || 0));
  }, [invoiceList, statusFilter, searchQuery]);

  const handleResetList = () => {
    setSearchQuery('');
    setStatusFilter('ALL');
    if (addToast) addToast(tr('Filter daftar faktur berhasil di-reset', 'Invoice list filters reset'), 'info');
  };

  // Handle select order to invoice
  const handleSelectOrder = (order) => {
    setSelectedOrder(order);
    setCreateErrorMsg('');
    setCreateSuccessMsg('');
  };

  // Calculations for create form
  const formCalculations = useMemo(() => {
    if (!selectedOrder) return { dpp: 0, ppn: 0, pph: 0, netTotal: 0 };
    const vol = Number(selectedOrder.totalVolume) || 0;
    const price = Number(selectedOrder.hargaSatuan) || 0;
    const dpp = vol * price;
    const ppnRate = formData.ppnPercent / 100;
    const ppn = Math.round(dpp * ppnRate);

    let pphRate = 0;
    if (formData.pphType === '2%') pphRate = 0.02;
    if (formData.pphType === '2.65%') pphRate = 0.0265;
    const pph = Math.round(dpp * pphRate);

    const netTotal = dpp + ppn - pph;

    return { dpp, ppn, pph, netTotal };
  }, [selectedOrder, formData]);

  // Handle submit create invoice
  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (!selectedOrder) {
      setCreateErrorMsg(tr('Pilih Order/Jurnal yang telah selesai terlebih dahulu.', 'Please select a completed Order/Journal first.'));
      return;
    }

    setCreateSubmitting(true);
    setCreateErrorMsg('');
    setCreateSuccessMsg('');

    try {
      const payload = {
        jurnalId: selectedOrder.jurnalId,
        preOrderId: selectedOrder.preOrderId,
        nomorRO: selectedOrder.nomorRO,
        poNumber: selectedOrder.poNumber || selectedOrder.poNomorPo,
        // Server resolves by 'customer' and 'perusahaan', not 'customerName'
        customer: selectedOrder.customerName,
        perusahaan: selectedOrder.customerName,
        customerName: selectedOrder.customerName,
        customerAddress: selectedOrder.customerAddress,
        customerNpwp: selectedOrder.customerNpwp,
        npwp: selectedOrder.customerNpwp,
        customerId: selectedOrder.customerId,
        material: selectedOrder.material,
        volume: Number(selectedOrder.totalVolume) || 0,
        hargaSatuan: Number(selectedOrder.hargaSatuan) || 0,
        // Tax calculations
        subtotalJasa: formCalculations.dpp,
        dpp: formCalculations.dpp,
        isPpn: formData.ppnPercent > 0,
        tarifPpn: formData.ppnPercent,
        ppnNominal: formCalculations.ppn,
        ppn: formCalculations.ppn,
        tarifPph: formData.pphType === '2%' ? 2 : formData.pphType === '2.65%' ? 2.65 : 0,
        pphNominal: formCalculations.pph,
        pph: formCalculations.pph,
        ppnPercent: formData.ppnPercent,
        pphPercent: formData.pphType === '2%' ? 2 : formData.pphType === '2.65%' ? 2.65 : 0,
        totalTagihan: formCalculations.netTotal,
        amount: formCalculations.netTotal,
        tempoHari: Number(formData.tempoHari) || 14,
        bankName: formData.bankName,
        bankAccount: formData.bankAccount,
        accountName: formData.accountName,
        kirimKeRekening: `${formData.bankName} - ${formData.bankAccount} a/n ${formData.accountName}`,
        rekeningAtasNama: formData.accountName,
        notes: formData.notes,
      };

      const res = await createInvoice(payload);
      if (res.success) {
        setCreateSuccessMsg(
          tr(
            `Faktur Invoice #${res.data?.nomorInvoice || ''} berhasil dibuat dan otomatis dikunci menunggu Approval Superadmin.`,
            `Invoice #${res.data?.nomorInvoice || ''} created and automatically locked awaiting Superadmin Approval.`
          )
        );
        setSelectedOrder(null);
        await fetchInvoices();
        setTimeout(() => {
          setActiveTab('list');
          setCreateSuccessMsg('');
        }, 1800);
      } else {
        setCreateErrorMsg(res.message || tr('Gagal membuat invoice.', 'Failed to create invoice.'));
      }
    } catch (err) {
      setCreateErrorMsg(err.message || tr('Terjadi kesalahan sistem saat membuat invoice.', 'System error occurred while creating invoice.'));
    } finally {
      setCreateSubmitting(false);
    }
  };

  const openDetailModal = (invoice) => {
    setSelectedInvoiceForModal(invoice);
    setIsDetailModalOpen(true);
  };

  const openPrintModal = (invoice) => {
    setSelectedInvoiceForPrint(invoice);
    setIsPrintModalOpen(true);
  };

  return (
    <div className="w-full space-y-5 pb-6">
      {/* ── TOP HEADER WITH TAB SWITCHER (Identical to BKK Page) ── */}
      <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b transition-colors ${
        isDark ? 'border-[#24282C]' : 'border-slate-200'
      }`}>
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
            className={`w-8 h-8 flex items-center justify-center rounded-full transition-colors cursor-pointer shrink-0 ${
              isDark
                ? 'text-neutral-300 hover:text-white hover:bg-neutral-800'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
            }`}
            title={tr('Kembali', 'Back')}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className={`text-base sm:text-lg font-bold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
              {tr('Daftar Faktur', 'Invoice List')}
            </h1>
            <p className={`text-[11px] ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
              {tr(
                'Daftar tagihan penjualan material (otomatis dibuat saat Bukti Kas Keluar diajukan) & persetujuan Super Admin',
                'Material sales billing list (automatically created when Cash Out is submitted) & Super Admin approval'
              )}
            </p>
          </div>
        </div>

        <SubmenuSwitcher modulePath="/invoices" className="self-start sm:self-auto shrink-0" />
      </div>

      <Breadcrumbs className="mb-0" />

      {/* ════════════════════════════════════════════════════════════════════════
          VIEW 1 — DAFTAR INVOICE (List of Invoices - Visually Identical to BKK)
         ════════════════════════════════════════════════════════════════════════ */}
      {activeTab === 'list' && (
        <div className="space-y-3">
          {/* ── Search Input (Full width, matching BKK design) ── */}
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tr('Ketik nomor invoice, customer, nomor RO, nomor PO...', 'Type invoice number, customer, RO number, PO number...')}
              className="w-full bg-[#14171A] border border-[#24282E] rounded-xl pl-9 pr-8 py-2.5 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-[#F4511E]"
            />
            {searchQuery && (
              <X
                className="w-3.5 h-3.5 absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white cursor-pointer"
                onClick={() => setSearchQuery('')}
              />
            )}
          </div>

          {/* ── Toolbar: count + icon buttons + viewMode ── */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-1">
            <span className="text-[11px] text-neutral-400 font-mono">
              {tr('Total', 'Total')} {filteredInvoices.length} {tr('Faktur Invoice', 'Invoices')}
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
                className={`w-8 h-8 flex items-center justify-center rounded-full transition-colors cursor-pointer ${
                  statusFilter !== 'ALL'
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
                onClick={() => {
                  if (addToast) addToast(tr('Pilih rentang tanggal faktur invoice', 'Select invoice date range'), 'info');
                }}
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

          {/* ── Status Chips (Identical to BKK Page) ── */}
          <div className="flex items-center gap-1.5 px-1 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer whitespace-nowrap ${
                statusFilter === 'ALL'
                  ? 'bg-[#F4511E] text-white shadow-sm'
                  : 'bg-[#181B1E] text-neutral-400 hover:text-white border border-[#262A30]'
              }`}
            >
              {tr('SEMUA', 'ALL')} ({counts.all})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('PENDING')}
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                statusFilter === 'PENDING'
                  ? 'bg-[#F4511E] text-white shadow-sm'
                  : 'bg-[#181B1E] text-neutral-400 hover:text-white border border-[#262A30]'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>{tr('APPROVAL', 'APPROVAL')} ({counts.pending})</span>
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('APPROVED')}
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                statusFilter === 'APPROVED'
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
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                statusFilter === 'VERIFIKASI'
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
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                statusFilter === 'REVISI'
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
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                statusFilter === 'LUNAS'
                  ? 'bg-[#F4511E] text-white shadow-sm'
                  : 'bg-[#181B1E] text-neutral-400 hover:text-white border border-[#262A30]'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{tr('LUNAS', 'PAID')} ({counts.paid})</span>
            </button>
          </div>

          {/* ── INVOICE CARDS CONTAINER (List or Grid) ── */}
          {filteredInvoices.length === 0 ? (
            <div className="p-8 text-center bg-[#121417] border border-[#20242A] rounded-2xl space-y-3 font-mono">
              <FileText className="w-10 h-10 text-neutral-500 mx-auto" />
              <div className="text-sm text-neutral-300 font-bold">
                {tr('Tidak ada data Faktur yang sesuai filter', 'No Invoice data matches your filters')}
              </div>
              <p className="text-xs text-neutral-500">
                {tr('Coba atur ulang filter pencarian untuk melihat faktur lainnya.', 'Try resetting search filters to view other invoices.')}
              </p>
              <div className="flex items-center justify-center gap-2 mt-2">
                <Button size="xs" variant="outline" onClick={handleResetList}>
                  {tr('Atur Ulang Filter', 'Reset Filters')}
                </Button>
              </div>
            </div>
          ) : (
            <div
              className={
                viewMode === 'grid'
                  ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5'
                  : 'space-y-3'
              }
            >
              {filteredInvoices.map((inv) => (
                <InvoiceCard
                  key={inv.id || inv.nomorInvoice}
                  inv={inv}
                  onInfo={() => openDetailModal(inv)}
                  onPrint={() => openPrintModal(inv)}
                  viewMode={viewMode}
                  language={language}
                  tr={tr}
                  isDark={isDark}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Invoice creation is automatic upon BKK Cash-Out creation */}
      {false && activeTab === 'create' && (
        <div className="space-y-4 max-w-5xl mx-auto">
          {/* Status Messages */}
          {createSuccessMsg && (
            <div className="bg-emerald-950/40 border border-emerald-800/60 px-4 py-3 rounded-xl flex items-center gap-3 text-emerald-300 text-xs">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{createSuccessMsg}</span>
            </div>
          )}
          {createErrorMsg && (
            <div className="bg-rose-950/40 border border-rose-800/60 px-4 py-3 rounded-xl flex items-center gap-3 text-rose-300 text-xs">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{createErrorMsg}</span>
            </div>
          )}

          {/* If No Available Orders */}
          {!isLoadingAvailable && availableOrders.length === 0 ? (
            <div className="max-w-md mx-auto py-12 px-6 bg-[#131518] border border-[#24282E] rounded-2xl text-center space-y-4 my-6">
              <div className="w-12 h-12 rounded-full bg-neutral-900 border border-neutral-800 flex items-center justify-center mx-auto text-neutral-500">
                <CheckCircle2 className="w-6 h-6 text-emerald-500" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-white">{tr('Semua Order Telah Ditagihkan', 'All Orders Have Been Billed')}</h3>
                <p className="text-xs text-neutral-400 leading-relaxed">
                  {tr(
                    'Tidak ada order selesai yang menunggu penerbitan invoice saat ini. Faktur baru dapat dibuat ketika ada pesanan yang mencapai 100% pengiriman.',
                    'No completed orders awaiting invoice issuance right now. New invoices can be created when an order reaches 100% delivery.'
                  )}
                </p>
              </div>
              <Button size="xs" variant="outline" onClick={() => setActiveTab('list')}>
                {tr('Lihat Daftar Invoice', 'View Invoice List')}
              </Button>
            </div>
          ) : (
            <form onSubmit={handleCreateSubmit}>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
                {/* ── KOLOM 1: DATA PESANAN & PENGIRIMAN ── */}
                <div className="bg-[#131518] border border-[#24282E] rounded-2xl p-4 sm:p-5 flex flex-col justify-between space-y-4 shadow-sm">
                  <div className="space-y-4">
                    {/* Header Kolom 1 */}
                    <div className="pb-3 border-b border-[#22262B] flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-[#F4511E]" />
                        <h2 className="text-xs sm:text-sm font-bold text-white tracking-tight">
                          {tr('Sumber Pesanan (RO)', 'Order Source (RO)')}
                        </h2>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-semibold">
                          {tr('100% Selesai Kirim', '100% Delivery Completed')}
                        </span>
                        <button
                          type="button"
                          onClick={loadAvailableOrders}
                          disabled={isLoadingAvailable}
                          className="w-6 h-6 rounded-md bg-[#181B1E] border border-[#2A2E35] flex items-center justify-center text-neutral-400 hover:text-white transition-colors cursor-pointer"
                          title={tr('Refresh data order', 'Refresh order data')}
                        >
                          <RotateCw className={`w-3 h-3 ${isLoadingAvailable ? 'animate-spin text-[#F4511E]' : ''}`} />
                        </button>
                      </div>
                    </div>

                    {/* Order Selector */}
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-medium text-neutral-400">
                        {tr('Pilih Pesanan Selesai', 'Select Completed Order')}
                      </label>
                      <div className="relative">
                        <select
                          value={selectedOrder ? `${selectedOrder.jurnalId}|${selectedOrder.nomorRO}` : ''}
                          disabled={isLoadingAvailable}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (!val) {
                              setSelectedOrder(null);
                              return;
                            }
                            const [jId, ro] = val.split('|');
                            const found = availableOrders.find((o) => o.jurnalId === jId && o.nomorRO === ro);
                            if (found) handleSelectOrder(found);
                          }}
                          className="w-full bg-[#181B1E] text-white text-xs font-medium rounded-xl px-3 py-2.5 border border-[#2B3037] focus:outline-none focus:border-[#F4511E] appearance-none pr-8 cursor-pointer truncate"
                        >
                          {availableOrders.map((ord) => (
                            <option key={`${ord.jurnalId}-${ord.nomorRO}`} value={`${ord.jurnalId}|${ord.nomorRO}`}>
                              {ord.nomorRO} • {ord.customerName} ({ord.totalVolume} m³)
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-4 h-4 text-neutral-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>

                      {/* Quick Pills if multiple orders */}
                      {availableOrders.length > 1 && (
                        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-0.5">
                          {availableOrders.map((ord) => {
                            const isSel = selectedOrder?.jurnalId === ord.jurnalId && selectedOrder?.nomorRO === ord.nomorRO;
                            return (
                              <button
                                key={`${ord.jurnalId}-${ord.nomorRO}`}
                                type="button"
                                onClick={() => handleSelectOrder(ord)}
                                className={`px-2.5 py-1 rounded-lg text-[10px] font-mono transition-all cursor-pointer whitespace-nowrap shrink-0 border ${
                                  isSel
                                    ? 'bg-[#F4511E]/15 border-[#F4511E] text-[#F4511E] font-bold'
                                    : 'bg-[#181B1E] border-[#2A2E35] text-neutral-400 hover:text-white'
                                }`}
                              >
                                {ord.nomorRO} ({ord.totalVolume} m³)
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Order Details Specification Sheet */}
                    {selectedOrder && (
                      <div className="space-y-2.5">
                        {/* Customer Card */}
                        <div className="p-3 bg-[#181B1E] border border-[#262A30] rounded-xl space-y-1">
                          <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider block">
                            {tr('Pelanggan (Customer)', 'Customer')}
                          </span>
                          <div className="text-xs font-bold text-white">{selectedOrder.customerName}</div>
                          {selectedOrder.customerNpwp && (
                            <div className="text-[11px] font-mono text-neutral-400 flex items-center gap-1.5 pt-0.5">
                              <span className="text-neutral-500">NPWP:</span>
                              <span>{selectedOrder.customerNpwp}</span>
                            </div>
                          )}
                          {selectedOrder.customerAddress && (
                            <div className="text-[11px] text-neutral-400 truncate">
                              {selectedOrder.customerAddress}
                            </div>
                          )}
                        </div>

                        {/* Specs 2x2 Grid */}
                        <div className="grid grid-cols-2 gap-2">
                          <div className="p-2.5 bg-[#181B1E] border border-[#262A30] rounded-xl space-y-0.5">
                            <span className="text-[10px] text-neutral-400 block">{tr('Nomor RO', 'RO Number')}</span>
                            <div className="font-mono text-xs font-bold text-white truncate">
                              {selectedOrder.nomorRO}
                            </div>
                          </div>
                          <div className="p-2.5 bg-[#181B1E] border border-[#262A30] rounded-xl space-y-0.5">
                            <span className="text-[10px] text-neutral-400 block">{tr('Nomor PO', 'PO Number')}</span>
                            <div className="font-mono text-xs font-bold text-neutral-200 truncate">
                              {selectedOrder.poNumber || '-'}
                            </div>
                          </div>
                          <div className="p-2.5 bg-[#181B1E] border border-[#262A30] rounded-xl space-y-0.5">
                            <span className="text-[10px] text-neutral-400 block">{tr('Material', 'Material')}</span>
                            <div className="text-xs font-medium text-neutral-200 truncate">
                              {selectedOrder.material}
                            </div>
                          </div>
                          <div className="p-2.5 bg-[#181B1E] border border-[#262A30] rounded-xl space-y-0.5">
                            <span className="text-[10px] text-neutral-400 block">{tr('Volume Terkirim', 'Delivered Volume')}</span>
                            <div className="font-mono text-xs font-bold text-white">
                              {selectedOrder.totalVolume} m³
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Subtotal DPP Bar at bottom of Left Card */}
                  {selectedOrder && (
                    <div className="p-3 bg-[#181B1E] border border-[#262A30] rounded-xl flex items-center justify-between">
                      <div>
                        <div className="text-[10px] text-neutral-400">{tr('Harga Satuan', 'Unit Price')}</div>
                        <div className="font-mono text-xs text-neutral-300 font-semibold">
                          {formatCurrency(selectedOrder.hargaSatuan)} <span className="text-[10px] font-normal text-neutral-500">/ m³</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] text-neutral-400">{tr('Subtotal DPP', 'Subtotal (Tax Base)')}</div>
                        <div className="font-mono text-sm font-bold text-[#F4511E]">
                          {formatCurrency(formCalculations.dpp)}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* ── KOLOM 2: RINCIAN FAKTUR, PAJAK & PERHITUNGAN ── */}
                <div className="bg-[#131518] border border-[#24282E] rounded-2xl p-4 sm:p-5 flex flex-col justify-between space-y-4 shadow-sm">
                  <div className="space-y-3.5">
                    {/* Header Kolom 2 */}
                    <div className="pb-3 border-b border-[#22262B] flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-[#F4511E]" />
                        <h2 className="text-xs sm:text-sm font-bold text-white tracking-tight">
                          {tr('Rincian Faktur & Pajak', 'Invoice & Tax Details')}
                        </h2>
                      </div>
                      <span className="text-[10px] font-mono text-neutral-400">
                        {tr('Termin:', 'Term:')} {formData.tempoHari} {tr('Hari', 'Days')}
                      </span>
                    </div>

                    {/* Tax Dropdowns (2 Cols) */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-neutral-400">{tr('Tarif PPN', 'VAT Rate')}</label>
                        <select
                          value={formData.ppnPercent}
                          onChange={(e) => setFormData({ ...formData, ppnPercent: Number(e.target.value) })}
                          className="w-full bg-[#181B1E] border border-[#2B3037] rounded-xl px-3 py-2 text-xs text-neutral-200 focus:outline-none focus:border-[#F4511E] cursor-pointer"
                        >
                          <option value={11}>{tr('11% (Standar)', '11% (Standard)')}</option>
                          <option value={12}>12%</option>
                          <option value={0}>{tr('0% (Non-PPN)', '0% (Non-VAT)')}</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-neutral-400">{tr('Tarif PPh 23', 'Income Tax (PPh 23)')}</label>
                        <select
                          value={formData.pphType}
                          onChange={(e) => setFormData({ ...formData, pphType: e.target.value })}
                          className="w-full bg-[#181B1E] border border-[#2B3037] rounded-xl px-3 py-2 text-xs text-neutral-200 focus:outline-none focus:border-[#F4511E] cursor-pointer"
                        >
                          <option value="2%">{tr('2% (Ber-NPWP)', '2% (With NPWP)')}</option>
                          <option value="2.65%">{tr('2.65% (Khusus)', '2.65% (Special)')}</option>
                          <option value="none">{tr('0% (Tanpa PPh)', '0% (No PPh)')}</option>
                        </select>
                      </div>
                    </div>

                    {/* Due Date & Bank Account (2 Cols) */}
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="space-y-1 col-span-1">
                        <label className="text-[11px] font-medium text-neutral-400">{tr('Tempo (Hari)', 'Term (Days)')}</label>
                        <input
                          type="number"
                          value={formData.tempoHari}
                          onChange={(e) => setFormData({ ...formData, tempoHari: e.target.value })}
                          min="1"
                          className="w-full bg-[#181B1E] border border-[#2B3037] rounded-xl px-3 py-2 text-xs font-mono text-neutral-200 focus:outline-none focus:border-[#F4511E]"
                        />
                      </div>

                      <div className="space-y-1 col-span-2">
                        <label className="text-[11px] font-medium text-neutral-400">{tr('Rekening Tujuan', 'Destination Account')}</label>
                        <input
                          type="text"
                          value={formData.bankAccount}
                          onChange={(e) => setFormData({ ...formData, bankAccount: e.target.value })}
                          className="w-full bg-[#181B1E] border border-[#2B3037] rounded-xl px-3 py-2 text-xs font-mono text-neutral-200 focus:outline-none focus:border-[#F4511E]"
                        />
                      </div>
                    </div>

                    {/* Notes (Optional) */}
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-neutral-400">{tr('Catatan Tagihan (Opsional)', 'Billing Notes (Optional)')}</label>
                      <input
                        type="text"
                        value={formData.notes}
                        onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                        placeholder={tr('Contoh: Berita transfer nomor invoice...', 'Example: Transfer description with invoice number...')}
                        className="w-full bg-[#181B1E] border border-[#2B3037] rounded-xl px-3 py-2 text-xs text-neutral-200 focus:outline-none focus:border-[#F4511E]"
                      />
                    </div>

                    {/* Net Calculation Summary */}
                    <div className="p-3.5 bg-[#181B1E] border border-[#262A30] rounded-xl space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-neutral-400">{tr('Dasar Pengenaan Pajak (DPP)', 'Tax Base (DPP)')}</span>
                        <span className="font-mono text-neutral-200 font-semibold">
                          {formatCurrency(formCalculations.dpp)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-neutral-400">{tr('PPN', 'VAT')} ({formData.ppnPercent}%)</span>
                        <span className="font-mono text-emerald-400 font-medium">
                          + {formatCurrency(formCalculations.ppn)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-neutral-400">PPh 23 ({formData.pphType})</span>
                        <span className="font-mono text-rose-400 font-medium">
                          - {formatCurrency(formCalculations.pph)}
                        </span>
                      </div>
                      <div className="border-t border-[#262A30] pt-2 flex items-center justify-between">
                        <span className="text-xs font-bold text-white uppercase tracking-wider">
                          {tr('Total Tagihan (Net)', 'Total Net Bill')}
                        </span>
                        <span className="text-base font-bold font-mono text-white tracking-tight">
                          {formatCurrency(formCalculations.netTotal)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Actions Footer */}
                  <div className="pt-2 flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={() => setActiveTab('list')}
                      className="px-4 py-2.5 rounded-xl bg-[#181B1E] border border-[#2B3037] text-xs font-medium text-neutral-300 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
                    >
                      {tr('Batal', 'Cancel')}
                    </button>
                    <button
                      type="submit"
                      disabled={createSubmitting || !selectedOrder}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#F4511E] hover:bg-[#d84315] disabled:opacity-50 text-white text-xs font-semibold shadow-lg shadow-orange-500/20 transition-all cursor-pointer"
                    >
                      {createSubmitting ? (
                        <>
                          <RotateCw className="w-3.5 h-3.5 animate-spin" />
                          <span>{tr('Menerbitkan...', 'Issuing...')}</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>{tr('Terbitkan Faktur', 'Issue Invoice')}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </form>
          )}
        </div>
      )}

      {/* MODAL: DETAIL & WORKFLOW STEPPER */}
      {isDetailModalOpen && selectedInvoiceForModal && (
        <InvoiceDetailWorkflowModal
          isOpen={isDetailModalOpen}
          invoiceItem={selectedInvoiceForModal}
          invoice={selectedInvoiceForModal}
          onClose={() => {
            setIsDetailModalOpen(false);
            setSelectedInvoiceForModal(null);
          }}
          onUpdated={() => {
            fetchInvoices();
          }}
          onInvoiceUpdated={() => {
            fetchInvoices();
          }}
          onOpenPrintModal={(inv) => {
            const target = inv && inv.id ? inv : selectedInvoiceForModal;
            setIsDetailModalOpen(false);
            setSelectedInvoiceForPrint(target);
            setIsPrintModalOpen(true);
          }}
        />
      )}

      {/* MODAL: PRINT INVOICE A4 TEMPLATE */}
      {isPrintModalOpen && selectedInvoiceForPrint && (
        <InvoicePrintModal
          isOpen={isPrintModalOpen}
          invoiceItem={selectedInvoiceForPrint}
          invoice={selectedInvoiceForPrint}
          onClose={() => {
            setIsPrintModalOpen(false);
            setSelectedInvoiceForPrint(null);
          }}
        />
      )}
    </div>
  );
}
