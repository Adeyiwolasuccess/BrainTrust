import { Fragment, type ReactNode } from 'react';

export interface PageHeaderStat {
  label: string;
  value: string | number;
  emphasis?: 'default' | 'warn' | 'danger';
  onClick?: () => void;
}

export interface PageHeaderProps {
  title: string;
  badge?: ReactNode;
  stats?: PageHeaderStat[];
  secondaryActions?: ReactNode;
  primaryAction?: ReactNode;
}

export function PageHeader({
  title,
  badge,
  stats,
  secondaryActions,
  primaryAction,
}: PageHeaderProps) {
  const hasStats = Boolean(stats && stats.length > 0);
  const hasActions = Boolean(secondaryActions || primaryAction);

  return (
    <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[var(--bt-border)]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-[28px] leading-[1.2] font-bold tracking-tight text-[var(--bt-text)]">
            {title}
          </h1>
          {badge}
        </div>

        {hasStats && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[var(--bt-text-muted)]">
            {stats!.map((stat, idx) => {
              const valueColor = stat.emphasis === 'warn'
                ? 'var(--bt-warn)'
                : stat.emphasis === 'danger'
                  ? 'var(--bt-danger)'
                  : 'var(--bt-text)';

              const content = (
                <>
                  <span className="font-mono font-semibold tabular-nums" style={{ color: valueColor }}>
                    {stat.value}
                  </span>
                  {stat.label && <span className="ml-1">{stat.label}</span>}
                </>
              );

              return (
                <Fragment key={`${stat.label}-${idx}`}>
                  {idx > 0 && <span aria-hidden="true" className="text-[var(--bt-border-strong)]">·</span>}
                  {stat.onClick ? (
                    <button
                      type="button"
                      onClick={stat.onClick}
                      className="inline-flex items-baseline hover:text-[var(--bt-text)] transition-colors cursor-pointer"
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
    </header>
  );
}
