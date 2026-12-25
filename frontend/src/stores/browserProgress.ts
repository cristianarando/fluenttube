export interface BrowserProgress {
  drafts: string | null;
  preferences: string | null;
}

function parse(value: unknown, limit: number): Record<string, unknown> {
  if (typeof value !== 'string' || value.length > limit) throw new Error('Invalid browser data.');
  try {
    const data = JSON.parse(value);
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch {
    // Do not expose the contents of draft or preference strings in error messages.
  }
  throw new Error('Could not read the saved browser data.');
}

const validId = (id: unknown) => typeof id === 'number' && Number.isSafeInteger(id) && id > 0;

function sanitiseDrafts(value: unknown) {
  if (value === null) return null;
  const saved = parse(value, 8_000_000);
  if (saved.version != null && saved.version !== 0) throw new Error('Unsupported draft version.');
  if (!saved.state || typeof saved.state !== 'object') throw new Error('Invalid study progress.');
  const { drafts, retryingSegmentId, resumeView } = saved.state as Record<string, unknown>;
  if (!drafts || typeof drafts !== 'object' || Array.isArray(drafts) ||
      Object.entries(drafts).some(([id, text]) => !/^[1-9]\d*$/.test(id) || !validId(Number(id)) || typeof text !== 'string') ||
      (retryingSegmentId != null && !validId(retryingSegmentId))) {
    throw new Error('Invalid dictation drafts.');
  }
  let view;
  if (resumeView != null) {
    const { source, step, segmentId } = resumeView as Record<string, unknown>;
    if (typeof source !== 'string' || typeof step !== 'string' || !['listen', 'dictate', 'shadow'].includes(step) ||
        (segmentId != null && !validId(segmentId))) {
      throw new Error('Invalid study position.');
    }
    view = {source, step, segmentId};
  }
  return JSON.stringify({state: {drafts, retryingSegmentId: retryingSegmentId ?? null, resumeView: view}, version: 0});
}

function sanitisePreferences(value: unknown) {
  if (value === null) return null;
  const {playbackSpeed, autoLoop, autoAdvance} = parse(value, 100_000);
  if ((playbackSpeed !== undefined && (typeof playbackSpeed !== 'number' || ![0.5, 0.75, 1, 1.25, 1.5].includes(playbackSpeed))) ||
      (autoLoop !== undefined && typeof autoLoop !== 'boolean') ||
      (autoAdvance !== undefined && typeof autoAdvance !== 'boolean')) {
    throw new Error('Invalid study preferences.');
  }
  return JSON.stringify({playbackSpeed, autoLoop, autoAdvance, explanationLanguage: 'en'});
}

// Apply the same allowlist in both directions, including when importing a legacy archive.
export function browserProgress(drafts: unknown, preferences: unknown): BrowserProgress {
  return {drafts: sanitiseDrafts(drafts), preferences: sanitisePreferences(preferences)};
}

export function readBrowserFile(contents: string) {
  const record = parse(contents, 50_000_000);
  if (record.format !== 'fluenttube-browser-1') throw new Error('Select browser.json from a FluentTube backup.');
  return browserProgress(record.drafts, record.preferences);
}
