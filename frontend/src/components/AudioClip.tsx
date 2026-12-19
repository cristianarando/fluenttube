import { useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type Ref } from 'react';
import { Pause, Play, RefreshCw, Repeat2, Volume2, VolumeX } from 'lucide-react';
import { ChoiceGroup } from './ChoiceGroup';
import { Popover } from './ui/Popover';

const rates = [{value:'0.75', label:'0.75×'}, {value:'1', label:'1×'}, {value:'1.25', label:'1.25×'}];
function time(seconds: number) {
  return seconds < 10 ? seconds.toFixed(1) + 's' : Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}
export interface ClipPlayback { restart: () => void; pause: () => void }
interface ClipProps {
  playbackRef?: Ref<ClipPlayback>;
  onListen?: () => void;
  src: string;
  label: string;
  practice?: boolean;
  quiz?: boolean;
  disabled?: boolean;
  onEnded?: () => void;
}

export function AudioClip(props: ClipProps) {
  return <ClipPlayer key={props.src} {...props}/>;
}

function ClipPlayer({src, label, practice = false, quiz = false, disabled, onEnded, playbackRef, onListen}: ClipProps) {
  const media = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [rate, setRate] = useState('1');
  const [loop, setLoop] = useState(false);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [volumeOpen, setVolumeOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const player = media.current;
    return () => { if (player && !player.paused) player.pause(); };
  }, []);
  useEffect(() => { if (disabled && media.current && !media.current.paused) media.current.pause(); }, [disabled]);
  function start(restart = false) {
    const player = media.current;
    if (!player || disabled) return;
    if (failed) { player.load(); setFailed(false); }
    if (restart || player.ended) player.currentTime = 0;
    void player.play().catch(error => { if (error.name !== 'AbortError') setFailed(true); });
  }
  useImperativeHandle(playbackRef, () => ({
    restart: () => start(true),
    pause: () => { if (media.current && !media.current.paused) media.current.pause(); },
  }));
  function play() {
    if (media.current && !media.current.paused) media.current.pause();
    else {
      start();
      onListen?.();
    }
  }

  return <div className="audio-clip">
    <audio hidden ref={media} aria-label={label} src={src} preload="none" loop={loop} muted={muted}
      onDurationChange={event => { const n = event.currentTarget.duration; setDuration(Number.isFinite(n) ? n : 0); }}
      onTimeUpdate={event => setElapsed(event.currentTarget.currentTime)}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
      onEnded={() => { setPlaying(false); onEnded?.(); }} onError={() => { setPlaying(false); setFailed(true); }}/>
    <div className="clip-line">
      <button type="button" className="clip-play" disabled={disabled} onClick={play}
        aria-label={(playing ? 'Pause ' : failed ? 'Retry ' : 'Play ') + label}>
        {playing ? <Pause size={16}/> : failed ? <RefreshCw size={16}/> : <Play size={16}/>}
        <span>{label}</span>
      </button>
      <span className="clip-time">{duration ? time(elapsed) + ' / ' + time(duration) : '—'}</span>
      <Popover
        open={volumeOpen}
        onOpenChange={setVolumeOpen}
        align="right"
        ariaLabel={'Volume for ' + label}
        panelClassName="clip-volume-popover"
        trigger={(props) => (
          <button
            {...props}
            className="clip-icon"
            type="button"
            title={muted ? 'Unmute / volume' : 'Volume'}
            aria-label={(muted ? 'Unmute ' : 'Mute ') + label}
            onClick={() => {
              if (!volume && media.current) {
                media.current.volume = 1;
                setVolume(1);
              }
              setMuted(!muted);
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              setVolumeOpen(!volumeOpen);
            }}
            onPointerEnter={() => setVolumeOpen(true)}
          >
            {muted ? <VolumeX size={16}/> : <Volume2 size={16}/>}
          </button>
        )}
      >
        <input
          className="clip-volume"
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={muted ? 0 : volume}
          aria-label={'Volume for ' + label}
          onChange={event => {
            const v = Number(event.target.value);
            if (media.current) media.current.volume = v;
            setVolume(v);
            setMuted(v === 0);
          }}
        />
        <span className="text-[10px] font-mono text-text-secondary tabular-nums w-8 text-right">
          {Math.round((muted ? 0 : volume) * 100)}%
        </span>
      </Popover>
    </div>
    {quiz ? <progress className="clip-progress" aria-label={'Progress of ' + label} max={duration || 1} value={elapsed}/> :
      <input type="range" className="clip-seek" data-unloaded={!duration ? 'true' : undefined} min={0} max={duration || 1} step={0.01} value={Math.min(elapsed, duration)}
        disabled={!duration || disabled} aria-label={'Seek in ' + label} aria-valuetext={time(elapsed)}
        style={{'--played': (duration ? elapsed / duration * 100 : 0) + '%'} as CSSProperties}
        onChange={event => { const t = Number(event.target.value); if (media.current) media.current.currentTime = t; setElapsed(t); }}/>}
    {practice && <div className="clip-settings">
      <ChoiceGroup label={'Playback speed for ' + label} value={rate} options={rates} onChange={v => {
        if (media.current) {
          media.current.defaultPlaybackRate = Number(v);
          media.current.playbackRate = Number(v);
        }
        setRate(v);
      }}/>
      <button type="button" className="clip-repeat" aria-pressed={loop} onClick={() => setLoop(!loop)}><Repeat2 size={15}/> Loop</button>
    </div>}
    {failed && <p role="status" className="text-xs text-text-secondary">Audio unavailable. Press retry to load it again.</p>}
  </div>;
}
