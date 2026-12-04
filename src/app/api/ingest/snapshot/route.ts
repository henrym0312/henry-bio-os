import { NextRequest, NextResponse } from 'next/server';
import { verifyHubAuth } from '@/lib/env';
import { getHubSnapshot } from '@/lib/hub/snapshot';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = verifyHubAuth(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const sp = req.nextUrl.searchParams;
    const fuelLat = sp.has('fuelLat') ? Number(sp.get('fuelLat')) : undefined;
    const fuelLon = sp.has('fuelLon') ? Number(sp.get('fuelLon')) : undefined;
    const fuelRadius = sp.has('fuelRadius') ? Number(sp.get('fuelRadius')) : undefined;

    const snapshot = await getHubSnapshot({
      fuelLat: Number.isFinite(fuelLat) ? fuelLat : undefined,
      fuelLon: Number.isFinite(fuelLon) ? fuelLon : undefined,
      fuelRadius: Number.isFinite(fuelRadius) ? fuelRadius : undefined,
    });

    return NextResponse.json(snapshot, {
      headers: {
        'Cache-Control': 'private, max-age=15, stale-while-revalidate=45',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to build hub snapshot';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
