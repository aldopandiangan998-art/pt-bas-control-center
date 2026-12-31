import { Fragment } from 'react';
import { CheckCircle2, Clock, Lock, XCircle, ChevronRight } from 'lucide-react';
import clsx from 'clsx';
import { useApp } from '../../context/AppContext';

export default function WorkflowStageNav({
  stages = [],
  activeStageId = null,
  onSelectStage,
  ariaLabel = 'Workflow stages',
}) {
  const { isDark } = useApp();

  if (!Array.isArray(stages) || stages.length === 0) return null;

  const getStatusIcon = (status) => {
    switch (status) {
      case 'completed':
        return <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#F4511E]" />;
      case 'rejected':
        return <XCircle className="w-3.5 h-3.5 shrink-0 text-[#F4511E]" />;
      case 'active':
        return <Clock className="w-3.5 h-3.5 shrink-0 text-[#F4511E]" />;
      case 'pending':
        return (
          <Clock
            className={clsx(
              'w-3.5 h-3.5 shrink-0',
              isDark ? 'text-[#FF8A65]' : 'text-[#C2410C]'
            )}
          />
        );
      case 'locked':
      default:
        return (
          <Lock
            className={clsx(
              'w-3.5 h-3.5 shrink-0',
              isDark ? 'text-neutral-500' : 'text-slate-400'
            )}
          />
        );
    }
  };

  const getButtonClasses = (status, isSelected) => {
    const base =
      'group inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-left transition-all cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F4511E]/40';

    const ring = isSelected ? 'ring-1 ring-[#F4511E]/45' : '';

    if (status === 'active' || status === 'rejected') {
      return clsx(
        base,
        ring,
        isDark
          ? 'bg-[#F4511E]/8 border-[#F4511E]/45 text-white hover:bg-[#F4511E]/14 hover:border-[#F4511E]/65'
          : 'bg-[#F4511E]/5 border-[#F4511E]/40 text-slate-900 hover:bg-[#F4511E]/10 hover:border-[#F4511E]/60'
      );
    }

    if (status === 'completed') {
      return clsx(
        base,
        ring,
        isDark
          ? 'bg-[#121518] border-[#252A32] text-neutral-200 hover:border-[#3A414D] hover:bg-[#1A1E24]'
          : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-100/70'
      );
    }

    if (status === 'pending') {
      return clsx(
        base,
        ring,
        isDark
          ? 'bg-[#121518] border-[#2E343E] text-neutral-200 hover:border-[#F4511E]/40 hover:bg-[#1A1E24]'
          : 'bg-white border-slate-200 text-slate-700 hover:border-[#F4511E]/40 hover:bg-slate-100/70'
      );
    }

    // locked
    return clsx(
      base,
      ring,
      isDark
        ? 'bg-[#121518]/60 border-[#22272F] text-neutral-500 hover:text-neutral-300 hover:border-[#343A44]'
        : 'bg-white/70 border-slate-200/80 text-slate-400 hover:text-slate-600 hover:border-slate-300'
    );
  };

  const getStageLabelClasses = (status) => {
    if (status === 'active' || status === 'rejected' || status === 'pending') {
      return isDark ? 'text-[#FF8A65]' : 'text-[#C2410C]';
    }
    if (status === 'completed') {
      return isDark ? 'text-neutral-400' : 'text-slate-500';
    }
    return isDark ? 'text-neutral-500' : 'text-slate-400';
  };

  return (
    <nav
      aria-label={ariaLabel}
      className={clsx(
        'px-4 py-2 border-b overflow-x-auto transition-colors',
        isDark ? 'bg-[#181B1E] border-[#24282C]' : 'bg-slate-50 border-slate-200'
      )}
    >
      <div className="flex items-center gap-1.5 min-w-max">
        {stages.map((stage, idx) => {
          const isSelected = activeStageId === stage.id;
          return (
            <Fragment key={stage.id}>
              {idx > 0 && (
                <ChevronRight
                  className={clsx(
                    'w-3.5 h-3.5 shrink-0',
                    isDark ? 'text-neutral-600' : 'text-slate-300'
                  )}
                  aria-hidden="true"
                />
              )}
              <button
                type="button"
                data-testid={stage.testId}
                onClick={() => onSelectStage && onSelectStage(stage.id)}
                className={getButtonClasses(stage.status, isSelected)}
              >
                {getStatusIcon(stage.status)}
                <span className="inline-flex items-baseline gap-1.5 whitespace-nowrap">
                  <span
                    className={clsx(
                      'text-[10px] font-bold uppercase tracking-wider',
                      getStageLabelClasses(stage.status)
                    )}
                  >
                    {stage.stageLabel}
                  </span>
                  <span
                    className={clsx(
                      'text-[10px]',
                      isDark ? 'text-neutral-600' : 'text-slate-300'
                    )}
                    aria-hidden="true"
                  >
                    ·
                  </span>
                  <span className="text-[11px] font-semibold">{stage.title}</span>
                </span>
              </button>
            </Fragment>
          );
        })}
      </div>
    </nav>
  );
}
