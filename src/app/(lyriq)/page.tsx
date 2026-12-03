'use client';

import dynamic from 'next/dynamic';
import { StrictMode, useEffect } from 'react';
import ErrorBoundary from '@/lyriq/components/ErrorBoundary';
import { initPwaLifecycle } from '@/lyriq/utils/pwa';

// The editor uses IndexedDB, AudioContext and the microphone at load, so it only runs in the browser.
const LyriqApp = dynamic(() => import('@/lyriq/App'), { ssr: false });

export default function Page() {
  // Cache the app shell so the installed app still opens offline (songs already live in IndexedDB).
  // Also captures beforeinstallprompt and surfaces waiting SW updates cleanly.
  useEffect(() => {
    initPwaLifecycle();
  }, []);

  return (
    <StrictMode>
      <ErrorBoundary>
        <LyriqApp />
      </ErrorBoundary>
    </StrictMode>
  );
}
