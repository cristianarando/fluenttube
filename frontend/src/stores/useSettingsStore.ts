import { create } from 'zustand';

export interface UserPreferences {
  playbackSpeed: number;
  autoLoop: boolean;
  autoAdvance: boolean;
  explanationLanguage: string;
}

export interface SettingsState extends UserPreferences {
  setPlaybackSpeed: (speed: number) => void;
  setAutoLoop: (loop: boolean) => void;
  setAutoAdvance: (advance: boolean) => void;
  setExplanationLanguage: (lang: string) => void;
  resetPreferences: () => void;
}

const STORAGE_KEY = 'fluenttube_user_preferences';

export const DEFAULT_PREFERENCES: UserPreferences = {
  playbackSpeed: 1.0,
  autoLoop: true,
  autoAdvance: false,
  explanationLanguage: 'en',
};

function loadStoredPreferences(): UserPreferences {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        return {
          playbackSpeed: [0.5, 0.75, 1, 1.25, 1.5].includes(saved?.playbackSpeed) ? saved.playbackSpeed : DEFAULT_PREFERENCES.playbackSpeed,
          autoLoop: typeof saved?.autoLoop === 'boolean' ? saved.autoLoop : DEFAULT_PREFERENCES.autoLoop,
          autoAdvance: typeof saved?.autoAdvance === 'boolean' ? saved.autoAdvance : DEFAULT_PREFERENCES.autoAdvance,
          explanationLanguage: 'en',
        };
      }
    }
  } catch (err) {
    console.warn('Failed to parse stored preferences:', err);
  }
  return DEFAULT_PREFERENCES;
}

function savePreferences(prefs: UserPreferences): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    }
  } catch (err) {
    console.warn('Failed to save preferences:', err);
  }
}

export const useSettingsStore = create<SettingsState>((set, get) => {
  const initial = loadStoredPreferences();

  function update(change: Partial<UserPreferences>) {
    set(change);
    const { playbackSpeed, autoLoop, autoAdvance, explanationLanguage } = get();
    savePreferences({ playbackSpeed, autoLoop, autoAdvance, explanationLanguage });
  }
  return {
    ...initial,
    setPlaybackSpeed: playbackSpeed => update({ playbackSpeed }),
    setAutoLoop: autoLoop => update({ autoLoop }),
    setAutoAdvance: autoAdvance => update({ autoAdvance }),
    setExplanationLanguage: explanationLanguage => update({ explanationLanguage }),
    resetPreferences: () => update(DEFAULT_PREFERENCES),
  };
});
