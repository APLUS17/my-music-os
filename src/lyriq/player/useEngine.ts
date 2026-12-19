import { useEffect, useReducer, useState } from 'react';
import type { AudioEngine } from './cdx/audio/engine';

/** Re-renders when the engine's track, play state or durations change. */
export function useEngineEvents(engine: AudioEngine) {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const f = () => bump();
    engine.on('track', f);
    engine.on('state', f);
    engine.on('durations', f);
    engine.on('error', f);
  }, [engine]);
}

/** Current time and duration, refreshed ~5x a second while mounted. */
export function useEngineClock(engine: AudioEngine) {
  const [t, setT] = useState({ time: 0, duration: 0 });
  useEffect(() => {
    const id = window.setInterval(() => {
      setT(prev => {
        const time = engine.time;
        const duration = engine.duration;
        return Math.abs(prev.time - time) < 0.05 && prev.duration === duration ? prev : { time, duration };
      });
    }, 200);
    return () => window.clearInterval(id);
  }, [engine]);
  return t;
}
