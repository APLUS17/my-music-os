'use client';

import { useEffect, useState } from 'react';
import { THEMES, currentTheme, setTheme } from '../themes';

/** "Look" row in the songs menu: flips the whole app between design systems live. */
export default function ThemeSwitcher() {
  const [active, setActive] = useState<string>(() => currentTheme());

  useEffect(() => {
    const onChange = (e: Event) => setActive((e as CustomEvent<string>).detail);
    window.addEventListener('lyriq-theme', onChange);
    return () => window.removeEventListener('lyriq-theme', onChange);
  }, []);

  return (
    <div className="px-3 pt-2 pb-1 mt-1 border-t border-white/10">
      <div className="text-[10px] font-bold uppercase tracking-wider opacity-60 mb-1.5">Look</div>
      <div className="flex flex-wrap gap-1.5">
        {THEMES.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTheme(t.id)}
            aria-pressed={active === t.id}
            title={`${t.label} (${t.source})`}
            className={`min-h-[32px] px-2.5 rounded-full text-[11px] font-medium flex items-center gap-1.5 border transition-colors cursor-pointer ${
              active === t.id
                ? 'border-amber-400 text-amber-300 bg-amber-500/15'
                : 'border-white/10 text-zinc-300 hover:bg-white/5'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-full border border-white/20" style={{ background: t.bg }} />
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
}
