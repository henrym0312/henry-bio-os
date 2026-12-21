import { desc, eq, gte, sql } from 'drizzle-orm';
import { after } from 'next/server';
import { getDb } from '@/db';
import {
  dailyTaskMetrics,
  deviceBatteryState,
  externalWidgetCache,
  financeBalances,
  lifeCalendarDaily,
  lifeCaffeineLogs,
  lifeMediaDaily,
  lifeSpendingTx,
  lifeSupplementAdherence,
  medLogs,
  ouraDailyActivity,
  ouraDailyReadiness,
  ouraDailySleep,
  ouraDailyStress,
  ouraRingBatteryLevel,
  ouraSleep,
  ouraSleepTime,
  remindersLiveSnapshot,
  stDailySummary,
  vitaminStock,
} from '@/db/schema';
import { getSleepAndAlertsOverview } from '@/lib/analytics/alerts';
import { computeCaffeineAt } from '@/lib/analytics/caffeine-pk';
import { computeSerumConcentrationAt } from '@/lib/analytics/pk';
import {
  type FuelQueryResult,
  type FuelStationItem,
  type GoldSpotCache,
  queryFuelStations,
  syncFuelFinder,
  syncGoldPriceAndHistory,
  syncOuraRingBatteryToFleet,
  syncWeatherAndDaily,
  type WeatherForecastCache,
} from '@/lib/hub/external-sync';
import { getLondonWallTimeOnDay, toLondonDay } from '@/lib/life/helpers';

export interface NormalizedReminderItem {
  id?: string;
  title: string;
  dueDate?: string | null;
  hasTime?: boolean;
  priority?: number;
  flagged?: boolean;
  list: string;
  notes?: string;
}

export interface CalendarEventSnapshotItem {
  id?: string;
  summary: string;
  start: string;
  end: string;
  location?: string;
  calendar?: string;
  isFullDay?: boolean;
}

export interface EmailBriefSnapshot {
  generated_at?: string;
  headline?: string;
  total_unread?: number;
  urgent?: Array<{
    account?: string;
    sender?: string;
    subject?: string;
    summary?: string;
    action?: string;
    deadline?: string;
    mail_link?: string;
  }>;
  worth_knowing?: Array<{
    account?: string;
    sender?: string;
    subject?: string;
    summary?: string;
    mail_link?: string;
  }>;
  low_priority_count?: number;
  low_priority_note?: string;
}

export interface HubSnapshot {
  generatedAt: string;
  londonDay: string;
  londonTime: string;
  oura: {
    readiness: number | null;
    sleep: number | null;
    activityScore: number | null;
    steps: number | null;
    stress: string;
    stressDay: string | null;
    stressTodayMins: number | null;
    stressHighMins: number | null;
    recoveryHighMins: number | null;
    weeklyStress: {
      weekStart: string;
      weekEnd: string;
      daysElapsed: number;
      thisWeekMins: number;
      thisWeekDaysWithData: number;
      lastWeekPaceStart: string;
      lastWeekPaceEnd: string;
      lastWeekPaceMins: number;
      lastWeekPaceDaysWithData: number;
      deltaMins: number | null;
      dailySeries: Array<{
        day: string;
        weekdayIndex: number;
        label: string;
        mins: number | null;
      }>;
      lastWeekSeries: Array<{
        day: string;
        weekdayIndex: number;
        label: string;
        mins: number | null;
      }>;
    };
    weeklySleep: {
      weekStart: string;
      avgHours: number | null;
      avgMins: number | null;
      nightsCount: number;
      lastWeekAvgHours: number | null;
    };
    optimalBedtimeWindow: {
      startHm: string;
      endHm: string;
      recommendation: string | null;
      day: string;
    } | null;
    battery: number | null;
    batteryCharging: boolean;
    sleepHours: number | null;
    hrvAvg: number | null;
    lowestHr: number | null;
    history: Array<{
      day: string;
      label: string;
      sleep: number;
      readiness: number;
      hours: number;
      formattedTime: string;
    }>;
  };
  batteries: Record<
    string,
    {
      label: string;
      percent: number | null;
      charging: boolean;
      powerSource?: string | null;
      extra?: Record<string, unknown> | null;
      updatedAt: string;
    }
  >;
  meds: {
    date: string;
    taken: Record<string, string[]>;
    currentSerumNgMl: number;
    bedtimeProjectedNgMl: number;
    totalDailyMg: number;
  };
  cutoffs: {
    targetBedtime: string;
    screenOffTime: string;
    lastSafeCaffeine: string;
    lastSafeAmfexa: string;
    currentCaffeineMg: number;
    bedtimeCaffeineMg: number;
    bedtimeSerumNgMl: number;
  };
  caffeine: {
    todayCount: number;
    todayTotalMg: number;
    logsToday: Array<{
      id: string;
      takenAt: string;
      mg: number;
      source: string;
      notes: string | null;
    }>;
  };
  awake: {
    likelyAwake: boolean;
    wakeAt: string | null;
    signals: {
      ouraWakeToday: boolean;
      medsLoggedToday: boolean;
      amPillsToday: boolean;
      screenTimeToday: boolean;
    };
  };
  vitamins: {
    amTaken: boolean;
    pmTaken: boolean;
    stock: Array<{
      name: string;
      perDay: number;
      count: number;
      daysRemaining: number;
      color: string;
      reminderSent: boolean;
    }>;
  };
  reminders: {
    items: NormalizedReminderItem[];
    totalIncomplete: number;
    dueTodayCount: number;
    overdueCount: number;
    flaggedCount: number;
    velocityToday: {
      start: number;
      added: number;
      completed: number;
      moved: number;
      remaining: number;
    } | null;
    updatedAt: string | null;
  };
  calendar: {
    events: CalendarEventSnapshotItem[];
    todayCount: number;
    scheduledMinsToday: number;
    updatedAt: string | null;
  };
  weather: WeatherForecastCache | null;
  emailBrief: EmailBriefSnapshot | null;
  nowPlaying: {
    title?: string;
    artist?: string;
    album?: string;
    source?: string;
    isPlaying?: boolean;
    updatedAt?: string;
  } | null;
  mediaToday: {
    audioPlaybackMins: number;
    musicMins: number;
    tvActiveMins: number;
  } | null;
  screentime: {
    maxDay: string | null;
    macSec: number;
    iphoneSec: number;
    combinedSec: number;
    deepWorkSec: number;
    lateNightSec: number;
  } | null;
  finance: {
    savings: {
      rawBalance: number;
      displayValue: string;
      accounts: Array<{ name: string; balance: string }>;
      monthlyInterest?: string | null;
      targetDate: string;
      daysToTarget: number;
      dailyRunwayGbp: number;
      updatedAt: string | null;
    };
    humberBridge: {
      balanceGbp: number;
      displayValue: string;
      updatedAt: string | null;
    };
    spending: {
      todayGbp: number;
      rolling7dGbp: number;
      monthTotalGbp: number;
      zableMonthGbp: number;
      zableCycleStart: string;
      zableCycleCount: number;
      zableCapGbp: number;
      recentZable: Array<{ day: string; amountGbp: number; merchant: string }>;
    };
    gold: GoldSpotCache | null;
    fuel?: {
      updatedAt: string | null;
      stationCount: number;
      nearby?: FuelQueryResult[];
    };
  };
  alerts: Array<{
    id: string;
    title: string;
    detail: string;
    severity: string;
  }>;
}

function formatHoursMinutes(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return `${h}h ${m}m`;
}

function getZableCycleStartDay(todayStr: string, paymentDay = 24): string {
  const [yearStr, monthStr, dayStr] = todayStr.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  if (day >= paymentDay) {
    return `${year}-${pad2(month)}-${pad2(paymentDay)}`;
  }
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  return `${prevYear}-${pad2(prevMonth)}-${pad2(paymentDay)}`;
}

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

function addDaysIso(dayStr: string, deltaDays: number): string {
  const [y, m, d] = dayStr.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function getIsoWeekdayIndex(dayStr: string): number {
  const [y, m, d] = dayStr.split('-').map((n) => Number.parseInt(n, 10));
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
  return (dow + 6) % 7; // 0=Mon..6=Sun
}

function offsetSecondsToHm(offsetSec: number): string {
  const totalMins = Math.round(offsetSec / 60);
  const wrapped = ((totalMins % 1440) + 1440) % 1440;
  return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`;
}

export async function getHubSnapshot(options?: {
  fuelLat?: number;
  fuelLon?: number;
  fuelRadius?: number;
}): Promise<HubSnapshot> {
  const db = getDb();
  const now = new Date();
  const todayStr = toLondonDay(now);
  const sevenDaysAgoStr = toLondonDay(new Date(now.getTime() - 7 * 86_400_000));
  const sixDaysAgoStr = toLondonDay(new Date(now.getTime() - 6 * 86_400_000));
  const todayDow = getIsoWeekdayIndex(todayStr); // 0=Mon..6=Sun
  const thisWeekMonStr = addDaysIso(todayStr, -todayDow);
  const lastWeekMonStr = addDaysIso(thisWeekMonStr, -7);
  const lastWeekSameDayStr = addDaysIso(todayStr, -7);
  const weekQueryStartStr = lastWeekMonStr < sevenDaysAgoStr ? lastWeekMonStr : sevenDaysAgoStr;
  const threeDaysAgo = new Date(now.getTime() - 72 * 3_600_000);
  const thirtySixHoursAgo = new Date(now.getTime() - 36 * 3_600_000);
  const monthPrefix = todayStr.slice(0, 7);
  const monthStartStr = `${monthPrefix}-01`;
  const zableCycleStartStr = getZableCycleStartDay(todayStr, 24);
  const spendQueryStartStr = [zableCycleStartStr, monthStartStr, sixDaysAgoStr].sort()[0];

  const londonTime = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);

  const [
    readinessRows,
    dailySleepRows,
    sleepPeriodRows,
    sleepTimeRows,
    activityRows,
    stressRows,
    ringBatRows,
    batteryRows,
    recentMedRows,
    caffeineRows,
    suppRows,
    vitRows,
    remSnapshotRows,
    taskMetricRows,
    calDailyRows,
    cacheRows,
    mediaRows,
    stRows,
    finRows,
    monthSpendRows,
    alertOverview,
  ] = await Promise.all([
    db
      .select()
      .from(ouraDailyReadiness)
      .where(gte(ouraDailyReadiness.day, sevenDaysAgoStr))
      .orderBy(desc(ouraDailyReadiness.day)),
    db
      .select()
      .from(ouraDailySleep)
      .where(gte(ouraDailySleep.day, sevenDaysAgoStr))
      .orderBy(desc(ouraDailySleep.day)),
    db
      .select()
      .from(ouraSleep)
      .where(gte(ouraSleep.day, weekQueryStartStr))
      .orderBy(desc(ouraSleep.day)),
    db
      .select()
      .from(ouraSleepTime)
      .orderBy(desc(ouraSleepTime.day))
      .limit(1),
    db
      .select()
      .from(ouraDailyActivity)
      .where(gte(ouraDailyActivity.day, sevenDaysAgoStr))
      .orderBy(desc(ouraDailyActivity.day)),
    db
      .select()
      .from(ouraDailyStress)
      .where(gte(ouraDailyStress.day, weekQueryStartStr))
      .orderBy(desc(ouraDailyStress.day)),
    db
      .select()
      .from(ouraRingBatteryLevel)
      .orderBy(desc(ouraRingBatteryLevel.timestampUnix))
      .limit(1),
    db.select().from(deviceBatteryState),
    db.select().from(medLogs).where(gte(medLogs.takenAt, threeDaysAgo)).orderBy(medLogs.takenAt),
    db
      .select()
      .from(lifeCaffeineLogs)
      .where(gte(lifeCaffeineLogs.takenAt, thirtySixHoursAgo))
      .orderBy(lifeCaffeineLogs.takenAt),
    db
      .select()
      .from(lifeSupplementAdherence)
      .where(eq(lifeSupplementAdherence.day, todayStr))
      .limit(1),
    db.select().from(vitaminStock).orderBy(vitaminStock.name),
    db.select().from(remindersLiveSnapshot).where(eq(remindersLiveSnapshot.id, 'active')).limit(1),
    db.select().from(dailyTaskMetrics).where(eq(dailyTaskMetrics.day, todayStr)).limit(1),
    db.select().from(lifeCalendarDaily).where(eq(lifeCalendarDaily.day, todayStr)).limit(1),
    db.select().from(externalWidgetCache),
    db.select().from(lifeMediaDaily).where(eq(lifeMediaDaily.day, todayStr)).limit(1),
    db.select().from(stDailySummary).orderBy(desc(stDailySummary.day)).limit(1),
    db.select().from(financeBalances),
    db
      .select()
      .from(lifeSpendingTx)
      .where(gte(lifeSpendingTx.day, spendQueryStartStr))
      .orderBy(desc(lifeSpendingTx.occurredAt)),
    getSleepAndAlertsOverview().catch(() => ({
      alerts: [],
      sleepPlan: {
        wakeTime: '07:30',
        minimumOkayMin: 420,
        recommendedSleepMin: 480,
        recommendedSleepFormatted: '8h 00m',
        targetBedtime: '23:15',
        reminderTime: '20:15',
        reasons: [],
      },
    })),
  ]);

  // Trigger non-blocking background refresh via Next.js after() if external caches are missing or stale
  const cacheMap = new Map(cacheRows.map((r) => [r.cacheKey, r]));
  let weatherCache =
    (cacheMap.get('weather_forecast')?.payloadJson as unknown as WeatherForecastCache | undefined) ??
    null;
  let goldCache =
    (cacheMap.get('gold_spot_30d')?.payloadJson as unknown as GoldSpotCache | undefined) ?? null;
  const fuelEntry = cacheMap.get('fuel_dataset');

  const weatherAgeMs = cacheMap.get('weather_forecast')
    ? now.getTime() - cacheMap.get('weather_forecast')!.updatedAt.getTime()
    : Number.POSITIVE_INFINITY;
  const goldAgeMs =
    goldCache && typeof goldCache.goldPerGram === 'number' && cacheMap.get('gold_spot_30d')
      ? now.getTime() - cacheMap.get('gold_spot_30d')!.updatedAt.getTime()
      : Number.POSITIVE_INFINITY;
  const fuelAgeMs = fuelEntry
    ? now.getTime() - fuelEntry.updatedAt.getTime()
    : Number.POSITIVE_INFINITY;

  // If completely cold on first call, fetch weather & gold inline quickly; otherwise refresh asynchronously
  if (!weatherCache) {
    weatherCache = await syncWeatherAndDaily().catch(() => null);
  } else if (weatherAgeMs > 20 * 60_000) {
    try {
      after(async () => {
        await syncWeatherAndDaily().catch(() => undefined);
      });
    } catch {
      // outside Next request context (e.g. CLI test)
    }
  }

  if (!goldCache || typeof goldCache.goldPerGram !== 'number') {
    goldCache = await syncGoldPriceAndHistory().catch(() => goldCache);
  } else if (goldAgeMs > 20 * 60_000) {
    try {
      after(async () => {
        await syncGoldPriceAndHistory().catch(() => undefined);
      });
    } catch {
      // ignore outside request context
    }
  }

  if (fuelAgeMs > 12 * 3_600_000 && process.env.FUEL_CLIENT_ID) {
    try {
      after(async () => {
        await syncFuelFinder().catch(() => undefined);
      });
    } catch {
      // ignore
    }
  }

  // Oura summary + 7-day history
  const latestReadiness = readinessRows[0]?.score ?? null;
  const latestSleepScore = dailySleepRows[0]?.score ?? null;
  const latestActivityScore = activityRows[0]?.score ?? null;
  const latestSteps = activityRows[0]?.steps ?? null;
  const latestStressRow = stressRows[0];
  const stressByDay = new Map<string, (typeof stressRows)[number]>();
  for (const row of stressRows) {
    if (!stressByDay.has(row.day)) {
      stressByDay.set(row.day, row);
    }
  }
  const todayStressRow = stressByDay.get(todayStr) ?? null;
  const stressTodayMins =
    todayStressRow?.stressHigh != null ? Math.round(todayStressRow.stressHigh / 60) : null;
  const stressHighMins =
    latestStressRow?.stressHigh != null ? Math.round(latestStressRow.stressHigh / 60) : null;
  const recoveryHighMins =
    latestStressRow?.recoveryHigh != null ? Math.round(latestStressRow.recoveryHigh / 60) : null;
  const stressLabel =
    latestStressRow?.daySummary ??
    (stressHighMins !== null ? `${stressHighMins}m high` : '--');

  let thisWeekStressMins = 0;
  let thisWeekStressDays = 0;
  let lastWeekPaceStressMins = 0;
  let lastWeekPaceStressDays = 0;
  for (const [day, row] of stressByDay.entries()) {
    if (row.stressHigh == null) continue;
    const mins = Math.round(row.stressHigh / 60);
    if (day >= thisWeekMonStr && day <= todayStr) {
      thisWeekStressMins += mins;
      thisWeekStressDays += 1;
    } else if (day >= lastWeekMonStr && day <= lastWeekSameDayStr) {
      lastWeekPaceStressMins += mins;
      lastWeekPaceStressDays += 1;
    }
  }
  const weekdayInitials = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const dailySeries: HubSnapshot['oura']['weeklyStress']['dailySeries'] = [];
  const lastWeekSeries: HubSnapshot['oura']['weeklyStress']['lastWeekSeries'] = [];
  for (let i = 0; i < 7; i++) {
    const thisDay = addDaysIso(thisWeekMonStr, i);
    const prevDay = addDaysIso(lastWeekMonStr, i);
    const thisRow = thisDay <= todayStr ? stressByDay.get(thisDay) : undefined;
    const prevRow = stressByDay.get(prevDay);
    dailySeries.push({
      day: thisDay,
      weekdayIndex: i,
      label: weekdayInitials[i],
      mins: thisRow?.stressHigh != null ? Math.round(thisRow.stressHigh / 60) : null,
    });
    lastWeekSeries.push({
      day: prevDay,
      weekdayIndex: i,
      label: weekdayInitials[i],
      mins: prevRow?.stressHigh != null ? Math.round(prevRow.stressHigh / 60) : null,
    });
  }

  const weeklyStress = {
    weekStart: thisWeekMonStr,
    weekEnd: todayStr,
    daysElapsed: todayDow + 1,
    thisWeekMins: thisWeekStressMins,
    thisWeekDaysWithData: thisWeekStressDays,
    lastWeekPaceStart: lastWeekMonStr,
    lastWeekPaceEnd: lastWeekSameDayStr,
    lastWeekPaceMins: lastWeekPaceStressMins,
    lastWeekPaceDaysWithData: lastWeekPaceStressDays,
    deltaMins:
      lastWeekPaceStressDays > 0 ? thisWeekStressMins - lastWeekPaceStressMins : null,
    dailySeries,
    lastWeekSeries,
  };

  const primarySleeps = sleepPeriodRows.filter((s) => s.type === 'long_sleep' || s.period === 0);
  const latestSleepPeriod = primarySleeps[0] ?? sleepPeriodRows[0];
  const sleepHours =
    latestSleepPeriod?.totalSleepDuration != null
      ? Math.round((latestSleepPeriod.totalSleepDuration / 3600) * 10) / 10
      : null;

  // Weekly sleep average (Monday through today, primary sleep per day)
  const primarySleepDurByDay = new Map<string, number>();
  for (const sp of primarySleeps) {
    if (sp.totalSleepDuration == null || sp.totalSleepDuration <= 0) continue;
    const prev = primarySleepDurByDay.get(sp.day) ?? 0;
    if (sp.totalSleepDuration > prev) {
      primarySleepDurByDay.set(sp.day, sp.totalSleepDuration);
    }
  }
  const thisWeekSleepSecs: number[] = [];
  const lastWeekSleepSecs: number[] = [];
  for (const [day, durSec] of primarySleepDurByDay.entries()) {
    if (day >= thisWeekMonStr && day <= todayStr) {
      thisWeekSleepSecs.push(durSec);
    } else if (day >= lastWeekMonStr && day <= lastWeekSameDayStr) {
      lastWeekSleepSecs.push(durSec);
    }
  }
  const thisWeekAvgSleepSec =
    thisWeekSleepSecs.length > 0
      ? thisWeekSleepSecs.reduce((sum, s) => sum + s, 0) / thisWeekSleepSecs.length
      : null;
  const lastWeekAvgSleepSec =
    lastWeekSleepSecs.length > 0
      ? lastWeekSleepSecs.reduce((sum, s) => sum + s, 0) / lastWeekSleepSecs.length
      : null;
  const weeklySleep = {
    weekStart: thisWeekMonStr,
    avgHours:
      thisWeekAvgSleepSec != null ? Math.round((thisWeekAvgSleepSec / 3600) * 10) / 10 : null,
    avgMins: thisWeekAvgSleepSec != null ? Math.round(thisWeekAvgSleepSec / 60) : null,
    nightsCount: thisWeekSleepSecs.length,
    lastWeekAvgHours:
      lastWeekAvgSleepSec != null ? Math.round((lastWeekAvgSleepSec / 3600) * 10) / 10 : null,
  };

  const latestSleepTime = sleepTimeRows[0] ?? null;
  const optimalBedtimeWindow =
    latestSleepTime?.optimalBedtime &&
    typeof latestSleepTime.optimalBedtime.start_offset === 'number' &&
    typeof latestSleepTime.optimalBedtime.end_offset === 'number'
      ? {
          startHm: offsetSecondsToHm(latestSleepTime.optimalBedtime.start_offset),
          endHm: offsetSecondsToHm(latestSleepTime.optimalBedtime.end_offset),
          recommendation: latestSleepTime.recommendation ?? null,
          day: latestSleepTime.day,
        }
      : null;

  const historyDays = Array.from(
    new Set([
      ...readinessRows.map((r) => r.day),
      ...dailySleepRows.map((s) => s.day),
    ]),
  )
    .sort()
    .slice(-7);

  const ouraHistory = historyDays.map((d) => {
    const rScore = readinessRows.find((r) => r.day === d)?.score ?? 0;
    const sScore = dailySleepRows.find((s) => s.day === d)?.score ?? 0;
    const sp =
      primarySleeps.find((p) => p.day === d) ?? sleepPeriodRows.find((p) => p.day === d);
    const durSec = sp?.totalSleepDuration ?? 0;
    const weekday = new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', {
      weekday: 'short',
    });
    return {
      day: d,
      label: weekday,
      sleep: sScore,
      readiness: rScore,
      hours: Math.round((durSec / 3600) * 10) / 10,
      formattedTime: durSec > 0 ? formatHoursMinutes(durSec) : '--',
    };
  });

  const ringBat = ringBatRows[0] ?? null;
  if (ringBat && !batteryRows.some((b) => b.deviceKey === 'oura')) {
    syncOuraRingBatteryToFleet().catch(() => undefined);
  }

  // Batteries map
  const batteries: HubSnapshot['batteries'] = {};
  for (const b of batteryRows) {
    batteries[b.deviceKey] = {
      label: b.label,
      percent: b.percent,
      charging: Boolean(b.isCharging),
      powerSource: b.powerSource,
      extra: b.extraJson,
      updatedAt: b.updatedAt.toISOString(),
    };
  }
  if (ringBat) {
    batteries.oura = {
      label: 'Oura Ring',
      percent: ringBat.level,
      charging: Boolean(ringBat.charging || ringBat.inCharger),
      powerSource: ringBat.inCharger ? 'Charger' : 'Battery',
      updatedAt: ringBat.timestamp || ringBat.updatedAt.toISOString(),
    };
  }

  // Medications + live Bateman PK serum concentration
  const takenByDose: Record<string, string[]> = {};
  let totalDailyMg = 0;
  for (const m of recentMedRows) {
    if (!takenByDose[m.doseId]) takenByDose[m.doseId] = [];
    takenByDose[m.doseId].push(m.takenAt.toISOString());
    if (m.day === todayStr) {
      totalDailyMg += m.mg;
    }
  }
  const pkInputs = recentMedRows.map((m) => ({
    doseId: m.doseId,
    drugType: m.drugType,
    mg: m.mg,
    takenAt: m.takenAt,
  }));
  const targetBedtime = alertOverview.sleepPlan?.targetBedtime ?? '23:15';
  const [tbH, tbM] = targetBedtime.split(':').map((n) => Number.parseInt(n, 10));
  const resolvedTbH = Number.isFinite(tbH) ? tbH : 23;
  const resolvedTbM = Number.isFinite(tbM) ? tbM : 15;
  let targetBedtimeDate = getLondonWallTimeOnDay(now, resolvedTbH, resolvedTbM);
  if (resolvedTbH < 6) {
    targetBedtimeDate = new Date(targetBedtimeDate.getTime() + 86_400_000);
  }

  const currentSerumNgMl = computeSerumConcentrationAt(now, pkInputs);
  const bedtimeProjectedNgMl = computeSerumConcentrationAt(targetBedtimeDate, pkInputs);

  const caffeineInputs = caffeineRows.map((c) => ({
    mg: c.mg,
    takenAt: c.takenAt,
  }));
  const currentCaffeineMg = computeCaffeineAt(caffeineInputs, now);
  const bedtimeCaffeineMg = computeCaffeineAt(caffeineInputs, targetBedtimeDate);
  const lastSafeCaffeine = subtractMinutesHm(targetBedtime, 8 * 60);
  const lastSafeAmfexa = subtractMinutesHm(targetBedtime, 6 * 60);
  const screenOffTime = subtractMinutesHm(targetBedtime, 30);

  // Vitamins
  const suppToday = suppRows[0];
  const vitamins = {
    amTaken: Boolean(suppToday?.amTaken),
    pmTaken: Boolean(suppToday?.pmTaken),
    stock: vitRows.map((v) => ({
      name: v.name,
      perDay: v.perDay,
      count: v.count,
      daysRemaining: v.perDay > 0 ? Math.floor(v.count / v.perDay) : v.count,
      color: v.color,
      reminderSent: v.reminderSent,
    })),
  };

  // Reminders
  const remSnap = remSnapshotRows[0];
  const remItems = (remSnap?.itemsJson as unknown as NormalizedReminderItem[] | undefined) ?? [];
  let dueTodayCount = 0;
  let overdueCount = 0;
  let flaggedCount = 0;
  const endOfTodayMs = new Date(`${todayStr}T23:59:59Z`).getTime();
  const startOfTodayMs = new Date(`${todayStr}T00:00:00Z`).getTime();
  for (const item of remItems) {
    if (item.flagged) flaggedCount++;
    if (item.dueDate) {
      const ms = Date.parse(item.dueDate);
      if (!Number.isNaN(ms)) {
        if (ms < startOfTodayMs) overdueCount++;
        else if (ms <= endOfTodayMs) dueTodayCount++;
      }
    }
  }
  const tm = taskMetricRows[0];

  // Calendar events
  const calCache = cacheMap.get('calendar_events');
  const rawEvents =
    (calCache?.payloadJson as { events?: CalendarEventSnapshotItem[] } | undefined)?.events ?? [];
  const todayEvents = rawEvents.filter((e) => e.start?.slice(0, 10) === todayStr);

  // Email brief & Now Playing
  const emailBrief =
    (cacheMap.get('email_brief_latest')?.payloadJson as unknown as EmailBriefSnapshot | undefined) ??
    null;
  const nowPlaying =
    (cacheMap.get('now_playing')?.payloadJson as HubSnapshot['nowPlaying'] | undefined) ?? null;

  // Finance
  const savRow = finRows.find((f) => f.accountKey === 'savings_summary');
  const savJson = (savRow?.payloadJson ?? {}) as {
    displayValue?: string;
    accounts?: Array<{ name: string; balance: string }>;
    monthlyInterest?: string;
  };
  const savingsTargetDate = '2027-04-30';
  const todayUtcMs = Date.parse(`${todayStr}T00:00:00Z`);
  const targetUtcMs = Date.parse(`${savingsTargetDate}T00:00:00Z`);
  const daysToTarget = Math.max(1, Math.round((targetUtcMs - todayUtcMs) / 86_400_000));
  const rawSavingsBalance = savRow?.balanceGbp ?? 0;
  const dailyRunwayGbp = Math.round((rawSavingsBalance / daysToTarget) * 100) / 100;

  const humRow = finRows.find((f) => f.accountKey === 'humber_bridge');
  const humJson = (humRow?.payloadJson ?? {}) as { balance?: string };

  let todaySpendGbp = 0;
  let rolling7dGbp = 0;
  let monthTotalGbp = 0;
  let zableMonthGbp = 0;
  let zableCycleCount = 0;
  const recentZable: Array<{ day: string; amountGbp: number; merchant: string }> = [];

  for (const tx of monthSpendRows) {
    if (tx.day >= monthStartStr) monthTotalGbp += tx.amountGbp;
    if (tx.day >= sixDaysAgoStr && tx.day <= todayStr) rolling7dGbp += tx.amountGbp;
    if (tx.day === todayStr) todaySpendGbp += tx.amountGbp;
    if (tx.source === 'zable' && tx.day >= zableCycleStartStr) {
      zableMonthGbp += tx.amountGbp;
      zableCycleCount += 1;
      if (recentZable.length < 10) {
        recentZable.push({ day: tx.day, amountGbp: tx.amountGbp, merchant: tx.merchant });
      }
    }
  }

  const fuelPayload = fuelEntry?.payloadJson as
    | { updatedAt?: string; stations?: FuelStationItem[] }
    | undefined;
  const fuelStations = fuelPayload?.stations ?? [];
  const nearbyFuel =
    options?.fuelLat !== undefined && options?.fuelLon !== undefined && fuelStations.length > 0
      ? queryFuelStations(fuelStations, options.fuelLat, options.fuelLon, options.fuelRadius ?? 5.5)
      : undefined;

  const stLatest = stRows[0];
  const todayCaffeineRows = caffeineRows.filter((c) => c.day === todayStr);
  const todayCaffeineTotalMg = todayCaffeineRows.reduce((sum, c) => sum + c.mg, 0);

  const todaySleepRow =
    primarySleeps.find((s) => s.day === todayStr) ??
    sleepPeriodRows.find((s) => s.day === todayStr) ??
    null;
  const wakeAtIso = todaySleepRow?.bedtimeEnd ?? null;
  const wakeMs = wakeAtIso ? Date.parse(wakeAtIso) : Number.NaN;
  const ouraWakeToday = Boolean(wakeAtIso && Number.isFinite(wakeMs) && wakeMs <= now.getTime());
  const medsLoggedToday = totalDailyMg > 0;
  const amPillsToday = Boolean(suppToday?.amTaken);
  const screenTimeToday = Boolean(
    stLatest && stLatest.day === todayStr && stLatest.combinedS > 0,
  );
  const awake = {
    likelyAwake: ouraWakeToday || medsLoggedToday || amPillsToday || screenTimeToday,
    wakeAt: ouraWakeToday ? wakeAtIso : null,
    signals: {
      ouraWakeToday,
      medsLoggedToday,
      amPillsToday,
      screenTimeToday,
    },
  };

  return {
    generatedAt: now.toISOString(),
    londonDay: todayStr,
    londonTime,
    oura: {
      readiness: latestReadiness,
      sleep: latestSleepScore,
      activityScore: latestActivityScore,
      steps: latestSteps,
      stress: stressLabel,
      stressDay: latestStressRow?.day ?? null,
      stressTodayMins,
      stressHighMins,
      recoveryHighMins,
      weeklyStress,
      weeklySleep,
      optimalBedtimeWindow,
      battery: ringBat?.level ?? null,
      batteryCharging: Boolean(ringBat?.charging || ringBat?.inCharger),
      sleepHours,
      hrvAvg: latestSleepPeriod?.averageHrv ?? null,
      lowestHr: latestSleepPeriod?.lowestHeartRate ?? null,
      history: ouraHistory,
    },
    batteries,
    meds: {
      date: todayStr,
      taken: takenByDose,
      currentSerumNgMl,
      bedtimeProjectedNgMl,
      totalDailyMg,
    },
    cutoffs: {
      targetBedtime,
      screenOffTime,
      lastSafeCaffeine,
      lastSafeAmfexa,
      currentCaffeineMg,
      bedtimeCaffeineMg,
      bedtimeSerumNgMl: bedtimeProjectedNgMl,
    },
    caffeine: {
      todayCount: todayCaffeineRows.length,
      todayTotalMg: todayCaffeineTotalMg,
      logsToday: todayCaffeineRows.map((c) => ({
        id: c.id,
        takenAt: c.takenAt.toISOString(),
        mg: c.mg,
        source: c.source,
        notes: c.notes ?? null,
      })),
    },
    awake,
    vitamins,
    reminders: {
      items: remItems,
      totalIncomplete: remItems.length,
      dueTodayCount,
      overdueCount,
      flaggedCount,
      velocityToday: tm
        ? {
            start: tm.startCount,
            added: tm.addedCount,
            completed: tm.completedCount,
            moved: tm.movedCount,
            remaining: tm.remainingCount,
          }
        : null,
      updatedAt: remSnap ? remSnap.updatedAt.toISOString() : null,
    },
    calendar: {
      events: rawEvents,
      todayCount: calDailyRows[0]?.calendarEventCount ?? todayEvents.length,
      scheduledMinsToday: calDailyRows[0]?.calendarScheduledMins ?? 0,
      updatedAt: calCache ? calCache.updatedAt.toISOString() : null,
    },
    weather: weatherCache,
    emailBrief,
    nowPlaying,
    mediaToday: mediaRows[0]
      ? {
          audioPlaybackMins: mediaRows[0].audioPlaybackMins,
          musicMins: mediaRows[0].musicMins,
          tvActiveMins: mediaRows[0].tvActiveMins,
        }
      : null,
    screentime: stLatest
      ? {
          maxDay: stLatest.day,
          macSec: stLatest.macS,
          iphoneSec: stLatest.iphoneS,
          combinedSec: stLatest.combinedS,
          deepWorkSec: stLatest.deepWorkS,
          lateNightSec: stLatest.lateNightS,
        }
      : null,
    finance: {
      savings: {
        rawBalance: rawSavingsBalance,
        displayValue: savJson.displayValue ?? `£${rawSavingsBalance.toFixed(2)}`,
        accounts: savJson.accounts ?? [],
        monthlyInterest: savJson.monthlyInterest ?? null,
        targetDate: savingsTargetDate,
        daysToTarget,
        dailyRunwayGbp,
        updatedAt: savRow ? savRow.updatedAt.toISOString() : null,
      },
      humberBridge: {
        balanceGbp: humRow?.balanceGbp ?? 0,
        displayValue: humJson.balance ?? `£${(humRow?.balanceGbp ?? 0).toFixed(2)}`,
        updatedAt: humRow ? humRow.updatedAt.toISOString() : null,
      },
      spending: {
        todayGbp: Math.round(todaySpendGbp * 100) / 100,
        rolling7dGbp: Math.round(rolling7dGbp * 100) / 100,
        monthTotalGbp: Math.round(monthTotalGbp * 100) / 100,
        zableMonthGbp: Math.round(zableMonthGbp * 100) / 100,
        zableCycleStart: zableCycleStartStr,
        zableCycleCount,
        zableCapGbp: 200,
        recentZable,
      },
      gold: goldCache,
      fuel: {
        updatedAt: fuelPayload?.updatedAt ?? null,
        stationCount: fuelStations.length,
        ...(nearbyFuel ? { nearby: nearbyFuel } : {}),
      },
    },
    alerts: alertOverview.alerts.map((a) => ({
      id: a.id,
      title: a.title,
      detail: a.message,
      severity: a.severity,
    })),
  };
}
