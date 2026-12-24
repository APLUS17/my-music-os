/**
 * Two gentle reminders on Home, one at a time: add the app to the Home Screen (iPhone Safari),
 * and back up songs that only live on this device. Pure rules here; storage is localStorage.
 */
const DAY = 86_400_000;
export const BACKUP_KEY = 'lyriq.lastBackupAt';
export const DISMISS_KEY = 'lyriq.nudgeDismissed';

export type NudgeKind = 'install' | 'backup';

export interface NudgeEnv {
  now: number;
  songCount: number;
  isIosBrowser: boolean;
  isInstalled: boolean;
  lastBackupAt: number | null;
  dismissed: Partial<Record<NudgeKind, number>>;
}

export function pickNudge(e: NudgeEnv): NudgeKind | null {
  // Wait for a second item, so the first thing someone makes is not crowded by a nudge.
  if (e.songCount < 2) return null;
  const quiet = (k: NudgeKind, days: number) => e.dismissed[k] != null && e.now - (e.dismissed[k] as number) < days * DAY;
  if (e.isIosBrowser && !e.isInstalled && !quiet('install', 14)) return 'install';
  const stale = e.lastBackupAt == null || e.now - e.lastBackupAt > 14 * DAY;
  if (e.songCount >= 2 && stale && !quiet('backup', 7)) return 'backup';
  return null;
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function markBackedUp(now = Date.now()): void {
  try { localStorage.setItem(BACKUP_KEY, JSON.stringify(now)); } catch { /* storage unavailable */ }
}

export function dismissNudge(kind: NudgeKind, now = Date.now()): void {
  try {
    const cur = read<Partial<Record<NudgeKind, number>>>(DISMISS_KEY, {});
    localStorage.setItem(DISMISS_KEY, JSON.stringify({ ...cur, [kind]: now }));
  } catch { /* storage unavailable */ }
}

export function readNudgeEnv(songCount: number, now = Date.now()): NudgeEnv {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const iosDevice = /iPhone|iPad|iPod/.test(ua) || (typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed =
    (typeof navigator !== 'undefined' && (navigator as Navigator & { standalone?: boolean }).standalone === true) ||
    (typeof window !== 'undefined' && !!window.matchMedia?.('(display-mode: standalone)').matches);
  return {
    now,
    songCount,
    isIosBrowser: iosDevice,
    isInstalled: installed,
    lastBackupAt: read<number | null>(BACKUP_KEY, null),
    dismissed: read<Partial<Record<NudgeKind, number>>>(DISMISS_KEY, {}),
  };
}
