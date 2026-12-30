'use client';

import dynamic from 'next/dynamic';
import { StrictMode, useEffect } from 'react';
import ErrorBoundary from '@/lyriq/components/ErrorBoundary';

// The editor uses IndexedDB, AudioContext and the microphone at load, so it only runs in the browser.
const LyriqApp = dynamic(() => import('@/lyriq/App'), {
  ssr: false,
  // Shown while the app downloads, instead of a blank screen.
  loading: () => (
    <main className="flex min-h-svh items-center justify-center bg-[var(--lq-bg,#000)]" aria-busy="true" aria-label="Loading LYRIQ">
      <span className="text-[17px] font-semibold tracking-[0.2em] text-[var(--lq-muted,#8e8e93)]">LYRIQ</span>
    </main>
  ),
});

export default function Page() {
  // Cache the app shell so the installed app still opens offline (songs already live in IndexedDB).
  // Production only: in dev the worker would serve stale bundles.
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* offline support is a bonus; the app works without it */
    });
  }, []);

  return (
    <StrictMode>
      <ErrorBoundary>
        <LyriqApp />
      </ErrorBoundary>
    </StrictMode>
  );
}
