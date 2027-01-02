import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Privacy and terms · LYRIQ',
  description: 'What LYRIQ keeps, what it sends out, and the ground rules for the beta.',
};

const FEEDBACK_URL = process.env.NEXT_PUBLIC_FEEDBACK_URL || '';

const h2 = 'mt-8 text-[17px] font-semibold text-[var(--lq-ink)]';
const p = 'mt-2 text-[15px] leading-relaxed text-[var(--lq-muted)]';

export default function PrivacyPage() {
  return (
    <main className="mx-auto min-h-svh max-w-xl bg-[var(--lq-bg)] px-6 py-12 text-[var(--lq-ink)]">
      <Link href="/" className="inline-flex min-h-[44px] items-center text-[13px] text-[var(--lq-muted)] underline underline-offset-4">Back to LYRIQ</Link>
      <h1 className="mt-6 text-[28px] font-semibold tracking-tight">Privacy and terms</h1>
      <p className={p}>LYRIQ is a beta. Here is the plain version of what happens to your songs.</p>

      <h2 className={h2}>No account, songs stay on your device</h2>
      <p className={p}>
        There is no sign-in. Your lyrics, recordings and beats are saved in this browser on this device only. We do not have a copy.
        That also means clearing your browser data, or losing the device, loses your songs. Open Settings on Home and tap Back up everything to keep a copy you control.
      </p>

      <h2 className={h2}>What leaves your device</h2>
      <p className={p}>
        When a take is transcribed to time your lyrics, the take&apos;s audio and the lyrics you wrote for that section are sent to our transcription provider (Groq)
        and the result comes back. LYRIQ does not store it on its own servers. Beats you import are analysed on your device and are not uploaded.
      </p>
      <p className={p}>
        Your browser also loads fonts from Google Fonts, and the 3D player at /player loads its models from cdn.mint.gg. Those requests show your IP address to those hosts. No song data goes with them.
      </p>
      <p className={p}>
        We count visits (which page, rough country, device type) with Vercel Web Analytics. It sets no cookies and sees none of your songs.
      </p>
      <p className={p}>
        If the app crashes, we log a short error message, the page it happened on and your browser version so we can fix it. No lyrics, song titles or audio go with it.
      </p>
      <p className={p}>If you send feedback, only what you type there is sent.</p>

      <h2 className={h2}>Your work is yours</h2>
      <p className={p}>You own the lyrics, vocals and beats you bring. Only import audio you have the right to use.</p>

      <h2 className={h2}>Beta terms</h2>
      <p className={p}>
        LYRIQ is provided as is while it is in beta. Features can change, break or go away, and we cannot promise your songs will never be lost, so back up the ones you care about.
        Please do not use LYRIQ for anything unlawful.
      </p>

      <p className={`${p} mt-8`}>{FEEDBACK_URL ? (
          <>Questions or something wrong? <a href={FEEDBACK_URL} className="underline underline-offset-4">Send feedback</a>.</>
        ) : (
          <>Questions or something wrong? Reply to the message that invited you to the beta.</>
        )}
      </p>
    </main>
  );
}
