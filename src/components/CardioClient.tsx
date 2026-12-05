'use client';

import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { Activity, HeartPulse, Wind } from 'lucide-react';
import {
  CHART_AXIS_STROKE,
  CHART_COLORS,
  CHART_GRID_STROKE,
  CHART_TICK_FILL,
  CHART_TOOLTIP_STYLE,
} from '@/components/ui/ChartTheme';
import { MetricTile } from '@/components/ui/MetricTile';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Surface } from '@/components/ui/Surface';
import type { CardioTelemetryData } from '@/lib/ui/telemetry-queries';

const SOURCE_COLORS: Record<string, string> = {
  sleep: CHART_COLORS.ice,
  rest: CHART_COLORS.emerald,
  awake: CHART_COLORS.slate,
  workout: CHART_COLORS.rose,
  session: CHART_COLORS.cobalt,
  live: CHART_COLORS.amber,
};

export function CardioClient({ data }: { data: CardioTelemetryData }) {
  const router = useRouter();

  const latestCardio = data.cardioSeries[data.cardioSeries.length - 1] ?? null;
  const latestVo2 = data.vo2MaxSeries[data.vo2MaxSeries.length - 1] ?? null;
  const latestSpo2 = data.spo2Series[data.spo2Series.length - 1] ?? null;

  const vascularDelta =
    latestCardio?.vascularAge !== null &&
    latestCardio?.vascularAge !== undefined &&
    data.chronologicalAge !== null
      ? latestCardio.vascularAge - data.chronologicalAge
      : null;

  const hrBySource = useMemo(() => {
    const groups: Record<
      string,
      Array<{ timeMin: number; timeLabel: string; bpm: number; source: string }>
    > = {
      sleep: [],
      rest: [],
      awake: [],
      workout: [],
      session: [],
      live: [],
    };

    for (const s of data.heartrateSamples) {
      const dt = new Date(s.timestamp);
      const timeMin = dt.getUTCHours() * 60 + dt.getUTCMinutes();
      const timeLabel = s.timestamp.slice(11, 16);
      const bucket = groups[s.source] ?? groups.awake;
      bucket.push({
        timeMin,
        timeLabel,
        bpm: s.bpm,
        source: s.source,
      });
    }

    return groups;
  }, [data.heartrateSamples]);

  const formatMinutesClock = (mins: number) => {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        as="h1"
        title="Cardiovascular & Autonomic Telemetry"
        subtitle="Longitudinal pulse wave velocity, vascular age divergence, VO₂ Max, nocturnal SpO₂, and discrete 24-hour heart rate resolution."
      />

      {/* Top KPI Cards */}
      <section aria-label="Cardiovascular summary metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <MetricTile
          label="Pulse Wave Velocity"
          value={
            latestCardio?.pulseWaveVelocity !== null &&
            latestCardio?.pulseWaveVelocity !== undefined
              ? latestCardio.pulseWaveVelocity.toFixed(2)
              : '—'
          }
          unit="m/s"
          valueClassName="text-[#93c5fd]"
          metaLeft="Latest reading"
          metaRight={latestCardio?.day ?? '—'}
        />

        <MetricTile
          label="Vascular vs. Chronological Age"
          value={latestCardio?.vascularAge ?? '—'}
          unit={`yrs vs ${data.chronologicalAge ?? '—'} chrono`}
          badge={
            vascularDelta !== null ? (
              <StatusBadge
                tone={vascularDelta <= 0 ? 'emerald' : 'amber'}
                showIcon={false}
              >
                {vascularDelta >= 0 ? '+' : '−'}
                {Math.abs(vascularDelta)}y
              </StatusBadge>
            ) : null
          }
          metaLeft="Vascular delta"
          metaRight={
            vascularDelta !== null
              ? `${vascularDelta >= 0 ? '+' : '−'}${Math.abs(vascularDelta)} years`
              : 'Chrono age pending'
          }
        />

        <MetricTile
          label="Cardio Capacity (VO₂ Max)"
          icon={<Activity className="w-3.5 h-3.5 text-emerald-300" strokeWidth={1.5} aria-hidden="true" />}
          value={latestVo2?.vo2Max ?? '—'}
          unit="mL/kg/min"
          valueClassName="text-emerald-300"
          metaLeft="Updated"
          metaRight={latestVo2?.day ?? '—'}
        />

        <MetricTile
          label="Nocturnal SpO₂ & BDI"
          icon={<Wind className="w-3.5 h-3.5 text-amber-300" strokeWidth={1.5} aria-hidden="true" />}
          value={
            latestSpo2?.spo2Average !== null &&
            latestSpo2?.spo2Average !== undefined
              ? `${latestSpo2.spo2Average.toFixed(1)}%`
              : '—'
          }
          unit={`BDI ${latestSpo2?.breathingDisturbanceIndex ?? '—'}`}
          metaLeft="Recorded"
          metaRight={latestSpo2?.day ?? '—'}
        />
      </section>

      {/* Pulse Wave Velocity & Vascular Age + VO2 Max & SpO2 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <Surface variant="primary" padding="md">
          <SectionHeader
            title="Pulse Wave Velocity (m/s) & Vascular Age"
            subtitle="Arterial stiffness longitudinal trajectory"
            actions={
              <div className="flex items-center gap-3 text-[11px] font-mono">
                <span className="text-[#93c5fd]">— PWV</span>
                <span className="text-emerald-300">— Vascular Age</span>
              </div>
            }
            className="mb-3"
          />
          <div className="h-64">
            {data.cardioSeries.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={data.cardioSeries}>
                  <CartesianGrid stroke={CHART_GRID_STROKE} vertical={false} />
                  <XAxis
                    dataKey="day"
                    tick={{ fill: CHART_TICK_FILL, fontSize: 10 }}
                    stroke={CHART_AXIS_STROKE}
                    minTickGap={24}
                  />
                  <YAxis
                    yAxisId="pwv"
                    domain={['auto', 'auto']}
                    tick={{ fill: CHART_COLORS.ice, fontSize: 10 }}
                    stroke={CHART_AXIS_STROKE}
                    width={40}
                  />
                  <YAxis
                    yAxisId="age"
                    orientation="right"
                    domain={['auto', 'auto']}
                    tick={{ fill: CHART_COLORS.emerald, fontSize: 10 }}
                    stroke={CHART_AXIS_STROKE}
                    width={36}
                  />
                  <Tooltip
                    cursor={{ stroke: 'rgba(255,255,255,0.16)', strokeWidth: 1 }}
                    contentStyle={CHART_TOOLTIP_STYLE}
                  />
                  <Line
                    yAxisId="pwv"
                    type="monotone"
                    dataKey="pulseWaveVelocity"
                    name="PWV (m/s)"
                    stroke={CHART_COLORS.ice}
                    strokeWidth={1.75}
                    dot={false}
                    connectNulls
                    isAnimationActive={false}
                  />
                  <Line
                    yAxisId="age"
                    type="monotone"
                    dataKey="vascularAge"
                    name="Vascular Age (yrs)"
                    stroke={CHART_COLORS.emerald}
                    strokeWidth={1.5}
                    dot={false}
                    connectNulls
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs font-mono text-[#71717a] border border-dashed border-white/[0.08] rounded-lg bg-[#0d0e10]">
                No cardiovascular age telemetry synced yet
              </div>
            )}
          </div>
        </Surface>

        <div className="grid grid-rows-2 gap-3.5">
          <Surface variant="primary" padding="md">
            <h2 className="text-sm font-semibold text-[#f4f4f5] mb-2">
              VO₂ Max Trend (mL/kg/min)
            </h2>
            <div className="h-28">
              {data.vo2MaxSeries.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.vo2MaxSeries}>
                    <CartesianGrid stroke={CHART_GRID_STROKE} vertical={false} />
                    <XAxis
                      dataKey="day"
                      tick={{ fill: CHART_TICK_FILL, fontSize: 10 }}
                      stroke={CHART_AXIS_STROKE}
                      minTickGap={20}
                    />
                    <YAxis
                      domain={['auto', 'auto']}
                      tick={{ fill: CHART_COLORS.emerald, fontSize: 10 }}
                      stroke={CHART_AXIS_STROKE}
                      width={35}
                    />
                    <Tooltip
                      cursor={{ stroke: 'rgba(255,255,255,0.16)', strokeWidth: 1 }}
                      contentStyle={CHART_TOOLTIP_STYLE}
                    />
                    <Line
                      type="monotone"
                      dataKey="vo2Max"
                      name="VO₂ Max"
                      stroke={CHART_COLORS.emerald}
                      strokeWidth={1.75}
                      dot={{ r: 2, fill: CHART_COLORS.emerald }}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs font-mono text-[#71717a] border border-dashed border-white/[0.08] rounded-lg bg-[#0d0e10]">
                  Awaiting VO₂ Max estimates
                </div>
              )}
            </div>
          </Surface>

          <Surface variant="primary" padding="md">
            <h2 className="text-sm font-semibold text-[#f4f4f5] mb-2">
              SpO₂ Average (%) &amp; Breathing Disturbance Index
            </h2>
            <div className="h-28">
              {data.spo2Series.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={data.spo2Series}>
                    <CartesianGrid stroke={CHART_GRID_STROKE} vertical={false} />
                    <XAxis
                      dataKey="day"
                      tick={{ fill: CHART_TICK_FILL, fontSize: 10 }}
                      stroke={CHART_AXIS_STROKE}
                      minTickGap={20}
                    />
                    <YAxis
                      yAxisId="spo2"
                      domain={[90, 100]}
                      tick={{ fill: CHART_COLORS.ice, fontSize: 10 }}
                      stroke={CHART_AXIS_STROKE}
                      width={35}
                    />
                    <YAxis
                      yAxisId="bdi"
                      orientation="right"
                      domain={[0, 'auto']}
                      tick={{ fill: CHART_COLORS.amber, fontSize: 10 }}
                      stroke={CHART_AXIS_STROKE}
                      width={30}
                    />
                    <Tooltip
                      cursor={{ stroke: 'rgba(255,255,255,0.16)', strokeWidth: 1 }}
                      contentStyle={CHART_TOOLTIP_STYLE}
                    />
                    <Line
                      yAxisId="spo2"
                      type="monotone"
                      dataKey="spo2Average"
                      name="SpO₂ (%)"
                      stroke={CHART_COLORS.ice}
                      strokeWidth={1.75}
                      dot={false}
                      isAnimationActive={false}
                    />
                    <Line
                      yAxisId="bdi"
                      type="monotone"
                      dataKey="breathingDisturbanceIndex"
                      name="BDI"
                      stroke={CHART_COLORS.amber}
                      strokeWidth={1.5}
                      dot={false}
                      isAnimationActive={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs font-mono text-[#71717a] border border-dashed border-white/[0.08] rounded-lg bg-[#0d0e10]">
                  Awaiting SpO₂ nocturnal aggregates
                </div>
              )}
            </div>
          </Surface>
        </div>
      </div>

      {/* 24-Hour Discrete Heart Rate Explorer */}
      <Surface variant="primary" padding="md">
        <SectionHeader
          title="24-Hour Discrete Heart Rate Explorer"
          icon={<HeartPulse className="w-4 h-4 text-rose-300" strokeWidth={1.5} aria-hidden="true" />}
          subtitle={
            <>
              Discrete{' '}
              <code translate="no" className="font-mono text-[#a1a1aa]">
                oura_heartrate
              </code>{' '}
              samples by sensing context (
              <code translate="no" className="font-mono text-[#a1a1aa]">
                sleep, rest, awake, workout, session, live
              </code>
              ).
            </>
          }
          actions={
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-mono">
                {Object.entries(SOURCE_COLORS).map(([src, color]) => (
                  <span key={src} className="inline-flex items-center gap-1.5 text-[#a1a1aa]">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: color }}
                      aria-hidden="true"
                    />
                    <span translate="no">{src}</span>
                  </span>
                ))}
              </div>

              {data.availableHrDays.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <label htmlFor="hr-day-select" className="sr-only">
                    Select heart rate telemetry day
                  </label>
                  <select
                    id="hr-day-select"
                    name="heartrateDay"
                    value={data.selectedDay ?? ''}
                    onChange={(e) =>
                      router.push(`/cardio?day=${encodeURIComponent(e.target.value)}`)
                    }
                    className="rounded-lg bg-[#16181c] border border-white/[0.12] px-2.5 py-1.5 text-xs font-mono tabular-nums text-[#f4f4f5] focus-visible:outline-2 focus-visible:outline-[#93c5fd]/80"
                  >
                    {data.availableHrDays.map((day) => (
                      <option key={day} value={day}>
                        {day}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          }
          className="mb-4"
        />

        <div className="h-72">
          {data.heartrateSamples.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid stroke={CHART_GRID_STROKE} />
                <XAxis
                  type="number"
                  dataKey="timeMin"
                  domain={[0, 1440]}
                  ticks={[0, 180, 360, 540, 720, 900, 1080, 1260, 1440]}
                  tickFormatter={formatMinutesClock}
                  tick={{ fill: CHART_TICK_FILL, fontSize: 10 }}
                  stroke={CHART_AXIS_STROKE}
                  name="Time (UTC)"
                />
                <YAxis
                  type="number"
                  dataKey="bpm"
                  domain={['auto', 'auto']}
                  tick={{ fill: CHART_TICK_FILL, fontSize: 10 }}
                  stroke={CHART_AXIS_STROKE}
                  width={36}
                  name="BPM"
                />
                <ZAxis range={[18, 18]} />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3', stroke: 'rgba(255,255,255,0.2)' }}
                  contentStyle={CHART_TOOLTIP_STYLE}
                  formatter={(value, name) => {
                    if (name === 'Time (UTC)') {
                      return [formatMinutesClock(Number(value)), 'Time'];
                    }
                    return [`${value} bpm`, 'Heart Rate'];
                  }}
                />
                {Object.entries(hrBySource).map(([source, rows]) =>
                  rows.length > 0 ? (
                    <Scatter
                      key={source}
                      name={source}
                      data={rows}
                      fill={SOURCE_COLORS[source] ?? CHART_COLORS.slate}
                      isAnimationActive={false}
                    />
                  ) : null,
                )}
              </ScatterChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-xs font-mono text-[#71717a] border border-dashed border-white/[0.08] rounded-lg bg-[#0d0e10]">
              No discrete heart rate samples recorded for selected day
            </div>
          )}
        </div>
      </Surface>
    </div>
  );
}
