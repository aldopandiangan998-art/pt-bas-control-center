/**
 * Reusable unified filter pill/tab bar used across list pages
 * (RO, CO, Jurnal, Invoice, Approval) for consistent UI.
 */
export default function FilterTabs({
  tabs = [],
  activeKey,
  onChange,
  isDark = true,
  className = '',
}) {
  return (
    <div
      className={`inline-flex flex-wrap items-center gap-1.5 p-1 rounded-xl border ${
        isDark
          ? 'bg-[#0F1215] border-[#22262A]'
          : 'bg-slate-100/90 border-slate-200'
      } ${className}`}
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = activeKey === tab.key;
        return (
          <button
            key={tab.key}
            type="button"
            onClick={() => onChange(tab.key)}
            className={`h-8 px-3 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              isActive
                ? 'bg-[#F4511E] text-white shadow-xs'
                : isDark
                  ? 'text-neutral-400 hover:text-neutral-100 hover:bg-white/5'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
            }`}
          >
            {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
            <span>{tab.label}</span>
            {typeof tab.count === 'number' && (
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono tabular-nums leading-none ${
                  isActive
                    ? 'bg-black/20 text-white'
                    : isDark
                      ? 'bg-white/5 text-neutral-400'
                      : 'bg-slate-200/80 text-slate-600'
                }`}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
