'use client';

import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { AudioEngine } from './cdx/audio/engine';

// Names only, so the 3D code stays out of the first bundle. Same order as cdx/skins/index.ts.
export const CDX_SKINS = [
  { id: 'monolith', name: 'Monolith' },
  { id: 'atlas', name: 'Atlas' },
  { id: 'lacaille', name: 'Lacaille' },
  { id: 'prism', name: 'Prism' },
  { id: 'bootleg', name: 'Bootleg' },
] as const;

type CdxApp = Awaited<ReturnType<(typeof import('./cdx/app'))['App']['create']>>;

/** The CDX-2089 3D deck (ported from mintdotgg/mint-playground, MIT). Loaded on demand. */
export default function CdxStage({ engine, skin, onSkin }: { engine: AudioEngine; skin: string; onSkin: (id: string) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const appRef = useRef<CdxApp | null>(null);
  const skinRef = useRef(skin);
  skinRef.current = skin;
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let cancelled = false;
    let created: CdxApp | null = null;
    (async () => {
      try {
        const { App } = await import('./cdx/app');
        const app = await App.create(engine, host.current!);
        if (cancelled) {
          app.dispose();
          return;
        }
        created = app;
        appRef.current = app;
        app.setSkin(skinRef.current);
        setState('ready');
      } catch (err) {
        console.warn('3D player failed to start:', err);
        if (!cancelled) setState('error');
      }
    })();
    return () => {
      cancelled = true;
      created?.dispose();
      appRef.current = null;
    };
  }, [engine]);

  useEffect(() => {
    appRef.current?.setSkin(skin);
  }, [skin]);

  return (
    <div className="relative flex-1 min-h-0 bg-black">
      <div ref={host} className="absolute inset-0" />
      {state !== 'ready' ? (
        <div className="absolute inset-0 flex items-center justify-center px-8 text-center text-[15px] text-[var(--lq-muted)]">
          {state === 'loading' ? 'Loading the deck…' : 'The 3D player could not start here. It needs WebGL and a connection for its models. Switch back to Simple.'}
        </div>
      ) : null}
      {state === 'ready' ? (
        <div className="absolute inset-x-0 bottom-2 flex items-center justify-center gap-1.5 px-3">
          <div className="flex max-w-full gap-1.5 overflow-x-auto rounded-full bg-black/60 p-1 backdrop-blur">
            {CDX_SKINS.map(s => (
              <button
                key={s.id}
                type="button"
                onClick={() => onSkin(s.id)}
                className={`h-9 shrink-0 rounded-full px-3 text-[13px] cursor-pointer ${skin === s.id ? 'bg-[var(--lq-ink)] text-[var(--lq-bg)]' : 'text-[var(--lq-ink)]'}`}
              >
                {s.name}
              </button>
            ))}
          </div>
          <button type="button" aria-label="Reset camera" onClick={() => appRef.current?.resetView()} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/60 text-[var(--lq-ink)] backdrop-blur cursor-pointer">
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
