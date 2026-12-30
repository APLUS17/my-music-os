import { memo, useEffect, useState, type RefObject } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import type { SongSection } from '../types';
import { getSectionColorPalette } from './MasterPlaybackDock';

interface SectionRailProps {
  sections: SongSection[];
  containerRef: RefObject<HTMLElement | null>;
  /** 'in': one section per screen. 'out': the whole song at once. */
  zoom: 'in' | 'out';
  onToggleZoom: () => void;
  onJump: (sectionId: string) => void;
}

/** Right-edge dots, one per section (zoomed in), and the zoom button above them. */
function SectionRail({ sections, containerRef, zoom, onToggleZoom, onJump }: SectionRailProps) {
  const [nearestId, setNearestId] = useState<string | null>(sections[0]?.id ?? null);

  // Which section is at the top of the screen right now.
  useEffect(() => {
    const el = containerRef.current;
    if (!el || zoom !== 'in') return;
    const update = () => {
      let best: string | null = null;
      let bestDist = Infinity;
      for (const s of sections) {
        const block = document.getElementById(`section-block-${s.id}`);
        if (!block) continue;
        const d = Math.abs(block.offsetTop - el.offsetTop - el.scrollTop);
        if (d < bestDist) { bestDist = d; best = s.id; }
      }
      setNearestId(best);
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    return () => el.removeEventListener('scroll', update);
  }, [containerRef, sections, zoom]);

  if (sections.length < 2) return null;

  return (
    <>
      <div className="fixed right-1 top-[calc(5.5rem+env(safe-area-inset-top))] z-20">
        <button
          type="button"
          onClick={onToggleZoom}
          aria-label={zoom === 'in' ? 'Zoom out to the whole song' : 'Zoom in to one section'}
          className="w-11 h-11 flex items-center justify-center rounded-full text-zinc-400 hover:text-white active:scale-90 transition-all cursor-pointer"
        >
          {zoom === 'in' ? <Minimize2 className="w-[18px] h-[18px]" /> : <Maximize2 className="w-[18px] h-[18px]" />}
        </button>
      </div>
      {zoom === 'in' && (
        <nav aria-label="Sections" className="fixed right-1 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center">
          {sections.map((s) => {
            const on = s.id === nearestId;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onJump(s.id)}
                aria-label={`Go to ${s.type ?? 'section'}`}
                aria-current={on}
                className="w-11 h-7 flex items-center justify-center cursor-pointer"
              >
                <span
                  className={`block rounded-full transition-all ${on ? 'w-1.5 h-5' : 'w-1.5 h-1.5 opacity-60'}`}
                  style={{ backgroundColor: getSectionColorPalette(s.type).solid }}
                />
              </button>
            );
          })}
        </nav>
      )}
    </>
  );
}

export default memo(SectionRail);
