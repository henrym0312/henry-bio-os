import { NextResponse } from 'next/server';
import { evaluateAlerts } from '@/lib/analytics/alerts';
import { verifyHubAuth } from '@/lib/env';
import {
  syncFuelFinder,
  syncGoldPriceAndHistory,
  syncOuraRingBatteryToFleet,
  syncWeatherAndDaily,
} from '@/lib/hub/external-sync';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: Request) {
  const auth = verifyHubAuth(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const [weather, gold, fuel, , alerts] = await Promise.all([
    syncWeatherAndDaily().catch((e) => ({ error: String(e) })),
    syncGoldPriceAndHistory().catch((e) => ({ error: String(e) })),
    syncFuelFinder().catch((e) => ({ error: String(e) })),
    syncOuraRingBatteryToFleet().catch(() => undefined),
    evaluateAlerts().catch((e) => ({ error: String(e) })),
  ]);

  return NextResponse.json({
    ok: true,
    syncedAt: new Date().toISOString(),
    weather: weather && !('error' in weather) ? { temp: weather.temp, label: weather.label } : weather,
    gold: gold && !('error' in gold) ? { currentValue: gold.currentValue, profitLossGbp: gold.profitLossGbp } : gold,
    fuel,
    alerts,
  });
}

export async function GET(req: Request) {
  return POST(req);
}
