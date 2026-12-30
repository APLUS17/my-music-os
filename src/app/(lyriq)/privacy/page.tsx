import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Privacy and terms · LYRIQ',
  description: 'What LYRIQ keeps, what it sends out, and the ground rules for the beta.',
};

const h2 = 'mt-8 text-[17px] font-semibold text-[var(--lq-ink)]';
const p = 'mt-2 text-[15px] leading-relaxed text-[var(--lq-muted)]';

export default function PrivacyPage() {
  return (
    <main className="mx-auto min-h-svh max-w-xl bg-[var(--lq-bg)] px-6 py-12 text-[var(--lq-ink)]">
      <a href="/" className="inline-flex min-h-[44px] items-center text-[13px] text-[var(--lq-muted)] underline underline-offset-4">Back to LYRIQ</a>
      <h1 className="mt-6 text-[28px] font-semibold tracking-tight">Privacy and terms</h1>
      <p className={p}>LYRIQ is a beta. Here is the plain version of what happens to your songs.</p>

      <h2 className={h2}>No account, songs stay on your device</h2>
      <p className={p}>
        There is no sign-in. Your lyrics, recordings and beats are saved in this browser on this device only. We do not have a copy.
        That also means clearing your browser data, or losing the device, loses your songs. Use Menu, Back up everything to keep a copy you control.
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
        The first time you open LYRIQ it asks for your email. We store it so we can tell you about LYRIQ, and nothing else is attached to it, not your songs. We do not verify it or create an account. To have it removed, use Send feedback in the app menu and say so.
      </p>
      <p className={p}>If you join the waitlist or send feedback, only what you type there is sent.</p>

      <h2 className={h2}>Your work is yours</h2>
      <p className={p}>You own the lyrics, vocals and beats you bring. Only import audio you have the right to use.</p>

      <h2 className={h2}>Beta terms</h2>
      <p className={p}>
        LYRIQ is provided as is while it is in beta. Features can change, break or go away, and we cannot promise your songs will never be lost, so back up the ones you care about.
        Please do not use LYRIQ for anything unlawful.
      </p>

      <p className={`${p} mt-8`}>Questions or something wrong? Use Send feedback in the app menu.</p>
    </main>
  );
}
