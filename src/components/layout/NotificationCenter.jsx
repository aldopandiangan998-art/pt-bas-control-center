import { useState, useRef, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCheck,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Calendar,
  ArrowUpRight,
  Inbox,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';

const MODULE_LABELS = {
  RO: { id: 'Pesanan Masuk', en: 'Receiver Order' },
  GI: { id: 'Surat Jalan', en: 'Good Issue' },
  JURNAL: { id: 'Rekapan Jurnal', en: 'Good Issue Journal' },
  BKK: { id: 'Bukti Kas Keluar', en: 'Cash Out' },
  INVOICE: { id: 'Faktur', en: 'Invoice' },
  USER: { id: 'Pengguna', en: 'Users' },
};

function formatShortTime(ts, language) {
  if (!ts) return '';
  const str = String(ts).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const parsed = new Date(str.includes('T') ? str : str.replace(' ', 'T'));
  if (Number.isNaN(parsed.getTime())) return str.slice(0, 16);
  return parsed.toLocaleString(language === 'en' ? 'en-US' : 'id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  });
}

export default function NotificationCenter({ compact = false }) {
  const { isDark, language } = useApp();
  const { currentUser } = useAuth();
  const {
    notifications,
    readNotificationIds,
    unreadNotificationCount,
    fetchNotifications,
    markNotificationRead,
    markAllNotificationsRead,
  } = useData();
  const navigate = useNavigate();

  const tr = (id, en) => (language === 'en' ? en : id);

  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);

  const readSet = useMemo(() => new Set(readNotificationIds || []), [readNotificationIds]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const unreadNotifications = useMemo(
    () => notifications.filter((item) => !readSet.has(item.id)),
    [notifications, readSet]
  );

  const criticalUnreadCount = useMemo(
    () =>
      unreadNotifications.filter((n) => {
        const s = String(n.severity || '').toUpperCase();
        return s === 'CRITICAL' || s === 'URGENT';
      }).length,
    [unreadNotifications]
  );

  const handleToggle = () => {
    const next = !isOpen;
    setIsOpen(next);
    if (next) {
      fetchNotifications();
    }
  };

  const handleItemClick = (item) => {
    markNotificationRead(item.id);
    setIsOpen(false);
    if (item.routePath) {
      navigate(item.routePath);
    }
  };

  const getTierLabel = (tier) => {
    if (!tier) return null;
    if (tier === 'EXPIRED') return tr('Lewat Jatuh Tempo', 'Overdue');
    if (tier === 'H-0') return tr('Hari H', 'Due Today');
    return tier;
  };

  const getSeverityVisual = (severity) => {
    const sev = String(severity || '').toUpperCase();
    if (sev === 'CRITICAL') {
      return {
        icon: AlertTriangle,
        iconBg: isDark ? 'bg-red-500/15 text-red-400 border-red-500/30' : 'bg-red-50 text-red-600 border-red-200',
        badge: isDark ? 'bg-red-500/20 text-red-300 border-red-500/30' : 'bg-red-100 text-red-700 border-red-200',
      };
    }
    if (sev === 'URGENT' || sev === 'WARNING') {
      return {
        icon: Clock,
        iconBg: isDark ? 'bg-amber-500/15 text-amber-400 border-amber-500/30' : 'bg-amber-50 text-amber-600 border-amber-200',
        badge: isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/30' : 'bg-amber-100 text-amber-700 border-amber-200',
      };
    }
    return {
      icon: CheckCircle2,
      iconBg: isDark ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' : 'bg-emerald-50 text-emerald-600 border-emerald-200',
      badge: isDark ? 'bg-sky-500/20 text-sky-300 border-sky-500/30' : 'bg-sky-100 text-sky-700 border-sky-200',
    };
  };

  return (
    <div ref={containerRef} className="relative print:hidden">
      <button
        type="button"
        onClick={handleToggle}
        title={tr('Pusat Notifikasi', 'Notification Center')}
        aria-label={tr('Buka Pusat Notifikasi', 'Open Notification Center')}
        aria-expanded={isOpen}
        className={`relative inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
          compact ? 'w-8 h-8' : 'w-9 h-9'
        } ${
          isDark
            ? 'bg-[#14171A] border-[#22262A] text-neutral-200 hover:border-[#F4511E]/60 hover:text-white'
            : 'bg-white border-slate-200 text-slate-700 hover:border-[#F4511E]/50 hover:text-slate-900 shadow-2xs'
        }`}
      >
        <Bell
          className={`w-4 h-4 ${
            criticalUnreadCount > 0
              ? 'text-red-500'
              : unreadNotificationCount > 0
              ? 'text-[#FF7043]'
              : ''
          }`}
        />
        {unreadNotificationCount > 0 && (
          <span
            className={`absolute -top-1 -right-1 inline-flex items-center justify-center min-w-[17px] h-[17px] px-1 rounded-full text-[10px] font-mono font-bold text-white shadow-sm ${
              criticalUnreadCount > 0 ? 'bg-red-500' : 'bg-[#F4511E]'
            }`}
          >
            {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          className={`absolute right-0 mt-2 w-[calc(100vw-1.5rem)] sm:w-[400px] max-w-[420px] rounded-xl border shadow-2xl z-50 overflow-hidden ${
            isDark
              ? 'bg-[#14171A] border-[#262B30] text-neutral-100'
              : 'bg-white border-slate-200 text-slate-800'
          }`}
        >
          {/* Header */}
          <div
            className={`px-4 py-3 border-b flex items-center justify-between gap-2 ${
              isDark ? 'bg-[#181B1F] border-[#22262A]' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold truncate">
                  {tr('Pusat Notifikasi', 'Notification Center')}
                </h3>
                {unreadNotificationCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#F4511E]/15 text-[#FF7043] border border-[#F4511E]/30">
                    {unreadNotificationCount} {tr('baru', 'new')}
                  </span>
                )}
              </div>
              <p className={`text-[11px] font-mono truncate mt-0.5 ${isDark ? 'text-neutral-400' : 'text-slate-500'}`}>
                {currentUser?.name || '-'} ({currentUser?.role === 'SUPERADMIN' ? 'Super Admin' : 'Admin'})
              </p>
            </div>

            <button
              type="button"
              onClick={markAllNotificationsRead}
              disabled={unreadNotificationCount === 0}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono font-semibold transition-colors shrink-0 ${
                unreadNotificationCount === 0
                  ? isDark
                    ? 'text-neutral-600 cursor-not-allowed'
                    : 'text-slate-300 cursor-not-allowed'
                  : isDark
                  ? 'text-[#FF7043] hover:bg-white/5 cursor-pointer'
                  : 'text-[#F4511E] hover:bg-orange-50 cursor-pointer'
              }`}
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>{tr('Tandai Dibaca', 'Mark All Read')}</span>
            </button>
          </div>

          {/* List */}
          <div className="max-h-[380px] overflow-y-auto divide-y divide-black/5 dark:divide-white/5">
            {notifications.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <Inbox className={`w-8 h-8 mx-auto mb-2 ${isDark ? 'text-neutral-600' : 'text-slate-300'}`} />
                <p className={`text-xs font-semibold ${isDark ? 'text-neutral-300' : 'text-slate-600'}`}>
                  {tr('Belum ada notifikasi terbaru.', 'No notifications yet.')}
                </p>
                <p className={`text-[11px] font-mono mt-1 ${isDark ? 'text-neutral-500' : 'text-slate-400'}`}>
                  {tr('Semua pembaruan transaksi dan tenggat akan tampil di sini.', 'Transaction updates and due-date alerts will appear here.')}
                </p>
              </div>
            ) : (
              notifications.map((item) => {
                const isRead = readSet.has(item.id);
                const visual = getSeverityVisual(item.severity);
                const IconComp = visual.icon;
                const modLabel = MODULE_LABELS[item.module]
                  ? tr(MODULE_LABELS[item.module].id, MODULE_LABELS[item.module].en)
                  : item.module;
                const tierLabel = getTierLabel(item.tier);
                const titleText = language === 'en' ? item.titleEn || item.titleId : item.titleId || item.titleEn;
                const msgText = language === 'en' ? item.messageEn || item.messageId : item.messageId || item.messageEn;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleItemClick(item)}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors cursor-pointer border-b last:border-b-0 ${
                      isDark ? 'border-[#1E2226]' : 'border-slate-100'
                    } ${
                      !isRead
                        ? isDark
                          ? 'bg-[#F4511E]/[0.06] hover:bg-[#F4511E]/[0.11]'
                          : 'bg-orange-50/60 hover:bg-orange-50'
                        : isDark
                        ? 'hover:bg-white/[0.03]'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${visual.iconBg}`}>
                      <IconComp className="w-4 h-4" />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                          <span
                            className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded border ${
                              isDark ? 'bg-[#1D2126] border-[#2C3238] text-neutral-300' : 'bg-slate-100 border-slate-200 text-slate-600'
                            }`}
                          >
                            {modLabel}
                          </span>
                          {tierLabel && (
                            <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border ${visual.badge}`}>
                              {tierLabel}
                            </span>
                          )}
                        </div>
                        {!isRead && (
                          <span
                            className="w-2 h-2 rounded-full bg-[#F4511E] shrink-0"
                            title={tr('Belum dibaca', 'Unread')}
                          />
                        )}
                      </div>

                      <p className={`text-xs font-bold mt-1 leading-snug ${isDark ? 'text-neutral-100' : 'text-slate-900'}`}>
                        {titleText}
                      </p>
                      <p className={`text-[11px] mt-0.5 leading-relaxed ${isDark ? 'text-neutral-400' : 'text-slate-600'}`}>
                        {msgText}
                      </p>

                      <div className="flex items-center justify-between gap-2 mt-1.5">
                        <span className={`text-[10px] font-mono ${isDark ? 'text-neutral-500' : 'text-slate-400'}`}>
                          {item.dueDate
                            ? `${tr('Jatuh Tempo', 'Due')}: ${item.dueDate}`
                            : formatShortTime(item.timestamp, language)}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-mono font-semibold text-[#FF7043]">
                          <span>{tr('Buka', 'Open')}</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Footer */}
          <div
            className={`px-3 py-2.5 border-t flex items-center justify-between gap-2 ${
              isDark ? 'bg-[#181B1F] border-[#22262A]' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                navigate('/kalender');
              }}
              className={`w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                isDark
                  ? 'bg-[#14171A] border-[#2C3238] text-neutral-200 hover:border-[#F4511E] hover:text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-[#F4511E] hover:text-[#F4511E]'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 text-[#FF7043]" />
              <span>{tr('Buka Kalender Aktivitas & Jatuh Tempo', 'Open Activity & Expiry Calendar')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
