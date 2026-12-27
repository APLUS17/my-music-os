# Phase 3 — Security & Privacy Audit

- **Commit audited:** `3e8560f5cd7def333088754b9e8ed5dd312cffab` (`main`)
- **Framework:** OWASP ASVS L1 & OWASP Top 10 (Web / Mobile)
- **Live runtime tests:** `audit/e2e/phase3_security.py`, `audit/tools/npm-audit-prod.json`, git history & `.next/static` secret scans, and gentle production header check on `https://my-music-os.vercel.app`.

---

## 1. Dependencies, CVEs & Licenses (`npm audit --omit=dev`)

- **Production audit summary:** **38 vulnerabilities (4 Critical, 20 High, 13 Moderate, 1 Low)** across production `dependencies`!
  - **`next@16.1.4` (CRITICAL, direct):** RSC HTTP request deserialization DoS + Image Optimizer remotePatterns DoS + transitive `postcss` / `sharp` High advisories. Non-breaking minor upgrade available: `next@16.5.3`.
  - **`shadcn@4.0.0` (HIGH, direct — 0 imports in `src/`!):** Accidentally placed in `dependencies` instead of removed/dev; pulls in `@modelcontextprotocol/sdk`, `hono`, `@hono/node-server`, `body-parser`, `express-rate-limit`, `proxy-addr` (CRITICAL IP spoofing), `cross-spawn` (CRITICAL), `ts-morph`, `zod` — accounting for **>50% of all production vulnerabilities** while doing nothing at runtime!
  - **`axios@1.13.2` (HIGH, direct — unused by LYRIQ `/`):** SSRF `NO_PROXY` bypass + `validateStatus` prototype pollution gadget. Used in only 1 dead classic file.
  - **`protobufjs` (CRITICAL, transitive via `@google/genai`):** Code injection / DoS advisories.
- **License audit:**
  - **`gsap@3.15.1`:** Uses GSAP's proprietary **"Standard 'no charge' license"** (restricts certain commercial products sold to multiple end users without a Club/Business license) — AND has **0 imports anywhere in `src/`**!
  - All other production dependencies are permissive OSS (`MIT`, `Apache-2.0`, `ISC`, `BSD-2-Clause`).
- **Unused / dead-route production dependencies in `package.json`:**
  - Zero imports in `src/`: `gsap`, `shadcn`, `dotenv`, `tw-animate-css` (only imported in classic CSS if at all).
  - Dead `/classic` only: `axios`, `cmdk`, `class-variance-authority`, `next-themes`, `radix-ui`, `sonner`, `@supabase/ssr`, `@supabase/supabase-js`.

---

## 2. Secrets & Bundle Exposure Scan

- **Git working tree & full git history (`git log --all -G`):** Scanned for Groq (`gsk_*`), Google/Gemini (`AIza*`), OpenAI (`sk-*`), Supabase JWTs (`eyJhbGci...`), and Notion secrets (`secret_*`, `ntn_*`). **Zero raw secret values found** in working tree or git history.
- **Built client bundle (`.next/static/`):** Scanned for raw key patterns and server env var names (`GROQ_API_KEY`, `GEMINI_API_KEY`, `GOOGLE_API_KEY`, `SERVICE_ROLE`, `NOTION_API_KEY`).
  - Zero actual keys leaked.
  - One literal string `"GROQ_API_KEY"` appears in `.next/static/chunks/app/(classic)/classic/page-*.js` (error/config label in legacy classic page, not a secret).
- **Note:** `gitleaks`/`trufflehog` were not preinstalled; regex scan covered standard provider prefixes across all commits. Full entropy-based scanning via `gitleaks` in CI is still recommended.

---

## 3. Security Headers on Production (`https://my-music-os.vercel.app/`)

Observed response headers on `GET https://my-music-os.vercel.app/`:
- `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` (Vercel default — PASS)
- `Access-Control-Allow-Origin: *` (**FAIL** — unnecessarily permissive on HTML document)
- `Content-Security-Policy`: **MISSING**
- `X-Frame-Options`: **MISSING** (app can be clickjacked / iframed by any site!)
- `X-Content-Type-Options`: **MISSING**
- `Referrer-Policy`: **MISSING**
- `Permissions-Policy`: **MISSING**

### Recommended Non-Breaking Security Headers (`next.config.ts` `headers()`)
Tailored so Google Fonts, `blob:` audio/workers, `data:` URLs, Web Audio, `themeBootScript()` (with hash/nonce or `'unsafe-inline'` until nonced), `/api/transcribe-audio`, and `/player` (`cdn.mint.gg` GLB/Draco WASM) all keep working:
```text
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: microphone=(self), camera=(), geolocation=(), payment=(), usb=()
Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.mint.gg; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https://cdn.mint.gg; media-src 'self' blob: data: https://cdn.mint.gg; connect-src 'self' blob: data: https://fonts.googleapis.com https://fonts.gstatic.com https://cdn.mint.gg; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'
```
*(If `/player` is removed or `cdn.mint.gg` assets are self-hosted, drop `https://cdn.mint.gg` and `'wasm-unsafe-eval'` entirely! Better yet, replace `'unsafe-inline'` in `script-src` with a SHA-256 hash of `themeBootScript()`.)*

---

## 4. XSS, Injection & Backup Deserialization Tests (`audit/e2e/phase3_security.py`)

| Attack Surface | Payload Tested | Result |
| --- | --- | --- |
| Lyrics textarea & Home `ItemCard` preview | `<img src=x onerror="window.__xss=1"><svg onload="window.__xss=2">javascript:alert(1)` | **PASS** — rendered as escaped text; `window.__xss === null` |
| Imported beat filename | `xss_<img src=x onerror=window.__xss=3>.wav` | **PASS** — escaped cleanly |
| Backup JSON (`title`, `customLabel`, `text`) | `<img src=x onerror=...>`, `<svg onload=...>`, `<script>...` | **PASS** — escaped cleanly |
| Backup JSON prototype pollution | `"__proto__": {"polluted": "YES"}` | **PASS** — `({}).polluted === undefined` |
| Backup JSON malformed types | `sections: "NOT_AN_ARRAY"`, `title: 12345`, `importedBeat: "NOT_OBJECT"` | **PASS** — caught cleanly without ErrorBoundary crash |
| Backup JSON negative blob size (`size: -100`, `type: "text/html"`) | `neg-blob.lyriqbackup` (Phase 1 F8) | **FAIL (SEC-05)** — `parseBackup()` accepts negative `b.size` and non-audio MIME types! |
| Query string `?theme=toString&font=constructor` | Prototype property lookup in `themeBootScript()` | **FAIL (SEC-06)** — `M['toString']` is truthy; writes `data-theme="toString"` and `<meta name="theme-color" content="undefined">` |

---

## 5. Third-Party Requests & Privacy Policy Comparison

| Host Contacted | Trigger | Disclosed on `/privacy`? | Notes |
| --- | --- | --- | --- |
| `fonts.googleapis.com` / `fonts.gstatic.com` | Every route (`/`, `/privacy`, `/player`); **5 separate Google Fonts stylesheets on cold `/` load** | Yes (`privacy/page.tsx:30`) | Leaks IP + User-Agent; consider `next/font` self-hosting to remove external calls completely |
| `api.groq.com` (via `/api/transcribe-audio`) | Recording transcription | Yes (`privacy/page.tsx:26`) | Audio + section lyrics sent via server |
| **Google Gemini (`generativelanguage.googleapis.com` via `/api/embed`)** | **Every Home load in production (`embeddings: true`) via `useMind.ts:57`** | **NO — UNDISCLOSED!** | **Contradicts `/privacy:20,26-30`** which states no other song data leaves the device! |
| `cdn.mint.gg` | `/player` (3D CDX mode: GLBs, audio, images, **and executable Draco JS/WASM** at `cdn.mint.gg/runtime/draco/gltf/three-0.184.0/`) | Partially (`privacy/page.tsx:30` mentions "models from cdn.mint.gg", omits executable JS/WASM & audio) | **Third-party script/WASM supply-chain risk** (no Subresource Integrity) |

---

## 6. Client Storage & Service Worker Hygiene

- **`localStorage` keys observed on `/`:** `lyriq_wiped_audio_beat_user_req_v1`, `lyriq.mind.songbooks.v1` (note: stores generated songbook names derived from lyric words!), `lyriq.syncSettings.v1`, `lyriq.onboarding.v1`, `lyriq-theme`, `lyriq-font`. Note also `lyriq.mind.emb.v1` caches embedding vectors (up to 3,000 entries -> ~4 MB in localStorage, risking `QuotaExceededError` on 5 MB Safari localStorage limit!). No tokens, secrets, or PII stored in `localStorage`.
- **Service Worker (`public/sw.js`):** Confirmed in Phase 1 F11 that `request.method !== 'GET'` and `/api/*` are bypassed and **never cached** (`api_cached=False`).

---

## 7. Phase 3 Findings

### SEC-01 — Zero defensive HTTP security headers on production (`CSP`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`) + `Access-Control-Allow-Origin: *`
- **Severity:** High | **CWE:** CWE-693, CWE-1021 | **Status:** CONFIRMED
- **Where:** `next.config.ts`, `https://my-music-os.vercel.app/`
- **Steps to reproduce:** `curl -I https://my-music-os.vercel.app/` — observe absent CSP/XFO/nosniff/Permissions-Policy and `Access-Control-Allow-Origin: *`.
- **Expected vs Actual:** Expected clickjacking protection, MIME-sniffing protection, microphone-only `Permissions-Policy`, and strict CSP; actual allows any third-party site to iframe LYRIQ (clickjacking mic/backup actions).
- **Suggested fix:** Add a `headers()` block in `next.config.ts` with `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: microphone=(self), camera=(), geolocation=()`, and the CSP above.

### SEC-02 — 38 production dependency vulnerabilities (4 Critical, 20 High), led by outdated `next@16.1.4` and unused `shadcn` / `axios` / `gsap`
- **Severity:** High | **CWE:** CWE-1395 | **Status:** CONFIRMED
- **Where:** `package.json:14-35`, `audit/tools/npm-audit-prod.json`
- **Steps to reproduce:** Run `npm audit --omit=dev`.
- **Expected vs Actual:** Expected zero Critical/High production CVEs and only runtime-required dependencies; actual ships 4 Critical (`next`, `protobufjs`, `cross-spawn`, `proxy-addr`) and 20 High CVEs, plus proprietary-licensed `gsap` (0 imports).
- **Suggested fix:** Upgrade `next` to `16.5.3+` and remove unused `shadcn`, `gsap`, `axios`, `dotenv`, and dead classic packages from `package.json`.

### SEC-03 — Undisclosed exfiltration of all song titles and lyrics to Google Gemini (`/api/embed`) contradicts `/privacy`
- **Severity:** High | **CWE:** CWE-359 | **Status:** CONFIRMED (cross-ref API-01)
- **Where:** `src/lyriq/components/home/mind/useMind.ts:57`, `src/lyriq/services/embeddings.ts:63-79`, `src/app/(lyriq)/privacy/page.tsx:24-31`
- **Steps to reproduce:** Verify `GET https://my-music-os.vercel.app/api/health` returns `embeddings: true`, then trace `MindHome` -> `useMind` -> `withEmbeddings` -> `POST /api/embed`.
- **Expected vs Actual:** `/privacy` promises lyrics leave the device only when transcribing a take via Groq; actual sends every song's title and lyrics to Google Gemini on Home load for an unreachable Songbooks view.
- **Suggested fix:** Disable `/api/embed` (`GEMINI_API_KEY` unset) and stop invoking `withEmbeddings` until Songbooks ships with explicit `/privacy` disclosure and opt-in/clear notice.

### SEC-04 — `/player` loads executable Draco JS/WASM runtime from third-party `cdn.mint.gg` without SRI
- **Severity:** Medium | **CWE:** CWE-829 | **Status:** CONFIRMED
- **Where:** `src/lyriq/player/cdx/mint-assets.json:668`, `src/lyriq/player/cdx/assets/gltf-runtime.ts`
- **Steps to reproduce:** Inspect `mint-assets.json:668` (`https://cdn.mint.gg/runtime/draco/gltf/three-0.184.0/`).
- **Expected vs Actual:** Expected self-hosted WASM/JS decoders or SRI hashes; actual delegates runtime script/WASM execution on the app's origin (which holds all user songs in IndexedDB!) to a third-party CDN.
- **Suggested fix:** Vendor Draco decoder files into `public/` (self-hosted) or keep `/player` isolated on a separate origin/removed for launch.

### SEC-05 — `parseBackup()` accepts negative/non-finite blob sizes, non-array `blobs`, and arbitrary MIME types (`text/html`)
- **Severity:** Medium | **CWE:** CWE-20 | **Status:** CONFIRMED
- **Where:** `src/lyriq/utils/backup.ts:48-66`
- **Steps to reproduce:** Import `audit/e2e/fixtures/neg-blob.lyriqbackup` (`size: -100, type: "text/html"`): `offset + b.size > file.size` evaluates `false` and imports cleanly; also no cap on `headerLen` (DoS OOM via 500 MB JSON header).
- **Expected vs Actual:** Expected strict validation rejecting negative/NaN/oversized headers, non-array `blobs`, and non-audio MIME types; actual accepts negative sizes and arbitrary MIME types.
- **Suggested fix:** Enforce `headerLen <= 20_000_000`, `Array.isArray(header.blobs)`, `Number.isInteger(b.size) && b.size >= 0`, and restrict `b.type` to `audio/*` or `application/octet-stream`.

### SEC-06 — Prototype-property lookup in `themeBootScript()` allows `?theme=toString` / `?font=constructor` to corrupt `data-theme` and `<meta name="theme-color">`
- **Severity:** Low | **CWE:** CWE-1321 (minor) | **Status:** CONFIRMED
- **Where:** `src/lyriq/themes/index.ts:45-58`
- **Steps to reproduce:** Navigate to `/?theme=toString&font=constructor` and inspect `<html data-theme>` and `<meta name="theme-color">` (returns `"toString"` and `"undefined"`).
- **Expected vs Actual:** Expected unknown query values to fall back to default theme; actual matches `Object.prototype` properties because `M[q]` lacks `Object.hasOwn`.
- **Suggested fix:** Replace `M[q]` / `F[qf]` with `Object.prototype.hasOwnProperty.call(M, q)` (or `Object.create(null)`).

---

## Not Covered in Phase 3
- Entropy-based secret scanning with `gitleaks`/`trufflehog` (not preinstalled; regex scan ran across full git history).
- Penetration testing of live third-party endpoints (Groq, Supabase, Vercel Edge) per Rule 5.
