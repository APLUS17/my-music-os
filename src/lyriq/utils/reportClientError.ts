export type ClientErrorSource = 'boundary' | 'error' | 'unhandledrejection';

interface ClientErrorPayload {
  source: ClientErrorSource;
  message: string;
  detail?: string;
}

const MAX_REPORTS_PER_SESSION = 5;
const IGNORED_MESSAGES = [
  'ResizeObserver loop',
  'Script error.',
];

let reportedCount = 0;

function shouldIgnore(message: string): boolean {
  const trimmed = message.trim();
  if (!trimmed) return true;
  return IGNORED_MESSAGES.some((prefix) => trimmed.startsWith(prefix));
}

function firstUsefulLine(raw?: string): string | undefined {
  if (!raw) return undefined;
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  return line ? line.slice(0, 160) : undefined;
}

/** Some browser errors (JSON.parse, for one) quote the text they failed on, which could be song words. */
export function stripQuoted(text: string): string {
  return text.replace(/"[^"]*"?/g, '"…"');
}

/**
 * Best-effort crash beacon to /api/client-error (which writes to Vercel Runtime Logs).
 * Sends only error message, route pathname, and first stack line — never song data.
 */
export function reportClientError({ source, message, detail }: ClientErrorPayload): void {
  if (typeof window === 'undefined' || process.env.NODE_ENV !== 'production') return;
  if (reportedCount >= MAX_REPORTS_PER_SESSION || shouldIgnore(message)) return;
  reportedCount += 1;

  const body = JSON.stringify({
    source,
    path: window.location.pathname.slice(0, 80),
    message: stripQuoted(message).slice(0, 200),
    ...(detail ? { detail: firstUsefulLine(stripQuoted(detail)) } : {}),
  });

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const sent = navigator.sendBeacon('/api/client-error', new Blob([body], { type: 'application/json' }));
      if (sent) return;
    }
    fetch('/api/client-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* never let telemetry break the editor */
  }
}

export function installGlobalErrorReporting(): () => void {
  if (typeof window === 'undefined') return () => {};

  const onError = (event: ErrorEvent) => {
    const msg = event.error?.message || event.message || 'Uncaught error';
    const detail = event.error?.stack || (event.filename ? `${event.filename}:${event.lineno}:${event.colno}` : undefined);
    reportClientError({ source: 'error', message: String(msg), detail });
  };

  const onRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const msg = reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : 'Unhandled promise rejection';
    const detail = reason instanceof Error ? reason.stack : undefined;
    reportClientError({ source: 'unhandledrejection', message: String(msg), detail });
  };

  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  return () => {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
  };
}
