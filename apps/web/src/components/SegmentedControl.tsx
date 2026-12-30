import type { KeyboardEvent, ReactNode } from 'react';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  title?: string;
  dotColor?: string;
  disabled?: boolean;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'sm',
  fullWidth = false,
  className = '',
  mode = 'radiogroup',
}: {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  fullWidth?: boolean;
  className?: string;
  mode?: 'radiogroup' | 'tablist';
}) {
  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const enabledIndices = options
      .map((opt, idx) => (opt.disabled ? -1 : idx))
      .filter((idx) => idx >= 0);
    if (enabledIndices.length <= 1) return;

    const currentPos = enabledIndices.indexOf(index);
    if (currentPos < 0) return;

    let nextIndex: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      nextIndex = enabledIndices[(currentPos + 1) % enabledIndices.length] ?? null;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      nextIndex = enabledIndices[(currentPos - 1 + enabledIndices.length) % enabledIndices.length] ?? null;
    } else if (e.key === 'Home') {
      nextIndex = enabledIndices[0] ?? null;
    } else if (e.key === 'End') {
      nextIndex = enabledIndices[enabledIndices.length - 1] ?? null;
    }

    if (nextIndex !== null) {
      e.preventDefault();
      const targetOpt = options[nextIndex];
      if (targetOpt) {
        onChange(targetOpt.value);
        const container = e.currentTarget.parentElement;
        const buttons = container?.querySelectorAll<HTMLButtonElement>('button');
        buttons?.[nextIndex]?.focus();
      }
    }
  };

  const padClass = size === 'md' ? 'px-3 py-2' : 'px-2.5 py-1.5';
  const itemRole = mode === 'tablist' ? 'tab' : 'radio';

  return (
    <div
      role={mode}
      aria-label={ariaLabel}
      className={`bt-segmented ${fullWidth ? 'w-full' : ''} ${className}`}
    >
      {options.map((opt, idx) => {
        const active = opt.value === value;
        const stateProp = mode === 'tablist'
          ? { 'aria-selected': active }
          : { 'aria-checked': active };

        return (
          <button
            key={opt.value}
            type="button"
            role={itemRole}
            {...stateProp}
            tabIndex={active ? 0 : -1}
            disabled={opt.disabled}
            title={opt.title}
            data-active={active ? 'true' : 'false'}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`bt-segmented-item ${padClass} ${fullWidth ? 'flex-1' : ''} min-w-0`}
          >
            {opt.dotColor && (
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: opt.dotColor }}
                aria-hidden="true"
              />
            )}
            {opt.icon}
            <span className="truncate">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
