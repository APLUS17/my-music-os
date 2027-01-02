'use client';

import dynamic from 'next/dynamic';
import { StrictMode, useEffect, useState } from 'react';
import ErrorBoundary from '@/lyriq/components/ErrorBoundary';

// The editor uses IndexedDB, AudioContext and the microphone at load, so it only runs in the browser.
const LyriqApp = dynamic(() => import('@/lyriq/App'), {
  ssr: false,
  // Shown while the app downloads, instead of a blank screen.
  loading: () => (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--lq-bg,#141416)]" aria-busy="true" aria-label="Loading LYRIQ">
      <span className="text-[17px] font-semibold tracking-[0.2em] text-[var(--lq-muted,#8e8e93)]">LYRIQ</span>
    </main>
  ),
});

export default function Page() {
  const [updateReady, setUpdateReady] = useState(false);

  // Cache the app shell so the installed app still opens offline (songs already live in IndexedDB).
  // Production only: in dev the worker would serve stale bundles.
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;

    const sw = navigator.serviceWorker;
    const initialControllerUrl = sw.controller?.scriptURL ?? null;
    let registration: ServiceWorkerRegistration | null = null;

    const onControllerChange = () => {
      // Only prompt when an already-installed LYRIQ worker was replaced by a newer version.
      if (initialControllerUrl && sw.controller?.scriptURL === initialControllerUrl) {
        setUpdateReady(true);
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void registration?.update().catch(() => {});
      }
    };

    sw.addEventListener('controllerchange', onControllerChange);
    document.addEventListener('visibilitychange', onVisibilityChange);

    sw.register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        registration = reg;
      })
      .catch(() => {
        /* offline support is a bonus; the app works without it */
      });

    return () => {
      sw.removeEventListener('controllerchange', onControllerChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  return (
    <StrictMode>
      <ErrorBoundary>
        <LyriqApp />
        {updateReady && (
          <div
            role="status"
            aria-live="polite"
            className="fixed top-[max(0.75rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[90] flex items-center gap-3 rounded-full border border-white/15 bg-[#1f1f22]/95 px-4 py-2 text-xs font-medium text-[#f5f5f7] shadow-2xl backdrop-blur-xl"
          >
            <span>New version of LYRIQ is ready</span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-full bg-[#0071e3] px-3 py-1 text-xs font-semibold text-white hover:bg-[#0077ed] cursor-pointer"
            >
              Reload
            </button>
          </div>
        )}
      </ErrorBoundary>
    </StrictMode>
  );
}
