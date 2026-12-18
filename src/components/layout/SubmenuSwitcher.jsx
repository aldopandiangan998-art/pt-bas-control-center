import { useState, useRef, useEffect, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  PlusCircle,
  List,
  ShieldCheck,
  FileText,
  Receipt,
  Banknote,
  HardHat,
  Mountain,
  Building2,
  Truck,
  Landmark,
  CreditCard,
  Users,
  Coins,
  ChevronDown,
  Layers,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { NAV_CATEGORIES } from '../../utils/constants';

const ICON_MAP = {
  PlusCircle,
  List,
  ShieldCheck,
  FileText,
  Receipt,
  Banknote,
  HardHat,
  Mountain,
  Building2,
  Truck,
  Landmark,
  CreditCard,
  Users,
  Coins,
};

const LABEL_ID = {
  'Input Received Order': 'Buat Pesanan Masuk',
  'Daftar Received Order': 'Daftar Pesanan Masuk',
  'Persetujuan Received Order': 'Persetujuan',
  'Input BKK': 'Buat BKK',
  'Daftar BKK': 'Daftar BKK',
  'Persetujuan BKK': 'Persetujuan',
  'Daftar Invoice': 'Daftar Faktur',
  'Persetujuan Invoice': 'Persetujuan',
  'Pajak Pertambahan Nilai (PPN)': 'PPN (11%)',
  'Pajak Penghasilan Pasal 21 (PPh 21)': 'PPh 21',
  'Pajak Penghasilan Pasal 23 (PPh 23)': 'PPh 23',
  'Laporan All in One': 'Laporan Terpadu',
  'Laporan Supplier': 'Laporan Pemasok',
  'Data Supplier': 'Pemasok',
  'Data Material': 'Material',
  'Data Customer': 'Pelanggan',
  'Data Armada': 'Armada',
  'Data Bank': 'Bank',
  'Data Rekening Bank': 'Rekening Bank',
  'Data Pengguna': 'Pengguna',
  'Data Mata Uang': 'Mata Uang',
};

const LABEL_EN = {
  'Input Received Order': 'Create RO',
  'Daftar Received Order': 'RO List',
  'Persetujuan Received Order': 'Approval',
  'Input BKK': 'Create BKK',
  'Daftar BKK': 'BKK List',
  'Persetujuan BKK': 'Approval',
  'Daftar Invoice': 'Invoice List',
  'Persetujuan Invoice': 'Approval',
  'Pajak Pertambahan Nilai (PPN)': 'VAT (PPN)',
  'Pajak Penghasilan Pasal 21 (PPh 21)': 'PPh 21',
  'Pajak Penghasilan Pasal 23 (PPh 23)': 'PPh 23',
  'Laporan All in One': 'All-in-One',
  'Laporan Supplier': 'Supplier Report',
  'Data Supplier': 'Suppliers',
  'Data Material': 'Materials',
  'Data Customer': 'Customers',
  'Data Armada': 'Fleet',
  'Data Bank': 'Banks',
  'Data Rekening Bank': 'Bank Accounts',
  'Data Pengguna': 'Users',
  'Data Mata Uang': 'Currencies',
};

/**
 * SubmenuSwitcher
 * Pintasan sub-menu adaptif di pojok kanan header halaman.
 * - <= 3 sub-menu: Segmented Pill Tabs langsung terlihat
 * - > 3 sub-menu (Laporan, Data Master): Compact Dropdown Menu
 */
export default function SubmenuSwitcher({ modulePath, className = '', forceDark = false }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { isDark: appIsDark, language } = useApp();
  const isDark = forceDark || appIsDark;
  const { isSuperAdmin } = useAuth();
  const { preOrders, bkkList, invoiceList } = useData();

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Close dropdown on route change
  useEffect(() => {
    setDropdownOpen(false);
  }, [location.pathname, location.search]);

  const parentItem = useMemo(() => {
    for (const cat of NAV_CATEGORIES) {
      for (const item of cat.items) {
        if (item.path === modulePath && Array.isArray(item.children)) {
          return item;
        }
      }
    }
    return null;
  }, [modulePath]);

  const items = useMemo(() => {
    if (!parentItem?.children) return [];
    return parentItem.children.filter((child) => isSuperAdmin || !child.superAdminOnly);
  }, [parentItem, isSuperAdmin]);

  const pendingRoCount = useMemo(() => {
    if (!isSuperAdmin || !preOrders) return 0;
    return preOrders.filter((po) => po.status === 'MENUNGGU_APPROVAL').length;
  }, [preOrders, isSuperAdmin]);

  const pendingBkkCount = useMemo(() => {
    if (!isSuperAdmin || !bkkList) return 0;
    return bkkList.filter((b) => {
      const s = String(b.status || '').toLowerCase();
      const hasDoc = Boolean(b?.hasSignedDocument || b?.latestDocument || (Array.isArray(b?.documents) && b.documents.length > 0));
      return (s === 'pending' || s === 'pending_approval' || s === 'menunggu_approval') && hasDoc;
    }).length;
  }, [bkkList, isSuperAdmin]);

  const pendingInvoiceCount = useMemo(() => {
    if (!isSuperAdmin || !invoiceList) return 0;
    return invoiceList.filter((inv) => {
      const s = String(inv.status || '').toLowerCase();
      const hasDoc = Boolean(inv?.hasSignedDocument || inv?.latestDocument || (Array.isArray(inv?.documents) && inv.documents.length > 0));
      return (s === 'pending' || s === 'pending_approval' || s === 'menunggu_approval') && hasDoc;
    }).length;
  }, [invoiceList, isSuperAdmin]);

  const getBadgeCount = (childPath) => {
    if (childPath === '/approval-ro') return pendingRoCount;
    if (childPath === '/approval-bkk') return pendingBkkCount;
    if (childPath === '/approval-invoice') return pendingInvoiceCount;
    return 0;
  };

  const currentTab = new URLSearchParams(location.search).get('tab');

  const isItemActive = (child) => {
    const [childBasePath] = String(child.path || '').split('?');
    if (child.tab) {
      if (location.pathname !== childBasePath) return false;
      if (currentTab) return currentTab === child.tab;
      // Default tab fallback when ?tab= is omitted
      if (modulePath === '/master-data') return child.tab === 'supplier';
      return child.tab === 'list';
    }
    return location.pathname === childBasePath;
  };

  const getLabel = (rawLabel) => {
    if (language === 'en') return LABEL_EN[rawLabel] || rawLabel;
    return LABEL_ID[rawLabel] || rawLabel;
  };

  if (items.length <= 1) return null;

  const activeItem = items.find((c) => isItemActive(c)) || items[0];

  // Mode 1: Segmented Pills (2–3 sub-menu items: RO, BKK, Invoice)
  if (items.length <= 3) {
    return (
      <div
        className={`inline-flex items-center flex-wrap gap-1 p-1 rounded-xl border transition-colors ${
          isDark
            ? 'bg-[#14171A] border-[#24282E]'
            : 'bg-white border-slate-200 shadow-2xs'
        } ${className}`}
        role="navigation"
        aria-label={language === 'en' ? 'Sub-menu navigation' : 'Navigasi sub-menu'}
      >
        {items.map((child) => {
          const active = isItemActive(child);
          const Icon = ICON_MAP[child.icon] || Layers;
          const badge = getBadgeCount(child.path);
          return (
            <button
              key={child.path}
              type="button"
              onClick={() => navigate(child.path)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#F4511E] text-white shadow-xs'
                  : isDark
                  ? 'text-neutral-300 hover:text-white hover:bg-[#1E2228]'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{getLabel(child.label)}</span>
              {badge > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${
                    active
                      ? 'bg-white/25 text-white'
                      : 'bg-rose-500 text-white'
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  // Mode 2: Compact Dropdown (> 3 sub-menu items: Laporan, Data Master)
  const ActiveIcon = ICON_MAP[activeItem?.icon] || Layers;

  return (
    <div ref={dropdownRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        onClick={() => setDropdownOpen((prev) => !prev)}
        className={`px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
          isDark
            ? 'bg-[#151D28] hover:bg-[#1D2838] border-[#253245] text-neutral-100'
            : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-800 shadow-2xs'
        }`}
        aria-expanded={dropdownOpen}
        aria-haspopup="menu"
      >
        <ActiveIcon className="w-3.5 h-3.5 text-[#F4511E] shrink-0" />
        <span>{getLabel(activeItem?.label)}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 transition-transform ${dropdownOpen ? 'rotate-180' : ''} ${
            isDark ? 'text-neutral-400' : 'text-slate-400'
          }`}
        />
      </button>

      {dropdownOpen && (
        <div
          role="menu"
          className={`absolute right-0 mt-1.5 w-56 rounded-xl border shadow-2xl py-1.5 z-50 ${
            isDark
              ? 'bg-[#14171A] border-[#262B33] text-neutral-200'
              : 'bg-white border-slate-200 text-slate-700'
          }`}
        >
          <div
            className={`px-3 py-1 text-[10px] font-mono font-bold uppercase tracking-wider ${
              isDark ? 'text-neutral-500' : 'text-slate-400'
            }`}
          >
            {language === 'en' ? 'Switch Sub-Menu' : 'Pindah Sub-Menu'}
          </div>
          {items.map((child) => {
            const active = isItemActive(child);
            const Icon = ICON_MAP[child.icon] || Layers;
            return (
              <button
                key={child.path}
                type="button"
                role="menuitem"
                onClick={() => {
                  setDropdownOpen(false);
                  navigate(child.path);
                }}
                className={`w-full text-left px-3 py-2 text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  active
                    ? isDark
                      ? 'bg-[#F4511E]/15 text-[#FF7043] font-bold'
                      : 'bg-[#F4511E]/10 text-[#F4511E] font-bold'
                    : isDark
                    ? 'hover:bg-[#1E232A] text-neutral-300 hover:text-white'
                    : 'hover:bg-slate-50 text-slate-700 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{getLabel(child.label)}</span>
                </span>
                {active && <span className="w-1.5 h-1.5 rounded-full bg-[#F4511E] shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
