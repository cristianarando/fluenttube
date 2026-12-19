import * as ToggleGroup from '@radix-ui/react-toggle-group';

export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
  disabled?: boolean;
  title?: string;
}

interface ChoiceGroupProps<T extends string> {
  label: string;
  value: T;
  options: ReadonlyArray<ChoiceOption<T>>;
  onChange: (value: T) => void;
  onReselect?: (value: T) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

export function ChoiceGroup<T extends string>({
  label,
  value,
  options,
  onChange,
  onReselect,
  disabled,
  size = 'md',
  className = '',
}: ChoiceGroupProps<T>) {
  return (
    <ToggleGroup.Root
      type="single"
      value={value}
      disabled={disabled}
      aria-label={label}
      className={`choice-group${size === 'sm' ? ' choice-group-sm' : ''}${className ? ' ' + className : ''}`}
      onValueChange={next => {
        const option = options.find(item => item.value === next);
        if (option) onChange(option.value);
        else if (!next) onReselect?.(value);
      }}
    >
      {options.map(item => (
        <ToggleGroup.Item
          type="button"
          key={item.value}
          value={item.value}
          disabled={item.disabled}
          title={item.title}
        >
          {item.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}
