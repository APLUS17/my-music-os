'use client';

import { useEffect, useRef, useState } from 'react';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { createPortal } from 'react-dom';
import { Check, Download, Upload, X } from 'lucide-react';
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

const FEEDBACK_URL = process.env.NEXT_PUBLIC_FEEDBACK_URL || '';

interface LookSettingsSheetProps {
  open: boolean;
  onClose: () => void;
  itemCount?: number;
  beatCount?: number;
  onExportBackup?: () => void;
  onImportBackup?: () => void;
}

/**
 * Home > Settings: curated themes, font pairs, and local device backup/restore in one sheet.
 */
export default function LookSettingsSheet({
  open,
  onClose,
  itemCount,
  beatCount,
  onExportBackup,
  onImportBackup,
}: LookSettingsSheetProps) {
  const [theme, setThemeState] = useState<string>(() => currentTheme());
  const [font, setFontState] = useState<string>(() => currentFontPair());

  useEffect(() => {
    const onTheme = (e: Event) => setThemeState((e as CustomEvent<string>).detail);
    const onFont = (e: Event) => setFontState((e as CustomEvent<string>).detail);
    window.addEventListener('lyriq-theme', onTheme);
    window.addEventListener('lyriq-font', onFont);
    return () => {
      window.removeEventListener('lyriq-theme', onTheme);
      window.removeEventListener('lyriq-font', onFont);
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

  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(open, dialogRef, onClose);

  if (!open || typeof document === 'undefined') return null;

  const hasBackupControls = Boolean(onExportBackup || onImportBackup);

  // Portal to <body> so the sheet sits above the dock no matter where it is opened from.
  return createPortal(
    <div ref={dialogRef} className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label="Settings">
      <button type="button" tabIndex={-1} aria-hidden onClick={onClose} className="lq-no-press lq-backdrop-in absolute inset-0 bg-black/60 backdrop-blur-[2px] cursor-default" />
      <div className="lq-sheet-in relative w-full sm:max-w-md max-h-[85svh] overflow-y-auto overscroll-contain rounded-t-3xl sm:rounded-3xl bg-ios-sheet border border-ios-elevated px-5 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-white/20 sm:hidden" />
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-foreground">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            className="h-11 w-11 -mr-3 inline-flex items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-white/5 cursor-pointer"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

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
                    on ? 'border-[rgb(var(--lq-accent-rgb))] bg-[rgb(var(--lq-accent-rgb)/0.15)] text-foreground' : 'border-white/10 text-zinc-300 hover:bg-white/5'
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
                label={p.label}
                hint={p.reading ? `${p.ui} + ${p.reading}` : p.labels === p.ui ? p.ui : `${p.ui} + ${p.labels}`}
                uiFont={p.ui}
                labelFont={p.reading ?? p.labels}
                on={font === p.id}
                onPick={() => setFontPair(p.id)}
              />
            ))}
          </div>
        </section>

        {hasBackupControls && (
          <section className="mt-6">
            <div className="flex items-baseline justify-between mb-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Library Backup</div>
              {typeof itemCount === 'number' && typeof beatCount === 'number' && (
                <span className="text-[11px] tabular-nums text-muted-foreground">
                  {itemCount === 0
                    ? 'Stored on this device'
                    : `${itemCount} ${itemCount === 1 ? 'idea' : 'ideas'} · ${beatCount} ${beatCount === 1 ? 'beat' : 'beats'}`}
                </span>
              )}
            </div>
            <div className="rounded-2xl border border-white/10 overflow-hidden divide-y divide-white/10">
              {onExportBackup && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onExportBackup();
                  }}
                  className="w-full min-h-[48px] px-4 flex items-center gap-3 text-left text-sm font-medium text-foreground hover:bg-white/5 transition-colors cursor-pointer"
                >
                  <Download className="h-4 w-4 text-muted-foreground shrink-0" />
                  <span>Back up everything</span>
                </button>
              )}
              {onImportBackup && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onImportBackup();
                  }}
                  className="w-full min-h-[48px] px-4 flex items-center gap-3 text-left text-sm font-medium text-foreground hover:bg-white/5 transition-colors cursor-pointer"
                >
                  <Upload className="h-4 w-4 text-muted-foreground shrink-0" />
                  <span>Restore from backup</span>
                </button>
              )}
            </div>
            <p className="mt-3 px-1 text-center text-[11px] text-muted-foreground">
              Songs are saved on this device only.
              {FEEDBACK_URL ? (
                <>
                  {' '}
                  <a href={FEEDBACK_URL} className="underline underline-offset-4 hover:text-foreground">
                    Send feedback
                  </a>
                </>
              ) : null}{' '}
              <a href="/privacy" className="underline underline-offset-4 hover:text-foreground">
                Privacy
              </a>
            </p>
          </section>
        )}
      </div>
    </div>,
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
        on ? 'bg-[rgb(var(--lq-accent-rgb)/0.1)]' : 'hover:bg-white/5'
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
      {on && <Check className="h-4 w-4 shrink-0 text-[rgb(var(--lq-accent-rgb))]" />}
    </button>
  );
}
