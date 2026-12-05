'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, Check, Copy, Database, Search } from 'lucide-react';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Surface } from '@/components/ui/Surface';
import type { DailyMetricRow } from '@/lib/analytics/stats';
import { ALL_OURA_ENDPOINTS, type OuraEndpointKey } from '@/lib/oura/types';
import { cn } from '@/lib/utils';

const HEATMAP_METRICS = [
  { key: 'daily_readiness.score', label: 'Readiness Score', unit: 'pts', invert: false },
  { key: 'sleep.score', label: 'Sleep Score', unit: 'pts', invert: false },
  { key: 'sleep.average_hrv', label: 'Nocturnal HRV', unit: 'ms', invert: false },
  { key: 'sleep.lowest_heart_rate', label: 'Lowest HR', unit: 'bpm', invert: true },
  { key: 'daily_activity.score', label: 'Activity Score', unit: 'pts', invert: false },
  { key: 'daily_activity.steps', label: 'Daily Steps', unit: 'steps', invert: false },
  { key: 'daily_stress.stress_high', label: 'High Stress', unit: 'min', invert: true },
  { key: 'bedtime_serum_ng_ml', label: 'Bedtime Serum', unit: 'ng/mL', invert: true },
  { key: 'daily_task_metrics.completionPct', label: 'Task Completion', unit: '%', invert: false },
] as const;

interface RawRecordItem {
  id: string;
  day: string;
  preview: string;
  rawPayload: Record<string, unknown>;
}

const intFormatter = new Intl.NumberFormat('en-GB');

function getHeatmapColor(
  val: number | null,
  min: number,
  max: number,
  invert: boolean,
): string {
  if (val === null || !Number.isFinite(val)) return '#16181c';
  const span = max - min;
  let ratio = span > 1e-6 ? (val - min) / span : 0.5;
  if (invert) ratio = 1 - ratio;

  if (ratio >= 0.75) return '#34d399';
  if (ratio >= 0.5) return '#93c5fd';
  if (ratio >= 0.25) return '#3b82f6';
  return '#1e3a5f';
}

export function ArchiveClient({
  heatmapMatrix,
  initialTable,
  initialRecords,
  initialTotal,
}: {
  heatmapMatrix: DailyMetricRow[];
  initialTable: OuraEndpointKey;
  initialRecords: RawRecordItem[];
  initialTotal: number;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [selectedMetricKey, setSelectedMetricKey] = useState<string>(
    HEATMAP_METRICS[0].key,
  );
  const [hoveredCell, setHoveredCell] = useState<{
    day: string;
    value: number | null;
  } | null>(null);

  const [tableKey, setTableKey] = useState<OuraEndpointKey>(initialTable);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [records, setRecords] = useState<RawRecordItem[]>(initialRecords);
  const [total, setTotal] = useState(initialTotal);
  const [loadingRows, setLoadingRows] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(
    initialRecords[0]?.id ?? null,
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const metricMeta =
    HEATMAP_METRICS.find((m) => m.key === selectedMetricKey) ?? HEATMAP_METRICS[0];

  const { weeks, minVal, maxVal } = useMemo(() => {
    const valMap = new Map<string, number>();
    let min = Infinity;
    let max = -Infinity;

    for (const row of heatmapMatrix) {
      const v = row.values[selectedMetricKey];
      if (typeof v === 'number' && Number.isFinite(v)) {
        valMap.set(row.day, v);
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }

    const endDt = new Date();
    const startDt = new Date(endDt);
    startDt.setUTCDate(startDt.getUTCDate() - 364);
    const dayOfWeek = (startDt.getUTCDay() + 6) % 7;
    startDt.setUTCDate(startDt.getUTCDate() - dayOfWeek);

    const gridWeeks: Array<Array<{ day: string; value: number | null }>> = [];
    const cursor = new Date(startDt);

    while (cursor <= endDt) {
      const weekCol: Array<{ day: string; value: number | null }> = [];
      for (let d = 0; d < 7; d++) {
        const isoDay = cursor.toISOString().slice(0, 10);
        weekCol.push({
          day: isoDay,
          value: valMap.get(isoDay) ?? null,
        });
        cursor.setUTCDate(cursor.getUTCDate() + 1);
      }
      gridWeeks.push(weekCol);
    }

    return {
      weeks: gridWeeks,
      minVal: Number.isFinite(min) ? min : 0,
      maxVal: Number.isFinite(max) ? max : 100,
    };
  }, [heatmapMatrix, selectedMetricKey]);

  const fetchRecords = useCallback(
    async (tbl: OuraEndpointKey, q: string, pg: number) => {
      setLoadingRows(true);
      setFetchError(null);
      try {
        const params = new URLSearchParams({
          table: tbl,
          q,
          page: String(pg),
        });
        const res = await fetch(`/api/archive/records?${params.toString()}`);
        if (!res.ok) {
          throw new Error(`Query failed (HTTP ${res.status}).`);
        }
        const json = (await res.json()) as {
          rows: RawRecordItem[];
          total: number;
        };
        setRecords(json.rows);
        setTotal(json.total);
        setExpandedId(json.rows[0]?.id ?? null);
      } catch (err) {
        setFetchError(
          err instanceof Error
            ? err.message
            : 'Unable to fetch archive records.',
        );
      } finally {
        setLoadingRows(false);
      }
    },
    [],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchRecords(tableKey, search, page);
    }, 180);
    return () => clearTimeout(timer);
  }, [tableKey, search, page, fetchRecords]);

  const handleCopyJson = async (id: string, payload: Record<string, unknown>) => {
    await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        as="h1"
        title="365-Day Archive & Raw Repository"
        subtitle="Annual contribution heatmap across biometric/telemetry signals and searchable raw JSON inspector for all 19 Oura v2 tables."
      />

      {/* 365-Day Contribution Heatmap */}
      <Surface variant="primary" padding="md" className="space-y-4">
        <SectionHeader
          title="365-Day Longitudinal Heatmap"
          subtitle={
            <span aria-live="polite" className="font-mono tabular-nums">
              {hoveredCell
                ? `${hoveredCell.day}: ${
                    hoveredCell.value !== null
                      ? `${hoveredCell.value} ${metricMeta.unit}`
                      : 'No record'
                  }`
                : `Range: ${minVal.toFixed(1)} – ${maxVal.toFixed(1)} ${metricMeta.unit}`}
            </span>
          }
          actions={
            <div className="flex items-center gap-2">
              <label htmlFor="archive-metric-select" className="sr-only">
                Select heatmap metric
              </label>
              <select
                id="archive-metric-select"
                name="heatmapMetric"
                value={selectedMetricKey}
                onChange={(e) => setSelectedMetricKey(e.target.value)}
                className="rounded-lg bg-[#16181c] border border-white/[0.12] px-3 py-1.5 text-xs text-[#f4f4f5] focus-visible:outline-2 focus-visible:outline-[#93c5fd]/80"
              >
                {HEATMAP_METRICS.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label} ({m.unit})
                  </option>
                ))}
              </select>
            </div>
          }
        />

        <div className="overflow-x-auto pb-2">
          <div className="inline-flex gap-1 min-w-max">
            {weeks.map((week, wIdx) => (
              <div key={wIdx} className="flex flex-col gap-1">
                {week.map((cell) => (
                  <button
                    key={cell.day}
                    type="button"
                    aria-label={`${cell.day}: ${
                      cell.value !== null ? `${cell.value} ${metricMeta.unit}` : 'No data'
                    }`}
                    onMouseEnter={() => setHoveredCell(cell)}
                    onFocus={() => setHoveredCell(cell)}
                    title={`${cell.day}: ${
                      cell.value !== null ? `${cell.value} ${metricMeta.unit}` : 'No data'
                    }`}
                    className="w-3 h-3 rounded-[2px] transition-transform duration-150 hover:scale-125 focus-visible:outline-2 focus-visible:outline-[#93c5fd] focus-visible:outline-offset-1 cursor-pointer"
                    style={{
                      backgroundColor: getHeatmapColor(
                        cell.value,
                        minVal,
                        maxVal,
                        metricMeta.invert,
                      ),
                    }}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 text-[11px] font-mono text-[#71717a]">
          <span>Low</span>
          <span className="w-3 h-3 rounded-[2px] bg-[#16181c] border border-white/[0.06]" aria-hidden="true" />
          <span className="w-3 h-3 rounded-[2px] bg-[#1e3a5f]" aria-hidden="true" />
          <span className="w-3 h-3 rounded-[2px] bg-[#3b82f6]" aria-hidden="true" />
          <span className="w-3 h-3 rounded-[2px] bg-[#93c5fd]" aria-hidden="true" />
          <span className="w-3 h-3 rounded-[2px] bg-[#34d399]" aria-hidden="true" />
          <span>Optimal</span>
        </div>
      </Surface>

      {/* Searchable Raw JSON Repository Inspector */}
      <Surface variant="primary" padding="none" className="overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-white/[0.08] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#f4f4f5] flex items-center gap-2">
              <Database className="w-4 h-4 text-[#93c5fd]" strokeWidth={1.5} aria-hidden="true" />
              <span>Raw Oura JSON Repository (19 Production Tables)</span>
            </h2>
            <p aria-live="polite" className="text-xs font-mono tabular-nums text-[#a1a1aa] mt-0.5">
              {intFormatter.format(total)} total documents in{' '}
              <code translate="no" className="text-[#f4f4f5]">
                oura_{tableKey}
              </code>
              {loadingRows ? ' · Querying…' : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div>
              <label htmlFor="archive-table-select" className="sr-only">
                Select Oura database table
              </label>
              <select
                id="archive-table-select"
                name="ouraTable"
                value={tableKey}
                onChange={(e) => {
                  const nextTable = e.target.value as OuraEndpointKey;
                  setTableKey(nextTable);
                  setPage(1);
                  const params = new URLSearchParams(searchParams.toString());
                  params.set('table', nextTable);
                  router.replace(`/archive?${params.toString()}`, { scroll: false });
                }}
                className="rounded-lg bg-[#16181c] border border-white/[0.12] px-3 py-1.5 text-xs font-mono text-[#f4f4f5] focus-visible:outline-2 focus-visible:outline-[#93c5fd]/80"
              >
                {ALL_OURA_ENDPOINTS.map((ep) => (
                  <option key={ep} value={ep}>
                    oura_{ep}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative">
              <label htmlFor="archive-search-input" className="sr-only">
                Filter records by day or ID
              </label>
              <Search
                className="w-3.5 h-3.5 text-[#71717a] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <input
                id="archive-search-input"
                name="archiveSearch"
                type="text"
                autoComplete="off"
                spellCheck={false}
                placeholder="Filter by day or ID…"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg bg-[#16181c] border border-white/[0.12] pl-8 pr-3 py-1.5 text-xs font-mono text-[#f4f4f5] placeholder:text-[#71717a] focus-visible:outline-2 focus-visible:outline-[#93c5fd]/80"
              />
            </div>
          </div>
        </div>

        {fetchError && (
          <div role="alert" className="p-3 bg-rose-400/10 border-b border-rose-400/25 flex items-center justify-between gap-2 text-xs text-rose-300">
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
              {fetchError}
            </span>
            <button
              type="button"
              onClick={() => void fetchRecords(tableKey, search, page)}
              className="px-2 py-1 rounded bg-[#16181c] border border-white/[0.12] text-[#f4f4f5] cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        <div className="divide-y divide-white/[0.06]">
          {records.length === 0 ? (
            <div className="p-8 text-center text-xs font-mono text-[#71717a]">
              No matching records found in{' '}
              <code translate="no">oura_{tableKey}</code>.
            </div>
          ) : (
            records.map((rec) => {
              const isOpen = expandedId === rec.id;
              return (
                <div key={rec.id} className="bg-[#111214]">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`archive-json-${rec.id}`}
                    onClick={() => setExpandedId(isOpen ? null : rec.id)}
                    className={cn(
                      'w-full px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left transition-colors duration-150 cursor-pointer',
                      isOpen ? 'bg-[#16181c]' : 'hover:bg-[#16181c]/60',
                    )}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <StatusBadge tone="ice" showIcon={false}>
                        {rec.day}
                      </StatusBadge>
                      <span className="text-xs text-[#f4f4f5] truncate">{rec.preview}</span>
                    </div>
                    <span translate="no" className="text-[11px] font-mono text-[#71717a] truncate">
                      {rec.id}
                    </span>
                  </button>

                  {isOpen && (
                    <div
                      id={`archive-json-${rec.id}`}
                      className="px-4 pb-4 pt-2 bg-[#0d0e10] border-t border-white/[0.06]"
                    >
                      <div className="flex items-center justify-between py-2">
                        <span translate="no" className="text-[11px] font-mono text-[#71717a]">
                          rawPayload (JSONB)
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyJson(rec.id, rec.rawPayload)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#16181c] border border-white/[0.08] text-[11px] font-mono text-[#f4f4f5] hover:border-sky-300/40 hover:bg-[#1c1f24] transition-colors duration-150 cursor-pointer"
                        >
                          {copiedId === rec.id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-300" strokeWidth={1.75} aria-hidden="true" />
                              <span className="text-emerald-300">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                              <span>Copy JSON</span>
                            </>
                          )}
                        </button>
                      </div>
                      <pre
                        translate="no"
                        className="text-[11px] font-mono text-[#f4f4f5] bg-[#111214] border border-white/[0.08] rounded-lg p-3 overflow-x-auto max-h-80 leading-relaxed"
                      >
                        {JSON.stringify(rec.rawPayload, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="p-3.5 border-t border-white/[0.08] flex items-center justify-between text-xs font-mono tabular-nums text-[#71717a]">
          <span>
            Page {page} · Showing {records.length} of {intFormatter.format(total)}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1 rounded-md bg-[#16181c] border border-white/[0.08] text-[#f4f4f5] hover:bg-[#1c1f24] disabled:opacity-40 cursor-pointer transition-colors duration-150"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page * 25 >= total}
              onClick={() => setPage((p) => p + 1)}
              className="px-2.5 py-1 rounded-md bg-[#16181c] border border-white/[0.08] text-[#f4f4f5] hover:bg-[#1c1f24] disabled:opacity-40 cursor-pointer transition-colors duration-150"
            >
              Next
            </button>
          </div>
        </div>
      </Surface>
    </div>
  );
}
