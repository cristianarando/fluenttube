import { useId, useRef, useState } from 'react';
import { ChevronDown, Mic, RefreshCw } from 'lucide-react';
import type { UseRecorderReturn } from '../hooks/useRecorder';
import { Popover } from './ui/Popover';

export function MicrophoneControls({ recorder }: { recorder: UseRecorderReturn }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const name = useId();
  const busy = ['recording', 'requesting_permission', 'stopping'].includes(recorder.state);
  const devices = (recorder.devices ?? []).filter(device => device.deviceId && device.deviceId !== 'default');
  const selected = devices.find(device => device.deviceId === recorder.deviceId);
  const label = (recorder.isRecording && recorder.activeMicrophone) || selected?.label || (recorder.deviceId && recorder.deviceId !== 'default' ? 'Saved microphone' : 'System default');
  const levelPct = Math.max(0, Math.min(100, Math.round((recorder.inputLevel || 0) * 100)));

  return (
    <div className="mic-control">
      <Popover
        open={open}
        onOpenChange={setOpen}
        triggerRef={triggerRef}
        disabled={busy}
        align="left"
        ariaLabel="Microphone input options"
        panelClassName="mic-menu"
        trigger={(props) => (
          <button
            {...props}
            type="button"
            disabled={busy}
            className="mic-trigger"
            aria-label={'Choose microphone, ' + label}
            title={'Microphone · ' + label}
          >
            <Mic size={15} />
            <span>{label}</span>
            <ChevronDown size={13} />
          </button>
        )}
      >
        <fieldset disabled={busy}>
          <legend>Microphone input</legend>
          {[{ deviceId: '', label: 'System default' }, ...devices].map((device, i) => (
            <label key={device.deviceId}>
              <input
                type="radio"
                name={name}
                checked={(recorder.deviceId === 'default' ? '' : recorder.deviceId || '') === device.deviceId}
                onChange={() => {
                  recorder.setDeviceId(device.deviceId);
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
              />
              <span>{device.label || 'Microphone ' + i}</span>
            </label>
          ))}
        </fieldset>
        <button
          type="button"
          className="quiet-button mt-2 w-full justify-start text-xs"
          disabled={busy}
          onClick={() => void recorder.refreshDevices()}
        >
          <RefreshCw size={14} /> Refresh microphones
        </button>
        {!devices.length && <p className="mt-1">Device names appear after microphone access is allowed.</p>}
      </Popover>
      {recorder.isRecording && (
        <div className="mic-level">
          <span>Input</span>
          <div
            role="meter"
            aria-label="Microphone input level"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={levelPct}
            className="w-16 h-2 rounded-full bg-background border border-border overflow-hidden"
          >
            <div
              className="h-full bg-emerald-400 transition-all duration-75"
              style={{ width: `${levelPct}%` }}
            />
          </div>
          <span className="tabular-nums">{recorder.durationSeconds.toFixed(1)} s</span>
        </div>
      )}
    </div>
  );
}
