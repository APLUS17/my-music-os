'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { Check, Music, Pause, Play, Upload, Ban } from 'lucide-react';
import type { ImportedBeat } from '../../types';
import { buildRhymeWordMap } from '../../utils/rhyme';
import { validateBeatFile } from '../../services/beatImport';
import {
  GOAL_OPTIONS,
  STARTER_LINES,
  titleFromLine,
  toggleGoal,
  type FirstIdea,
  type FirstIdeaBeat,
  type OnboardingGoal,
} from '../../utils/onboarding';
import OnboardingStep from './OnboardingStep';
import OptionCard from './OptionCard';
import WelcomeHero from './WelcomeHero';
import SavedCard from './SavedCard';

type StepId = 'welcome' | 'goal' | 'beat' | 'line' | 'saved';
const STEPS: StepId[] = ['welcome', 'goal', 'beat', 'line', 'saved'];
// Step 6 ("land in the editor") is the app itself plus one coach tip, so progress counts 6.
const TOTAL = 6;

export interface SaveIdeaResult {
  /** False when there was nothing to save (no beat, no line) or the beat could not be read. */
  saved: boolean;
}

/**
 * First-run onboarding, steps 1 to 5: welcome, goal, beat, first line, saved + name.
 * The flow owns its answers only. Saving goes through `onSaveIdea` so App decides where
 * the first idea lands (today a normal song; later maybe an Ideas inbox).
 */
export default function OnboardingFlow({
  starterBeats,
  onSaveIdea,
  onFinish,
  onSkip,
}: {
  starterBeats: ImportedBeat[];
  onSaveIdea: (idea: FirstIdea) => Promise<SaveIdeaResult>;
  /** Called from the Saved step with the final song name (or right after step 4 when nothing was saved). */
  onFinish: (result: { goals: OnboardingGoal[]; title: string; saved: boolean }) => void;
  onSkip: (goals: OnboardingGoal[]) => void;
}) {
  const [step, setStepRaw] = useState<StepId>('welcome');
  const [dir, setDir] = useState<'fwd' | 'back'>('fwd');
  const [savedPlaying, setSavedPlaying] = useState(false);
  const [savedLine, setSavedLine] = useState('');
  const setStep = (next: StepId) => {
    setDir(STEPS.indexOf(next) < STEPS.indexOf(step) ? 'back' : 'fwd');
    setStepRaw(next);
  };
  const [goals, setGoals] = useState<OnboardingGoal[]>([]);
  const [beatChoice, setBeatChoice] = useState<FirstIdeaBeat | null>(null);
  const [line, setLine] = useState('');
  const [title, setTitle] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lineInputRef = useRef<HTMLInputElement | null>(null);

  const stepIndex = STEPS.indexOf(step);
  const progress = (stepIndex + 1) / TOTAL;

  // Stop the preview whenever the step changes or the flow closes.
  useEffect(() => {
    if (step !== 'beat') stopPreview();
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => stopPreview(), []); // eslint-disable-line react-hooks/exhaustive-deps

  function stopPreview() {
    audioRef.current?.pause();
    setPreviewId(null);
  }

  function togglePreview(beat: ImportedBeat) {
    if (previewId === beat.id) return stopPreview();
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.loop = true;
    }
    const el = audioRef.current;
    el.src = beat.audioUrl;
    el.currentTime = 0;
    void el.play().catch(() => setPreviewId(null));
    setPreviewId(beat.id);
  }

  function pickStarter(beat: ImportedBeat) {
    setBeatChoice({ kind: 'starter', beatId: beat.id });
    setFileError(null);
    if (previewId !== beat.id) togglePreview(beat);
  }

  // Saved step: the chosen beat plays quietly under the lyric card. The tap on "Save it" was the
  // user gesture, so autoplay is allowed; if the browser still refuses, the card just stays still.
  useEffect(() => {
    if (step !== 'saved' || !beatChoice || beatChoice.kind === 'none') return;
    let url: string | null = null;
    let owned = false;
    if (beatChoice.kind === 'starter') {
      url = starterBeats.find(b => b.id === beatChoice.beatId)?.audioUrl ?? null;
    } else {
      url = URL.createObjectURL(beatChoice.file);
      owned = true;
    }
    if (!url) return;
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.loop = true;
    }
    const el = audioRef.current;
    el.src = url;
    el.volume = 0.7;
    el.currentTime = 0;
    el.play().then(() => setSavedPlaying(true)).catch(() => setSavedPlaying(false));
    return () => {
      el.pause();
      setSavedPlaying(false);
      if (owned && url) URL.revokeObjectURL(url);
    };
  }, [step, beatChoice, starterBeats]);

  const back = () => {
    if (stepIndex > 0) setStep(STEPS[stepIndex - 1]);
  };
  const skip = () => {
    stopPreview();
    onSkip(goals);
  };

  const selectedBeatName = useMemo(() => {
    if (!beatChoice) return '';
    if (beatChoice.kind === 'starter') return starterBeats.find(b => b.id === beatChoice.beatId)?.name ?? '';
    if (beatChoice.kind === 'file') return beatChoice.file.name.replace(/\.[^.]+$/, '');
    return '';
  }, [beatChoice, starterBeats]);

  const rhymes = useMemo(() => buildRhymeWordMap(line), [line]);

  async function save(withLine: boolean) {
    if (isSaving) return;
    const firstLine = withLine ? line.trim() : '';
    const beat = beatChoice ?? { kind: 'none' as const };
    const suggested = titleFromLine(firstLine) || selectedBeatName;
    setIsSaving(true);
    let result: SaveIdeaResult = { saved: false };
    try {
      result = await onSaveIdea({ goals, beat, firstLine, title: suggested });
    } finally {
      setIsSaving(false);
    }
    if (!result.saved) {
      // Nothing to show on a "Saved" screen: go straight to the editor.
      onFinish({ goals, title: '', saved: false });
      return;
    }
    setTitle(suggested);
    setSavedLine(firstLine);
    setStep('saved');
  }

  let content: ReactElement;
  switch (step) {
    case 'welcome':
      content = (
        <OnboardingStep
          stepKey="welcome"
          progress={progress}
          hideTopBar
          eyebrow={
            <span data-lq="section-label" className="text-[13px] font-semibold uppercase tracking-[0.2em] text-amber-500">
              LYRIQ
            </span>
          }
          title="Drop a beat. Write the song."
          hero={<WelcomeHero />}
          dir={dir}
          subtitle="Songs, not memos."
          primaryLabel="Get started"
          onPrimary={() => setStep('goal')}
          secondaryLabel="Skip intro"
          onSecondary={skip}
        />
      );
      break;

    case 'goal':
      content = (
        <OnboardingStep
          stepKey="goal"
          dir={dir}
          progress={progress}
          onBack={back}
          onSkip={skip}
          title="What brings you here?"
          primaryLabel="Continue"
          onPrimary={() => setStep('beat')}
          primaryDisabled={goals.length === 0}
        >
          <div className="flex flex-col gap-2.5" role="group" aria-label="Goals">
            {GOAL_OPTIONS.map((opt, idx) => (
              <OptionCard
                key={opt.id}
                index={idx}
                label={opt.label}
                selected={goals.includes(opt.id)}
                onClick={() => setGoals(g => toggleGoal(g, opt.id))}
              />
            ))}
          </div>
        </OnboardingStep>
      );
      break;

    case 'beat':
      content = (
        <OnboardingStep
          stepKey="beat"
          dir={dir}
          progress={progress}
          onBack={back}
          onSkip={skip}
          title="Pick a beat"
          primaryLabel="Continue"
          onPrimary={() => {
            stopPreview();
            setStep('line');
          }}
          primaryDisabled={!beatChoice}
        >
          <div className="flex flex-col gap-2.5" role="radiogroup" aria-label="Beat">
            {starterBeats.map((b, idx) => {
              const on = beatChoice?.kind === 'starter' && beatChoice.beatId === b.id;
              const playing = previewId === b.id;
              return (
                <OptionCard
                  key={b.id}
                  index={idx}
                  role="radio"
                  label={b.name}
                  hint={b.bpm ? `${Math.round(b.bpm)} BPM` : undefined}
                  selected={on}
                  onClick={() => pickStarter(b)}
                  leading={
                    <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${on ? 'bg-amber-500/20 text-amber-500' : 'bg-ios-elevated text-ios-secondary'}`}>
                      <Music className="h-5 w-5" />
                    </span>
                  }
                  trailing={
                    <button
                      type="button"
                      onClick={() => togglePreview(b)}
                      aria-label={playing ? `Pause ${b.name}` : `Play ${b.name}`}
                      className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ios-text hover:bg-ios-elevated cursor-pointer"
                    >
                      {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
                    </button>
                  }
                />
              );
            })}
            <OptionCard
              index={starterBeats.length}
              role="radio"
              label={beatChoice?.kind === 'file' ? beatChoice.file.name : 'Upload my own'}
              hint={fileError ?? undefined}
              selected={beatChoice?.kind === 'file'}
              onClick={() => fileInputRef.current?.click()}
              leading={
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-ios-elevated text-ios-secondary">
                  <Upload className="h-5 w-5" />
                </span>
              }
            />
            <OptionCard
              index={starterBeats.length + 1}
              role="radio"
              label="No beat"
              selected={beatChoice?.kind === 'none'}
              onClick={() => {
                stopPreview();
                setFileError(null);
                setBeatChoice({ kind: 'none' });
              }}
              leading={
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-ios-elevated text-ios-secondary">
                  <Ban className="h-5 w-5" />
                </span>
              }
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,.wav,.mp3,.m4a,.aac,.ogg,.flac"
              className="hidden"
              onChange={e => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                const err = validateBeatFile(file);
                if (err) {
                  setFileError(err);
                  return;
                }
                stopPreview();
                setFileError(null);
                setBeatChoice({ kind: 'file', file });
              }}
            />
          </div>
        </OnboardingStep>
      );
      break;

    case 'line':
      content = (
        <OnboardingStep
          stepKey="line"
          dir={dir}
          progress={progress}
          onBack={back}
          onSkip={skip}
          title="Write a first line"
          primaryLabel={isSaving ? 'Saving…' : 'Save it'}
          onPrimary={() => void save(true)}
          primaryDisabled={!line.trim() || isSaving}
          secondaryLabel="I’ll do it later"
          onSecondary={() => void save(false)}
        >
          <label className="sr-only" htmlFor="lq-first-line">
            First line
          </label>
          <input
            id="lq-first-line"
            ref={lineInputRef}
            data-lq="lyric"
            value={line}
            onChange={e => setLine(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && line.trim()) void save(true);
            }}
            maxLength={200}
            enterKeyHint="done"
            autoComplete="off"
            autoCapitalize="sentences"
            placeholder="Type a line…"
            className="w-full rounded-2xl border border-ios-border bg-ios-card px-4 py-4 text-[18px] text-ios-text placeholder:text-ios-tertiary outline-none focus:border-amber-500"
          />
          <div className="mt-3 min-h-[24px] text-[15px] leading-relaxed text-ios-secondary" aria-live="polite">
            {rhymes.size > 0 && <RhymePreview text={line} rhymes={rhymes} />}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {STARTER_LINES.map((s, idx) => (
              <button
                key={s}
                type="button"
                style={{ '--i': idx + 1 } as CSSProperties}
                onClick={() => {
                  setLine(s);
                  lineInputRef.current?.focus();
                }}
                className="lq-rise min-h-[44px] rounded-full border border-ios-border bg-ios-card px-4 text-left text-[14px] text-ios-text hover:bg-ios-elevated/50 cursor-pointer"
              >
                {s}
              </button>
            ))}
          </div>
        </OnboardingStep>
      );
      break;

    case 'saved':
      content = (
        <OnboardingStep
          stepKey="saved"
          dir={dir}
          progress={progress}
          // No back: the idea is already saved, going back would make a second one.
          onSkip={undefined}
          eyebrow={
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-[13px] font-semibold text-amber-500">
              <Check className="h-3.5 w-3.5" strokeWidth={3} /> Saved
            </span>
          }
          title="Name your song"
          primaryLabel="Open my song"
          onPrimary={() => onFinish({ goals, title: title.trim(), saved: true })}
        >
          <SavedCard line={savedLine} beatName={selectedBeatName} playing={savedPlaying} />
          <label htmlFor="lq-song-name" className="sr-only">
            Song name
          </label>
          <input
            id="lq-song-name"
            value={title}
            onChange={e => setTitle(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') onFinish({ goals, title: title.trim(), saved: true });
            }}
            maxLength={80}
            enterKeyHint="go"
            autoComplete="off"
            placeholder="Untitled Track"
            className="mt-3 w-full rounded-2xl border border-ios-border bg-ios-card px-4 py-4 text-[18px] text-ios-text placeholder:text-ios-tertiary outline-none focus:border-amber-500"
          />
        </OnboardingStep>
      );
      break;
  }

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[90] h-dvh bg-ios-bg text-ios-text font-sans" role="dialog" aria-modal="true" aria-label="Welcome to LYRIQ">
      {content}
    </div>,
    document.body,
  );
}

function RhymePreview({ text, rhymes }: { text: string; rhymes: Map<string, { colorClass: string }> }) {
  const parts = text.split(/(\s+)/);
  return (
    <span>
      {parts.map((part, i) => {
        const clean = part.toLowerCase().replace(/[^a-z']/g, '').replace(/'/g, '');
        const info = clean ? rhymes.get(clean) : undefined;
        return info ? (
          <span key={i} className={`underline ${info.colorClass} decoration-[2.5px] underline-offset-[5px] text-ios-text`}>
            {part}
          </span>
        ) : (
          <span key={i}>{part}</span>
        );
      })}
    </span>
  );
}
