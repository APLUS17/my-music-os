'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { guideSteps, isGuideFinished, type GuideTarget } from '../../utils/guide';

/** Padding between the control and the box. */
const PAD = 6;
/** Typing counts as done after a short pause, so the box does not jump away mid-word. */
const TYPING_PAUSE_MS = 1500;
const TICK_MS = 80;

interface Box { top: number; left: number; width: number; height: number; radius: number }
interface View { target: GuideTarget | null; text: string; box: Box | null; keyboardTop?: number }

interface GuideTourProps {
  inEditor: boolean;
  sessionId: string;
  hasAudio: boolean;
  isPlaying: boolean;
  isRecording: boolean;
  isCountingDown: boolean;
  /** All lyrics of the open song, and how many takes it has. */
  lyrics: string;
  takeCount: number;
  onEnd: (reason: 'finished' | 'skipped') => void;
}

/** The control marked `data-guide={target}` that is on screen, clear of the keyboard and not covered. */
function findBox(target: GuideTarget): Box | null {
  const vv = window.visualViewport;
  const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
  for (const el of document.querySelectorAll<HTMLElement>(`[data-guide="${target}"]`)) {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    if (!r.width || x < 0 || x > window.innerWidth || y < 0 || y > bottom) continue;
    const top = document.elementFromPoint(x, y);
    if (!top || !el.contains(top)) continue;
    const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 8;
    // The Beat button has its name hanging below the button: keep it inside the box.
    const end = target === 'beat' ? Math.max(r.bottom, ...Array.from(el.children, c => c.getBoundingClientRect().bottom)) : r.bottom;
    return {
      top: Math.round(r.top) - PAD,
      left: Math.round(r.left) - PAD,
      width: Math.round(r.width) + PAD * 2,
      height: Math.round(end - r.top) + PAD * 2,
      radius: Math.min(radius, r.height / 2) + PAD,
    };
  }
  return null;
}

const sameBox = (a: Box | null, b: Box | null) =>
  a === b || Boolean(a && b && a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height);

/**
 * Walks a new user through their first song: a thin box sits around the next real control and moves
 * on when they have used it. It never blocks a tap, so they can also wander off and come back.
 */
export default function GuideTour(props: GuideTourProps) {
  const latest = useRef(props);
  useEffect(() => { latest.current = props; });
  const [view, setView] = useState<View | null>(null);

  useEffect(() => {
    const done = { played: false, wrote: false, recorded: false };
    let opened: { id: string; lyrics: string; takes: number } | null = null;
    let lastLyrics = '';
    let lyricsChangedAt = 0;
    let shown: View | null = null;
    let pending: { target: GuideTarget; box: Box } | null = null;
    const show = (next: View | null) => {
      if (shown?.target === next?.target && shown?.text === next?.text && shown?.keyboardTop === next?.keyboardTop && sameBox(shown?.box ?? null, next?.box ?? null)) return;
      shown = next;
      setView(next);
    };

    const tick = () => {
      const p = latest.current;
      if (p.inEditor) {
        if (opened?.id !== p.sessionId) {
          opened = { id: p.sessionId, lyrics: p.lyrics, takes: p.takeCount };
          lastLyrics = p.lyrics;
        }
        if (p.lyrics !== lastLyrics) {
          lastLyrics = p.lyrics;
          lyricsChangedAt = Date.now();
        }
        if (p.isPlaying) done.played = true;
        if (p.takeCount > opened.takes) done.recorded = true;
        if (p.lyrics.trim() && p.lyrics !== opened.lyrics && Date.now() - lyricsChangedAt > TYPING_PAUSE_MS) done.wrote = true;
      }
      const state = { ...done, inEditor: p.inEditor, hasOpenedSong: opened !== null, hasAudio: p.hasAudio, isRecording: p.isRecording, isCountingDown: p.isCountingDown };
      if (isGuideFinished(state)) {
        p.onEnd('finished');
        return;
      }

      const steps = guideSteps(state);
      for (const step of steps) {
        const box = findBox(step.target);
        if (!box) continue;
        // A new control may still be sliding in: wait until it holds still for one tick.
        if (shown?.target !== step.target && !(pending?.target === step.target && sameBox(pending.box, box))) {
          pending = { target: step.target, box };
          if (shown?.target && !findBox(shown.target)) show(null);
          return;
        }
        pending = null;
        show({ ...step, box });
        return;
      }
      pending = null;
      const vv = window.visualViewport;
      const keyboardUp = vv && window.innerHeight - vv.height - vv.offsetTop > 120;
      show(steps.length && keyboardUp ? { target: null, text: 'Close the keyboard for the next step', box: null, keyboardTop: Math.round(vv.offsetTop + vv.height) } : null);
    };

    const timer = window.setInterval(tick, TICK_MS);
    return () => window.clearInterval(timer);
  }, []);

  if (!view || typeof document === 'undefined') return null;
  const { box } = view;
  const middle = box ? box.left + box.width / 2 : window.innerWidth / 2;
  const align = middle < window.innerWidth / 3 ? 'justify-start' : middle > (window.innerWidth * 2) / 3 ? 'justify-end' : 'justify-center';
  const tipAbove = box !== null && box.top + box.height / 2 > window.innerHeight / 2;
  const tipStyle = !box
    ? { top: (view.keyboardTop ?? 0) - 56 }
    : tipAbove
      ? { bottom: window.innerHeight - box.top + 10 }
      : { top: box.top + box.height + 10 };

  return createPortal(
    <div data-testid="guide" data-guide-step={view.target ?? 'keyboard'} className="pointer-events-none fixed inset-0 z-[190]">
      {box ? (
        <div
          aria-hidden="true"
          className="lq-guide-box fixed border-2 border-[var(--lq-accent)]"
          style={{ top: box.top, left: box.left, width: box.width, height: box.height, borderRadius: box.radius }}
        />
      ) : null}
      <div className={`fixed inset-x-3 flex ${align}`} style={tipStyle}>
        <div key={view.text} className="lq-guide-tip pointer-events-auto flex min-h-[44px] items-center rounded-full border border-[var(--lq-accent)] bg-[var(--lq-ink)] pl-4 text-[15px] font-semibold text-[var(--lq-bg)]">
          <span role="status">{view.text}</span>
          <button
            type="button"
            onPointerDown={e => e.preventDefault()}
            onClick={() => latest.current.onEnd('skipped')}
            className="min-h-[44px] rounded-full px-4 text-[13px] font-medium cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-current"
          >
            Skip
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
