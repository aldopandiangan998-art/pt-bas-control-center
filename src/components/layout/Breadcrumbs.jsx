import { Link, useLocation } from 'react-router-dom';
import { ChevronRight, Home } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export default function Breadcrumbs({ className = 'mb-3.5' }) {
  const { isDark, language } = useApp();
  const location = useLocation();
  const tr = (id, en) => (language === 'en' ? en : id);

  const searchParams = new URLSearchParams(location.search);
  const tab = (searchParams.get('tab') || '').toLowerCase();
  const path = location.pathname;

  const masterTabLabels = {
    supplier: tr('Data Pemasok', 'Supplier Data'),
    material: tr('Data Material', 'Material Data'),
    customer: tr('Data Pelanggan', 'Customer Data'),
    armada: tr('Data Armada', 'Fleet Data'),
    bank: tr('Data Bank', 'Bank Data'),
    rekening: tr('Data Rekening Bank', 'Bank Account Data'),
    pengguna: tr('Data Pengguna', 'User Data'),
    'mata-uang': tr('Data Mata Uang', 'Currency Data'),
  };

  const resolveItems = () => {
    const homeItem = { label: tr('Beranda', 'Home'), path: '/', isHome: true };

    if (path === '/pre-orders') {
      return [
        homeItem,
        { label: tr('Data Pesanan Masuk', 'Receiver Order'), path: '/pre-orders?tab=list' },
        {
          label:
            tab === 'create'
              ? tr('Buat Pesanan Masuk', 'Create Receiver Order')
              : tr('Daftar Pesanan Masuk', 'Receiver Order List'),
        },
      ];
    }

    if (path === '/approval-ro') {
      return [
        homeItem,
        { label: tr('Data Pesanan Masuk', 'Receiver Order'), path: '/pre-orders?tab=list' },
        { label: tr('Persetujuan Pesanan Masuk', 'Receiver Order Approval') },
      ];
    }

    if (path === '/bkk') {
      return [
        homeItem,
        { label: tr('Bukti Kas Keluar', 'Cash Out'), path: '/bkk?tab=list' },
        {
          label:
            tab === 'create'
              ? tr('Buat Bukti Kas Keluar', 'Create Cash Out')
              : tr('Daftar Bukti Kas Keluar', 'Cash Out List'),
        },
      ];
    }

    if (path === '/approval-bkk') {
      return [
        homeItem,
        { label: tr('Bukti Kas Keluar', 'Cash Out'), path: '/bkk?tab=list' },
        { label: tr('Persetujuan Bukti Kas Keluar', 'Cash Out Approval') },
      ];
    }

    if (path === '/invoices') {
      return [
        homeItem,
        { label: tr('Faktur', 'Invoice'), path: '/invoices' },
        { label: tr('Daftar Faktur', 'Invoice List') },
      ];
    }

    if (path === '/approval-invoice') {
      return [
        homeItem,
        { label: tr('Faktur', 'Invoice'), path: '/invoices' },
        { label: tr('Persetujuan Faktur', 'Invoice Approval') },
      ];
    }

    if (path === '/laporan/ppn') {
      return [
        homeItem,
        { label: tr('Laporan', 'Reports'), path: '/laporan/ppn' },
        { label: tr('Pajak Pertambahan Nilai (PPN)', 'Value Added Tax (PPN)') },
      ];
    }

    if (path === '/laporan/pph-21') {
      return [
        homeItem,
        { label: tr('Laporan', 'Reports'), path: '/laporan/ppn' },
        { label: tr('Pajak Penghasilan Pasal 21 (PPh 21)', 'Income Tax Art. 21 (PPh 21)') },
      ];
    }

    if (path === '/laporan/pph-23') {
      return [
        homeItem,
        { label: tr('Laporan', 'Reports'), path: '/laporan/ppn' },
        { label: tr('Pajak Penghasilan Pasal 23 (PPh 23)', 'Income Tax Art. 23 (PPh 23)') },
      ];
    }

    if (
      path === '/laporan/all-in-one' ||
      path === '/laporan-all-in-one' ||
      path === '/buat-laporan-all-in-one'
    ) {
      return [
        homeItem,
        { label: tr('Laporan', 'Reports'), path: '/laporan/ppn' },
        { label: tr('Laporan Terpadu', 'All-in-One Report') },
      ];
    }

    if (path === '/laporan/supplier') {
      return [
        homeItem,
        { label: tr('Laporan', 'Reports'), path: '/laporan/ppn' },
        { label: tr('Laporan Pemasok', 'Supplier Report') },
      ];
    }

    if (
      path.startsWith('/laporan-pajak/') ||
      path.startsWith('/buat-laporan-pajak/') ||
      path.startsWith('/laporan/buat/')
    ) {
      const taxType = path.split('/').filter(Boolean).pop()?.toUpperCase() || '';
      const taxSuffix =
        taxType === 'PPN'
          ? 'PPN'
          : taxType === 'PPH-21' || taxType === 'PPH21'
          ? 'PPh 21'
          : taxType === 'PPH-23' || taxType === 'PPH23'
          ? 'PPh 23'
          : taxType;
      return [
        homeItem,
        { label: tr('Laporan', 'Reports'), path: '/laporan/ppn' },
        {
          label: taxSuffix
            ? `${tr('Buat Laporan Pajak', 'Generate Tax Report')} (${taxSuffix})`
            : tr('Buat Laporan Pajak', 'Generate Tax Report'),
        },
      ];
    }

    if (path === '/master-data') {
      const activeMasterLabel = masterTabLabels[tab] || masterTabLabels.supplier;
      return [
        homeItem,
        { label: tr('Data Induk', 'Master Data'), path: '/master-data?tab=supplier' },
        { label: activeMasterLabel },
      ];
    }

    return null;
  };

  const items = resolveItems();
  if (!items || items.length === 0) return null;

  return (
    <nav
      aria-label="Breadcrumb"
      className={`${className} px-3 py-2 rounded-lg border text-xs font-mono print:hidden transition-colors ${
        isDark
          ? 'bg-[#14171A]/80 border-[#22262A] text-neutral-400'
          : 'bg-white border-slate-200 text-slate-500 shadow-2xs'
      }`}
    >
      <ol className="flex flex-wrap items-center gap-1.5">
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <li key={`${item.label}-${idx}`} className="inline-flex items-center gap-1.5 min-w-0">
              {idx > 0 && (
                <ChevronRight
                  className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-neutral-600' : 'text-slate-400'}`}
                  aria-hidden="true"
                />
              )}
              {isLast || !item.path ? (
                <span
                  aria-current={isLast ? 'page' : undefined}
                  className={`inline-flex items-center gap-1.5 truncate ${
                    isLast
                      ? 'text-[#FF7043] font-semibold'
                      : isDark
                      ? 'text-neutral-300 font-medium'
                      : 'text-slate-700 font-medium'
                  }`}
                >
                  {item.isHome && <Home className="w-3.5 h-3.5 shrink-0" />}
                  <span className="truncate">{item.label}</span>
                </span>
              ) : (
                <Link
                  to={item.path}
                  className={`inline-flex items-center gap-1.5 truncate transition-colors ${
                    isDark
                      ? 'text-neutral-400 hover:text-white'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {item.isHome && <Home className="w-3.5 h-3.5 shrink-0" />}
                  <span className="truncate">{item.label}</span>
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
