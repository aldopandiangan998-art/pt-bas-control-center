import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  TrendingUp,
  CheckCircle2,
  Clock,
  MoreHorizontal,
  ChevronRight,
  SlidersHorizontal,
  FileCheck2,
  Layers,
  Sparkles,
  Users2,
  Building,
  Truck,
  RotateCcw,
  ClipboardList,
  PackageCheck,
  BookOpen,
  FileText,
  Receipt,
} from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { formatCurrency, formatVolume } from '../../utils/formatters';
import { Card, Badge } from '../../components/ui';
import JenisLaporanPajakModal from '../../components/laporan/JenisLaporanPajakModal';
import {
  ReceivedOrderIcon,
  GoodIssueIcon,
  JurnalGoodIssueIcon,
  CashOutIcon,
  InvoiceIcon,
  LaporanPajakIcon,
  LaporanAllInOneIcon,
  LaporanSupplierIcon,
  DataPenggunaIcon,
  DataMaterialIcon,
  DataSupplierIcon,
  DataCustomerIcon,
  DataArmadaIcon,
  DataBankIcon,
  DataRekeningBankIcon,
  DataMataUangIcon,
} from '../../components/common/AppIcons';

export default function DashboardPage() {
  const navigate = useNavigate();
  const { isDark, language } = useApp();
  const tr = (id, en) => (language === 'en' ? en : id);
  const { preOrders, suratJalanList, bkkList } = useData();
  const { isSuperAdmin } = useAuth();

  // State dialog modal Jenis Laporan Pajak (PPN & PPh 23)
  const [taxModalOpen, setTaxModalOpen] = useState(false);

  // Role-based view: automatically follows logged-in user role (superadmin vs admin)
  const isExecView = Boolean(isSuperAdmin);

  // Time range filter for Activity chart
  const [timeRange, setTimeRange] = useState('8 Hari Terakhir');

  // Chart hover interaction
  const [hoveredPoint, setHoveredPoint] = useState(null);

  // Core Metrics
  const totalVolumeDelivered = suratJalanList.reduce((sum, sj) => sum + sj.volumeAkhir, 0);
  const totalHutang = bkkList
    .filter((b) => b.statusBayar === 'Belum Dibayar')
    .reduce((sum, b) => sum + b.amount, 0);
  const activePreOrders = preOrders.filter((po) => po.status === 'APPROVED');
  const pendingPreOrders = preOrders.filter((po) => po.status === 'MENUNGGU_APPROVAL');

  // Operational Modules (Fitur Laporan hanya untuk Super Admin)
  const operationalModules = [
    { title: tr('Pesanan Masuk', 'Received Order'), path: '/pre-orders', icon: ReceivedOrderIcon },
    { title: tr('Surat Jalan', 'Good Issue'), path: '/surat-jalan', icon: GoodIssueIcon },
    { title: tr('Jurnal Surat Jalan', 'GI Journal'), path: '/rekapan', icon: JurnalGoodIssueIcon },
    { title: tr('Bukti Kas Keluar', 'Cash Out'), path: '/bkk', icon: CashOutIcon },
    { title: tr('Faktur', 'Invoice'), path: '/invoices', icon: InvoiceIcon },
    ...(isSuperAdmin
      ? [
        { title: tr('Laporan Pajak', 'Tax Report'), path: '/laporan', icon: LaporanPajakIcon },
        { title: tr('Laporan Terpadu', 'All-in-One Report'), path: '/laporan', icon: LaporanAllInOneIcon },
        { title: tr('Laporan Pemasok', 'Supplier Report'), path: '/laporan', icon: LaporanSupplierIcon },
      ]
      : []),
  ];

  // 8 Master Data Modules
  const masterData = [
    { title: tr('Data Pengguna', 'User Data'), tab: 'pengguna', icon: DataPenggunaIcon },
    { title: tr('Data Material', 'Material Data'), tab: 'material', icon: DataMaterialIcon },
    { title: tr('Data Pemasok', 'Supplier Data'), tab: 'supplier', icon: DataSupplierIcon },
    { title: tr('Data Pelanggan', 'Customer Data'), tab: 'customer', icon: DataCustomerIcon },
    { title: tr('Data Armada', 'Fleet Data'), tab: 'armada', icon: DataArmadaIcon },
    { title: tr('Data Bank', 'Bank Data'), tab: 'bank', icon: DataBankIcon },
    { title: tr('Data Rekening Bank', 'Bank Account Data'), tab: 'rekening', icon: DataRekeningBankIcon },
    { title: tr('Data Mata Uang', 'Currency Data'), tab: 'mata-uang', icon: DataMataUangIcon },
  ];

  // 1. Chart Series Points (8 Days corresponding to the reference image)
  const chartDays = ['05 Nov', '06 Nov', '07 Nov', '08 Nov', '09 Nov', '10 Nov', '11 Nov', '12 Nov'];
  const activityData = isExecView
    ? [
      { day: '05 Nov', created: 18.5, approved: 12.0 }, // Juta IDR
      { day: '06 Nov', created: 48.0, approved: 42.5 }, // Peak matching screenshot
      { day: '07 Nov', created: 8.5, approved: 15.0 },
      { day: '08 Nov', created: 0.0, approved: 0.0 },
      { day: '09 Nov', created: 0.0, approved: 0.0 },
      { day: '10 Nov', created: 0.0, approved: 0.0 },
      { day: '11 Nov', created: 0.0, approved: 0.0 },
      { day: '12 Nov', created: 0.0, approved: 0.0 },
    ]
    : [
      { day: '05 Nov', created: 1.0, approved: 1.0 }, // Ritase armada
      { day: '06 Nov', created: 5.0, approved: 4.0 }, // Peak matching screenshot
      { day: '07 Nov', created: 0.3, approved: 1.0 },
      { day: '08 Nov', created: 0.0, approved: 0.0 },
      { day: '09 Nov', created: 0.0, approved: 0.0 },
      { day: '10 Nov', created: 0.0, approved: 0.0 },
      { day: '11 Nov', created: 0.0, approved: 0.0 },
      { day: '12 Nov', created: 0.0, approved: 0.0 },
    ];

  // 2. Donut Breakdown Categories matching PT BAS Logistics & Mining Domain
  const materialAndCustomerTypes = isExecView
    ? [
      { label: 'PT Chiyoda International (Smelter Freeport)', percent: '26.7%', count: tr('8 faktur', '8 invoices'), color: '#F4511E' },
      { label: tr('PT Waskita Beton Precast (Tol KLBM)', 'PT Waskita Beton Precast (KLBM Toll)'), percent: '16.7%', count: tr('5 faktur', '5 invoices'), color: '#FB8C00' },
      { label: 'PT Semen Indonesia Logistik (Tuban Hub)', percent: '16.7%', count: tr('5 faktur', '5 invoices'), color: '#F59E0B' },
      { label: 'PT Varia Usaha Fabrikasi Gresik', percent: '10%', count: tr('3 faktur', '3 invoices'), color: '#FCD34D' },
      { label: tr('Rekanan Kontraktor Tambang Lainnya', 'Other Mining Contractor Partners'), percent: '30%', count: tr('9 faktur', '9 invoices'), color: '#374151' },
    ]
    : [
      { label: tr('Batu Split 1-2 (Cor & Konstruksi Beton)', 'Split Stone 1-2 (Concrete & Construction)'), percent: '26.7%', count: tr('8 rit', '8 trips'), color: '#F4511E' },
      { label: tr('Abu Batu Super (Batching Plant & Aspal)', 'Super Stone Dust (Batching Plant & Asphalt)'), percent: '16.7%', count: tr('5 rit', '5 trips'), color: '#FB8C00' },
      { label: tr('Sirtu Urugan Pilihan (Proyek Smelter)', 'Selected Gravel Fill (Smelter Project)'), percent: '16.7%', count: tr('5 rit', '5 trips'), color: '#F59E0B' },
      { label: tr('Base Course A / Makadam Lapis Pondasi', 'Base Course A / Macadam Subbase'), percent: '10%', count: tr('3 rit', '3 trips'), color: '#FCD34D' },
      { label: tr('Batu Belah Pondasi & Urugan Biasa', 'Foundation Rubble & Regular Fill'), percent: '30%', count: tr('9 rit', '9 trips'), color: '#374151' },
    ];

  // 3. Compliance and Efficiency stats
  const complianceScore = isExecView ? '86.4%' : '46.7%';
  const complianceArcOffset = isExecView ? 162.8 : 88.0; // strokeDasharray for semi-circle
  const complianceText = isExecView
    ? tr(
      'Sebanyak 26 dari 30 transaksi BKK kas keluar sopir & PO telah disetujui direksi secara tertib keuangan.',
      '26 out of 30 driver BKK cash-out & PO transactions have been approved by directors in financial compliance.'
    )
    : tr(
      'Sebanyak 14 dari 30 ritase armada dump truck telah tervalidasi timbangan Gresik & terbit BKK sesuai SOP.',
      '14 out of 30 dump truck trips have been validated by Gresik weighbridge & issued BKK per SOP.'
    );
  const statUserCount = isExecView ? tr('84 Transaksi', '84 Transactions') : tr('60 Armada', '60 Fleets');
  const statActiveUnits = isExecView ? tr('31 Rekanan', '31 Partners') : tr('23 Rute', '23 Routes');

  // 4. Most active units (Top 4) with PT BAS Projects & Contractors
  const activeUnits = isExecView
    ? [
      { name: 'PT Chiyoda International (Smelter Freeport)', count: tr('Rp 42.5 Jt', 'IDR 42.5M'), percent: '16.7%', barWidth: '16.7%', color: 'bg-[#F4511E]' },
      { name: tr('PT Waskita Beton Precast (Tol KLBM)', 'PT Waskita Beton Precast (KLBM Toll)'), count: tr('Rp 38.0 Jt', 'IDR 38.0M'), percent: '16.7%', barWidth: '16.7%', color: 'bg-[#F4511E]' },
      { name: 'PT Semen Indonesia (Tuban Hub)', count: tr('Rp 24.5 Jt', 'IDR 24.5M'), percent: '10%', barWidth: '10%', color: 'bg-[#FB8C00]' },
      { name: 'PT Maspion Industrial Estate Manyar', count: tr('Rp 8.2 Jt', 'IDR 8.2M'), percent: '3.3%', barWidth: '3.3%', color: 'bg-[#F59E0B]' },
    ]
    : [
      { name: tr('Proyek Smelter Freeport Manyar (Split 1-2)', 'Freeport Manyar Smelter Project (Split 1-2)'), count: tr('5 rit', '5 trips'), percent: '16.7%', barWidth: '16.7%', color: 'bg-[#F4511E]' },
      { name: tr('Proyek Tol KLBM Ruas Bunder (Sirtu Urug)', 'KLBM Toll Bunder Section Project (Gravel Fill)'), count: tr('5 rit', '5 trips'), percent: '16.7%', barWidth: '16.7%', color: 'bg-[#F4511E]' },
      { name: tr('Batching Plant Semen Indonesia Tuban (Abu Batu)', 'Semen Indonesia Tuban Batching Plant (Stone Dust)'), count: tr('3 rit', '3 trips'), percent: '10%', barWidth: '10%', color: 'bg-[#FB8C00]' },
      { name: tr('Dermaga Pelabuhan Maspion Manyar (Base Course)', 'Maspion Port Jetty Manyar (Base Course)'), count: tr('1 rit', '1 trip'), percent: '3.3%', barWidth: '3.3%', color: 'bg-[#F59E0B]' },
    ];

  return (
    <div className="space-y-4 sm:space-y-5 p-3 sm:p-4 lg:p-0">
      {/* 4 SIGNATURE DASHBOARD WIDGETS WITH PT BAS OPERATIONAL CONTEXT */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* ==================================================================== */}
        {/* WIDGET 1: Analisis Ritase / Arus Kas                                 */}
        {/* ==================================================================== */}
        <div className={`lg:col-span-7 border rounded-3xl p-5 sm:p-6 flex flex-col justify-between transition-colors ${isDark ? 'bg-[#16181B] border-[#22262A] shadow-md shadow-black/25' : 'bg-white border-slate-200/50 shadow-[0_6px_24px_-6px_rgba(15,23,42,0.06)]'}`}>
          {/* Card Header with Top Right Orange Pill Button */}
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <h2 className={`text-base sm:text-lg font-bold tracking-tight leading-snug ${isDark ? 'text-white' : 'text-slate-900'}`}>
                {isExecView
                  ? tr('Analisis Arus Kas & Otorisasi Transaksi', 'Cash Flow Analysis & Transaction Authorization')
                  : tr('Analisis Ritase & Pengiriman Armada', 'Fleet Dispatch & Volume Analysis')}
              </h2>
              <p className="text-xs text-neutral-400 mt-0.5">
                {isExecView
                  ? tr('Perbandingan nilai Faktur tagihan (Piutang) vs realisasi pencairan BKK kas keluar disetujui.', 'Comparison of invoice receivables vs approved BKK cash disbursement.')
                  : tr('Perbandingan Surat Jalan diterbitkan vs ritase armada tervalidasi timbangan Gresik.', 'Comparison of Delivery Orders (GI) issued vs fleet trips validated at Gresik scale.')}
              </p>
            </div>

            {/* Primary Orange Pill Button */}
            <button
              type="button"
              onClick={() => setTimeRange(timeRange === '8 Hari Terakhir' ? '30 Hari' : '8 Hari Terakhir')}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-full bg-[#F4511E] hover:bg-[#D84315] text-white transition-colors shrink-0 shadow-xs cursor-pointer"
            >
              {timeRange === '8 Hari Terakhir' ? (language === 'en' ? 'Last 8 Days' : '8 Hari Terakhir') : (language === 'en' ? '30 Days' : '30 Hari')}
            </button>
          </div>

          {/* SVG Smooth Curved Spline Area Chart */}
          <div className="relative w-full h-52 sm:h-56 mt-2 select-none">
            <svg
              className="w-full h-full overflow-visible"
              viewBox="0 0 540 200"
              preserveAspectRatio="none"
            >
              <defs>
                {/* Primary Orange Gradient Area Fill */}
                <linearGradient id="areaGradientOrange" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#F4511E" stopOpacity="0.45" />
                  <stop offset="60%" stopColor="#F4511E" stopOpacity="0.15" />
                  <stop offset="100%" stopColor="#F4511E" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {/* Horizontal Gridlines and Y-axis scale */}
              {[
                { y: 20, label: isExecView ? tr('50Jt', '50M') : tr('5 rit', '5 trips') },
                { y: 52, label: isExecView ? tr('40Jt', '40M') : tr('4 rit', '4 trips') },
                { y: 84, label: isExecView ? tr('30Jt', '30M') : tr('3 rit', '3 trips') },
                { y: 116, label: isExecView ? tr('20Jt', '20M') : tr('2 rit', '2 trips') },
                { y: 148, label: isExecView ? tr('10Jt', '10M') : tr('1 rit', '1 trip') },
                { y: 180, label: isExecView ? '0' : '0' },
              ].map((grid, idx) => (
                <g key={idx}>
                  <text
                    x="22"
                    y={grid.y + 3}
                    fill="#64748B"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                    textAnchor="end"
                  >
                    {grid.label}
                  </text>
                  <line
                    x1="28"
                    y1={grid.y}
                    x2="530"
                    y2={grid.y}
                    stroke={isDark ? '#22262A' : '#E2E8F0'}
                    strokeWidth="1"
                    strokeDasharray={idx === 5 ? 'none' : '3 3'}
                  />
                </g>
              ))}

              {/* Area under the Solid Curve */}
              <path
                d="M 35 148 C 65 140, 75 20, 100 20 C 125 20, 140 145, 170 148 C 200 151, 215 180, 240 180 L 530 180 L 530 180 L 35 180 Z"
                fill="url(#areaGradientOrange)"
              />

              {/* Solid Line (Surat Jalan Dibuat / Tagihan - Primary Orange) */}
              <path
                d="M 35 148 C 65 140, 75 20, 100 20 C 125 20, 140 145, 170 148 C 200 151, 215 180, 240 180 L 530 180"
                fill="none"
                stroke="#F4511E"
                strokeWidth="2.5"
                strokeLinecap="round"
              />

              {/* Dashed Line (Ritase Tervalidasi / BKK Disetujui - Amber Gold) */}
              <path
                d="M 35 148 C 65 140, 75 52, 100 52 C 125 52, 145 130, 170 148 C 190 162, 215 165, 235 174 C 250 180, 260 180, 280 180 L 530 180"
                fill="none"
                stroke="#F59E0B"
                strokeWidth="2"
                strokeDasharray="4 4"
                strokeLinecap="round"
              />

              {/* Interactive Anchor Points */}
              {chartDays.map((d, i) => {
                const xCoord = 35 + i * 70;
                const isHovered = hoveredPoint === i;
                return (
                  <g
                    key={d}
                    onMouseEnter={() => setHoveredPoint(i)}
                    onMouseLeave={() => setHoveredPoint(null)}
                    className="cursor-pointer"
                  >
                    {/* Hover vertical guideline */}
                    {isHovered && (
                      <line
                        x1={xCoord}
                        y1="20"
                        x2={xCoord}
                        y2="180"
                        stroke="#FF7043"
                        strokeWidth="1"
                        strokeDasharray="2 2"
                      />
                    )}
                    {/* X-axis label */}
                    <text
                      x={xCoord}
                      y="196"
                      fill={isHovered ? '#FF7043' : '#64748B'}
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                      textAnchor="middle"
                      fontWeight={isHovered ? 'bold' : 'normal'}
                    >
                      {d}
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* Hover Tooltip Overlay */}
            {hoveredPoint !== null && (
              <div
                className="absolute z-10 bg-[#0E1012] border border-[#FF7043]/60 text-white text-[11px] p-2 rounded shadow-xl pointer-events-none transform -translate-x-1/2 -translate-y-full"
                style={{
                  left: `${(hoveredPoint / (chartDays.length - 1)) * 90 + 5}%`,
                  top: '30%',
                }}
              >
                <div className="font-mono font-bold text-neutral-300 border-b border-[#22262A] pb-1 mb-1">
                  {activityData[hoveredPoint].day}
                </div>
                <div className="flex items-center gap-1.5 text-[#F4511E] font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#F4511E]" />
                  <span>
                    {isExecView
                      ? (language === 'en' ? 'Invoice Issued' : 'Tagihan Diterbitkan')
                      : (language === 'en' ? 'Delivery Order Issued' : 'Surat Jalan Dibuat')}:{' '}
                    {activityData[hoveredPoint].created} {isExecView ? (language === 'en' ? 'M' : 'Jt') : (language === 'en' ? 'trips' : 'rit')}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[#F59E0B] font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B]" />
                  <span>
                    {isExecView
                      ? (language === 'en' ? 'Cash Out Approved' : 'Kas Keluar Disetujui')
                      : (language === 'en' ? 'Validated Trips' : 'Ritase Tervalidasi')}:{' '}
                    {activityData[hoveredPoint].approved} {isExecView ? (language === 'en' ? 'M' : 'Jt') : (language === 'en' ? 'trips' : 'rit')}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Legend matching PT BAS Domain */}
          <div className="flex items-center justify-center gap-6 pt-3 border-t border-[#22262A]/80 text-xs font-medium">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#F4511E]" />
              <span className="text-neutral-300">
                {isExecView
                  ? tr('Faktur Diterbitkan (Piutang)', 'Invoice Issued (Receivables)')
                  : tr('Surat Jalan Diterbitkan', 'Delivery Order Issued (GI)')}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B]" />
              <span className="text-neutral-300">
                {isExecView
                  ? (language === 'en' ? 'BKK Approved (Cash Out)' : 'BKK Disetujui (Kas Keluar)')
                  : (language === 'en' ? 'Completed & Validated Trips' : 'Ritase Selesai & Tervalidasi')}
              </span>
            </div>
          </div>
        </div>

        {/* ==================================================================== */}
        {/* WIDGET 2: Distribusi Material Tambang / Kontrak Customer             */}
        {/* ==================================================================== */}
        <div className={`lg:col-span-5 border rounded-3xl p-5 sm:p-6 flex flex-col justify-between transition-colors ${isDark ? 'bg-[#16181B] border-[#22262A] shadow-md shadow-black/25' : 'bg-white border-slate-200/50 shadow-[0_6px_24px_-6px_rgba(15,23,42,0.06)]'}`}>
          {/* Header with Link to Master Data */}
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <h2 className={`text-base sm:text-lg font-bold tracking-tight leading-snug ${isDark ? 'text-white' : 'text-slate-900'}`}>
                {isExecView
                  ? (language === 'en' ? 'Contract Composition & Receivables' : 'Komposisi Kontrak & Piutang')
                  : (language === 'en' ? 'Mining Material Distribution' : 'Distribusi Material Tambang')}
              </h2>
              <p className="text-xs text-neutral-400 mt-0.5">
                {isExecView
                  ? tr('Distribusi nilai piutang per pelanggan proyek utama PT BAS', 'Distribution of receivables by PT BAS key project customers')
                  : tr('Komposisi pengiriman material tambang Gresik Hub', 'Mining material shipment composition at Gresik Hub')}
              </p>
            </div>

            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => navigate(isExecView ? '/master-data?tab=customer' : '/master-data?tab=material')}
                className="text-xs font-medium text-[#FF7043] hover:text-[#FFA726] flex items-center gap-1 transition-colors cursor-pointer shrink-0"
              >
                <span>{isExecView ? tr('Kelola Pelanggan', 'Manage Customers') : tr('Kelola Material', 'Manage Materials')}</span>
                <span className="text-sm">→</span>
              </button>
            )}
          </div>

          {/* Donut Chart with Centered Total */}
          <div className="flex justify-center items-center py-2">
            <div className="relative w-36 h-36 flex items-center justify-center">
              <svg className="w-full h-full -rotate-90 transform" viewBox="0 0 160 160">
                {/* Background Track Circle */}
                <circle
                  cx="80"
                  cy="80"
                  r="56"
                  fill="none"
                  stroke={isDark ? '#22262A' : '#E2E8F0'}
                  strokeWidth="20"
                />

                {/* Slice 1: 26.7% (94 / 351.6) - Primary Orange #F4511E */}
                <circle
                  cx="80"
                  cy="80"
                  r="56"
                  fill="none"
                  stroke="#F4511E"
                  strokeWidth="20"
                  strokeDasharray="94 257.6"
                  strokeDashoffset="0"
                />

                {/* Slice 2: 16.7% (58.7 / 351.6) - Flame Orange #FB8C00 */}
                <circle
                  cx="80"
                  cy="80"
                  r="56"
                  fill="none"
                  stroke="#FB8C00"
                  strokeWidth="20"
                  strokeDasharray="58.7 292.9"
                  strokeDashoffset="-94"
                />

                {/* Slice 3: 16.7% (58.7 / 351.6) - Amber Gold #F59E0B */}
                <circle
                  cx="80"
                  cy="80"
                  r="56"
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth="20"
                  strokeDasharray="58.7 292.9"
                  strokeDashoffset="-152.7"
                />

                {/* Slice 4: 10.0% (35.2 / 351.6) - Warm Gold #FCD34D */}
                <circle
                  cx="80"
                  cy="80"
                  r="56"
                  fill="none"
                  stroke="#FCD34D"
                  strokeWidth="20"
                  strokeDasharray="35.2 316.4"
                  strokeDashoffset="-211.4"
                />

                {/* Slice 5: 30.0% (105.5 / 351.6) - Dark Charcoal / Slate */}
                <circle
                  cx="80"
                  cy="80"
                  r="56"
                  fill="none"
                  stroke={isDark ? '#374151' : '#94A3B8'}
                  strokeWidth="20"
                  strokeDasharray="105.5 246.1"
                  strokeDashoffset="-246.6"
                />
              </svg>

              {/* Center Total Count Label */}
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                <span className="text-[11px] text-neutral-400 font-medium">
                  {isExecView ? (language === 'en' ? 'Total Invoices' : 'Total Faktur') : (language === 'en' ? 'Total Trips' : 'Total Rit')}
                </span>
                <span className={`text-2xl font-bold font-mono leading-none mt-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>30</span>
              </div>
            </div>
          </div>

          {/* Breakdown List matching PT BAS Material & Contract Types */}
          <div className="space-y-2 mt-2 pt-2 border-t border-[#22262A]/60 text-xs">
            {materialAndCustomerTypes.map((item, idx) => (
              <div key={idx} className="flex items-center justify-between text-neutral-300">
                <div className="flex items-center gap-2 truncate pr-2">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="truncate text-neutral-200">{item.label}</span>
                </div>
                <div className="flex items-center gap-2 font-mono text-[11px] text-neutral-400 shrink-0">
                  <span className="text-neutral-400">{item.percent}</span>
                  <span className="font-semibold text-neutral-200">{item.count}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

      </div>

      {/* ==================================================================== */}
      {/* SUPERADMIN FEATURE CARDS — Di antara 2 baris grafik                  */}
      {/* ==================================================================== */}
      {isExecView && (
        <div className="pt-1">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-neutral-300">
                {language === 'en' ? 'Core Operational Features' : 'Fitur Utama Operasional'}
              </h3>
              <p className="text-[11px] text-neutral-500 mt-0.5">
                {language === 'en' ? 'Direct access to PT BAS core workflows' : 'Akses langsung ke alur kerja inti PT BAS'}
              </p>
            </div>
            <span className="px-2.5 py-0.5 text-[10px] font-mono rounded-full bg-[#F4511E]/10 text-[#F4511E] border border-[#F4511E]/30 uppercase tracking-wider">
              Super Admin
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
            {/* Card 1: Received Order */}
            <button
              type="button"
              onClick={() => navigate('/pre-orders')}
              className={`group border hover:border-[#F4511E]/50 rounded-2xl p-4 text-left transition-all duration-200 cursor-pointer ${isDark ? 'bg-[#16181B] hover:bg-[#1D2125] border-[#22262A] shadow-sm' : 'bg-white hover:bg-orange-50/40 border-slate-200/50 shadow-[0_4px_18px_-4px_rgba(15,23,42,0.05)]'}`}
            >
              <div className="flex items-start justify-between mb-3">
                <div className="w-10 h-10 rounded-2xl bg-[#F4511E]/10 border border-[#F4511E]/20 flex items-center justify-center group-hover:bg-[#F4511E]/20 transition-colors">
                  <ClipboardList className="w-5 h-5 text-[#F4511E]" />
                </div>
                <ChevronRight className="w-4 h-4 text-neutral-500 group-hover:text-[#F4511E] transition-colors mt-1" />
              </div>
              <div className={`text-sm font-bold leading-tight mb-1 ${isDark ? 'text-white' : 'text-slate-900'}`}>{tr('Pesanan Masuk', 'Received Order')}</div>
              <div className="text-[11px] text-neutral-400 leading-snug mb-3">
                {tr('Kelola pesanan masuk & persetujuan PO dari pelanggan', 'Manage incoming orders & customer PO approvals')}
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-[#22262A]">
                <span className="text-[10px] font-mono text-neutral-500 uppercase tracking-wide">
                  {tr('PO Aktif / Menunggu', 'Active / Pending PO')}
                </span>
                <div className="flex items-center gap-1.5 font-mono text-xs">
                  <span className="font-bold text-[#F4511E]">{activePreOrders.length}</span>
                  {pendingPreOrders.length > 0 && (
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30 font-semibold">
                      +{pendingPreOrders.length} {tr('menunggu', 'pending')}
                    </span>
                  )}
                </div>
              </div>
            </button>

            {/* Card 2: Good Issue */}
            <button
              type="button"
              onClick={() => navigate('/surat-jalan')}
              className={`group border hover:border-[#FB8C00]/50 rounded-2xl p-4 text-left transition-all duration-200 cursor-pointer ${isDark ? 'bg-[#16181B] hover:bg-[#1D2125] border-[#22262A] shadow-sm' : 'bg-white hover:bg-amber-50/40 border-slate-200/50 shadow-[0_4px_18px_-4px_rgba(15,23,42,0.05)]'}`}
            >
              <div className="flex items-start justify-between mb-3">
                <div className="w-10 h-10 rounded-2xl bg-[#FB8C00]/10 border border-[#FB8C00]/20 flex items-center justify-center group-hover:bg-[#FB8C00]/20 transition-colors">
                  <PackageCheck className="w-5 h-5 text-[#FB8C00]" />
                </div>
                <ChevronRight className="w-4 h-4 text-neutral-500 group-hover:text-[#FB8C00] transition-colors mt-1" />
              </div>
              <div className={`text-sm font-bold leading-tight mb-1 ${isDark ? 'text-white' : 'text-slate-900'}`}>{tr('Surat Jalan', 'Good Issue')}</div>
              <div className="text-[11px] text-neutral-400 leading-snug mb-3">
                {tr('Penerbitan surat jalan & pemantauan pengiriman armada', 'Issue delivery orders & monitor fleet dispatch')}
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-[#22262A]">
                <span className="text-[10px] font-mono text-neutral-500 uppercase tracking-wide">{tr('Total Surat Jalan', 'Total GI')}</span>
                <span className="text-sm font-bold font-mono text-[#FB8C00]">{suratJalanList.length}</span>
              </div>
            </button>

            {/* Card 3: Jurnal Good Issue / Cash Out */}
            <button
              type="button"
              onClick={() => navigate('/bkk')}
              className={`group border hover:border-[#F59E0B]/50 rounded-2xl p-4 text-left transition-all duration-200 cursor-pointer ${isDark ? 'bg-[#16181B] hover:bg-[#1D2125] border-[#22262A] shadow-sm' : 'bg-white hover:bg-amber-50/40 border-slate-200/50 shadow-[0_4px_18px_-4px_rgba(15,23,42,0.05)]'}`}
            >
              <div className="flex items-start justify-between mb-3">
                <div className="w-10 h-10 rounded-2xl bg-[#F59E0B]/10 border border-[#F59E0B]/20 flex items-center justify-center group-hover:bg-[#F59E0B]/20 transition-colors">
                  <BookOpen className="w-5 h-5 text-[#F59E0B]" />
                </div>
                <ChevronRight className="w-4 h-4 text-neutral-500 group-hover:text-[#F59E0B] transition-colors mt-1" />
              </div>
              <div className={`text-sm font-bold leading-tight mb-1 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                {tr('Jurnal Kas Keluar', 'GI Journal Cash Out')}
              </div>
              <div className="text-[11px] text-neutral-400 leading-snug mb-3">
                {tr('Pencatatan & otorisasi kas keluar BKK operasional', 'Recording & authorization of BKK operational cash out')}
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-[#22262A]">
                <span className="text-[10px] font-mono text-neutral-500 uppercase tracking-wide">
                  {tr('Belum Bayar', 'Unpaid')}
                </span>
                <span className="text-sm font-bold font-mono text-[#F59E0B]">
                  {bkkList.filter((b) => b.statusBayar === 'Belum Dibayar').length}
                </span>
              </div>
            </button>

            {/* Card 4: Invoice */}
            <button
              type="button"
              onClick={() => navigate('/invoices')}
              className={`group border hover:border-emerald-500/50 rounded-2xl p-4 text-left transition-all duration-200 cursor-pointer ${isDark ? 'bg-[#16181B] hover:bg-[#1D2125] border-[#22262A] shadow-sm' : 'bg-white hover:bg-emerald-50/40 border-slate-200/50 shadow-[0_4px_18px_-4px_rgba(15,23,42,0.05)]'}`}
            >
              <div className="flex items-start justify-between mb-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center group-hover:bg-emerald-500/20 transition-colors">
                  <Receipt className="w-5 h-5 text-emerald-400" />
                </div>
                <ChevronRight className="w-4 h-4 text-neutral-500 group-hover:text-emerald-400 transition-colors mt-1" />
              </div>
              <div className={`text-sm font-bold leading-tight mb-1 ${isDark ? 'text-white' : 'text-slate-900'}`}>{tr('Faktur', 'Invoice')}</div>
              <div className="text-[11px] text-neutral-400 leading-snug mb-3">
                {tr('Penerbitan faktur & pemantauan piutang pelanggan', 'Invoice issuance & monitoring of customer receivables')}
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-[#22262A]">
                <span className="text-[10px] font-mono text-neutral-500 uppercase tracking-wide">
                  {tr('Total Tagihan', 'Total Invoices')}
                </span>
                <span className="text-sm font-bold font-mono text-emerald-400">{suratJalanList.length}</span>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* 4 SIGNATURE DASHBOARD WIDGETS — Baris Grafik ke-2 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">

        {/* ==================================================================== */}
        {/* WIDGET 3: Tingkat Kepatuhan SOP Timbangan / Otorisasi Finansial       */}
        {/* ==================================================================== */}
        <div className={`lg:col-span-7 border rounded-3xl p-5 sm:p-6 flex flex-col justify-between transition-colors ${isDark ? 'bg-[#16181B] border-[#22262A] shadow-md shadow-black/25' : 'bg-white border-slate-200/50 shadow-[0_6px_24px_-6px_rgba(15,23,42,0.06)]'}`}>
          {/* Header with Target Pill */}
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <h2 className={`text-base sm:text-lg font-bold tracking-tight leading-snug ${isDark ? 'text-white' : 'text-slate-900'}`}>
                {isExecView
                  ? (language === 'en' ? 'Authorization Compliance & Financial Liquidity' : 'Kepatuhan Otorisasi & Likuiditas Finansial')
                  : (language === 'en' ? 'Scale SOP & Dispatch Compliance' : 'Kepatuhan SOP Timbangan & Ritase')}
              </h2>
              <p className="text-xs text-neutral-400 mt-0.5">
                {isExecView
                  ? (language === 'en' ? 'Ratio of approved cash disbursements & POs to total cost proposals.' : 'Rasio pencairan kas keluar & PO disetujui terhadap seluruh draf pengajuan biaya.')
                  : (language === 'en' ? 'Ratio of scale-validated delivery orders to daily fleet targets.' : 'Rasio Surat Jalan tervalidasi timbangan terhadap target ritase armada harian.')}
              </p>
            </div>

            {/* Target SOP Pill */}
            <div className={`px-3 py-1 text-[11px] font-mono border rounded-full shrink-0 shadow-xs ${isDark ? 'text-neutral-300 bg-[#0E1012] border-[#22262A]' : 'text-slate-600 bg-slate-50 border-slate-200'}`}>
              {isExecView ? (language === 'en' ? 'Auth Target: 100%' : 'Target Otorisasi: 100%') : (language === 'en' ? 'SOP Target: 100%' : 'Target SOP: 100%')}
            </div>
          </div>

          {/* Content: Left Semi-Circle Speedometer + Right Achievement Box & Stats */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center my-auto">
            {/* Left: Semi-circular Gauge in Primary Orange */}
            <div className="sm:col-span-5 flex flex-col items-center justify-center">
              <div className="relative w-44 h-28 flex items-center justify-center">
                <svg className="w-full h-full overflow-visible" viewBox="0 0 160 100">
                  {/* Gauge Arc Background Track */}
                  <path
                    d="M 20 85 A 60 60 0 0 1 140 85"
                    fill="none"
                    stroke={isDark ? '#22262A' : '#E2E8F0'}
                    strokeWidth="16"
                    strokeLinecap="round"
                  />

                  {/* Gauge Arc Progress Bar in Primary Orange #F4511E */}
                  <path
                    d="M 20 85 A 60 60 0 0 1 140 85"
                    fill="none"
                    stroke="#F4511E"
                    strokeWidth="16"
                    strokeDasharray={`${complianceArcOffset} 188.5`}
                    strokeLinecap="round"
                  />
                </svg>

                {/* Percentage Text Center in Bright Flame Orange */}
                <div className="absolute inset-0 flex items-center justify-center pt-8 pointer-events-none">
                  <span className="text-3xl font-extrabold text-[#FF7043] tracking-tight">
                    {complianceScore}
                  </span>
                </div>
              </div>
            </div>

            {/* Right: Achievement Box & Stats Counters */}
            <div className="sm:col-span-7 space-y-3">
              {/* Highlight Card */}
              <div className={`border rounded-2xl p-3.5 ${isDark ? 'bg-[#0E1012] border-[#22262A]' : 'bg-orange-50/50 border-orange-200/70'}`}>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#FF7043] mb-1">
                  <span>{isExecView ? '💼' : '🚚'}</span>
                  <span>{isExecView ? (language === 'en' ? 'Healthy Liquidity & Authorization!' : 'Likuiditas & Otorisasi Sehat!') : (language === 'en' ? 'Field Dispatch Running Smoothly!' : 'Ritase Lapangan Berjalan Tertib!')}</span>
                </div>
                <p className={`text-xs leading-relaxed ${isDark ? 'text-neutral-300' : 'text-slate-600'}`}>
                  {complianceText}
                </p>
              </div>

              {/* Bottom 2 Key Stats */}
              <div className="grid grid-cols-2 gap-2.5 text-center pt-1">
                <div className={`border rounded-2xl p-2.5 ${isDark ? 'bg-[#0E1012]/70 border-[#22262A]/60' : 'bg-slate-50 border-slate-200/80'}`}>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">
                    {isExecView ? (language === 'en' ? 'ORDERLY DOCS' : 'DOKUMEN TERTIB') : (language === 'en' ? 'TOTAL FLEET READY' : 'TOTAL ARMADA SIAP')}
                  </div>
                  <div className={`text-xl font-bold font-mono mt-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    {statUserCount}
                  </div>
                </div>

                <div className={`border rounded-2xl p-2.5 ${isDark ? 'bg-[#0E1012]/70 border-[#22262A]/60' : 'bg-slate-50 border-slate-200/80'}`}>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">
                    {isExecView ? (language === 'en' ? 'ACTIVE PARTNERS' : 'REKANAN KONTRAK AKTIF') : (language === 'en' ? 'ACTIVE PROJECT ROUTES' : 'RUTE PROYEK AKTIF')}
                  </div>
                  <div className={`text-xl font-bold font-mono mt-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    {statActiveUnits}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ==================================================================== */}
        {/* WIDGET 4: Proyek & Rute Teraktif / Rekanan Finansial Terbesar         */}
        {/* ==================================================================== */}
        <div className={`lg:col-span-5 border rounded-3xl p-5 sm:p-6 flex flex-col justify-between transition-colors ${isDark ? 'bg-[#16181B] border-[#22262A] shadow-md shadow-black/25' : 'bg-white border-slate-200/50 shadow-[0_6px_24px_-6px_rgba(15,23,42,0.06)]'}`}>
          {/* Header with Top 4 Badge */}
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <h2 className={`text-base sm:text-lg font-bold tracking-tight leading-snug ${isDark ? 'text-white' : 'text-slate-900'}`}>
                {isExecView
                  ? (language === 'en' ? 'Top Partners by Transaction Value' : 'Rekanan Nilai Transaksi Terbesar')
                  : (language === 'en' ? 'Most Active Projects & Routes' : 'Proyek & Rute Tujuan Teraktif')}
              </h2>
              <p className="text-xs text-neutral-400 mt-0.5">
                {isExecView
                  ? (language === 'en' ? 'Top 4 revenue contributors this month' : 'Top 4 kontributor omzet pengiriman bulan berjalan')
                  : (language === 'en' ? 'Based on dump truck dispatch frequency' : 'Berdasarkan frekuensi ritase armada dump truck')}
              </p>
            </div>

            <div className={`px-2.5 py-0.5 text-[11px] font-mono border rounded-full shrink-0 ${isDark ? 'text-neutral-300 bg-[#0E1012] border-[#22262A]' : 'text-slate-600 bg-slate-50 border-slate-200'}`}>
              {isExecView ? (language === 'en' ? 'Top 4 Partners' : 'Top 4 Rekanan') : (language === 'en' ? 'Top 4 Projects' : 'Top 4 Proyek')}
            </div>
          </div>

          {/* Progress Bars Rows matching PT BAS Projects & Contractors */}
          <div className="space-y-4 my-auto py-2">
            {activeUnits.map((item, idx) => (
              <div key={idx} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-neutral-200 truncate pr-2">
                    {item.name}
                  </span>
                  <span className="font-mono text-[11px] text-[#FF7043] shrink-0 font-medium">
                    {item.count} ({item.percent})
                  </span>
                </div>
                <div className="w-full bg-[#22262A] h-1.5 rounded-full overflow-hidden">
                  <div
                    className={`h-full ${item.color} rounded-full transition-all duration-500`}
                    style={{ width: item.barWidth }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* QUICK OPERATIONAL MODULES */}
      <div className="pt-2">
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-neutral-300">
            {language === 'en' ? 'Quick Access Operational Modules' : 'Akses Cepat Modul Operasional'}
          </h3>
          <span className="text-[11px] text-neutral-500 font-mono">
            {language === 'en' ? `${operationalModules.length} Integrated Workflows` : `${operationalModules.length} Alur Kerja Terintegrasi`}
          </span>
        </div>

        <div className={`grid grid-cols-2 ${isSuperAdmin ? 'sm:grid-cols-4 md:grid-cols-8' : 'sm:grid-cols-5 md:grid-cols-5'} gap-2`}>
          {operationalModules.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.title}
                type="button"
                onClick={() => {
                  if (item.title === 'Laporan Pajak' || item.title === 'Tax Report') {
                    setTaxModalOpen(true);
                  } else {
                    navigate(item.path);
                  }
                }}
                className={`border rounded-2xl p-2.5 aspect-square flex flex-col items-center justify-center text-center group cursor-pointer transition-all duration-150 shadow-xs ${isDark
                  ? 'bg-[#16181B] hover:bg-[#1D2125] border-[#22262A] hover:border-[#F4511E]/60'
                  : 'bg-white hover:bg-orange-50/50 border-slate-200/50 shadow-[0_4px_16px_-4px_rgba(15,23,42,0.05)]'
                  }`}
                title={item.title}
              >
                <div className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center mb-1 group-hover:scale-110 transition-transform shrink-0">
                  <Icon className="w-full h-full" />
                </div>
                <span className={`text-[10px] font-medium leading-tight line-clamp-2 transition-colors ${isDark ? 'text-neutral-300 group-hover:text-white' : 'text-slate-700 group-hover:text-[#F4511E]'
                  }`}>
                  {item.title}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* DATA MASTER REPOSITORY - Hanya untuk Super Admin */}
      {isSuperAdmin && (
        <div className="pt-1">
          <div className="flex items-center justify-between mb-2.5">
            <h3 className={`text-xs font-mono font-bold uppercase tracking-wider ${isDark ? 'text-neutral-300' : 'text-slate-600'
              }`}>
              {tr('Pusat Data Induk', 'Master Data Repository Center')}
            </h3>
            <span className={`text-[11px] font-mono ${isDark ? 'text-neutral-500' : 'text-slate-500'}`}>
              {language === 'en' ? '8 Mining & Logistics Entities' : '8 Entitas Tambang & Logistik'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-8 gap-2">
            {masterData.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => navigate(`/master-data?tab=${item.tab}`)}
                  className={`border rounded-2xl p-2.5 aspect-square flex flex-col items-center justify-center text-center group cursor-pointer transition-all duration-150 shadow-xs ${isDark
                    ? 'bg-[#16181B] hover:bg-[#1D2125] border-[#22262A] hover:border-[#F4511E]/60'
                    : 'bg-white hover:bg-orange-50/50 border-slate-200/50 shadow-[0_4px_16px_-4px_rgba(15,23,42,0.05)]'
                    }`}
                  title={item.title}
                >
                  <div className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center mb-1 group-hover:scale-110 transition-transform shrink-0">
                    <Icon className="w-full h-full" />
                  </div>
                  <span className={`text-[10px] font-medium leading-tight line-clamp-2 transition-colors ${isDark ? 'text-neutral-300 group-hover:text-white' : 'text-slate-700 group-hover:text-[#F4511E]'
                    }`}>
                    {item.title}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Dialog Modal: Jenis Laporan Pajak (PPN & PPh 23) matching screenshot */}
      <JenisLaporanPajakModal
        isOpen={taxModalOpen}
        onClose={() => setTaxModalOpen(false)}
        onSelect={(type) => {
          setTaxModalOpen(false);
          if (type === 'ppn') navigate('/laporan/ppn');
          else if (type === 'pph23' || type === 'pph-23') navigate('/laporan/pph-23');
          else if (type === 'all-in-one') navigate('/laporan/all-in-one');
          else if (type === 'supplier') navigate('/laporan/supplier');
          else navigate(`/laporan/${type}`);
        }}
      />
    </div>
  );
}
