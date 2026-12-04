import { inArray, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb } from '@/db';
import { stDailyApps, stDailySummary, stHourlyActivity } from '@/db/schema';
import { verifyHubAuth } from '@/lib/env';
import { recordSyncLog } from '@/lib/oura/sync';

export const dynamic = 'force-dynamic';

interface DailyRow {
  day: string;
  mac_s: number;
  iphone_s: number;
  combined_s: number;
  wall_clock_s: number;
  overlap_s: number;
  late_night_s: number;
  deep_night_s: number;
  deep_work_s: number;
  context_switches: number;
  micro_checks: number;
  first_active_at: string | null;
  last_active_at: string | null;
}

interface AppRow {
  day: string;
  device: string;
  bundle_id: string;
  app_name: string;
  category: string;
  duration_s: number;
  sessions: number;
  median_session_s: number;
  max_session_s: number;
}

interface HourlyRow {
  day: string;
  hour: number;
  device: string;
  duration_s: number;
}

export async function POST(req: Request) {
  const auth = verifyHubAuth(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: { daily?: DailyRow[]; apps?: AppRow[]; hourly?: HourlyRow[] };
  try {
    body = (await req.json()) as { daily?: DailyRow[]; apps?: AppRow[]; hourly?: HourlyRow[] };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  if (!Array.isArray(body.daily) || body.daily.length === 0) {
    return NextResponse.json({ error: 'Payload requires non-empty daily array' }, { status: 400 });
  }

  const daily = body.daily;
  const apps = Array.isArray(body.apps) ? body.apps : [];
  const hourly = Array.isArray(body.hourly) ? body.hourly : [];
  const days = Array.from(new Set(daily.map((d) => d.day)));
  const now = new Date();
  const db = getDb();

  try {
    await db.transaction(async (tx) => {
      await tx
        .insert(stDailySummary)
        .values(
          daily.map((d) => ({
            day: d.day,
            macS: Math.round(d.mac_s ?? 0),
            iphoneS: Math.round(d.iphone_s ?? 0),
            combinedS: Math.round(d.combined_s ?? 0),
            wallClockS: Math.round(d.wall_clock_s ?? 0),
            overlapS: Math.round(d.overlap_s ?? 0),
            lateNightS: Math.round(d.late_night_s ?? 0),
            deepNightS: Math.round(d.deep_night_s ?? 0),
            deepWorkS: Math.round(d.deep_work_s ?? 0),
            contextSwitches: Math.round(d.context_switches ?? 0),
            microChecks: Math.round(d.micro_checks ?? 0),
            firstActiveAt: d.first_active_at ? new Date(d.first_active_at) : null,
            lastActiveAt: d.last_active_at ? new Date(d.last_active_at) : null,
            updatedAt: now,
          })),
        )
        .onConflictDoUpdate({
          target: stDailySummary.day,
          set: {
            macS: sql`excluded.mac_s`,
            iphoneS: sql`excluded.iphone_s`,
            combinedS: sql`excluded.combined_s`,
            wallClockS: sql`excluded.wall_clock_s`,
            overlapS: sql`excluded.overlap_s`,
            lateNightS: sql`excluded.late_night_s`,
            deepNightS: sql`excluded.deep_night_s`,
            deepWorkS: sql`excluded.deep_work_s`,
            contextSwitches: sql`excluded.context_switches`,
            microChecks: sql`excluded.micro_checks`,
            firstActiveAt: sql`excluded.first_active_at`,
            lastActiveAt: sql`excluded.last_active_at`,
            updatedAt: now,
          },
        });

      await tx.delete(stDailyApps).where(inArray(stDailyApps.day, days));
      await tx.delete(stHourlyActivity).where(inArray(stHourlyActivity.day, days));

      const chunkSize = 250;
      for (let i = 0; i < apps.length; i += chunkSize) {
        const chunk = apps.slice(i, i + chunkSize);
        await tx
          .insert(stDailyApps)
          .values(
            chunk.map((a) => ({
              day: a.day,
              device: a.device,
              bundleId: a.bundle_id,
              appName: a.app_name,
              category: a.category,
              durationS: Math.round(a.duration_s ?? 0),
              sessions: Math.round(a.sessions ?? 0),
              medianSessionS: Math.round(a.median_session_s ?? 0),
              maxSessionS: Math.round(a.max_session_s ?? 0),
            })),
          )
          .onConflictDoUpdate({
            target: [stDailyApps.day, stDailyApps.device, stDailyApps.bundleId],
            set: {
              appName: sql`excluded.app_name`,
              category: sql`excluded.category`,
              durationS: sql`excluded.duration_s`,
              sessions: sql`excluded.sessions`,
              medianSessionS: sql`excluded.median_session_s`,
              maxSessionS: sql`excluded.max_session_s`,
            },
          });
      }

      for (let i = 0; i < hourly.length; i += chunkSize) {
        const chunk = hourly.slice(i, i + chunkSize);
        await tx
          .insert(stHourlyActivity)
          .values(
            chunk.map((h) => ({
              day: h.day,
              hour: h.hour,
              device: h.device,
              durationS: Math.round(h.duration_s ?? 0),
            })),
          )
          .onConflictDoUpdate({
            target: [stHourlyActivity.day, stHourlyActivity.hour, stHourlyActivity.device],
            set: { durationS: sql`excluded.duration_s` },
          });
      }
    });

    await recordSyncLog({
      source: 'ingest_screentime',
      dataType: 'st_daily_summary',
      statusCode: 200,
      recordsProcessed: days.length,
    });

    return NextResponse.json({
      ok: true,
      days: days.length,
      apps: apps.length,
      hourly: hourly.length,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Screen Time database write failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
