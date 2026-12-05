import { NextResponse, type NextRequest } from 'next/server';
import { rateLimit } from '@/lib/server/apiGuard';
import { MymindError, mymindFromEnv } from '@/lib/server/mymind';

export const dynamic = 'force-dynamic';

/**
 * `GET /api/mymind/health` says whether mymind keys are set (free, no call out).
 * `?live=1` also signs one real request (`GET /tags`, 5 credits) to prove the key
 * works. The live check is rate limited hard because auth is off.
 * Never returns the key or any of the user's mymind data.
 */
export async function GET(req: NextRequest) {
    const client = mymindFromEnv();
    const live = req.nextUrl.searchParams.get('live') === '1';
    if (!client) return NextResponse.json({ configured: false });
    if (!live) return NextResponse.json({ configured: true });

    const limited = rateLimit(req, 3, 60_000);
    if (limited) return limited;

    try {
        await client.listTags();
        return NextResponse.json({ configured: true, reachable: true });
    } catch (err) {
        const status = err instanceof MymindError ? err.status : 0;
        const type = err instanceof MymindError ? err.type : 'NetworkError';
        return NextResponse.json({ configured: true, reachable: false, status, type }, { status: 502 });
    }
}
