'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, Clock, Heart, Moon, Pill, Trophy } from 'lucide-react';
import {
  CHART_AXIS_STROKE,
  CHART_COLORS,
  CHART_GRID_STROKE,
  CHART_TICK_FILL,
  CHART_TOOLTIP_STYLE,
} from '@/components/ui/ChartTheme';
import { EmptyState } from '@/components/ui/DataState';
import { MetricTile } from '@/components/ui/MetricTile';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Surface } from '@/components/ui/Surface';
import type { SleepLabData } from '@/lib/ui/telemetry-queries';
import { formatDurationSeconds } from '@/lib/utils';

const STAGE_LABEL: Record<number, string> = {
  1: 'Deep',
  2: 'Light',
  3: 'REM',
  4: 'Awake',
};

const MOVEMENT_LABEL: Record<number, string> = {
  1: 'Still',
  2: 'Restless',
  3: 'Tossing',
  4: 'Active',
};

function getLondonHour(iso: string): number | null {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  const raw = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    hour: '2-digit',
    hour12: false,
  }).format(dt);
  const h = Number.parseInt(raw, 10);
  return Number.isFinite(h) ? h % 24 : null;
}

function buildSleepAutopsy(
  night: NonNullable<SleepLabData['selectedNight']>,
  bedtimeSerum: number,
  bedtimeCaffeine: number,
): { tone: 'emerald' | 'amber' | 'rose'; headline: string; detail: string } {
  const drivers: Array<{ severity: number; label: string }> = [];

  if (bedtimeSerum > 60) {
    drivers.push({ severity: 3, label: `High Bedtime Serum (${bedtimeSerum.toFixed(1)} ng/mL)` });
  } else if (bedtimeSerum > 25) {
    drivers.push({ severity: 2, label: `Elevated Bedtime Serum (${bedtimeSerum.toFixed(1)} ng/mL)` });
  }

  if (bedtimeCaffeine > 40) {
    drivers.push({ severity: 2, label: `Elevated Bedtime Caffeine (${Math.round(bedtimeCaffeine)} mg)` });
  }

  const onsetHour = getLondonHour(night.bedtimeStart);
  if (onsetHour !== null && onsetHour >= 1 && onsetHour < 6) {
    drivers.push({
      severity: 2,
      label: `Late Sleep Onset (${formatClockTime(night.bedtimeStart)})`,
    });
  }

  if (night.efficiency !== null && night.efficiency < 80) {
    drivers.push({ severity: 3, label: `Low Efficiency (${night.efficiency}%)` });
  }

  if (night.totalSleepDuration !== null && night.totalSleepDuration < 6.5 * 3600) {
    drivers.push({
      severity: 2,
      label: `Short Duration (${formatDurationSeconds(night.totalSleepDuration)})`,
    });
  }

  if (drivers.length === 0) {
    return {
      tone: 'emerald',
      headline: 'Nominal Recovery Night',
      detail: 'Bedtime clearance, sleep onset, and efficiency remained within target thresholds.',
    };
  }

  drivers.sort((a, b) => b.severity - a.severity);
  const topDrivers = drivers.slice(0, 2);
  const maxSeverity = topDrivers[0].severity;

  return {
    tone: maxSeverity >= 3 ? 'rose' : 'amber',
    headline: topDrivers.map((d) => d.label).join(' · '),
    detail: 'Primary nocturnal recovery drivers identified for this sleep episode.',
  };
}

function formatClockTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso.slice(11, 16);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(dt);
}

export function SleepLabClient({ data }: { data: SleepLabData }) {
  const router = useRouter();
  const night = data.selectedNight;

  const hypnogramData = useMemo(() => {
    if (!night?.sleepPhase30Sec) return [];
    const phases = night.sleepPhase30Sec;
    const movements = night.movement30Sec ?? '';
    const startMs = Date.parse(night.bedtimeStart);
    const out: Array<{
      index: number;
      time: string;
      stage: number;
      stageName: string;
      movement: number;
      movementName: string;
    }> = [];

    for (let i = 0; i < phases.length; i++) {
      const stageCode = Number(phases[i]);
      const moveCode = movements[i] ? Number(movements[i]) : 1;
      const validStage = stageCode >= 1 && stageCode <= 4 ? stageCode : 2;
      const validMove = moveCode >= 1 && moveCode <= 4 ? moveCode : 1;
      const tIso = Number.isNaN(startMs)
        ? `${i}`
        : new Date(startMs + i * 30_000).toISOString();
      out.push({
        index: i,
        time: Number.isNaN(startMs) ? `${Math.round(i * 0.5)}m` : formatClockTime(tIso),
        stage: validStage,
        stageName: STAGE_LABEL[validStage] ?? 'Light',
        movement: validMove - 1,
        movementName: MOVEMENT_LABEL[validMove] ?? 'Still',
      });
    }
    return out;
  }, [night]);

  const hrHrvSeries = useMemo(() => {
    if (!night) {
      return {
        points: [],
        sampleMinHr: null as number | null,
        nadirTime: null as string | null,
      };
    }
    const hrItems = night.heartRate?.items ?? [];
    const hrInterval = night.heartRate?.interval ?? 300;
    const hrStartMs = Date.parse(night.heartRate?.timestamp ?? night.bedtimeStart);

    const hrvItems = night.hrv?.items ?? [];
    const hrvInterval = night.hrv?.interval ?? 300;
    const hrvStartMs = Date.parse(night.hrv?.timestamp ?? night.bedtimeStart);

    const maxLen = Math.max(hrItems.length, hrvItems.length);
    const points: Array<{
      time: string;
      hr: number | null;
      hrv: number | null;
    }> = [];

    let sampleMinHr: number | null = null;
    let nadirTime: string | null = null;

    for (let i = 0; i < maxLen; i++) {
      const hrVal = typeof hrItems[i] === 'number' ? hrItems[i] : null;
      const hrvVal = typeof hrvItems[i] === 'number' ? hrvItems[i] : null;
      const tMs = !Number.isNaN(hrStartMs)
        ? hrStartMs + i * hrInterval * 1000
        : hrvStartMs + i * hrvInterval * 1000;
      const label = !Number.isNaN(tMs)
        ? formatClockTime(new Date(tMs).toISOString())
        : `${i * 5}m`;

      if (hrVal !== null && (sampleMinHr === null || hrVal < sampleMinHr)) {
        sampleMinHr = hrVal;
        nadirTime = label;
      }

      points.push({
        time: label,
        hr: hrVal,
        hrv: hrvVal,
      });
    }

    return { points, sampleMinHr, nadirTime };
  }, [night]);

  if (!night) {
    const sleepExtremeKeys = new Set([
    'oura_sleep_score',
    'full_night_duration',
    'nocturnal_hrv',
    'nadir_heart_rate',
  ]);
  const sleepExtremePairs = (data.extremes?.pairs ?? []).filter((p) =>
    sleepExtremeKeys.has(p.metricKey),
  );

  return (
      <EmptyState
        icon={<Moon className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />}
        title="No Sleep Epochs Ingested Yet"
        description="Run an Oura historical backfill or wait for your next sleep webhook to inspect 30-second hypnograms, 5-minute HRV traces, and bedtime pharmacokinetic clearance."
      />
    );
  }

  const totalStagesSec =
    (night.deepSleepDuration ?? 0) +
    (night.remSleepDuration ?? 0) +
    (night.lightSleepDuration ?? 0) +
    (night.awakeTime ?? 0);

  const stageBreakdown = [
    {
      label: 'Deep (SWS)',
      sec: night.deepSleepDuration ?? 0,
      color: CHART_COLORS.cobalt,
    },
    {
      label: 'REM',
      sec: night.remSleepDuration ?? 0,
      color: CHART_COLORS.emerald,
    },
    {
      label: 'Light',
      sec: night.lightSleepDuration ?? 0,
      color: '#64748b',
    },
    {
      label: 'Awake',
      sec: night.awakeTime ?? 0,
      color: CHART_COLORS.amber,
    },
  ];

  const bedtimeSerum = data.bedtimePk?.bedtimeSerumNgMl ?? 0;
  const bedtimeCaffeine = data.bedtimeCaffeineMg ?? 0;
  const serumTone =
    bedtimeSerum > 25 ? 'rose' : bedtimeSerum > 12 ? 'amber' : 'emerald';
  const serumLabel =
    bedtimeSerum > 25 ? 'High' : bedtimeSerum > 12 ? 'Moderate' : 'Low';
  const autopsy = buildSleepAutopsy(night, bedtimeSerum, bedtimeCaffeine);

  const sleepExtremeKeys = new Set([
    'oura_sleep_score',
    'full_night_duration',
    'nocturnal_hrv',
    'nadir_heart_rate',
  ]);
  const sleepExtremePairs = (data.extremes?.pairs ?? []).filter((p) =>
    sleepExtremeKeys.has(p.metricKey),
  );

  return (
    <div className="space-y-6">
      {/* Night Selector Masthead */}
      <Surface variant="primary" padding="md">
        <SectionHeader
          as="h1"
          title="High-Resolution Sleep Lab"
          meta={
            <span
              translate="no"
              className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-[#16181c] border border-white/[0.08] text-[#a1a1aa]"
            >
              {night.sleepAlgorithmVersion ?? 'v2'} · {night.type ?? 'sleep'}
            </span>
          }
          subtitle={
            <span className="font-mono tabular-nums">
              {night.day} · {formatClockTime(night.bedtimeStart)} →{' '}
              {formatClockTime(night.bedtimeEnd)} · Time in bed:{' '}
              {formatDurationSeconds(night.timeInBed)}
            </span>
          }
          actions={
            <div className="flex items-center gap-2">
              <label
                htmlFor="night-select"
                className="text-xs text-[#a1a1aa] font-medium whitespace-nowrap"
              >
                Select Night
              </label>
              <select
                id="night-select"
                name="selectedNight"
                value={night.id}
                onChange={(e) =>
                  router.push(`/sleep?night=${encodeURIComponent(e.target.value)}`)
                }
                className="rounded-lg bg-[#16181c] border border-white/[0.12] px-3 py-1.5 text-xs font-mono tabular-nums text-[#f4f4f5] focus-visible:outline-2 focus-visible:outline-[#93c5fd]/80"
              >
                {data.nights.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.day} ({n.type ?? 'sleep'}) · {formatDurationSeconds(n.totalSleepDuration)} · HRV{' '}
                    {n.averageHrv ?? '—'}ms
                  </option>
                ))}
              </select>
            </div>
          }
        />
      </Surface>

      {/* Key Nocturnal Metrics & Bedtime Serum Callout */}
      <section aria-label="Nocturnal metrics" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <MetricTile
          label="Total Sleep & Efficiency"
          value={formatDurationSeconds(night.totalSleepDuration)}
          metaLeft={`Efficiency ${night.efficiency ?? '—'}%`}
          metaRight={`Latency ${night.latency !== null ? `${Math.round(night.latency / 60)}m` : '—'}`}
        />

        <MetricTile
          label="eCore 30s Nadir HR"
          icon={<Heart className="w-3.5 h-3.5 text-rose-300" strokeWidth={1.5} aria-hidden="true" />}
          value={night.lowestHeartRate ?? '—'}
          unit="bpm (30s eCore)"
          valueClassName="text-emerald-300"
          metaLeft={`5m min: ${hrHrvSeries.sampleMinHr ?? '—'} bpm${
            hrHrvSeries.nadirTime ? ` @ ${hrHrvSeries.nadirTime}` : ''
          }`}
          metaRight={`Avg ${night.averageHeartRate ? night.averageHeartRate.toFixed(1) : '—'} bpm`}
        />

        <MetricTile
          label="Autonomic HRV & Respiration"
          value={night.averageHrv ?? '—'}
          unit="ms RMSSD"
          valueClassName="text-[#93c5fd]"
          metaLeft={`Resp ${night.averageBreath !== null ? `${night.averageBreath.toFixed(1)} br/m` : '—'}`}
          metaRight={`Restless ${night.restlessPeriods ?? '—'}`}
        />

        <MetricTile
          variant="ice"
          label="Bedtime Serum Concentration"
          icon={<Pill className="w-3.5 h-3.5 text-[#93c5fd]" strokeWidth={1.5} aria-hidden="true" />}
          value={data.bedtimePk ? data.bedtimePk.bedtimeSerumNgMl.toFixed(2) : '0.00'}
          unit="ng/mL"
          valueClassName={
            bedtimeSerum > 25
              ? 'text-rose-300'
              : bedtimeSerum > 12
                ? 'text-amber-300'
                : 'text-emerald-300'
          }
          badge={
            <StatusBadge tone={serumTone} showIcon={false} className="text-[10px]">
              {serumLabel}
            </StatusBadge>
          }
          metaLeft={
            data.bedtimePk?.hoursSinceLastDose !== null &&
            data.bedtimePk?.hoursSinceLastDose !== undefined
              ? `Last dose ${data.bedtimePk.hoursSinceLastDose.toFixed(1)}h prior`
              : 'None in 72h'
          }
          metaRight={`24h load ${data.bedtimePk?.totalDailyMg ?? 0} mg`}
        />
      </section>

      {/* Automated 1-Line Sleep Autopsy Banner */}
      <Surface
        variant={autopsy.tone === 'emerald' ? 'primary' : autopsy.tone}
        padding="sm"
        className={
          autopsy.tone === 'emerald'
            ? 'border-emerald-400/25 bg-emerald-400/[0.04]'
            : undefined
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Activity
              className={
                autopsy.tone === 'rose'
                  ? 'w-3.5 h-3.5 text-rose-300 shrink-0'
                  : autopsy.tone === 'amber'
                    ? 'w-3.5 h-3.5 text-amber-300 shrink-0'
                    : 'w-3.5 h-3.5 text-emerald-300 shrink-0'
              }
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <span className="font-mono uppercase tracking-wider text-[11px] text-[#a1a1aa] shrink-0">
              Sleep Autopsy:
            </span>
            <span className="font-semibold text-[#f4f4f5] truncate">
              {autopsy.headline}
            </span>
          </div>
          <span className="text-[11px] text-[#71717a]">{autopsy.detail}</span>
        </div>
      </Surface>

      {/* Stage Proportion Strip */}
      <Surface variant="primary" padding="md">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-semibold text-[#f4f4f5]">
            Sleep Stage Architecture
          </h2>
          <span className="text-xs font-mono tabular-nums text-[#71717a]">
            {formatDurationSeconds(totalStagesSec)} total epoch span
          </span>
        </div>

        <div
          role="img"
          aria-label={`Sleep stage split: ${stageBreakdown
            .map((s) => `${s.label} ${formatDurationSeconds(s.sec)}`)
            .join(', ')}`}
          className="h-2.5 rounded-full overflow-hidden flex bg-[#16181c] border border-white/[0.06]"
        >
          {stageBreakdown.map((st) => {
            const pct = totalStagesSec > 0 ? (st.sec / totalStagesSec) * 100 : 0;
            const sleepExtremeKeys = new Set([
    'oura_sleep_score',
    'full_night_duration',
    'nocturnal_hrv',
    'nadir_heart_rate',
  ]);
  const sleepExtremePairs = (data.extremes?.pairs ?? []).filter((p) =>
    sleepExtremeKeys.has(p.metricKey),
  );

  return (
              <div
                key={st.label}
                style={{ width: `${pct}%`, backgroundColor: st.color }}
                title={`${st.label}: ${formatDurationSeconds(st.sec)} (${pct.toFixed(1)}%)`}
              />
            );
          })}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3.5">
          {stageBreakdown.map((st) => {
            const pct = totalStagesSec > 0 ? (st.sec / totalStagesSec) * 100 : 0;
            const sleepExtremeKeys = new Set([
    'oura_sleep_score',
    'full_night_duration',
    'nocturnal_hrv',
    'nadir_heart_rate',
  ]);
  const sleepExtremePairs = (data.extremes?.pairs ?? []).filter((p) =>
    sleepExtremeKeys.has(p.metricKey),
  );

  return (
              <div
                key={st.label}
                className="flex items-center justify-between gap-2 rounded-lg bg-[#16181c] border border-white/[0.06] px-2.5 py-2 text-xs"
              >
                <span className="flex items-center gap-1.5 text-[#a1a1aa]">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: st.color }}
                    aria-hidden="true"
                  />
                  {st.label}
                </span>
                <span className="font-mono tabular-nums text-[#f4f4f5]">
                  {formatDurationSeconds(st.sec)} ({pct.toFixed(0)}%)
                </span>
              </div>
            );
          })}
        </div>
      </Surface>

      {/* 30-Second Hypnogram + 30-Second Movement Overlay */}
      <Surface variant="primary" padding="md">
        <SectionHeader
          title="30-Second Hypnogram & Movement Overlay"
          subtitle={
            <>
              Raw 30s staging (
              <code translate="no" className="font-mono text-[#a1a1aa]">
                sleep_phase_30_sec
              </code>
              ) with synchronised 30s accelerometry movement bars (
              <code translate="no" className="font-mono text-[#a1a1aa]">
                movement_30_sec
              </code>
              ).
            </>
          }
          actions={
            <div className="flex items-center gap-3 text-[11px] font-mono text-[#a1a1aa]">
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#93c5fd]" aria-hidden="true" />
                Sleep Stage
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-[#e5a93b]/60 rounded-xs" aria-hidden="true" />
                Movement (0–3)
              </span>
            </div>
          }
          className="mb-4"
        />

        <div className="h-72">
          {hypnogramData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={hypnogramData}
                margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
              >
                <CartesianGrid stroke={CHART_GRID_STROKE} vertical={false} />
                <XAxis
                  dataKey="time"
                  tick={{ fill: CHART_TICK_FILL, fontSize: 10 }}
                  minTickGap={40}
                  stroke={CHART_AXIS_STROKE}
                />
                <YAxis
                  yAxisId="stage"
                  domain={[0.5, 4.3]}
                  ticks={[1, 2, 3, 4]}
                  tickFormatter={(v) => STAGE_LABEL[v] ?? ''}
                  tick={{ fill: '#a1a1aa', fontSize: 11 }}
                  stroke={CHART_AXIS_STROKE}
                  width={50}
                />
                <YAxis
                  yAxisId="move"
                  orientation="right"
                  domain={[0, 5]}
                  ticks={[0, 1, 2, 3]}
                  tick={{ fill: CHART_TICK_FILL, fontSize: 10 }}
                  stroke={CHART_AXIS_STROKE}
                  width={26}
                />
                <Tooltip
                  cursor={{ stroke: 'rgba(255,255,255,0.16)', strokeWidth: 1 }}
                  contentStyle={CHART_TOOLTIP_STYLE}
                  formatter={(val, name) => {
                    if (name === 'stage') {
                      return [STAGE_LABEL[Number(val)] ?? String(val), 'Sleep Stage'];
                    }
                    return [MOVEMENT_LABEL[Number(val) + 1] ?? String(val), '30s Movement'];
                  }}
                />
                <Bar
                  yAxisId="move"
                  dataKey="movement"
                  fill="rgba(229, 169, 59, 0.5)"
                  barSize={2}
                  isAnimationActive={false}
                />
                <Area
                  yAxisId="stage"
                  type="stepAfter"
                  dataKey="stage"
                  stroke={CHART_COLORS.ice}
                  strokeWidth={1.5}
                  fill={CHART_COLORS.ice}
                  fillOpacity={0.12}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-xs font-mono text-[#71717a] border border-dashed border-white/[0.08] rounded-lg bg-[#0d0e10]">
              30-second hypnogram string not present on this sleep record
            </div>
          )}
        </div>
      </Surface>

      {/* 5-Minute Nocturnal HR & HRV + eCore Nadir Marker */}
      <Surface variant="primary" padding="md">
        <SectionHeader
          title="5-Minute Nocturnal Heart Rate & HRV Curves"
          subtitle={`Dashed green reference line marks Oura eCore 30-second nadir HR (${
            night.lowestHeartRate ?? '—'
          } bpm).`}
          actions={
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono">
              <span className="text-rose-300">— HR (bpm)</span>
              <span className="text-[#93c5fd]">— HRV (ms)</span>
              <span className="text-emerald-300">--- eCore Lowest HR</span>
            </div>
          }
          className="mb-4"
        />

        <div className="h-72">
          {hrHrvSeries.points.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={hrHrvSeries.points}
                margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
              >
                <CartesianGrid stroke={CHART_GRID_STROKE} vertical={false} />
                <XAxis
                  dataKey="time"
                  tick={{ fill: CHART_TICK_FILL, fontSize: 10 }}
                  minTickGap={24}
                  stroke={CHART_AXIS_STROKE}
                />
                <YAxis
                  yAxisId="hr"
                  domain={['auto', 'auto']}
                  tick={{ fill: CHART_COLORS.rose, fontSize: 10 }}
                  stroke={CHART_AXIS_STROKE}
                  width={38}
                />
                <YAxis
                  yAxisId="hrv"
                  orientation="right"
                  domain={['auto', 'auto']}
                  tick={{ fill: CHART_COLORS.ice, fontSize: 10 }}
                  stroke={CHART_AXIS_STROKE}
                  width={38}
                />
                <Tooltip
                  cursor={{ stroke: 'rgba(255,255,255,0.16)', strokeWidth: 1 }}
                  contentStyle={CHART_TOOLTIP_STYLE}
                />
                {night.lowestHeartRate !== null && (
                  <ReferenceLine
                    yAxisId="hr"
                    y={night.lowestHeartRate}
                    stroke={CHART_COLORS.emerald}
                    strokeDasharray="4 4"
                    label={{
                      value: `eCore 30s Min: ${night.lowestHeartRate} bpm`,
                      fill: CHART_COLORS.emerald,
                      fontSize: 10,
                      position: 'insideTopLeft',
                    }}
                  />
                )}
                <Line
                  yAxisId="hr"
                  type="monotone"
                  dataKey="hr"
                  name="Heart Rate (bpm)"
                  stroke={CHART_COLORS.rose}
                  strokeWidth={1.75}
                  dot={false}
                  connectNulls
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="hrv"
                  type="monotone"
                  dataKey="hrv"
                  name="HRV (ms)"
                  stroke={CHART_COLORS.ice}
                  strokeWidth={1.75}
                  dot={false}
                  connectNulls
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-xs font-mono text-[#71717a] border border-dashed border-white/[0.08] rounded-lg bg-[#0d0e10]">
              5-minute HR/HRV sample arrays unavailable for this period
            </div>
          )}
        </div>
      </Surface>

      {/* Bottom Grid: Nocturnal Serum Washout & 14-Day Sleep Debt */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <Surface variant="primary" padding="md">
          <SectionHeader
            title="Nocturnal Pharmacokinetic Washout"
            subtitle={
              <>
                Bateman stimulant decay (ng/mL) &amp; caffeine washout (mg) from{' '}
                <code translate="no" className="font-mono text-[#a1a1aa]">
                  bedtime_start
                </code>{' '}
                through wake
              </>
            }
            actions={
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums">
                <span className="text-[#93c5fd]">
                  — Serum: {bedtimeSerum.toFixed(2)} ng/mL
                </span>
                <span className="text-amber-300">
                  — Caffeine: {Math.round(bedtimeCaffeine)} mg
                </span>
              </div>
            }
            className="mb-3"
          />

          <div className="h-52">
            {data.nocturnalPkCurve.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={data.nocturnalPkCurve.map((p) => ({
                    time: formatClockTime(p.timestamp),
                    serumNgMl: p.serumNgMl,
                    caffeineMg: p.caffeineMg,
                  }))}
                >
                  <CartesianGrid stroke={CHART_GRID_STROKE} vertical={false} />
                  <XAxis
                    dataKey="time"
                    tick={{ fill: CHART_TICK_FILL, fontSize: 10 }}
                    stroke={CHART_AXIS_STROKE}
                    minTickGap={24}
                  />
                  <YAxis
                    yAxisId="serum"
                    tick={{ fill: CHART_COLORS.ice, fontSize: 10 }}
                    stroke={CHART_AXIS_STROKE}
                    width={36}
                  />
                  <YAxis
                    yAxisId="caffeine"
                    orientation="right"
                    tick={{ fill: CHART_COLORS.amber, fontSize: 10 }}
                    stroke={CHART_AXIS_STROKE}
                    width={36}
                  />
                  <Tooltip
                    cursor={{ stroke: 'rgba(255,255,255,0.16)', strokeWidth: 1 }}
                    contentStyle={CHART_TOOLTIP_STYLE}
                    formatter={(v, name) => {
                      if (name === 'Caffeine (mg)') {
                        return [`${Number(v).toFixed(1)} mg`, 'Caffeine'];
                      }
                      return [`${Number(v).toFixed(2)} ng/mL`, 'Stimulant Serum'];
                    }}
                  />
                  <Area
                    yAxisId="serum"
                    type="monotone"
                    dataKey="serumNgMl"
                    name="Stimulant Serum (ng/mL)"
                    stroke={CHART_COLORS.ice}
                    fill={CHART_COLORS.ice}
                    fillOpacity={0.14}
                    strokeWidth={1.75}
                    isAnimationActive={false}
                  />
                  <Line
                    yAxisId="caffeine"
                    type="monotone"
                    dataKey="caffeineMg"
                    name="Caffeine (mg)"
                    stroke={CHART_COLORS.amber}
                    strokeWidth={1.75}
                    dot={false}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs font-mono text-[#71717a] border border-dashed border-white/[0.08] rounded-lg bg-[#0d0e10]">
                No sleep window timestamps available
              </div>
            )}
          </div>

          {data.bedtimePk && data.bedtimePk.activeDoses.length > 0 && (
            <div className="mt-3 pt-3 border-t border-white/[0.08] space-y-1.5">
              {data.bedtimePk.activeDoses.map((dose, idx) => (
                <div
                  key={`${dose.doseId}-${idx}`}
                  className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#a1a1aa]"
                >
                  <span translate="no">
                    {dose.doseId} ({dose.mg}mg {dose.drugType}) · −{dose.hoursElapsed}h
                  </span>
                  <span className="text-[#f4f4f5]">{dose.contributionNgMl.toFixed(2)} ng/mL</span>
                </div>
              ))}
            </div>
          )}
        </Surface>

        <Surface variant="primary" padding="md">
          <SectionHeader
            title="14-Day Sleep Debt Tracker"
            icon={<Clock className="w-4 h-4 text-amber-300" strokeWidth={1.5} aria-hidden="true" />}
            subtitle={`Nightly surplus/deficit vs. ${data.sleepDebt14d.targetHoursPerNight}h baseline target`}
            actions={
              <StatusBadge
                tone={
                  data.sleepDebt14d.cumulativeDebtHours > 5
                    ? 'rose'
                    : data.sleepDebt14d.cumulativeDebtHours > 0
                      ? 'amber'
                      : 'emerald'
                }
              >
                Net Debt: {data.sleepDebt14d.cumulativeDebtHours >= 0 ? '+' : '−'}
                {Math.abs(data.sleepDebt14d.cumulativeDebtHours).toFixed(1)}h
              </StatusBadge>
            }
            className="mb-3"
          />

          <div className="h-52">
            {data.sleepDebt14d.nightlySeries.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.sleepDebt14d.nightlySeries}>
                  <CartesianGrid stroke={CHART_GRID_STROKE} vertical={false} />
                  <XAxis
                    dataKey="day"
                    tickFormatter={(d) => String(d).slice(5)}
                    tick={{ fill: CHART_TICK_FILL, fontSize: 10 }}
                    stroke={CHART_AXIS_STROKE}
                  />
                  <YAxis
                    tick={{ fill: CHART_TICK_FILL, fontSize: 10 }}
                    stroke={CHART_AXIS_STROKE}
                    width={36}
                  />
                  <ReferenceLine y={0} stroke="rgba(255,255,255,0.2)" />
                  <Tooltip
                    cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                    contentStyle={CHART_TOOLTIP_STYLE}
                    formatter={(v) => [
                      `${Number(v) >= 0 ? '+' : '−'}${Math.abs(Number(v)).toFixed(2)}h`,
                      'Delta vs 8h',
                    ]}
                  />
                  <Bar dataKey="deltaHours" radius={[2, 2, 0, 0]} isAnimationActive={false}>
                    {data.sleepDebt14d.nightlySeries.map((entry) => (
                      <Cell
                        key={entry.day}
                        fill={entry.deltaHours >= 0 ? CHART_COLORS.emerald : CHART_COLORS.rose}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs font-mono text-[#71717a] border border-dashed border-white/[0.08] rounded-lg bg-[#0d0e10]">
                Insufficient nights to compute sleep debt
              </div>
            )}
          </div>
        </Surface>
      </div>

      {/* All-Time Sleep & Recovery Extremes Strip */}
      {sleepExtremePairs.length > 0 && (
        <Surface variant="primary" padding="md" className="space-y-3">
          <SectionHeader
            title="All-Time Sleep &amp; Recovery Extremes"
            icon={<Trophy className="w-4 h-4 text-emerald-300" strokeWidth={1.5} aria-hidden="true" />}
            subtitle={data.extremes?.fullNightRule}
            actions={
              <Link
                href="/insights"
                className="text-xs font-medium text-[#93c5fd] hover:underline whitespace-nowrap"
              >
                Full records table
              </Link>
            }
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            {sleepExtremePairs.map((pair) => (
              <div
                key={pair.metricKey}
                className="rounded-lg bg-[#16181c] border border-white/[0.08] p-3 space-y-2 min-w-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#a1a1aa] truncate">
                    {pair.label}
                  </span>
                  <span className="text-[10px] font-mono tabular-nums text-[#71717a] shrink-0">
                    {pair.totalDays}d
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <Link
                    href={`/sleep?day=${encodeURIComponent(pair.best.day)}`}
                    className="rounded-md bg-[#111214] border border-emerald-400/20 hover:border-emerald-400/45 px-2.5 py-1.5 transition-colors duration-150 min-w-0"
                  >
                    <div className="text-[10px] uppercase tracking-wider text-[#71717a]">Best</div>
                    <div className="font-mono tabular-nums font-semibold text-emerald-300 truncate mt-0.5">
                      {pair.best.value}
                    </div>
                    <div className="text-[10px] font-mono tabular-nums text-[#93c5fd] truncate">
                      {pair.best.day}
                    </div>
                  </Link>
                  <Link
                    href={`/sleep?day=${encodeURIComponent(pair.worst.day)}`}
                    className="rounded-md bg-[#111214] border border-amber-400/20 hover:border-amber-400/45 px-2.5 py-1.5 transition-colors duration-150 min-w-0"
                  >
                    <div className="text-[10px] uppercase tracking-wider text-[#71717a]">Worst</div>
                    <div className="font-mono tabular-nums font-semibold text-amber-300 truncate mt-0.5">
                      {pair.worst.value}
                    </div>
                    <div className="text-[10px] font-mono tabular-nums text-[#93c5fd] truncate">
                      {pair.worst.day}
                    </div>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </Surface>
      )}
    </div>
  );
}
