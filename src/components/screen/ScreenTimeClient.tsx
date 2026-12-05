'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  Clock,
  Laptop,
  Moon,
  RefreshCw,
  Smartphone,
  Zap,
} from 'lucide-react';
import {
  CHART_AXIS_STROKE,
  CHART_COLORS,
  CHART_GRID_STROKE,
  CHART_TICK_FILL,
  CHART_TOOLTIP_STYLE,
  SkeletonBlock,
  SkeletonCard,
} from '@/components/ui/ChartTheme';
import { EmptyState } from '@/components/ui/DataState';
import { MetricTile } from '@/components/ui/MetricTile';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Surface } from '@/components/ui/Surface';
import { cn } from '@/lib/utils';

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
}

interface AppRow {
  device: string;
  app_name: string;
  category: string;
  duration_s: number;
  sessions: number;
}

interface HourlyRow {
  day: string;
  hour: number;
  device: string;
  duration_s: number;
}

interface ScreenDashboardData {
  empty: boolean;
  days: number;
  maxDay?: string;
  lastSyncedAt: string | null;
  totalDaysStored: number;
  daily: DailyRow[];
  apps: AppRow[];
  hourly: HourlyRow[];
}

const RANGES = [7, 14, 30, 90, 365] as const;
type RangeValue = (typeof RANGES)[number];

const intFormatter = new Intl.NumberFormat('en-GB');

function fmtDur(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function parseRangeParam(raw: string | null): RangeValue {
  const num = raw ? Number.parseInt(raw, 10) : 14;
  return (RANGES as readonly number[]).includes(num) ? (num as RangeValue) : 14;
}

export function ScreenTimeClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [days, setDays] = useState<RangeValue>(() =>
    parseRangeParam(searchParams.get('days')),
  );
  const [data, setData] = useState<ScreenDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadTelemetry = useCallback((windowDays: number, signal?: AbortSignal) => {
    setLoading(true);
    setErrorMsg(null);
    return fetch(`/api/screentime/dashboard?days=${windowDays}`, { signal })
      .then(async (r) => {
        if (!r.ok) {
          throw new Error(`Telemetry query failed (HTTP ${r.status}).`);
        }
        return (await r.json()) as ScreenDashboardData;
      })
      .then((json) => {
        setData(json);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Unable to reach screen time telemetry endpoint.',
        );
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadTelemetry(days, controller.signal);
    return () => controller.abort();
  }, [days, loadTelemetry]);

  const handleRangeChange = (r: RangeValue) => {
    setDays(r);
    const params = new URLSearchParams(searchParams.toString());
    params.set('days', String(r));
    router.replace(`/screen?${params.toString()}`, { scroll: false });
  };

  const summary = useMemo(() => {
    const rows = data?.daily ?? [];
    if (rows.length === 0) {
      return {
        avgCombined: 0,
        avgMac: 0,
        avgIphone: 0,
        avgDeepWork: 0,
        avgLateNight: 0,
        avgSwitches: 0,
        avgMicroChecks: 0,
      };
    }
    const n = rows.length;
    const sum = (fn: (r: DailyRow) => number) => rows.reduce((a, r) => a + fn(r), 0);
    return {
      avgCombined: Math.round(sum((r) => r.wall_clock_s || r.combined_s) / n),
      avgMac: Math.round(sum((r) => r.mac_s) / n),
      avgIphone: Math.round(sum((r) => r.iphone_s) / n),
      avgDeepWork: Math.round(sum((r) => r.deep_work_s) / n),
      avgLateNight: Math.round(sum((r) => r.late_night_s) / n),
      avgSwitches: Math.round(sum((r) => r.context_switches) / n),
      avgMicroChecks: Math.round(sum((r) => r.micro_checks) / n),
    };
  }, [data]);

  const chartDaily = useMemo(
    () =>
      (data?.daily ?? []).map((d) => ({
        day: d.day.slice(5),
        macHrs: Math.round((d.mac_s / 3600) * 100) / 100,
        iphoneHrs: Math.round((d.iphone_s / 3600) * 100) / 100,
        deepWorkHrs: Math.round((d.deep_work_s / 3600) * 100) / 100,
      })),
    [data],
  );

  const hourlyByHour = useMemo(() => {
    const buckets = Array.from({ length: 24 }, (_, hour) => ({
      hour: `${String(hour).padStart(2, '0')}:00`,
      macMins: 0,
      iphoneMins: 0,
    }));
    const dayCount = Math.max(1, new Set((data?.hourly ?? []).map((h) => h.day)).size);
    for (const h of data?.hourly ?? []) {
      if (h.hour >= 0 && h.hour < 24) {
        if (h.device.toLowerCase().includes('mac')) {
          buckets[h.hour].macMins += h.duration_s / 60 / dayCount;
        } else {
          buckets[h.hour].iphoneMins += h.duration_s / 60 / dayCount;
        }
      }
    }
    return buckets.map((b) => ({
      ...b,
      macMins: Math.round(b.macMins * 10) / 10,
      iphoneMins: Math.round(b.iphoneMins * 10) / 10,
    }));
  }, [data]);

  const topApps = useMemo(() => (data?.apps ?? []).slice(0, 20), [data]);
  const maxAppSec = useMemo(
    () => Math.max(1, ...topApps.map((a) => a.duration_s)),
    [topApps],
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        as="h1"
        title="Screen Time & Attention Telemetry"
        subtitle={
          <>
            Unified Mac + iPhone{' '}
            <code translate="no" className="font-mono text-[#f4f4f5]">
              knowledgeC.db
            </code>{' '}
            warehouse ({intFormatter.format(data?.totalDaysStored ?? 0)} days stored
            {data?.maxDay ? ` · latest ${data.maxDay}` : ''})
          </>
        }
        actions={
          <div className="flex items-center gap-2">
            {loading && data && (
              <span
                aria-live="polite"
                className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#93c5fd]"
              >
                <RefreshCw className="w-3 h-3 animate-spin motion-reduce:animate-none" strokeWidth={1.5} aria-hidden="true" />
                Updating…
              </span>
            )}
            <div
              role="group"
              aria-label="Date range"
              className="inline-flex rounded-lg bg-[#111214] border border-white/[0.08] p-1 gap-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
            >
              {RANGES.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={days === r}
                  onClick={() => handleRangeChange(r)}
                  className={cn(
                    'px-2.5 py-1 rounded-md text-xs font-mono tabular-nums transition-colors duration-150 cursor-pointer',
                    days === r
                      ? 'bg-[#93c5fd] text-[#09090b] font-semibold'
                      : 'text-[#a1a1aa] hover:text-[#f4f4f5] hover:bg-[#16181c]',
                  )}
                >
                  {r === 365 ? 'ALL' : `${r}D`}
                </button>
              ))}
            </div>
          </div>
        }
      />

      {errorMsg && (
        <Surface variant="rose" padding="md" className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-xs text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            <span>{errorMsg} Retry the request or check pipeline health.</span>
          </div>
          <button
            type="button"
            onClick={() => void loadTelemetry(days)}
            className="shrink-0 px-3 py-1.5 rounded-lg bg-[#16181c] border border-white/[0.12] text-xs font-medium text-[#f4f4f5] hover:bg-[#1c1f24] cursor-pointer"
          >
            Retry
          </button>
        </Surface>
      )}

      {loading && !data ? (
        <div className="space-y-6" aria-busy="true" aria-label="Loading Screen Time telemetry">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
            <SkeletonCard heightClass="h-24" />
            <SkeletonCard heightClass="h-24" />
            <SkeletonCard heightClass="h-24" />
            <SkeletonCard heightClass="h-24" />
            <SkeletonCard heightClass="h-24" className="col-span-2 lg:col-span-1" />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            <Surface variant="primary" padding="md" className="space-y-3">
              <SkeletonBlock className="h-4 w-44 rounded" />
              <SkeletonBlock className="h-64 w-full rounded-lg" />
            </Surface>
            <Surface variant="primary" padding="md" className="space-y-3">
              <SkeletonBlock className="h-4 w-52 rounded" />
              <SkeletonBlock className="h-64 w-full rounded-lg" />
            </Surface>
          </div>
          <Surface variant="primary" padding="md" className="space-y-3">
            <SkeletonBlock className="h-4 w-48 rounded" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <SkeletonBlock className="h-10 w-full rounded-lg" />
              <SkeletonBlock className="h-10 w-full rounded-lg" />
              <SkeletonBlock className="h-10 w-full rounded-lg" />
              <SkeletonBlock className="h-10 w-full rounded-lg" />
            </div>
          </Surface>
        </div>
      ) : data?.empty ? (
        <EmptyState
          icon={<Laptop className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />}
          title="No Screen Time Telemetry Ingested"
          description="Once the Mac and iPhone knowledgeC.db sync runs, daily wall-clock duration, circadian profiles, and top apps appear here."
        />
      ) : (
        <>
          <section aria-label="Attention telemetry averages" className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
            <MetricTile
              label="Daily Wall-Clock"
              icon={<Clock className="w-3.5 h-3.5 text-[#93c5fd]" strokeWidth={1.5} aria-hidden="true" />}
              value={fmtDur(summary.avgCombined)}
              metaLeft="Context switches"
              metaRight={`${intFormatter.format(summary.avgSwitches)} / day`}
            />
            <MetricTile
              label="Mac Avg"
              icon={<Laptop className="w-3.5 h-3.5 text-[#60a5fa]" strokeWidth={1.5} aria-hidden="true" />}
              value={fmtDur(summary.avgMac)}
              metaLeft="Workstation share"
              metaRight={
                summary.avgMac + summary.avgIphone > 0
                  ? `${Math.round((summary.avgMac / (summary.avgMac + summary.avgIphone)) * 100)}%`
                  : '—'
              }
            />
            <MetricTile
              label="iPhone Avg"
              icon={<Smartphone className="w-3.5 h-3.5 text-[#a1a1aa]" strokeWidth={1.5} aria-hidden="true" />}
              value={fmtDur(summary.avgIphone)}
              metaLeft="Micro-checks"
              metaRight={`${intFormatter.format(summary.avgMicroChecks)} / day`}
            />
            <MetricTile
              label="Deep Work Avg"
              icon={<Zap className="w-3.5 h-3.5 text-emerald-300" strokeWidth={1.5} aria-hidden="true" />}
              value={fmtDur(summary.avgDeepWork)}
              valueClassName="text-emerald-300"
              metaLeft="Focused blocks"
              metaRight={
                summary.avgCombined > 0
                  ? `${Math.round((summary.avgDeepWork / summary.avgCombined) * 100)}% of active`
                  : '—'
              }
            />
            <MetricTile
              label="Late Night Avg"
              icon={<Moon className="w-3.5 h-3.5 text-amber-300" strokeWidth={1.5} aria-hidden="true" />}
              value={fmtDur(summary.avgLateNight)}
              valueClassName={summary.avgLateNight > 1800 ? 'text-amber-300' : 'text-[#f4f4f5]'}
              className="col-span-2 lg:col-span-1"
              metaLeft="After 22:00"
              metaRight={summary.avgLateNight <= 1800 ? 'Low strain' : 'Elevated'}
            />
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            <Surface variant="primary" padding="md">
              <SectionHeader
                title="Daily Mac vs. iPhone Hours"
                meta={
                  <div className="flex items-center gap-3 text-[11px] font-mono text-[#a1a1aa]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-xs bg-[#60a5fa]" aria-hidden="true" />
                      Mac
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-xs bg-[#a1a1aa]" aria-hidden="true" />
                      iPhone
                    </span>
                  </div>
                }
                className="mb-4"
              />
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartDaily} margin={{ top: 4, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid stroke={CHART_GRID_STROKE} vertical={false} />
                    <XAxis
                      dataKey="day"
                      stroke={CHART_AXIS_STROKE}
                      tick={{ fill: CHART_TICK_FILL, fontSize: 10 }}
                    />
                    <YAxis
                      stroke={CHART_AXIS_STROKE}
                      tick={{ fill: CHART_TICK_FILL, fontSize: 10 }}
                      unit="h"
                      width={36}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                      contentStyle={CHART_TOOLTIP_STYLE}
                    />
                    <Bar
                      dataKey="macHrs"
                      name="Mac (h)"
                      stackId="a"
                      fill={CHART_COLORS.cobalt}
                      radius={[0, 0, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="iphoneHrs"
                      name="iPhone (h)"
                      stackId="a"
                      fill={CHART_COLORS.slate}
                      radius={[3, 3, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Surface>

            <Surface variant="primary" padding="md">
              <SectionHeader
                title="Circadian Hourly Profile (Avg Mins / Hour)"
                meta={
                  <div className="flex items-center gap-3 text-[11px] font-mono text-[#a1a1aa]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-xs bg-[#60a5fa]" aria-hidden="true" />
                      Mac
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-xs bg-[#a1a1aa]" aria-hidden="true" />
                      iPhone
                    </span>
                  </div>
                }
                className="mb-4"
              />
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={hourlyByHour} margin={{ top: 4, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid stroke={CHART_GRID_STROKE} vertical={false} />
                    <XAxis
                      dataKey="hour"
                      stroke={CHART_AXIS_STROKE}
                      tick={{ fill: CHART_TICK_FILL, fontSize: 10 }}
                      interval={3}
                    />
                    <YAxis
                      stroke={CHART_AXIS_STROKE}
                      tick={{ fill: CHART_TICK_FILL, fontSize: 10 }}
                      unit="m"
                      width={36}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                      contentStyle={CHART_TOOLTIP_STYLE}
                    />
                    <Bar
                      dataKey="macMins"
                      name="Mac (m)"
                      stackId="h"
                      fill={CHART_COLORS.cobalt}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="iphoneMins"
                      name="iPhone (m)"
                      stackId="h"
                      fill={CHART_COLORS.slate}
                      radius={[3, 3, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Surface>
          </div>

          <Surface variant="primary" padding="md" className="space-y-3.5">
            <SectionHeader
              title={`Top Applications (${days === 365 ? 'All Time' : `Last ${days} Days`})`}
              icon={<Activity className="w-4 h-4 text-[#93c5fd]" strokeWidth={1.5} aria-hidden="true" />}
              meta={
                <span className="text-[11px] font-mono tabular-nums text-[#71717a]">
                  Top {topApps.length} by active duration
                </span>
              }
            />

            {topApps.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {topApps.map((app, i) => {
                  const pct = Math.min(100, Math.round((app.duration_s / maxAppSec) * 100));
                  return (
                    <div
                      key={`${app.device}-${app.app_name}-${i}`}
                      className="relative overflow-hidden rounded-lg bg-[#16181c] border border-white/[0.06] px-3 py-2.5 text-xs min-w-0"
                    >
                      <div
                        aria-hidden="true"
                        className="absolute inset-y-0 left-0 bg-[#93c5fd]/[0.06]"
                        style={{ width: `${pct}%` }}
                      />
                      <div className="relative flex items-center justify-between gap-2 min-w-0">
                        <div className="min-w-0 flex items-center gap-2">
                          <span
                            translate="no"
                            className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-[#111214] border border-white/[0.08] text-[#a1a1aa] shrink-0"
                          >
                            {app.device}
                          </span>
                          <span translate="no" className="font-medium text-[#f4f4f5] truncate">
                            {app.app_name}
                          </span>
                          <span className="text-[10px] text-[#71717a] truncate hidden sm:inline">
                            {app.category}
                          </span>
                        </div>
                        <div className="shrink-0 flex items-center gap-2 font-mono tabular-nums">
                          <span className="text-[10px] text-[#71717a]">
                            {app.sessions}×
                          </span>
                          <span className="text-[#93c5fd] font-medium">
                            {fmtDur(app.duration_s)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[#71717a]">No application telemetry recorded in this window.</p>
            )}
          </Surface>
        </>
      )}
    </div>
  );
}
