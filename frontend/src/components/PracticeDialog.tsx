import { useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useDialogFocus } from '../hooks/useDialogFocus';

export function PracticeDialog({ title, onClose, children }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLElement>(null);
  useDialogFocus(panel, true, onClose);

  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3">
    <section ref={panel} role="dialog" aria-modal="true" aria-label={title}
      className="practice-dialog w-full max-w-2xl bg-surface rounded-panel border border-border max-h-[92dvh] overflow-auto">
      <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-border px-4 py-2 bg-surface">
        <h2 className="text-lg font-semibold">{title}</h2>
        <button type="button" aria-label="Close practice" className="quiet-button" onClick={onClose}><X size={18}/></button>
      </header>
      <div className="space-y-4 p-4 sm:p-6 text-sm">{children}</div>
    </section>
  </div>;
}
