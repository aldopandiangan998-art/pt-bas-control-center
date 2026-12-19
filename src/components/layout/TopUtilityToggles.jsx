import { useState, useRef, useEffect } from 'react';
import { Languages, ChevronDown, Moon, Sun, Check } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export default function TopUtilityToggles() {
  const { isDark, toggleTheme, language, setLanguage } = useApp();
  const [langOpen, setLangOpen] = useState(false);
  const langRef = useRef(null);
  const tr = (id, en) => (language === 'en' ? en : id);

  useEffect(() => {
    if (!langOpen) return;
    const handleOutside = (e) => {
      if (langRef.current && !langRef.current.contains(e.target)) {
        setLangOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [langOpen]);

  return (
    <div className="flex items-center gap-1.5 shrink-0">
      {/* Language Selector Dropdown (ID / EN) */}
      <div className="relative" ref={langRef}>
        <button
          type="button"
          onClick={() => setLangOpen((prev) => !prev)}
          title={tr('Ubah Bahasa', 'Change Language')}
          aria-label={tr('Ubah Bahasa', 'Change Language')}
          className={`h-9 px-3 inline-flex items-center gap-1.5 rounded-full border text-xs font-mono font-bold transition-colors cursor-pointer ${
            langOpen
              ? isDark
                ? 'bg-[#14171A] border-[#F4511E]/60 text-white'
                : 'bg-slate-100 border-[#F4511E]/50 text-slate-900'
              : isDark
                ? 'bg-transparent border-transparent text-neutral-300 hover:bg-[#14171A] hover:border-[#F4511E]/60 hover:text-white'
                : 'bg-transparent border-transparent text-slate-600 hover:bg-slate-100 hover:border-[#F4511E]/50 hover:text-slate-900'
          }`}
        >
          <Languages className={`w-4 h-4 ${isDark ? 'text-neutral-400' : 'text-slate-500'}`} />
          <span>{language === 'en' ? 'EN' : 'ID'}</span>
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${langOpen ? 'rotate-180' : ''} ${isDark ? 'text-neutral-400' : 'text-slate-500'}`} />
        </button>

        {langOpen && (
          <div
            className={`absolute right-0 top-full mt-2 z-50 w-44 rounded-2xl border shadow-xl p-1.5 space-y-1 ${
              isDark ? 'bg-[#181B1E] border-[#2A2E34]' : 'bg-white border-slate-200'
            }`}
          >
            {[
              { code: 'id', label: 'Indonesia (ID)' },
              { code: 'en', label: 'English (EN)' },
            ].map((opt) => {
              const active = language === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => {
                    setLanguage(opt.code);
                    setLangOpen(false);
                  }}
                  className={`w-full px-3 py-2 rounded-xl text-left text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
                    active
                      ? isDark
                        ? 'bg-[#F4511E]/15 text-[#FF7043]'
                        : 'bg-orange-50 text-[#F4511E]'
                      : isDark
                        ? 'text-neutral-300 hover:bg-white/5 hover:text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span>{opt.label}</span>
                  {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Dark / Light Theme Toggle */}
      <button
        type="button"
        onClick={toggleTheme}
        title={isDark ? tr('Beralih ke Mode Terang', 'Switch to Light Mode') : tr('Beralih ke Mode Gelap', 'Switch to Dark Mode')}
        aria-label={isDark ? tr('Beralih ke Mode Terang', 'Switch to Light Mode') : tr('Beralih ke Mode Gelap', 'Switch to Dark Mode')}
        className={`w-9 h-9 inline-flex items-center justify-center rounded-full border transition-colors cursor-pointer ${
          isDark
            ? 'bg-transparent border-transparent text-neutral-300 hover:bg-[#14171A] hover:border-[#F4511E]/60 hover:text-white'
            : 'bg-transparent border-transparent text-slate-600 hover:bg-slate-100 hover:border-[#F4511E]/50 hover:text-slate-900'
        }`}
      >
        {isDark ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
      </button>
    </div>
  );
}
