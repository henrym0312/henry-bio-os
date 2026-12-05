import { sql } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/db';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const rawDays = Number(req.nextUrl.searchParams.get('days') ?? '30');
  const days = Number.isFinite(rawDays) ? Math.min(Math.max(Math.round(rawDays), 1), 3650) : 30;
  const db = getDb();

  try {
    const anchorRes = await db.execute(sql`
      SELECT
        TO_CHAR(MAX(day), 'YYYY-MM-DD') AS max_day,
        MAX(updated_at) AS last_synced_at,
        COUNT(*)::int AS total_days
      FROM st_daily_summary
    `);

    const anchor = anchorRes.rows[0] as
      | { max_day: string | null; last_synced_at: string | null; total_days: number }
      | undefined;
    const maxDay = anchor?.max_day ?? null;

    if (!maxDay) {
      return NextResponse.json({
        empty: true,
        days,
        lastSyncedAt: null,
        totalDaysStored: 0,
        daily: [],
        previousTotals: null,
        apps: [],
        dailyCategories: [],
        hourly: [],
      });
    }

    const [dailyRes, prevRes, appsRes, catRes, hourlyRes, utilityRes] = await Promise.all([
      db.execute(sql`
        SELECT
          TO_CHAR(day, 'YYYY-MM-DD') AS day,
          mac_s::int,
          iphone_s::int,
          combined_s::int,
          wall_clock_s::int,
          overlap_s::int,
          late_night_s::int,
          deep_night_s::int,
          deep_work_s::int,
          context_switches::int,
          micro_checks::int,
          first_active_at,
          last_active_at
        FROM st_daily_summary
        WHERE day >= (${maxDay}::date - (${days}::int - 1))
          AND day <= ${maxDay}::date
        ORDER BY day ASC
      `),
      db.execute(sql`
        SELECT
          COUNT(*)::int AS active_days,
          COALESCE(SUM(mac_s), 0)::int AS mac_s,
          COALESCE(SUM(iphone_s), 0)::int AS iphone_s,
          COALESCE(SUM(wall_clock_s), 0)::int AS wall_clock_s,
          COALESCE(SUM(overlap_s), 0)::int AS overlap_s,
          COALESCE(SUM(late_night_s), 0)::int AS late_night_s,
          COALESCE(SUM(deep_work_s), 0)::int AS deep_work_s,
          COALESCE(SUM(context_switches), 0)::int AS context_switches,
          COALESCE(SUM(micro_checks), 0)::int AS micro_checks
        FROM st_daily_summary
        WHERE day >= (${maxDay}::date - (${days}::int * 2 - 1))
          AND day < (${maxDay}::date - (${days}::int - 1))
      `),
      db.execute(sql`
        SELECT
          device,
          app_name,
          category,
          SUM(duration_s)::int AS duration_s,
          SUM(sessions)::int AS sessions,
          ROUND(AVG(median_session_s))::int AS median_session_s,
          MAX(max_session_s)::int AS max_session_s
        FROM st_daily_apps
        WHERE day >= (${maxDay}::date - (${days}::int - 1))
          AND day <= ${maxDay}::date
          AND LOWER(app_name) NOT IN ('clock', 'shortcuts')
        GROUP BY device, app_name, category
        ORDER BY duration_s DESC
      `),
      db.execute(sql`
        SELECT
          TO_CHAR(day, 'YYYY-MM-DD') AS day,
          device,
          category,
          SUM(duration_s)::int AS duration_s
        FROM st_daily_apps
        WHERE day >= (${maxDay}::date - (${days}::int - 1))
          AND day <= ${maxDay}::date
          AND LOWER(app_name) NOT IN ('clock', 'shortcuts')
        GROUP BY day, device, category
        ORDER BY day ASC
      `),
      db.execute(sql`
        SELECT
          TO_CHAR(day, 'YYYY-MM-DD') AS day,
          hour::int,
          device,
          duration_s::int
        FROM st_hourly_activity
        WHERE day >= (${maxDay}::date - LEAST(${days}::int - 1, 27))
          AND day <= ${maxDay}::date
        ORDER BY day ASC, hour ASC
      `),
      db.execute(sql`
        SELECT
          TO_CHAR(day, 'YYYY-MM-DD') AS day,
          COALESCE(SUM(duration_s), 0)::int AS utility_s
        FROM st_daily_apps
        WHERE day >= (${maxDay}::date - (${days}::int - 1))
          AND day <= ${maxDay}::date
          AND LOWER(app_name) IN ('clock', 'shortcuts')
        GROUP BY day
      `),
    ]);

    return NextResponse.json({
      empty: false,
      days,
      maxDay,
      lastSyncedAt: anchor?.last_synced_at ?? null,
      totalDaysStored: Number(anchor?.total_days ?? 0),
      daily: dailyRes.rows,
      previousTotals: prevRes.rows[0] ?? null,
      apps: appsRes.rows,
      dailyCategories: catRes.rows,
      hourly: hourlyRes.rows,
      excludedUtilityByDay: utilityRes.rows,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Query failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
