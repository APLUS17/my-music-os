import data from './themes.json';

export interface ThemeMeta {
  id: string;
  label: string;
  source: string;
  sourceUrl: string;
  mode: 'light' | 'dark' | string;
  bg: string;
  fontsHref?: string;
}

export const THEMES: ThemeMeta[] = data.themes as ThemeMeta[];
export const DEFAULT_THEME = data.default;
export const THEME_STORAGE_KEY = 'lyriq-theme';

/**
 * Runs inline in <head> before first paint (so there is no flash of the wrong look):
 * ?theme=<id> wins and is remembered; else the remembered theme; else the default.
 * Sets <html data-theme>, the browser chrome color, and loads that theme's web fonts.
 */
export function themeBootScript(): string {
  const map = Object.fromEntries(THEMES.map((t) => [t.id, { bg: t.bg, fonts: t.fontsHref || '' }]));
  return `(function(){try{var M=${JSON.stringify(map)},D=${JSON.stringify(DEFAULT_THEME)},K=${JSON.stringify(
    THEME_STORAGE_KEY,
  )};var q=new URLSearchParams(location.search).get('theme');var t=null;
if(q&&M[q]){t=q;try{localStorage.setItem(K,q)}catch(e){}}
if(!t){try{var s=localStorage.getItem(K);if(s&&M[s])t=s}catch(e){}}
window.__lyriqApplyTheme=function(id){if(!M[id])id=D;var r=document.documentElement;
if(id===D)r.removeAttribute('data-theme');else r.setAttribute('data-theme',id);
var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content',M[id].bg);
var f=M[id].fonts;if(f&&!document.querySelector('link[data-lyriq-font="'+id+'"]')){var l=document.createElement('link');l.rel='stylesheet';l.href=f;l.setAttribute('data-lyriq-font',id);document.head.appendChild(l)}
try{window.dispatchEvent(new CustomEvent('lyriq-theme',{detail:id}))}catch(e){}};
window.__lyriqApplyTheme(t||D)}catch(e){}})();`;
}

/** Switch the live theme and remember it. */
export function setTheme(id: string) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, id);
  } catch {
    /* private mode: still switch for this visit */
  }
  const w = window as unknown as { __lyriqApplyTheme?: (id: string) => void };
  w.__lyriqApplyTheme?.(id);
}

export function currentTheme(): string {
  if (typeof document === 'undefined') return DEFAULT_THEME;
  return document.documentElement.getAttribute('data-theme') || DEFAULT_THEME;
}
