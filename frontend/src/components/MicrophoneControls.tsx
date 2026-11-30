import { useEffect, useId, useRef } from 'react';
import { ChevronDown, Mic, RefreshCw } from 'lucide-react';
import type { UseRecorderReturn } from '../hooks/useRecorder';

export function MicrophoneControls({ recorder }: { recorder: UseRecorderReturn }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const name = useId();
  const busy = ['recording', 'requesting_permission', 'stopping'].includes(recorder.state);
  const devices = (recorder.devices ?? []).filter(device => device.deviceId && device.deviceId !== 'default');
  const selected = devices.find(device => device.deviceId === recorder.deviceId);
  const label = (recorder.isRecording && recorder.activeMicrophone) || selected?.label || (recorder.deviceId && recorder.deviceId !== 'default' ? 'Saved microphone' : 'System default');
  useEffect(() => {
    if (busy && menu.current) menu.current.open = false;
    function outside(event: PointerEvent) {
      if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false;
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || !menu.current?.open) return;
      event.preventDefault();
      menu.current.open = false;
      trigger.current?.focus();
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [busy]);

  return <div className="mic-control">
    <details ref={menu} onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) event.currentTarget.open = false;
    }}>
      <summary ref={trigger} aria-label={'Choose microphone, ' + label} title={'Microphone · ' + label}
        onClick={event => { if (busy) event.preventDefault(); }} aria-disabled={busy}>
        <Mic size={15}/><span>{label}</span><ChevronDown size={13}/>
      </summary>
      <div className="mic-menu">
        <fieldset disabled={busy}><legend>Microphone input</legend>
          {[{ deviceId: '', label: 'System default' }, ...devices].map((device, i) =>
            <label key={device.deviceId}><input type="radio" name={name} checked={(recorder.deviceId === 'default' ? '' : recorder.deviceId || '') === device.deviceId}
              onChange={() => { recorder.setDeviceId(device.deviceId); if (menu.current) menu.current.open = false; trigger.current?.focus(); }}/>
              {device.label || 'Microphone ' + i}</label>)}
        </fieldset>
        <button type="button" className="quiet-button" disabled={busy} onClick={() => void recorder.refreshDevices()}>
          <RefreshCw size={14}/> Refresh microphones
        </button>
        {!devices.length && <p>Device names appear after microphone access is allowed.</p>}
      </div>
    </details>
    {recorder.isRecording && <label className="mic-level">Input level <meter aria-label="Microphone input level" min={0} max={1} value={recorder.inputLevel || 0}/>
      <span>{recorder.durationSeconds.toFixed(1)} s</span></label>}
  </div>;
}
