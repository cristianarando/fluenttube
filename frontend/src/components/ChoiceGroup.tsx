import * as ToggleGroup from '@radix-ui/react-toggle-group';

interface ChoiceGroupProps<T extends string> {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (value: T) => void;
  onReselect?: (value:T) => void;
  disabled?: boolean;
  className?: string;
}
export function ChoiceGroup<T extends string>({label, value, options, onChange, onReselect, disabled, className = ''}: ChoiceGroupProps<T>) {
  return <ToggleGroup.Root type="single" value={value} disabled={disabled} aria-label={label}
    className={'choice-group ' + className} onValueChange={next => {
      const option = options.find(item => item.value === next);
      if (option) onChange(option.value);
      else if (!next) onReselect?.(value);
    }}>
    {options.map(item => <ToggleGroup.Item type="button" key={item.value} value={item.value}>{item.label}</ToggleGroup.Item>)}
  </ToggleGroup.Root>;
}
