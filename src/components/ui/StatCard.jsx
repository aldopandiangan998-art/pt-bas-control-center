import clsx from 'clsx';

const TONE_STYLES = {
  emerald: {
    accentBar: 'from-emerald-500/80 via-emerald-400 to-emerald-500/40',
    glow: 'bg-emerald-500/15 group-hover:bg-emerald-500/25',
    iconBox: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25',
    valueText: 'text-emerald-400',
    badgeText: 'text-emerald-300',
    progressBar: 'bg-emerald-500',
    watermark: 'text-emerald-400',
  },
  amber: {
    accentBar: 'from-amber-500/80 via-amber-400 to-amber-500/40',
    glow: 'bg-amber-500/15 group-hover:bg-amber-500/25',
    iconBox: 'bg-amber-500/10 text-amber-400 border-amber-500/25',
    valueText: 'text-amber-400',
    badgeText: 'text-amber-300',
    progressBar: 'bg-amber-500',
    watermark: 'text-amber-400',
  },
  rose: {
    accentBar: 'from-rose-500/80 via-rose-400 to-rose-500/40',
    glow: 'bg-rose-500/15 group-hover:bg-rose-500/25',
    iconBox: 'bg-rose-500/10 text-rose-400 border-rose-500/25',
    valueText: 'text-rose-400',
    badgeText: 'text-rose-300',
    progressBar: 'bg-rose-500',
    watermark: 'text-rose-400',
  },
  primary: {
    accentBar: 'from-[#F4511E]/90 via-orange-400 to-[#F4511E]/40',
    glow: 'bg-[#F4511E]/15 group-hover:bg-[#F4511E]/25',
    iconBox: 'bg-[#F4511E]/10 text-[#F4511E] border-[#F4511E]/25',
    valueText: 'text-[#F4511E]',
    badgeText: 'text-orange-300',
    progressBar: 'bg-[#F4511E]',
    watermark: 'text-[#F4511E]',
  },
  blue: {
    accentBar: 'from-blue-500/80 via-sky-400 to-blue-500/40',
    glow: 'bg-blue-500/15 group-hover:bg-blue-500/25',
    iconBox: 'bg-blue-500/10 text-blue-400 border-blue-500/25',
    valueText: 'text-blue-400',
    badgeText: 'text-blue-300',
    progressBar: 'bg-blue-500',
    watermark: 'text-blue-400',
  },
  purple: {
    accentBar: 'from-purple-500/80 via-fuchsia-400 to-purple-500/40',
    glow: 'bg-purple-500/15 group-hover:bg-purple-500/25',
    iconBox: 'bg-purple-500/10 text-purple-400 border-purple-500/25',
    valueText: 'text-purple-300',
    badgeText: 'text-purple-300',
    progressBar: 'bg-purple-500',
    watermark: 'text-purple-400',
  },
};

export default function StatCard({
  title,
  value,
  subtitle,
  badgeText,
  icon: Icon,
  tone = 'primary',
  progress,
  className = '',
}) {
  const styles = TONE_STYLES[tone] || TONE_STYLES.primary;
  const clampedProgress =
    typeof progress === 'number' && Number.isFinite(progress)
      ? Math.max(0, Math.min(100, progress))
      : null;

  return (
    <div
      className={clsx(
        'relative overflow-hidden group rounded-xl border border-[#22262A] hover:border-[#323842] bg-gradient-to-br from-[#181B20] to-[#121417] p-4 transition-all duration-200 shadow-sm hover:shadow-md',
        className
      )}
    >
      {/* Top Accent Bar */}
      <div
        className={clsx(
          'absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r opacity-85 group-hover:opacity-100 transition-opacity',
          styles.accentBar
        )}
      />

      {/* Subtle Corner Glow */}
      <div
        className={clsx(
          'pointer-events-none absolute -top-8 -right-8 w-24 h-24 rounded-full blur-2xl transition-colors duration-300',
          styles.glow
        )}
      />

      {/* Watermark Icon */}
      {Icon && (
        <Icon
          aria-hidden="true"
          className={clsx(
            'pointer-events-none absolute -bottom-3 -right-3 w-16 h-16 opacity-[0.045] group-hover:opacity-[0.075] transition-opacity duration-300',
            styles.watermark
          )}
        />
      )}

      <div className="relative z-10 flex items-center justify-between gap-2">
        <span className="text-[11px] font-mono text-neutral-400 uppercase tracking-wider truncate">
          {title}
        </span>
        {Icon && (
          <span className={clsx('p-1.5 rounded-lg border shrink-0', styles.iconBox)}>
            <Icon className="w-4 h-4" />
          </span>
        )}
      </div>

      <div className="relative z-10 mt-2.5 flex items-baseline gap-2">
        <span className={clsx('text-2xl font-black font-mono tabular-nums', styles.valueText)}>
          {value}
        </span>
        {badgeText && (
          <span className={clsx('text-xs font-medium', styles.badgeText)}>
            {badgeText}
          </span>
        )}
      </div>

      {subtitle && (
        <p className="relative z-10 text-xs text-neutral-400 mt-1 leading-relaxed">
          {subtitle}
        </p>
      )}

      {clampedProgress !== null && (
        <div className="relative z-10 mt-3 h-1 w-full rounded-full bg-[#22262A] overflow-hidden">
          <div
            className={clsx('h-full rounded-full transition-all duration-300', styles.progressBar)}
            style={{ width: `${clampedProgress}%` }}
          />
        </div>
      )}
    </div>
  );
}
