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

export interface FontPair {
  id: string;
  label: string;
  /** Buttons, menus, titles */
  ui: string;
  /** Section labels, time pills */
  labels: string;
  /** Optional serif for reading text (home cards, big italic headings). */
  reading?: string;
  href: string;
}

/** User-picked UI font pairs (Settings > Font), independent of the theme. 'theme' = the theme's own fonts. */
export const FONT_PAIRS: FontPair[] = data.fonts.pairs as FontPair[];
export const DEFAULT_FONT: string = data.fonts.default;
export const THEME_FONT_ID = 'theme';
export const FONT_STORAGE_KEY = 'lyriq-font';

/**
 * Runs inline in <head> before first paint (so there is no flash of the wrong look):
 * ?theme=<id> wins and is remembered; else the remembered theme; else the default.
 * Sets <html data-theme>, the browser chrome color, and loads that theme's web fonts.
 */
export function themeBootScript(): string {
  const map = Object.fromEntries(THEMES.map((t) => [t.id, { bg: t.bg, fonts: t.fontsHref || '' }]));
  return `(function(){try{var M=Object.assign(Object.create(null),${JSON.stringify(map)}),D=${JSON.stringify(DEFAULT_THEME)},K=${JSON.stringify(
    THEME_STORAGE_KEY,
  )};var q=new URLSearchParams(location.search).get('theme');var t=null;
if(q&&M[q]){t=q;try{localStorage.setItem(K,q)}catch(e){}}
if(!t){try{var s=localStorage.getItem(K);if(s&&M[s])t=s}catch(e){}}
window.__lyriqApplyTheme=function(id){if(!M[id])id=D;var r=document.documentElement;
if(id===D)r.removeAttribute('data-theme');else r.setAttribute('data-theme',id);
var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content',M[id].bg);
var f=M[id].fonts;if(f&&!document.querySelector('link[data-lyriq-font="'+id+'"]')){var l=document.createElement('link');l.rel='stylesheet';l.href=f;l.setAttribute('data-lyriq-font',id);document.head.appendChild(l)}
try{window.dispatchEvent(new CustomEvent('lyriq-theme',{detail:id}))}catch(e){}};
window.__lyriqApplyTheme(t||D);
var F=Object.assign(Object.create(null),${JSON.stringify(Object.fromEntries(FONT_PAIRS.map((p) => [p.id, p.href])))}),FD=${JSON.stringify(DEFAULT_FONT)},FK=${JSON.stringify(
    FONT_STORAGE_KEY,
  )};var qf=new URLSearchParams(location.search).get('font');var f=null;
if(qf&&(F[qf]||qf==='theme')){f=qf;try{localStorage.setItem(FK,qf)}catch(e){}}
if(!f){try{var sf=localStorage.getItem(FK);if(sf&&(F[sf]||sf==='theme'))f=sf}catch(e){}}
window.__lyriqApplyFont=function(id){var r=document.documentElement;if(!F[id]){r.removeAttribute('data-font')}else{r.setAttribute('data-font',id);
if(!document.querySelector('link[data-lyriq-pair="'+id+'"]')){var l=document.createElement('link');l.rel='stylesheet';l.href=F[id];l.setAttribute('data-lyriq-pair',id);document.head.appendChild(l)}}
try{window.dispatchEvent(new CustomEvent('lyriq-font',{detail:F[id]?id:'theme'}))}catch(e){}};
window.__lyriqApplyFont(f||FD)}catch(e){}})();`;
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

/** Switch the UI font pair ('theme' = use the theme's own fonts) and remember it. */
export function setFontPair(id: string) {
  try {
    localStorage.setItem(FONT_STORAGE_KEY, id);
  } catch {
    /* private mode: still switch for this visit */
  }
  const w = window as unknown as { __lyriqApplyFont?: (id: string) => void };
  w.__lyriqApplyFont?.(id);
}

export function currentFontPair(): string {
  if (typeof document === 'undefined') return DEFAULT_FONT;
  return document.documentElement.getAttribute('data-font') || THEME_FONT_ID;
}

/** One stylesheet with every pair, loaded only when the Font picker opens so each row can preview itself. */
export function allPairsHref(): string {
  const fams = new Set<string>();
  for (const p of FONT_PAIRS) for (const m of p.href.matchAll(/family=([^&]+)/g)) fams.add(m[1]);
  return 'https://fonts.googleapis.com/css2?' + [...fams].map((f) => 'family=' + f).join('&') + '&display=swap';
}
