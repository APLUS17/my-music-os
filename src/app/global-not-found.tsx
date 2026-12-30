import "@/lyriq/index.css";

export const metadata = {
  title: "Page not found · LYRIQ",
};

/**
 * Shown for any address that doesn't exist. A Home Screen (standalone) app has no browser address bar
 * or Back button, so without this a wrong link would strand the person on a dead end.
 * (Used instead of a normal not-found.tsx because LYRIQ's root layout lives inside a route group.)
 */
export default function GlobalNotFound() {
  return (
    <html lang="en">
      <body className="bg-ios-bg text-ios-text font-sans antialiased">
        <main className="mx-auto flex min-h-svh max-w-xl flex-col items-center justify-center px-6 text-center">
          <h1 className="text-[28px] font-semibold tracking-tight">That page isn&apos;t here</h1>
          <p className="mt-2 text-[15px] leading-relaxed text-[var(--lq-muted)]">Your songs are safe. Head back to LYRIQ.</p>
          {/* A plain link on purpose: a full reload gets out of the not-found shell. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a
            href="/"
            className="mt-6 inline-flex min-h-[52px] items-center rounded-full bg-[var(--lq-accent-strong,var(--lq-accent))] px-7 text-[16px] font-semibold text-[var(--lq-on-accent)]"
          >
            Back to LYRIQ
          </a>
        </main>
      </body>
    </html>
  );
}
