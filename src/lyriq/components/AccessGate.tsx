/** First-visit email gate. Fails open: if saving the email fails, the visitor still gets in. */
import { useState } from 'react';
import { saveEmailCapture } from '@/app/actions';
import { grantAccess, isValidEmail } from '../utils/access';

export default function AccessGate({ onEnter }: { onEnter: () => void }) {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!isValidEmail(email)) return setError('Enter a valid email.');
    setError('');
    setBusy(true);
    try {
      await saveEmailCapture(email, 'web_app');
    } catch (err) {
      console.warn('Email save failed, letting them in anyway:', err);
    }
    grantAccess('email');
    onEnter();
  };

  return (
    <div className="fixed inset-0 z-[95] flex flex-col items-center justify-center bg-ios-bg px-6 text-ios-text" role="dialog" aria-modal="true" aria-labelledby="access-title">
      <form onSubmit={submit} className="w-full max-w-sm">
        <p className="text-[15px] font-semibold tracking-[0.18em]">LYRIQ</p>
        <h1 id="access-title" className="mt-6 text-[28px] font-semibold leading-tight tracking-tight">Nice start. Want to hear about LYRIQ?</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-ios-secondary">
          Your first idea is saved on this device. LYRIQ is in beta, so add your email to keep going. We only use it to tell you about LYRIQ.
        </p>
        <input
          type="email"
          inputMode="email"
          autoComplete="email"
          autoFocus
          value={email}
          onChange={ev => setEmail(ev.target.value)}
          placeholder="you@email.com"
          aria-label="Email"
          className="mt-6 min-h-[52px] w-full rounded-2xl bg-ios-elevated px-4 text-[17px] outline-none placeholder:text-ios-secondary"
        />
        {error ? <p role="alert" className="mt-2 text-[13px] text-[#ff453a]">{error}</p> : null}
        <button type="submit" disabled={busy} className="mt-3 min-h-[52px] w-full rounded-2xl bg-ios-text text-[17px] font-semibold text-ios-bg disabled:opacity-60 cursor-pointer">
          {busy ? 'One moment' : 'Keep going'}
        </button>
        <p className="mt-4 text-center text-[12px] text-ios-secondary">
          <a href="/privacy" className="underline underline-offset-4">Privacy and terms</a>
        </p>
      </form>
    </div>
  );
}
