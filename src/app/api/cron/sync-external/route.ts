import { NextResponse } from 'next/server';
import { evaluateAlerts } from '@/lib/analytics/alerts';
import { verifyHubAuth } from '@/lib/env';
import { recordSystemError } from '@/lib/hub/error-logger';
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

  const reportCronErr = async (task: string, e: unknown) => {
    try {
      await recordSystemError({
        platform: 'henry-bio-os',
        source: `cron/sync-external:${task}`,
        severity: 'error',
        message: e instanceof Error ? e.message : String(e),
        stackTrace: e instanceof Error ? e.stack ?? null : null,
        context: { task },
      });
    } catch {
      // Non-blocking
    }
  };

  const [weather, gold, fuel, , alerts] = await Promise.all([
    syncWeatherAndDaily().catch(async (e) => {
      await reportCronErr('weather', e);
      return { error: String(e) };
    }),
    syncGoldPriceAndHistory().catch(async (e) => {
      await reportCronErr('gold', e);
      return { error: String(e) };
    }),
    syncFuelFinder().catch(async (e) => {
      await reportCronErr('fuel', e);
      return { error: String(e) };
    }),
    syncOuraRingBatteryToFleet().catch(async (e) => {
      await reportCronErr('oura-battery', e);
      return undefined;
    }),
    evaluateAlerts().catch(async (e) => {
      await reportCronErr('alerts', e);
      return { error: String(e) };
    }),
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
