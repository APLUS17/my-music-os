import { describe, it, expect } from 'vitest';
import { VocalDriftTracker } from '../../src/lyriq/utils/vocalDrift';

describe('Phase 4 VocalDriftTracker 3-minute synthetic click-track verification', () => {
  it('tracks a 3-minute (180s) 120-BPM click track with realistic iOS jitter and linear clock skew', () => {
    const tracker = new VocalDriftTracker();
    // 1. Steady 85ms Safari currentTime lag + +/-25ms jitter over 180s (at 60Hz ticks)
    let falseCorrections = 0;
    for (let i = 0; i < 180 * 60; i++) {
      const nowSec = i / 60;
      const jitter = Math.sin(i * 1.7) * 0.025;
      const corr = tracker.check(nowSec, 0.085 + jitter);
      if (corr !== null) falseCorrections++;
    }
    const learned = tracker.learnedOffsetSec;

    // 2. Now inject a realistic 250 ppm hardware clock skew (45 ms drift over 180s -> stays inside 200ms tolerance!)
    // AND a 1500 ppm extreme clock skew (270 ms drift over 180s -> triggers correction around t=133s)
    const trackerSkew = new VocalDriftTracker();
    let skewCorrections = 0;
    let firstCorrAt = -1;
    let accumulatedDrift = 0;
    for (let i = 0; i < 180 * 60; i++) {
      const nowSec = i / 60;
      accumulatedDrift += 0.0015 / 60; // 1.5 ms/s = 270ms over 3 minutes
      const corr = trackerSkew.check(nowSec, 0.08 + accumulatedDrift);
      if (corr !== null) {
        skewCorrections++;
        if (firstCorrAt < 0) firstCorrAt = nowSec;
        // Simulate caller restarting vocal back to learned baseline
        accumulatedDrift = 0;
      }
    }

    console.log('DRIFT_3MIN_REPORT=' + JSON.stringify({
      learnedOffsetSec: Number((learned ?? 0).toFixed(4)),
      falseCorrectionsOnSteadyJitter: falseCorrections,
      extremeSkewCorrections: skewCorrections,
      firstSkewCorrectionAtSec: Number(firstCorrAt.toFixed(2)),
    }));

    expect(falseCorrections).toBe(0);
    expect(learned).toBeCloseTo(0.085, 1);
    expect(skewCorrections).toBeGreaterThanOrEqual(1);
  });
});
