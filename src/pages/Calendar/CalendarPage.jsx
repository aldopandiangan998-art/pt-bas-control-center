import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Activity,
  ArrowUpRight,
  CalendarClock,
  Layers,
  Filter,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { Card, SearchBar, Select } from '../../components/ui';
import { getWibDateString } from '../../utils/formatters';

const MODULE_ORDER = ['ALL', 'RO', 'GI', 'JURNAL', 'BKK', 'INVOICE', 'USER'];

const MODULE_LABELS = {
  ALL: { id: 'Semua Modul', en: 'All Modules' },
  RO: { id: 'Pesanan Masuk', en: 'Receiver Order' },
  GI: { id: 'Surat Jalan', en: 'Good Issue' },
  JURNAL: { id: 'Rekapan Jurnal', en: 'Good Issue Journal' },
  BKK: { id: 'Bukti Kas Keluar', en: 'Cash Out' },
  INVOICE: { id: 'Faktur', en: 'Invoice' },
  USER: { id: 'Pengguna', en: 'Users' },
};

function pad2(n) {
  return String(n).padStart(2, '0');
}

function toYmd(year, monthIndex, day) {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

function buildMonthGrid(year, monthIndex) {
  const firstDay = new Date(Date.UTC(year, monthIndex, 1));
  const startWeekday = firstDay.getUTCDay(); // 0 = Sun
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const prevMonthDays = new Date(Date.UTC(year, monthIndex, 0)).getUTCDate();

  const cells = [];
  for (let i = startWeekday - 1; i >= 0; i -= 1) {
    const d = prevMonthDays - i;
    const prevM = monthIndex === 0 ? 11 : monthIndex - 1;
    const prevY = monthIndex === 0 ? year - 1 : year;
    cells.push({ ymd: toYmd(prevY, prevM, d), day: d, inCurrentMonth: false });
  }
  for (let d = 1; d <= daysInMonth; d += 1) {
    cells.push({ ymd: toYmd(year, monthIndex, d), day: d, inCurrentMonth: true });
  }
  let nextDay = 1;
  while (cells.length % 7 !== 0 || cells.length < 42) {
    const nextM = monthIndex === 11 ? 0 : monthIndex + 1;
    const nextY = monthIndex === 11 ? year + 1 : year;
    cells.push({ ymd: toYmd(nextY, nextM, nextDay), day: nextDay, inCurrentMonth: false });
    nextDay += 1;
  }
  return cells;
}

function formatReadableDate(ymd, language) {
  if (!ymd) return '-';
  const parts = ymd.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return ymd;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
  return dt.toLocaleDateString(language === 'en' ? 'en-US' : 'id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  });
}

function formatClock(timestamp, language) {
  if (!timestamp) return '';
  const str = String(timestamp).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return trStatic(language, 'Sepanjang hari', 'All day');
  const parsed = new Date(str.includes('T') ? str : str.replace(' ', 'T'));
  if (Number.isNaN(parsed.getTime())) return str.slice(11, 16) || '';
  return parsed.toLocaleTimeString(language === 'en' ? 'en-US' : 'id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  });
}

function trStatic(language, id, en) {
  return language === 'en' ? en : id;
}

export default function CalendarPage() {
  const { isDark, language } = useApp();
  const { fetchCalendarData } = useData();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const tr = useCallback((id, en) => (language === 'en' ? en : id), [language]);

  const initialToday = getWibDateString();
  const [todayWib, setTodayWib] = useState(initialToday);
  const [selectedDate, setSelectedDate] = useState(initialToday);
  const [viewYear, setViewYear] = useState(() => Number(initialToday.slice(0, 4)) || new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => (Number(initialToday.slice(5, 7)) || 1) - 1);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(true);
  const [watchlistOpen, setWatchlistOpen] = useState(false);
  const [watchlistDay, setWatchlistDay] = useState('ALL');
  const [watchlistMonth, setWatchlistMonth] = useState('ALL');
  const [watchlistYear, setWatchlistYear] = useState('ALL');
  const [pickerYear, setPickerYear] = useState(() => Number(initialToday.slice(0, 4)) || new Date().getFullYear());
  const pickerRef = useRef(null);

  const [moduleFilter, setModuleFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL'); // 'ALL' | 'DEADLINE' | 'ACTIVITY'
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [calendarPayload, setCalendarPayload] = useState({
    todayWib: initialToday,
    summary: { expiredCount: 0, urgentCount: 0, upcomingCount: 0, activityCount: 0 },
    activities: [],
    deadlines: [],
  });

  const loadCalendar = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      try {
        const data = await fetchCalendarData();
        if (data) {
          setCalendarPayload({
            todayWib: data.todayWib || initialToday,
            summary: data.summary || { expiredCount: 0, urgentCount: 0, upcomingCount: 0, activityCount: 0 },
            activities: Array.isArray(data.activities) ? data.activities : [],
            deadlines: Array.isArray(data.deadlines) ? data.deadlines : [],
          });
          if (data.todayWib) {
            setTodayWib(data.todayWib);
          }
        }
      } catch (err) {
        if (!silent) {
          addToast(err.message || tr('Gagal memuat kalender aktivitas.', 'Failed to load activity calendar.'), 'error');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [fetchCalendarData, initialToday, addToast, tr]
  );

  useEffect(() => {
    loadCalendar();
  }, [loadCalendar]);

  useEffect(() => {
    const onFocus = () => loadCalendar({ silent: true });
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [loadCalendar]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchesFilters = useCallback(
    (item, itemType) => {
      if (typeFilter !== 'ALL' && typeFilter !== itemType) return false;
      if (moduleFilter !== 'ALL' && item.module !== moduleFilter) return false;
      if (!normalizedQuery) return true;
      const haystack = [
        item.code,
        item.partyName,
        item.actorName,
        item.ownerName,
        item.titleId,
        item.titleEn,
        item.descId,
        item.descEn,
        item.tier,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    },
    [typeFilter, moduleFilter, normalizedQuery]
  );

  const filteredActivities = useMemo(
    () => calendarPayload.activities.filter((a) => matchesFilters(a, 'ACTIVITY')),
    [calendarPayload.activities, matchesFilters]
  );

  const filteredDeadlines = useMemo(
    () => calendarPayload.deadlines.filter((d) => matchesFilters(d, 'DEADLINE')),
    [calendarPayload.deadlines, matchesFilters]
  );

  const activitiesByDate = useMemo(() => {
    const map = {};
    for (const act of filteredActivities) {
      if (!act.date) continue;
      if (!map[act.date]) map[act.date] = [];
      map[act.date].push(act);
    }
    Object.values(map).forEach((list) =>
      list.sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')))
    );
    return map;
  }, [filteredActivities]);

  const deadlinesByDate = useMemo(() => {
    const map = {};
    const tierOrder = { EXPIRED: 0, 'H-0': 1, 'H-1': 2, 'H-3': 3, 'H-7': 4, SCHEDULED: 5 };
    for (const dl of filteredDeadlines) {
      if (!dl.dueDate) continue;
      if (!map[dl.dueDate]) map[dl.dueDate] = [];
      map[dl.dueDate].push(dl);
    }
    Object.values(map).forEach((list) =>
      list.sort((a, b) => (tierOrder[a.tier] ?? 9) - (tierOrder[b.tier] ?? 9))
    );
    return map;
  }, [filteredDeadlines]);

  const urgentWatchlist = useMemo(() => {
    const tierOrder = { EXPIRED: 0, 'H-0': 1, 'H-1': 2, 'H-3': 3, 'H-7': 4 };
    return filteredDeadlines
      .filter((d) => Object.prototype.hasOwnProperty.call(tierOrder, d.tier))
      .sort((a, b) => {
        const cmp = tierOrder[a.tier] - tierOrder[b.tier];
        if (cmp !== 0) return cmp;
        return String(a.dueDate || '').localeCompare(String(b.dueDate || ''));
      });
  }, [filteredDeadlines]);

  const monthCells = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  const monthTitle = useMemo(() => {
    const dt = new Date(Date.UTC(viewYear, viewMonth, 15));
    return dt.toLocaleDateString(language === 'en' ? 'en-US' : 'id-ID', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }, [viewYear, viewMonth, language]);

  const weekdayLabels = useMemo(
    () =>
      language === 'en'
        ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
        : ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'],
    [language]
  );

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleJumpToday = () => {
    const y = Number(todayWib.slice(0, 4));
    const m = Number(todayWib.slice(5, 7)) - 1;
    if (!Number.isNaN(y) && !Number.isNaN(m)) {
      setViewYear(y);
      setViewMonth(m);
      setPickerYear(y);
    }
    setSelectedDate(todayWib);
    setPickerOpen(false);
  };

  useEffect(() => {
    if (!pickerOpen) return undefined;
    const handleClickOutside = (e) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target)) {
        setPickerOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setPickerOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [pickerOpen]);

  const monthNamesShort = useMemo(
    () =>
      language === 'en'
        ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
        : ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'],
    [language]
  );

  const monthActivityMarkers = useMemo(() => {
    const markers = {};
    for (const dl of filteredDeadlines) {
      const ym = String(dl.dueDate || '').slice(0, 7);
      if (!ym) continue;
      if (!markers[ym]) markers[ym] = { hasDeadlines: false, hasActivities: false };
      markers[ym].hasDeadlines = true;
    }
    for (const act of filteredActivities) {
      const ym = String(act.date || '').slice(0, 7);
      if (!ym) continue;
      if (!markers[ym]) markers[ym] = { hasDeadlines: false, hasActivities: false };
      markers[ym].hasActivities = true;
    }
    return markers;
  }, [filteredDeadlines, filteredActivities]);

  const pickerYearOptions = useMemo(() => {
    const base = Number(pickerYear) || new Date().getFullYear();
    const years = [];
    for (let y = base - 5; y <= base + 5; y += 1) {
      years.push(y);
    }
    return years;
  }, [pickerYear]);

  const handleOpenPicker = () => {
    setPickerOpen((prev) => {
      const next = !prev;
      if (next) setPickerYear(viewYear);
      return next;
    });
  };

  const handleSelectMonthYear = (targetYear, targetMonthIndex) => {
    setViewYear(targetYear);
    setViewMonth(targetMonthIndex);
    const targetYm = `${targetYear}-${pad2(targetMonthIndex + 1)}`;
    setSelectedDate(todayWib.startsWith(targetYm) ? todayWib : `${targetYm}-01`);
    setPickerOpen(false);
  };

  const selectedDeadlines = deadlinesByDate[selectedDate] || [];
  const selectedActivities = activitiesByDate[selectedDate] || [];

  const monthDaySelectOptions = useMemo(() => {
    const daysCount = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const opts = [];
    for (let d = 1; d <= daysCount; d += 1) {
      const ymd = toYmd(viewYear, viewMonth, d);
      const dt = new Date(Date.UTC(viewYear, viewMonth, d, 12, 0, 0));
      const labelDate = dt.toLocaleDateString(language === 'en' ? 'en-US' : 'id-ID', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      });
      const cnt = (deadlinesByDate[ymd]?.length || 0) + (activitiesByDate[ymd]?.length || 0);
      opts.push({
        value: ymd,
        label: cnt > 0 ? `${labelDate} (${cnt})` : labelDate,
      });
    }
    return opts;
  }, [viewYear, viewMonth, language, deadlinesByDate, activitiesByDate]);

  const watchlistYearOptions = useMemo(() => {
    const curYr = Number(todayWib.slice(0, 4)) || new Date().getFullYear();
    const set = new Set([curYr - 1, curYr, curYr + 1, curYr + 2]);
    for (const dl of urgentWatchlist) {
      const y = Number(String(dl.dueDate || '').slice(0, 4));
      if (!Number.isNaN(y) && y > 0) set.add(y);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [urgentWatchlist, todayWib]);

  const filteredWatchlist = useMemo(() => {
    return urgentWatchlist.filter((dl) => {
      const due = String(dl.dueDate || '');
      if (watchlistYear !== 'ALL' && due.slice(0, 4) !== watchlistYear) return false;
      if (watchlistMonth !== 'ALL' && due.slice(5, 7) !== watchlistMonth) return false;
      if (watchlistDay !== 'ALL' && due.slice(8, 10) !== watchlistDay) return false;
      return true;
    });
  }, [urgentWatchlist, watchlistYear, watchlistMonth, watchlistDay]);

  const handleSelectAnyDate = (ymd) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(ymd || ''))) return;
    const y = Number(ymd.slice(0, 4));
    const m = Number(ymd.slice(5, 7)) - 1;
    if (!Number.isNaN(y) && !Number.isNaN(m)) {
      setViewYear(y);
      setViewMonth(m);
    }
    setSelectedDate(ymd);
    setDetailOpen(true);
  };

  const getTierStyle = (tier) => {
    if (tier === 'EXPIRED') {
      return {
        label: tr('Lewat Jatuh Tempo', 'Overdue'),
        badge: isDark ? 'bg-red-500/20 text-red-300 border-red-500/40' : 'bg-red-100 text-red-700 border-red-200',
        border: isDark ? 'border-red-500/35 bg-red-500/[0.06]' : 'border-red-200 bg-red-50/70',
      };
    }
    if (tier === 'H-0') {
      return {
        label: tr('Hari H', 'Due Today'),
        badge: isDark ? 'bg-red-500/20 text-red-300 border-red-500/40' : 'bg-red-100 text-red-700 border-red-200',
        border: isDark ? 'border-red-500/30 bg-red-500/[0.05]' : 'border-red-200 bg-red-50/50',
      };
    }
    if (tier === 'H-1') {
      return {
        label: 'H-1',
        badge: isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-100 text-amber-800 border-amber-200',
        border: isDark ? 'border-amber-500/30 bg-amber-500/[0.05]' : 'border-amber-200 bg-amber-50/60',
      };
    }
    if (tier === 'H-3' || tier === 'H-7') {
      return {
        label: tier,
        badge: isDark ? 'bg-yellow-500/15 text-yellow-300 border-yellow-500/35' : 'bg-yellow-100 text-yellow-800 border-yellow-200',
        border: isDark ? 'border-yellow-500/25 bg-yellow-500/[0.04]' : 'border-yellow-200 bg-yellow-50/50',
      };
    }
    return {
      label: tr('Terjadwal', 'Scheduled'),
      badge: isDark ? 'bg-sky-500/15 text-sky-300 border-sky-500/35' : 'bg-sky-100 text-sky-700 border-sky-200',
      border: isDark ? 'border-[#252A30] bg-[#161A1E]' : 'border-slate-200 bg-slate-50/60',
    };
  };

  const formatCountdown = (diffDays) => {
    const n = Number(diffDays);
    if (Number.isNaN(n)) return '';
    if (n < 0) return tr(`Terlambat ${Math.abs(n)} hari`, `${Math.abs(n)}d overdue`);
    if (n === 0) return tr('Jatuh tempo hari ini', 'Due today');
    return tr(`${n} hari lagi`, `In ${n} day${n === 1 ? '' : 's'}`);
  };

  const getModuleBadgeLabel = (mod) =>
    MODULE_LABELS[mod] ? tr(MODULE_LABELS[mod].id, MODULE_LABELS[mod].en) : mod;

  return (
    <div className="w-full space-y-5 sm:space-y-6 pb-6">
      {/* Page Header */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className={`text-lg sm:text-xl font-bold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
              {tr('Kalender Aktivitas & Peringatan Jatuh Tempo', 'Activity & Expiry Calendar')}
            </h1>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-[#F4511E]/15 text-[#FF7043] border border-[#F4511E]/30">
              WIB {todayWib}
            </span>
          </div>
          <p className={`text-xs sm:text-sm mt-1 ${isDark ? 'text-neutral-400' : 'text-slate-600'}`}>
            {tr(
              'Rekam jejak kronologis seluruh transaksi dan pemantauan otomatis tenggat Pesanan Masuk, Surat Jalan, Jurnal, Bukti Kas Keluar, dan Faktur.',
              'Chronological record track of operations and automated due-date monitoring across Receiver Orders, Good Issues, Journals, Cash Out, and Invoices.'
            )}
          </p>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className={`text-xs font-mono ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
              {tr('Lewat Jatuh Tempo', 'Overdue')}
            </span>
            <AlertTriangle className="w-4 h-4 text-red-500" />
          </div>
          <p className="text-2xl font-bold font-mono text-red-500 mt-1">
            {calendarPayload.summary.expiredCount}
          </p>
        </Card>

        <Card className="p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className={`text-xs font-mono ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
              {tr('Mendesak (Hari H / H-1)', 'Urgent (Today / H-1)')}
            </span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-bold font-mono text-amber-500 mt-1">
            {calendarPayload.summary.urgentCount}
          </p>
        </Card>

        <Card className="p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className={`text-xs font-mono ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
              {tr('Akan Exp (H-3 / H-7)', 'Expiring Soon (H-3 / H-7)')}
            </span>
            <CalendarClock className="w-4 h-4 text-yellow-500" />
          </div>
          <p className={`text-2xl font-bold font-mono mt-1 ${isDark ? 'text-yellow-400' : 'text-yellow-600'}`}>
            {calendarPayload.summary.upcomingCount}
          </p>
        </Card>

        <Card className="p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className={`text-xs font-mono ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
              {tr('Total Rekam Aktivitas', 'Total Activity Records')}
            </span>
            <Activity className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-bold font-mono text-emerald-500 mt-1">
            {calendarPayload.summary.activityCount}
          </p>
        </Card>
      </div>

      {/* Filters & Search */}
      <Card className="p-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="flex-1 min-w-0">
            <SearchBar
              value={searchQuery}
              onChange={(val) => setSearchQuery(val)}
              placeholder={tr(
                'Cari nomor dokumen, pelanggan, pemasok, atau pelaku aktivitas...',
                'Search document number, customer, supplier, or actor...'
              )}
            />
          </div>

          <div className="w-full sm:w-60 shrink-0">
            <Select
              value={moduleFilter}
              onChange={(e) => setModuleFilter(e.target.value)}
              searchable={true}
              icon={Layers}
              searchPlaceholder={tr('Cari opsi modul...', 'Search module option...')}
              aria-label={tr('Filter Modul', 'Module Filter')}
              options={MODULE_ORDER.map((mod) => ({
                value: mod,
                label: getModuleBadgeLabel(mod),
              }))}
            />
          </div>

          <div className="w-full sm:w-52 shrink-0">
            <Select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              searchable={true}
              icon={Filter}
              searchPlaceholder={tr('Cari tipe agenda...', 'Search item type...')}
              aria-label={tr('Filter Tipe', 'Type Filter')}
              options={[
                { value: 'ALL', label: tr('Semua', 'All') },
                { value: 'DEADLINE', label: tr('Peringatan Exp', 'Expiry Alerts') },
                { value: 'ACTIVITY', label: tr('Aktivitas', 'Activities') },
              ]}
            />
          </div>
        </div>
      </Card>

      {/* Main Split View: Calendar Grid + Side Details */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left: Monthly Grid */}
        <Card className="xl:col-span-7 p-4">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div ref={pickerRef} className="relative flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label={tr('Bulan Sebelumnya', 'Previous Month')}
                className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                  isDark
                    ? 'bg-[#14171A] border-[#262B30] text-neutral-300 hover:border-[#F4511E]'
                    : 'bg-white border-slate-200 text-slate-700 hover:border-[#F4511E]'
                }`}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleOpenPicker}
                aria-expanded={pickerOpen}
                aria-label={tr('Pilih Bulan dan Tahun', 'Select Month and Year')}
                className={`h-8 inline-flex items-center justify-center gap-2 px-3 rounded-lg border text-sm font-bold capitalize transition-colors cursor-pointer min-w-[165px] ${
                  pickerOpen
                    ? 'border-[#F4511E] bg-[#F4511E]/10 text-[#FF7043]'
                    : isDark
                    ? 'bg-[#14171A] border-[#262B30] text-white hover:border-[#F4511E]'
                    : 'bg-white border-slate-200 text-slate-900 hover:border-[#F4511E]'
                }`}
              >
                <CalendarIcon className="w-3.5 h-3.5 text-[#FF7043] shrink-0" />
                <span>{monthTitle}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                    pickerOpen ? 'rotate-180 text-[#FF7043]' : isDark ? 'text-neutral-400' : 'text-slate-400'
                  }`}
                />
              </button>

              <button
                type="button"
                onClick={handleNextMonth}
                aria-label={tr('Bulan Berikutnya', 'Next Month')}
                className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                  isDark
                    ? 'bg-[#14171A] border-[#262B30] text-neutral-300 hover:border-[#F4511E]'
                    : 'bg-white border-slate-200 text-slate-700 hover:border-[#F4511E]'
                }`}
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              {/* Month & Year Picker Popover */}
              {pickerOpen && (
                <div
                  className={`absolute left-0 top-full mt-2 w-72 sm:w-80 rounded-xl border shadow-2xl z-40 p-3 space-y-3 ${
                    isDark
                      ? 'bg-[#14171A] border-[#282E35] text-neutral-100 shadow-black/70'
                      : 'bg-white border-slate-200 text-slate-800 shadow-slate-400/25'
                  }`}
                >
                  {/* Year Controls */}
                  <div className="flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPickerYear((y) => y - 1)}
                      aria-label={tr('Tahun Sebelumnya', 'Previous Year')}
                      className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                        isDark
                          ? 'bg-[#191D22] border-[#262B30] text-neutral-300 hover:border-[#F4511E]'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-[#F4511E]'
                      }`}
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>

                    <select
                      value={pickerYear}
                      onChange={(e) => setPickerYear(Number(e.target.value))}
                      aria-label={tr('Pilih Tahun', 'Select Year')}
                      className={`flex-1 h-8 px-2.5 rounded-lg border text-xs font-mono font-bold text-center cursor-pointer focus:outline-none focus:border-[#F4511E] ${
                        isDark
                          ? 'bg-[#191D22] border-[#262B30] text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-900'
                      }`}
                    >
                      {pickerYearOptions.map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => setPickerYear((y) => y + 1)}
                      aria-label={tr('Tahun Berikutnya', 'Next Year')}
                      className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                        isDark
                          ? 'bg-[#191D22] border-[#262B30] text-neutral-300 hover:border-[#F4511E]'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-[#F4511E]'
                      }`}
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={handleJumpToday}
                      className={`h-8 px-2.5 rounded-lg border text-[11px] font-mono font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                        isDark
                          ? 'bg-[#191D22] border-[#262B30] text-[#FF7043] hover:border-[#F4511E]'
                          : 'bg-orange-50 border-orange-200 text-[#F4511E] hover:border-[#F4511E]'
                      }`}
                    >
                      {tr('Bulan Ini', 'This Month')}
                    </button>
                  </div>

                  {/* 12-Month Grid */}
                  <div className="grid grid-cols-3 gap-1.5">
                    {monthNamesShort.map((mLabel, mIdx) => {
                      const ym = `${pickerYear}-${pad2(mIdx + 1)}`;
                      const isSelectedMonth = pickerYear === viewYear && mIdx === viewMonth;
                      const isCurrentMonth = todayWib.startsWith(ym);
                      const marker = monthActivityMarkers[ym];

                      return (
                        <button
                          key={ym}
                          type="button"
                          onClick={() => handleSelectMonthYear(pickerYear, mIdx)}
                          className={`relative py-2 px-2 rounded-lg border text-xs font-mono font-semibold transition-all cursor-pointer flex flex-col items-center justify-center gap-1 ${
                            isSelectedMonth
                              ? 'bg-[#F4511E] border-[#F4511E] text-white shadow-xs'
                              : isCurrentMonth
                              ? isDark
                                ? 'bg-sky-500/15 border-sky-500/50 text-sky-300 hover:border-[#F4511E]'
                                : 'bg-sky-50 border-sky-300 text-sky-700 hover:border-[#F4511E]'
                              : isDark
                              ? 'bg-[#191D22] border-[#252A30] text-neutral-200 hover:border-[#F4511E]/60 hover:text-white'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-[#F4511E]/50 hover:text-slate-900'
                          }`}
                        >
                          <span>{mLabel}</span>
                          {marker && (marker.hasDeadlines || marker.hasActivities) && (
                            <span className="flex items-center gap-1">
                              {marker.hasDeadlines && (
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    isSelectedMonth ? 'bg-white' : 'bg-amber-500'
                                  }`}
                                />
                              )}
                              {marker.hasActivities && (
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    isSelectedMonth ? 'bg-white/80' : 'bg-emerald-500'
                                  }`}
                                />
                              )}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="hidden sm:flex items-center gap-3 text-[11px] font-mono">
              <span className="inline-flex items-center gap-1 text-red-500">
                <span className="w-2 h-2 rounded-full bg-red-500" />
                {tr('Lewat Jatuh Tempo / Hari H', 'Overdue / Today')}
              </span>
              <span className="inline-flex items-center gap-1 text-amber-500">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                {tr('Akan Exp', 'Expiring')}
              </span>
              <span className="inline-flex items-center gap-1 text-emerald-500">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                {tr('Aktivitas', 'Activity')}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 mb-1.5">
            {weekdayLabels.map((w) => (
              <div
                key={w}
                className={`text-center text-[11px] font-mono font-semibold py-1 ${
                  isDark ? 'text-neutral-400' : 'text-slate-500'
                }`}
              >
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {monthCells.map((cell) => {
              const dayDeadlines = deadlinesByDate[cell.ymd] || [];
              const dayActivities = activitiesByDate[cell.ymd] || [];
              const hasCritical = dayDeadlines.some((d) => d.tier === 'EXPIRED' || d.tier === 'H-0');
              const hasWarning = dayDeadlines.some((d) => ['H-1', 'H-3', 'H-7'].includes(d.tier));
              const isToday = cell.ymd === todayWib;
              const isSelected = cell.ymd === selectedDate;

              return (
                <button
                  key={cell.ymd}
                  type="button"
                  onClick={() => {
                    setSelectedDate(cell.ymd);
                    setDetailOpen(true);
                  }}
                  className={`min-h-[70px] sm:min-h-[82px] p-1.5 rounded-lg border text-left flex flex-col justify-between transition-all cursor-pointer ${
                    isSelected
                      ? isDark
                        ? 'border-[#FF7043] bg-[#F4511E]/15 ring-1 ring-[#FF7043]'
                        : 'border-[#F4511E] bg-orange-50 ring-1 ring-[#F4511E]'
                      : isToday
                      ? isDark
                        ? 'border-sky-500/60 bg-sky-500/10'
                        : 'border-sky-400 bg-sky-50/70'
                      : isDark
                      ? 'border-[#22262A] bg-[#14171A]/70 hover:border-[#343A40]'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  } ${!cell.inCurrentMonth ? 'opacity-40' : ''}`}
                >
                  <div className="flex items-center justify-between gap-1 w-full">
                    <span
                      className={`text-xs font-mono font-bold ${
                        isToday
                          ? 'text-sky-500'
                          : isSelected
                          ? 'text-[#FF7043]'
                          : isDark
                          ? 'text-neutral-200'
                          : 'text-slate-800'
                      }`}
                    >
                      {cell.day}
                    </span>
                    {isToday && (
                      <span className="text-[9px] font-mono font-bold px-1 rounded bg-sky-500 text-white">
                        {tr('H', 'T')}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col gap-1 mt-1 w-full">
                    {dayDeadlines.length > 0 && (
                      <span
                        className={`text-[10px] font-mono font-bold px-1 py-0.5 rounded truncate ${
                          hasCritical
                            ? isDark
                              ? 'bg-red-500/25 text-red-300'
                              : 'bg-red-100 text-red-700'
                            : hasWarning
                            ? isDark
                              ? 'bg-amber-500/25 text-amber-300'
                              : 'bg-amber-100 text-amber-800'
                            : isDark
                            ? 'bg-sky-500/20 text-sky-300'
                            : 'bg-sky-100 text-sky-700'
                        }`}
                      >
                        {dayDeadlines.length} {tr('Exp', 'Due')}
                      </span>
                    )}
                    {dayActivities.length > 0 && (
                      <span
                        className={`text-[10px] font-mono px-1 py-0.5 rounded truncate ${
                          isDark ? 'bg-emerald-500/15 text-emerald-300' : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {dayActivities.length} {tr('Akt', 'Act')}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </Card>

        {/* Right: Selected Day Details + Watchlist */}
        <div className="xl:col-span-5 space-y-4">
          {/* Selected Date Card (Dropdown + Day Picker) */}
          <Card className="p-4">
            <button
              type="button"
              onClick={() => setDetailOpen((prev) => !prev)}
              aria-expanded={detailOpen}
              className={`w-full flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                detailOpen ? 'pb-3 border-b border-black/5 dark:border-white/10' : ''
              }`}
            >
              <div className="min-w-0">
                <p className={`text-[11px] font-mono uppercase ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                  {tr('Detail Tanggal Dipilih', 'Selected Date Details')}
                </p>
                <h3 className={`text-sm sm:text-base font-bold capitalize mt-0.5 truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {formatReadableDate(selectedDate, language)}
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2 py-1 rounded text-xs font-mono font-semibold bg-[#F4511E]/15 text-[#FF7043]">
                  {selectedDeadlines.length + selectedActivities.length} {tr('item', 'items')}
                </span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-150 ${
                    detailOpen ? 'rotate-180 text-[#FF7043]' : isDark ? 'text-neutral-400' : 'text-slate-400'
                  }`}
                />
              </div>
            </button>

            {detailOpen && (
              <>
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <div className="sm:col-span-7">
                    <Select
                      value={monthDaySelectOptions.some((o) => o.value === selectedDate) ? selectedDate : ''}
                      onChange={(e) => handleSelectAnyDate(e.target.value)}
                      searchable={true}
                      searchPlaceholder={tr('Cari tanggal di bulan ini...', 'Search day in month...')}
                      placeholder={tr('Pilih hari pada bulan ini', 'Select day in month')}
                      aria-label={tr('Pilih Hari', 'Select Day')}
                      options={monthDaySelectOptions}
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => handleSelectAnyDate(e.target.value)}
                      aria-label={tr('Pilih Tanggal Kalender', 'Pick Calendar Date')}
                      style={{ colorScheme: isDark ? 'dark' : 'light' }}
                      className={`w-full h-[34px] px-2.5 rounded-lg border text-xs font-mono focus:outline-none focus:border-[#F4511E] ${
                        isDark
                          ? 'bg-[#14171A] border-[#262B30] text-neutral-100'
                          : 'bg-white border-slate-200 text-slate-800'
                      }`}
                    />
                  </div>
                </div>

                {selectedDeadlines.length === 0 && selectedActivities.length === 0 ? (
                  <div className="py-8 text-center">
                    <CheckCircle2 className={`w-8 h-8 mx-auto mb-2 ${isDark ? 'text-neutral-600' : 'text-slate-300'}`} />
                    <p className={`text-xs font-semibold ${isDark ? 'text-neutral-300' : 'text-slate-600'}`}>
                      {tr('Tidak ada aktivitas atau tenggat pada tanggal ini.', 'No activity records or deadlines on this date.')}
                    </p>
                  </div>
                ) : (
                  <div className="mt-3 space-y-3 max-h-[380px] overflow-y-auto pr-1">
                    {selectedDeadlines.map((dl) => {
                      const style = getTierStyle(dl.tier);
                      return (
                        <div key={dl.id} className={`p-3 rounded-lg border ${style.border}`}>
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5">
                              <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border ${style.badge}`}>
                                {style.label}
                              </span>
                              <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                                isDark ? 'bg-[#1D2126] border-[#2C3238] text-neutral-300' : 'bg-white border-slate-200 text-slate-600'
                              }`}>
                                {getModuleBadgeLabel(dl.module)}
                              </span>
                            </div>
                            <span className="text-[11px] font-mono font-bold text-[#FF7043]">
                              {formatCountdown(dl.diffDays)}
                            </span>
                          </div>

                          <p className={`text-xs font-bold mt-1.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            {language === 'en' ? dl.titleEn : dl.titleId}
                          </p>
                          <p className={`text-[11px] mt-0.5 ${isDark ? 'text-neutral-300' : 'text-slate-600'}`}>
                            {language === 'en' ? dl.descEn : dl.descId}
                          </p>

                          <div className="mt-2 flex items-center justify-between gap-2">
                            <span className={`text-[10px] font-mono ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                              {tr('Jatuh Tempo', 'Due')}: {dl.dueDate}
                            </span>
                            <button
                              type="button"
                              onClick={() => navigate(dl.routePath || '/')}
                              className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-[#FF7043] hover:underline cursor-pointer"
                            >
                              <span>{tr('Tindak Lanjuti', 'Open Document')}</span>
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {selectedActivities.map((act) => (
                      <div
                        key={act.id}
                        className={`p-3 rounded-lg border ${
                          isDark ? 'border-[#252A30] bg-[#161A1E]' : 'border-slate-200 bg-slate-50/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded border ${
                              isDark ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            }`}
                          >
                            {getModuleBadgeLabel(act.module)}
                          </span>
                          <span className={`text-[10px] font-mono ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                            {formatClock(act.timestamp, language)} WIB
                          </span>
                        </div>

                        <p className={`text-xs font-bold mt-1.5 ${isDark ? 'text-neutral-100' : 'text-slate-900'}`}>
                          {language === 'en' ? act.titleEn : act.titleId}
                        </p>
                        <p className={`text-[11px] mt-0.5 ${isDark ? 'text-neutral-400' : 'text-slate-600'}`}>
                          {language === 'en' ? act.descEn : act.descId}
                        </p>

                        <div className="mt-2 flex items-center justify-between gap-2">
                          <span className={`text-[10px] font-mono truncate ${isDark ? 'text-neutral-500' : 'text-slate-400'}`}>
                            {act.actorName || '-'}
                          </span>
                          <button
                            type="button"
                            onClick={() => navigate(act.routePath || '/')}
                            className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-[#FF7043] hover:underline cursor-pointer shrink-0"
                          >
                            <span>{tr('Lihat Modul', 'Open Module')}</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </Card>

          {/* Upcoming / Overdue Watchlist (Dropdown Accordion + Day/Month/Year Filter) */}
          <Card className="p-4">
            <button
              type="button"
              onClick={() => setWatchlistOpen((prev) => !prev)}
              aria-expanded={watchlistOpen}
              className={`w-full flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                watchlistOpen ? 'pb-2.5 border-b border-black/5 dark:border-white/10' : ''
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                <h3 className={`text-sm font-bold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {tr('Daftar Peringatan Lewat Jatuh Tempo', 'Active Overdue Watchlist')}
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold border ${
                    filteredWatchlist.length > 0
                      ? isDark
                        ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                        : 'bg-amber-50 border-amber-200 text-amber-700'
                      : isDark
                      ? 'bg-[#191D22] border-[#262B30] text-neutral-400'
                      : 'bg-slate-100 border-slate-200 text-slate-500'
                  }`}
                >
                  {filteredWatchlist.length} {tr('dokumen', 'docs')}
                </span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-150 ${
                    watchlistOpen ? 'rotate-180 text-[#FF7043]' : isDark ? 'text-neutral-400' : 'text-slate-400'
                  }`}
                />
              </div>
            </button>

            {watchlistOpen && (
              <>
                <div className="mt-3 space-y-2">
                  <div className="grid grid-cols-3 gap-2">
                    <Select
                      value={watchlistDay}
                      onChange={(e) => setWatchlistDay(e.target.value)}
                      searchable={true}
                      searchPlaceholder={tr('Cari tgl...', 'Search day...')}
                      aria-label={tr('Filter Hari Kedaluwarsa', 'Filter Expiry Day')}
                      options={[
                        { value: 'ALL', label: tr('Semua Hari', 'All Days') },
                        ...Array.from({ length: 31 }, (_, i) => {
                          const d = pad2(i + 1);
                          return { value: d, label: `${tr('Tgl', 'Day')} ${d}` };
                        }),
                      ]}
                    />

                    <Select
                      value={watchlistMonth}
                      onChange={(e) => setWatchlistMonth(e.target.value)}
                      searchable={true}
                      searchPlaceholder={tr('Cari bulan...', 'Search month...')}
                      aria-label={tr('Filter Bulan Kedaluwarsa', 'Filter Expiry Month')}
                      options={[
                        { value: 'ALL', label: tr('Semua Bulan', 'All Months') },
                        ...monthNamesShort.map((mLabel, mIdx) => ({
                          value: pad2(mIdx + 1),
                          label: mLabel,
                        })),
                      ]}
                    />

                    <Select
                      value={watchlistYear}
                      onChange={(e) => setWatchlistYear(e.target.value)}
                      searchable={true}
                      searchPlaceholder={tr('Cari tahun...', 'Search year...')}
                      aria-label={tr('Filter Tahun Kedaluwarsa', 'Filter Expiry Year')}
                      options={[
                        { value: 'ALL', label: tr('Semua Tahun', 'All Years') },
                        ...watchlistYearOptions.map((yr) => ({
                          value: String(yr),
                          label: String(yr),
                        })),
                      ]}
                    />
                  </div>

                  {(watchlistDay !== 'ALL' || watchlistMonth !== 'ALL' || watchlistYear !== 'ALL') && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setWatchlistDay('ALL');
                          setWatchlistMonth('ALL');
                          setWatchlistYear('ALL');
                        }}
                        className="text-[11px] font-mono font-semibold text-[#FF7043] hover:underline cursor-pointer"
                      >
                        {tr('Reset Filter Tanggal', 'Reset Date Filter')}
                      </button>
                    </div>
                  )}
                </div>

                {filteredWatchlist.length === 0 ? (
                  <p className={`text-xs py-6 text-center ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                    {tr(
                      'Tidak ada dokumen yang mendekati atau lewat jatuh tempo sesuai filter.',
                      'No documents nearing expiry matching this filter.'
                    )}
                  </p>
                ) : (
                  <div className="mt-2.5 space-y-2 max-h-[300px] overflow-y-auto pr-1">
                    {filteredWatchlist.map((dl) => {
                      const style = getTierStyle(dl.tier);
                      return (
                        <div
                          key={`watch-${dl.id}`}
                          className={`p-2.5 rounded-lg border flex items-start justify-between gap-2 ${style.border}`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (dl.dueDate) {
                                const y = Number(dl.dueDate.slice(0, 4));
                                const m = Number(dl.dueDate.slice(5, 7)) - 1;
                                if (!Number.isNaN(y) && !Number.isNaN(m)) {
                                  setViewYear(y);
                                  setViewMonth(m);
                                }
                                setSelectedDate(dl.dueDate);
                              }
                            }}
                            className="text-left flex-1 min-w-0 cursor-pointer"
                          >
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border ${style.badge}`}>
                                {style.label}
                              </span>
                              <span className={`text-[11px] font-mono font-bold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                {dl.code}
                              </span>
                            </div>
                            <p className={`text-[11px] truncate mt-1 ${isDark ? 'text-neutral-300' : 'text-slate-600'}`}>
                              {dl.partyName} • {dl.dueDate} ({formatCountdown(dl.diffDays)})
                            </p>
                          </button>

                          <button
                            type="button"
                            onClick={() => navigate(dl.routePath || '/')}
                            title={tr('Buka Dokumen', 'Open Document')}
                            className={`p-1.5 rounded-md border shrink-0 transition-colors cursor-pointer ${
                              isDark
                                ? 'bg-[#14171A] border-[#2C3238] text-[#FF7043] hover:border-[#F4511E]'
                                : 'bg-white border-slate-200 text-[#F4511E] hover:border-[#F4511E]'
                            }`}
                          >
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
