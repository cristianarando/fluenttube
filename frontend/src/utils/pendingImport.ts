// The API also lists saved jobs. A browser storage policy must not block practice
// or turn an accepted upload into an apparent failure.
const key = 'fluenttube_pending_job_id';

export function readPendingImport() {
  try {
    return localStorage.getItem(key);
  } catch {
    return undefined;
  }
}

export function rememberImport(id: string | null) {
  try {
    if (id) localStorage.setItem(key, id);
    else localStorage.removeItem(key);
  } catch {
    /* Reconcile with the saved imports endpoint on the next visit. */
  }
}
