import { Fragment, type ReactNode } from 'react';

export interface PageHeaderStat {
  label: string;
  value: string | number;
  emphasis?: 'default' | 'warn' | 'danger';
  onClick?: () => void;
}

export interface PageHeaderProps {
  title: string;
  greeting?: string;
  badge?: ReactNode;
  stats?: PageHeaderStat[];
  progressPct?: number;
  secondaryActions?: ReactNode;
  primaryAction?: ReactNode;
}

export function PageHeader({
  title,
  greeting,
  badge,
  stats,
  progressPct,
  secondaryActions,
  primaryAction,
}: PageHeaderProps) {
  const hasStats = Boolean((stats && stats.length > 0) || greeting);
  const hasActions = Boolean(secondaryActions || primaryAction);
  const clampedPct = typeof progressPct === 'number'
    ? Math.max(0, Math.min(100, Math.round(progressPct)))
    : null;

  return (
    <header className="relative flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[var(--bt-border)] min-w-0">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <h1 className="text-[1.75rem] leading-[1.2] font-bold tracking-[-0.025em] text-[var(--bt-text)] break-words">
            {title}
          </h1>
          {badge}
        </div>

        {hasStats && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[var(--bt-text-muted)]">
            {greeting && (
              <span className="truncate">{greeting}</span>
            )}
            {stats?.map((stat, idx) => {
              const valueColor = stat.emphasis === 'warn'
                ? 'var(--bt-warn)'
                : stat.emphasis === 'danger'
                  ? 'var(--bt-danger)'
                  : 'var(--bt-text)';

              const showSep = idx > 0 || Boolean(greeting);

              const content = (
                <>
                  <span className="font-semibold tabular-nums" style={{ color: valueColor }}>
                    {stat.value}
                  </span>
                  {stat.label && <span className="ml-1">{stat.label}</span>}
                </>
              );

              return (
                <Fragment key={`${stat.label}-${idx}`}>
                  {showSep && <span aria-hidden="true" className="text-[var(--bt-border-strong)]">·</span>}
                  {stat.onClick ? (
                    <button
                      type="button"
                      onClick={stat.onClick}
                      className="inline-flex items-baseline hover:text-[var(--bt-text)] transition-colors duration-150 cursor-pointer"
                    >
                      {content}
                    </button>
                  ) : (
                    <span className="inline-flex items-baseline">{content}</span>
                  )}
                </Fragment>
              );
            })}
          </div>
        )}
      </div>

      {hasActions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {secondaryActions}
          {primaryAction}
        </div>
      )}

      {clampedPct !== null && (
        <div
          className="absolute inset-x-0 -bottom-px h-[2px] pointer-events-none"
          role="progressbar"
          aria-valuenow={clampedPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Daily progress"
        >
          <div
            className="h-full bg-[var(--bt-accent)] transition-[width] duration-300 ease-out"
            style={{ width: `${clampedPct}%` }}
          />
        </div>
      )}
    </header>
  );
}
