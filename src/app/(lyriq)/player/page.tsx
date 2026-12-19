'use client';

import dynamic from 'next/dynamic';
import ErrorBoundary from '@/lyriq/components/ErrorBoundary';

// Reads IndexedDB and uses AudioContext, so it only runs in the browser.
const PlayerScreen = dynamic(() => import('@/lyriq/player/PlayerScreen'), { ssr: false });

export default function Page() {
  return (
    <ErrorBoundary>
      <PlayerScreen />
    </ErrorBoundary>
  );
}
