import { RefObject, useEffect, useRef } from 'react';

export function useDialogFocus(
  ref: RefObject<HTMLElement>, open: boolean, onDismiss: () => void,
  initial?: RefObject<HTMLElement>, trigger?: RefObject<HTMLElement | null>,
) {
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const previous = trigger?.current ?? document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const selector = 'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary,a[href],audio[controls],[tabindex="0"]';
    if (initial?.current || !dialog.contains(document.activeElement)) {
      (initial?.current ?? dialog.querySelector<HTMLElement>(selector) ?? dialog).focus();
    }
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || dialog?.closest('[inert]') || document.querySelector('dialog[open]')) return;
      if (event.altKey && ['ArrowLeft','ArrowRight'].includes(event.key)) {
        event.preventDefault();
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        dismiss.current();
      } else if (event.key === 'Tab') {
        const controls = Array.from(dialog!.querySelectorAll<HTMLElement>(selector)).filter(el => el.getClientRects().length && !el.closest('[hidden],[inert]'));
        const first = controls[0], last = controls[controls.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
          event.preventDefault(); last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault(); first?.focus();
        }
      }
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus();
    };
  }, [ref, open, initial, trigger]);
}
