import { defaults, useReading } from '../stores/useReading';
import { ChoiceGroup } from './ChoiceGroup';

export function ReadingSettings() {
  const { reading, change, temporary } = useReading();
  return (
    <section
      className="p-5 rounded-panel bg-surface border border-border space-y-4"
      aria-labelledby="reading-heading"
    >
      <h2 id="reading-heading" className="text-xs font-bold uppercase tracking-wider">
        Reading &amp; subtitles
      </h2>
      <ChoiceGroup
        label="Reading size"
        size="sm"
        value={reading.size}
        onChange={(size) => change({ size })}
        options={[
          { value: 'standard', label: 'Standard' },
          { value: 'large', label: 'Large' },
          { value: 'larger', label: 'Larger' },
        ]}
      />
      <p className="reading-sample p-3 bg-background rounded-control">
        Hardly had we landed when the fog lifted.
      </p>
      {(
        [
          ['spacing', 'Wider word spacing'],
          ['contrast', 'High contrast'],
          ['subtitles', 'Subtitles for completed or revealed sentences'],
        ] as const
      ).map(([key, label]) => (
        <label key={key} className="flex gap-3 items-center text-sm">
          <input
            type="checkbox"
            className="w-5 h-5 shrink-0"
            checked={reading[key]}
            onChange={(event) => change({ [key]: event.target.checked })}
          />
          {label}
        </label>
      ))}
      <button className="quiet-button" onClick={() => change(defaults)}>
        Reset reading settings
      </button>
      {temporary && <p role="status">Storage unavailable. These settings last until you reload.</p>}
    </section>
  );
}
