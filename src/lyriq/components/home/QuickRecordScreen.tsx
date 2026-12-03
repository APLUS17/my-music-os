'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Mic, Square, X } from 'lucide-react';
import type { Take } from '../../types';
import { blobUrlRegistry, takeBlobKey } from '../../utils/storage';

export interface QuickRecordScreenProps {
  open: boolean;
  onClose: () => void;
  /** Called when recording stops and produces a valid audio take; saves as a floating card. */
  onSaveTake: (take: Take, title?: string) => void;
}

const BAR_COUNT = 28;

function formatElapsed(sec: number): string {
  const whole = Math.max(0, Math.floor(sec));
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function pickRecorderMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = [
    'audio/mp4',
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
  ];
  return candidates.find((t) => MediaRecorder.isTypeSupported(t));
}

function defaultMelodyTitle(): string {
  const time = new Date().toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
  return `Melody · ${time}`;
}

/**
 * Clean, distraction-free recording screen launched from the bottom CTA's Record option.
 * Stopping saves directly into a floating Melody card in the 3D orbit (never forces the editor).
 */
export default function QuickRecordScreen({
  open,
  onClose,
  onSaveTake,
}: QuickRecordScreenProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [bars, setBars] = useState<number[]>(() => Array(BAR_COUNT).fill(12));

  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const startMsRef = useRef<number>(0);
  const waveformSamplesRef = useRef<number[]>([]);
  const titleRef = useRef(title);
  titleRef.current = title;

  const cleanupMedia = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
  }, []);

  useEffect(() => {
    if (!open) {
      cleanupMedia();
      setIsRecording(false);
      setElapsedSec(0);
      setTitle('');
      setError(null);
      setBars(Array(BAR_COUNT).fill(12));
    }
    return cleanupMedia;
  }, [open, cleanupMedia]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isRecording) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isRecording, onClose]);

  const startRecording = async () => {
    setError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('Microphone recording is not available in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = pickRecorderMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      waveformSamplesRef.current = [];
      startMsRef.current = performance.now();

      // Live level analyser for visual bars + compact waveform summary
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        source.connect(analyser);
        const freqData = new Uint8Array(analyser.frequencyBinCount);

        const tick = () => {
          rafRef.current = requestAnimationFrame(tick);
          analyser.getByteFrequencyData(freqData);
          const nextBars: number[] = [];
          let sum = 0;
          for (let i = 0; i < BAR_COUNT; i++) {
            const idx = Math.min(freqData.length - 1, Math.floor((i / BAR_COUNT) * freqData.length * 0.75));
            const v = Math.max(10, Math.round((freqData[idx] / 255) * 100));
            nextBars.push(v);
            sum += v;
          }
          setBars(nextBars);
          const avg = Math.round(sum / BAR_COUNT);
          waveformSamplesRef.current.push(avg);
          setElapsedSec((performance.now() - startMsRef.current) / 1000);
        };
        rafRef.current = requestAnimationFrame(tick);
      }

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        const durationSec = Math.max(0.25, (performance.now() - startMsRef.current) / 1000);
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        cleanupMedia();
        setIsRecording(false);

        if (blob.size === 0) {
          setError('No audio was captured. Try recording again.');
          return;
        }

        // Downsample captured levels into a clean 48-point waveform
        const raw = waveformSamplesRef.current;
        const waveLen = 48;
        const waveform: number[] = [];
        for (let i = 0; i < waveLen; i++) {
          const idx = Math.floor((i / waveLen) * raw.length);
          waveform.push(raw[idx] ?? 24);
        }

        const takeId = `take-idea-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const audioUrl = blobUrlRegistry.acquire(takeBlobKey(takeId), blob);
        const take: Take = {
          id: takeId,
          audioBlob: blob,
          audioUrl,
          duration: Math.round(durationSec * 10) / 10,
          waveform,
          transcriptionStatus: 'idle',
        };

        const resolvedTitle = titleRef.current.trim() || defaultMelodyTitle();
        onSaveTake(take, resolvedTitle);
        onClose();
      };

      recorder.start(150);
      setIsRecording(true);
    } catch (err) {
      cleanupMedia();
      setIsRecording(false);
      if (err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
        setError('Microphone permission was blocked. Allow mic access in your browser settings.');
      } else {
        setError('Could not start the microphone. Check your audio device and try again.');
      }
    }
  };

  const stopRecording = () => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    } else {
      cleanupMedia();
      setIsRecording(false);
    }
  };

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="quick-record-screen"
          role="dialog"
          aria-modal="true"
          aria-label="Record melody idea"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
          className="fixed inset-0 z-[70] flex flex-col bg-[#03050a] text-[#f5f7fc]"
          style={{
            background:
              'radial-gradient(circle at 50% 38%, rgba(28, 40, 68, 0.55) 0%, #03050a 72%)',
          }}
        >
          {/* Top bar */}
          <header className="flex items-center justify-between px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-2">
            <span className="text-xs font-medium tracking-[0.16em] text-[#93a4c4] uppercase">
              {isRecording ? 'Recording Melody' : 'Catch a Melody'}
            </span>
            <button
              type="button"
              onClick={() => {
                if (isRecording) {
                  // Cancel without saving when tapping X mid-recording
                  if (recorderRef.current) recorderRef.current.onstop = null;
                  if (recorderRef.current && recorderRef.current.state !== 'inactive') {
                    recorderRef.current.stop();
                  }
                  cleanupMedia();
                  setIsRecording(false);
                }
                onClose();
              }}
              aria-label="Close recorder"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-white/12 bg-white/[0.04] text-[#c5d3ee] hover:bg-white/[0.1] hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </header>

          {/* Centerpiece: live waveform + timer + optional title */}
          <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-6 text-center">
            <div className="mb-8 flex h-24 w-full items-center justify-center gap-1.5" aria-hidden="true">
              {bars.map((v, i) => (
                <span
                  key={i}
                  className="w-1.5 rounded-full transition-[transform,background-color] duration-75"
                  style={{
                    height: '100%',
                    transform: `scaleY(${Math.max(0.1, v / 100)})`,
                    backgroundColor: isRecording
                      ? 'rgba(255, 92, 84, 0.88)'
                      : 'rgba(185, 208, 255, 0.28)',
                  }}
                />
              ))}
            </div>

            <div className="font-mono text-5xl font-light tracking-tight tabular-nums text-[#f5f7fc]">
              {formatElapsed(elapsedSec)}
            </div>

            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Name this melody (optional)"
              aria-label="Melody title"
              className="mt-6 w-full max-w-xs rounded-full border border-white/12 bg-white/[0.04] px-4 py-2.5 text-center text-base text-[#f5f7fc] placeholder-[#7f90b0] outline-none focus:border-[#a8c5ff]/55"
            />

            <p className="mt-3 text-xs text-[#8e9db8]">
              {isRecording
                ? 'Tap stop to save this as a floating Melody card.'
                : 'Saves directly to your 3D orbit so you can come back to it anytime.'}
            </p>

            {error ? (
              <p role="alert" className="mt-4 rounded-xl border border-red-500/30 bg-red-950/60 px-4 py-2 text-xs text-red-200">
                {error}
              </p>
            ) : null}
          </main>

          {/* Bottom tactile Record / Stop control */}
          <footer className="flex flex-col items-center pb-[calc(2.5rem+env(safe-area-inset-bottom))] pt-4">
            <button
              type="button"
              onClick={isRecording ? stopRecording : startRecording}
              aria-label={isRecording ? 'Stop recording and save card' : 'Start recording'}
              className={`flex h-20 w-20 items-center justify-center rounded-full border-2 transition-[transform,background-color,border-color] active:scale-95 cursor-pointer ${
                isRecording
                  ? 'pulse-record border-red-400/90 bg-red-500/20 text-red-400'
                  : 'border-white/80 bg-white/[0.06] text-white hover:bg-white/[0.12]'
              }`}
            >
              {isRecording ? (
                <Square className="h-7 w-7 fill-red-500 text-red-500" />
              ) : (
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-red-500 text-white">
                  <Mic className="h-6 w-6" />
                </span>
              )}
            </button>
          </footer>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
