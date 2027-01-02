import React from 'react';
import { Headphones, Speaker, Timer } from 'lucide-react';
import type { SyncSettings } from '../utils/settings';

interface Props {
  settings: SyncSettings;
  onChange: (patch: Partial<SyncSettings>) => void;
  onReset?: () => void;
  className?: string;
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300">{label}</span>
        {hint && <span className="text-xs text-zinc-400 text-right">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

/**
 * Focused Studio audio settings: Beat/Vocal balance, Headphones vs Speakers, and Count-in.
 * Latency compensation stays automatic in the background so users never have to tune ms sliders.
 */
export default function SyncSettingsPanel({ settings, onChange, className = '' }: Props) {
  return (
    <div
      data-lq="sync-settings"
      role="group"
      aria-label="Audio settings"
      className={`w-[min(92vw,20rem)] max-h-[70dvh] overflow-y-auto overscroll-contain rounded-2xl bg-ios-sheet/[0.98] border border-white/10 shadow-2xl p-4 flex flex-col gap-4 text-white select-none ${className}`}
      onClick={e => e.stopPropagation()}
      onPointerDown={e => e.stopPropagation()}
    >
      <Row label="Mix">
        <label className="flex items-center gap-3 text-xs text-zinc-300 min-h-[32px]">
          <span className="w-10">Beat</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={settings.beatVolume}
            onChange={e => onChange({ beatVolume: Number(e.target.value) })}
            className="flex-1 h-6 accent-amber-400 touch-pan-x cursor-pointer"
            aria-label="Beat volume"
          />
        </label>
        <label className="flex items-center gap-3 text-xs text-zinc-300 min-h-[32px]">
          <span className="w-10">Vocal</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={settings.vocalVolume}
            onChange={e => onChange({ vocalVolume: Number(e.target.value) })}
            className="flex-1 h-6 accent-amber-400 touch-pan-x cursor-pointer"
            aria-label="Vocal volume"
          />
        </label>
      </Row>

      <Row label="Monitoring" hint={settings.headphones ? 'Clean vocal, no processing' : 'Echo cancellation on'}>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onChange({ headphones: true })}
            aria-pressed={settings.headphones}
            className={`min-h-[44px] flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs border cursor-pointer transition-colors ${
              settings.headphones ? 'bg-amber-500/15 border-amber-500/40 text-amber-300' : 'bg-white/5 border-white/10 text-zinc-400 hover:text-white'
            }`}
          >
            <Headphones className="w-3.5 h-3.5" /> Headphones
          </button>
          <button
            type="button"
            onClick={() => onChange({ headphones: false })}
            aria-pressed={!settings.headphones}
            className={`min-h-[44px] flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs border cursor-pointer transition-colors ${
              !settings.headphones ? 'bg-amber-500/15 border-amber-500/40 text-amber-300' : 'bg-white/5 border-white/10 text-zinc-400 hover:text-white'
            }`}
          >
            <Speaker className="w-3.5 h-3.5" /> Speakers
          </button>
        </div>
      </Row>

      <Row label="Recording">
        <button
          type="button"
          onClick={() => onChange({ countIn: !settings.countIn })}
          aria-pressed={settings.countIn}
          className={`w-full min-h-[44px] px-3.5 rounded-xl border text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
            settings.countIn
              ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
              : 'bg-white/5 border-white/10 text-zinc-300 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-2">
            <Timer className="w-3.5 h-3.5" />
            <span>4-beat count-in</span>
          </span>
          <span className="font-semibold">{settings.countIn ? 'On' : 'Off'}</span>
        </button>
      </Row>
    </div>
  );
}
