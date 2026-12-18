import { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import {
  HardHat,
  Search,
  Download,
  Printer,
  FileSpreadsheet,
  AlertCircle,
  TrendingUp,
  FileText,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Truck,
  Building2,
  CreditCard,
} from 'lucide-react';
import { formatCurrency, formatVolume } from '../../utils/formatters';
import { Badge, Button, SearchBar } from '../../components/ui';
import SelectField from '../../components/form/SelectField';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { useData } from '../../context/DataContext';
import Breadcrumbs from '../../components/layout/Breadcrumbs';
import SubmenuSwitcher from '../../components/layout/SubmenuSwitcher';
import DateRangeFilter from '../../components/laporan/DateRangeFilter';
import ReportFilterCard from '../../components/laporan/ReportFilterCard';
import ReportEmptyState from '../../components/laporan/ReportEmptyState';

// Helper to calculate current month start & end dates in YYYY-MM-DD format
const getDefaultDateRange = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const startDate = `${year}-${month}-01`;
  const lastDay = new Date(year, now.getMonth() + 1, 0).getDate();
  const endDate = `${year}-${month}-${String(lastDay).padStart(2, '0')}`;
  return { startDate, endDate };
};

export default function LaporanSupplierPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const { addToast } = useToast();
  const { isSuperAdmin } = useAuth();
  const { isDark, language } = useApp();
  const tr = (id, en) => (language === 'en' ? en : id);
  const { suppliers: contextSuppliers, bkkList } = useData();

  // Filters state: auto-populates from URL query params or current month on initial open
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [startDate, setStartDate] = useState(() => {
    const urlStart = searchParams.get('startDate') || searchParams.get('start_date') || location.state?.startDate;
    if (urlStart) return urlStart;
    return getDefaultDateRange().startDate;
  });
  const [endDate, setEndDate] = useState(() => {
    const urlEnd = searchParams.get('endDate') || searchParams.get('end_date') || location.state?.endDate;
    if (urlEnd) return urlEnd;
    return getDefaultDateRange().endDate;
  });
  const [searchQuery, setSearchQuery] = useState('');

  // Keep state synchronized if URL search params or location state change
  useEffect(() => {
    const urlStart = searchParams.get('startDate') || searchParams.get('start_date') || location.state?.startDate;
    const urlEnd = searchParams.get('endDate') || searchParams.get('end_date') || location.state?.endDate;
    const def = getDefaultDateRange();
    if (urlStart && urlStart !== startDate) {
      setStartDate(urlStart);
    } else if (!startDate) {
      setStartDate(def.startDate);
    }
    if (urlEnd && urlEnd !== endDate) {
      setEndDate(urlEnd);
    } else if (!endDate) {
      setEndDate(def.endDate);
    }
  }, [searchParams, location.state]);

  // Execution state
  const [loading, setLoading] = useState(false);
  const [supplierInfo, setSupplierInfo] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [hasApplied, setHasApplied] = useState(false);

  // Available suppliers options
  const supplierOptions = useMemo(() => {
    if (!contextSuppliers || !Array.isArray(contextSuppliers)) return [];
    return contextSuppliers.map((s) => ({
      value: s.id,
      label: s.name + (s.penerima && s.penerima !== s.name ? ` (${tr('a/n', 'c/o')} ${s.penerima})` : ''),
    }));
  }, [contextSuppliers, language]);

  // Set default selected supplier if not set
  useEffect(() => {
    if (!selectedSupplierId && supplierOptions.length > 0) {
      setSelectedSupplierId(supplierOptions[0].value);
    }
  }, [supplierOptions, selectedSupplierId]);

  // Validation
  const isInvalidDateRange = Boolean(startDate && endDate && endDate < startDate);
  const isFormValid = Boolean(selectedSupplierId && startDate && endDate && !isInvalidDateRange);

  // Fetch report from API
  const fetchReport = useCallback(async (supplierId, start, end) => {
    if (!supplierId) {
      addToast(tr('Silakan pilih supplier terlebih dahulu.', 'Please select a supplier first.'), 'warning');
      return;
    }
    if (!start || !end) {
      addToast(tr('Tanggal mulai dan tanggal akhir wajib diisi.', 'Start date and end date are required.'), 'warning');
      return;
    }
    if (end < start) {
      addToast(tr('Tanggal akhir tidak boleh lebih awal dari tanggal mulai.', 'End date cannot be earlier than start date.'), 'error');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(
        `/api/reports/supplier?supplier_id=${encodeURIComponent(supplierId)}&start_date=${encodeURIComponent(start)}&end_date=${encodeURIComponent(end)}`,
        {
          headers: { 'x-user-role': isSuperAdmin ? 'superadmin' : 'admin' },
        }
      );

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.message || tr(`Gagal memuat laporan supplier (${res.status})`, `Failed to load supplier report (${res.status})`));
      }

      const json = await res.json();
      if (json.success && json.data) {
        setSupplierInfo(json.data.supplier);
        setTransactions(json.data.transactions || []);
      } else {
        // Fallback filter from DataContext
        fallbackLocalData(supplierId, start, end);
      }
      setHasApplied(true);
    } catch (err) {
      console.warn('API error, falling back to local context data:', err.message);
      fallbackLocalData(supplierId, start, end);
      setHasApplied(true);
    } finally {
      setLoading(false);
    }
  }, [addToast, isSuperAdmin, contextSuppliers, bkkList]);

  // Fallback from local context data
  const fallbackLocalData = (supplierId, start, end) => {
    const s = (contextSuppliers || []).find((item) => item.id === supplierId);
    setSupplierInfo(s || null);

    if (!s) {
      setTransactions([]);
      return;
    }

    const sName = s.name.toLowerCase();
    const sPenerima = (s.penerima || '').toLowerCase();

    const filtered = (bkkList || []).filter((b) => {
      const p = (b.perusahaan || '').toLowerCase();
      const r = (b.penerima || '').toLowerCase();
      const matchSup = p.includes(sName) || r.includes(sName) || (sPenerima && (p.includes(sPenerima) || r.includes(sPenerima)));
      if (!matchSup) return false;
      if (start && b.tanggal && b.tanggal < start) return false;
      if (end && b.tanggal && b.tanggal > end) return false;
      return true;
    });

    setTransactions(filtered);
  };

  // Initial load when supplier is selected
  useEffect(() => {
    if (selectedSupplierId && !hasApplied) {
      fetchReport(selectedSupplierId, startDate, endDate);
    }
  }, [selectedSupplierId]);

  const handleApply = () => {
    if (!isFormValid) {
      if (!selectedSupplierId) {
        addToast(tr('Pilih supplier terlebih dahulu.', 'Please select a supplier first.'), 'warning');
      } else if (isInvalidDateRange) {
        addToast(tr('Tanggal akhir tidak boleh lebih awal dari tanggal mulai.', 'End date cannot be earlier than start date.'), 'error');
      } else {
        addToast(tr('Lengkapi parameter tanggal mulai dan akhir.', 'Please complete start and end date parameters.'), 'warning');
      }
      return;
    }
    fetchReport(selectedSupplierId, startDate, endDate);
    const supObj = (contextSuppliers || []).find((s) => s.id === selectedSupplierId);
    addToast(tr(`Filter Supplier diterapkan untuk ${supObj?.name || 'Supplier'} (${startDate} s/d ${endDate})`, `Supplier filter applied for ${supObj?.name || 'Supplier'} (${startDate} to ${endDate})`), 'success');
  };

  const handleReset = () => {
    const def = getDefaultDateRange();
    if (supplierOptions.length > 0) {
      setSelectedSupplierId(supplierOptions[0].value);
    }
    setStartDate(def.startDate);
    setEndDate(def.endDate);
    setSearchQuery('');
    if (supplierOptions.length > 0) {
      fetchReport(supplierOptions[0].value, def.startDate, def.endDate);
    }
    addToast(tr('Filter supplier berhasil direset ke bulan berjalan.', 'Supplier filter reset to current month.'), 'info');
  };

  // Filtered rows for client-side search query
  const filteredRows = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return transactions;
    return transactions.filter((r) =>
      (r.kodeTransaksi && r.kodeTransaksi.toLowerCase().includes(q)) ||
      (r.material && r.material.toLowerCase().includes(q)) ||
      (r.rekeningTujuan && r.rekeningTujuan.toLowerCase().includes(q)) ||
      (r.statusBayar && r.statusBayar.toLowerCase().includes(q))
    );
  }, [transactions, searchQuery]);

  // Aggregate totals
  const totalVolume = useMemo(() => filteredRows.reduce((acc, r) => acc + (Number(r.kubikasi || r.volume) || 0), 0), [filteredRows]);
  const totalRitase = useMemo(() => filteredRows.reduce((acc, r) => acc + (Number(r.ritaseCount) || 1), 0), [filteredRows]);
  const totalAmount = useMemo(() => filteredRows.reduce((acc, r) => acc + (Number(r.amount) || 0), 0), [filteredRows]);
  const totalLunas = useMemo(() => filteredRows
    .filter((r) => r.statusBayar === 'Lunas')
    .reduce((acc, r) => acc + (Number(r.amount) || 0), 0), [filteredRows]);
  const sisaBelumDibayar = totalAmount - totalLunas;

  const handlePrint = () => {
    window.print();
  };

  const handleExportCsv = () => {
    if (filteredRows.length === 0) {
      addToast(tr('Tidak ada data untuk diekspor.', 'No data available to export.'), 'info');
      return;
    }
    const headers = language === 'en'
      ? [
        'No',
        'Date',
        'Transaction No. (BKK)',
        'Material',
        'Trips',
        'Volume (m3)',
        'Unit Price (Rp)',
        'Total Payment (Rp)',
        'Destination Account',
        'Payment Status',
        'Payment Date',
      ]
      : [
        'No',
        'Tanggal',
        'No. Transaksi (BKK)',
        'Material',
        'Ritase',
        'Volume (m3)',
        'Harga Satuan (Rp)',
        'Total Pembayaran (Rp)',
        'Rekening Tujuan',
        'Status Bayar',
        'Tanggal Bayar',
      ];
    const rows = filteredRows.map((r, i) => [
      i + 1,
      r.tanggal,
      r.kodeTransaksi,
      `"${r.material || ''}"`,
      r.ritaseCount || 1,
      r.kubikasi || r.volume || 0,
      r.hargaSatuan || 0,
      r.amount || 0,
      `"${r.rekeningTujuan || ''}"`,
      r.statusBayar === 'Lunas' ? tr('Lunas', 'Paid') : (r.statusBayar === 'Belum Dibayar' || r.statusBayar === 'Belum Lunas' || !r.statusBayar ? tr('Belum Dibayar', 'Unpaid') : r.statusBayar),
      r.tanggalBayar || '-',
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Laporan_Supplier_${supplierInfo?.name ? supplierInfo.name.replace(/[^a-zA-Z0-9]/g, '_') : 'Supplier'}_${startDate}_sd_${endDate}.csv`);
    document.body.appendChild(link);
    link.click();
    addToast(tr('File CSV Laporan Supplier berhasil diunduh.', 'Supplier Report CSV file downloaded successfully.'), 'success');
  };

  return (
    <div className="w-full space-y-5 sm:space-y-6 pb-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-orange-500/15 text-[#F4511E] flex items-center justify-center font-bold shadow-xs">
            <HardHat className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className={`text-lg sm:text-xl font-bold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                {tr('Laporan Supplier', 'Supplier Report')}
              </h1>
              <Badge variant="warning" className="text-[10px] font-mono uppercase">
                {tr('Pengadaan & Kas Keluar', 'Procurement & Cash Out')}
              </Badge>
            </div>
            <p className="text-xs text-neutral-400 mt-0.5">
              {tr('Rekapitulasi Pembelian Material Tambang, Ritase Kirim, & Pembayaran Kas Keluar (BKK) Supplier', 'Recapitulation of Mining Material Purchases, Delivery Trips, & Supplier Cash Out (BKK) Payments')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <SubmenuSwitcher modulePath="/laporan" />
          <Button
            type="button"
            variant="outline"
            onClick={handleExportCsv}
            disabled={filteredRows.length === 0}
            className="text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
            <span>{tr('Ekspor CSV', 'Export CSV')}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handlePrint}
            className="text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-neutral-400" />
            <span>{tr('Cetak', 'Print')}</span>
          </Button>
        </div>
      </div>

      <Breadcrumbs className="mb-0" />

      {/* Filter Panel */}
      <ReportFilterCard
        title={tr('Parameter Filter Laporan Supplier', 'Supplier Report Filter Parameters')}
        onApply={handleApply}
        onReset={handleReset}
        loading={loading}
        applyDisabled={!isFormValid}
        applyLabel={tr('Terapkan Filter', 'Apply Filter')}
      >
        <div className="space-y-4">
          {/* Supplier Searchable Select */}
          <div>
            <SelectField
              icon={HardHat}
              label={tr('Pilih Supplier / Vendor', 'Select Supplier / Vendor')}
              value={selectedSupplierId}
              onChange={(val) => setSelectedSupplierId(val)}
              options={supplierOptions}
              searchable
              placeholder={tr('Cari nama supplier / vendor...', 'Search supplier / vendor name...')}
              required
              disabled={loading}
              helper={tr('Supplier wajib dipilih untuk menampilkan rincian laporan pengadaan', 'Supplier must be selected to display procurement report details')}
            />
          </div>

          {/* Date Range */}
          <div>
            <DateRangeFilter
              startDate={startDate}
              endDate={endDate}
              onStartDateChange={setStartDate}
              onEndDateChange={setEndDate}
              disabled={loading}
              error={isInvalidDateRange ? tr('Tanggal akhir tidak boleh lebih awal dari tanggal mulai.', 'End date cannot be earlier than start date.') : ''}
            />
          </div>
        </div>
      </ReportFilterCard>

      {/* Supplier Profile Info Bar (if supplier selected) */}
      {supplierInfo && (
        <div className={`p-4 rounded-2xl border flex flex-col md:flex-row md:items-center justify-between gap-4 ${isDark ? 'bg-[#16191D] border-[#22262A]' : 'bg-slate-50 border-slate-200'
          }`}>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-orange-500/10 text-[#FF7043] flex items-center justify-center font-bold">
              <Building2 className="w-4.5 h-4.5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {supplierInfo.name}
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-[#22262A] text-neutral-300">
                  {supplierInfo.idProgram || supplierInfo.id}
                </span>
                {supplierInfo.pkp ? (
                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                    PKP
                  </span>
                ) : (
                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-neutral-700 text-neutral-300">
                    NON-PKP
                  </span>
                )}
              </div>
              <p className="text-xs text-neutral-400 mt-0.5">
                {tr('Penerima:', 'Recipient:')} <strong className="text-neutral-300">{supplierInfo.penerima || '-'}</strong> • {tr('Telp:', 'Phone:')} {supplierInfo.telepon || '-'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs font-mono">
            <div className={`px-3 py-1.5 rounded-xl border flex items-center gap-2 ${isDark ? 'bg-[#111315] border-[#24282D]' : 'bg-white border-slate-200'
              }`}>
              <CreditCard className="w-3.5 h-3.5 text-neutral-400" />
              <span>{supplierInfo.bank || 'BCA'}: <strong className="text-[#FF7043]">{supplierInfo.noRekening || '-'}</strong></span>
            </div>
          </div>
        </div>
      )}

      {/* Search Bar & Table Card */}
      <div className={`rounded-2xl border overflow-hidden ${isDark ? 'bg-[#14171A] border-[#22262A]' : 'bg-white border-slate-200'
        }`}>
        <div className={`p-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${isDark ? 'border-[#22262A] bg-[#181B1E]' : 'border-slate-100 bg-slate-50/70'
          }`}>
          <div>
            <h3 className={`text-xs font-bold uppercase tracking-wider font-mono ${isDark ? 'text-neutral-200' : 'text-slate-800'
              }`}>
              {tr('Daftar Transaksi Pengadaan & Kas Keluar (BKK)', 'Procurement & Cash Out (BKK) Transactions')}
            </h3>
            <p className="text-[11px] text-neutral-400 mt-0.5">
              {tr(`Menampilkan ${filteredRows.length} dari ${transactions.length} transaksi pengadaan supplier`, `Showing ${filteredRows.length} of ${transactions.length} supplier procurement transactions`)}
            </p>
          </div>

          <SearchBar
            containerClassName="w-full sm:w-72"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onClear={() => setSearchQuery('')}
            placeholder={tr('Cari No. BKK, Material, Rekening...', 'Search BKK No., Material, Account...')}
            size="sm"
          />
        </div>

        {/* Table Content */}
        {filteredRows.length === 0 ? (
          <div className="p-6">
            <ReportEmptyState
              title={tr('Tidak ada data transaksi untuk supplier dan rentang tanggal yang dipilih', 'No transaction data for the selected supplier and date range')}
              message={tr(`Tidak ditemukan catatan transaksi kas keluar (BKK) untuk ${supplierInfo?.name || 'supplier'} pada rentang ${startDate} s/d ${endDate}.`, `No cash out (BKK) transaction records found for ${supplierInfo?.name || 'supplier'} in the range ${startDate} to ${endDate}.`)}
              onReset={handleReset}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className={`border-b text-[10px] font-mono uppercase tracking-wider ${isDark ? 'border-[#22262A] bg-[#16191D] text-neutral-400' : 'border-slate-200 bg-slate-50 text-slate-600'
                  }`}>
                  <th className="py-3 px-3 w-10 text-center">No</th>
                  <th className="py-3 px-3">{tr('Tanggal', 'Date')}</th>
                  <th className="py-3 px-3">{tr('No. BKK / Transaksi', 'BKK / Transaction No.')}</th>
                  <th className="py-3 px-3">Material</th>
                  <th className="py-3 px-3 text-center">{tr('Ritase', 'Trips')}</th>
                  <th className="py-3 px-3 text-right">Volume (m³)</th>
                  <th className="py-3 px-3 text-right">{tr('Harga Satuan (Rp)', 'Unit Price (Rp)')}</th>
                  <th className="py-3 px-3 text-right">{tr('Total Pembayaran (Rp)', 'Total Payment (Rp)')}</th>
                  <th className="py-3 px-3">{tr('Rekening Tujuan / Bank', 'Destination Account / Bank')}</th>
                  <th className="py-3 px-3 text-center">{tr('Status Bayar', 'Payment Status')}</th>
                  <th className="py-3 px-3">{tr('Tanggal Bayar', 'Payment Date')}</th>
                </tr>
              </thead>
              <tbody className={`divide-y font-mono ${isDark ? 'divide-[#202428] text-neutral-200' : 'divide-slate-100 text-slate-700'
                }`}>
                {filteredRows.map((row, idx) => (
                  <tr
                    key={row.id || idx}
                    className={`transition-colors ${isDark ? 'hover:bg-[#1A1D21]' : 'hover:bg-slate-50'
                      }`}
                  >
                    <td className="py-3 px-3 text-center text-neutral-400 text-[11px] font-mono">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      {row.tanggal}
                    </td>
                    <td className="py-3 px-3 font-semibold text-[#FF7043] whitespace-nowrap">
                      {row.kodeTransaksi || row.id}
                    </td>
                    <td className="py-3 px-3 font-sans max-w-[180px] truncate" title={row.material}>
                      {row.material || tr('Material Tambang', 'Mining Material')}
                    </td>
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-md bg-neutral-800 text-neutral-300 font-bold text-[10px]">
                        {row.ritaseCount || 1} {tr('Rit', 'Trips')}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-semibold whitespace-nowrap">
                      {formatVolume(row.kubikasi || row.volume || 0)}
                    </td>
                    <td className="py-3 px-3 text-right text-neutral-400 whitespace-nowrap">
                      {formatCurrency(row.hargaSatuan || 0)}
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-[#FF7043] whitespace-nowrap">
                      {formatCurrency(row.amount || 0)}
                    </td>
                    <td className="py-3 px-3 text-[11px] text-neutral-300 whitespace-nowrap font-sans">
                      {row.rekeningTujuan || supplierInfo?.noRekening || '-'}
                    </td>
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${row.statusBayar === 'Lunas'
                        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                        }`}>
                        {row.statusBayar === 'Lunas' ? tr('Lunas', 'Paid') : (row.statusBayar === 'Belum Dibayar' || row.statusBayar === 'Belum Lunas' || !row.statusBayar ? tr('Belum Dibayar', 'Unpaid') : row.statusBayar)}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-[11px] text-neutral-400 whitespace-nowrap">
                      {row.tanggalBayar || '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
              {/* Summary Total Footer Row */}
              <tfoot>
                <tr className={`border-t-2 font-mono font-bold ${isDark ? 'border-[#2E3339] bg-[#181B1E] text-white' : 'border-slate-300 bg-slate-100 text-slate-900'
                  }`}>
                  <td colSpan={4} className="py-3 px-3 text-right uppercase tracking-wider text-[11px]">
                    {tr(`Total (${filteredRows.length} Transaksi):`, `Total (${filteredRows.length} Transactions):`)}
                  </td>
                  <td className="py-3 px-3 text-center text-xs">
                    {totalRitase} {tr('Rit', 'Trips')}
                  </td>
                  <td className="py-3 px-3 text-right text-xs">
                    {formatVolume(totalVolume)}
                  </td>
                  <td className="py-3 px-3 text-center">-</td>
                  <td className="py-3 px-3 text-right text-xs text-[#FF7043]">
                    {formatCurrency(totalAmount)}
                  </td>
                  <td colSpan={3} className="py-3 px-3 text-right text-[10px] text-neutral-400 font-sans">
                    {tr('Lunas:', 'Paid:')} <span className="text-emerald-400 font-bold">{formatCurrency(totalLunas)}</span> | {tr('Belum:', 'Unpaid:')} <span className="text-amber-400 font-bold">{formatCurrency(sisaBelumDibayar)}</span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
