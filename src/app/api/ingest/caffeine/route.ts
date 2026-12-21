import { asc, eq, gte, sql } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/db';
import { lifeCaffeineLogs } from '@/db/schema';
import { getSleepAndAlertsOverview } from '@/lib/analytics/alerts';
import {
  CAFFEINE_MAX_WINDOW_HOURS,
  computeBedtimeCaffeine,
  computeCaffeineAt,
} from '@/lib/analytics/caffeine-pk';
import { verifyHubAuth } from '@/lib/env';
import { getLondonWallTimeOnDay, toLondonDay } from '@/lib/life/helpers';
import {
  authenticateAndParseJson,
  dedupeBy,
  handleIngestFailure,
  logIngestSuccess,
  parseFlexibleTimestamp,
  sha256Short,
} from '@/lib/life/ingest';

export const dynamic = 'force-dynamic';

function subtractMinutesHm(hm: string, minutesBack: number): string {
  const [hhRaw, mmRaw] = hm.split(':').map((n) => Number.parseInt(n, 10));
  const total =
    ((Number.isFinite(hhRaw) ? hhRaw : 23) * 60 +
      (Number.isFinite(mmRaw) ? mmRaw : 15) -
      Math.round(minutesBack)) %
    (24 * 60);
  const wrapped = total < 0 ? total + 24 * 60 : total;
  return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`;
}

async function resolveBedtimeTarget(now: Date): Promise<{
  targetBedtime: string;
  targetBedtimeDate: Date;
  lastSafeCaffeine: string;
}> {
  const overview = await getSleepAndAlertsOverview().catch(() => null);
  const targetBedtime = overview?.sleepPlan?.targetBedtime ?? '23:15';
  const [tbH, tbM] = targetBedtime.split(':').map((n) => Number.parseInt(n, 10));
  const resolvedH = Number.isFinite(tbH) ? tbH : 23;
  const resolvedM = Number.isFinite(tbM) ? tbM : 15;
  let targetBedtimeDate = getLondonWallTimeOnDay(now, resolvedH, resolvedM);
  if (resolvedH < 6) {
    targetBedtimeDate = new Date(targetBedtimeDate.getTime() + 86_400_000);
  }
  return {
    targetBedtime,
    targetBedtimeDate,
    lastSafeCaffeine: subtractMinutesHm(targetBedtime, 8 * 60),
  };
}

async function fetchDayCaffeineState(day: string, now: Date) {
  const db = getDb();
  const windowStart = new Date(now.getTime() - CAFFEINE_MAX_WINDOW_HOURS * 3_600_000);

  const [dayRows, recentRows, bedtime] = await Promise.all([
    db
      .select({
        id: lifeCaffeineLogs.id,
        day: lifeCaffeineLogs.day,
        takenAt: lifeCaffeineLogs.takenAt,
        mg: lifeCaffeineLogs.mg,
        source: lifeCaffeineLogs.source,
        notes: lifeCaffeineLogs.notes,
      })
      .from(lifeCaffeineLogs)
      .where(eq(lifeCaffeineLogs.day, day))
      .orderBy(asc(lifeCaffeineLogs.takenAt)),
    db
      .select({
        mg: lifeCaffeineLogs.mg,
        takenAt: lifeCaffeineLogs.takenAt,
      })
      .from(lifeCaffeineLogs)
      .where(gte(lifeCaffeineLogs.takenAt, windowStart)),
    resolveBedtimeTarget(now),
  ]);

  const todayTotalMg = dayRows.reduce((sum, r) => sum + r.mg, 0);
  const currentCaffeineMg = computeCaffeineAt(recentRows, now);
  const estimatedBedtimeMg = computeBedtimeCaffeine(
    recentRows,
    bedtime.targetBedtimeDate,
    now,
  );

  return {
    day,
    logs: dayRows.map((r) => ({
      id: r.id,
      day: r.day,
      takenAt: r.takenAt.toISOString(),
      mg: r.mg,
      source: r.source,
      notes: r.notes ?? null,
    })),
    todayTotalMg,
    currentCaffeineMg,
    estimatedBedtimeMg,
    targetBedtime: bedtime.targetBedtime,
    lastSafeCaffeine: bedtime.lastSafeCaffeine,
  };
}

export async function GET(req: NextRequest) {
  const auth = verifyHubAuth(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const now = new Date();
  const requestedDay = req.nextUrl.searchParams.get('day')?.trim();
  const day =
    requestedDay && /^\d{4}-\d{2}-\d{2}$/.test(requestedDay)
      ? requestedDay
      : toLondonDay(now);

  try {
    const state = await fetchDayCaffeineState(day, now);
    return NextResponse.json({ ok: true, ...state });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch caffeine logs';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = verifyHubAuth(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let id = req.nextUrl.searchParams.get('id')?.trim() ?? '';
  let requestedDay = req.nextUrl.searchParams.get('day')?.trim() ?? '';
  if (!id) {
    try {
      const body = (await req.json()) as { id?: unknown; day?: unknown };
      if (typeof body?.id === 'string') id = body.id.trim();
      if (!requestedDay && typeof body?.day === 'string') requestedDay = body.day.trim();
    } catch {
      // no JSON body
    }
  }

  if (!id) {
    return NextResponse.json({ error: 'Missing caffeine log id' }, { status: 400 });
  }

  const now = new Date();
  const day =
    requestedDay && /^\d{4}-\d{2}-\d{2}$/.test(requestedDay)
      ? requestedDay
      : toLondonDay(now);

  try {
    const db = getDb();
    const deleted = await db
      .delete(lifeCaffeineLogs)
      .where(eq(lifeCaffeineLogs.id, id))
      .returning({ id: lifeCaffeineLogs.id });

    const state = await fetchDayCaffeineState(day, now);
    return NextResponse.json({
      ok: true,
      deleted: deleted.length,
      deletedId: id,
      ...state,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to delete caffeine log';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

const caffeineLogSchema = z.object({
  id: z.string().min(1).optional(),
  mg: z.number().int().min(1).max(2000),
  source: z.string().trim().min(1).optional(),
  takenAt: z.string().min(1).optional(),
  taken_at: z.string().min(1).optional(),
  notes: z.string().nullable().optional(),
});

const caffeinePayloadSchema = z.union([
  caffeineLogSchema,
  z.object({ logs: z.array(caffeineLogSchema) }),
]);

export async function POST(req: Request) {
  const gate = await authenticateAndParseJson(req);
  if (!gate.ok) return gate.response;

  const parsed = caffeinePayloadSchema.safeParse(gate.body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid caffeine payload', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const items = 'logs' in parsed.data ? parsed.data.logs : [parsed.data];
  const now = new Date();
  const rows: Array<{
    id: string;
    day: string;
    takenAt: Date;
    mg: number;
    source: string;
    notes: string | null;
  }> = [];

  for (const item of items) {
    const rawTs = item.takenAt ?? item.taken_at;
    const takenAt = rawTs ? parseFlexibleTimestamp(rawTs) : now;
    if (!takenAt) {
      return NextResponse.json(
        { error: `Invalid takenAt timestamp "${rawTs}"` },
        { status: 400 },
      );
    }

    const source = item.source?.trim() || 'coffee';
    const canonicalIso = takenAt.toISOString();
    const id =
      item.id ?? `caf_${sha256Short(`${canonicalIso}|${item.mg}|${source}`)}`;

    rows.push({
      id,
      day: toLondonDay(takenAt),
      takenAt,
      mg: item.mg,
      source,
      notes: item.notes?.trim() || null,
    });
  }

  try {
    const db = getDb();
    const deduped = dedupeBy(rows, (r) => r.id);

    if (deduped.length > 0) {
      await db
        .insert(lifeCaffeineLogs)
        .values(deduped)
        .onConflictDoUpdate({
          target: lifeCaffeineLogs.id,
          set: {
            day: sql`excluded.day`,
            takenAt: sql`excluded.taken_at`,
            mg: sql`excluded.mg`,
            source: sql`excluded.source`,
            notes: sql`excluded.notes`,
          },
        });
    }

    const todayDay = toLondonDay(now);
    const state = await fetchDayCaffeineState(todayDay, now);

    await logIngestSuccess('ingest_caffeine', 'life_caffeine_logs', deduped.length);

    return NextResponse.json({
      ok: true,
      inserted: deduped.length,
      ids: deduped.map((r) => r.id),
      ...state,
    });
  } catch (err) {
    return handleIngestFailure(
      'ingest_caffeine',
      'life_caffeine_logs',
      err,
      'Caffeine ingestion failed',
    );
  }
}
