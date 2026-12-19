import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { AudioClip } from '../src/components/AudioClip';
import catalog from '../../backend/app/content/phonetics.json';
import type { Diagram } from '../src/components/ArticulationPlate';
import { soundInventory, wordSteps } from '../src/components/articulationMotion';
import { WordMovement } from '../src/components/WordMovement';
import { MicrophoneControls } from '../src/components/MicrophoneControls';
import { ProsodyPanel } from '../src/components/ProsodyPanel';
import type { UseRecorderReturn } from '../src/hooks/useRecorder';
import type { AcousticFeatures } from '../src/api/types';

it('lets a learner inspect the distinct gestures in ship with reduced motion', () => {
  const inventory=soundInventory(catalog.lessons as {ipa:string;diagram:Diagram}[]);
  const {container} = render(<WordMovement word="ship" steps={wordSteps('ship',inventory)} reducedMotion/>);
  const tongue = () => container.querySelector('[data-articulator="tongue"]')!.getAttribute('d');
  const sh = tongue();
  fireEvent.click(screen.getByRole('radio',{name:'ɪ'}));
  expect(tongue()).not.toBe(sh);
  expect(screen.getByRole('img')).toHaveAccessibleName(/phase \/ɪ\//);
  fireEvent.click(screen.getByRole('radio',{name:'p'}));
  expect(screen.getByText(/Bring both lips together/)).toBeVisible();
});

it('keeps the selected microphone beside Record and restores keyboard focus after changing it', () => {
  const setDeviceId = vi.fn();
  const recorder = {state:'idle',deviceId:'', devices:[{deviceId:'desk',label:'Desktop USB'}],setDeviceId} as unknown as UseRecorderReturn;
  render(<MicrophoneControls recorder={recorder}/>);
  const trigger = screen.getByLabelText('Choose microphone, System default');
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(trigger);
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(screen.getByRole('radio',{name:'Desktop USB'}));
  expect(setDeviceId).toHaveBeenCalledWith('desk');
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(trigger).toHaveFocus();
});

it('applies playback controls to the clip and prevents seeking through a blind exercise', () => {
  const {rerender} = render(<AudioClip src="/example" label="Ship" practice/>);
  const audio = screen.getByLabelText('Ship') as HTMLAudioElement;
  fireEvent.click(screen.getByRole('radio',{name:'0.75×'}));
  expect(audio.playbackRate).toBe(.75);
  fireEvent.click(screen.getByRole('button',{name:'Loop'}));
  expect(audio.loop).toBe(true);
  fireEvent.play(audio);
  expect(screen.getByRole('button',{name:'Pause Ship'})).toBeVisible();
  const ended = vi.fn();
  rerender(<AudioClip src="/quiz" label="Mystery" quiz onEnded={ended}/>);
  expect(screen.queryByLabelText('Seek in Mystery')).toBeNull();
  fireEvent.ended(screen.getByLabelText('Mystery'));
  expect(ended).toHaveBeenCalledOnce();
});

const short: AcousticFeatures = {status:'unscorable',duration_seconds:1.8,voiced_ratio:.05,pitch_times_seconds:[.3,.31],
  pitch_semitones:[0,1],pitch_range_semitones:null,energy_rms:[0,.2,.5,0],activity_window:{start_seconds:.2,end_seconds:.52},pauses:[],warning_codes:[]};
const steady: AcousticFeatures = {...short,status:'estimated',pitch_range_semitones:1};

it('shows timing for a short unvoiced example and keeps a usable learner pitch trace available', () => {
  render(<ProsodyPanel result={{status:'unscorable',reference:short,recording:steady,warning_codes:[]}}/>);
  const comparison = within(screen.getByLabelText('Prosody comparison'));
  expect(comparison.getByText(/The example has too little steady voicing/)).toBeVisible();
  expect(comparison.getAllByRole('img',{name:/sound level over time/})).toHaveLength(2);
  fireEvent.click(comparison.getByRole('radio',{name:'Pitch'}));
  expect(comparison.getByRole('img',{name:'Your recording relative pitch in semitones over time'})).toBeVisible();
  expect(comparison.queryByRole('img',{name:/Reference relative pitch/})).toBeNull();
});

it('preserves duration and pause feedback for older comparisons without sound-level samples', () => {
  const legacy = {...short,energy_rms:undefined,activity_window:undefined};
  render(<ProsodyPanel result={{status:'unscorable',reference:legacy,recording:legacy,warning_codes:[]}}/>);
  expect(screen.queryByRole('img')).toBeNull();
  expect(screen.getByText(/Compare the clip lengths and pauses/)).toBeVisible();
  expect(screen.queryByRole('radio',{name:'Pitch'})).toBeNull();
});
