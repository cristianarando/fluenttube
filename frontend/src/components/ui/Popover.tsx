import { useEffect, useRef, type ReactNode, type RefObject } from 'react';

export interface PopoverTriggerProps {
  ref: RefObject<HTMLButtonElement>;
  'aria-expanded': boolean;
  'aria-haspopup': 'dialog' | 'menu' | 'listbox';
  onClick: () => void;
}

export interface PopoverProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: (props: PopoverTriggerProps) => ReactNode;
  children: ReactNode;
  align?: 'left' | 'right';
  className?: string;
  panelClassName?: string;
  disabled?: boolean;
  ariaLabel?: string;
  hasPopup?: 'dialog' | 'menu' | 'listbox';
  triggerRef?: RefObject<HTMLButtonElement>;
}

export function Popover({
  open,
  onOpenChange,
  trigger,
  children,
  align = 'left',
  className = '',
  panelClassName = '',
  disabled = false,
  ariaLabel,
  hasPopup = 'dialog',
  triggerRef: externalTriggerRef,
}: PopoverProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const internalTriggerRef = useRef<HTMLButtonElement>(null);
  const triggerRef = externalTriggerRef ?? internalTriggerRef;

  useEffect(() => {
    if (disabled && open) onOpenChange(false);
    if (!open) return;

    function onPointerDown(event: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        onOpenChange(false);
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onOpenChange(false);
      triggerRef.current?.focus();
    }

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, disabled, onOpenChange]);

  return (
    <div
      ref={containerRef}
      className={`relative inline-flex${className ? ' ' + className : ''}`}
      onBlur={(event) => {
        if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) {
          onOpenChange(false);
        }
      }}
    >
      {trigger({
        ref: triggerRef,
        'aria-expanded': open,
        'aria-haspopup': hasPopup,
        onClick: () => {
          if (!disabled) onOpenChange(!open);
        },
      })}
      {open && (
        <div
          role={hasPopup === 'dialog' ? 'dialog' : undefined}
          aria-label={ariaLabel}
          className={`popover-panel ${align === 'right' ? 'right-0' : 'left-0'}${panelClassName ? ' ' + panelClassName : ''}`}
        >
          {children}
        </div>
      )}
    </div>
  );
}
