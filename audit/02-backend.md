# Phase 2 — Backend & API Audit

- **Commit audited:** `3e8560f5cd7def333088754b9e8ed5dd312cffab` (`main`)
- **Targets tested:** Local production build (`http://localhost:3000`, `GROQ_API_KEY`/`GEMINI_API_KEY` unset), isolated Vitest fuzz harness (`audit/tools/fuzz_api.test.ts`, upstream `fetch` mocked — zero packets sent to third-party APIs), and 3 gentle `GET` header checks against `https://my-music-os.vercel.app`.

---

## 1. Complete API Route Inventory (`src/app/api/**`)

| Route | Method | Auth | Input Validation | Size Limit | Rate Limit | Error Shape | Secrets Used | Should Be Live? | Status / Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/api/transcribe-audio` | `POST` | None | Checks empty body only; **does NOT check `Content-Type` or WAV `RIFF/WAVE` magic bytes** | `12_000_000` B in route (Vercel caps at ~4.5 MB before handler runs!) | `rateLimit(req, 30, 60_000)` in-memory per instance | `{ error, message }` JSON (except unhandled `res.json()` throw on line 69 or Vercel 413) | `GROQ_API_KEY` | **Yes** | **Live — hardening needed** (input validation, `Cache-Control: no-store`, upstream JSON `try/catch`, persistent rate limit) |
| `/api/embed` | `POST` | None | Valid JSON, `texts: string[]`, non-empty, `<= 64` items, sliced to 2,000 chars | Implicit Next.js body limit (~4.5 MB on Vercel) | `rateLimit(req, 20, 60_000)` in-memory per instance | `{ error, message }` JSON | `GOOGLE_API_KEY` / `GEMINI_API_KEY` | **NO (hidden feature!)** | **LIVE IN PROD (`embeddings: true`!)** — called silently by `useMind.ts` for unreachable Songbooks view, contradicting `/privacy` and spending Gemini quota |
| `/api/health` | `GET` | None | N/A | N/A | None | `{ status: 'ok', ai, features }` | Reads `Boolean(groqKey())`, `Boolean(geminiKey())` only (no key names/values leaked) | **Yes** | **Clean payload**, but missing `Cache-Control: no-store` (`public, max-age=0, must-revalidate` in prod) |
| `/api/analyze-beat` | `POST` | None | None | N/A | None | `503 { error: 'ai_unavailable', message }` | None | Stub only | Always returns 503 as expected |
| `/api/song-assistant` | `POST` | None | None | N/A | None | `503 { error: 'ai_unavailable', message }` | None | Stub only | Always returns 503 as expected |
| `/api/transcribe` | `POST` | None | None (when enabled) | None | **None** | `404 { error: 'not_found' }` when `ENABLE_CLASSIC !== '1'` | `GROQ_API_KEY` | **No** (legacy) | Closed (`404`) by default via `classicDisabled()`. Leaks env var name `'GROQ_API_KEY not configured'` if enabled without key. |
| `/api/mission-control-sync` | `GET` | None | None | N/A | **None** | `404 { error: 'not_found' }` when `ENABLE_CLASSIC !== '1'` | `NOTION_API_KEY`, `NOTION_DB_*` | **No** (legacy) | Closed (`404`) by default via `classicDisabled()`. |
| `/api/muse/analyze` | `POST` | None | Checks fields when enabled | N/A | **None** | `404 { error: 'not_found' }` when `ENABLE_CLASSIC !== '1'` | `GOOGLE_API_KEY` / `GEMINI_API_KEY` | **No** (legacy) | Closed (`404`) by default via `classicDisabled()`. |
| `/api/muse/upload-init` | `POST` | None | Checks fields when enabled | N/A | **None** | `404 { error: 'not_found' }` when `ENABLE_CLASSIC !== '1'` | `GOOGLE_API_KEY` / `GEMINI_API_KEY` | **No** (legacy) | Closed (`404`) by default via `classicDisabled()`. |
| `/api/muse/upload-chunk` | `POST` | None | Checks query params; **interpolates raw `uploadId` into Google URL without encoding/validation** | None | **None** | `404 { error: 'not_found' }` when `ENABLE_CLASSIC !== '1'` | `GOOGLE_API_KEY` / `GEMINI_API_KEY` | **No** (legacy) | Closed (`404`) by default via `classicDisabled()`. |

---

## 2. Server Actions Inventory (`src/app/actions.ts`)

All 11 `"use server"` functions are compiled into `.next/server/server-reference-manifest.json` and scoped to `app/(classic)/classic/page`. Empirical test against local `npm run start`: `POST /classic` with `Next-Action: <id>` returned `307 -> /` (blocked by `next.config.ts` redirect when `ENABLE_CLASSIC !== '1'`), and `POST /` returned `200 {}` (did not execute `/classic`-scoped actions). **However**, they lack `classicDisabled()` guards inside the functions themselves, creating a latent risk if `/classic` is ever re-enabled or misconfigured:

| Server Action | Auth | Rate Limit | Validation | External Spend / DB | Risk if `/classic` Re-enabled |
| --- | --- | --- | --- | --- | --- |
| `createProject`, `getProjects`, `getProject`, `deleteProject`, `updateProjectStudio`, `updateProject`, `upsertProjectLocalData` | Supabase `auth.getUser()` | None | None (`updates` spread directly into `.update(...)`) | Supabase `projects` table | Low (auth-gated) |
| `joinBetaWaitlist(email, name?, howHeard?)` | **None** | **None** | **None** (no email regex/length cap) | Supabase `beta_waitlist` INSERT | High spam/DB flood |
| `saveEmailCapture(email, source?)` | **None** | **None** | **None** (returns raw `error.message` on DB error!) | Supabase `email_captures` INSERT | High spam + error-message leak |
| `getCreativeSuggestion(prompt)` | **None** | **None** | None | Outbound `fetch` to `api.datamuse.com` | Medium proxy abuse |
| `analyzeVocalSections(audioBase64)` | **None** | **None** | **None** (no size cap beyond Next.js 1MB default, no MIME check) | **Gemini 2.5 Flash (`GOOGLE_API_KEY`/`GEMINI_API_KEY`)** | **Critical unbounded Gemini spend** |

---

## 3. Input Fuzzing Results (`audit/tools/fuzz_api.test.ts`)

### `/api/transcribe-audio`
| Fuzz Case | HTTP Status | Forwarded to Groq? | Response Body / Behavior | Verdict |
| --- | --- | --- | --- | --- |
| Empty body (`0` bytes) | `400` | No | `{"error":"bad_request","message":"Missing audio data."}` | PASS |
| Oversized (`12,000,001` bytes) | `413` | No | `{"error":"audio_too_large","message":"Take is too long to transcribe."}` | PASS (Note: Vercel rejects >4.5 MB with non-JSON 413 before handler runs) |
| Wrong `Content-Type: text/plain` | `200` (mocked) | **YES** | Forwarded plain text `"hello world"` as `take.wav` to Groq! | **FAIL (API-03)** |
| Non-WAV random bytes (`0xDEADBEEF...`) | `200` (mocked) | **YES** | Forwarded garbage bytes to Groq, burning quota/RPM! | **FAIL (API-03)** |
| Truncated 12-byte WAV header | `200` (mocked) | **YES** | Forwarded invalid WAV (<44 bytes) to Groq! | **FAIL (API-03)** |
| Huge `X-Audio-Duration-Sec: 999999999999` | `200` | Yes | Safely clamped to `3600` (`route.ts:29`) | PASS |
| `X-Audio-Duration-Sec: NaN` | `200` | Yes | Safely coerced to `null` | PASS |
| Malformed `X-Written-Lyrics-B64: !!!not-valid-base64%%%` | `200` | Yes | `Buffer.from(..., 'base64')` does not throw; sends garbage replacement characters as Whisper `prompt` | WARN |
| Unicode / emoji / `<script>` hint | `200` | Yes | Properly decoded as UTF-8, control chars stripped, no crash | PASS |
| Very long lyrics hint (100 KB) | `200` | Yes | Truncated cleanly to 600 chars by `lyricsToPrompt()` | PASS |
| Upstream Groq returns HTTP 200 with HTML/invalid JSON | **Uncaught `SyntaxError` (HTTP 500)** | Yes | `route.ts:69` calls `await res.json()` outside `try/catch`! | **FAIL (API-05)** |

### `/api/embed`
| Fuzz Case | HTTP Status | Response Body | Verdict |
| --- | --- | --- | --- |
| Invalid JSON (`{bad json`) | `400` | `{"error":"bad_request","message":"Body must be JSON."}` | PASS |
| Empty `{}` / `{ texts: [] }` / `[123, null, {}]` | `400` | `{"error":"bad_request","message":"Send { texts: string[] }."}` | PASS |
| 65 texts (`> MAX_TEXTS = 64`) | `413` | `{"error":"too_many","message":"At most 64 texts per call."}` | PASS |

---

## 4. Rate Limiter Analysis & Worst-Case Spend Exposure

- **Empirical local test (`http://localhost:3000/api/transcribe-audio`):**
  - Requests #1–#30 from `X-Forwarded-For: 203.0.113.10` passed rate limit (returned `503 ai_unavailable`).
  - Request #31 and #32 returned `429 rate_limited` with `Retry-After` header.
  - Request #33 with spoofed `X-Forwarded-For: 203.0.113.99` immediately bypassed the limit and returned `503`!
- **Structural weaknesses in `src/lib/server/apiGuard.ts:8-32`:**
  1. **Leftmost `x-forwarded-for` trust (`apiGuard.ts:17`):** Uses `(req.headers.get('x-forwarded-for') ?? '').split(',')[0]`. On any proxy that appends rather than overwrites `x-forwarded-for`, an attacker can prepend a random IP per request and bypass rate limiting 100%. On Vercel, prefer `x-real-ip` or `x-vercel-forwarded-for`.
  2. **Per-instance in-memory Map (`buckets`):** Serverless cold/warm scaling creates independent Maps per Lambda instance. 10 concurrent instances = 300 req/min from a single IP.
  3. **Memory-leak eviction bug (`apiGuard.ts:22`):** When `buckets.size > 5000`, the loop ONLY deletes *expired* entries (`v.resetAt <= now`). Flooding 50,000 distinct spoofed IPs inside a single 60-second window grows `buckets` unboundedly.
- **Worst-case Groq Whisper spend estimate (`whisper-large-v3-turbo` @ \$0.04/audio-hour):**
  - Because `transcribe-audio` does **not** verify that the body is uncompressed 16 kHz WAV (it just labels the blob `take.wav`), an attacker can send a **4.5 MB compressed Opus/MP3 (32 kbps = ~18.75 minutes of audio)** in every single request!
  - Single IP, single instance (30 req/min): `30 × 18.75 min = 562.5 audio-min/min = 562.5 audio-hr/hr` = **\$22.50/hour (~\$540/day)** from **one IP**!
  - Even with legitimate 16 kHz WAV (4.5 MB ≈ 2.33 min): `30 × 2.33 = 70 audio-hr/hr` = **\$2.80/hour (~\$67/day)** per IP per serverless instance.
  - With a simple script rotating across 5 proxies or triggering 5 Vercel instances: **\$335–\$2,700/day** until Groq's billing cap or rate limit halts transcription for all legitimate users (availability DoS + spend burn).

---

## 5. Response Headers & `/api/health` Check

- **Production `GET https://my-music-os.vercel.app/api/health` (`200`):**
  - Body: `{"status":"ok","ai":true,"features":{"transcription":true,"arrangement":false,"suggestions":false,"embeddings":true}}`
  - **No secrets, key names, or env details leaked** — GOOD.
  - **Headers observed:** `Cache-Control: public, max-age=0, must-revalidate`, `Server: Vercel`, `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`.
  - **Missing on all API routes:** `Cache-Control: no-store` (needed on `/api/health`, `/api/transcribe-audio`, `/api/embed`), `X-Content-Type-Options: nosniff`.
  - **Production `/` observed:** `Access-Control-Allow-Origin: *` (unnecessarily wide open on HTML document), no CSP, no `X-Frame-Options`, no `Referrer-Policy`, no `Permissions-Policy`.

---

## 6. Supabase (Email Signup) Status

- The email signup UI PR is **not merged in `main`** (`src/lyriq/` makes zero Supabase calls).
- Legacy server actions `joinBetaWaitlist` and `saveEmailCapture` remain in `src/app/actions.ts:158-172,303-318` (currently unreachable due to `/classic` redirect, see Section 2).
- **Could not verify live Supabase RLS policies** because no Supabase URL/anon key is in the repo and no live Supabase calls are wired on `main`. Before merging the email-signup PR, verify: RLS enabled on `email_captures`/`beta_waitlist`, `anon` role granted `INSERT` only (no `SELECT`/`UPDATE`/`DELETE`), server-side email validation + rate limit + bot check (Turnstile/honeypot), and remove raw `error.message` returns and `console.error` PII logging.

---

## 7. Phase 2 Findings

### API-01 — `/api/embed` is LIVE in production (`embeddings: true`) and silently sends user lyrics to Google Gemini for an unreachable feature
- **Severity:** High | **Status:** CONFIRMED
- **Where:** `src/app/api/embed/route.ts:18-45`, `src/lyriq/components/home/mind/useMind.ts:54-60`, `src/lyriq/components/home/mind/MindHome.tsx:85,108`, `https://my-music-os.vercel.app/api/health`
- **Steps to reproduce:** `GET https://my-music-os.vercel.app/api/health` returns `features.embeddings: true`. In `MindHome`, `useMind(bits)` runs on every Home load and calls `withEmbeddings()`, POSTing every song title and lyric to `/api/embed` -> Google Gemini, even though `setView('songbooks')` is never wired in `MindHome.tsx`.
- **Expected vs Actual:** Expected only documented features (and disclosed data flows) to run; actual silently uploads every user's lyrics to Google Gemini on every Home visit, contradicting `/privacy` and exposing an unauthenticated Gemini spend surface.
- **Suggested fix:** Remove `GEMINI_API_KEY`/`GOOGLE_API_KEY` from production env (or disable `/api/embed` until Songbooks ships and `/privacy` discloses Gemini) and gate `useMind` behind a visible UI trigger.

### API-02 — In-memory, leftmost-XFF rate limiter is easily bypassed and exposes Groq Whisper to \$67–\$540+/day scripted abuse
- **Severity:** High | **Status:** CONFIRMED
- **Where:** `src/lib/server/apiGuard.ts:8-32`, `src/app/api/transcribe-audio/route.ts:18`
- **Steps to reproduce:** Send 30 POSTs to `/api/transcribe-audio` with `X-Forwarded-For: 203.0.113.10` (31st returns `429`), then send request #32 with `X-Forwarded-For: 203.0.113.99` -> immediately bypasses 429.
- **Expected vs Actual:** Expected shared, unspoofable per-client quota + strict audio format/duration limits; actual uses per-instance in-memory Map keyed by leftmost `x-forwarded-for` with unbounded burst growth and no WAV validation.
- **Suggested fix:** Use Upstash Redis / Vercel Firewall rate limiting keyed on `x-real-ip` / `x-vercel-forwarded-for`, enforce a hard Groq monthly spend cap, and validate WAV header + duration before forwarding.

### API-03 — `/api/transcribe-audio` forwards non-WAV bytes, wrong Content-Type, and truncated files straight to Groq
- **Severity:** Medium | **Status:** CONFIRMED
- **Where:** `src/app/api/transcribe-audio/route.ts:24-46`
- **Steps to reproduce:** Run `npx vitest run audit/tools/fuzz_api.test.ts` — `wrong-content-type-text`, `non-wav-random-bytes`, and `truncated-wav-12bytes` all reach `fetch(GROQ_URL)`.
- **Expected vs Actual:** Expected 400/415 JSON rejection before calling Groq; actual wraps arbitrary bytes in `new Blob([audio], { type: 'audio/wav' })` and sends them to Groq (allowing compressed 18-minute MP3s disguised as WAV to bypass duration caps).
- **Suggested fix:** Reject requests unless `audio.byteLength >= 44`, magic bytes match `RIFF....WAVE` (PCM format tag `1`), and sample rate/byte length match expected bounds before calling Groq.

### API-04 — `MAX_AUDIO_BYTES` (12 MB) exceeds Vercel's 4.5 MB Serverless Function payload ceiling
- **Severity:** Medium | **Status:** CONFIRMED
- **Where:** `src/app/api/transcribe-audio/route.ts:8`
- **Steps to reproduce:** Inspect `MAX_AUDIO_BYTES = 12_000_000` vs `src/lyriq/services/transcription.ts:43` comment (`the host rejects bodies over 4.5 MB, ~2m20s of audio`).
- **Expected vs Actual:** Expected route limit to match host limit so callers get clean JSON `413 audio_too_large`; actual allows direct callers between 4.5 MB and 12 MB to hit Vercel's raw non-JSON 413 response.
- **Suggested fix:** Lower `MAX_AUDIO_BYTES` to `4_400_000` (4.4 MB) and check `Content-Length` before calling `req.arrayBuffer()`.

### API-05 — Unhandled `res.json()` throw in `/api/transcribe-audio` returns raw HTTP 500 on non-JSON upstream response
- **Severity:** Medium | **Status:** CONFIRMED
- **Where:** `src/app/api/transcribe-audio/route.ts:69`
- **Steps to reproduce:** Run `npx vitest run audit/tools/fuzz_api.test.ts` (`upstream-200-invalid-json` case throws uncaught `SyntaxError`).
- **Expected vs Actual:** Expected clean JSON `502` error envelope; actual crashes the route handler with an unhandled exception.
- **Suggested fix:** Wrap `await res.json()` in `try/catch` and return `jsonError(502, 'upstream_invalid', 'Transcription returned an unreadable response.')`.

### API-06 — 11 legacy Server Actions (`analyzeVocalSections`, `saveEmailCapture`, `joinBetaWaitlist`, etc.) remain compiled without internal `classicDisabled()` guards
- **Severity:** Medium | **Status:** CONFIRMED (latent — currently blocked only by `/classic` 307 redirect)
- **Where:** `src/app/actions.ts:158-318`, `.next/server/server-reference-manifest.json`
- **Steps to reproduce:** Inspect `.next/server/server-reference-manifest.json`; all 11 actions are registered under `app/(classic)/classic/page`. None check `ENABLE_CLASSIC` or rate limits.
- **Expected vs Actual:** Expected dead classic server actions to be deleted or self-guarded; actual relies solely on `next.config.ts` redirect to block unauthenticated Gemini 2.5 Flash calls and unvalidated Supabase inserts.
- **Suggested fix:** Delete `src/app/actions.ts` and `src/app/(classic)/` before launch (or add `classicDisabled()` + auth/rate-limit checks inside every action).

### API-07 — API routes omit `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`
- **Severity:** Low | **Status:** CONFIRMED
- **Where:** `src/app/api/health/route.ts:12`, `src/app/api/transcribe-audio/route.ts:72`, `src/app/api/embed/route.ts:40`
- **Steps to reproduce:** `curl -I https://my-music-os.vercel.app/api/health` returns `Cache-Control: public, max-age=0, must-revalidate` and no `X-Content-Type-Options`.
- **Expected vs Actual:** Expected `Cache-Control: no-store` on dynamic API responses and `X-Content-Type-Options: nosniff`; actual omits both.
- **Suggested fix:** Add global `headers()` in `next.config.ts` setting `Cache-Control: no-store` on `/api/:path*` and `X-Content-Type-Options: nosniff` globally.

---

## Not Covered in Phase 2
- Live Groq transcription call against production (per Rule 5: no load/fuzzing against third-party Groq/Supabase/Vercel services).
- Live Supabase RLS verification (`email_captures` / `beta_waitlist` — email signup PR is not merged in `main` and no Supabase credentials exist in this environment).
