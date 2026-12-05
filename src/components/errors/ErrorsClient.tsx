'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  EyeOff,
  RefreshCw,
  RotateCcw,
  Terminal,
} from 'lucide-react';
import { setErrorStatusAction } from '@/app/errors/actions';
import { EmptyState } from '@/components/ui/DataState';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { StatusBadge, type StatusTone } from '@/components/ui/StatusBadge';
import { Surface } from '@/components/ui/Surface';
import { cn } from '@/lib/utils';

export interface SerializedSystemError {
  id: number;
  fingerprint: string;
  platform: string;
  source: string;
  severity: string;
  message: string;
  stackTrace: string | null;
  contextJson: Record<string, unknown> | null;
  status: 'open' | 'resolved' | 'ignored';
  occurrenceCount: number;
  firstSeenAt: string;
  lastSeenAt: string;
  lastNotifiedAt: string | null;
  resolvedAt: string | null;
  antigravityPrompt: string;
}

type FilterTab = 'open' | 'resolved' | 'ignored' | 'all';

function formatRelative(iso: string, nowMs: number | null): string {
  if (nowMs === null) return iso.slice(0, 10);
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  const sec = Math.max(0, Math.round((nowMs - ms) / 1000));
  if (sec < 60) return `${sec}s ago`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 48) return `${hr}h ago`;
  const days = Math.round(hr / 24);
  return `${days}d ago`;
}

function severityTone(severity: string): StatusTone {
  const s = severity.toLowerCase();
  if (s === 'critical' || s === 'error') return 'rose';
  if (s === 'warning') return 'amber';
  if (s === 'info') return 'ice';
  return 'rose';
}

export function ErrorsClient({
  initialErrors,
  initialHighlightId,
  initialFilter = 'open',
}: {
  initialErrors: SerializedSystemError[];
  initialHighlightId: number | null;
  initialFilter?: FilterTab;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [errors, setErrors] = useState<SerializedSystemError[]>(initialErrors);
  const [filter, setFilter] = useState<FilterTab>(initialFilter);
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>(() =>
    initialHighlightId ? { [initialHighlightId]: true } : {},
  );
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
  }, []);

  useEffect(() => {
    setErrors(initialErrors);
  }, [initialErrors]);

  const handleFilterChange = (nextFilter: FilterTab) => {
    setFilter(nextFilter);
    const params = new URLSearchParams(searchParams.toString());
    params.set('status', nextFilter);
    router.replace(`/errors?${params.toString()}`, { scroll: false });
  };

  const counts = useMemo(() => {
    const c = { open: 0, resolved: 0, ignored: 0, all: errors.length };
    for (const err of errors) {
      if (err.status === 'open') c.open += 1;
      else if (err.status === 'resolved') c.resolved += 1;
      else if (err.status === 'ignored') c.ignored += 1;
    }
    return c;
  }, [errors]);

  const visibleErrors = useMemo(() => {
    if (filter === 'all') return errors;
    return errors.filter((e) => e.status === filter);
  }, [errors, filter]);

  const toggleExpand = (id: number) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopyPrompt = async (err: SerializedSystemError) => {
    try {
      await navigator.clipboard.writeText(err.antigravityPrompt);
      setCopiedId(err.id);
      setActionMsg(`Copied Antigravity fix prompt for error #${err.id}.`);
      setTimeout(() => {
        setCopiedId((cur) => (cur === err.id ? null : cur));
      }, 2000);
    } catch {
      setActionErr('Clipboard access was denied by the browser.');
    }
  };

  const handleStatusChange = (id: number, status: 'open' | 'resolved' | 'ignored') => {
    setPendingId(id);
    setActionErr(null);
    startTransition(async () => {
      const res = await setErrorStatusAction(id, status);
      if (res.ok) {
        setErrors((prev) =>
          prev.map((item) =>
            item.id === id
              ? { ...item, status, resolvedAt: res.resolvedAt ?? null }
              : item,
          ),
        );
        setActionMsg(`Error #${id} marked ${status}.`);
      } else {
        setActionErr(res.error);
      }
      setPendingId(null);
      router.refresh();
    });
  };

  const tabs: Array<{ key: FilterTab; label: string; count: number }> = [
    { key: 'open', label: 'Open', count: counts.open },
    { key: 'resolved', label: 'Resolved', count: counts.resolved },
    { key: 'ignored', label: 'Ignored', count: counts.ignored },
    { key: 'all', label: 'All', count: counts.all },
  ];

  return (
    <div className="space-y-6">
      <div className="border-b border-white/[0.08] pb-5">
        <SectionHeader
          as="h1"
          title="System Errors & Triage"
          icon={<AlertTriangle className="w-5 h-5 text-amber-300" strokeWidth={1.5} aria-hidden="true" />}
          meta={
            <StatusBadge tone={counts.open > 0 ? 'amber' : 'emerald'} showIcon={false}>
              {counts.open} open
            </StatusBadge>
          }
          subtitle="Centralised telemetry exceptions, redacted context, monospace stack traces, and 1-click Antigravity fix prompts."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="tablist"
                aria-label="Filter system errors by status"
                className="inline-flex rounded-lg bg-[#111214] p-1 border border-white/[0.08]"
              >
                {tabs.map((tab) => {
                  const active = filter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      role="tab"
                      type="button"
                      aria-selected={active}
                      onClick={() => handleFilterChange(tab.key)}
                      className={cn(
                        'px-2.5 sm:px-3 py-1 rounded-md text-xs font-medium transition-colors duration-150 flex items-center gap-1.5 cursor-pointer',
                        active
                          ? 'bg-[#93c5fd] text-[#09090b] font-semibold'
                          : 'text-[#a1a1aa] hover:text-[#f4f4f5] hover:bg-[#16181c]',
                      )}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={cn(
                          'font-mono tabular-nums text-[11px]',
                          active ? 'text-[#09090b]/80' : 'text-[#71717a]',
                        )}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => router.refresh()}
                aria-label="Refresh system errors"
                className="p-2 rounded-lg bg-[#111214] border border-white/[0.08] text-[#a1a1aa] hover:text-[#f4f4f5] hover:bg-[#16181c] hover:border-white/[0.14] transition-colors duration-150 cursor-pointer"
              >
                <RefreshCw
                  className={cn('w-4 h-4', isPending && 'animate-spin motion-reduce:animate-none')}
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </button>
            </div>
          }
        />
      </div>

      {/* Live region for status feedback */}
      <div aria-live="polite" className="sr-only">
        {actionMsg}
      </div>

      {actionErr && (
        <Surface variant="rose" padding="sm" className="text-xs text-rose-300">
          {actionErr}
        </Surface>
      )}

      {visibleErrors.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 className="w-4 h-4 text-emerald-300" strokeWidth={1.5} aria-hidden="true" />}
          title={`No ${filter === 'all' ? '' : `${filter} `}system errors`}
          description="All telemetry producers and ingest pipelines are reporting cleanly."
        />
      ) : (
        <div className="space-y-3">
          {visibleErrors.map((err) => {
            const expanded = Boolean(expandedIds[err.id]);
            const highlighted = initialHighlightId === err.id;
            const busy = pendingId === err.id && isPending;

            return (
              <Surface
                key={err.id}
                variant={highlighted ? 'ice' : 'primary'}
                padding="md"
                className="space-y-3"
              >
                <div className="flex flex-col xl:flex-row xl:items-start xl:justify-between gap-3.5">
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-md bg-[#16181c] text-[#f4f4f5] border border-white/[0.08]">
                        #{err.id}
                      </span>
                      <StatusBadge tone="ice" showIcon={false}>
                        {err.occurrenceCount}×
                      </StatusBadge>
                      <span
                        translate="no"
                        className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-[#16181c] text-[#f4f4f5] border border-white/[0.08]"
                      >
                        {err.platform}
                      </span>
                      <span
                        translate="no"
                        className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-[#16181c] text-[#a1a1aa] border border-white/[0.08]"
                      >
                        {err.source}
                      </span>
                      <StatusBadge
                        tone={severityTone(err.severity)}
                        className="text-[10px] uppercase"
                      >
                        {err.severity}
                      </StatusBadge>
                      <span className="text-[11px] font-mono text-[#71717a] tabular-nums">
                        last {formatRelative(err.lastSeenAt, nowMs)} · first{' '}
                        {formatRelative(err.firstSeenAt, nowMs)}
                      </span>
                    </div>

                    <p
                      translate="no"
                      className="text-xs sm:text-[13px] font-mono text-[#f4f4f5] break-words leading-relaxed"
                    >
                      {err.message}
                    </p>
                  </div>

                  {/* Prominent Triage Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopyPrompt(err)}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer border',
                        copiedId === err.id
                          ? 'bg-emerald-400/15 text-emerald-300 border-emerald-400/35'
                          : 'bg-[#93c5fd] text-[#09090b] border-[#93c5fd] hover:bg-[#bfdbfe]',
                      )}
                    >
                      {copiedId === err.id ? (
                        <>
                          <Check className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>Copied Prompt</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>Copy Antigravity Prompt</span>
                        </>
                      )}
                    </button>

                    {err.status !== 'resolved' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleStatusChange(err.id, 'resolved')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-400/10 text-emerald-300 border border-emerald-400/30 hover:bg-emerald-400/20 disabled:opacity-50 transition-colors duration-150 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                        <span>Resolve</span>
                      </button>
                    )}

                    {err.status !== 'ignored' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleStatusChange(err.id, 'ignored')}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#16181c] text-[#a1a1aa] border border-white/[0.08] hover:text-[#f4f4f5] hover:bg-[#1c1f24] disabled:opacity-50 transition-colors duration-150 cursor-pointer"
                      >
                        <EyeOff className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                        <span>Ignore</span>
                      </button>
                    )}

                    {err.status !== 'open' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleStatusChange(err.id, 'open')}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#16181c] text-[#a1a1aa] border border-white/[0.08] hover:text-[#f4f4f5] hover:bg-[#1c1f24] disabled:opacity-50 transition-colors duration-150 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                        <span>Reopen</span>
                      </button>
                    )}

                    <button
                      type="button"
                      aria-expanded={expanded}
                      aria-controls={`err-details-${err.id}`}
                      onClick={() => toggleExpand(err.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-mono text-[#a1a1aa] bg-[#16181c] border border-white/[0.08] hover:text-[#f4f4f5] hover:bg-[#1c1f24] transition-colors duration-150 cursor-pointer"
                    >
                      {expanded ? (
                        <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                      )}
                      <span>Trace</span>
                    </button>
                  </div>
                </div>

                {expanded && (
                  <div
                    id={`err-details-${err.id}`}
                    className="pt-3.5 border-t border-white/[0.08] space-y-3"
                  >
                    {err.stackTrace && (
                      <div>
                        <div className="text-[11px] font-mono uppercase tracking-wider text-[#71717a] mb-1.5">
                          Stack Trace
                        </div>
                        <pre
                          translate="no"
                          className="p-3 rounded-lg bg-[#0d0e10] border border-white/[0.08] text-xs font-mono text-[#f4f4f5] overflow-x-auto whitespace-pre-wrap leading-relaxed"
                        >
                          {err.stackTrace}
                        </pre>
                      </div>
                    )}

                    {err.contextJson && (
                      <div>
                        <div className="text-[11px] font-mono uppercase tracking-wider text-[#71717a] mb-1.5">
                          Redacted Context JSON
                        </div>
                        <pre
                          translate="no"
                          className="p-3 rounded-lg bg-[#0d0e10] border border-white/[0.08] text-xs font-mono text-[#a1a1aa] overflow-x-auto whitespace-pre-wrap leading-relaxed"
                        >
                          {JSON.stringify(err.contextJson, null, 2)}
                        </pre>
                      </div>
                    )}

                    <div>
                      <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#71717a] mb-1.5">
                        <Terminal className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                        <span>Antigravity Prompt Preview</span>
                      </div>
                      <pre
                        translate="no"
                        className="p-3 rounded-lg bg-[#0d0e10] border border-white/[0.08] text-xs font-mono text-[#93c5fd] overflow-x-auto whitespace-pre-wrap leading-relaxed"
                      >
                        {err.antigravityPrompt}
                      </pre>
                    </div>
                  </div>
                )}
              </Surface>
            );
          })}
        </div>
      )}
    </div>
  );
}
