// Optional practice data must never prevent starting the app in a private browser.
export function readLocal(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem('fluenttube.' + key) ?? 'null');
  } catch {
    return null;
  }
}

export function writeLocal(key: string, value: unknown): boolean {
  try {
    if (value === null) localStorage.removeItem('fluenttube.' + key);
    else localStorage.setItem('fluenttube.' + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
