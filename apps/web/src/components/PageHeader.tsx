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
    <header className="relative flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[var(--bt-border)] min-w-0">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <h1 className="bt-display text-[clamp(1.9rem,1.45rem+1.35vw,2.6rem)] leading-[1.08] font-medium tracking-[-0.025em] text-[var(--bt-text)] break-words">
            {title}
          </h1>
          {badge}
        </div>

        {hasStats && (
          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-[var(--bt-text-muted)]">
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
        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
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
            className="h-full bg-[var(--bt-accent)] transition-[width] duration-300 ease-out rounded-full"
            style={{
              width: `${clampedPct}%`,
              boxShadow: clampedPct > 0 ? '0 0 10px var(--bt-accent-glow)' : undefined,
            }}
          />
        </div>
      )}
    </header>
  );
}
