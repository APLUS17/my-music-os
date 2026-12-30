import { NextRequest } from 'next/server';
import { jsonError, rateLimit } from '@/lib/server/apiGuard';

export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 2048;
const ALLOWED_SOURCES = new Set(['boundary', 'error', 'unhandledrejection']);

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function cleanPath(value: unknown): string {
  const raw = cleanText(value, 160).split(/[?#]/)[0] ?? '';
  return raw.startsWith('/') ? raw.slice(0, 80) : '/';
}

/**
 * Lightweight browser crash sink for Vercel Hobby Runtime Logs.
 * Accepts only short, sanitized error metadata (no song text, audio, or cookies)
 * and logs one structured line so client crashes surface in Vercel Logs/Errors.
 */
export async function POST(req: NextRequest) {
  const limited = rateLimit(req, 10, 60_000, Date.now(), 'client-error');
  if (limited) return limited;

  const contentLength = Number(req.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return jsonError(413, 'payload_too_large', 'Error report is too large.');
  }

  let rawText: string;
  try {
    rawText = await req.text();
  } catch {
    return jsonError(400, 'invalid_body', 'Could not read request body.');
  }

  if (!rawText || Buffer.byteLength(rawText, 'utf8') > MAX_BODY_BYTES) {
    const tooBig = Buffer.byteLength(rawText, 'utf8') > MAX_BODY_BYTES;
    return jsonError(tooBig ? 413 : 400, tooBig ? 'payload_too_large' : 'invalid_body', 'Invalid error report.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return jsonError(400, 'invalid_json', 'Malformed JSON.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return jsonError(400, 'invalid_body', 'Expected a JSON object.');
  }

  const record = parsed as Record<string, unknown>;
  const message = cleanText(record.message, 200);
  if (!message) {
    return jsonError(400, 'missing_message', 'Missing error message.');
  }

  const rawSource = cleanText(record.source, 32);
  const source = ALLOWED_SOURCES.has(rawSource) ? rawSource : 'unknown';
  const path = cleanPath(record.path);
  const detail = cleanText(record.detail, 160);
  const ua = cleanText(req.headers.get('user-agent') ?? '', 120);

  console.error('[lyriq-client-error]', JSON.stringify({ source, path, message, ...(detail ? { detail } : {}), ...(ua ? { ua } : {}) }));

  return new Response(null, {
    status: 204,
    headers: { 'Cache-Control': 'no-store' },
  });
}
