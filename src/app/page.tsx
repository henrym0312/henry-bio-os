import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Battery,
  BatteryCharging,
  CheckCircle2,
  FileText,
  Flame,
  HeartPulse,
  ListChecks,
  Moon,
  Pill,
  ShieldCheck,
} from 'lucide-react';
import { MetricSparklineCard } from '@/components/MetricSparklineCard';
import { CHART_COLORS } from '@/components/ui/ChartTheme';
import { MetricTile } from '@/components/ui/MetricTile';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Surface } from '@/components/ui/Surface';
import { getSleepAndAlertsOverview } from '@/lib/analytics/alerts';
import { getCommandOverviewData } from '@/lib/ui/telemetry-queries';
import { cn, formatDurationSeconds } from '@/lib/utils';

export const dynamic = 'force-dynamic';

const intFormatter = new Intl.NumberFormat('en-GB');

function scoreAccent(score: number | null): string {
  if (score === null) return 'text-[#71717a]';
  if (score >= 85) return 'text-emerald-300';
  if (score >= 70) return 'text-[#93c5fd]';
  if (score >= 55) return 'text-amber-300';
  return 'text-rose-300';
}

export default async function CommandOverviewPage() {
  const [data, alertOverview] = await Promise.all([
    getCommandOverviewData(),
    getSleepAndAlertsOverview(),
  ]);
  const activeAlerts = alertOverview.alerts;
  const { sleepPlan } = alertOverview;
  const { anomalies, kpis, sparklines } = data;

  const stressMins =
    kpis.stressHighSec !== null ? Math.round(kpis.stressHighSec / 60) : null;
  const recoveryMins =
    kpis.recoveryHighSec !== null ? Math.round(kpis.recoveryHighSec / 60) : null;
  const stressRatio =
    stressMins !== null && recoveryMins !== null && recoveryMins > 0
      ? (stressMins / recoveryMins).toFixed(2)
      : null;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <SectionHeader
        as="h1"
        title="Command Overview"
        subtitle="Real-time physiological state, 30-day Z-score anomaly surveillance, and cross-domain telemetry."
        actions={
          <>
            <span className="px-2.5 py-1.5 rounded-lg bg-[#111214] border border-white/[0.08] text-xs font-mono tabular-nums text-[#a1a1aa]">
              Latest Day:{' '}
              <span className="text-[#f4f4f5]">{data.latestDay ?? 'Pending Sync'}</span>
            </span>
            <Link
              href="/briefings"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-300/10 text-sky-300 border border-sky-300/25 hover:bg-sky-300/20 hover:border-sky-300/40 transition-colors duration-150 text-xs font-medium"
            >
              <FileText className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>AI Diagnostics</span>
            </Link>
          </>
        }
      />

      {/* Onboarding Banner if warehouse has no rows yet */}
      {!data.hasData && (
        <Surface variant="ice" padding="md" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-medium text-[#f4f4f5]">
              Telemetry Warehouse Ready for Synchronisation
            </p>
            <p className="text-xs text-[#a1a1aa] mt-1 leading-relaxed">
              {data.dbReady
                ? 'Connect your Oura Ring via OAuth2, register real-time webhooks, and trigger your historical backfill in Pipeline Control.'
                : 'Push the Drizzle PostgreSQL schema (npx drizzle-kit push) and connect your Oura account to begin ingesting telemetry.'}
            </p>
          </div>
          <Link
            href="/settings"
            className="shrink-0 inline-flex items-center justify-center px-3.5 py-2 rounded-lg bg-[#93c5fd] text-[#09090b] text-xs font-semibold hover:bg-[#bfdbfe] transition-colors duration-150"
          >
            Open Pipeline Control
          </Link>
        </Surface>
      )}

      {/* Active Threshold Alerts Strip */}
      {activeAlerts.length > 0 && (
        <Surface variant="amber" padding="md" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <StatusBadge tone="amber" mono={false}>
              Active Threshold Alerts ({activeAlerts.length})
            </StatusBadge>
            <span className="text-[11px] font-mono text-[#71717a]">
              4h push cooldown via <span translate="no">ntfy</span>
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {activeAlerts.map((a) => (
              <Link
                key={a.id}
                href={a.url.replace('https://bio.henrymilner.uk', '') || '/'}
                className={cn(
                  'rounded-lg p-3 border bg-[#16181c] hover:bg-[#1c1f24] transition-colors duration-150 block',
                  a.severity === 'critical'
                    ? 'border-rose-400/35 hover:border-rose-400/60'
                    : 'border-amber-400/30 hover:border-amber-400/55',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      'text-xs font-semibold',
                      a.severity === 'critical' ? 'text-rose-300' : 'text-amber-300',
                    )}
                  >
                    {a.title}
                  </span>
                  <StatusBadge
                    tone={a.severity === 'critical' ? 'rose' : 'amber'}
                    showIcon={false}
                    className="text-[10px] uppercase"
                  >
                    {a.severity}
                  </StatusBadge>
                </div>
                <p className="text-xs text-[#a1a1aa] mt-1 leading-relaxed">{a.message}</p>
              </Link>
            ))}
          </div>
        </Surface>
      )}

      {/* Nightly Sleep Target & 07:30 Wake Bedtime Planner */}
      <Surface variant="primary" padding="md" className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Moon className="w-4 h-4 text-[#93c5fd] shrink-0" strokeWidth={1.5} aria-hidden="true" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#f4f4f5]">
              Nightly Sleep &amp; Bedtime Target
            </h2>
            <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-md bg-[#16181c] border border-white/[0.08] text-[#a1a1aa]">
              Wake {sleepPlan.wakeTime} · Alert {sleepPlan.reminderTime} (−3h)
            </span>
          </div>
          <p className="text-xs text-[#a1a1aa] leading-relaxed">
            {sleepPlan.reasons.join(' · ')}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2.5 shrink-0 font-mono tabular-nums">
          <div className="px-3 py-2 rounded-lg bg-[#16181c] border border-white/[0.08]">
            <div className="text-[10px] text-[#71717a] uppercase tracking-wider">
              Min (“Okay”)
            </div>
            <div className="text-sm font-semibold text-[#f4f4f5] mt-1">
              {Math.floor(sleepPlan.minimumOkayMin / 60)}h{' '}
              {String(sleepPlan.minimumOkayMin % 60).padStart(2, '0')}m
            </div>
          </div>
          <div className="px-3 py-2 rounded-lg bg-[#16181c] border border-sky-300/25">
            <div className="text-[10px] text-sky-300 uppercase tracking-wider">
              Preferred
            </div>
            <div className="text-sm font-semibold text-[#f4f4f5] mt-1">
              {sleepPlan.recommendedSleepFormatted}
            </div>
          </div>
          <div className="px-3 py-2 rounded-lg bg-[#16181c] border border-emerald-400/25">
            <div className="text-[10px] text-emerald-300 uppercase tracking-wider">
              Bedtime
            </div>
            <div className="text-sm font-semibold text-emerald-300 mt-1">
              {sleepPlan.targetBedtime}
            </div>
          </div>
        </div>
      </Surface>

      {/* 30-Day Rolling Z-Score Strain / Illness Surveillance */}
      <Surface
        variant={
          anomalies.strainAlert
            ? 'rose'
            : anomalies.adverseCount === 1
              ? 'amber'
              : 'primary'
        }
        padding="md"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3.5 border-b border-white/[0.08]">
          <div className="flex items-start gap-2.5 min-w-0">
            {anomalies.strainAlert ? (
              <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" strokeWidth={1.5} aria-hidden="true" />
            ) : anomalies.adverseCount === 1 ? (
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" strokeWidth={1.5} aria-hidden="true" />
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#f4f4f5]">
                  {anomalies.strainAlert
                    ? 'Elevated Physiological Strain / Illness Risk'
                    : anomalies.adverseCount === 1
                      ? 'Single-Marker Autonomic Deviation Watch'
                      : 'Physiological Baseline Nominal'}
                </h2>
                <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-md bg-[#16181c] border border-white/[0.08] text-[#a1a1aa]">
                  {anomalies.adverseCount}/5 flags &gt; {anomalies.thresholdSigma}σ
                </span>
              </div>
              <p className="text-xs text-[#a1a1aa] mt-1">
                30-day rolling Z-score surveillance across nocturnal temperature, respiration, nadir HR, HRV, and PWV
                {anomalies.targetDay ? ` (evaluated on ${anomalies.targetDay})` : ''}.
              </p>
            </div>
          </div>

          <StatusBadge
            tone={
              anomalies.strainAlert
                ? 'rose'
                : anomalies.adverseCount === 1
                  ? 'amber'
                  : 'emerald'
            }
            className="self-start md:self-auto"
          >
            {anomalies.strainAlert
              ? 'ALERT: >= 2σ BREACH'
              : anomalies.adverseCount === 1
                ? 'WATCH: 1σ BREACH'
                : 'STATUS: CLEAR'}
          </StatusBadge>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 pt-3.5">
          {anomalies.metrics.map((m) => (
            <div
              key={m.metricKey}
              className={cn(
                'rounded-lg p-3 border bg-[#16181c] min-w-0',
                m.isAdverseDeviation ? 'border-rose-400/40' : 'border-white/[0.08]',
              )}
            >
              <div className="flex items-center justify-between gap-1.5 min-w-0">
                <span className="text-[11px] text-[#a1a1aa] truncate">{m.label}</span>
                <span
                  className={cn(
                    'text-[11px] font-mono tabular-nums font-semibold shrink-0',
                    m.zScore === null
                      ? 'text-[#71717a]'
                      : m.isAdverseDeviation
                        ? 'text-rose-300'
                        : Math.abs(m.zScore) >= 1.0
                          ? 'text-amber-300'
                          : 'text-emerald-300',
                  )}
                >
                  {m.zScore !== null
                    ? `${m.zScore >= 0 ? '+' : '−'}${Math.abs(m.zScore).toFixed(2)}σ`
                    : '—'}
                </span>
              </div>
              <div className="mt-1.5 flex items-baseline gap-1">
                <span className="text-base font-semibold tabular-nums text-[#f4f4f5]">
                  {m.value !== null ? m.value : '—'}
                </span>
                <span className="text-[11px] font-mono text-[#71717a]">{m.unit}</span>
              </div>
              <p className="text-[10px] font-mono tabular-nums text-[#71717a] mt-1 truncate">
                μ₃₀: {m.mean30d !== null ? m.mean30d : '—'} · σ: {m.stdDev30d !== null ? m.stdDev30d : '—'}
              </p>
            </div>
          ))}
        </div>
      </Surface>

      {/* Primary KPI Grid */}
      <section aria-label="Primary physiological metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <MetricTile
          label="Readiness"
          icon={<CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" strokeWidth={1.5} aria-hidden="true" />}
          value={kpis.readinessScore ?? '—'}
          unit="/ 100"
          valueClassName={scoreAccent(kpis.readinessScore)}
          badge={
            <span className="text-[11px] font-mono tabular-nums text-[#a1a1aa]">
              Temp{' '}
              <span className="text-[#f4f4f5]">
                {kpis.temperatureDeviation !== null
                  ? `${kpis.temperatureDeviation >= 0 ? '+' : '−'}${Math.abs(kpis.temperatureDeviation).toFixed(2)}°C`
                  : '—'}
              </span>
            </span>
          }
          metaLeft="Nadir HR"
          metaRight={kpis.lowestHeartRate !== null ? `${kpis.lowestHeartRate} bpm` : '—'}
        />

        <Link
          href="/sleep"
          className="block rounded-xl focus-visible:outline-2 focus-visible:outline-[#93c5fd]/80"
        >
          <MetricTile
            interactive
            label="Sleep Architecture"
            icon={<Moon className="w-3.5 h-3.5 text-[#93c5fd]" strokeWidth={1.5} aria-hidden="true" />}
            value={kpis.sleepScore ?? '—'}
            unit={formatDurationSeconds(kpis.totalSleepDurationSec)}
            valueClassName={scoreAccent(kpis.sleepScore)}
            badge={
              <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-[#a1a1aa]">
                Eff{' '}
                <span className="text-[#f4f4f5]">
                  {kpis.sleepEfficiency !== null ? `${kpis.sleepEfficiency}%` : '—'}
                </span>
                <ArrowUpRight className="w-3 h-3 text-[#71717a]" strokeWidth={1.5} aria-hidden="true" />
              </span>
            }
            metaLeft="Nocturnal HRV"
            metaRight={kpis.averageHrv !== null ? `${kpis.averageHrv} ms` : '—'}
          />
        </Link>

        <MetricTile
          label="Activity & Output"
          icon={<Flame className="w-3.5 h-3.5 text-amber-300" strokeWidth={1.5} aria-hidden="true" />}
          value={kpis.activityScore ?? '—'}
          unit="/ 100"
          valueClassName={scoreAccent(kpis.activityScore)}
          badge={
            <span className="text-[11px] font-mono tabular-nums text-[#a1a1aa]">
              {kpis.activeCalories !== null
                ? `${intFormatter.format(kpis.activeCalories)} kcal`
                : '—'}
            </span>
          }
          metaLeft="Steps"
          metaRight={kpis.steps !== null ? intFormatter.format(kpis.steps) : '—'}
        />

        <MetricTile
          label="Resilience & Stress"
          icon={<HeartPulse className="w-3.5 h-3.5 text-emerald-300" strokeWidth={1.5} aria-hidden="true" />}
          value={
            <span className="capitalize text-xl sm:text-2xl">
              {kpis.resilienceLevel ?? '—'}
            </span>
          }
          unit={stressRatio ? `S/R ${stressRatio}×` : undefined}
          badge={
            <span className="text-[11px] font-mono capitalize text-[#a1a1aa]">
              {kpis.stressDaySummary ?? '—'}
            </span>
          }
          metaLeft="Stress / Recovery"
          metaRight={`${stressMins !== null ? `${stressMins}m` : '—'} / ${
            recoveryMins !== null ? `${recoveryMins}m` : '—'
          }`}
        />
      </section>

      {/* Cross-Domain Secondary Strip */}
      <section aria-label="Hardware, pharmacokinetics, and task velocity" className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <Surface variant="primary" padding="sm" className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wider font-medium text-[#a1a1aa] flex items-center gap-1.5">
              {kpis.batteryCharging ? (
                <BatteryCharging className="w-3.5 h-3.5 text-emerald-300 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <Battery className="w-3.5 h-3.5 text-emerald-300 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              )}
              <span>Ring Hardware &amp; Power</span>
            </p>
            <div className="flex items-baseline gap-2 mt-1.5">
              <span className="text-lg font-semibold tabular-nums text-[#f4f4f5]">
                {kpis.batteryLevel !== null ? `${kpis.batteryLevel}%` : '—'}
              </span>
              {kpis.batteryCharging ? (
                <StatusBadge tone="emerald" showIcon={false} className="text-[10px]">
                  Charging
                </StatusBadge>
              ) : null}
            </div>
            <p className="text-[11px] font-mono text-[#71717a] mt-1 truncate">
              {kpis.ringHardware ? kpis.ringHardware.toUpperCase() : 'Oura Ring'} · FW{' '}
              {kpis.ringFirmware ?? '—'}
            </p>
          </div>
          <Activity className="w-5 h-5 text-white/15 shrink-0" strokeWidth={1.5} aria-hidden="true" />
        </Surface>

        <Surface variant="primary" padding="sm" className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wider font-medium text-[#a1a1aa] flex items-center gap-1.5">
              <Pill className="w-3.5 h-3.5 text-[#93c5fd] shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <span>Pharmacokinetic Serum</span>
            </p>
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 mt-1.5">
              <span className="text-lg font-semibold tabular-nums text-[#f4f4f5]">
                {kpis.currentSerumNgMl.toFixed(1)}{' '}
                <span className="text-[11px] font-mono font-normal text-[#71717a]">ng/mL live</span>
              </span>
              <span className="text-white/20" aria-hidden="true">·</span>
              <span className="text-sm font-semibold tabular-nums text-amber-300">
                {kpis.bedtimeSerumNgMl !== null
                  ? `${kpis.bedtimeSerumNgMl.toFixed(1)} ng/mL`
                  : '—'}{' '}
                <span className="text-[11px] font-mono font-normal text-[#71717a]">last bed</span>
              </span>
            </div>
            <p className="text-[11px] font-mono text-[#71717a] mt-1 truncate">
              Last dose: {kpis.lastDoseLabel ?? 'None logged'}
            </p>
          </div>
          <Pill className="w-5 h-5 text-white/15 shrink-0" strokeWidth={1.5} aria-hidden="true" />
        </Surface>

        <Surface variant="primary" padding="sm" className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wider font-medium text-[#a1a1aa] flex items-center gap-1.5">
              <ListChecks className="w-3.5 h-3.5 text-amber-300 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <span>Daily Task Velocity</span>
            </p>
            <div className="flex items-baseline gap-1.5 mt-1.5">
              <span className="text-lg font-semibold tabular-nums text-[#f4f4f5]">
                {kpis.taskCompletionPct !== null
                  ? `${kpis.taskCompletionPct.toFixed(1)}%`
                  : '—'}
              </span>
              <span className="text-[11px] font-mono text-[#71717a]">completion</span>
            </div>
            <p className="text-[11px] font-mono tabular-nums text-[#71717a] mt-1 truncate">
              Completed: {kpis.tasksCompleted ?? '—'} · Remaining: {kpis.tasksRemaining ?? '—'}
            </p>
          </div>
          <ListChecks className="w-5 h-5 text-white/15 shrink-0" strokeWidth={1.5} aria-hidden="true" />
        </Surface>
      </section>

      {/* 14-Day Telemetry Sparklines */}
      <section className="space-y-3">
        <SectionHeader
          title="14-Day Telemetry Sparklines"
          meta={
            <span className="text-[11px] font-mono text-[#71717a]">
              Rolling two-week trajectory
            </span>
          }
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <MetricSparklineCard
            title="Readiness Score"
            unit="pts"
            latestValue={kpis.readinessScore}
            accentColor={CHART_COLORS.emerald}
            data={sparklines.map((s) => ({ day: s.day, value: s.readiness }))}
          />
          <MetricSparklineCard
            title="Sleep Score"
            unit="pts"
            latestValue={kpis.sleepScore}
            accentColor={CHART_COLORS.ice}
            data={sparklines.map((s) => ({ day: s.day, value: s.sleepScore }))}
          />
          <MetricSparklineCard
            title="Nocturnal Average HRV"
            unit="ms"
            latestValue={kpis.averageHrv}
            accentColor={CHART_COLORS.emerald}
            data={sparklines.map((s) => ({ day: s.day, value: s.hrv }))}
          />
          <MetricSparklineCard
            title="Lowest Nocturnal HR"
            unit="bpm"
            latestValue={kpis.lowestHeartRate}
            accentColor={CHART_COLORS.rose}
            data={sparklines.map((s) => ({ day: s.day, value: s.lowestHr }))}
          />
          <MetricSparklineCard
            title="Daytime High Stress"
            unit="min"
            latestValue={stressMins}
            accentColor={CHART_COLORS.amber}
            data={sparklines.map((s) => ({ day: s.day, value: s.stressHighMins }))}
          />
          <MetricSparklineCard
            title="Bedtime Serum Concentration"
            unit="ng/mL"
            latestValue={kpis.bedtimeSerumNgMl}
            accentColor={CHART_COLORS.cobalt}
            decimals={1}
            data={sparklines.map((s) => ({ day: s.day, value: s.bedtimeSerum }))}
          />
        </div>
      </section>
    </div>
  );
}
