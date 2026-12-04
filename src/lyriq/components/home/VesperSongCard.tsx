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
 * High-performance Vesper chamfered glass song card.
 * Uses pure GPU-friendly gradients + chamfered clip-path (no per-card backdrop-filter
 * so 3D orbiting stays locked at 60/120fps on mobile Safari).
 * Shows only the essentials: title, date, and Lyrics / Melody / Beat status pills.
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
  const dateText = dateLine(song) || 'Today';
  const cats = songCategories(song);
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
      className="vesper-card group relative h-[224px] w-[178px] sm:h-[252px] sm:w-[202px] select-none cursor-pointer"
      style={{ contain: 'layout style' }}
      role="button"
      tabIndex={0}
      aria-label={`Open ${title}, ${dateText}`}
      onClick={handleOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(song.id);
        }
      }}
    >
      {/* Chamfered Vesper glass slab */}
      <div
        className={`relative flex h-full w-full flex-col justify-between overflow-hidden px-4 pt-3.5 pb-4 text-[#f5f5f7] transition-transform duration-150 ease-[var(--ease-out)] group-active:scale-[0.97] ${
          isPreviewing ? 'ring-1 ring-[#c8dcff]/55' : ''
        }`}
        style={{
          clipPath:
            'polygon(22px 0%, 100% 0%, 100% calc(100% - 22px), calc(100% - 22px) 100%, 0% 100%, 0% 22px)',
          background:
            'linear-gradient(155deg, rgba(28, 39, 64, 0.92) 0%, rgba(11, 16, 28, 0.96) 55%, rgba(20, 29, 48, 0.94) 100%)',
        }}
      >
        {/* Subtle diagonal Vesper glass sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(125deg, rgba(220, 234, 255, 0.16) 0%, rgba(190, 212, 250, 0.03) 28%, transparent 52%, rgba(215, 232, 255, 0.1) 100%)',
          }}
        />

        {/* Single lightweight chamfered border + corner accent wedges */}
        <svg
          aria-hidden="true"
          viewBox="0 0 202 252"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <polygon
            points="22,0.75 201.25,0.75 201.25,230 180,251.25 0.75,251.25 0.75,22"
            fill="none"
            stroke={isPreviewing ? 'rgba(215, 232, 255, 0.65)' : 'rgba(200, 218, 248, 0.34)'}
            strokeWidth="1.25"
          />
          <polygon
            points="25,5.5 196.5,5.5 196.5,227 177,246.5 5.5,246.5 5.5,25"
            fill="none"
            stroke="rgba(210, 226, 255, 0.11)"
            strokeWidth="0.85"
          />
        </svg>

        {/* Top row: instant audio preview button (if audio exists) + menu trigger */}
        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            {hasPreviewAudio && onTogglePreview ? (
              <button
                type="button"
                aria-label={isPreviewing ? `Pause ${title}` : `Play ${title}`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePreview(song.id);
                }}
                className={`hit-44 flex h-9 w-9 items-center justify-center rounded-full border transition-[transform,background-color,color] active:scale-90 cursor-pointer ${
                  isPreviewing
                    ? 'border-[#d6e5ff]/80 bg-[#e6eeff] text-[#090e1a]'
                    : 'border-white/18 bg-white/[0.08] text-[#eef3ff] hover:bg-white/[0.16]'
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

        {/* Center: Song Title */}
        <div className="relative z-10 my-auto py-1">
          <h3
            className="line-clamp-2 text-[20px] sm:text-[22px] leading-[1.15] font-semibold tracking-[-0.025em] text-[#f5f7fc]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {title}
          </h3>
          <p className="mt-1.5 text-[11px] font-medium tabular-nums text-[#8e9db8]">
            {dateText}
          </p>
        </div>

        {/* Bottom: Clean Lyrics / Melody / Beat status pills (zero redundant labels) */}
        <div className="relative z-10 flex items-center gap-1.5 border-t border-white/[0.08] pt-2.5">
          {ALL_PILLARS.map((pillar) => {
            const active =
              (pillar === 'Lyrics' && cats.hasLyrics) ||
              (pillar === 'Melody' && cats.hasMelody) ||
              (pillar === 'Beat' && cats.hasBeat);
            return (
              <span
                key={pillar}
                className={`flex-1 rounded-md border py-1 text-center text-[10px] font-medium tracking-[0.02em] ${
                  active
                    ? 'border-[#b9d0ff]/45 bg-[#c8dcff]/18 text-[#f2f6ff]'
                    : 'border-white/[0.07] bg-white/[0.02] text-[#7a88a3]/55'
                }`}
              >
                {pillar}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default memo(VesperSongCard);
