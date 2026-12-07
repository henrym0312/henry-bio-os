'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  Battery,
  BatteryCharging,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Coffee,
  CreditCard,
  ExternalLink,
  Inbox,
  Laptop,
  Layers,
  ListTodo,
  MonitorOff,
  Moon,
  Pill,
  Smartphone,
  Sun,
  Wallet,
} from 'lucide-react';
import { MetricTile } from '@/components/ui/MetricTile';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Surface } from '@/components/ui/Surface';
import type { HubSnapshot } from '@/lib/hub/snapshot';
import { cn } from '@/lib/utils';

type BriefView = 'morning' | 'email' | 'evening' | 'all';

const gbpFormatter = new Intl.NumberFormat('en-GB', {
  style: 'currency',
  currency: 'GBP',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const intFormatter = new Intl.NumberFormat('en-GB');

function formatGbp(amount: number): string {
  return gbpFormatter.format(amount);
}

function formatHoursMins(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function scoreColor(score: number | null): string {
  if (score === null) return 'text-[#71717a]';
  if (score >= 85) return 'text-emerald-300';
  if (score >= 70) return 'text-[#93c5fd]';
  if (score >= 55) return 'text-amber-300';
  return 'text-rose-300';
}

function toBioDayMinutes(hm: string): number {
  const [hRaw, mRaw] = hm.split(':').map((n) => Number.parseInt(n, 10));
  const h = Number.isFinite(hRaw) ? hRaw : 0;
  const m = Number.isFinite(mRaw) ? mRaw : 0;
  return ((h - 5 + 24) % 24) * 60 + m;
}

function getDaysUntilNext24th(londonDay: string): number {
  const [yStr, mStr, dStr] = londonDay.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const todayUtc = Date.UTC(y, m - 1, d);
  const nextResetUtc = d < 24 ? Date.UTC(y, m - 1, 24) : Date.UTC(y, m, 24);
  return Math.max(0, Math.round((nextResetUtc - todayUtc) / 86_400_000));
}

function parseReadingPages(title: string): number {
  const match = /\b(\d+)\s*(?:pages?|pp)\b/i.exec(title);
  if (!match) return 0;
  const n = Number.parseInt(match[1], 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function calendarTextColor(calendar?: string): string {
  const cal = (calendar ?? '').trim().toLowerCase();
  if (cal === 'main') return 'text-red-400';
  if (cal === 'uni') return 'text-purple-400';
  return 'text-[#f4f4f5]';
}

function reminderListBadgeColor(list?: string): string {
  const key = (list ?? '').trim().toLowerCase().replace(/\.+$/, '');
  switch (key) {
    case 'household':
    case 'packing':
      return 'text-yellow-300 border-yellow-300/30';
    case 'health':
      return 'text-zinc-400 border-zinc-500/30';
    case 'finances':
      return 'text-emerald-400 border-emerald-400/30';
    case 'work':
    case 'exams':
    case 'sqe prep':
      return 'text-red-400 border-red-400/30';
    case 'tech & automation':
    case 'tech & automations':
      return 'text-sky-400 border-sky-400/30';
    case 'shopping':
    case 'duglj':
      return 'text-blue-500 border-blue-500/35';
    case 'uni misc':
      return 'text-purple-400 border-purple-400/30';
    default:
      return 'text-[#a1a1aa] border-white/[0.08]';
  }
}

function formatReminderDue(dueDate?: string | null): string | null {
  if (!dueDate) return null;
  const parsed = new Date(dueDate);
  if (Number.isNaN(parsed.getTime())) return dueDate.slice(5, 10);

  const datePart = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    month: '2-digit',
    day: '2-digit',
  })
    .format(parsed)
    .split('/')
    .reverse()
    .join('-');

  const timePart = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(parsed);

  return timePart === '00:00' ? datePart : `${datePart} ${timePart}`;
}

const VIEW_TABS = [
  { id: 'morning', label: 'Morning', icon: Sun },
  { id: 'evening', label: 'Evening', icon: Moon },
  { id: 'email', label: 'Email', icon: Inbox },
  { id: 'all', label: 'Full Hub', icon: Layers },
] as const;

export function TodayBriefingClient({
  snapshot,
  initialView,
}: {
  snapshot: HubSnapshot;
  initialView: BriefView;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [view, setView] = useState<BriefView>(initialView);
  const [showAllReminders, setShowAllReminders] = useState(false);
  const [showFullBatteries, setShowFullBatteries] = useState(false);

  useEffect(() => {
    const paramView = searchParams.get('view')?.toLowerCase();
    if (
      paramView === 'morning' ||
      paramView === 'email' ||
      paramView === 'evening' ||
      paramView === 'all'
    ) {
      setView(paramView);
    }
  }, [searchParams]);

  const handleViewChange = (nextView: BriefView) => {
    setView(nextView);
    const params = new URLSearchParams(searchParams.toString());
    params.set('view', nextView);
    router.replace(`/today?${params.toString()}`, { scroll: false });
  };

  const isMorning = view === 'morning';
  const isEvening = view === 'evening';
  const isEmailOnly = view === 'email';
  const isFull = view === 'all';

  const tomorrowDate = new Date(`${snapshot.londonDay}T12:00:00Z`);
  tomorrowDate.setUTCDate(tomorrowDate.getUTCDate() + 1);
  const tomorrowDay = tomorrowDate.toISOString().slice(0, 10);

  const calendarEvents = isEvening
    ? snapshot.calendar.events.filter((e) => e.start?.slice(0, 10) === tomorrowDay)
    : isMorning
      ? snapshot.calendar.events.filter((e) => e.start?.slice(0, 10) === snapshot.londonDay)
      : snapshot.calendar.events.filter((e) => (e.start?.slice(0, 10) ?? '') >= snapshot.londonDay);

  const dateFormatted = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${snapshot.londonDay}T12:00:00Z`));

  const urgentEmails = snapshot.emailBrief?.urgent ?? [];
  const worthKnowing = snapshot.emailBrief?.worth_knowing ?? [];
  const unreadCount = snapshot.emailBrief?.total_unread ?? 0;
  const inboxClear = unreadCount === 0 && urgentEmails.length === 0;

  const {
    priorityReminders,
    tomorrowReminders,
    tomorrowDueCount,
    allSortedReminders,
    readingPagesToday,
    readingTaskCount,
  } = useMemo(() => {
    const startOfTodayMs = Date.parse(`${snapshot.londonDay}T00:00:00Z`);
    const endOfTodayMs = Date.parse(`${snapshot.londonDay}T23:59:59Z`);
    const startOfTomorrowMs = Date.parse(`${tomorrowDay}T00:00:00Z`);
    const endOfTomorrowMs = Date.parse(`${tomorrowDay}T23:59:59Z`);

    const classify = (r: (typeof snapshot.reminders.items)[number]) => {
      const ms = r.dueDate ? Date.parse(r.dueDate) : Number.NaN;
      const isOverdue = !Number.isNaN(ms) && ms < startOfTodayMs;
      const isDueToday = !Number.isNaN(ms) && ms >= startOfTodayMs && ms <= endOfTodayMs;
      const isDueTomorrow = !Number.isNaN(ms) && ms >= startOfTomorrowMs && ms <= endOfTomorrowMs;
      const isFlagged = Boolean(r.flagged);
      const priorityRank = isOverdue ? 0 : isDueToday ? 1 : isFlagged ? 2 : 3;
      return { item: r, isOverdue, isDueToday, isDueTomorrow, isFlagged, priorityRank, ms };
    };

    const classified = snapshot.reminders.items.map(classify).sort((a, b) => {
      if (a.priorityRank !== b.priorityRank) return a.priorityRank - b.priorityRank;
      const aTime = Number.isNaN(a.ms) ? Number.MAX_SAFE_INTEGER : a.ms;
      const bTime = Number.isNaN(b.ms) ? Number.MAX_SAFE_INTEGER : b.ms;
      return aTime - bTime;
    });

    let pages = 0;
    let pageTasks = 0;
    for (const c of classified) {
      if (c.isOverdue || c.isDueToday) {
        const p = parseReadingPages(c.item.title);
        if (p > 0) {
          pages += p;
          pageTasks += 1;
        }
      }
    }

    const tmrwOnly = classified.filter((c) => c.isDueTomorrow);
    const tmrwWithOverdue = classified.filter((c) => c.isDueTomorrow || c.isOverdue);

    return {
      priorityReminders: classified.filter((c) => c.priorityRank < 3).slice(0, 8),
      tomorrowReminders: tmrwWithOverdue.slice(0, 8),
      tomorrowDueCount: tmrwOnly.length,
      allSortedReminders: classified,
      readingPagesToday: pages,
      readingTaskCount: pageTasks,
    };
  }, [snapshot.reminders.items, snapshot.londonDay, tomorrowDay]);

  const { activeBatteries, fullBatteries } = useMemo(() => {
    const sorted = Object.entries(snapshot.batteries).sort(([, a], [, b]) => {
      const ap = a.percent ?? 999;
      const bp = b.percent ?? 999;
      return ap - bp;
    });
    return {
      activeBatteries: sorted.filter(([, b]) => b.percent !== 100),
      fullBatteries: sorted.filter(([, b]) => b.percent === 100),
    };
  }, [snapshot.batteries]);

  // Cutoff Strip statuses
  const nowBioMins = toBioDayMinutes(snapshot.londonTime);
  const caffeineCutoffMins = toBioDayMinutes(snapshot.cutoffs.lastSafeCaffeine);
  const amfexaCutoffMins = toBioDayMinutes(snapshot.cutoffs.lastSafeAmfexa);
  const screenOffMins = toBioDayMinutes(snapshot.cutoffs.screenOffTime);
  const bedtimeMins = toBioDayMinutes(snapshot.cutoffs.targetBedtime);

  const caffeineTone: 'emerald' | 'amber' | 'rose' =
    snapshot.cutoffs.bedtimeCaffeineMg > 50
      ? 'rose'
      : snapshot.cutoffs.bedtimeCaffeineMg > 25 ||
          (nowBioMins >= caffeineCutoffMins && snapshot.cutoffs.currentCaffeineMg > 0)
        ? 'amber'
        : 'emerald';

  const amfexaTone: 'emerald' | 'amber' | 'rose' =
    snapshot.cutoffs.bedtimeSerumNgMl > 60
      ? 'rose'
      : snapshot.cutoffs.bedtimeSerumNgMl > 40 ||
          (nowBioMins >= amfexaCutoffMins && snapshot.meds.currentSerumNgMl > 5)
        ? 'amber'
        : 'emerald';

  const screenTone: 'emerald' | 'amber' | 'rose' =
    nowBioMins >= bedtimeMins ? 'rose' : nowBioMins >= screenOffMins ? 'amber' : 'emerald';

  const bedtimeTone: 'emerald' | 'amber' | 'rose' =
    nowBioMins >= bedtimeMins ? 'rose' : nowBioMins >= screenOffMins ? 'amber' : 'emerald';

  const daysToZableReset = getDaysUntilNext24th(snapshot.londonDay);
  const zableCap = snapshot.finance.spending.zableCapGbp ?? 200;
  const zablePct = Math.min(
    100,
    Math.max(0, (snapshot.finance.spending.zableMonthGbp / zableCap) * 100),
  );
  const savingsTargetRunway = Math.max(1, snapshot.finance.savings.daysToTarget * 50);
  const savingsGoalPct = Math.min(
    100,
    Math.max(0, (snapshot.finance.savings.rawBalance / savingsTargetRunway) * 100),
  );

  const coreCutoffItems = [
    {
      label: 'Target Bedtime',
      time: snapshot.cutoffs.targetBedtime,
      detail: '07:30 wake anchor',
      tone: bedtimeTone,
      Icon: Moon,
    },
    {
      label: 'Last Safe Caffeine',
      time: snapshot.cutoffs.lastSafeCaffeine,
      detail: `${Math.round(snapshot.cutoffs.bedtimeCaffeineMg)} mg at bed`,
      tone: caffeineTone,
      Icon: Coffee,
    },
    {
      label: 'Last Safe Amfexa',
      time: snapshot.cutoffs.lastSafeAmfexa,
      detail: `${snapshot.cutoffs.bedtimeSerumNgMl.toFixed(0)} ng/mL at bed`,
      tone: amfexaTone,
      Icon: Pill,
    },
  ];

  const fullCutoffItems = [
    ...coreCutoffItems.slice(1),
    {
      label: 'Screen-Off',
      time: snapshot.cutoffs.screenOffTime,
      detail: nowBioMins >= screenOffMins ? 'Wind-down active' : '30m pre-bed',
      tone: screenTone,
      Icon: MonitorOff,
    },
    coreCutoffItems[0],
  ];

  const renderCutoffCards = (items: typeof coreCutoffItems, colsClass: string) => (
    <section aria-label="Evening cutoffs" className={cn('grid gap-2.5', colsClass)}>
      {items.map((pill) => {
        const PillIcon = pill.Icon;
        const borderStyle =
          pill.tone === 'rose'
            ? 'border-rose-400/35 bg-rose-400/[0.06]'
            : pill.tone === 'amber'
              ? 'border-amber-400/35 bg-amber-400/[0.06]'
              : 'border-emerald-400/25 bg-emerald-400/[0.04]';
        const textStyle =
          pill.tone === 'rose'
            ? 'text-rose-300'
            : pill.tone === 'amber'
              ? 'text-amber-300'
              : 'text-emerald-300';
        return (
          <div
            key={pill.label}
            className={cn(
              'flex items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 min-w-0',
              borderStyle,
            )}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#a1a1aa] truncate">
                <PillIcon className={cn('w-3.5 h-3.5 shrink-0', textStyle)} strokeWidth={1.5} aria-hidden="true" />
                <span className="truncate">{pill.label}</span>
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[#71717a] truncate mt-0.5">
                {pill.detail}
              </div>
            </div>
            <span className={cn('text-base font-mono tabular-nums font-semibold shrink-0', textStyle)}>
              {pill.time}
            </span>
          </div>
        );
      })}
    </section>
  );

  const renderEmailTriage = (allowEmptyCard: boolean) => {
    if (inboxClear && !allowEmptyCard) return null;
    if (inboxClear && allowEmptyCard) {
      return (
        <Surface variant="primary" padding="md" className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Inbox className="w-4 h-4 text-emerald-300 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            <div>
              <div className="text-sm font-medium text-[#f4f4f5]">Inbox Clear</div>
              <div className="text-xs text-[#71717a]">
                0 unread · 0 urgent
                {snapshot.emailBrief?.generated_at
                  ? ` · Synced ${snapshot.emailBrief.generated_at.slice(11, 16)}`
                  : ''}
              </div>
            </div>
          </div>
          <StatusBadge tone="emerald">Clear</StatusBadge>
        </Surface>
      );
    }

    return (
      <Surface variant="primary" padding="md" className="space-y-3.5">
        <SectionHeader
          title="Inbox Triage"
          icon={<Inbox className="w-4 h-4 text-[#93c5fd]" strokeWidth={1.5} aria-hidden="true" />}
          meta={
            <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-md bg-[#16181c] border border-white/[0.08] text-[#a1a1aa]">
              {unreadCount} unread · {urgentEmails.length} urgent
            </span>
          }
          actions={
            snapshot.emailBrief?.generated_at ? (
              <span className="text-[11px] font-mono tabular-nums text-[#71717a]">
                {snapshot.emailBrief.generated_at.slice(11, 16)}
              </span>
            ) : null
          }
        />

        {snapshot.emailBrief ? (
          <>
            {snapshot.emailBrief.headline && (
              <p className="text-xs text-[#f4f4f5] bg-[#16181c] rounded-lg px-3.5 py-2.5 border border-white/[0.08] leading-relaxed">
                {snapshot.emailBrief.headline}
              </p>
            )}

            {urgentEmails.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-mono uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                  <span>Urgent</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {urgentEmails.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg bg-[#16181c] border border-rose-400/30 p-3 space-y-1.5 min-w-0"
                    >
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <span className="text-xs font-semibold text-[#f4f4f5] break-words min-w-0">
                          <span translate="no" className="font-mono text-[#a1a1aa] mr-1">
                            [{item.account}]
                          </span>
                          {item.subject}
                        </span>
                        {item.mail_link && (
                          <a
                            href={item.mail_link}
                            aria-label={`Open email: ${item.subject ?? 'message'}`}
                            className="shrink-0 text-[#93c5fd] hover:underline inline-flex items-center gap-1 text-[11px] font-medium"
                          >
                            <span>Open</span>
                            <ExternalLink className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                          </a>
                        )}
                      </div>
                      <p className="text-xs text-[#a1a1aa] leading-relaxed">{item.summary}</p>
                      {item.action && (
                        <p className="text-[11px] text-amber-300 font-medium">
                          Action: {item.action}
                          {item.deadline ? ` (${item.deadline})` : ''}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {worthKnowing.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#71717a]">
                  Worth Knowing
                </div>
                <ul className="space-y-1.5">
                  {worthKnowing.map((item, idx) => (
                    <li
                      key={idx}
                      className="text-xs text-[#a1a1aa] flex items-start justify-between gap-3 bg-[#16181c] border border-white/[0.06] rounded-lg px-3 py-2 min-w-0"
                    >
                      <span className="min-w-0 leading-relaxed">
                        <strong className="text-[#f4f4f5] font-medium">
                          <span translate="no" className="font-mono text-[#71717a] mr-1">
                            [{item.account}]
                          </span>
                          {item.subject}:
                        </strong>{' '}
                        {item.summary}
                      </span>
                      {item.mail_link && (
                        <a
                          href={item.mail_link}
                          aria-label={`Open email: ${item.subject ?? 'message'}`}
                          className="shrink-0 text-[#93c5fd] text-[11px] font-medium hover:underline"
                        >
                          Open
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {(snapshot.emailBrief.low_priority_count ?? 0) > 0 && (
              <p className="text-[11px] text-[#71717a]">
                Filtered {snapshot.emailBrief.low_priority_count} low-priority emails
                {snapshot.emailBrief.low_priority_note
                  ? `: ${snapshot.emailBrief.low_priority_note}`
                  : ''}
              </p>
            )}
          </>
        ) : (
          <div className="rounded-lg bg-[#16181c] border border-dashed border-white/[0.08] p-4 text-xs text-[#a1a1aa]">
            No email triage snapshot recorded yet. Mac agent syncs this each morning.
          </div>
        )}
      </Surface>
    );
  };

  const renderCalendarAndReminders = (eveningMode: boolean) => {
    const displayedReminders = eveningMode
      ? showAllReminders
        ? allSortedReminders
        : tomorrowReminders
      : showAllReminders
        ? allSortedReminders
        : priorityReminders;

    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <Surface variant="primary" padding="md" className="space-y-3">
          <SectionHeader
            title={eveningMode ? 'Tomorrow’s Calendar' : 'Today’s Calendar'}
            icon={<Calendar className="w-4 h-4 text-[#93c5fd]" strokeWidth={1.5} aria-hidden="true" />}
            actions={
              <span className="text-[11px] font-mono tabular-nums text-[#71717a]">
                {eveningMode
                  ? `${calendarEvents.length} events`
                  : `${calendarEvents.length} events · ${snapshot.calendar.scheduledMinsToday}m`}
              </span>
            }
          />

          {calendarEvents.length > 0 ? (
            <div className="space-y-1.5">
              {calendarEvents.slice(0, 8).map((ev, i) => (
                <div
                  key={ev.id ?? i}
                  className="flex items-center justify-between gap-3 rounded-lg bg-[#16181c] border border-white/[0.06] px-3 py-2 text-xs min-w-0"
                >
                  <div className="min-w-0">
                    <div className={cn('font-medium truncate', calendarTextColor(ev.calendar))}>
                      {ev.summary}
                    </div>
                    {ev.location && (
                      <div className="text-[11px] text-[#71717a] truncate mt-0.5">{ev.location}</div>
                    )}
                  </div>
                  <span className="shrink-0 font-mono tabular-nums text-[11px] text-[#93c5fd]">
                    {ev.isFullDay ? 'All Day' : ev.start.slice(11, 16)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-lg bg-[#16181c] border border-dashed border-white/[0.08] p-3.5 text-xs text-[#a1a1aa]">
              {eveningMode ? 'No events scheduled tomorrow.' : 'Clear calendar today.'}
            </div>
          )}
        </Surface>

        <Surface variant="primary" padding="md" className="space-y-3">
          <SectionHeader
            title={
              eveningMode
                ? `Tomorrow’s Reminders (${tomorrowDueCount})`
                : `Priority Reminders (${priorityReminders.length})`
            }
            icon={<CheckCircle2 className="w-4 h-4 text-emerald-300" strokeWidth={1.5} aria-hidden="true" />}
            actions={
              <div className="flex items-center gap-2">
                {snapshot.reminders.totalIncomplete > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowAllReminders((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#93c5fd] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    <span>
                      {showAllReminders
                        ? eveningMode
                          ? 'Tomorrow only'
                          : 'Priority only'
                        : `All ${snapshot.reminders.totalIncomplete}`}
                    </span>
                    {showAllReminders ? (
                      <ChevronUp className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                    )}
                  </button>
                )}
              </div>
            }
          />

          {displayedReminders.length > 0 ? (
            <div className="space-y-1.5 max-h-72 overflow-y-auto pr-0.5">
              {displayedReminders.map((entry, i) => {
                const r = entry.item;
                return (
                  <div
                    key={r.id ?? i}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-lg bg-[#16181c] border px-3 py-2 text-xs min-w-0',
                      entry.isOverdue
                        ? 'border-rose-400/30'
                        : entry.isDueToday || entry.isDueTomorrow
                          ? 'border-[#93c5fd]/25'
                          : 'border-white/[0.06]',
                    )}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="text-[#f4f4f5] font-medium truncate">{r.title}</span>
                      <span
                        className={cn(
                          'shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#111214] border',
                          reminderListBadgeColor(r.list),
                        )}
                      >
                        {r.list}
                      </span>
                    </div>
                    <div className="shrink-0 flex items-center gap-1.5">
                      {entry.isOverdue && (
                        <span className="text-[10px] font-mono text-rose-300">Overdue</span>
                      )}
                      {!entry.isOverdue && entry.isDueToday && (
                        <span className="text-[10px] font-mono text-[#93c5fd]">Today</span>
                      )}
                      {!entry.isOverdue && entry.isDueTomorrow && (
                        <span className="text-[10px] font-mono text-[#93c5fd]">Tmrw</span>
                      )}
                      {entry.isFlagged && (
                        <span className="text-[10px] font-mono text-amber-300">Flag</span>
                      )}
                      {r.dueDate && (
                        <span className="text-[11px] font-mono tabular-nums text-[#71717a]">
                          {formatReminderDue(r.dueDate)}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-lg bg-[#16181c] border border-dashed border-white/[0.08] p-3.5 text-xs text-[#a1a1aa]">
              {eveningMode
                ? 'No reminders due tomorrow.'
                : 'No overdue, due-today, or flagged reminders.'}
            </div>
          )}
        </Surface>
      </div>
    );
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Compact Header & Mobile-Friendly Mode Switcher */}
      <SectionHeader
        as="h1"
        title="Daily Briefing"
        subtitle={
          <span className="font-mono tabular-nums">
            {dateFormatted} · {snapshot.londonTime} UK
          </span>
        }
        actions={
          <div
            role="tablist"
            aria-label="Daily briefing view"
            className="grid grid-cols-4 sm:inline-flex w-full sm:w-auto rounded-lg bg-[#111214] border border-white/[0.08] p-1 gap-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
          >
            {VIEW_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = view === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => handleViewChange(tab.id)}
                  className={cn(
                    'inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-md text-xs font-medium transition-[background-color,color,border-color] duration-150 cursor-pointer whitespace-nowrap border',
                    active
                      ? 'bg-[#93c5fd] text-[#09090b] border-[#93c5fd]'
                      : 'text-[#a1a1aa] border-transparent hover:text-[#f4f4f5] hover:bg-[#16181c]',
                  )}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>
        }
      />

      {/* EMAIL ONLY VIEW */}
      {isEmailOnly && renderEmailTriage(true)}

      {/* MORNING VIEW */}
      {isMorning && (
        <>
          <section aria-label="Morning summary metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricTile
              label="Sleep & Readiness"
              value={
                <span className="inline-flex items-baseline gap-1.5">
                  <span className={scoreColor(snapshot.oura.sleep)}>
                    {snapshot.oura.sleep ?? '—'}
                  </span>
                  <span className="text-sm font-normal text-[#71717a]">/</span>
                  <span className={cn('text-lg font-medium', scoreColor(snapshot.oura.readiness))}>
                    {snapshot.oura.readiness ?? '—'}
                  </span>
                </span>
              }
              metaLeft={snapshot.oura.sleepHours != null ? `${snapshot.oura.sleepHours}h` : '—'}
              metaRight={`HRV ${snapshot.oura.hrvAvg ?? '—'} ms`}
            />

            <MetricTile
              label="Weather Today"
              icon={<CloudRain className="w-3.5 h-3.5 text-[#93c5fd]" strokeWidth={1.5} aria-hidden="true" />}
              value={snapshot.weather ? `${snapshot.weather.temp}°C` : '—'}
              metaLeft={snapshot.weather?.label ?? 'Syncing…'}
              metaRight={`${snapshot.weather?.rainNext4hMaxPct ?? 0}% rain`}
            />

            <MetricTile
              label="Reminders Due"
              icon={<ListTodo className="w-3.5 h-3.5 text-amber-300" strokeWidth={1.5} aria-hidden="true" />}
              value={snapshot.reminders.dueTodayCount + snapshot.reminders.overdueCount}
              unit="due"
              metaLeft={`${snapshot.reminders.dueTodayCount} today`}
              metaRight={`${snapshot.reminders.overdueCount} overdue`}
            />

            <MetricTile
              label="Reading Today"
              icon={<BookOpen className="w-3.5 h-3.5 text-emerald-300" strokeWidth={1.5} aria-hidden="true" />}
              value={readingPagesToday}
              unit={readingPagesToday === 1 ? 'page' : 'pages'}
              metaLeft={
                readingTaskCount > 0
                  ? `${readingTaskCount} ${readingTaskCount === 1 ? 'task' : 'tasks'}`
                  : 'From Reminders'
              }
              metaRight="(xx pages)"
            />
          </section>

          {renderCalendarAndReminders(false)}
          {renderEmailTriage(true)}
          {renderCutoffCards(coreCutoffItems, 'grid-cols-1 sm:grid-cols-3')}
        </>
      )}

      {/* EVENING VIEW */}
      {isEvening && (
        <>
          <section aria-label="Evening summary metrics" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <MetricTile
              label="Today’s Activity & Stress"
              icon={<Activity className="w-3.5 h-3.5 text-emerald-300" strokeWidth={1.5} aria-hidden="true" />}
              value={
                snapshot.oura.steps != null ? intFormatter.format(snapshot.oura.steps) : '—'
              }
              unit="steps"
              metaLeft={
                <span>
                  Activity{' '}
                  <strong className={scoreColor(snapshot.oura.activityScore)}>
                    {snapshot.oura.activityScore ?? '—'}
                  </strong>
                </span>
              }
              metaRight={
                snapshot.oura.stressHighMins != null
                  ? `Stress ${snapshot.oura.stressHighMins}m`
                  : `Stress ${snapshot.oura.stress}`
              }
            />

            <MetricTile
              label="Tomorrow’s Weather"
              icon={<CloudRain className="w-3.5 h-3.5 text-[#93c5fd]" strokeWidth={1.5} aria-hidden="true" />}
              value={
                snapshot.weather?.highTomorrow != null
                  ? `${Math.round(snapshot.weather.highTomorrow)}° / ${Math.round(snapshot.weather.lowTomorrow ?? 0)}°`
                  : '—'
              }
              metaLeft={snapshot.weather?.locationLabel ?? 'Durham'}
              metaRight={
                snapshot.weather?.rainTomorrowMaxPct != null
                  ? `${snapshot.weather.rainTomorrowMaxPct}% rain`
                  : '—'
              }
            />

            <MetricTile
              label="Tomorrow’s Tasks"
              icon={<ListTodo className="w-3.5 h-3.5 text-amber-300" strokeWidth={1.5} aria-hidden="true" />}
              value={tomorrowDueCount}
              unit="due tomorrow"
              metaLeft={`${calendarEvents.length} events tmrw`}
              metaRight={`${snapshot.reminders.overdueCount} overdue`}
            />
          </section>

          {renderCalendarAndReminders(true)}
          {renderCutoffCards(coreCutoffItems, 'grid-cols-1 sm:grid-cols-3')}
        </>
      )}

      {/* FULL HUB VIEW */}
      {isFull && (
        <>
          {renderCutoffCards(fullCutoffItems, 'grid-cols-2 lg:grid-cols-4')}

          {snapshot.alerts.length > 0 && (
            <Surface variant="amber" padding="sm" className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <StatusBadge tone="amber" mono={false}>
                  Physiological Alerts ({snapshot.alerts.length})
                </StatusBadge>
              </div>
              <div className="space-y-1">
                {snapshot.alerts.map((a) => (
                  <div key={a.id} className="text-xs text-[#f4f4f5] leading-relaxed">
                    <span className="font-semibold">{a.title}:</span>{' '}
                    <span className="text-[#a1a1aa]">{a.detail}</span>
                  </div>
                ))}
              </div>
            </Surface>
          )}

          <section aria-label="Briefing summary metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <MetricTile
              label="Readiness & Sleep"
              value={
                <span className="inline-flex items-baseline gap-2">
                  <span className={scoreColor(snapshot.oura.readiness)}>
                    {snapshot.oura.readiness ?? '—'}
                  </span>
                  <span className="text-sm font-normal text-[#71717a]">/</span>
                  <span className={cn('text-lg font-medium', scoreColor(snapshot.oura.sleep))}>
                    {snapshot.oura.sleep ?? '—'}
                  </span>
                </span>
              }
              metaLeft={snapshot.oura.sleepHours != null ? `${snapshot.oura.sleepHours}h sleep` : '—'}
              metaRight={`HRV ${snapshot.oura.hrvAvg ?? '—'} ms`}
            />

            <MetricTile
              label={`${snapshot.weather?.locationLabel ?? 'Durham'} Weather`}
              icon={<CloudRain className="w-3.5 h-3.5 text-[#93c5fd]" strokeWidth={1.5} aria-hidden="true" />}
              value={snapshot.weather ? `${snapshot.weather.temp}°C` : '—'}
              badge={
                <span className="text-[11px] text-[#a1a1aa] truncate max-w-[110px] block">
                  {snapshot.weather?.label ?? 'Syncing…'}
                </span>
              }
              metaLeft={`Next 4h rain ${snapshot.weather?.rainNext4hMaxPct ?? 0}%`}
              metaRight={`AQI ${snapshot.weather?.aqi ?? '—'}`}
            />

            <MetricTile
              label="Meds & Serum PK"
              icon={<Pill className="w-3.5 h-3.5 text-emerald-300" strokeWidth={1.5} aria-hidden="true" />}
              value={snapshot.meds.currentSerumNgMl.toFixed(1)}
              unit="ng/mL now"
              metaLeft={`23:00 est ${snapshot.meds.bedtimeProjectedNgMl.toFixed(1)} ng/mL`}
              metaRight={`${snapshot.meds.totalDailyMg} mg today`}
            />

            <MetricTile
              label="Tasks & Schedule"
              icon={<ListTodo className="w-3.5 h-3.5 text-amber-300" strokeWidth={1.5} aria-hidden="true" />}
              value={snapshot.reminders.dueTodayCount + snapshot.reminders.overdueCount}
              unit="due / overdue"
              metaLeft={`${snapshot.calendar.todayCount} calendar events`}
              metaRight={`${snapshot.reminders.velocityToday?.completed ?? 0} done`}
            />
          </section>

          {renderEmailTriage(false)}
          {renderCalendarAndReminders(false)}

          {/* Vitamins, Screen Time, Batteries & Finance */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <Surface variant="primary" padding="sm" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#a1a1aa]">
                  Vitamins &amp; Stock
                </h2>
                <span className="text-[11px] font-mono tabular-nums text-[#71717a]">
                  AM:{' '}
                  <span className={snapshot.vitamins.amTaken ? 'text-emerald-300' : 'text-amber-300'}>
                    {snapshot.vitamins.amTaken ? 'Done' : 'Pending'}
                  </span>{' '}
                  · PM:{' '}
                  <span className={snapshot.vitamins.pmTaken ? 'text-emerald-300' : 'text-amber-300'}>
                    {snapshot.vitamins.pmTaken ? 'Done' : 'Pending'}
                  </span>
                </span>
              </div>
              {snapshot.vitamins.stock.length > 0 ? (
                <div className="space-y-1.5">
                  {snapshot.vitamins.stock.map((v) => (
                    <div
                      key={v.name}
                      className="flex items-center justify-between gap-2 text-xs py-1 border-b border-white/[0.04] last:border-0"
                    >
                      <span className="text-[#f4f4f5] truncate">{v.name}</span>
                      <span
                        className={cn(
                          'font-mono tabular-nums text-[11px] shrink-0',
                          v.daysRemaining <= 7 ? 'text-rose-300 font-semibold' : 'text-[#a1a1aa]',
                        )}
                      >
                        {v.count} left ({v.daysRemaining}d)
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#71717a]">No supplement inventory recorded.</p>
              )}
            </Surface>

            <Surface variant="primary" padding="sm" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#a1a1aa]">
                  Batteries &amp; Screen Time
                </h2>
                {snapshot.screentime && (
                  <span className="text-[11px] font-mono tabular-nums text-[#93c5fd]">
                    {formatHoursMins(snapshot.screentime.combinedSec)} screen
                  </span>
                )}
              </div>
              {snapshot.screentime && (
                <div className="flex items-center gap-4 text-xs text-[#f4f4f5] bg-[#16181c] border border-white/[0.06] rounded-lg px-3 py-2 font-mono tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    <Laptop className="w-3.5 h-3.5 text-[#a1a1aa]" strokeWidth={1.5} aria-hidden="true" />
                    {formatHoursMins(snapshot.screentime.macSec)}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-[#a1a1aa]" strokeWidth={1.5} aria-hidden="true" />
                    {formatHoursMins(snapshot.screentime.iphoneSec)}
                  </span>
                </div>
              )}
              <div className="space-y-1.5">
                {activeBatteries.map(([key, b]) => (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-2 text-xs py-1 border-b border-white/[0.04] last:border-0"
                  >
                    <span className="text-[#f4f4f5] inline-flex items-center gap-1.5 min-w-0">
                      {b.charging ? (
                        <BatteryCharging className="w-3.5 h-3.5 text-emerald-300 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                      ) : (
                        <Battery
                          className={cn(
                            'w-3.5 h-3.5 shrink-0',
                            b.percent !== null && b.percent < 20
                              ? 'text-rose-300'
                              : b.percent !== null && b.percent < 35
                                ? 'text-amber-300'
                                : 'text-[#71717a]',
                          )}
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                      )}
                      <span className="truncate">{b.label}</span>
                    </span>
                    <span
                      className={cn(
                        'font-mono tabular-nums text-[11px] shrink-0',
                        b.percent !== null && b.percent < 20
                          ? 'text-rose-300 font-semibold'
                          : b.percent !== null && b.percent < 35
                            ? 'text-amber-300 font-medium'
                            : 'text-[#f4f4f5]',
                      )}
                    >
                      {b.percent !== null ? `${b.percent}%` : '—'}
                    </span>
                  </div>
                ))}
                {fullBatteries.length > 0 && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setShowFullBatteries((prev) => !prev)}
                      className="w-full flex items-center justify-between text-[11px] text-[#71717a] hover:text-[#a1a1aa] cursor-pointer py-0.5"
                    >
                      <span>
                        {fullBatteries.length} {fullBatteries.length === 1 ? 'device' : 'devices'} at 100%
                      </span>
                      {showFullBatteries ? (
                        <ChevronUp className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                      )}
                    </button>
                    {showFullBatteries && (
                      <div className="mt-1 space-y-1 pl-2 border-l border-white/[0.06]">
                        {fullBatteries.map(([key, b]) => (
                          <div
                            key={key}
                            className="flex items-center justify-between gap-2 text-[11px] text-[#71717a]"
                          >
                            <span className="truncate">{b.label}</span>
                            <span className="font-mono tabular-nums">100%</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </Surface>

            <Surface variant="primary" padding="sm" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#a1a1aa]">
                  Finance &amp; Balances
                </h2>
                <Wallet className="w-3.5 h-3.5 text-emerald-300" strokeWidth={1.5} aria-hidden="true" />
              </div>
              <div className="space-y-2.5 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#a1a1aa]">Total Savings</span>
                    <span className="font-mono tabular-nums font-semibold text-emerald-300">
                      {snapshot.finance.savings.displayValue}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#16181c] overflow-hidden border border-white/[0.04]">
                    <div
                      className="h-full rounded-full bg-emerald-400/80"
                      style={{ width: `${savingsGoalPct.toFixed(1)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#71717a]">
                    <span>
                      £{snapshot.finance.savings.dailyRunwayGbp.toFixed(2)}/d vs £50/d runway
                    </span>
                    <span>{snapshot.finance.savings.daysToTarget}d to 30 Apr 2027</span>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#a1a1aa] inline-flex items-center gap-1.5">
                      <CreditCard className="w-3 h-3 text-[#71717a]" strokeWidth={1.5} aria-hidden="true" />
                      <span>Zable (Cycle)</span>
                    </span>
                    <span className="font-mono tabular-nums text-[#f4f4f5]">
                      {formatGbp(snapshot.finance.spending.zableMonthGbp)}
                      <span className="text-[#71717a]"> / £{zableCap.toFixed(2)}</span>
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#16181c] overflow-hidden border border-white/[0.04]">
                    <div
                      className={cn(
                        'h-full rounded-full',
                        zablePct >= 90
                          ? 'bg-rose-400/85'
                          : zablePct >= 70
                            ? 'bg-amber-400/85'
                            : 'bg-[#93c5fd]/85',
                      )}
                      style={{ width: `${zablePct.toFixed(1)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#71717a]">
                    <span>{snapshot.finance.spending.zableCycleCount} txns</span>
                    <span>{daysToZableReset}d until 24th reset</span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-[#a1a1aa]">Spend Today · 7d Rolling</span>
                  <span className="font-mono tabular-nums text-[#f4f4f5]">
                    {formatGbp(snapshot.finance.spending.todayGbp)}
                    <span className="text-[#71717a]"> · {formatGbp(snapshot.finance.spending.rolling7dGbp)}</span>
                  </span>
                </div>
                {snapshot.finance.gold && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#a1a1aa]">Gold (3.66g)</span>
                    <span
                      className={cn(
                        'font-mono tabular-nums',
                        snapshot.finance.gold.isProfit ? 'text-emerald-300' : 'text-rose-300',
                      )}
                    >
                      {formatGbp(snapshot.finance.gold.currentValue)} (
                      {snapshot.finance.gold.isProfit ? '+' : '−'}
                      {formatGbp(Math.abs(snapshot.finance.gold.profitLossGbp))})
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#a1a1aa]">Humber Tag</span>
                  <span className="font-mono tabular-nums text-[#f4f4f5]">
                    {snapshot.finance.humberBridge.displayValue}
                  </span>
                </div>
              </div>
            </Surface>
          </div>
        </>
      )}
    </div>
  );
}
