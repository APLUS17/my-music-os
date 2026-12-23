/** One quiet line above the cards: add to Home Screen, or back up. Never both, easy to dismiss. */
import { useEffect, useState } from 'react';
import { dismissNudge, pickNudge, readNudgeEnv, type NudgeKind } from '../../../utils/nudges';

interface Props {
  songCount: number;
  onBackup?: () => void;
}

export default function HomeNudge({ songCount, onBackup }: Props) {
  const [kind, setKind] = useState<NudgeKind | null>(null);
  useEffect(() => { setKind(pickNudge(readNudgeEnv(songCount))); }, [songCount]);
  if (!kind || (kind === 'backup' && !onBackup)) return null;

  const hide = () => { dismissNudge(kind); setKind(null); };
  const text = kind === 'install'
    ? 'Add LYRIQ to your Home Screen so it opens like an app. Tap Share, then Add to Home Screen.'
    : 'Your songs live only on this device. Make a backup so they are safe.';

  return (
    <div role="note" data-testid="home-nudge" className="mt-3 flex items-center gap-3 rounded-2xl bg-[rgb(var(--lq-ink-rgb)/0.06)] px-3.5 py-2.5 text-[13px] leading-snug text-[var(--lq-ink)]">
      <p className="min-w-0 flex-1">{text}</p>
      {kind === 'backup' ? (
        <button type="button" onClick={() => { onBackup?.(); hide(); }} className="min-h-[44px] shrink-0 px-2 font-semibold cursor-pointer">Back up</button>
      ) : null}
      <button type="button" onClick={hide} className="min-h-[44px] shrink-0 px-2 text-[var(--lq-muted)] cursor-pointer">Not now</button>
    </div>
  );
}
