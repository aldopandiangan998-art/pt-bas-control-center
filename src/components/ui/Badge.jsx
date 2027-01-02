import clsx from 'clsx';

const VARIANT_CLASSES = {
  success: 'status-pill-success',
  warning: 'status-pill-warning',
  error: 'status-pill-danger',
  danger: 'status-pill-danger',
  info: 'status-pill-info',
  primary: 'status-pill-primary',
  timber: 'status-pill-warning',
  purple: 'status-pill-purple',
  neutral: 'status-pill-neutral',
};

const SIZES = {
  xs: 'px-2 py-0.5 text-[10px]',
  sm: 'px-2.5 py-0.5 text-[11px]',
  md: 'px-3 py-1 text-xs',
};

export default function Badge({
  children,
  variant = 'neutral',
  size = 'sm',
  className = '',
  dot = false,
}) {
  const variantClass = VARIANT_CLASSES[variant] || VARIANT_CLASSES.neutral;
  const sizeClass = SIZES[size] || SIZES.sm;

  return (
    <span className={clsx('status-pill transition-colors', variantClass, sizeClass, className)}>
      {dot && (
        <span
          className={clsx('w-1.5 h-1.5 rounded-full shrink-0', {
            'bg-emerald-500': variant === 'success',
            'bg-amber-500': variant === 'warning' || variant === 'timber',
            'bg-rose-500': variant === 'error' || variant === 'danger',
            'bg-blue-500': variant === 'info',
            'bg-purple-500': variant === 'purple',
            'bg-slate-400': variant === 'neutral',
            'bg-[#C2410C]': variant === 'primary',
          })}
        />
      )}
      {children}
    </span>
  );
}
