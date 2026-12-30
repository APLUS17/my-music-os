import { useEffect, useRef } from 'react';

/**
 * Two-finger pinch on an element. Fingers moving together (scale < 0.86) calls onPinchIn once,
 * moving apart (scale > 1.14) calls onPinchOut once, then the gesture is spent until the next touch.
 * Touch listeners are passive so ordinary one-finger scrolling is never touched. Safari's own
 * pinch-to-zoom of the page is switched off on this element only (iOS gesture events here, and
 * touch-action: pan-x pan-y in CSS via .lq-pinch-area), so a pinch never does both.
 */
export function usePinchZoom(
  ref: React.RefObject<HTMLElement | null>,
  onPinchIn: () => void,
  onPinchOut: () => void,
  /** Changes when the element mounts or unmounts (the ref alone cannot say), so listeners re-attach. */
  mountKey?: unknown
) {
  const inRef = useRef(onPinchIn);
  const outRef = useRef(onPinchOut);
  useEffect(() => { inRef.current = onPinchIn; outRef.current = onPinchOut; });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let start = 0;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const onStart = (e: TouchEvent) => { start = e.touches.length === 2 ? dist(e.touches) : 0; };
    const onMove = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !start) return;
      const scale = dist(e.touches) / start;
      if (scale < 0.86) { start = 0; inRef.current(); }
      else if (scale > 1.14) { start = 0; outRef.current(); }
    };
    const onEnd = () => { start = 0; };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: true });
    el.addEventListener('touchend', onEnd, { passive: true });
    el.addEventListener('touchcancel', onEnd, { passive: true });
    // iOS Safari sends its own gesture events for pinch; cancelling them here keeps the page from zooming.
    const stop = (e: Event) => e.preventDefault();
    el.addEventListener('gesturestart', stop);
    el.addEventListener('gesturechange', stop);
    el.addEventListener('gestureend', stop);
    return () => {
      el.removeEventListener('gesturestart', stop);
      el.removeEventListener('gesturechange', stop);
      el.removeEventListener('gestureend', stop);
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, [ref, mountKey]);
}
