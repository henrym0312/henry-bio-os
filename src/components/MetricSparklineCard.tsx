'use client';

import { useId } from 'react';
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CHART_TOOLTIP_STYLE } from '@/components/ui/ChartTheme';
import { Surface } from '@/components/ui/Surface';
import { cn } from '@/lib/utils';

export interface SparklinePoint {
  day: string;
  value: number | null;
}

export function MetricSparklineCard({
  title,
  unit,
  latestValue,
  accentColor,
  data,
  decimals = 0,
}: {
  title: string;
  unit: string;
  latestValue: number | null;
  accentColor: string;
  data: SparklinePoint[];
  decimals?: number;
}) {
  const gradId = useId().replace(/:/g, '');
  const validPoints = data.filter(
    (d): d is { day: string; value: number } =>
      typeof d.value === 'number' && Number.isFinite(d.value),
  );

  const avg =
    validPoints.length > 0
      ? validPoints.reduce((s, d) => s + d.value, 0) / validPoints.length
      : null;

  const delta =
    latestValue !== null && avg !== null ? latestValue - avg : null;

  return (
    <Surface variant="primary" padding="sm" className="flex flex-col justify-between min-w-0">
      <div className="flex items-start justify-between gap-2 min-w-0">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wider text-[#a1a1aa] font-medium truncate">
            {title}
          </p>
          <div className="flex items-baseline gap-1.5 mt-1.5">
            <span className="text-2xl font-semibold tracking-tight tabular-nums leading-none text-[#f4f4f5]">
              {latestValue !== null ? latestValue.toFixed(decimals) : '—'}
            </span>
            <span className="text-[11px] text-[#71717a] font-mono">{unit}</span>
          </div>
        </div>

        {delta !== null && (
          <span
            className={cn(
              'text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-md bg-[#16181c] border border-white/[0.08] shrink-0 whitespace-nowrap',
              Math.abs(delta) < 0.05 ? 'text-[#71717a]' : 'text-[#a1a1aa]',
            )}
          >
            {delta >= 0 ? '+' : '−'}
            {Math.abs(delta).toFixed(decimals)} vs 14d
          </span>
        )}
      </div>

      <div className="h-20 mt-3">
        {validPoints.length >= 2 ? (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={validPoints}
              margin={{ top: 6, right: 2, left: 2, bottom: 0 }}
            >
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={accentColor} stopOpacity={0.22} />
                  <stop offset="100%" stopColor={accentColor} stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <XAxis dataKey="day" hide />
              <YAxis domain={['auto', 'auto']} hide />
              <Tooltip
                cursor={{ stroke: 'rgba(255,255,255,0.16)', strokeWidth: 1 }}
                contentStyle={CHART_TOOLTIP_STYLE}
                formatter={(val) => [
                  `${Number(val).toFixed(decimals)} ${unit}`,
                  title,
                ]}
                labelFormatter={(label) => String(label)}
              />
              <Area
                type="monotone"
                dataKey="value"
                stroke={accentColor}
                strokeWidth={1.5}
                fillOpacity={1}
                fill={`url(#${gradId})`}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-full flex items-center justify-center text-[11px] font-mono text-[#71717a] border border-dashed border-white/[0.08] rounded-lg bg-[#0d0e10]">
            Awaiting telemetry points
          </div>
        )}
      </div>
    </Surface>
  );
}
