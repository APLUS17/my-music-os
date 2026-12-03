'use client';

import { memo } from 'react';
import { MoreHorizontal, Pause, Pin, Play } from 'lucide-react';
import type { SongSession } from '../../types';
import { dateLine, songCategories, type SongCategoryKind } from '../../utils/library';

export interface VesperSongCardProps {
  song: SongSession;
  onOpen: (id: string) => void;
  onMenu: (id: string) => void;
  /** True while this card's audio preview is currently playing in the 3D orbit. */
  isPreviewing?: boolean;
  /** Toggles inline audio preview for this card without leaving the 3D orbit. */
  onTogglePreview?: (id: string) => void;
  /** True when the user just finished a drag gesture so accidental tap-opens are suppressed. */
  isDragging?: () => boolean;
}

const ALL_PILLARS: SongCategoryKind[] = ['Lyrics', 'Melody', 'Beat'];

/**
 * Vesper-inspired chamfered obsidian-glass song card.
 * Displays the song title plus three scannable metadata lines:
 *   1. Date
 *   2. Category summary (Lyrics / Melody / Beat)
 *   3. Pillar status indicators (Lyrics, Melody, Beat) so the user sees at a glance
 *      whether they started writing, recorded a melody idea, or attached a beat.
 */
function VesperSongCard({
  song,
  onOpen,
  onMenu,
  isPreviewing = false,
  onTogglePreview,
  isDragging,
}: VesperSongCardProps) {
  const title = song.title?.trim() || 'Untitled Track';
  const dateText = dateLine(song) || 'Just now';
  const cats = songCategories(song);
  const categoryLine = cats.labels.length > 0 ? cats.labels.join(' · ') : 'Blank';
  const hasPreviewAudio = Boolean(
    song.sections.some((s) => s.voiceNotes?.some((t) => Boolean(t.audioUrl))) ||
      (song.importedBeat && !song.importedBeat.isStarter && song.importedBeat.audioUrl),
  );

  const handleOpen = () => {
    if (isDragging?.()) return;
    onOpen(song.id);
  };

  return (
    <div
      className="vesper-card group relative w-[184px] sm:w-[208px] h-[236px] sm:h-[264px] select-none cursor-pointer"
      role="button"
      tabIndex={0}
      aria-label={`Open ${title}, ${categoryLine}, ${dateText}`}
      onClick={handleOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(song.id);
        }
      }}
    >
      {/* Top-left & bottom-right chamfered glass corner wedges (Vesper signature) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 208 264"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
      >
        {/* Top-left triangular corner tab */}
        <path
          d="M 4 22 L 22 4 L 6 4 Q 4 4 4 6 Z"
          fill="rgba(165, 190, 230, 0.14)"
          stroke="rgba(215, 228, 250, 0.42)"
          strokeWidth="1"
        />
        {/* Bottom-right triangular corner tab */}
        <path
          d="M 204 242 L 186 260 L 202 260 Q 204 260 204 258 Z"
          fill="rgba(165, 190, 230, 0.14)"
          stroke="rgba(215, 228, 250, 0.42)"
          strokeWidth="1"
        />
      </svg>

      {/* Main chamfered glass slab */}
      <div
        className="relative flex h-full w-full flex-col justify-between overflow-hidden px-4 pt-3.5 pb-4 text-[#f5f5f7] transition-transform duration-200 ease-[var(--ease-out)] group-active:scale-[0.97]"
        style={{
          clipPath:
            'polygon(24px 0%, 100% 0%, 100% calc(100% - 24px), calc(100% - 24px) 100%, 0% 100%, 0% 24px)',
          background:
            'linear-gradient(155deg, rgba(24, 33, 54, 0.74) 0%, rgba(10, 14, 24, 0.84) 54%, rgba(18, 25, 42, 0.78) 100%)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
        }}
      >
        {/* Diagonal Vesper specular sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(125deg, rgba(215, 230, 255, 0.18) 0%, rgba(190, 212, 250, 0.05) 26%, transparent 48%, rgba(165, 195, 245, 0.07) 78%, rgba(220, 235, 255, 0.14) 100%)',
          }}
        />

        {/* Double hairline glass rim SVG (follows exact chamfered silhouette) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 208 264"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <defs>
            <linearGradient id={`vesper-rim-${song.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="rgba(235, 243, 255, 0.62)" />
              <stop offset="45%" stopColor="rgba(165, 188, 224, 0.22)" />
              <stop offset="100%" stopColor="rgba(225, 236, 255, 0.48)" />
            </linearGradient>
          </defs>
          <polygon
            points="24,0.75 207.25,0.75 207.25,240 184,263.25 0.75,263.25 0.75,24"
            fill="none"
            stroke={`url(#vesper-rim-${song.id})`}
            strokeWidth="1.25"
          />
          <polygon
            points="27,5.5 202.5,5.5 202.5,237 181,258.5 5.5,258.5 5.5,27"
            fill="none"
            stroke="rgba(210, 226, 255, 0.13)"
            strokeWidth="0.9"
          />
        </svg>

        {/* Top chrome: inline audio preview / pin status + discreet menu trigger */}
        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            {hasPreviewAudio && onTogglePreview ? (
              <button
                type="button"
                aria-label={isPreviewing ? `Pause preview of ${title}` : `Listen to preview of ${title}`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePreview(song.id);
                }}
                className={`hit-44 flex h-8 w-8 items-center justify-center rounded-full border transition-colors cursor-pointer ${
                  isPreviewing
                    ? 'border-[#c8dcff]/65 bg-[#e6eeff] text-[#090e1a]'
                    : 'border-white/18 bg-white/[0.08] text-[#eef3ff] hover:bg-white/[0.18]'
                }`}
              >
                {isPreviewing ? (
                  <Pause className="h-3.5 w-3.5 fill-current" />
                ) : (
                  <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
                )}
              </button>
            ) : null}
            {song.isFavorite ? (
              <Pin className="h-3 w-3 fill-current text-[#d4e3ff]" aria-label="Pinned" />
            ) : !hasPreviewAudio ? (
              <span className="h-1.5 w-1.5 rounded-full bg-[#b9c7e2]/45" aria-hidden="true" />
            ) : null}
          </div>
          <button
            type="button"
            aria-label={`More for ${title}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onMenu(song.id);
            }}
            className="hit-44 -mr-1.5 -mt-1 flex h-8 w-8 items-center justify-center rounded-full text-[#b9c7e2]/70 transition-colors hover:bg-white/10 hover:text-[#f5f5f7] cursor-pointer"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </div>

        {/* Centerpiece: Song Title */}
        <div className="relative z-10 my-auto py-2">
          <h3
            className="line-clamp-2 text-[20px] sm:text-[22px] leading-[1.16] font-semibold tracking-[-0.025em] text-[#f5f7fc]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {title}
          </h3>
        </div>

        {/* Bottom: Three clean lines of metadata */}
        <div className="relative z-10 space-y-2 border-t border-white/[0.1] pt-2.5">
          {/* Line 1: Date */}
          <div className="flex items-center justify-between gap-2 text-[11px] leading-none">
            <span className="text-[#8e9db8]">Date</span>
            <span className="font-medium tabular-nums text-[#dce5f7]">{dateText}</span>
          </div>

          {/* Line 2: Category */}
          <div className="flex items-center justify-between gap-2 text-[11px] leading-none">
            <span className="text-[#8e9db8]">Category</span>
            <span className="truncate font-medium text-[#e6eeff]">{categoryLine}</span>
          </div>

          {/* Line 3: Lyrics / Melody / Beat at-a-glance indicators */}
          <div className="flex items-center gap-1.5 pt-0.5" aria-label="Track progress pillars">
            {ALL_PILLARS.map((pillar) => {
              const active =
                (pillar === 'Lyrics' && cats.hasLyrics) ||
                (pillar === 'Melody' && cats.hasMelody) ||
                (pillar === 'Beat' && cats.hasBeat);
              return (
                <span
                  key={pillar}
                  className={`flex-1 rounded-md border py-1 text-center text-[10px] font-medium tracking-[0.02em] transition-colors ${
                    active
                      ? 'border-[#b9d0ff]/45 bg-[#c8dcff]/18 text-[#f2f6ff]'
                      : 'border-white/[0.08] bg-white/[0.02] text-[#7a88a3]/65'
                  }`}
                >
                  {pillar}
                </span>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export default memo(VesperSongCard);
