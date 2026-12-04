'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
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

function formatRelative(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  const sec = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (sec < 60) return `${sec}s ago`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 48) return `${hr}h ago`;
  const days = Math.round(hr / 24);
  return `${days}d ago`;
}

function severityBadgeClass(severity: string): string {
  const s = severity.toLowerCase();
  if (s === 'critical') return 'bg-[#FF453A]/15 text-[#FF453A] border-[#FF453A]/30';
  if (s === 'warning') return 'bg-[#FF9F0A]/15 text-[#FF9F0A] border-[#FF9F0A]/30';
  if (s === 'info') return 'bg-[#0A84FF]/15 text-[#0A84FF] border-[#0A84FF]/30';
  return 'bg-[#FF453A]/10 text-[#FF6961] border-[#FF453A]/25';
}

export function ErrorsClient({
  initialErrors,
  initialHighlightId,
}: {
  initialErrors: SerializedSystemError[];
  initialHighlightId: number | null;
}) {
  const router = useRouter();
  const [errors, setErrors] = useState<SerializedSystemError[]>(initialErrors);
  const [filter, setFilter] = useState<FilterTab>('open');
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>(() =>
    initialHighlightId ? { [initialHighlightId]: true } : {},
  );
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [isPending, startTransition] = useTransition();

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
      setTimeout(() => {
        setCopiedId((cur) => (cur === err.id ? null : cur));
      }, 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleStatusChange = (id: number, status: 'open' | 'resolved' | 'ignored') => {
    setPendingId(id);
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
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-[#FF9F0A]" />
            <h1 className="text-xl font-semibold tracking-tight text-[#F5F5F7]">
              System Errors
            </h1>
            <span className="text-xs font-mono tabular-nums px-2 py-0.5 rounded-full bg-[#1C1C1E] text-[#8E8E93] border border-white/[0.08]">
              {counts.open} open
            </span>
          </div>
          <p className="text-xs text-[#8E8E93] mt-1">
            Centralised telemetry exceptions, redacted context, and Antigravity fix prompts.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg bg-[#141416] p-1 border border-white/[0.08]">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={cn(
                  'px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5',
                  filter === tab.key
                    ? 'bg-[#1C1C1E] text-[#F5F5F7] border border-white/[0.08]'
                    : 'text-[#8E8E93] hover:text-[#F5F5F7] border border-transparent',
                )}
              >
                <span>{tab.label}</span>
                <span className="font-mono tabular-nums text-[11px] text-[#8E8E93]">
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => router.refresh()}
            className="p-2 rounded-lg bg-[#141416] border border-white/[0.08] text-[#8E8E93] hover:text-[#F5F5F7] hover:bg-[#1C1C1E] transition-colors"
            title="Refresh errors"
          >
            <RefreshCw className={cn('w-4 h-4', isPending && 'animate-spin')} />
          </button>
        </div>
      </div>

      {visibleErrors.length === 0 ? (
        <div className="rounded-xl bg-[#141416] border border-white/[0.08] p-10 text-center">
          <CheckCircle2 className="w-8 h-8 text-[#30D158] mx-auto mb-3" />
          <p className="text-sm font-medium text-[#F5F5F7]">
            No {filter === 'all' ? '' : `${filter} `}system errors
          </p>
          <p className="text-xs text-[#8E8E93] mt-1">
            All producers are healthy and reporting cleanly.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleErrors.map((err) => {
            const expanded = Boolean(expandedIds[err.id]);
            const highlighted = initialHighlightId === err.id;
            const busy = pendingId === err.id && isPending;

            return (
              <div
                key={err.id}
                className={cn(
                  'rounded-xl bg-[#141416] border p-4 transition-colors',
                  highlighted
                    ? 'border-[#0A84FF]/60 ring-1 ring-[#0A84FF]/30'
                    : 'border-white/[0.08]',
                )}
              >
                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded bg-[#1C1C1E] text-[#F5F5F7] border border-white/[0.08]">
                        #{err.id}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded bg-[#0A84FF]/15 text-[#0A84FF] border border-[#0A84FF]/30">
                        {err.occurrenceCount}x
                      </span>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#1C1C1E] text-[#F5F5F7] border border-white/[0.08]">
                        {err.platform}
                      </span>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#1C1C1E] text-[#8E8E93] border border-white/[0.08]">
                        {err.source}
                      </span>
                      <span
                        className={cn(
                          'text-[11px] font-mono uppercase px-2 py-0.5 rounded border',
                          severityBadgeClass(err.severity),
                        )}
                      >
                        {err.severity}
                      </span>
                      <span className="text-[11px] font-mono text-[#8E8E93] tabular-nums">
                        last {formatRelative(err.lastSeenAt)} • first {formatRelative(err.firstSeenAt)}
                      </span>
                    </div>

                    <p className="text-sm font-mono text-[#F5F5F7] break-words leading-relaxed">
                      {err.message}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopyPrompt(err)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0A84FF]/15 text-[#0A84FF] border border-[#0A84FF]/30 hover:bg-[#0A84FF]/25 transition-colors"
                    >
                      {copiedId === err.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#30D158]" />
                          <span className="text-[#30D158]">Copied Prompt</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Antigravity Prompt</span>
                        </>
                      )}
                    </button>

                    {err.status !== 'resolved' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleStatusChange(err.id, 'resolved')}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#30D158]/15 text-[#30D158] border border-[#30D158]/30 hover:bg-[#30D158]/25 disabled:opacity-50 transition-colors"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Resolve</span>
                      </button>
                    )}

                    {err.status !== 'ignored' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleStatusChange(err.id, 'ignored')}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#1C1C1E] text-[#8E8E93] border border-white/[0.08] hover:text-[#F5F5F7] disabled:opacity-50 transition-colors"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Ignore</span>
                      </button>
                    )}

                    {err.status !== 'open' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleStatusChange(err.id, 'open')}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#1C1C1E] text-[#8E8E93] border border-white/[0.08] hover:text-[#F5F5F7] disabled:opacity-50 transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reopen</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleExpand(err.id)}
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-mono text-[#8E8E93] bg-[#1C1C1E] border border-white/[0.08] hover:text-[#F5F5F7] transition-colors"
                    >
                      {expanded ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                      <span>Details</span>
                    </button>
                  </div>
                </div>

                {expanded && (
                  <div className="mt-4 pt-4 border-t border-white/[0.08] space-y-3">
                    {err.stackTrace && (
                      <div>
                        <div className="text-[11px] font-mono uppercase tracking-wider text-[#8E8E93] mb-1.5">
                          Stack Trace
                        </div>
                        <pre className="p-3 rounded-lg bg-[#0A0A0A] border border-white/[0.08] text-xs font-mono text-[#F5F5F7] overflow-x-auto whitespace-pre-wrap">
                          {err.stackTrace}
                        </pre>
                      </div>
                    )}

                    {err.contextJson && (
                      <div>
                        <div className="text-[11px] font-mono uppercase tracking-wider text-[#8E8E93] mb-1.5">
                          Redacted Context JSON
                        </div>
                        <pre className="p-3 rounded-lg bg-[#0A0A0A] border border-white/[0.08] text-xs font-mono text-[#8E8E93] overflow-x-auto whitespace-pre-wrap">
                          {JSON.stringify(err.contextJson, null, 2)}
                        </pre>
                      </div>
                    )}

                    <div>
                      <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#8E8E93] mb-1.5">
                        <Terminal className="w-3 h-3" />
                        <span>Antigravity Prompt Preview</span>
                      </div>
                      <pre className="p-3 rounded-lg bg-[#0A0A0A] border border-white/[0.08] text-xs font-mono text-[#0A84FF] overflow-x-auto whitespace-pre-wrap">
                        {err.antigravityPrompt}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
