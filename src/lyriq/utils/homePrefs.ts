/**
 * Two small Home choices, remembered on this device:
 *  - layout: the card grid (default) or card piles. Tapping the LYRIQ title flips it.
 *  - plainGrid: hides the "This week / Last week" titles and the All / Ideas / Songs pills,
 *    so Home is one free grid of cards. Set in Settings.
 */
import { useCallback, useEffect, useState } from 'react';

export type HomeLayout = 'grid' | 'piles';
export interface HomePrefs {
  layout: HomeLayout;
  plainGrid: boolean;
}

export const HOME_PREFS_KEY = 'lyriq.home.prefs.v1';
const EVENT = 'lyriq-home-prefs';
export const DEFAULT_HOME_PREFS: HomePrefs = { layout: 'grid', plainGrid: false };

export function readHomePrefs(): HomePrefs {
  try {
    const raw = localStorage.getItem(HOME_PREFS_KEY);
    if (!raw) return DEFAULT_HOME_PREFS;
    const p = JSON.parse(raw) as Partial<HomePrefs>;
    return {
      layout: p.layout === 'piles' ? 'piles' : 'grid',
      plainGrid: p.plainGrid === true,
    };
  } catch {
    return DEFAULT_HOME_PREFS;
  }
}

export function writeHomePrefs(patch: Partial<HomePrefs>): HomePrefs {
  const next = { ...readHomePrefs(), ...patch };
  try { localStorage.setItem(HOME_PREFS_KEY, JSON.stringify(next)); } catch { /* full: the choice lasts until reload */ }
  window.dispatchEvent(new CustomEvent<HomePrefs>(EVENT, { detail: next }));
  return next;
}

/** Reads after mount (so server and first client render agree) and follows changes from Settings. */
export function useHomePrefs(): [HomePrefs, (patch: Partial<HomePrefs>) => void] {
  const [prefs, setPrefs] = useState<HomePrefs>(DEFAULT_HOME_PREFS);
  useEffect(() => {
    setPrefs(readHomePrefs());
    const on = (e: Event) => setPrefs((e as CustomEvent<HomePrefs>).detail);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  const update = useCallback((patch: Partial<HomePrefs>) => { writeHomePrefs(patch); }, []);
  return [prefs, update];
}
