/**
 * Light access gate: a new visitor leaves an email before using the app. There are no accounts and
 * nothing is verified; songs stay on the device. Anyone who already has songs, or has been through
 * the gate, is never asked. Saving the email is best effort, so a database outage never locks anyone out.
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

/** Who still needs to see the gate: nobody who has songs or already got in. */
export function needsAccessGate(o: { granted: boolean; hasSongs: boolean }): boolean {
  return !o.granted && !o.hasSongs;
}
