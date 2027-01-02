'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GUIDE_TEXT, type GuideScreen, type GuideTarget } from '../../utils/guide';

/** Padding between the control and the box. */
const PAD = 6;
const TICK_MS = 80;

interface Box { target: GuideTarget; top: number; left: number; width: number; height: number; radius: number }

interface GuideTourProps {
  /** The screen that is open and still needs its look around, or null. */
  screen: GuideScreen | null;
  /** They used something, closed it or moved on: do not show this screen's again. */
  onSeen: (screen: GuideScreen) => void;
  onSkip: () => void;
}

/** Box around every control marked `data-guide={target}` that is on screen, clear of the keyboard and not covered. */
function findBox(target: GuideTarget): Box | null {
  const vv = window.visualViewport;
  const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
  let box: { top: number; left: number; right: number; bottom: number; radius: number } | null = null;
  for (const el of document.querySelectorAll<HTMLElement>(`[data-guide="${target}"]`)) {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    if (!r.width || x < 0 || x > window.innerWidth || y < 0 || y > bottom) continue;
    const top = document.elementFromPoint(x, y);
    if (!top || !el.contains(top)) continue;
    const radius = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 8, r.height / 2);
    // Only the three ways to start share one box (and their names hang below the buttons).
    if (target !== 'start') {
      box = { top: r.top, left: r.left, right: r.right, bottom: r.bottom, radius };
      break;
    }
    for (const part of [r, ...Array.from(el.children, c => c.getBoundingClientRect())]) {
      box = box
        ? { top: Math.min(box.top, part.top), left: Math.min(box.left, part.left), right: Math.max(box.right, part.right), bottom: Math.max(box.bottom, part.bottom), radius }
        : { top: part.top, left: part.left, right: part.right, bottom: part.bottom, radius };
    }
  }
  if (!box) return null;
  return {
    target,
    top: Math.round(box.top) - PAD,
    left: Math.round(box.left) - PAD,
    width: Math.round(box.right - box.left) + PAD * 2,
    height: Math.round(box.bottom - box.top) + PAD * 2,
    radius: target === 'start' ? 20 : box.radius + PAD,
  };
}

function findBoxes(screen: GuideScreen | null): Box[] {
  if (screen === 'home') {
    const box = findBox('start') ?? findBox('add');
    return box ? [box] : [];
  }
  if (screen === 'editor') {
    // All or nothing: a sheet, the keyboard or the lyric view means they are already busy.
    const boxes = (['beat', 'write', 'record'] as const).map(findBox);
    return boxes.every(b => b !== null) ? boxes : [];
  }
  return [];
}

const keyOf = (boxes: Box[]) => boxes.map(b => [b.target, b.top, b.left, b.width, b.height].join()).join('|');

/** A quiet look around for new people. Thin boxes mark the main controls; nothing is blocked and nothing is required. */
export default function GuideTour({ screen, onSeen, onSkip }: GuideTourProps) {
  const [boxes, setBoxes] = useState<Box[]>([]);
  const onSeenRef = useRef(onSeen);
  useEffect(() => { onSeenRef.current = onSeen; });

  useEffect(() => {
    if (!screen) return;
    let shown = '';
    let last = '';
    const tick = () => {
      const next = findBoxes(screen);
      const key = keyOf(next);
      // Things may still be sliding in: only show what has held still for a tick.
      const show = key === last ? key : '';
      last = key;
      if (show === shown) return;
      shown = show;
      setBoxes(show ? next : []);
    };
    const timer = window.setInterval(tick, TICK_MS);
    // Using any marked control (apart from opening the + menu) means they have found their way.
    const onClick = (e: MouseEvent) => {
      const used = (e.target as Element | null)?.closest?.('[data-guide]')?.getAttribute('data-guide');
      if (used && used !== 'add') onSeenRef.current(screen);
    };
    document.addEventListener('click', onClick, true);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('click', onClick, true);
      // Leaving after it was on screen counts as seen; + closing and reopening does not get here.
      if (shown && screen === 'editor') onSeenRef.current(screen);
      setBoxes([]);
    };
  }, [screen]);

  if (!screen || !boxes.length || typeof document === 'undefined') return null;
  const write = boxes.find(b => b.target === 'write');
  const record = boxes.find(b => b.target === 'record');
  const button = 'pointer-events-auto min-h-[44px] rounded-full px-4 cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-current';

  return createPortal(
    <div data-testid="guide" data-guide-screen={screen} className="pointer-events-none fixed inset-0 z-[190]">
      {boxes.map(box => {
        const text = GUIDE_TEXT[box.target];
        const middle = box.left + box.width / 2;
        // The page's label sits right so it does not cover Add section.
        const align = box.target === 'write' ? 'justify-end' : middle < window.innerWidth / 3 ? 'justify-start' : middle > (window.innerWidth * 2) / 3 ? 'justify-end' : 'justify-center';
        const above = box.top + box.height / 2 > window.innerHeight / 2;
        return (
          <div key={box.target}>
            <div
              aria-hidden="true"
              data-guide-box={box.target}
              className="lq-guide-box fixed border-2 border-[var(--lq-accent)]"
              style={{ top: box.top, left: box.left, width: box.width, height: box.height, borderRadius: box.radius }}
            />
            {text ? (
              <div className={`fixed inset-x-3 flex ${align}`} style={above ? { bottom: window.innerHeight - box.top + 10 } : { top: box.top + box.height + 10 }}>
                <div className={`lq-guide-tip flex items-center rounded-full border border-[var(--lq-accent)] bg-[var(--lq-ink)] text-[15px] font-semibold text-[var(--lq-bg)] ${screen === 'home' ? 'min-h-[44px] pl-4' : 'min-h-[36px] px-4'}`}>
                  <span role="status">{text}</span>
                  {screen === 'home' ? (
                    <button type="button" onClick={onSkip} className={`${button} text-[13px] font-medium`}>Skip</button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        );
      })}
      {screen === 'editor' && write && record ? (
        <div className="fixed inset-x-3 flex -translate-y-1/2 justify-center" style={{ top: (write.top + write.height + record.top) / 2 }}>
          <button type="button" onClick={() => onSeen('editor')} className={`${button} lq-guide-tip bg-[var(--lq-ink)] px-5 text-[15px] font-semibold text-[var(--lq-bg)]`}>
            Got it
          </button>
        </div>
      ) : null}
    </div>,
    document.body
  );
}
