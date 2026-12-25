import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserProgress, readBrowserFile } from '../src/stores/browserProgress';
import { BackupControls } from '../src/components/BackupControls';

const drafts = JSON.stringify({
  version: 0,
  state: {
    drafts: {42: 'I could have…'},
    resumeView: {source: 'local:42', segmentId: 42, step: 'dictate', extra: 'omit this'},
    retryingSegmentId: null,
    apiKey: 'omit this',
  },
});
const preferences = JSON.stringify({playbackSpeed: 0.75, autoLoop: true, autoAdvance: false, extra: 'omit this'});
const file = JSON.stringify({format: 'fluenttube-browser-1', drafts, preferences});

describe('Browser backup data', () => {
  afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

  it('keeps only supported fields both on export and restore', () => {
    const progress = browserProgress(drafts, preferences);
    expect(readBrowserFile(file)).toEqual(progress);
    expect(JSON.stringify(progress)).not.toContain('omit this');
    expect(JSON.parse(progress.drafts!).state).toEqual({
      drafts: {42: 'I could have…'},
      resumeView: {source: 'local:42', segmentId: 42, step: 'dictate'},
      retryingSegmentId: null,
    });
    expect(JSON.parse(progress.preferences!)).toEqual({
      playbackSpeed: 0.75, autoLoop: true, autoAdvance: false, explanationLanguage: 'en',
    });
    expect(browserProgress(null, null)).toEqual({drafts: null, preferences: null});
  });

  it.each([
    {format: 'unexpected'},
    {drafts: '{'},
    {drafts: JSON.stringify({state: {drafts: []}})},
    {drafts: JSON.stringify({state: {drafts: {foo: true}}})},
    {drafts: JSON.stringify({state: {drafts: {}}, version: 12})},
    {preferences: JSON.stringify({playbackSpeed: -1})},
    {preferences: JSON.stringify({autoAdvance: 'yes'})},
  ])('rejects an incompatible browser record %#', changes => {
    expect(() => readBrowserFile(JSON.stringify({...JSON.parse(file), ...changes}))).toThrow();
  });

  it('restores existing drafts if the second write fails', async () => {
    const key = 'fluenttube_study_drafts';
    const prefs = 'fluenttube_user_preferences';
    localStorage.setItem(key, 'existing');
    localStorage.setItem(prefs, 'previous');
    const write = localStorage.setItem.bind(localStorage);
    const target = Object.prototype.hasOwnProperty.call(localStorage, 'setItem') ? localStorage : Storage.prototype;
    vi.spyOn(target, 'setItem').mockImplementation((name, value) => {
      if (name === prefs) throw new Error('Quota exceeded');
      write(name, value);
    });
    render(<BackupControls/>);
    fireEvent.change(screen.getByLabelText('Restore browser progress'), {
      target: {files: [{text: async () => file}]},
    });
    fireEvent.click(await screen.findByRole('button', {name: 'Replace & reload'}));
    expect(screen.getByRole('status')).toHaveTextContent('Could not restore browser progress');
    expect(localStorage.getItem(key)).toBe('existing');
    expect(localStorage.getItem(prefs)).toBe('previous');
  });
});
