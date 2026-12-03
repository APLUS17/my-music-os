'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Headphones,
  Loader2,
  Pause,
  PenLine,
  Play,
  Repeat,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type { ImportedBeat } from '../../types';
import { formatDuration } from '../../utils/library';

export interface ListenScreenProps {
  open: boolean;
  beats: ImportedBeat[];
  isImporting: boolean;
  onClose: () => void;
  /** Decodes and stores an uploaded audio file without opening the editor. */
  onUploadFiles: (files: FileList | File[]) => Promise<ImportedBeat | null>;
  /** Saves the beat as a floating Beat card in the 3D orbit and closes the player. */
  onSaveAsCard: (beat: ImportedBeat) => void;
  /** Opens the beat directly in the lyric editor dock. */
  onWriteWithBeat: (beat: ImportedBeat) => void;
}

/**
 * Clean Music Player screen launched from the bottom CTA's Listen option.
 * Lets users upload & audition audio freely without being forced into writing.
 */
export default function ListenScreen({
  open,
  beats,
  isImporting,
  onClose,
  onUploadFiles,
  onSaveAsCard,
  onWriteWithBeat,
}: ListenScreenProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLooping, setIsLooping] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const activeBeat = beats.find((b) => b.id === selectedId) ?? beats[0] ?? null;

  // Clean up audio whenever closed or beat changes
  useEffect(() => {
    const el = audioRef.current;
    if (!open) {
      if (el) {
        el.pause();
        el.currentTime = 0;
      }
      setIsPlaying(false);
      setCurrentTime(0);
      return;
    }
  }, [open]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el || !activeBeat?.audioUrl) return;
    el.pause();
    el.src = activeBeat.audioUrl;
    el.loop = isLooping;
    el.load();
    setCurrentTime(0);
    setDuration(activeBeat.duration || 0);
    setIsPlaying(false);
  }, [activeBeat?.id, activeBeat?.audioUrl, activeBeat?.duration, isLooping]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.loop = isLooping;
  }, [isLooping]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || !activeBeat?.audioUrl) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const uploaded = await onUploadFiles(files);
    e.target.value = '';
    if (uploaded) {
      setSelectedId(uploaded.id);
    }
  };

  const totalSec = duration || activeBeat?.duration || 0;
  const progress = totalSec > 0 ? Math.min(1, currentTime / totalSec) : 0;

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="listen-screen"
          role="dialog"
          aria-modal="true"
          aria-label="Listen to beats"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
          className="fixed inset-0 z-[70] flex flex-col bg-[#03050a] text-[#f5f7fc]"
          style={{
            background:
              'radial-gradient(circle at 50% 25%, rgba(34, 52, 92, 0.45) 0%, #03050a 72%)',
          }}
        >
          <audio
            ref={audioRef}
            onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
            onLoadedMetadata={(e) => {
              if (Number.isFinite(e.currentTarget.duration)) {
                setDuration(e.currentTarget.duration);
              }
            }}
            onEnded={() => setIsPlaying(false)}
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac"
            onChange={handleUpload}
            className="hidden"
          />

          {/* Top header */}
          <header className="flex items-center justify-between px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-2">
            <span className="inline-flex items-center gap-2 text-xs font-medium tracking-[0.16em] text-[#93a4c4] uppercase">
              <Headphones className="h-3.5 w-3.5" />
              <span>Listen</span>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isImporting}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-4 text-xs font-medium text-[#e6eeff] hover:bg-white/[0.12] disabled:opacity-50 cursor-pointer"
              >
                {isImporting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>Upload</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close music player"
                className="flex h-11 w-11 items-center justify-center rounded-full border border-white/12 bg-white/[0.04] text-[#c5d3ee] hover:bg-white/[0.1] hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </header>

          {/* Main player stage */}
          <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center overflow-y-auto px-5 pb-[calc(2rem+env(safe-area-inset-bottom))]">
            {!activeBeat ? (
              <button
                type="button"
                disabled={isImporting}
                onClick={() => fileInputRef.current?.click()}
                className="mx-auto flex w-full flex-col items-center rounded-3xl border border-dashed border-white/20 bg-[#0d1424]/75 px-6 py-12 text-center backdrop-blur-lg transition-colors hover:border-[#a8c5ff]/55 hover:bg-[#131d34]/80 cursor-pointer"
              >
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/15 bg-white/[0.06] text-[#c5d9ff]">
                  {isImporting ? (
                    <Loader2 className="h-6 w-6 animate-spin" />
                  ) : (
                    <Upload className="h-6 w-6" />
                  )}
                </span>
                <span
                  className="mt-4 text-xl font-semibold tracking-tight text-[#f5f7fc]"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Upload a beat to listen
                </span>
                <span className="mt-1.5 text-sm text-[#8e9db8]">
                  Vibe with it here, or save it as a floating card to write to later.
                </span>
                <span className="mt-3 font-mono text-[11px] text-[#7888a6]">
                  MP3 · WAV · M4A · FLAC
                </span>
              </button>
            ) : (
              <div className="space-y-6">
                {/* Vesper glass player slab */}
                <div
                  className="relative overflow-hidden rounded-3xl border border-white/15 p-6 backdrop-blur-lg"
                  style={{
                    background:
                      'linear-gradient(155deg, rgba(24, 33, 54, 0.74) 0%, rgba(10, 14, 24, 0.88) 100%)',
                  }}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium tracking-[0.14em] text-[#8e9db8] uppercase">
                        Now Playing
                      </p>
                      <h2
                        className="mt-1 truncate text-2xl font-semibold tracking-tight text-[#f5f7fc]"
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        {activeBeat.name}
                      </h2>
                      <p className="mt-1 font-mono text-xs text-[#93a4c4] tabular-nums">
                        {activeBeat.bpm ? `${Math.round(activeBeat.bpm)} BPM · ` : ''}
                        {formatDuration(Math.round(totalSec))}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsLooping((v) => !v)}
                      aria-pressed={isLooping}
                      aria-label={isLooping ? 'Disable loop' : 'Enable loop'}
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-colors cursor-pointer ${
                        isLooping
                          ? 'border-[#a8c5ff]/50 bg-[#a8c5ff]/18 text-[#e6eeff]'
                          : 'border-white/10 bg-white/[0.04] text-[#8e9db8]'
                      }`}
                    >
                      <Repeat className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Seekable scrubber */}
                  <div className="mt-6">
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, totalSec)}
                      step={0.1}
                      value={currentTime}
                      aria-label="Seek beat position"
                      onChange={(e) => {
                        const next = parseFloat(e.target.value);
                        setCurrentTime(next);
                        if (audioRef.current) audioRef.current.currentTime = next;
                      }}
                      className="h-1.5 w-full accent-[#b9d0ff] cursor-pointer"
                    />
                    <div className="mt-1.5 flex justify-between font-mono text-[11px] text-[#8e9db8] tabular-nums">
                      <span>{formatDuration(Math.floor(currentTime))}</span>
                      <span>{formatDuration(Math.round(totalSec))}</span>
                    </div>
                  </div>

                  {/* Center play/pause */}
                  <div className="mt-5 flex items-center justify-center">
                    <button
                      type="button"
                      onClick={togglePlay}
                      aria-label={isPlaying ? 'Pause beat' : 'Play beat'}
                      className="flex h-16 w-16 items-center justify-center rounded-full bg-[#e6eeff] text-[#090e1a] shadow-lg transition-transform active:scale-95 hover:bg-white cursor-pointer"
                    >
                      {isPlaying ? (
                        <Pause className="h-6 w-6 fill-current" />
                      ) : (
                        <Play className="ml-0.5 h-6 w-6 fill-current" />
                      )}
                    </button>
                  </div>

                  {/* Progress hairline */}
                  <div className="mt-5 h-0.5 w-full overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                    <div
                      className="h-full origin-left bg-[#b9d0ff]/70"
                      style={{ transform: `scaleX(${progress})` }}
                    />
                  </div>
                </div>

                {/* Intentional actions: Save floating card OR open editor */}
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      audioRef.current?.pause();
                      setIsPlaying(false);
                      onSaveAsCard(activeBeat);
                      onClose();
                    }}
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-4 text-sm font-medium text-[#f5f7fc] hover:bg-white/[0.12] cursor-pointer"
                  >
                    <Sparkles className="h-4 w-4 text-[#b9d0ff]" />
                    <span>Save card</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      audioRef.current?.pause();
                      setIsPlaying(false);
                      onWriteWithBeat(activeBeat);
                      onClose();
                    }}
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-[#e6eeff] px-4 text-sm font-semibold text-[#090e1a] hover:bg-white cursor-pointer"
                  >
                    <PenLine className="h-4 w-4" />
                    <span>Write on beat</span>
                  </button>
                </div>

                {/* Other uploaded beats (if more than one) */}
                {beats.length > 1 ? (
                  <div className="space-y-1.5 pt-1">
                    <p className="px-1 text-[11px] font-medium tracking-[0.14em] text-[#8e9db8] uppercase">
                      Your Beats
                    </p>
                    <div className="max-h-40 space-y-1 overflow-y-auto">
                      {beats.map((b) => {
                        const selected = b.id === activeBeat.id;
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => setSelectedId(b.id)}
                            className={`flex min-h-[44px] w-full items-center justify-between rounded-xl px-3.5 text-left text-sm transition-colors cursor-pointer ${
                              selected
                                ? 'border border-[#a8c5ff]/35 bg-[#a8c5ff]/12 text-[#f5f7fc]'
                                : 'border border-transparent bg-white/[0.03] text-[#a8b6d1] hover:bg-white/[0.07]'
                            }`}
                          >
                            <span className="truncate font-medium">{b.name}</span>
                            <span className="ml-3 shrink-0 font-mono text-[11px] text-[#8e9db8] tabular-nums">
                              {formatDuration(Math.round(b.duration || 0))}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </main>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
