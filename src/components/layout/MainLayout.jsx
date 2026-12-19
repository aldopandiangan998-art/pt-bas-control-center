import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Calendar } from 'lucide-react';
import Header from './Header';
import Sidebar from './Sidebar';
import Footer from './Footer';
import NotificationCenter from './NotificationCenter';
import TopUtilityToggles from './TopUtilityToggles';
import { useApp } from '../../context/AppContext';
import { useData } from '../../context/DataContext';

export default function MainLayout() {
  const { isDark, language } = useApp();
  const { calendarBadge } = useData();
  const location = useLocation();
  const navigate = useNavigate();
  const tr = (id, en) => (language === 'en' ? en : id);

  return (
    <div className={`h-screen h-dvh max-h-screen flex flex-col overflow-hidden overscroll-none transition-colors ${isDark ? 'bg-[#111315] text-neutral-100' : 'bg-slate-100 text-slate-800'
      }`}>
      {/* Top Banner Header (Mobile) */}
      <Header />

      {/* Main Workspace Frame */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        <Sidebar />

        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Desktop Top Utility Bar aligned with Sidebar h-13 header */}
          <div
            className={`hidden lg:flex items-center justify-end gap-4 h-13 px-5 border-b shrink-0 relative z-20 print:hidden select-none transition-colors ${isDark ? 'bg-[#0E1012] border-[#22262A]' : 'bg-white border-slate-200'
              }`}
          >
            <div className="flex items-center gap-2.5 shrink-0">
              <TopUtilityToggles />

              <button
                type="button"
                onClick={() => navigate('/kalender')}
                title={
                  calendarBadge?.totalActiveDeadlines > 0
                    ? `${tr('Kalender Aktivitas', 'Activity Calendar')} (${calendarBadge.totalActiveDeadlines} ${tr('tenggat aktif', 'active deadlines')})`
                    : tr('Kalender Aktivitas', 'Activity Calendar')
                }
                aria-label={tr('Kalender Aktivitas', 'Activity Calendar')}
                className={`relative w-9 h-9 inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${location.pathname === '/kalender'
                  ? 'bg-[#F4511E]/15 border-[#F4511E]/60 text-[#FF7043]'
                  : isDark
                    ? 'bg-[#14171A] border-[#22262A] text-neutral-300 hover:border-[#F4511E]/60 hover:text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:border-[#F4511E]/50 hover:text-slate-900 shadow-2xs'
                  }`}
              >
                <Calendar className="w-4 h-4" />
                {calendarBadge?.totalActiveDeadlines > 0 && (
                  <span
                    className={`absolute -top-1 -right-1 inline-flex items-center justify-center min-w-[17px] h-[17px] px-1 rounded-full text-[10px] font-mono font-bold text-white shadow-sm ${calendarBadge.criticalCount > 0 ? 'bg-red-500' : 'bg-amber-500'
                      }`}
                  >
                    {calendarBadge.totalActiveDeadlines > 99 ? '99+' : calendarBadge.totalActiveDeadlines}
                  </span>
                )}
              </button>

              <NotificationCenter />
            </div>
          </div>

          <main className={`flex-1 overflow-y-auto overflow-x-hidden overscroll-none min-w-0 p-0 flex flex-col justify-between transition-colors ${isDark ? 'bg-[#111315]' : 'bg-slate-100'
            }`}>
            <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
              <AnimatePresence mode="wait">
                <motion.div
                  key={location.pathname}
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className="w-full"
                >
                  <Outlet />
                </motion.div>
              </AnimatePresence>
            </div>
            <Footer />
          </main>
        </div>
      </div>
    </div>
  );
}
