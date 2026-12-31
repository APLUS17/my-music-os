'use client';

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronRight, Pause, Play, Square, X } from 'lucide-react';
import type { Take } from '../../../types';
import { formatDuration } from '../../../utils/library';

export interface HomeReceiptData {
  sessionId: string;
  take: Take;
  takeNumber: number;
}

export interface HomeCaptureOverlayProps {
  recordState: 'idle' | 'countdown' | 'recording';
  countdownVal: number | null;
  liveWaveformRef?: RefObject<number[]>;
  receipt: HomeReceiptData | null;
  onStopRecord: () => void;
  onCancelRecord: () => void;
  onDiscardReceipt: (sessionId: string) => void;
  onSaveReceipt: () => void;
  onOpenInStudio: (sessionId: string) => void;
}

function formatRecClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m < 10 ? '0' : ''}${m}:${r < 10 ? '0' : ''}${r}`;
}

/**
 * Sleek full-screen Home capture flow:
 * 1) Recording Overlay: REC 00:08 + [X] Cancel, animated live mic waveform, centered Stop button.
 * 2) Take Receipt: Take 01 · 0:08, inline [▶] scrubber, Discard / Save Note / Open in Studio >.
 */
export default function HomeCaptureOverlay({
  recordState,
  countdownVal,
  liveWaveformRef,
  receipt,
  onStopRecord,
  onCancelRecord,
  onDiscardReceipt,
  onSaveReceipt,
  onOpenInStudio,
}: HomeCaptureOverlayProps) {
  const isRecording = recordState === 'recording';
  const isCountdown = recordState === 'countdown';
  const isCapturing = isRecording || isCountdown;

  // Live elapsed timer for the recording overlay
  const [elapsedSec, setElapsedSec] = useState(0);
  const recStartMsRef = useRef<number>(0);

  useEffect(() => {
    if (!isRecording) {
      setElapsedSec(0);
      return;
    }
    recStartMsRef.current = performance.now();
    const id = window.setInterval(() => {
      setElapsedSec((performance.now() - recStartMsRef.current) / 1000);
    }, 100);
    return () => window.clearInterval(id);
  }, [isRecording]);

  // 60fps Live Mic Waveform Canvas
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (!isCapturing) return;
    let raf = 0;
    const draw = (now: number) => {
      const canvas = canvasRef.current;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 10 && rect.height > 10) {
          const dpr = window.devicePixelRatio || 1;
          const cw = Math.round(rect.width * dpr);
          const ch = Math.round(rect.height * dpr);
          if (canvas.width !== cw || canvas.height !== ch) {
            canvas.width = cw;
            canvas.height = ch;
          }
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.save();
            ctx.scale(dpr, dpr);
            ctx.clearRect(0, 0, rect.width, rect.height);

            const barCount = 34;
            const gap = 5;
            const barW = Math.max(3, Math.min(5, (rect.width - (barCount - 1) * gap) / barCount));
            const totalW = barCount * barW + (barCount - 1) * gap;
            const startX = (rect.width - totalW) / 2;
            const midY = rect.height / 2;
            const maxH = rect.height * 0.78;

            const live = liveWaveformRef?.current ?? [];
            const recent = live.slice(-barCount);

            for (let i = 0; i < barCount; i++) {
              let amp = 0.14;
              if (isRecording && recent.length > 0) {
                const idx = recent.length - barCount + i;
                amp = idx >= 0 ? Math.max(0.1, recent[idx]) : 0.1;
              } else {
                // Calm breathing sine wave during count-in
                amp = 0.16 + 0.12 * Math.sin(now * 0.0045 + i * 0.35);
              }
              // Taper outer edges gently
              const edge = Math.sin((i / (barCount - 1)) * Math.PI);
              const bh = Math.max(6, amp * maxH * (0.45 + 0.55 * edge));
              ctx.fillStyle = isRecording ? '#E25845' : 'rgba(245, 245, 240, 0.42)';
              ctx.beginPath();
              ctx.roundRect(startX + i * (barW + gap), midY - bh / 2, barW, bh, barW / 2);
              ctx.fill();
            }

            ctx.restore();
          }
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [isCapturing, isRecording, liveWaveformRef]);

  // --- Receipt inline playback state ---
  const [receiptPlaying, setReceiptPlaying] = useState(false);
  const [receiptTime, setReceiptTime] = useState(0);
  const receiptAudioRef = useRef<HTMLAudioElement | null>(null);
  const scrubberRef = useRef<HTMLDivElement | null>(null);
  const scrubbingRef = useRef(false);

  const stopReceiptAudio = () => {
    if (receiptAudioRef.current) {
      receiptAudioRef.current.pause();
      receiptAudioRef.current.ontimeupdate = null;
      receiptAudioRef.current.onended = null;
      receiptAudioRef.current.removeAttribute('src');
      receiptAudioRef.current = null;
    }
    setReceiptPlaying(false);
  };

  useEffect(() => {
    stopReceiptAudio();
    setReceiptTime(0);
    return () => stopReceiptAudio();
  }, [receipt?.take.id]);

  const receiptDur = Math.max(0.5, receipt?.take.duration || 1);

  const toggleReceiptPlay = () => {
    if (!receipt?.take.audioUrl) return;
    if (receiptPlaying && receiptAudioRef.current) {
      receiptAudioRef.current.pause();
      setReceiptPlaying(false);
      return;
    }
    let el = receiptAudioRef.current;
    if (!el) {
      el = new Audio(receipt.take.audioUrl);
      receiptAudioRef.current = el;
      el.ontimeupdate = () => setReceiptTime(el!.currentTime);
      el.onended = () => {
        setReceiptPlaying(false);
        setReceiptTime(0);
      };
    }
    el.currentTime = receiptTime >= receiptDur - 0.05 ? 0 : receiptTime;
    el.play()
      .then(() => setReceiptPlaying(true))
      .catch(() => setReceiptPlaying(false));
  };

  const seekReceipt = (clientX: number) => {
    const track = scrubberRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const nextSec = ratio * receiptDur;
    setReceiptTime(nextSec);
    if (receiptAudioRef.current) {
      receiptAudioRef.current.currentTime = nextSec;
    }
  };

  const handleScrubDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    scrubbingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    seekReceipt(e.clientX);
  };
  const handleScrubMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    seekReceipt(e.clientX);
  };
  const handleScrubUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    scrubbingRef.current = false;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
  };

  if (typeof document === 'undefined') return null;

  const progressPct = Math.min(100, Math.max(0, (receiptTime / receiptDur) * 100));

  return createPortal(
    <AnimatePresence>
      {isCapturing ? (
        <motion.div
          key="home-recording-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Recording voice idea"
          data-testid="home-recording-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[95] flex flex-col justify-between bg-[#0B0C0A]/96 backdrop-blur-2xl text-[#F5F5F0] px-6 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(2.25rem,env(safe-area-inset-bottom))] select-none"
        >
          {/* Top Bar: REC 00:08 + [X] Cancel */}
          <div className="mx-auto w-full max-w-md flex items-center justify-between">
            <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-white/[0.06] border border-white/[0.08]">
              <span
                className={`w-2.5 h-2.5 rounded-full animate-pulse ${
                  isCountdown ? 'bg-amber-400' : 'bg-[#E25845]'
                }`}
              />
              <span className="text-xs font-semibold tracking-wider uppercase">
                {isCountdown ? 'Ready' : 'REC'}
              </span>
              <span className="text-xs font-mono tabular-nums text-white/75">
                {isCountdown ? `${countdownVal ?? 4}` : formatRecClock(elapsedSec)}
              </span>
            </div>

            <button
              type="button"
              onClick={onCancelRecord}
              aria-label="Cancel recording"
              className="w-10 h-10 rounded-full bg-white/[0.08] hover:bg-white/[0.14] flex items-center justify-center active:scale-95 transition-all cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Center Live Waveform Stage */}
          <div className="mx-auto w-full max-w-md flex flex-col items-center justify-center gap-5 my-auto">
            {isCountdown ? (
              <div className="text-6xl font-light tabular-nums text-amber-300 animate-pulse">
                {countdownVal ?? 4}
              </div>
            ) : null}
            <canvas ref={canvasRef} className="w-full h-36 block" />
            <p className="text-xs text-white/45 tracking-wide">
              {isCountdown ? 'Count-in… start singing on 1' : 'Listening — capture the melody or hook'}
            </p>
          </div>

          {/* Bottom Centered Stop Control */}
          <div className="mx-auto w-full max-w-md flex flex-col items-center gap-2.5">
            <button
              type="button"
              onClick={onStopRecord}
              data-testid="record-bar"
              aria-label={isCountdown ? 'Cancel count-in' : 'Stop recording'}
              className="w-20 h-20 rounded-full border-2 border-white/25 bg-[#E25845]/15 hover:bg-[#E25845]/25 flex items-center justify-center active:scale-95 transition-all cursor-pointer"
            >
              <span className="w-14 h-14 rounded-full bg-[#E25845] flex items-center justify-center shadow-lg">
                <Square className="w-5 h-5 fill-white text-white" />
              </span>
            </button>
            <span className="text-xs font-medium text-white/70">
              {isCountdown ? 'Cancel' : 'Stop'}
            </span>
          </div>
        </motion.div>
      ) : receipt ? (
        <motion.div
          key="home-take-receipt"
          role="dialog"
          aria-modal="true"
          aria-label="Take saved"
          data-testid="home-take-receipt"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        >
          <motion.div
            initial={{ y: 28, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 24, opacity: 0, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            className="w-full max-w-sm rounded-[28px] bg-[#161714] border border-white/[0.1] p-5 text-[#F5F5F0] shadow-2xl space-y-5"
          >
            {/* Header: Take 01 · 0:08 */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <span>Take {String(receipt.takeNumber).padStart(2, '0')}</span>
                <span className="text-white/35">•</span>
                <span className="tabular-nums text-white/70">
                  {formatDuration(Math.max(1, Math.round(receipt.take.duration)))}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  stopReceiptAudio();
                  onSaveReceipt();
                }}
                aria-label="Close receipt"
                className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Inline Playback Scrubber: [▶] ═══●════════ */}
            <div className="flex items-center gap-3 px-3 py-2.5 rounded-2xl bg-black/30 border border-white/[0.07]">
              <button
                type="button"
                onClick={toggleReceiptPlay}
                disabled={!receipt.take.audioUrl}
                aria-label={receiptPlaying ? 'Pause take' : 'Play take'}
                className="w-10 h-10 shrink-0 rounded-full bg-[#F5F5F0] text-[#121211] flex items-center justify-center active:scale-95 transition-transform cursor-pointer disabled:opacity-40"
              >
                {receiptPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                )}
              </button>

              <div
                ref={scrubberRef}
                onPointerDown={handleScrubDown}
                onPointerMove={handleScrubMove}
                onPointerUp={handleScrubUp}
                onPointerCancel={handleScrubUp}
                className="flex-1 h-7 flex items-center cursor-pointer touch-none"
              >
                <div className="w-full h-[3px] rounded-full bg-white/15 relative">
                  <div
                    className="h-full rounded-full bg-[#E25845] relative"
                    style={{ width: `${progressPct}%` }}
                  >
                    <span className="w-3 h-3 rounded-full bg-[#F5F5F0] absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 shadow" />
                  </div>
                </div>
              </div>

              <span className="text-xs tabular-nums text-white/55 shrink-0 min-w-[34px] text-right">
                {formatDuration(Math.floor(receiptTime))}
              </span>
            </div>

            {/* Receipt Actions */}
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    stopReceiptAudio();
                    onDiscardReceipt(receipt.sessionId);
                  }}
                  className="min-h-[44px] rounded-2xl bg-white/[0.05] hover:bg-red-500/15 text-xs font-semibold text-white/75 hover:text-red-300 border border-white/[0.08] active:scale-95 transition-all cursor-pointer"
                >
                  Discard
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopReceiptAudio();
                    onSaveReceipt();
                  }}
                  className="min-h-[44px] rounded-2xl bg-white/[0.1] hover:bg-white/[0.16] text-xs font-semibold text-[#F5F5F0] border border-white/[0.1] active:scale-95 transition-all cursor-pointer"
                >
                  Save Note
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  stopReceiptAudio();
                  onOpenInStudio(receipt.sessionId);
                }}
                className="w-full min-h-[48px] rounded-2xl bg-[#E25845] hover:bg-[#eb6553] text-sm font-semibold text-white flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer"
              >
                <span>Open in Studio</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}
