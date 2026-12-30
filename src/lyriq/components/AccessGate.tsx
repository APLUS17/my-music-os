/**
 * First-visit welcome: a short "open LYRIQ" sheet, then an email step. Shown only to someone with no songs
 * on this device who has not been through it. Nothing is verified and songs stay on the device. Saving the
 * email is best effort, so a database outage never locks anyone out.
 */
import { useState } from 'react';
import { ChevronLeft, Lock, Smartphone } from 'lucide-react';
import { saveEmailCapture } from '@/app/actions';
import { grantAccess, isValidEmail } from '../utils/access';

const SERIF = 'ui-serif, "New York", Georgia, serif';

export default function AccessGate({ onEnter }: { onEnter: () => void }) {
  const [step, setStep] = useState<'sheet' | 'email'>('sheet');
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

  if (step === 'email') {
    return (
      <div className="fixed inset-0 z-[95] flex flex-col bg-ios-bg px-6 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-[calc(1rem+env(safe-area-inset-top))] text-ios-text" role="dialog" aria-modal="true" aria-labelledby="access-title" data-testid="access-email">
        <button type="button" onClick={() => setStep('sheet')} aria-label="Back" className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full bg-ios-elevated cursor-pointer">
          <ChevronLeft className="h-5 w-5" />
        </button>
        <form onSubmit={submit} className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center pb-16">
          <h1 id="access-title" className="text-center text-[34px] leading-tight" style={{ fontFamily: SERIF }}>Welcome to LYRIQ.</h1>
          <p className="mt-3 text-center text-[17px] text-ios-secondary">Catch the idea. Write the song.</p>
          <input
            type="email"
            inputMode="email"
            autoComplete="email"
            autoFocus
            value={email}
            onChange={ev => setEmail(ev.target.value)}
            placeholder="you@example.com"
            aria-label="Email"
            className="mt-8 min-h-[56px] w-full rounded-2xl bg-ios-elevated px-4 text-center text-[19px] outline-none placeholder:text-ios-secondary"
          />
          {error ? <p role="alert" className="mt-2 text-center text-[13px] text-[#ff453a]">{error}</p> : null}
          <button type="submit" disabled={busy} className="mt-3 min-h-[56px] w-full rounded-full bg-[var(--lq-accent-strong,var(--lq-accent))] text-[18px] font-semibold text-white disabled:opacity-60 cursor-pointer">
            {busy ? 'One moment' : 'Continue'}
          </button>
          <p className="mt-6 text-center text-[13px] leading-relaxed text-ios-secondary">
            We only use your email to tell you about LYRIQ. By continuing you agree to the{' '}
            <a href="/privacy" className="underline underline-offset-4">terms and privacy policy</a>.
          </p>
        </form>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[95] flex flex-col bg-ios-bg text-ios-text" role="dialog" aria-modal="true" aria-labelledby="access-title" data-testid="access-sheet">
      <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
        <p className="text-[15px] font-semibold tracking-[0.18em] text-ios-secondary">LYRIQ</p>
        <h1 className="mt-6 text-[44px] leading-[1.05]" style={{ fontFamily: SERIF }}>Songs, not memos.</h1>
        <p className="mt-4 max-w-xs text-[17px] text-ios-secondary">Record a line, hum a hook, drop in a beat, and turn it into a song.</p>
      </div>
      <div className="rounded-t-[32px] bg-ios-elevated px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-8">
        <h2 id="access-title" className="text-center text-[26px]" style={{ fontFamily: SERIF }}>Open LYRIQ</h2>
        <button type="button" onClick={() => setStep('email')} className="mt-5 min-h-[56px] w-full rounded-full bg-[var(--lq-accent-strong,var(--lq-accent))] text-[18px] font-semibold text-white cursor-pointer">
          Use it on the web
        </button>
        <p className="mt-3 text-center text-[15px] text-ios-secondary">Free while in beta. No credit card needed.</p>
        <ul className="mt-5 divide-y divide-[var(--lq-keyline)] border-t border-[var(--lq-keyline)] text-[15px]">
          <li className="flex items-start gap-3 py-3"><Lock className="mt-0.5 h-5 w-5 shrink-0 text-ios-secondary" aria-hidden /><span><span className="font-medium">Songs stay on your device</span><br /><span className="text-ios-secondary">No account. Back up any time from the menu.</span></span></li>
          <li className="flex items-start gap-3 py-3"><Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-ios-secondary" aria-hidden /><span><span className="font-medium">Works best on your phone</span><br /><span className="text-ios-secondary">Add it to your Home Screen to open it like an app.</span></span></li>
        </ul>
      </div>
    </div>
  );
}
