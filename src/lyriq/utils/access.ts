/**
 * Light email step: a new visitor is asked for an email once, right after they save their first idea.
 * There are no accounts and nothing is verified; songs stay on the device. Anyone who already had
 * songs, or has been through the step, is never asked. Saving the email is best effort, so a database outage never locks anyone out.
 */
export const ACCESS_KEY = 'lyriq.access.v1';

export function hasAccess(): boolean {
  try {
    return window.localStorage.getItem(ACCESS_KEY) !== null;
  } catch {
    return true; // storage blocked: do not trap the visitor
  }
}

export function grantAccess(how: 'email' | 'existing'): void {
  try {
    window.localStorage.setItem(ACCESS_KEY, how);
  } catch {
    /* non-fatal */
  }
}

export function isValidEmail(raw: string): boolean {
  const e = raw.trim();
  return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
}

/** Who sees the step: someone who just made their first song and has not been asked yet. */
export function needsAccessGate(o: { granted: boolean; hasSongs: boolean }): boolean {
  return !o.granted && o.hasSongs;
}
