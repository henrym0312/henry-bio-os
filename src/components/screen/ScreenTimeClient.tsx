'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Clock, Laptop, Moon, RefreshCw, Smartphone, Zap } from 'lucide-react';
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

function fmtDur(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function ScreenTimeClient() {
  const [days, setDays] = useState<number>(14);
  const [data, setData] = useState<ScreenDashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/screentime/dashboard?days=${days}`)
      .then((r) => r.json())
      .then((json: ScreenDashboardData) => {
        if (active) setData(json);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [days]);

  const summary = useMemo(() => {
    const rows = data?.daily ?? [];
    if (rows.length === 0) {
      return { avgCombined: 0, avgMac: 0, avgIphone: 0, avgDeepWork: 0, avgLateNight: 0 };
    }
    const n = rows.length;
    const sum = (fn: (r: DailyRow) => number) => rows.reduce((a, r) => a + fn(r), 0);
    return {
      avgCombined: Math.round(sum((r) => r.wall_clock_s || r.combined_s) / n),
      avgMac: Math.round(sum((r) => r.mac_s) / n),
      avgIphone: Math.round(sum((r) => r.iphone_s) / n),
      avgDeepWork: Math.round(sum((r) => r.deep_work_s) / n),
      avgLateNight: Math.round(sum((r) => r.late_night_s) / n),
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#F5F5F7]">
            Screen Time & Attention Telemetry
          </h1>
          <p className="text-xs text-[#8E8E93] mt-0.5">
            Unified Mac + iPhone `knowledgeC.db` warehouse ({data?.totalDaysStored ?? 0} days stored
            {data?.maxDay ? ` · latest ${data.maxDay}` : ''})
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-[#141416] border border-white/[0.08] p-1 gap-1 self-start">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setDays(r)}
              className={cn(
                'px-2.5 py-1 rounded-md text-xs font-mono transition-colors',
                days === r
                  ? 'bg-[#0A84FF] text-white'
                  : 'text-[#8E8E93] hover:text-[#F5F5F7]',
              )}
            >
              {r === 365 ? 'ALL' : `${r}D`}
            </button>
          ))}
        </div>
      </div>

      {loading && !data ? (
        <div className="rounded-xl bg-[#141416] border border-white/[0.08] p-8 flex items-center justify-center gap-2 text-xs text-[#8E8E93]">
          <RefreshCw className="w-4 h-4 animate-spin" /> Loading Screen Time telemetry…
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="rounded-xl bg-[#141416] border border-white/[0.08] p-4">
              <div className="text-[11px] font-mono uppercase text-[#8E8E93] flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#0A84FF]" /> Daily Wall-Clock
              </div>
              <div className="mt-1.5 text-2xl font-semibold tabular-nums text-[#F5F5F7]">
                {fmtDur(summary.avgCombined)}
              </div>
            </div>
            <div className="rounded-xl bg-[#141416] border border-white/[0.08] p-4">
              <div className="text-[11px] font-mono uppercase text-[#8E8E93] flex items-center gap-1.5">
                <Laptop className="w-3.5 h-3.5 text-[#818CF8]" /> Mac Avg
              </div>
              <div className="mt-1.5 text-2xl font-semibold tabular-nums text-[#F5F5F7]">
                {fmtDur(summary.avgMac)}
              </div>
            </div>
            <div className="rounded-xl bg-[#141416] border border-white/[0.08] p-4">
              <div className="text-[11px] font-mono uppercase text-[#8E8E93] flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-[#38BDF8]" /> iPhone Avg
              </div>
              <div className="mt-1.5 text-2xl font-semibold tabular-nums text-[#F5F5F7]">
                {fmtDur(summary.avgIphone)}
              </div>
            </div>
            <div className="rounded-xl bg-[#141416] border border-white/[0.08] p-4">
              <div className="text-[11px] font-mono uppercase text-[#8E8E93] flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-[#30D158]" /> Deep Work Avg
              </div>
              <div className="mt-1.5 text-2xl font-semibold tabular-nums text-[#30D158]">
                {fmtDur(summary.avgDeepWork)}
              </div>
            </div>
            <div className="rounded-xl bg-[#141416] border border-white/[0.08] p-4">
              <div className="text-[11px] font-mono uppercase text-[#8E8E93] flex items-center gap-1.5">
                <Moon className="w-3.5 h-3.5 text-[#FF9F0A]" /> Late Night Avg
              </div>
              <div className="mt-1.5 text-2xl font-semibold tabular-nums text-[#FF9F0A]">
                {fmtDur(summary.avgLateNight)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="rounded-xl bg-[#141416] border border-white/[0.08] p-5">
              <h2 className="text-sm font-semibold text-[#F5F5F7] mb-4">
                Daily Mac vs iPhone Hours
              </h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartDaily}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="day" stroke="#8E8E93" fontSize={11} />
                    <YAxis stroke="#8E8E93" fontSize={11} unit="h" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#1C1C1E',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="macHrs" name="Mac (h)" stackId="a" fill="#818CF8" />
                    <Bar dataKey="iphoneHrs" name="iPhone (h)" stackId="a" fill="#38BDF8" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="rounded-xl bg-[#141416] border border-white/[0.08] p-5">
              <h2 className="text-sm font-semibold text-[#F5F5F7] mb-4">
                Circadian Hourly Profile (Avg Mins / Hour)
              </h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={hourlyByHour}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="hour" stroke="#8E8E93" fontSize={10} interval={3} />
                    <YAxis stroke="#8E8E93" fontSize={11} unit="m" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#1C1C1E',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="macMins" name="Mac (m)" stackId="h" fill="#818CF8" />
                    <Bar dataKey="iphoneMins" name="iPhone (m)" stackId="h" fill="#38BDF8" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          <section className="rounded-xl bg-[#141416] border border-white/[0.08] p-5">
            <h2 className="text-sm font-semibold text-[#F5F5F7] mb-3">
              Top Applications ({days === 365 ? 'All Time' : `Last ${days} Days`})
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {(data?.apps ?? []).slice(0, 20).map((app, i) => (
                <div
                  key={`${app.device}-${app.app_name}-${i}`}
                  className="flex items-center justify-between rounded-lg bg-[#1C1C1E]/60 px-3 py-2 text-xs"
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.06] text-[#8E8E93]">
                      {app.device}
                    </span>
                    <span className="font-medium text-[#F5F5F7] truncate">{app.app_name}</span>
                    <span className="text-[10px] text-[#8E8E93]">{app.category}</span>
                  </div>
                  <span className="shrink-0 font-mono text-[#0A84FF]">
                    {fmtDur(app.duration_s)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
