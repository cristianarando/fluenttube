export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  disabled?: boolean;
  className?: string;
  id?: string;
}

export function Switch({
  checked,
  onChange,
  label,
  ariaLabel,
  size = 'md',
  disabled = false,
  className = '',
  id,
}: SwitchProps) {
  return (
    <label
      className={`inline-flex items-center gap-2 select-none ${
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
      }${className ? ' ' + className : ''}`}
    >
      <input
        id={id}
        type="checkbox"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className={size === 'sm' ? 'settings-toggle settings-toggle-sm' : 'settings-toggle'}
      />
      {label && <span className={size === 'sm' ? 'text-[11px] text-text-secondary' : 'text-xs text-slate-300'}>{label}</span>}
    </label>
  );
}
