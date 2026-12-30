import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from 'react';
import { X } from 'lucide-react';

export function ModalDialog({
  open,
  title,
  onClose,
  maxWidth = '34rem',
  headerExtra,
  footer,
  dismissible = true,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  maxWidth?: string;
  headerExtra?: ReactNode;
  footer?: ReactNode;
  dismissible?: boolean;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Progressive fallback for light-dismiss where <dialog closedby="any"> is unsupported
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !dismissible) return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
    };

    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, [dismissible]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="bt-dialog"
      style={{ '--bt-dialog-max-w': maxWidth } as CSSProperties}
      {...({ closedby: dismissible ? 'any' : 'none' } as Record<string, string>)}
      onCancel={(e) => {
        if (!dismissible) {
          e.preventDefault();
          return;
        }
        e.preventDefault();
        onClose();
      }}
      onClose={() => {
        const dialog = dialogRef.current;
        if (dialog) dialog.returnValue = '';
        if (open) onClose();
      }}
    >
      <div className="px-6 py-4 border-b border-[var(--bt-border)] flex items-center justify-between gap-3 shrink-0">
        <h1 id={titleId} className="bt-display text-[1.45rem] leading-tight font-medium tracking-[-0.02em] min-w-0 truncate">
          {title}
        </h1>
        <div className="flex items-center gap-2 shrink-0">
          {headerExtra}
          {dismissible && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-[10px] text-[var(--bt-text-muted)] hover:text-[var(--bt-text)] hover:bg-[var(--bt-surface-2)] cursor-pointer transition-[background-color,color] duration-150"
              aria-label={`Close ${title}`}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="p-6 overflow-y-auto flex-1 min-h-0">
        {open ? children : null}
      </div>

      {footer && (
        <div className="px-6 py-3.5 border-t border-[var(--bt-border)] bg-[var(--bt-surface-2)] flex flex-wrap items-center justify-between gap-2 shrink-0">
          {footer}
        </div>
      )}
    </dialog>
  );
}
