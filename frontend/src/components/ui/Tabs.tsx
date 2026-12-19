import { useRef, type ReactNode } from 'react';

export interface TabOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  controls?: string;
  id?: string;
  disabled?: boolean;
}

export interface TabsProps<T extends string> {
  label: string;
  value: T;
  options: ReadonlyArray<TabOption<T>>;
  onChange: (value: T) => void;
  className?: string;
  tabClassName?: string;
  activeTabClassName?: string;
  disabled?: boolean;
}

export function Tabs<T extends string>({
  label,
  value,
  options,
  onChange,
  className = '',
  tabClassName = '',
  activeTabClassName = '',
  disabled = false,
}: TabsProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  return (
    <div role="tablist" aria-label={label} className={className}>
      {options.map((option, index) => {
        const selected = option.value === value;
        const itemDisabled = disabled || option.disabled;
        return (
          <button
            key={option.value}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="tab"
            id={option.id}
            aria-controls={option.controls}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            disabled={itemDisabled}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => {
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
              event.preventDefault();
              const enabledIndices = options
                .map((opt, idx) => (disabled || opt.disabled ? -1 : idx))
                .filter((idx) => idx >= 0);
              if (!enabledIndices.length) return;
              const currentPos = enabledIndices.indexOf(index);
              let targetIndex = enabledIndices[0];
              if (event.key === 'Home') {
                targetIndex = enabledIndices[0];
              } else if (event.key === 'End') {
                targetIndex = enabledIndices[enabledIndices.length - 1];
              } else if (event.key === 'ArrowRight') {
                targetIndex = enabledIndices[(currentPos + 1) % enabledIndices.length];
              } else if (event.key === 'ArrowLeft') {
                targetIndex = enabledIndices[(currentPos - 1 + enabledIndices.length) % enabledIndices.length];
              }
              onChange(options[targetIndex].value);
              refs.current[targetIndex]?.focus();
            }}
            className={`${tabClassName}${selected && activeTabClassName ? ' ' + activeTabClassName : ''}`.trim()}
          >
            {option.icon}
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
