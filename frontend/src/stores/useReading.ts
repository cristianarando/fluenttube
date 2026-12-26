import { create } from 'zustand';
import { readLocal, writeLocal } from '../utils/localPreferences';

interface Reading {
  size: 'standard' | 'large' | 'larger';
  spacing: boolean;
  contrast: boolean;
  subtitles: boolean;
}

export const defaults: Reading = { size: 'standard', spacing: false, contrast: false, subtitles: false };

export function loadReading(): Reading {
  const saved = readLocal('reading') as Partial<Reading> | null;
  return {
    size: saved?.size === 'large' || saved?.size === 'larger' ? saved.size : 'standard',
    spacing: saved?.spacing === true,
    contrast: saved?.contrast === true,
    subtitles: saved?.subtitles === true,
  };
}

export const useReading = create<{
  reading: Reading;
  temporary: boolean;
  change: (change: Partial<Reading>) => void;
}>((set, get) => ({
  reading: loadReading(),
  temporary: false,
  change: (change) => {
    const reading = { ...get().reading, ...change };
    set({ reading, temporary: !writeLocal('reading', reading) });
  },
}));
