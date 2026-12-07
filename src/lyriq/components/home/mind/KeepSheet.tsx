/**
 * "Quick line" from the Add menu: type a line and it lands on the home as a card, without
 * opening the editor. Nothing to tag, name or file: LYRIQ sorts it.
 */
import { useEffect, useRef, useState } from 'react';
import BottomSheet, { primaryBtn } from '../BottomSheet';
import { SERIF } from './ItemCard';

interface Props {
  open: boolean;
  onClose: () => void;
  onKeep: (text: string) => void;
}

export default function KeepSheet({ open, onClose, onKeep }: Props) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => ref.current?.focus(), 250);
    return () => window.clearTimeout(t);
  }, [open]);

  const keep = () => {
    const t = text.trim();
    if (!t) return;
    onKeep(t);
    setText('');
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="Quick line">
      <div className="px-3 pb-1">
        <textarea
          ref={ref}
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); keep(); }
          }}
          rows={4}
          placeholder="Just type. LYRIQ sorts it."
          aria-label="Line, lyric or idea"
          className="w-full resize-none rounded-2xl border border-[var(--lq-keyline)] bg-[rgb(var(--lq-ink-rgb)/0.04)] p-3.5 text-[17px] leading-[1.45] text-[var(--lq-ink)] outline-none placeholder:text-[var(--lq-muted)] placeholder:italic focus:border-[var(--lq-accent)]"
          style={{ fontFamily: SERIF }}
        />
        <button type="button" onClick={keep} disabled={!text.trim()} className={`${primaryBtn} mt-3 w-full text-[15px]`}>
          Keep it
        </button>
      </div>
    </BottomSheet>
  );
}
