'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  RefreshCw,
  ScatterChart as ScatterIcon,
} from 'lucide-react';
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
import type {
  CorrelationLag,
  CorrelationPreset,
  CorrelationResult,
  CorrelationWindow,
  MetricDefinition,
} from '@/lib/analytics/stats';
import { cn } from '@/lib/utils';

interface CorrelationsApiPayload {
  catalogue: MetricDefinition[];
  primary: CorrelationResult;
  presets?: Array<{
    preset: CorrelationPreset;
    result: CorrelationResult;
  }>;
  totalDaysTracked: number;
}

const DOMAIN_LABELS: Record<string, string> = {
  medication: 'Pharmacokinetics & Medication',
  sleep: 'Oura Sleep',
  readiness: 'Oura Readiness',
  stress: 'Stress & Resilience',
  activity: 'Activity & Workouts',
  cardio: 'Cardiovascular & SpO₂',
  tasks: 'Reminders Task Velocity',
};

function rTone(r: number | null): 'emerald' | 'ice' | 'neutral' {
  if (r === null) return 'neutral';
  const abs = Math.abs(r);
  if (abs >= 0.5) return 'emerald';
  if (abs >= 0.25) return 'ice';
  return 'neutral';
}

export function CorrelationsClient({
  initialData,
}: {
  initialData: CorrelationsApiPayload;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [xKey, setXKey] = useState(initialData.primary.xKey);
  const [yKey, setYKey] = useState(initialData.primary.yKey);
  const [windowVal, setWindowVal] = useState<CorrelationWindow>(
    initialData.primary.window,
  );
  const [lag, setLag] = useState<CorrelationLag>(initialData.primary.lag);
  const [data, setData] = useState<CorrelationsApiPayload>(initialData);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const isFirstMount = useRef(true);

  const syncUrlParams = useCallback(
    (
      nextX: string,
      nextY: string,
      nextWindow: CorrelationWindow,
      nextLag: CorrelationLag,
    ) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set('x', nextX);
      params.set('y', nextY);
      params.set('window', nextWindow);
      params.set('lag', String(nextLag));
      router.replace(`/correlations?${params.toString()}`, { scroll: false });
    },
    [router, searchParams],
  );

  const fetchCorrelation = useCallback(
    async (
      nextX: string,
      nextY: string,
      nextWindow: CorrelationWindow,
      nextLag: CorrelationLag,
      signal?: AbortSignal,
    ) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const params = new URLSearchParams({
          x: nextX,
          y: nextY,
          window: nextWindow,
          lag: String(nextLag),
          presets: 'true',
        });
        const res = await fetch(`/api/analytics/correlations?${params.toString()}`, {
          signal,
        });
        if (!res.ok) {
          throw new Error(`Correlation analysis failed (HTTP ${res.status}).`);
        }
        const json = (await res.json()) as CorrelationsApiPayload;
        setData(json);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Unable to compute correlation pair.',
        );
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (isFirstMount.current) {
      isFirstMount.current = false;
      return;
    }
    const controller = new AbortController();
    syncUrlParams(xKey, yKey, windowVal, lag);
    void fetchCorrelation(xKey, yKey, windowVal, lag, controller.signal);
    return () => controller.abort();
  }, [xKey, yKey, windowVal, lag, fetchCorrelation, syncUrlParams]);

  const groupedCatalogue = useMemo(() => {
    const groups = new Map<string, MetricDefinition[]>();
    for (const def of data.catalogue) {
      const list = groups.get(def.domain) ?? [];
      list.push(def);
      groups.set(def.domain, list);
    }
    return Array.from(groups.entries());
  }, [data.catalogue]);

  const primary = data.primary;

  const chartPoints = useMemo(() => {
    const sorted = [...primary.points].sort((a, b) => a.x - b.x);
    return sorted.map((pt) => ({
      ...pt,
      regY:
        primary.slope !== null && primary.intercept !== null
          ? Math.round((primary.slope * pt.x + primary.intercept) * 1000) / 1000
          : null,
    }));
  }, [primary]);

  return (
    <div className="space-y-6">
      <SectionHeader
        as="h1"
        title="Cross-Domain Correlation Lab"
        subtitle={
          <>
            Pearson linear correlation (
            <code translate="no" className="font-mono text-[#f4f4f5]">
              r
            </code>
            ), OLS regression slope, and multi-day lag explorer across Oura, Pharmacokinetics, Workouts, and Reminders.
          </>
        }
        actions={
          <span className="px-2.5 py-1.5 rounded-lg bg-[#111214] border border-white/[0.08] text-xs font-mono tabular-nums text-[#a1a1aa]">
            Warehouse Days: <span className="text-[#f4f4f5]">{data.totalDaysTracked}</span>
          </span>
        }
      />

      {/* Interactive Controls */}
      <Surface variant="primary" padding="md">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-end">
          <div className="lg:col-span-4 min-w-0">
            <label
              htmlFor="corr-x-select"
              className="block text-[11px] uppercase tracking-wider font-medium text-[#a1a1aa] mb-1.5"
            >
              X-Axis Predictor
            </label>
            <select
              id="corr-x-select"
              name="xPredictor"
              value={xKey}
              onChange={(e) => setXKey(e.target.value)}
              className="w-full rounded-lg bg-[#16181c] border border-white/[0.12] px-3 py-2 text-xs text-[#f4f4f5] focus-visible:outline-2 focus-visible:outline-[#93c5fd]/80"
            >
              {groupedCatalogue.map(([domain, defs]) => (
                <optgroup key={domain} label={DOMAIN_LABELS[domain] ?? domain}>
                  {defs.map((d) => (
                    <option key={d.key} value={d.key}>
                      {d.label} ({d.unit})
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          <div className="lg:col-span-4 min-w-0">
            <label
              htmlFor="corr-y-select"
              className="block text-[11px] uppercase tracking-wider font-medium text-[#a1a1aa] mb-1.5"
            >
              Y-Axis Outcome
            </label>
            <select
              id="corr-y-select"
              name="yOutcome"
              value={yKey}
              onChange={(e) => setYKey(e.target.value)}
              className="w-full rounded-lg bg-[#16181c] border border-white/[0.12] px-3 py-2 text-xs text-[#f4f4f5] focus-visible:outline-2 focus-visible:outline-[#93c5fd]/80"
            >
              {groupedCatalogue.map(([domain, defs]) => (
                <optgroup key={domain} label={DOMAIN_LABELS[domain] ?? domain}>
                  {defs.map((d) => (
                    <option key={d.key} value={d.key}>
                      {d.label} ({d.unit})
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <span className="block text-[11px] uppercase tracking-wider font-medium text-[#a1a1aa] mb-1.5">
              Date Window
            </span>
            <div
              role="group"
              aria-label="Correlation date window"
              className="grid grid-cols-4 rounded-lg bg-[#16181c] p-1 border border-white/[0.08]"
            >
              {(['30d', '90d', '365d', 'all'] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  aria-pressed={windowVal === w}
                  onClick={() => setWindowVal(w)}
                  className={cn(
                    'py-1 text-[11px] font-mono rounded-md transition-colors duration-150 cursor-pointer',
                    windowVal === w
                      ? 'bg-[#93c5fd] text-[#09090b] font-semibold'
                      : 'text-[#a1a1aa] hover:text-[#f4f4f5]',
                  )}
                >
                  {w === 'all' ? 'All' : w}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-2">
            <span className="block text-[11px] uppercase tracking-wider font-medium text-[#a1a1aa] mb-1.5">
              Outcome Lag
            </span>
            <div
              role="group"
              aria-label="Correlation outcome lag"
              className="grid grid-cols-3 rounded-lg bg-[#16181c] p-1 border border-white/[0.08]"
            >
              {([0, 1, 2] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  aria-pressed={lag === l}
                  onClick={() => setLag(l)}
                  className={cn(
                    'py-1 text-[11px] font-mono rounded-md transition-colors duration-150 cursor-pointer',
                    lag === l
                      ? 'bg-[#93c5fd] text-[#09090b] font-semibold'
                      : 'text-[#a1a1aa] hover:text-[#f4f4f5]',
                  )}
                >
                  +{l}d
                </button>
              ))}
            </div>
          </div>
        </div>
      </Surface>

      {errorMsg && (
        <Surface variant="rose" padding="sm" className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => void fetchCorrelation(xKey, yKey, windowVal, lag)}
            className="px-2.5 py-1 rounded-md bg-[#16181c] border border-white/[0.12] text-xs text-[#f4f4f5] hover:bg-[#1c1f24] cursor-pointer"
          >
            Retry
          </button>
        </Surface>
      )}

      {/* Statistical Summary Strip */}
      <section aria-label="Statistical fit summary" className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <MetricTile
          label="Pearson r"
          value={primary.r !== null ? primary.r.toFixed(3) : '—'}
        />
        <MetricTile
          label="Variance (R²)"
          value={primary.rSquared !== null ? `${(primary.rSquared * 100).toFixed(1)}%` : '—'}
        />
        <MetricTile label="Sample Size (n)" value={primary.n} />
        <MetricTile
          label="Regression Slope"
          value={primary.slope !== null ? primary.slope.toFixed(3) : '—'}
          valueClassName="text-emerald-300"
        />
        <MetricTile
          label="Approx p-value"
          value={primary.pValueApprox !== null ? primary.pValueApprox.toFixed(4) : '—'}
          valueClassName="text-[#93c5fd]"
          className="col-span-2 sm:col-span-1"
        />
      </section>

      {/* Scatter Plot + Regression Line */}
      <Surface variant="primary" padding="md">
        <SectionHeader
          title={`${primary.xLabel} vs. ${primary.yLabel}${lag > 0 ? ` (+${lag}d Lag)` : ''}`}
          icon={<ScatterIcon className="w-4 h-4 text-[#93c5fd]" strokeWidth={1.5} aria-hidden="true" />}
          subtitle={
            primary.slope !== null && primary.intercept !== null ? (
              <span className="font-mono tabular-nums">
                ŷ = {primary.slope.toFixed(4)}x {primary.intercept >= 0 ? '+' : '−'}{' '}
                {Math.abs(primary.intercept).toFixed(3)}
              </span>
            ) : undefined
          }
          actions={
            loading ? (
              <span
                aria-live="polite"
                className="inline-flex items-center gap-1.5 text-xs font-mono text-[#93c5fd]"
              >
                <RefreshCw className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" strokeWidth={1.5} aria-hidden="true" />
                Analysing pairs…
              </span>
            ) : null
          }
          className="mb-4"
        />

        <div className="h-80">
          {chartPoints.length >= 2 ? (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={chartPoints}
                margin={{ top: 12, right: 16, left: 4, bottom: 12 }}
              >
                <CartesianGrid stroke={CHART_GRID_STROKE} />
                <XAxis
                  type="number"
                  dataKey="x"
                  name={primary.xLabel}
                  unit={primary.xUnit ? ` ${primary.xUnit}` : ''}
                  domain={['auto', 'auto']}
                  tick={{ fill: CHART_TICK_FILL, fontSize: 10 }}
                  stroke={CHART_AXIS_STROKE}
                />
                <YAxis
                  type="number"
                  dataKey="y"
                  name={primary.yLabel}
                  unit={primary.yUnit ? ` ${primary.yUnit}` : ''}
                  domain={['auto', 'auto']}
                  tick={{ fill: CHART_TICK_FILL, fontSize: 10 }}
                  stroke={CHART_AXIS_STROKE}
                  width={54}
                />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3', stroke: 'rgba(255,255,255,0.2)' }}
                  contentStyle={CHART_TOOLTIP_STYLE}
                  formatter={(value, name) => {
                    if (name === 'regY') {
                      return [`${Number(value).toFixed(2)}`, 'Regression Fit'];
                    }
                    return [String(value), String(name)];
                  }}
                  labelFormatter={(_label, payload) => {
                    const pt = payload?.[0]?.payload;
                    if (!pt) return '';
                    return pt.dayX === pt.dayY
                      ? `Day: ${pt.dayX}`
                      : `X: ${pt.dayX} → Y: ${pt.dayY}`;
                  }}
                />
                <Scatter
                  name={primary.yLabel}
                  dataKey="y"
                  fill={CHART_COLORS.ice}
                  fillOpacity={0.85}
                  isAnimationActive={false}
                />
                <Line
                  type="linear"
                  dataKey="regY"
                  stroke={CHART_COLORS.emerald}
                  strokeWidth={1.75}
                  dot={false}
                  activeDot={false}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-xs font-mono text-[#71717a] border border-dashed border-white/[0.08] rounded-lg bg-[#0d0e10]">
              Fewer than 2 overlapping days for this metric pair and window ({primary.n} points)
            </div>
          )}
        </div>
      </Surface>

      {/* Pre-Built Analytical Pairs Matrix */}
      <Surface variant="primary" padding="none" className="overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-white/[0.08]">
          <h2 className="text-sm font-semibold text-[#f4f4f5]">
            Pre-Built Analytical Hypotheses ({windowVal === 'all' ? 'All Time' : windowVal})
          </h2>
          <p className="text-xs text-[#a1a1aa] mt-0.5">
            Select any hypothesis below to inspect its scatter plot and regression fit above.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-[#71717a] text-[11px] uppercase tracking-wider">
                <th className="py-2.5 px-4 font-medium">Hypothesis</th>
                <th className="py-2.5 px-4 font-medium">Category</th>
                <th className="py-2.5 px-4 font-medium">Lag</th>
                <th className="py-2.5 px-4 font-medium">n</th>
                <th className="py-2.5 px-4 font-medium">Pearson r</th>
                <th className="py-2.5 px-4 font-medium">Slope</th>
                <th className="py-2.5 px-4 font-medium text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {(data.presets ?? []).map(({ preset, result }) => {
                const isSelected =
                  xKey === preset.x && yKey === preset.y && lag === preset.lag;
                const selectPreset = () => {
                  setXKey(preset.x);
                  setYKey(preset.y);
                  setLag(preset.lag);
                };
                return (
                  <tr
                    key={preset.id}
                    className={cn(
                      'transition-colors duration-150',
                      isSelected ? 'bg-sky-300/[0.07]' : 'hover:bg-[#16181c]',
                    )}
                  >
                    <td className="py-2.5 px-4 font-medium text-[#f4f4f5]">
                      <button
                        type="button"
                        onClick={selectPreset}
                        className="text-left hover:text-[#93c5fd] transition-colors duration-150 cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    </td>
                    <td className="py-2.5 px-4 text-[#a1a1aa] whitespace-nowrap">
                      {preset.category}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-[#a1a1aa] whitespace-nowrap">
                      +{preset.lag}d
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-[#f4f4f5] whitespace-nowrap">
                      {result.n}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <StatusBadge tone={rTone(result.r)} showIcon={false}>
                        {result.r !== null ? result.r.toFixed(3) : '—'}
                      </StatusBadge>
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-[#a1a1aa] whitespace-nowrap">
                      {result.slope !== null ? result.slope.toFixed(3) : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={selectPreset}
                        aria-label={`Inspect ${preset.label}`}
                        className="inline-flex items-center justify-center p-1.5 rounded-md text-[#93c5fd] hover:bg-[#1c1f24] transition-colors duration-150 cursor-pointer"
                      >
                        <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Surface>
    </div>
  );
}
