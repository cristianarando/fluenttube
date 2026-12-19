import { useId, useRef, type ReactNode } from 'react';
import { useDialogFocus } from '../../hooks/useDialogFocus';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'danger' | 'accent';
  pending?: boolean;
  error?: string | null;
  icon?: ReactNode;
  confirmIcon?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'danger',
  pending = false,
  error,
  icon,
  confirmIcon,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useDialogFocus(dialogRef, open, () => {
    if (!pending) onCancel();
  });

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-[1px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !pending) onCancel();
      }}
    >
      <section
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="w-full max-w-md rounded-2xl border border-border-subtle bg-surface p-6 shadow-2xl"
      >
        {icon && (
          <div
            className={`mb-4 flex h-11 w-11 items-center justify-center rounded-xl ${
              tone === 'danger' ? 'bg-danger/10 text-danger' : 'bg-accent/15 text-accent'
            }`}
          >
            {icon}
          </div>
        )}
        <h2 id={titleId} className="text-xl font-semibold text-text-primary">
          {title}
        </h2>
        <p id={descriptionId} className="mt-3 text-sm leading-relaxed text-text-secondary">
          {description}
        </p>
        {error && (
          <p role="alert" className="mt-4 text-sm text-danger">
            {error}
          </p>
        )}
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            className="secondary-button justify-center"
            onClick={onCancel}
            disabled={pending}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={
              tone === 'danger'
                ? 'inline-flex items-center justify-center gap-2 rounded-xl bg-danger px-4 py-2.5 text-sm font-semibold text-background hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger disabled:opacity-60'
                : 'primary-button justify-center'
            }
            onClick={onConfirm}
            disabled={pending}
          >
            {confirmIcon}
            {confirmLabel}
          </button>
        </div>
      </section>
    </div>
  );
}
