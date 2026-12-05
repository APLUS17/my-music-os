# mymind API (server-side groundwork)

LYRIQ can talk to a user's mymind (https://access.mymind.com/api) from the server.
Nothing in the UI uses it yet. It is groundwork for the mymind-style organization
(Everything grid, smart spaces, Revisit).

## Setup

1. In mymind, open **Extensions** (https://access.mymind.com/extensions) and create an access key.
   Pick **Read only** unless LYRIQ needs to save into mymind. The secret is shown once.
2. Put it in `.env.local` (local) or the host's env settings (e.g. Vercel, Production + Preview):
   `MYMIND_KEY_ID=<kid>` and `MYMIND_KEY_SECRET=<base64 secret>`.
3. Check it: `GET /api/mymind/health` returns `{ configured }` (no call out).
   `GET /api/mymind/health?live=1` signs one real request (`GET /tags`, 5 credits) and
   returns `{ configured, reachable }`. Never returns the key or any mymind data.

## Code

`src/lib/server/mymind.ts` (server-only: it throws if bundled for the browser).

```ts
import { mymindFromEnv } from '@/lib/server/mymind';

const mm = mymindFromEnv();          // null when keys are not set
if (mm) {
  const tags = await mm.listTags();
  const { matches } = await mm.search('tag:lyrics', { semantic: true });
  const obj = await mm.getObject(matches[0].id);
}
```

| Method | API call | Credits | Key |
|---|---|---|---|
| `listObjects({ q, spaceId, limit })` | `GET /objects` | 1 to 250 | Read |
| `getObject(id)` | `GET /objects/:id` | 1 | Read |
| `getObjectMarkdown(id)` | `GET /objects/:id/content` | 1 | Read |
| `search(q, { semantic, limit })` | `GET /search` | 10 to 250 | Read |
| `listSpaces()` | `GET /spaces` | 10 | Read |
| `listTags()` | `GET /tags` | 5 | Read |
| `createObject({ url } or { content })` | `POST /objects` | 10 to 250 | Full |
| `addTags(id, names)` | `POST /objects/:id/tags` | 2 | Full |
| `request(method, path, opts)` | anything else | | |

## How auth works

Each request gets a fresh HS256 JWT: header `{ alg: 'HS256', kid }`, claims
`{ method, path, iat, exp: iat + 300 }`, signed with the base64-decoded secret, sent as
`Authorization: Bearer <jwt>` with a `User-Agent`. The token is bound to one method and
path, so it can't be replayed elsewhere. The query string is not part of `path`.

## Limits and errors

- Credits, two windows: burst and a 30-day allowance (Guest 1,000 / 10,000 up to
  Mastermind 10,000 / 100,000). 429 when either runs out.
- Errors are RFC 9457 problem JSON; the client throws `MymindError` with `status`,
  `type` (branch on this) and `detail`. On 429, `err.retryAfterSec` follows the docs'
  rule (wait for the largest reset among exhausted policies only). The client does not
  retry on its own.
- Content scope ("Non-sensitive") is not enforced by mymind yet: every key sees everything.
