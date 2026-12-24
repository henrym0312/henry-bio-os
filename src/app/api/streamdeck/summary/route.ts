import { NextRequest, NextResponse } from 'next/server';
import { verifyBearerSecret } from '@/lib/env';
import { getStreamDeckSummary } from '@/lib/hub/streamdeck-summary';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = verifyBearerSecret(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const freshParam = req.nextUrl.searchParams.get('fresh');
    const bypassCache = freshParam === '1' || freshParam === 'true';
    const summary = await getStreamDeckSummary({ bypassCache });

    return NextResponse.json(summary, {
      headers: {
        'Cache-Control': bypassCache
          ? 'no-store'
          : 'private, max-age=15, stale-while-revalidate=30',
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to build Stream Deck summary';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
