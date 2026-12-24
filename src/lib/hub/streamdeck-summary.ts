import { asc, desc, eq, gte, inArray } from 'drizzle-orm';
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
  lifeSubjectiveDaily,
  lifeSupplementAdherence,
  medLogs,
  ouraDailyActivity,
  ouraDailyCardiovascularAge,
  ouraDailyReadiness,
  ouraDailyResilience,
  ouraDailySleep,
  ouraDailyStress,
  ouraRingBatteryLevel,
  ouraSleep,
  remindersLiveSnapshot,
  stDailySummary,
  syncLogs,
  systemErrorLog,
  vitaminStock,
} from '@/db/schema';
import { computeNightlySleepPlan } from '@/lib/analytics/alerts';
import { computeCaffeineAt } from '@/lib/analytics/caffeine-pk';
import { computeBedtimePkForNight, computeSerumConcentrationAt, type MedDoseInput } from '@/lib/analytics/pk';
import { computeAnomalyStatusFromMatrix, type DailyMetricRow } from '@/lib/analytics/stats';
import type { GoldSpotCache, WeatherForecastCache } from '@/lib/hub/external-sync';
import type {
  CalendarEventSnapshotItem,
  EmailBriefSnapshot,
  NormalizedReminderItem,
} from '@/lib/hub/snapshot';
import { getLondonParts, getLondonWallTimeOnDay, toLondonDay } from '@/lib/life/helpers';

export interface StreamDeckAlertItem {
  id: string;
  title: string;
  detail: string;
  severity: 'warning' | 'critical';
}

export interface StreamDeckDeviceBattery {
  key: string;
  label: string;
  percent: number | null;
  charging: boolean;
  updatedAt: string | null;
}

export interface StreamDeckSummary {
  schemaVersion: 1;
  generatedAt: string;
  londonDay: string;
  londonTime: string;
  oura: {
    readiness: number | null;
    readinessDay: string | null;
    readinessDelta7d: number | null;
    tempDevC: number | null;
    sleepScore: number | null;
    sleepDay: string | null;
    sleepSec: number | null;
    deepSec: number | null;
    remSec: number | null;
    efficiency: number | null;
    hrvAvg: number | null;
    lowestHr: number | null;
    resilience: string | null;
    stressDay: string | null;
    stressHighMins: number | null;
    recoveryHighMins: number | null;
    stressSummary: string | null;
    weeklyStress: {
      thisWeekMins: number;
      lastWeekPaceMins: number;
      deltaMins: number | null;
      dailyMins: Array<number | null>;
    };
    steps: number | null;
    activityScore: number | null;
    activeKcal: number | null;
    targetKcal: number | null;
    updatedAt: {
      readiness: string | null;
      sleep: string | null;
      stress: string | null;
      activity: string | null;
    };
  };
  anomalies: {
    strainAlert: boolean;
    adverseCount: number;
    breached: string[];
    alerts: StreamDeckAlertItem[];
    targetBedtime: string;
    recommendedSleep: string;
    screenOffTime: string;
  };
  pk: {
    currentSerumNgMl: number;
    bedtimeSerumNgMl: number;
    totalDailyMg: number;
    lastDoseLabel: string | null;
    lastDoseAt: string | null;
    lastSafeAmfexa: string;
    curve: number[];
    updatedAt: string | null;
  };
  caffeine: {
    currentMg: number;
    bedtimeMg: number;
    todayTotalMg: number;
    todayCount: number;
    lastSafeCaffeine: string;
    latestLogId: string | null;
    updatedAt: string | null;
  };
  tasks: {
    dueToday: number;
    overdue: number;
    flagged: number;
    totalIncomplete: number;
    completedToday: number | null;
    remainingToday: number | null;
    completionPct: number | null;
    eventsToday: number;
    scheduledMinsToday: number;
    nextEvent: {
      summary: string;
      startIso: string;
      startHm: string;
      inMins: number;
      calendar: string | null;
    } | null;
    remindersUpdatedAt: string | null;
    calendarUpdatedAt: string | null;
  };
  screen: {
    day: string | null;
    combinedSec: number;
    macSec: number;
    iphoneSec: number;
    deepWorkSec: number;
    lateNightSec: number;
    contextSwitches: number;
    microChecks: number;
    screenOffTime: string;
    updatedAt: string | null;
  };
  finance: {
    zableCycleGbp: number;
    zableCapGbp: number;
    daysToZableReset: number;
    todayGbp: number;
    rolling7dGbp: number;
    dailyRunwayGbp: number;
    daysToTarget: number;
    targetDate: string;
    humberBridgeGbp: number;
    goldValueGbp: number | null;
    goldPnlGbp: number | null;
    goldPnlPct: number | null;
    updatedAt: {
      savings: string | null;
      spending: string | null;
      gold: string | null;
    };
  };
  fleet: {
    ring: StreamDeckDeviceBattery;
    iphone: StreamDeckDeviceBattery;
    macbook: StreamDeckDeviceBattery;
    lowest: StreamDeckDeviceBattery | null;
    openErrors: number;
    criticalErrors: number;
    latestErrorSource: string | null;
    latestErrorAt: string | null;
    lastSyncAt: string | null;
    lastSyncType: string | null;
  };
  page2: {
    supplements: {
      amTaken: boolean;
      pmTaken: boolean;
      lowestStockName: string | null;
      lowestStockDays: number | null;
      updatedAt: string | null;
    };
    emailBrief: {
      totalUnread: number | null;
      urgentCount: number;
      headline: string | null;
      generatedAt: string | null;
    };
    weather: {
      location: string;
      tempC: number | null;
      label: string | null;
      weatherCode: number | null;
      rainNext4hMaxPct: number | null;
      highToday: number | null;
      lowToday: number | null;
      highTomorrow: number | null;
      lowTomorrow: number | null;
      rainTomorrowMaxPct: number | null;
      aqi: number | null;
      pm25: number | null;
      updatedAt: string | null;
    };
    subjective: {
      loggedToday: boolean;
      energy: number | null;
      mentalFocus: number | null;
      moodCalm: number | null;
      updatedAt: string | null;
    };
    media: {
      audioMins: number;
      musicMins: number;
      tvMins: number;
      isPlaying: boolean;
      nowPlayingTitle: string | null;
      nowPlayingArtist: string | null;
      updatedAt: string | null;
    };
  };
}

const CACHE_TTL_MS = 15_000;
const SAVINGS_TARGET_DATE = '2027-04-30';
const ZABLE_CAP_GBP = 200;
const CACHE_KEYS = [
  'calendar_events',
  'email_brief_latest',
  'weather_forecast',
  'gold_spot_30d',
  'now_playing',
] as const;

let cachedSummary: { data: StreamDeckSummary; expiresAt: number } | null = null;

function addDaysIso(dayStr: string, deltaDays: number): string {
  const [y, m, d] = dayStr.split('-').map((n) => Number.parseInt(n, 10));
  return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10);
}

function getIsoWeekdayIndex(dayStr: string): number {
  const [y, m, d] = dayStr.split('-').map((n) => Number.parseInt(n, 10));
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return (dow + 6) % 7; // 0=Mon..6=Sun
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

function getDaysUntilNext24th(todayStr: string): number {
  const [yStr, mStr, dStr] = todayStr.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const todayUtc = Date.UTC(y, m - 1, d);
  const nextResetUtc = d < 24 ? Date.UTC(y, m - 1, 24) : Date.UTC(y, m, 24);
  return Math.max(0, Math.round((nextResetUtc - todayUtc) / 86_400_000));
}

function formatLondonHm(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export async function getStreamDeckSummary(options?: {
  bypassCache?: boolean;
}): Promise<StreamDeckSummary> {
  const nowMs = Date.now();
  if (!options?.bypassCache && cachedSummary && cachedSummary.expiresAt > nowMs) {
    return cachedSummary.data;
  }

  const db = getDb();
  const now = new Date(nowMs);
  const todayStr = toLondonDay(now);
  const londonParts = getLondonParts(now);
  const londonTime = `${String(londonParts.hour).padStart(2, '0')}:${String(londonParts.minute).padStart(2, '0')}`;

  const fortyFiveDaysAgoStr = addDaysIso(todayStr, -45);
  const fourteenDaysAgoStr = addDaysIso(todayStr, -14);
  const sixDaysAgoStr = addDaysIso(todayStr, -6);
  const todayDow = getIsoWeekdayIndex(todayStr);
  const thisWeekMonStr = addDaysIso(todayStr, -todayDow);
  const lastWeekMonStr = addDaysIso(thisWeekMonStr, -7);
  const lastWeekSameDayStr = addDaysIso(todayStr, -7);
  const zableCycleStartStr = getZableCycleStartDay(todayStr, 24);
  const spendQueryStartStr = zableCycleStartStr < sixDaysAgoStr ? zableCycleStartStr : sixDaysAgoStr;

  const threeDaysAgo = new Date(nowMs - 72 * 3_600_000);
  const thirtySixHoursAgo = new Date(nowMs - 36 * 3_600_000);

  const [
    readinessRows,
    dailySleepRows,
    sleepRows,
    cardioAgeRows,
    resilienceRows,
    activityRows,
    stressRows,
    ringBatRows,
    batteryRows,
    recentMedRows,
    caffeineRows,
    remSnapshotRows,
    taskMetricRows,
    calDailyRows,
    cacheRows,
    stRows,
    finRows,
    spendRows,
    suppRows,
    vitRows,
    subjRows,
    mediaRows,
    openErrorRows,
    recentSyncRows,
  ] = await Promise.all([
    db
      .select({
        day: ouraDailyReadiness.day,
        score: ouraDailyReadiness.score,
        temperatureDeviation: ouraDailyReadiness.temperatureDeviation,
        updatedAt: ouraDailyReadiness.updatedAt,
      })
      .from(ouraDailyReadiness)
      .where(gte(ouraDailyReadiness.day, fortyFiveDaysAgoStr))
      .orderBy(desc(ouraDailyReadiness.day)),
    db
      .select({
        day: ouraDailySleep.day,
        score: ouraDailySleep.score,
        updatedAt: ouraDailySleep.updatedAt,
      })
      .from(ouraDailySleep)
      .where(gte(ouraDailySleep.day, fourteenDaysAgoStr))
      .orderBy(desc(ouraDailySleep.day)),
    db
      .select({
        day: ouraSleep.day,
        type: ouraSleep.type,
        period: ouraSleep.period,
        bedtimeStart: ouraSleep.bedtimeStart,
        totalSleepDuration: ouraSleep.totalSleepDuration,
        deepSleepDuration: ouraSleep.deepSleepDuration,
        remSleepDuration: ouraSleep.remSleepDuration,
        efficiency: ouraSleep.efficiency,
        averageBreath: ouraSleep.averageBreath,
        lowestHeartRate: ouraSleep.lowestHeartRate,
        averageHrv: ouraSleep.averageHrv,
        updatedAt: ouraSleep.updatedAt,
      })
      .from(ouraSleep)
      .where(gte(ouraSleep.day, fortyFiveDaysAgoStr))
      .orderBy(desc(ouraSleep.day), desc(ouraSleep.bedtimeStart)),
    db
      .select({
        day: ouraDailyCardiovascularAge.day,
        pulseWaveVelocity: ouraDailyCardiovascularAge.pulseWaveVelocity,
      })
      .from(ouraDailyCardiovascularAge)
      .where(gte(ouraDailyCardiovascularAge.day, fortyFiveDaysAgoStr))
      .orderBy(desc(ouraDailyCardiovascularAge.day)),
    db
      .select({
        day: ouraDailyResilience.day,
        level: ouraDailyResilience.level,
      })
      .from(ouraDailyResilience)
      .orderBy(desc(ouraDailyResilience.day))
      .limit(1),
    db
      .select({
        day: ouraDailyActivity.day,
        score: ouraDailyActivity.score,
        steps: ouraDailyActivity.steps,
        activeCalories: ouraDailyActivity.activeCalories,
        targetCalories: ouraDailyActivity.targetCalories,
        updatedAt: ouraDailyActivity.updatedAt,
      })
      .from(ouraDailyActivity)
      .where(gte(ouraDailyActivity.day, sixDaysAgoStr))
      .orderBy(desc(ouraDailyActivity.day))
      .limit(7),
    db
      .select({
        day: ouraDailyStress.day,
        stressHigh: ouraDailyStress.stressHigh,
        recoveryHigh: ouraDailyStress.recoveryHigh,
        daySummary: ouraDailyStress.daySummary,
        updatedAt: ouraDailyStress.updatedAt,
      })
      .from(ouraDailyStress)
      .where(gte(ouraDailyStress.day, lastWeekMonStr))
      .orderBy(desc(ouraDailyStress.day)),
    db
      .select({
        level: ouraRingBatteryLevel.level,
        charging: ouraRingBatteryLevel.charging,
        inCharger: ouraRingBatteryLevel.inCharger,
        timestamp: ouraRingBatteryLevel.timestamp,
        updatedAt: ouraRingBatteryLevel.updatedAt,
      })
      .from(ouraRingBatteryLevel)
      .orderBy(desc(ouraRingBatteryLevel.timestampUnix))
      .limit(1),
    db.select().from(deviceBatteryState),
    db
      .select({
        id: medLogs.id,
        doseId: medLogs.doseId,
        drugType: medLogs.drugType,
        mg: medLogs.mg,
        takenAt: medLogs.takenAt,
        day: medLogs.day,
        updatedAt: medLogs.updatedAt,
      })
      .from(medLogs)
      .where(gte(medLogs.takenAt, threeDaysAgo))
      .orderBy(asc(medLogs.takenAt)),
    db
      .select({
        id: lifeCaffeineLogs.id,
        day: lifeCaffeineLogs.day,
        takenAt: lifeCaffeineLogs.takenAt,
        mg: lifeCaffeineLogs.mg,
        createdAt: lifeCaffeineLogs.createdAt,
      })
      .from(lifeCaffeineLogs)
      .where(gte(lifeCaffeineLogs.takenAt, thirtySixHoursAgo))
      .orderBy(asc(lifeCaffeineLogs.takenAt)),
    db
      .select()
      .from(remindersLiveSnapshot)
      .where(eq(remindersLiveSnapshot.id, 'active'))
      .limit(1),
    db
      .select()
      .from(dailyTaskMetrics)
      .where(eq(dailyTaskMetrics.day, todayStr))
      .limit(1),
    db
      .select()
      .from(lifeCalendarDaily)
      .where(eq(lifeCalendarDaily.day, todayStr))
      .limit(1),
    db
      .select()
      .from(externalWidgetCache)
      .where(inArray(externalWidgetCache.cacheKey, [...CACHE_KEYS])),
    db
      .select()
      .from(stDailySummary)
      .orderBy(desc(stDailySummary.day))
      .limit(1),
    db.select().from(financeBalances),
    db
      .select({
        day: lifeSpendingTx.day,
        amountGbp: lifeSpendingTx.amountGbp,
        source: lifeSpendingTx.source,
        createdAt: lifeSpendingTx.createdAt,
      })
      .from(lifeSpendingTx)
      .where(gte(lifeSpendingTx.day, spendQueryStartStr))
      .orderBy(desc(lifeSpendingTx.occurredAt)),
    db
      .select()
      .from(lifeSupplementAdherence)
      .where(eq(lifeSupplementAdherence.day, todayStr))
      .limit(1),
    db.select().from(vitaminStock),
    db
      .select()
      .from(lifeSubjectiveDaily)
      .where(eq(lifeSubjectiveDaily.day, todayStr))
      .limit(1),
    db
      .select()
      .from(lifeMediaDaily)
      .where(eq(lifeMediaDaily.day, todayStr))
      .limit(1),
    db
      .select({
        id: systemErrorLog.id,
        source: systemErrorLog.source,
        severity: systemErrorLog.severity,
        lastSeenAt: systemErrorLog.lastSeenAt,
      })
      .from(systemErrorLog)
      .where(eq(systemErrorLog.status, 'open'))
      .orderBy(desc(systemErrorLog.lastSeenAt))
      .limit(50),
    db
      .select({
        id: syncLogs.id,
        source: syncLogs.source,
        dataType: syncLogs.dataType,
        statusCode: syncLogs.statusCode,
        createdAt: syncLogs.createdAt,
      })
      .from(syncLogs)
      .orderBy(desc(syncLogs.createdAt))
      .limit(10),
  ]);

  // ── 1. Bounded 45-day daily matrix for Z-score anomaly & sleep plan ──
  const matrixMap = new Map<string, Record<string, number | null>>();
  const ensureDay = (day: string) => {
    let entry = matrixMap.get(day);
    if (!entry) {
      entry = {};
      matrixMap.set(day, entry);
    }
    return entry;
  };

  for (const r of readinessRows) {
    const d = ensureDay(r.day);
    if (d['daily_readiness.score'] === undefined) d['daily_readiness.score'] = r.score ?? null;
    if (d['daily_readiness.temperature_deviation'] === undefined) {
      d['daily_readiness.temperature_deviation'] = r.temperatureDeviation ?? null;
    }
  }

  // Primary sleep per day (prefer long_sleep / longest duration)
  const primarySleepByDay = new Map<string, (typeof sleepRows)[number]>();
  for (const s of sleepRows) {
    const existing = primarySleepByDay.get(s.day);
    const isLong = s.type === 'long_sleep' || s.period === 0;
    const existingIsLong = existing && (existing.type === 'long_sleep' || existing.period === 0);
    if (
      !existing ||
      (isLong && !existingIsLong) ||
      (isLong === existingIsLong && (s.totalSleepDuration ?? 0) > (existing.totalSleepDuration ?? 0))
    ) {
      primarySleepByDay.set(s.day, s);
    }
  }

  const pkInputs: MedDoseInput[] = recentMedRows.map((m) => ({
    id: m.id,
    doseId: m.doseId,
    drugType: m.drugType,
    mg: m.mg,
    takenAt: m.takenAt,
    day: m.day,
  }));

  for (const [day, sp] of primarySleepByDay.entries()) {
    const d = ensureDay(day);
    d['sleep.total_sleep_duration'] =
      sp.totalSleepDuration != null ? sp.totalSleepDuration / 60 : null;
    d['sleep.deep_sleep_duration'] =
      sp.deepSleepDuration != null ? sp.deepSleepDuration / 60 : null;
    d['sleep.average_breath'] = sp.averageBreath ?? null;
    d['sleep.lowest_heart_rate'] = sp.lowestHeartRate ?? null;
    d['sleep.average_hrv'] = sp.averageHrv ?? null;
  }

  for (const c of cardioAgeRows) {
    const d = ensureDay(c.day);
    if (d['daily_cardiovascular_age.pulse_wave_velocity'] === undefined) {
      d['daily_cardiovascular_age.pulse_wave_velocity'] = c.pulseWaveVelocity ?? null;
    }
  }

  const latestPrimarySleep = Array.from(primarySleepByDay.values()).sort((a, b) =>
    b.day.localeCompare(a.day),
  )[0];
  if (latestPrimarySleep && pkInputs.length > 0) {
    const bedtimePk = computeBedtimePkForNight(latestPrimarySleep.bedtimeStart, pkInputs);
    ensureDay(latestPrimarySleep.day)['bedtime_serum_ng_ml'] = bedtimePk.bedtimeSerumNgMl;
  }

  const boundedMatrix: DailyMetricRow[] = Array.from(matrixMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, values]) => ({ day, values }));

  const anomalyReport = computeAnomalyStatusFromMatrix(boundedMatrix);
  const sleepPlan = computeNightlySleepPlan(boundedMatrix, anomalyReport.strainAlert, '07:30');
  const targetBedtime = sleepPlan.targetBedtime;
  const screenOffTime = subtractMinutesHm(targetBedtime, 30);
  const lastSafeAmfexa = subtractMinutesHm(targetBedtime, 6 * 60);
  const lastSafeCaffeine = subtractMinutesHm(targetBedtime, 8 * 60);

  // ── 2. Oura Readiness, Sleep, Stress & Activity ──
  const latestReadiness = readinessRows[0] ?? null;
  const prior7Readiness = readinessRows
    .slice(1, 8)
    .map((r) => r.score)
    .filter((v): v is number => typeof v === 'number');
  const readinessDelta7d =
    latestReadiness?.score != null && prior7Readiness.length >= 2
      ? Math.round(
          latestReadiness.score -
            prior7Readiness.reduce((a, b) => a + b, 0) / prior7Readiness.length,
        )
      : null;

  const latestDailySleep = dailySleepRows[0] ?? null;
  const latestActivity = activityRows[0] ?? null;
  const latestStress = stressRows[0] ?? null;

  const stressByDay = new Map<string, (typeof stressRows)[number]>();
  for (const s of stressRows) {
    if (!stressByDay.has(s.day)) stressByDay.set(s.day, s);
  }
  let thisWeekStressMins = 0;
  let lastWeekPaceStressMins = 0;
  let lastWeekPaceDays = 0;
  for (const [day, row] of stressByDay.entries()) {
    if (row.stressHigh == null) continue;
    const mins = Math.round(row.stressHigh / 60);
    if (day >= thisWeekMonStr && day <= todayStr) {
      thisWeekStressMins += mins;
    } else if (day >= lastWeekMonStr && day <= lastWeekSameDayStr) {
      lastWeekPaceStressMins += mins;
      lastWeekPaceDays += 1;
    }
  }
  const dailyStressMins: Array<number | null> = [];
  for (let i = 0; i < 7; i++) {
    const dStr = addDaysIso(thisWeekMonStr, i);
    const row = dStr <= todayStr ? stressByDay.get(dStr) : undefined;
    dailyStressMins.push(row?.stressHigh != null ? Math.round(row.stressHigh / 60) : null);
  }

  // ── 3. Pharmacokinetics (Stimulants + Caffeine) ──
  const [tbH, tbM] = targetBedtime.split(':').map((n) => Number.parseInt(n, 10));
  const resolvedTbH = Number.isFinite(tbH) ? tbH : 23;
  const resolvedTbM = Number.isFinite(tbM) ? tbM : 15;
  let targetBedtimeDate = getLondonWallTimeOnDay(now, resolvedTbH, resolvedTbM);
  if (resolvedTbH < 6) {
    targetBedtimeDate = new Date(targetBedtimeDate.getTime() + 86_400_000);
  }
  if (targetBedtimeDate.getTime() <= nowMs) {
    // Already past target bedtime; project a 4h forward tail for visual decay curve
    targetBedtimeDate = new Date(nowMs + 4 * 3_600_000);
  }

  const currentSerumNgMl = round1(computeSerumConcentrationAt(now, pkInputs));
  const bedtimeSerumNgMl = round1(computeSerumConcentrationAt(targetBedtimeDate, pkInputs));
  const curve: number[] = [];
  const curveSteps = 6;
  const spanMs = Math.max(60_000, targetBedtimeDate.getTime() - nowMs);
  for (let i = 0; i < curveSteps; i++) {
    const sampleDt = new Date(nowMs + (spanMs * i) / (curveSteps - 1));
    curve.push(round1(computeSerumConcentrationAt(sampleDt, pkInputs)));
  }

  const todayMeds = recentMedRows.filter((m) => m.day === todayStr);
  const totalDailyMg = Math.round(todayMeds.reduce((sum, m) => sum + m.mg, 0));
  const latestMed = recentMedRows[recentMedRows.length - 1] ?? null;

  const caffeineInputs = caffeineRows.map((c) => ({ mg: c.mg, takenAt: c.takenAt }));
  const currentCaffeineMg = Math.round(computeCaffeineAt(caffeineInputs, now));
  const bedtimeCaffeineMg = Math.round(computeCaffeineAt(caffeineInputs, targetBedtimeDate));
  const todayCaffeine = caffeineRows.filter((c) => c.day === todayStr);
  const todayCaffeineTotalMg = todayCaffeine.reduce((sum, c) => sum + c.mg, 0);
  const latestCaffeine = todayCaffeine[todayCaffeine.length - 1] ?? null;

  // ── 4. Tasks & Calendar ──
  const remSnap = remSnapshotRows[0] ?? null;
  const remItems = (remSnap?.itemsJson as unknown as NormalizedReminderItem[] | undefined) ?? [];
  const startOfTodayLondonMs = getLondonWallTimeOnDay(now, 0, 0).getTime();
  const endOfTodayLondonMs = startOfTodayLondonMs + 86_400_000 - 1;

  let dueToday = 0;
  let overdue = 0;
  let flagged = 0;
  for (const item of remItems) {
    if (item.flagged) flagged += 1;
    if (item.dueDate) {
      const ms = Date.parse(item.dueDate);
      if (!Number.isNaN(ms)) {
        if (ms < startOfTodayLondonMs) overdue += 1;
        else if (ms <= endOfTodayLondonMs) dueToday += 1;
      }
    }
  }

  const cacheMap = new Map(cacheRows.map((r) => [r.cacheKey, r]));
  const calCache = cacheMap.get('calendar_events');
  const rawEvents =
    (calCache?.payloadJson as { events?: CalendarEventSnapshotItem[] } | undefined)?.events ?? [];
  const todayEvents = rawEvents.filter((e) => e.start?.slice(0, 10) === todayStr);
  const upcomingEvents = rawEvents
    .filter((e) => {
      if (e.isFullDay || !e.start) return false;
      const startMs = Date.parse(e.start);
      const endMs = e.end ? Date.parse(e.end) : startMs + 30 * 60_000;
      return !Number.isNaN(startMs) && endMs > nowMs && startMs >= nowMs - 15 * 60_000;
    })
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));

  const nextEv = upcomingEvents[0] ?? null;
  const nextEvent = nextEv
    ? (() => {
        const startDt = new Date(nextEv.start);
        return {
          summary: nextEv.summary.trim().slice(0, 36),
          startIso: startDt.toISOString(),
          startHm: formatLondonHm(startDt),
          inMins: Math.max(0, Math.round((startDt.getTime() - nowMs) / 60_000)),
          calendar: nextEv.calendar ?? null,
        };
      })()
    : null;

  const tm = taskMetricRows[0] ?? null;

  // ── 5. Screen Time ──
  const stLatest = stRows[0] ?? null;

  // ── 6. Finance (Mask raw savings total; expose Daily Runway & Zable Cycle only) ──
  const savRow = finRows.find((f) => f.accountKey === 'savings_summary');
  const humRow = finRows.find((f) => f.accountKey === 'humber_bridge');
  const todayUtcMs = Date.parse(`${todayStr}T00:00:00Z`);
  const targetUtcMs = Date.parse(`${SAVINGS_TARGET_DATE}T00:00:00Z`);
  const daysToTarget = Math.max(1, Math.round((targetUtcMs - todayUtcMs) / 86_400_000));
  const dailyRunwayGbp = round2((savRow?.balanceGbp ?? 0) / daysToTarget);

  let zableCycleGbp = 0;
  let todaySpendGbp = 0;
  let rolling7dGbp = 0;
  for (const tx of spendRows) {
    if (tx.day === todayStr) todaySpendGbp += tx.amountGbp;
    if (tx.day >= sixDaysAgoStr && tx.day <= todayStr) rolling7dGbp += tx.amountGbp;
    if (tx.source === 'zable' && tx.day >= zableCycleStartStr) zableCycleGbp += tx.amountGbp;
  }

  const goldEntry = cacheMap.get('gold_spot_30d');
  const goldCache =
    (goldEntry?.payloadJson as unknown as GoldSpotCache | undefined) ?? null;

  // ── 7. Fleet Batteries & System Health ──
  const batByKey = new Map<string, StreamDeckDeviceBattery>();
  for (const b of batteryRows) {
    batByKey.set(b.deviceKey, {
      key: b.deviceKey,
      label: b.label,
      percent: b.percent,
      charging: Boolean(b.isCharging),
      updatedAt: b.updatedAt.toISOString(),
    });
  }
  const ringBatRow = ringBatRows[0] ?? null;
  if (ringBatRow) {
    batByKey.set('oura', {
      key: 'oura',
      label: 'Oura Ring',
      percent: ringBatRow.level,
      charging: Boolean(ringBatRow.charging || ringBatRow.inCharger),
      updatedAt: ringBatRow.timestamp || ringBatRow.updatedAt.toISOString(),
    });
  }

  const getDevice = (key: string, fallbackLabel: string): StreamDeckDeviceBattery =>
    batByKey.get(key) ?? {
      key,
      label: fallbackLabel,
      percent: null,
      charging: false,
      updatedAt: null,
    };

  const validDevices = Array.from(batByKey.values()).filter(
    (d): d is StreamDeckDeviceBattery & { percent: number } => typeof d.percent === 'number',
  );
  validDevices.sort((a, b) => {
    if (a.percent !== b.percent) return a.percent - b.percent;
    return Number(a.charging) - Number(b.charging);
  });

  const criticalErrors = openErrorRows.filter(
    (e) => e.severity === 'critical' || e.severity === 'error',
  ).length;
  const latestError = openErrorRows[0] ?? null;
  const latestSync = recentSyncRows[0] ?? null;

  // ── 8. Active Alerts (mirrors alerts.ts rules without extra DB round-trip) ──
  const activeAlerts: StreamDeckAlertItem[] = [];
  const breached = anomalyReport.metrics
    .filter((m) => m.isAdverseDeviation)
    .map((m) => m.label);

  if (anomalyReport.strainAlert || breached.length >= 2) {
    activeAlerts.push({
      id: `strain-${todayStr}`,
      title: 'Strain Alert',
      detail: breached.join(', ') || 'Multiple 30d markers elevated',
      severity: 'critical',
    });
  } else if (latestReadiness?.score != null && latestReadiness.score < 70) {
    activeAlerts.push({
      id: `readiness-low-${todayStr}`,
      title: 'Low Readiness',
      detail: `Readiness ${latestReadiness.score} pts`,
      severity: 'warning',
    });
  }

  const totalSleepMins =
    latestPrimarySleep?.totalSleepDuration != null
      ? latestPrimarySleep.totalSleepDuration / 60
      : null;
  const deepSleepMins =
    latestPrimarySleep?.deepSleepDuration != null
      ? latestPrimarySleep.deepSleepDuration / 60
      : null;
  if (totalSleepMins !== null && totalSleepMins < 390) {
    activeAlerts.push({
      id: `sleep-short-${todayStr}`,
      title: 'Short Sleep',
      detail: `${round1(totalSleepMins / 60)}h (<6.5h)`,
      severity: 'warning',
    });
  } else if (deepSleepMins !== null && deepSleepMins < 60) {
    activeAlerts.push({
      id: `deep-sleep-low-${todayStr}`,
      title: 'Low Deep Sleep',
      detail: `${Math.round(deepSleepMins)}m (<60m)`,
      severity: 'warning',
    });
  }

  const ringDevice = getDevice('oura', 'Oura Ring');
  if (ringDevice.percent !== null && ringDevice.percent <= 20 && !ringDevice.charging) {
    activeAlerts.push({
      id: `ring-battery-${todayStr}`,
      title: 'Ring Battery Low',
      detail: `${ringDevice.percent}%`,
      severity: ringDevice.percent <= 10 ? 'critical' : 'warning',
    });
  }

  const fourHoursAgoMs = nowMs - 4 * 3_600_000;
  const recentSyncFailure = recentSyncRows.find(
    (s) => s.statusCode >= 400 && s.createdAt.getTime() >= fourHoursAgoMs,
  );
  if (recentSyncFailure) {
    activeAlerts.push({
      id: `sync-error-${recentSyncFailure.id}`,
      title: 'Sync Error',
      detail: `${recentSyncFailure.source} HTTP ${recentSyncFailure.statusCode}`,
      severity: 'critical',
    });
  }

  const subjToday = subjRows[0] ?? null;
  if (londonParts.hour >= 21 && !subjToday) {
    activeAlerts.push({
      id: `daily-checkin-${todayStr}`,
      title: 'Daily Check-In',
      detail: 'Log energy, focus & mood',
      severity: 'warning',
    });
  }

  // ── 9. Page 2 Extras ──
  const suppToday = suppRows[0] ?? null;
  const sortedStock = vitRows
    .map((v) => ({
      name: v.name,
      days: v.perDay > 0 ? Math.floor(v.count / v.perDay) : v.count,
    }))
    .sort((a, b) => a.days - b.days);
  const lowestStock = sortedStock[0] ?? null;

  const emailBrief =
    (cacheMap.get('email_brief_latest')?.payloadJson as unknown as EmailBriefSnapshot | undefined) ??
    null;
  const weatherCache =
    (cacheMap.get('weather_forecast')?.payloadJson as unknown as WeatherForecastCache | undefined) ??
    null;
  const nowPlayingEntry = cacheMap.get('now_playing');
  const nowPlaying =
    (nowPlayingEntry?.payloadJson as
      | { title?: string; artist?: string; isPlaying?: boolean; updatedAt?: string }
      | undefined) ?? null;
  const mediaToday = mediaRows[0] ?? null;

  const summary: StreamDeckSummary = {
    schemaVersion: 1,
    generatedAt: now.toISOString(),
    londonDay: todayStr,
    londonTime,
    oura: {
      readiness: latestReadiness?.score ?? null,
      readinessDay: latestReadiness?.day ?? null,
      readinessDelta7d,
      tempDevC:
        latestReadiness?.temperatureDeviation != null
          ? round1(latestReadiness.temperatureDeviation)
          : null,
      sleepScore: latestDailySleep?.score ?? null,
      sleepDay: latestPrimarySleep?.day ?? latestDailySleep?.day ?? null,
      sleepSec: latestPrimarySleep?.totalSleepDuration ?? null,
      deepSec: latestPrimarySleep?.deepSleepDuration ?? null,
      remSec: latestPrimarySleep?.remSleepDuration ?? null,
      efficiency: latestPrimarySleep?.efficiency ?? null,
      hrvAvg: latestPrimarySleep?.averageHrv ?? null,
      lowestHr: latestPrimarySleep?.lowestHeartRate ?? null,
      resilience: resilienceRows[0]?.level ?? null,
      stressDay: latestStress?.day ?? null,
      stressHighMins:
        latestStress?.stressHigh != null ? Math.round(latestStress.stressHigh / 60) : null,
      recoveryHighMins:
        latestStress?.recoveryHigh != null ? Math.round(latestStress.recoveryHigh / 60) : null,
      stressSummary: latestStress?.daySummary ?? null,
      weeklyStress: {
        thisWeekMins: thisWeekStressMins,
        lastWeekPaceMins: lastWeekPaceStressMins,
        deltaMins:
          lastWeekPaceDays > 0 ? thisWeekStressMins - lastWeekPaceStressMins : null,
        dailyMins: dailyStressMins,
      },
      steps: latestActivity?.steps ?? null,
      activityScore: latestActivity?.score ?? null,
      activeKcal: latestActivity?.activeCalories ?? null,
      targetKcal: latestActivity?.targetCalories ?? null,
      updatedAt: {
        readiness: latestReadiness?.updatedAt?.toISOString() ?? null,
        sleep:
          latestPrimarySleep?.updatedAt?.toISOString() ??
          latestDailySleep?.updatedAt?.toISOString() ??
          null,
        stress: latestStress?.updatedAt?.toISOString() ?? null,
        activity: latestActivity?.updatedAt?.toISOString() ?? null,
      },
    },
    anomalies: {
      strainAlert: anomalyReport.strainAlert,
      adverseCount: anomalyReport.adverseCount,
      breached,
      alerts: activeAlerts,
      targetBedtime,
      recommendedSleep: sleepPlan.recommendedSleepFormatted,
      screenOffTime,
    },
    pk: {
      currentSerumNgMl,
      bedtimeSerumNgMl,
      totalDailyMg,
      lastDoseLabel: latestMed ? `${latestMed.doseId} (${latestMed.mg}mg)` : null,
      lastDoseAt: latestMed ? latestMed.takenAt.toISOString() : null,
      lastSafeAmfexa,
      curve,
      updatedAt: latestMed?.updatedAt?.toISOString() ?? null,
    },
    caffeine: {
      currentMg: currentCaffeineMg,
      bedtimeMg: bedtimeCaffeineMg,
      todayTotalMg: todayCaffeineTotalMg,
      todayCount: todayCaffeine.length,
      lastSafeCaffeine,
      latestLogId: latestCaffeine?.id ?? null,
      updatedAt: latestCaffeine?.createdAt?.toISOString() ?? null,
    },
    tasks: {
      dueToday,
      overdue,
      flagged,
      totalIncomplete: remItems.length,
      completedToday: tm?.completedCount ?? null,
      remainingToday: tm?.remainingCount ?? null,
      completionPct: tm?.completionPct != null ? Math.round(tm.completionPct) : null,
      eventsToday: calDailyRows[0]?.calendarEventCount ?? todayEvents.length,
      scheduledMinsToday: calDailyRows[0]?.calendarScheduledMins ?? 0,
      nextEvent,
      remindersUpdatedAt: remSnap?.updatedAt?.toISOString() ?? null,
      calendarUpdatedAt:
        calCache?.updatedAt?.toISOString() ??
        calDailyRows[0]?.updatedAt?.toISOString() ??
        null,
    },
    screen: {
      day: stLatest?.day ?? null,
      combinedSec: stLatest?.combinedS ?? 0,
      macSec: stLatest?.macS ?? 0,
      iphoneSec: stLatest?.iphoneS ?? 0,
      deepWorkSec: stLatest?.deepWorkS ?? 0,
      lateNightSec: stLatest?.lateNightS ?? 0,
      contextSwitches: stLatest?.contextSwitches ?? 0,
      microChecks: stLatest?.microChecks ?? 0,
      screenOffTime,
      updatedAt: stLatest?.updatedAt?.toISOString() ?? null,
    },
    finance: {
      zableCycleGbp: round2(zableCycleGbp),
      zableCapGbp: ZABLE_CAP_GBP,
      daysToZableReset: getDaysUntilNext24th(todayStr),
      todayGbp: round2(todaySpendGbp),
      rolling7dGbp: round2(rolling7dGbp),
      dailyRunwayGbp,
      daysToTarget,
      targetDate: SAVINGS_TARGET_DATE,
      humberBridgeGbp: round2(humRow?.balanceGbp ?? 0),
      goldValueGbp: goldCache?.currentValue ?? null,
      goldPnlGbp: goldCache?.profitLossGbp ?? null,
      goldPnlPct: goldCache?.profitLossPct ?? null,
      updatedAt: {
        savings: savRow?.updatedAt?.toISOString() ?? null,
        spending: spendRows[0]?.createdAt?.toISOString() ?? null,
        gold: goldEntry?.updatedAt?.toISOString() ?? goldCache?.updatedAt ?? null,
      },
    },
    fleet: {
      ring: ringDevice,
      iphone: getDevice('iphone', 'iPhone'),
      macbook: getDevice('macbook', 'MacBook Air'),
      lowest: validDevices[0] ?? null,
      openErrors: openErrorRows.length,
      criticalErrors,
      latestErrorSource: latestError?.source ?? null,
      latestErrorAt: latestError?.lastSeenAt?.toISOString() ?? null,
      lastSyncAt: latestSync?.createdAt?.toISOString() ?? null,
      lastSyncType: latestSync?.dataType ?? null,
    },
    page2: {
      supplements: {
        amTaken: Boolean(suppToday?.amTaken),
        pmTaken: Boolean(suppToday?.pmTaken),
        lowestStockName: lowestStock?.name ?? null,
        lowestStockDays: lowestStock?.days ?? null,
        updatedAt: suppToday?.updatedAt?.toISOString() ?? null,
      },
      emailBrief: {
        totalUnread:
          typeof emailBrief?.total_unread === 'number' ? emailBrief.total_unread : null,
        urgentCount: emailBrief?.urgent?.length ?? 0,
        headline: emailBrief?.headline?.slice(0, 80) ?? null,
        generatedAt: emailBrief?.generated_at ?? null,
      },
      weather: {
        location: weatherCache?.locationLabel ?? 'Durham',
        tempC: typeof weatherCache?.temp === 'number' ? Math.round(weatherCache.temp) : null,
        label: weatherCache?.label ?? null,
        weatherCode: weatherCache?.weatherCode ?? null,
        rainNext4hMaxPct:
          typeof weatherCache?.rainNext4hMaxPct === 'number'
            ? weatherCache.rainNext4hMaxPct
            : null,
        highToday:
          typeof weatherCache?.highToday === 'number'
            ? Math.round(weatherCache.highToday)
            : null,
        lowToday:
          typeof weatherCache?.lowToday === 'number'
            ? Math.round(weatherCache.lowToday)
            : null,
        highTomorrow:
          typeof weatherCache?.highTomorrow === 'number'
            ? Math.round(weatherCache.highTomorrow)
            : null,
        lowTomorrow:
          typeof weatherCache?.lowTomorrow === 'number'
            ? Math.round(weatherCache.lowTomorrow)
            : null,
        rainTomorrowMaxPct:
          typeof weatherCache?.rainTomorrowMaxPct === 'number'
            ? weatherCache.rainTomorrowMaxPct
            : null,
        aqi: weatherCache?.aqi ?? null,
        pm25: weatherCache?.pm25 != null ? round1(weatherCache.pm25) : null,
        updatedAt: weatherCache?.updatedAt ?? null,
      },
      subjective: {
        loggedToday: Boolean(subjToday),
        energy: subjToday?.energy ?? null,
        mentalFocus: subjToday?.mentalFocus ?? null,
        moodCalm: subjToday?.moodCalm ?? null,
        updatedAt: subjToday?.updatedAt?.toISOString() ?? null,
      },
      media: {
        audioMins: mediaToday?.audioPlaybackMins ?? 0,
        musicMins: mediaToday?.musicMins ?? 0,
        tvMins: mediaToday?.tvActiveMins ?? 0,
        isPlaying: Boolean(nowPlaying?.isPlaying),
        nowPlayingTitle: nowPlaying?.title?.slice(0, 40) ?? null,
        nowPlayingArtist: nowPlaying?.artist?.slice(0, 32) ?? null,
        updatedAt:
          mediaToday?.updatedAt?.toISOString() ??
          nowPlaying?.updatedAt ??
          nowPlayingEntry?.updatedAt?.toISOString() ??
          null,
      },
    },
  };

  cachedSummary = {
    data: summary,
    expiresAt: nowMs + CACHE_TTL_MS,
  };

  return summary;
}
