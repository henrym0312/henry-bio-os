import { and, desc, eq, gte, isNotNull, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import {
  lifeCaffeineLogs,
  lifeSpendingTx,
  ouraDailyActivity,
  ouraDailyReadiness,
  ouraDailySleep,
  ouraSleep,
  stDailySummary,
} from '@/db/schema';

export type ExtremeCategory =
  | 'oura_sleep'
  | 'oura_readiness'
  | 'oura_autonomic'
  | 'activity_screen'
  | 'habits_finance';

export interface PersonalExtremeEntry {
  metricKey: string;
  label: string;
  category: ExtremeCategory;
  value: string;
  rawValue: number;
  day: string;
  context: string;
  sleepLinkDay?: string;
}

export interface PersonalExtremePair {
  metricKey: string;
  label: string;
  category: ExtremeCategory;
  totalDays: number;
  best: PersonalExtremeEntry;
  worst: PersonalExtremeEntry;
}

export interface PersonalExtremesPayload {
  generatedAt: string;
  fullNightRule: string;
  best: PersonalExtremeEntry[];
  worst: PersonalExtremeEntry[];
  pairs: PersonalExtremePair[];
}

const FULL_NIGHT_MIN_SEC = 3 * 3600;
const FULL_NIGHT_RULE =
  'Primary Oura long_sleep sessions (>= 3h 00m, longest per day); naps and short rest episodes excluded.';

const intFormatter = new Intl.NumberFormat('en-GB');

function formatDur(sec: number): string {
  const rounded = Math.max(0, Math.round(sec));
  const h = Math.floor(rounded / 3600);
  const m = Math.round((rounded % 3600) / 60);
  if (h === 0) return `${m}m`;
  if (m === 60) return `${h + 1}h 0m`;
  return `${h}h ${m}m`;
}

function formatGbp(val: number): string {
  return `£${val.toFixed(2)}`;
}

export async function getPersonalExtremes(): Promise<PersonalExtremesPayload> {
  const db = getDb();

  const [
    dailySleepRows,
    dailyReadinessRows,
    longSleepRows,
    activityRows,
    screenRows,
    spendDailyRes,
    caffeineDailyRes,
  ] = await Promise.all([
    db
      .select({
        day: ouraDailySleep.day,
        score: ouraDailySleep.score,
      })
      .from(ouraDailySleep)
      .where(isNotNull(ouraDailySleep.score)),
    db
      .select({
        day: ouraDailyReadiness.day,
        score: ouraDailyReadiness.score,
        temperatureDeviation: ouraDailyReadiness.temperatureDeviation,
      })
      .from(ouraDailyReadiness)
      .where(isNotNull(ouraDailyReadiness.score)),
    db
      .select({
        day: ouraSleep.day,
        totalSleepDuration: ouraSleep.totalSleepDuration,
        deepSleepDuration: ouraSleep.deepSleepDuration,
        remSleepDuration: ouraSleep.remSleepDuration,
        efficiency: ouraSleep.efficiency,
        averageHrv: ouraSleep.averageHrv,
        lowestHeartRate: ouraSleep.lowestHeartRate,
        averageHeartRate: ouraSleep.averageHeartRate,
      })
      .from(ouraSleep)
      .where(
        and(
          eq(ouraSleep.type, 'long_sleep'),
          gte(ouraSleep.totalSleepDuration, FULL_NIGHT_MIN_SEC),
        ),
      )
      .orderBy(desc(ouraSleep.day)),
    db
      .select({
        day: ouraDailyActivity.day,
        score: ouraDailyActivity.score,
        steps: ouraDailyActivity.steps,
        activeCalories: ouraDailyActivity.activeCalories,
      })
      .from(ouraDailyActivity),
    db
      .select({
        day: stDailySummary.day,
        macS: stDailySummary.macS,
        iphoneS: stDailySummary.iphoneS,
        wallClockS: stDailySummary.wallClockS,
        combinedS: stDailySummary.combinedS,
        deepWorkS: stDailySummary.deepWorkS,
      })
      .from(stDailySummary),
    db.execute(sql`
      SELECT
        day,
        ROUND(SUM(amount_gbp)::numeric, 2)::float8 AS total_gbp,
        COUNT(*)::int AS tx_count
      FROM life_spending_tx
      GROUP BY day
      ORDER BY day DESC
    `),
    db.execute(sql`
      SELECT
        day,
        SUM(mg)::int AS total_mg,
        COUNT(*)::int AS dose_count
      FROM life_caffeine_logs
      GROUP BY day
      ORDER BY day DESC
    `),
  ]);

  // Deduplicate long_sleep to one primary session per day (longest totalSleepDuration)
  const sleepByDay = new Map<string, (typeof longSleepRows)[number]>();
  for (const row of longSleepRows) {
    const prev = sleepByDay.get(row.day);
    if (!prev || (row.totalSleepDuration ?? 0) > (prev.totalSleepDuration ?? 0)) {
      sleepByDay.set(row.day, row);
    }
  }
  const fullNights = Array.from(sleepByDay.values());

  const pairs: PersonalExtremePair[] = [];

  function addPair<T extends { day: string }>(
    rows: T[],
    getValue: (r: T) => number | null | undefined,
    opts: {
      metricKey: string;
      label: string;
      category: ExtremeCategory;
      higherIsBest: boolean;
      formatValue: (val: number, row: T) => string;
      buildContext: (row: T) => string;
      linkToSleep?: boolean;
      minDays?: number;
    },
  ) {
    const valid = rows
      .map((r) => ({ row: r, val: getValue(r) }))
      .filter((x): x is { row: T; val: number } => typeof x.val === 'number' && Number.isFinite(x.val));

    if (valid.length < (opts.minDays ?? 3)) return;

    const sortedDesc = [...valid].sort(
      (a, b) => b.val - a.val || b.row.day.localeCompare(a.row.day),
    );
    const highest = sortedDesc[0];
    const lowest = sortedDesc[sortedDesc.length - 1];
    const bestPick = opts.higherIsBest ? highest : lowest;
    const worstPick = opts.higherIsBest ? lowest : highest;

    pairs.push({
      metricKey: opts.metricKey,
      label: opts.label,
      category: opts.category,
      totalDays: valid.length,
      best: {
        metricKey: opts.metricKey,
        label: opts.label,
        category: opts.category,
        value: opts.formatValue(bestPick.val, bestPick.row),
        rawValue: bestPick.val,
        day: bestPick.row.day,
        context: opts.buildContext(bestPick.row),
        ...(opts.linkToSleep ? { sleepLinkDay: bestPick.row.day } : {}),
      },
      worst: {
        metricKey: opts.metricKey,
        label: opts.label,
        category: opts.category,
        value: opts.formatValue(worstPick.val, worstPick.row),
        rawValue: worstPick.val,
        day: worstPick.row.day,
        context: opts.buildContext(worstPick.row),
        ...(opts.linkToSleep ? { sleepLinkDay: worstPick.row.day } : {}),
      },
    });
  }

  // 1. Oura Sleep Score
  addPair(dailySleepRows, (r) => r.score, {
    metricKey: 'oura_sleep_score',
    label: 'Oura Sleep Score',
    category: 'oura_sleep',
    higherIsBest: true,
    formatValue: (v) => `${Math.round(v)} pts`,
    buildContext: (r) => {
      const sp = sleepByDay.get(r.day);
      if (!sp) return 'Daily Oura sleep score';
      const dur = sp.totalSleepDuration ? formatDur(sp.totalSleepDuration) : '—';
      const eff = sp.efficiency !== null ? `${sp.efficiency}% eff` : '—';
      return `${dur} · ${eff}`;
    },
    linkToSleep: true,
  });

  // 2. Oura Readiness Score
  addPair(dailyReadinessRows, (r) => r.score, {
    metricKey: 'oura_readiness_score',
    label: 'Oura Readiness Score',
    category: 'oura_readiness',
    higherIsBest: true,
    formatValue: (v) => `${Math.round(v)} pts`,
    buildContext: (r) => {
      const sp = sleepByDay.get(r.day);
      const parts: string[] = [];
      if (r.temperatureDeviation !== null) {
        const sign = r.temperatureDeviation >= 0 ? '+' : '−';
        parts.push(`Temp ${sign}${Math.abs(r.temperatureDeviation).toFixed(2)}°C`);
      }
      if (sp?.lowestHeartRate != null) parts.push(`Nadir HR ${sp.lowestHeartRate} bpm`);
      if (sp?.averageHrv != null) parts.push(`HRV ${sp.averageHrv} ms`);
      return parts.length > 0 ? parts.join(' · ') : 'Daily Oura readiness score';
    },
    linkToSleep: true,
  });

  // 3. Full-Night Sleep Duration
  addPair(fullNights, (r) => r.totalSleepDuration, {
    metricKey: 'full_night_duration',
    label: 'Full-Night Sleep Duration',
    category: 'oura_sleep',
    higherIsBest: true,
    formatValue: (v) => formatDur(v),
    buildContext: (r) =>
      `Deep ${r.deepSleepDuration != null ? formatDur(r.deepSleepDuration) : '—'} · REM ${r.remSleepDuration != null ? formatDur(r.remSleepDuration) : '—'}`,
    linkToSleep: true,
  });

  // 4. Deep Sleep (SWS)
  addPair(fullNights, (r) => r.deepSleepDuration, {
    metricKey: 'deep_sleep_duration',
    label: 'Deep Sleep (SWS)',
    category: 'oura_sleep',
    higherIsBest: true,
    formatValue: (v) => formatDur(v),
    buildContext: (r) => {
      const pct =
        r.totalSleepDuration && r.deepSleepDuration
          ? Math.round((r.deepSleepDuration / r.totalSleepDuration) * 100)
          : null;
      return `${pct !== null ? `${pct}% of sleep · ` : ''}Total ${r.totalSleepDuration ? formatDur(r.totalSleepDuration) : '—'}`;
    },
    linkToSleep: true,
  });

  // 5. REM Sleep
  addPair(fullNights, (r) => r.remSleepDuration, {
    metricKey: 'rem_sleep_duration',
    label: 'REM Sleep',
    category: 'oura_sleep',
    higherIsBest: true,
    formatValue: (v) => formatDur(v),
    buildContext: (r) => {
      const pct =
        r.totalSleepDuration && r.remSleepDuration
          ? Math.round((r.remSleepDuration / r.totalSleepDuration) * 100)
          : null;
      return `${pct !== null ? `${pct}% of sleep · ` : ''}Total ${r.totalSleepDuration ? formatDur(r.totalSleepDuration) : '—'}`;
    },
    linkToSleep: true,
  });

  // 6. Sleep Efficiency
  addPair(fullNights, (r) => r.efficiency, {
    metricKey: 'sleep_efficiency',
    label: 'Sleep Efficiency',
    category: 'oura_sleep',
    higherIsBest: true,
    formatValue: (v) => `${Math.round(v)}%`,
    buildContext: (r) =>
      `Total ${r.totalSleepDuration ? formatDur(r.totalSleepDuration) : '—'} · Nadir HR ${r.lowestHeartRate ?? '—'} bpm`,
    linkToSleep: true,
  });

  // 7. Nocturnal HRV
  addPair(
    fullNights.filter((r) => r.averageHrv !== null && r.averageHrv > 0),
    (r) => r.averageHrv,
    {
      metricKey: 'nocturnal_hrv',
      label: 'Nocturnal HRV (RMSSD)',
      category: 'oura_autonomic',
      higherIsBest: true,
      formatValue: (v) => `${Math.round(v)} ms`,
      buildContext: (r) =>
        `Nadir HR ${r.lowestHeartRate ?? '—'} bpm · Sleep ${r.totalSleepDuration ? formatDur(r.totalSleepDuration) : '—'}`,
      linkToSleep: true,
    },
  );

  // 8. Lowest Nadir HR (lower is better recovery)
  addPair(
    fullNights.filter((r) => r.lowestHeartRate !== null && r.lowestHeartRate > 0),
    (r) => r.lowestHeartRate,
    {
      metricKey: 'nadir_heart_rate',
      label: 'Nocturnal Nadir HR',
      category: 'oura_autonomic',
      higherIsBest: false,
      formatValue: (v) => `${Math.round(v)} bpm`,
      buildContext: (r) =>
        `Avg HR ${r.averageHeartRate ? r.averageHeartRate.toFixed(1) : '—'} bpm · HRV ${r.averageHrv ?? '—'} ms`,
      linkToSleep: true,
    },
  );

  // 9. Daily Steps
  addPair(
    activityRows.filter((r) => r.steps !== null && r.steps > 0),
    (r) => r.steps,
    {
      metricKey: 'daily_steps',
      label: 'Daily Steps',
      category: 'activity_screen',
      higherIsBest: true,
      formatValue: (v) => `${intFormatter.format(Math.round(v))} steps`,
      buildContext: (r) =>
        `Active ${r.activeCalories != null ? `${intFormatter.format(r.activeCalories)} kcal` : '—'} · Score ${r.score ?? '—'}`,
    },
  );

  // 10. Active Calories
  addPair(
    activityRows.filter((r) => r.activeCalories !== null && r.activeCalories > 0),
    (r) => r.activeCalories,
    {
      metricKey: 'active_calories',
      label: 'Active Calories',
      category: 'activity_screen',
      higherIsBest: true,
      formatValue: (v) => `${intFormatter.format(Math.round(v))} kcal`,
      buildContext: (r) =>
        `${r.steps != null ? `${intFormatter.format(r.steps)} steps` : '—'} · Activity ${r.score ?? '—'} pts`,
    },
  );

  // 11. Daily Screen Time (lower is better)
  addPair(
    screenRows.filter((r) => (r.wallClockS || r.combinedS) > 0),
    (r) => r.wallClockS || r.combinedS,
    {
      metricKey: 'daily_screen_time',
      label: 'Daily Screen Time',
      category: 'activity_screen',
      higherIsBest: false,
      formatValue: (v) => formatDur(v),
      buildContext: (r) => `Mac ${formatDur(r.macS)} · iPhone ${formatDur(r.iphoneS)}`,
    },
  );

  // 12. Deep Work Screen Time
  addPair(screenRows, (r) => r.deepWorkS, {
    metricKey: 'screen_deep_work',
    label: 'Screen Deep Work',
    category: 'activity_screen',
    higherIsBest: true,
    formatValue: (v) => formatDur(v),
    buildContext: (r) =>
      `Mac ${formatDur(r.macS)} · Wall-clock ${formatDur(r.wallClockS || r.combinedS)}`,
  });

  // 13. Daily Spending (lower is better)
  const spendRows = (spendDailyRes.rows as Array<{ day: string; total_gbp: number; tx_count: number }>).map(
    (r) => ({
      day: r.day,
      totalGbp: Number(r.total_gbp) || 0,
      txCount: Number(r.tx_count) || 0,
    }),
  );
  addPair(
    spendRows.filter((r) => r.totalGbp > 0),
    (r) => r.totalGbp,
    {
      metricKey: 'daily_spend_gbp',
      label: 'Daily Spend (Active Days)',
      category: 'habits_finance',
      higherIsBest: false,
      formatValue: (v) => formatGbp(v),
      buildContext: (r) => `${r.txCount} ${r.txCount === 1 ? 'transaction' : 'transactions'}`,
    },
  );

  // 14. Daily Logged Caffeine (lower is better, >= 3 days)
  const cafRows = (caffeineDailyRes.rows as Array<{ day: string; total_mg: number; dose_count: number }>).map(
    (r) => ({
      day: r.day,
      totalMg: Number(r.total_mg) || 0,
      doseCount: Number(r.dose_count) || 0,
    }),
  );
  addPair(
    cafRows.filter((r) => r.totalMg > 0),
    (r) => r.totalMg,
    {
      metricKey: 'daily_caffeine_mg',
      label: 'Daily Logged Caffeine',
      category: 'habits_finance',
      higherIsBest: false,
      formatValue: (v) => `${Math.round(v)} mg`,
      buildContext: (r) => `${r.doseCount} ${r.doseCount === 1 ? 'dose' : 'doses'} logged`,
    },
  );

  return {
    generatedAt: new Date().toISOString(),
    fullNightRule: FULL_NIGHT_RULE,
    best: pairs.map((p) => p.best),
    worst: pairs.map((p) => p.worst),
    pairs,
  };
}
