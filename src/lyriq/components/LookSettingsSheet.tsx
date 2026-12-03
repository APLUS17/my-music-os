'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Download, X } from 'lucide-react';
import {
  FONT_PAIRS,
  THEME_FONT_ID,
  THEMES,
  allPairsHref,
  currentFontPair,
  currentTheme,
  setFontPair,
  setTheme,
} from '../themes';
import { ONBOARDING_REPLAY_PARAM } from '../utils/onboarding';
import { canInstallApp, promptInstallApp, subscribeInstallPrompt } from '../utils/pwa';
import { shouldDismissSheet } from '../utils/sheetGesture';

/**
 * Library > Settings: pick the app's theme (design system) and, separately, the UI font pair.
 * Both apply live and are remembered on this device. Lyrics keep the theme's own text face.
 */
export default function LookSettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [theme, setThemeState] = useState<string>(() => currentTheme());
  const [font, setFontState] = useState<string>(() => currentFontPair());
  const [installable, setInstallable] = useState<boolean>(() => canInstallApp());

  useEffect(() => {
    const onTheme = (e: Event) => setThemeState((e as CustomEvent<string>).detail);
    const onFont = (e: Event) => setFontState((e as CustomEvent<string>).detail);
    window.addEventListener('lyriq-theme', onTheme);
    window.addEventListener('lyriq-font', onFont);
    const unsubInstall = subscribeInstallPrompt(() => setInstallable(canInstallApp()));
    return () => {
      window.removeEventListener('lyriq-theme', onTheme);
      window.removeEventListener('lyriq-font', onFont);
      unsubInstall();
    };
  }, []);

  // Load every pair once, only when the picker is opened, so each row previews in its own face.
  useEffect(() => {
    if (!open || document.querySelector('link[data-lyriq-pairs-all]')) return;
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = allPairsHref();
    l.setAttribute('data-lyriq-pairs-all', '');
    document.head.appendChild(l);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (typeof document === 'undefined') return null;

  // Portal to <body> so the sheet sits above the dock no matter where it is opened from.
  return createPortal(
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label="Look settings">
          <motion.button
            key="look-scrim"
            type="button"
            aria-label="Close settings"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="lq-no-press absolute inset-0 bg-black/60 cursor-default"
          />
          <motion.div
            key="look-sheet"
            initial={{ y: '100%', opacity: 0.9 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0.9 }}
            transition={{ type: 'spring', stiffness: 380, damping: 38 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.5 }}
            onDragEnd={(_, info) => {
              if (shouldDismissSheet(info.offset.y, info.velocity.y)) onClose();
            }}
            className="relative flex flex-col w-full sm:max-w-md max-h-[85svh] rounded-t-3xl sm:rounded-3xl bg-ios-sheet border border-ios-elevated px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
          >
            <div className="mx-auto mb-2.5 h-1 w-9 shrink-0 rounded-full bg-white/20 sm:hidden" />
            <div className="flex shrink-0 items-center justify-between mb-3">
              <h2 className="text-lg font-semibold tracking-tight text-foreground">Settings</h2>
              <button
                type="button"
                onClick={onClose}
                className="h-11 w-11 -mr-2 inline-flex items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-white/5 cursor-pointer"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 overflow-y-auto" onPointerDown={(e) => e.stopPropagation()}>
              <section>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Theme</div>
                <div className="grid grid-cols-2 gap-2">
                  {THEMES.map((t) => {
                    const on = theme === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setTheme(t.id)}
                        aria-pressed={on}
                        title={t.source}
                        className={`min-h-[44px] px-3 rounded-xl border text-left text-sm font-medium flex items-center gap-2.5 transition-colors cursor-pointer ${
                          on ? 'border-amber-400 bg-amber-500/15 text-foreground' : 'border-white/10 text-zinc-300 hover:bg-white/5'
                        }`}
                      >
                        <span className="h-4 w-4 shrink-0 rounded-full border border-white/25" style={{ background: t.bg }} />
                        <span className="truncate">{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="mt-6">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Font</div>
                <div className="rounded-2xl border border-white/10 overflow-hidden divide-y divide-white/10">
                  <FontRow
                    label="Theme default"
                    hint="Each theme's own fonts"
                    on={font === THEME_FONT_ID}
                    onPick={() => setFontPair(THEME_FONT_ID)}
                  />
                  {FONT_PAIRS.map((p) => (
                    <FontRow
                      key={p.id}
                      label={p.ui}
                      hint={p.labels === p.ui ? `${p.ui} labels` : `+ ${p.labels}`}
                      uiFont={p.ui}
                      labelFont={p.labels}
                      on={font === p.id}
                      onPick={() => setFontPair(p.id)}
                    />
                  ))}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">Changes buttons, menus, titles and labels. Lyrics keep the theme&apos;s text font.</p>
              </section>

              {installable && (
                <section className="mt-6">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">App</div>
                  <button
                    type="button"
                    onClick={() => {
                      void promptInstallApp();
                    }}
                    className="w-full min-h-[48px] px-4 rounded-2xl border border-amber-500/35 bg-amber-500/10 text-left text-[15px] font-medium text-foreground hover:bg-amber-500/15 flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Download className="h-4 w-4 text-amber-400" />
                      <span>Install LYRIQ</span>
                    </span>
                    <span className="text-xs text-amber-300">Works offline</span>
                  </button>
                </section>
              )}

              <section className="mt-6">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Intro</div>
                <button
                  type="button"
                  onClick={() => window.location.assign(`/?${ONBOARDING_REPLAY_PARAM}=1`)}
                  className="w-full min-h-[48px] px-4 rounded-2xl border border-white/10 text-left text-[15px] font-medium text-foreground hover:bg-white/5 flex items-center justify-between gap-3 cursor-pointer"
                >
                  <span>Replay intro</span>
                  <span className="text-xs text-muted-foreground">Keeps your songs</span>
                </button>
              </section>
            </div>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}

function FontRow({
  label,
  hint,
  uiFont,
  labelFont,
  on,
  onPick,
}: {
  label: string;
  hint: string;
  uiFont?: string;
  labelFont?: string;
  on: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={on}
      className={`w-full min-h-[56px] px-4 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
        on ? 'bg-amber-500/10' : 'hover:bg-white/5'
      }`}
    >
      <span className="min-w-0">
        <span className="block text-[15px] font-medium text-foreground truncate" style={uiFont ? { fontFamily: `"${uiFont}"` } : undefined}>
          {label}
        </span>
        <span
          className="block mt-0.5 text-[11px] uppercase tracking-wider text-muted-foreground truncate"
          style={labelFont ? { fontFamily: `"${labelFont}"` } : undefined}
        >
          {labelFont ? `Verse 1 · 1:24 · ${hint}` : hint}
        </span>
      </span>
      {on && <Check className="h-4 w-4 shrink-0 text-amber-400" />}
    </button>
  );
}
