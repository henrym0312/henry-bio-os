'use client';

import Link from 'next/link';
import { useMemo, useState, useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  FlaskConical,
  Loader2,
  Plus,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  Trophy,
  X,
} from 'lucide-react';
import {
  createExperimentAction,
  updateExperimentStatusAction,
} from '@/app/insights/actions';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Surface } from '@/components/ui/Surface';
import {
  formatCoverageDaysBadge,
  formatDayCountPhrase,
  formatOutcomeDelta,
  formatOutcomeValue,
  getOutcomeLabel,
  pluraliseUnit,
  selectHighlightCliffs,
  selectHighlightDrivers,
  suppressContradictoryLagDrivers,
  resolveHeadlineDriverConflicts,
  type AnalyticsContrastItem,
  type AnalyticsDriverItem,
  type ConfidenceLabel,
  type EffectSizeLabel,
  type FeatureScope,
  type InsightsPayload,
  type SampleStageLabel,
  type StrengthBand,
} from '@/lib/analytics/insights-labels';
import type { ExtremeCategory } from '@/lib/analytics/personal-extremes';
import { cn } from '@/lib/utils';

type ScopeFilter = 'behavioural' | 'environmental' | 'all';
type ExtremeFilter =
  | 'all'
  | 'oura_sleep_readiness'
  | 'oura_autonomic'
  | 'activity_screen'
  | 'habits_finance';

const EXTREME_FILTERS: Array<{ key: ExtremeFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'oura_sleep_readiness', label: 'Oura Sleep & Readiness' },
  { key: 'oura_autonomic', label: 'Autonomic' },
  { key: 'activity_screen', label: 'Activity & Screen' },
  { key: 'habits_finance', label: 'Habits & Spend' },
];

function matchesExtremeFilter(category: ExtremeCategory, filter: ExtremeFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'oura_sleep_readiness') {
    return category === 'oura_sleep' || category === 'oura_readiness';
  }
  return category === filter;
}

function formatUkShortDate(dayIso: string): string {
  const dt = new Date(`${dayIso}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return dayIso;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

const OUTCOME_FILTERS = [
  { key: 'all', label: 'All Outcomes' },
  { key: 'hrv_avg_ms', label: 'HRV (Recovery)' },
  { key: 'lowest_hr_bpm', label: 'Resting Heart Rate' },
  { key: 'deep_sleep_min', label: 'Deep Sleep' },
  { key: 'sleep_efficiency_pct', label: 'Sleep Efficiency' },
  { key: 'readiness_score', label: 'Readiness Score' },
  { key: 'mental_focus', label: 'Mental Focus' },
  { key: 'task_completion_rate', label: 'Task Completion' },
] as const;

const EXPERIMENT_OUTCOME_OPTIONS = [
  { key: 'hrv_avg_ms', label: 'HRV (Recovery)' },
  { key: 'lowest_hr_bpm', label: 'Resting Heart Rate' },
  { key: 'readiness_score', label: 'Readiness Score' },
  { key: 'deep_sleep_min', label: 'Deep Sleep' },
  { key: 'sleep_efficiency_pct', label: 'Sleep Efficiency' },
  { key: 'sleep_latency_min', label: 'Time to Fall Asleep' },
  { key: 'mental_focus', label: 'Mental Focus' },
  { key: 'task_completion_rate', label: 'Task Completion' },
] as const;

const FEATURE_KEY_OPTIONS = [
  { key: 'late_comms_count', label: 'Messages After 9pm' },
  { key: 'late_night_screen_mins', label: 'Late-Night Screen Time' },
  { key: 'spend_social_pubs_gbp', label: 'Pub & Social Spending' },
  { key: 'am_pills_taken', label: 'AM Supplements' },
  { key: 'pm_pills_taken', label: 'PM Supplements' },
  { key: 'creatine_mg', label: 'Daily Creatine' },
  { key: 'time_in_daylight_mins', label: 'Time Outside in Daylight' },
  { key: 'bedtime_caffeine_mg', label: 'Caffeine Left at Bedtime' },
  { key: 'workout_mins', label: 'Exercise Time' },
  { key: 'tv_late_mins', label: 'Late-Night TV Time' },
  { key: 'alcohol_units', label: 'Alcohol Units' },
  { key: 'imessages_total', label: 'Total iMessages' },
] as const;

interface ExperimentPreset {
  label: string;
  name: string;
  hypothesis: string;
  featureKey: string;
  targetOutcomes: string[];
}

const EXPERIMENT_PRESETS: ExperimentPreset[] = [
  {
    label: 'Cap Messages After 9pm (<= 10)',
    name: 'Cap Messages After 9pm (<= 10)',
    hypothesis:
      'Keeping messaging and email activity after 9pm to 10 messages or fewer lowers evening alertness before bed, helping overnight HRV recovery and resting heart rate.',
    featureKey: 'late_comms_count',
    targetOutcomes: ['hrv_avg_ms', 'lowest_hr_bpm', 'readiness_score'],
  },
  {
    label: 'No Screens After 10pm',
    name: 'No Screens After 10pm',
    hypothesis:
      'Avoiding Mac and iPhone screen use after 10pm increases deep sleep duration, sleep efficiency, and next-morning readiness.',
    featureKey: 'late_night_screen_mins',
    targetOutcomes: ['hrv_avg_ms', 'deep_sleep_min', 'sleep_efficiency_pct'],
  },
  {
    label: 'Consistent AM & PM Supplements',
    name: 'Consistent AM & PM Supplements',
    hypothesis:
      'Taking both morning and evening supplements without missed days steadies readiness scores and overnight recovery.',
    featureKey: 'am_pills_taken',
    targetOutcomes: ['readiness_score', 'hrv_avg_ms', 'deep_sleep_min'],
  },
  {
    label: '25m+ Outdoor Daylight',
    name: '25m+ Outdoor Daylight',
    hypothesis:
      'Spending at least 25 minutes outdoors in daylight anchors circadian timing, helping sleep onset and next-day readiness.',
    featureKey: 'time_in_daylight_mins',
    targetOutcomes: ['hrv_avg_ms', 'sleep_latency_min', 'readiness_score'],
  },
];

function formatLondonTimestamp(iso: string | null): string {
  if (!iso) return 'Not yet run';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return `${new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(dt)} London`;
}

function formatPValue(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return 'n/a';
  if (val <= 0 || val < 0.000001) return '< 0.000001';
  if (val < 0.0001) return val.toFixed(6);
  if (val < 0.01) return val.toFixed(4);
  return val.toFixed(3);
}

function formatSigned(val: number, decimals = 3): string {
  const fixed = Math.abs(val).toFixed(decimals);
  return val > 0 ? `+${fixed}` : val < 0 ? `−${fixed}` : fixed;
}

function todayLondonIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function addDaysIso(dayIso: string, deltaDays: number): string {
  const dt = new Date(`${dayIso}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function confidenceBadgeStyle(label: ConfidenceLabel): string {
  if (label === 'High Confidence') {
    return 'bg-emerald-400/10 text-emerald-300 border-emerald-400/25';
  }
  if (label === 'Moderate Confidence') {
    return 'bg-sky-300/10 text-sky-300 border-sky-300/25';
  }
  return 'bg-[#111214] text-[#a1a1aa] border-white/[0.08]';
}

function sampleStageBadgeStyle(stage: SampleStageLabel): string {
  if (stage === 'Early (<45d)') {
    return 'bg-amber-400/10 text-amber-300 border-amber-400/25';
  }
  if (stage === 'Building') {
    return 'bg-sky-300/10 text-sky-300 border-sky-300/20';
  }
  return 'bg-[#111214] text-[#a1a1aa] border-white/[0.08]';
}

function strengthBadgeStyle(strength: StrengthBand, positive: boolean): string {
  if (strength === 'Strong') {
    return positive
      ? 'bg-emerald-400/10 text-emerald-300 border-emerald-400/25'
      : 'bg-rose-400/10 text-rose-300 border-rose-400/25';
  }
  if (strength === 'Moderate') {
    return 'bg-amber-400/10 text-amber-300 border-amber-400/25';
  }
  return 'bg-[#111214] text-[#a1a1aa] border-white/[0.08]';
}

function impactSizeBadgeStyle(label: EffectSizeLabel): string {
  if (label === 'Very Large') {
    return 'bg-sky-300/10 text-sky-300 border-sky-300/25';
  }
  if (label === 'Large') {
    return 'bg-emerald-400/10 text-emerald-300 border-emerald-400/25';
  }
  return 'bg-[#16181c] text-[#f4f4f5] border-white/[0.08]';
}

function contrastScopeBadge(scope: FeatureScope): string {
  return scope === 'environmental' ? 'Seasonal' : 'Habit';
}

function buildTrialDefaults(input: {
  featureKey: string;
  featureLabel: string;
  outcomeKey: string;
  outcomeLabel: string;
  comparisonLabel?: string;
}): {
  name: string;
  hypothesis: string;
  featureKey: string;
  targetOutcomes: string[];
} {
  if (input.featureKey === 'late_comms_count') {
    return {
      name: 'Cap Messages After 9pm (<= 10)',
      hypothesis:
        'Keeping evening messages after 9pm at 10 or fewer will protect overnight HRV (Recovery) and lower Resting Heart Rate.',
      featureKey: input.featureKey,
      targetOutcomes: ['hrv_avg_ms', 'lowest_hr_bpm', 'readiness_score'],
    };
  }
  if (input.featureKey === 'spend_social_pubs_gbp') {
    return {
      name: 'Zero Pub & Social Spend Weekdays',
      hypothesis: `Eliminating weekday pub and social outings for 14 days will lower Resting Heart Rate and lift next-day ${input.outcomeLabel}.`,
      featureKey: input.featureKey,
      targetOutcomes: ['lowest_hr_bpm', 'readiness_score', 'hrv_avg_ms'],
    };
  }
  if (input.featureKey === 'late_night_screen_mins') {
    return {
      name: 'No Screens After 10pm',
      hypothesis: `Capping late-night screen time to 30 mins or less will improve ${input.outcomeLabel} and deep sleep consistency.`,
      featureKey: input.featureKey,
      targetOutcomes: ['hrv_avg_ms', 'deep_sleep_min', 'sleep_efficiency_pct'],
    };
  }
  return {
    name: `14-Day ${input.featureLabel} Test`,
    hypothesis: input.comparisonLabel
      ? `Testing ${input.featureLabel} (${input.comparisonLabel}) over 14 days to verify its direct effect on ${input.outcomeLabel}.`
      : `Modifying ${input.featureLabel} for 14 days against baseline to test its effect on ${input.outcomeLabel}.`,
    featureKey: input.featureKey,
    targetOutcomes: [input.outcomeKey],
  };
}

function DriverCard({
  driver,
  variant,
  showScopeTag,
  showTechnicalStats,
  onStartTrial,
}: {
  driver: AnalyticsDriverItem;
  variant: 'positive' | 'negative';
  showScopeTag: boolean;
  showTechnicalStats: boolean;
  onStartTrial: (driver: AnalyticsDriverItem) => void;
}) {
  const isPositive = variant === 'positive';

  return (
    <div className="rounded-lg bg-[#16181c] border border-white/[0.08] p-3.5 space-y-2.5 min-w-0">
      <div className="flex items-start justify-between gap-2 min-w-0">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-[#f4f4f5] break-words">
            {driver.featureLabel}
          </div>
          <div className="text-xs text-[#71717a] mt-0.5">
            Outcome: <span className="text-[#a1a1aa]">{driver.outcomeLabel}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-1 shrink-0">
          {showScopeTag && (
            <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-[#111214] border border-white/[0.08] text-[#a1a1aa]">
              {driver.scope === 'environmental' ? 'Weather' : 'Habit'}
            </span>
          )}
          <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-sky-300/10 text-sky-300 border border-sky-300/25 whitespace-nowrap">
            {driver.lagLabel}
          </span>
        </div>
      </div>

      <p className="text-xs text-[#a1a1aa] leading-relaxed">{driver.takeawayText}</p>

      {driver.observationalCaveat && (
        <div className="rounded-md bg-amber-400/10 border border-amber-400/25 px-2.5 py-1.5 text-[11px] text-amber-300">
          {driver.observationalCaveat}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06] text-[11px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={cn(
              'px-2 py-0.5 rounded-md border font-medium whitespace-nowrap',
              strengthBadgeStyle(driver.strengthLabel, isPositive),
            )}
          >
            {driver.strengthLabel}
          </span>
          <span
            className={cn(
              'px-2 py-0.5 rounded-md border font-medium whitespace-nowrap',
              confidenceBadgeStyle(driver.confidenceLabel),
            )}
          >
            {driver.confidenceLabel}
          </span>
          {driver.isEarlySample && (
            <span
              className={cn(
                'px-2 py-0.5 rounded-md border font-medium whitespace-nowrap',
                sampleStageBadgeStyle(driver.sampleStage),
              )}
            >
              {driver.sampleStage}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <span className="text-[#71717a] font-mono tabular-nums whitespace-nowrap">
            Based on {formatDayCountPhrase(driver.sampleN)}
          </span>
          {driver.scope === 'behavioural' && (
            <button
              type="button"
              onClick={() => onStartTrial(driver)}
              className="px-2 py-0.5 rounded-md bg-sky-300/10 text-sky-300 border border-sky-300/25 hover:bg-sky-300/20 text-[11px] font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer"
            >
              Start 14-Day Trial
            </button>
          )}
        </div>
      </div>

      {showTechnicalStats && (
        <div
          translate="no"
          className="pt-2 border-t border-white/[0.06] text-[11px] font-mono tabular-nums text-[#71717a] flex flex-wrap items-center gap-x-3 gap-y-1"
        >
          <span>r = {formatSigned(driver.spearmanR, 3)}</span>
          <span>p = {formatPValue(driver.pValue)}</span>
          {driver.fdrQValue !== null && (
            <span>FDR q = {formatPValue(driver.fdrQValue)}</span>
          )}
          {driver.marginalEffect !== null && (
            <span>RidgeCV = {formatSigned(driver.marginalEffect, 3)}</span>
          )}
          <span>n = {driver.sampleN}</span>
        </div>
      )}
    </div>
  );
}

export function InsightsDashboard({
  initialData,
}: {
  initialData: InsightsPayload;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [outcomeFilter, setOutcomeFilter] = useState<string>(
    () => searchParams.get('outcome') || 'all',
  );
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>(() => {
    const raw = searchParams.get('scope');
    return raw === 'environmental' || raw === 'all' ? raw : 'behavioural';
  });
  const [uniqueHabitsOnly, setUniqueHabitsOnly] = useState(true);
  const [showTechnicalStats, setShowTechnicalStats] = useState(
    () => searchParams.get('tech') === '1',
  );
  const [showAllPositive, setShowAllPositive] = useState(false);
  const [showAllNegative, setShowAllNegative] = useState(false);
  const [showAllCliffs, setShowAllCliffs] = useState(false);
  const [showEarlyRules, setShowEarlyRules] = useState(false);
  const [contrastScope, setContrastScope] = useState<
    'all' | 'behavioural' | 'environmental'
  >('behavioural');
  const [extremeFilter, setExtremeFilter] = useState<ExtremeFilter>('all');

  const [formOpen, setFormOpen] = useState(false);
  const [expPending, startExpTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const defaultStart = useMemo(() => todayLondonIso(), []);
  const [expName, setExpName] = useState(EXPERIMENT_PRESETS[0].name);
  const [expHypothesis, setExpHypothesis] = useState(
    EXPERIMENT_PRESETS[0].hypothesis,
  );
  const [expFeatureKey, setExpFeatureKey] = useState(
    EXPERIMENT_PRESETS[0].featureKey,
  );
  const [expOutcomes, setExpOutcomes] = useState<string[]>(
    EXPERIMENT_PRESETS[0].targetOutcomes,
  );
  const [expStartDay, setExpStartDay] = useState(defaultStart);
  const [expEndDay, setExpEndDay] = useState(() => addDaysIso(defaultStart, 13));
  const [expBaselineDays, setExpBaselineDays] = useState(21);

  const updateUrlParam = (key: string, val: string | null) => {
    const params = new URLSearchParams(searchParams.toString());
    if (val === null) params.delete(key);
    else params.set(key, val);
    const qs = params.toString();
    router.replace(qs ? `/insights?${qs}` : '/insights', { scroll: false });
  };

  const filteredDrivers = useMemo(() => {
    const scoped = initialData.drivers.filter((d) => {
      if (scopeFilter !== 'all' && d.scope !== scopeFilter) return false;
      if (outcomeFilter !== 'all' && d.outcomeKey !== outcomeFilter) return false;
      return true;
    });
    return suppressContradictoryLagDrivers(scoped);
  }, [initialData.drivers, scopeFilter, outcomeFilter]);

  const { positiveDrivers, negativeDrivers } = useMemo(() => {
    const rawPositive = filteredDrivers.filter((d) => d.isPositiveEligible);
    const rawNegative = filteredDrivers.filter((d) => d.beneficialDirection === 'detrimental');
    const resolved = resolveHeadlineDriverConflicts(rawPositive, rawNegative);
    return {
      positiveDrivers: resolved.positive,
      negativeDrivers: resolved.negative,
    };
  }, [filteredDrivers]);

  const visiblePositiveDrivers = useMemo(
    () =>
      showAllPositive
        ? selectHighlightDrivers(positiveDrivers, positiveDrivers.length, false)
        : selectHighlightDrivers(positiveDrivers, 5, uniqueHabitsOnly),
    [positiveDrivers, showAllPositive, uniqueHabitsOnly],
  );

  const visibleNegativeDrivers = useMemo(
    () =>
      showAllNegative
        ? selectHighlightDrivers(negativeDrivers, negativeDrivers.length, false)
        : selectHighlightDrivers(negativeDrivers, 5, uniqueHabitsOnly),
    [negativeDrivers, showAllNegative, uniqueHabitsOnly],
  );

  const sortedCliffsAll = useMemo(() => {
    const base = initialData.thresholdCliffs.filter((c) => {
      if (outcomeFilter !== 'all' && c.outcomeKey !== outcomeFilter) return false;
      if (scopeFilter === 'environmental') return c.scope === 'environmental';
      return true;
    });
    return [...base].sort((a, b) => {
      if (a.scope !== b.scope) {
        return a.scope === 'behavioural' ? -1 : 1;
      }
      return a.pValue - b.pValue || Math.abs(b.medianDelta) - Math.abs(a.medianDelta);
    });
  }, [initialData.thresholdCliffs, outcomeFilter, scopeFilter]);

  const earlyCliffsHiddenCount = useMemo(
    () => sortedCliffsAll.filter((c) => c.isEarlySample).length,
    [sortedCliffsAll],
  );

  const sortedCliffs = useMemo(
    () => (showEarlyRules ? sortedCliffsAll : sortedCliffsAll.filter((c) => !c.isEarlySample)),
    [sortedCliffsAll, showEarlyRules],
  );

  const visibleCliffs = useMemo(
    () =>
      showAllCliffs
        ? sortedCliffs
        : selectHighlightCliffs(sortedCliffs, 6, uniqueHabitsOnly),
    [sortedCliffs, showAllCliffs, uniqueHabitsOnly],
  );

  const filteredContrasts = useMemo<AnalyticsContrastItem[]>(() => {
    if (contrastScope === 'all') return initialData.groupContrasts;
    return initialData.groupContrasts.filter((c) => c.scope === contrastScope);
  }, [initialData.groupContrasts, contrastScope]);

  const filteredExtremePairs = useMemo(() => {
    const pairs = initialData.extremes?.pairs ?? [];
    return pairs.filter((p) => matchesExtremeFilter(p.category, extremeFilter));
  }, [initialData.extremes, extremeFilter]);

  const openTrialFormWith = (suggestion: {
    name: string;
    hypothesis: string;
    featureKey: string;
    targetOutcomes: string[];
  }) => {
    const today = todayLondonIso();
    setExpName(suggestion.name);
    setExpHypothesis(suggestion.hypothesis);
    setExpFeatureKey(suggestion.featureKey);
    setExpOutcomes(suggestion.targetOutcomes);
    setExpStartDay(today);
    setExpEndDay(addDaysIso(today, 13));
    setFormError(null);
    setFormSuccess(null);
    setFormOpen(true);
    if (typeof document !== 'undefined') {
      document
        .getElementById('experiments-section')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const applyPreset = (preset: ExperimentPreset) => {
    openTrialFormWith({
      name: preset.name,
      hypothesis: preset.hypothesis,
      featureKey: preset.featureKey,
      targetOutcomes: preset.targetOutcomes,
    });
  };

  const toggleOutcomeTarget = (key: string) => {
    setExpOutcomes((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  };

  const handleCreateExperiment = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (expOutcomes.length === 0) {
      setFormError('Select at least one target outcome.');
      return;
    }

    startExpTransition(async () => {
      const res = await createExperimentAction({
        name: expName,
        hypothesis: expHypothesis,
        featureKey: expFeatureKey,
        targetOutcomes: expOutcomes,
        startDay: expStartDay,
        endDay: expEndDay,
        baselineDays: expBaselineDays,
      });
      if (!res.ok) {
        setFormError(res.error);
        return;
      }
      setFormSuccess(`Started 14-day experiment: ${res.experiment.name}`);
      setFormOpen(false);
      router.refresh();
    });
  };

  const handleStatusChange = (
    id: number,
    status: 'completed' | 'cancelled',
  ) => {
    startExpTransition(async () => {
      await updateExperimentStatusAction({
        id,
        status,
        verdict:
          status === 'completed'
            ? 'Trial period closed manually; awaiting next morning analytics scoring.'
            : 'Trial cancelled manually.',
      });
      router.refresh();
    });
  };

  const { todayScoreboard, recentShift } = initialData;
  const pillsStatusText =
    todayScoreboard.amPillsTaken === null && todayScoreboard.pmPillsTaken === null
      ? 'Pending sync'
      : `AM ${todayScoreboard.amPillsTaken ? 'Done' : 'Pending'} / PM ${todayScoreboard.pmPillsTaken ? 'Done' : 'Pending'}`;

  return (
    <div className="space-y-5">
      {/* Header */}
      <SectionHeader
        as="h1"
        title="Life Insights & Habits"
        icon={<Compass className="w-5 h-5 text-[#93c5fd]" strokeWidth={1.5} aria-hidden="true" />}
        subtitle={
          <>
            Updated {formatLondonTimestamp(initialData.latestRun?.ranAt ?? null)} · Rolling{' '}
            <span className="font-mono tabular-nums text-[#f4f4f5]">
              {initialData.latestRun?.windowDays ?? 120}-day
            </span>{' '}
            analysis across{' '}
            <span className="font-mono tabular-nums text-[#f4f4f5]">
              {formatDayCountPhrase(initialData.coverage.totalDays)}
            </span>{' '}
            of personal history
          </>
        }
        actions={
          <button
            type="button"
            aria-pressed={showTechnicalStats}
            onClick={() => {
              const next = !showTechnicalStats;
              setShowTechnicalStats(next);
              updateUrlParam('tech', next ? '1' : null);
            }}
            className={cn(
              'inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors duration-150 cursor-pointer',
              showTechnicalStats
                ? 'bg-sky-300/15 text-[#93c5fd] border-sky-300/35'
                : 'bg-[#111214] text-[#a1a1aa] border-white/[0.08] hover:text-[#f4f4f5] hover:bg-[#16181c]',
            )}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>Technical Stats</span>
            <span className="font-mono text-[10px] uppercase">
              {showTechnicalStats ? 'ON' : 'OFF'}
            </span>
          </button>
        }
      />

      {/* Today's Habit Check */}
      <Surface variant="primary" padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#f4f4f5]">
            Today’s Habit Check
          </h2>
          <span className="text-[11px] font-mono tabular-nums text-[#71717a]">
            {todayScoreboard.day} (London)
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div className="rounded-lg bg-[#16181c] border border-white/[0.08] px-3 py-2.5 min-w-0">
            <div className="text-[11px] text-[#a1a1aa] truncate">Messages After 9pm</div>
            <div
              className={cn(
                'text-sm font-mono tabular-nums font-semibold mt-0.5 whitespace-nowrap',
                todayScoreboard.lateCommsCount === null
                  ? 'text-[#71717a]'
                  : todayScoreboard.lateCommsCount > 10
                    ? 'text-rose-300'
                    : 'text-emerald-300',
              )}
            >
              {todayScoreboard.lateCommsCount !== null
                ? `${todayScoreboard.lateCommsCount} ${pluraliseUnit(todayScoreboard.lateCommsCount, 'msg', 'msgs')}`
                : 'Pending'}
            </div>
          </div>

          <div className="rounded-lg bg-[#16181c] border border-white/[0.08] px-3 py-2.5 min-w-0">
            <div className="text-[11px] text-[#a1a1aa] truncate">Caffeine at 11pm</div>
            <div
              className={cn(
                'text-sm font-mono tabular-nums font-semibold mt-0.5 whitespace-nowrap',
                todayScoreboard.bedtimeCaffeineMg > 50
                  ? 'text-amber-300'
                  : 'text-emerald-300',
              )}
            >
              {Math.round(todayScoreboard.bedtimeCaffeineMg)} mg
            </div>
          </div>

          <div className="rounded-lg bg-[#16181c] border border-white/[0.08] px-3 py-2.5 min-w-0">
            <div className="text-[11px] text-[#a1a1aa] truncate">Discretionary Spend</div>
            <div className="text-sm font-mono tabular-nums font-semibold text-[#f4f4f5] mt-0.5 whitespace-nowrap">
              {todayScoreboard.spendTotalGbp !== null
                ? `£${todayScoreboard.spendTotalGbp.toFixed(2)}`
                : 'No CSV today'}
            </div>
          </div>

          <div className="rounded-lg bg-[#16181c] border border-white/[0.08] px-3 py-2.5 min-w-0">
            <div className="text-[11px] text-[#a1a1aa] truncate">Pub &amp; Social Spend</div>
            <div
              className={cn(
                'text-sm font-mono tabular-nums font-semibold mt-0.5 whitespace-nowrap',
                todayScoreboard.spendSocialPubsGbp && todayScoreboard.spendSocialPubsGbp > 0
                  ? 'text-amber-300'
                  : 'text-[#f4f4f5]',
              )}
            >
              {todayScoreboard.spendSocialPubsGbp !== null
                ? `£${todayScoreboard.spendSocialPubsGbp.toFixed(2)}`
                : 'No CSV today'}
            </div>
          </div>

          <div className="rounded-lg bg-[#16181c] border border-white/[0.08] px-3 py-2.5 min-w-0">
            <div className="text-[11px] text-[#a1a1aa] truncate">AM / PM Pills</div>
            <div
              className={cn(
                'text-xs font-mono font-semibold mt-1 whitespace-nowrap',
                todayScoreboard.amPillsTaken && todayScoreboard.pmPillsTaken
                  ? 'text-emerald-300'
                  : 'text-[#f4f4f5]',
              )}
            >
              {pillsStatusText}
            </div>
          </div>

          <Link
            href="/log"
            className={cn(
              'rounded-lg px-3 py-2.5 border transition-colors duration-150 flex flex-col justify-between min-w-0',
              todayScoreboard.checkInLogged
                ? 'bg-emerald-400/[0.07] border-emerald-400/25 hover:border-emerald-400/45'
                : 'bg-sky-300/10 border-sky-300/30 hover:bg-sky-300/20',
            )}
          >
            <div className="text-[11px] text-[#a1a1aa]">Daily Check-In</div>
            <div
              className={cn(
                'text-xs font-semibold mt-0.5 flex items-center justify-between gap-1 whitespace-nowrap',
                todayScoreboard.checkInLogged ? 'text-emerald-300' : 'text-[#93c5fd]',
              )}
            >
              <span>{todayScoreboard.checkInLogged ? 'Logged today' : 'Log now (10s)'}</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            </div>
          </Link>
        </div>
      </Surface>

      {/* Last 14 Days vs. Previous 30 Days Shift */}
      <Surface variant="primary" padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#f4f4f5]">
            Last 14 Days vs. Previous 30 Days
          </h2>
          <span className="text-[11px] text-[#71717a]">
            Recent 14-day average compared with prior 30-day baseline
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {recentShift.map((item) => (
            <div
              key={item.key}
              className="rounded-lg bg-[#16181c] border border-white/[0.06] px-3 py-2.5 space-y-1 min-w-0"
            >
              <div className="text-[11px] text-[#a1a1aa] truncate">{item.label}</div>
              <div className="flex items-baseline justify-between gap-2 min-w-0">
                <span className="text-sm font-mono tabular-nums font-semibold text-[#f4f4f5] whitespace-nowrap">
                  {item.nNow > 0 ? item.nowFormatted : 'No logs yet'}
                </span>
                {item.deltaFormatted && (
                  <span
                    className={cn(
                      'text-[11px] font-mono tabular-nums font-semibold px-1.5 py-0.5 rounded whitespace-nowrap',
                      item.isFavourable === true
                        ? 'bg-emerald-400/10 text-emerald-300'
                        : item.isFavourable === false
                          ? 'bg-rose-400/10 text-rose-300'
                          : 'bg-[#111214] text-[#a1a1aa]',
                    )}
                  >
                    {item.deltaFormatted}
                  </span>
                )}
              </div>
              <div className="text-[10px] font-mono tabular-nums text-[#71717a] whitespace-nowrap">
                Prior 30d: {item.nBefore > 0 ? item.beforeFormatted : 'No data'}
              </div>
            </div>
          ))}
        </div>
      </Surface>

      {/* Telemetry Coverage Strip */}
      <Surface variant="primary" padding="md" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#f4f4f5]">
            Data Sources Connected
          </h2>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#a1a1aa]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400" aria-hidden="true" />
              Established (30+ days)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#93c5fd]" aria-hidden="true" />
              Warming up
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#71717a]" aria-hidden="true" />
              Awaiting first log
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {initialData.coverage.domains.map((domain) => (
            <div
              key={domain.key}
              title={formatDayCountPhrase(domain.days)}
              className={cn(
                'rounded-lg px-3 py-2 border flex items-center justify-between gap-2 min-w-0',
                domain.status === 'active'
                  ? 'bg-[#16181c] border-emerald-400/25'
                  : domain.status === 'warming'
                    ? 'bg-[#16181c] border-sky-300/25'
                    : 'bg-[#16181c] border-white/[0.06]',
              )}
            >
              <span className="text-[11px] text-[#f4f4f5] truncate">
                {domain.label}
              </span>
              <span
                className={cn(
                  'text-xs font-mono tabular-nums font-semibold shrink-0 whitespace-nowrap',
                  domain.status === 'active'
                    ? 'text-emerald-300'
                    : domain.status === 'warming'
                      ? 'text-[#93c5fd]'
                      : 'text-[#71717a]',
                )}
              >
                {formatCoverageDaysBadge(domain.days)}
              </span>
            </div>
          ))}
        </div>
      </Surface>

      {/* Actionable Behavioural Drivers & Drains */}
      <Surface variant="primary" padding="md" className="space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#f4f4f5]">
              What Helps vs. What Drains Your Recovery
            </h2>
            <p className="text-xs text-[#a1a1aa] mt-0.5">
              Ranked by sample strength and confidence across your daily habits, screen time, spending, and environment.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Habit grouping"
              className="inline-flex rounded-lg bg-[#16181c] p-1 border border-white/[0.08]"
            >
              <button
                type="button"
                aria-pressed={uniqueHabitsOnly}
                onClick={() => setUniqueHabitsOnly(true)}
                className={cn(
                  'px-2.5 py-1 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer',
                  uniqueHabitsOnly
                    ? 'bg-[#111214] text-[#f4f4f5] border border-white/[0.12]'
                    : 'text-[#a1a1aa] hover:text-[#f4f4f5] border border-transparent',
                )}
              >
                Unique habits
              </button>
              <button
                type="button"
                aria-pressed={!uniqueHabitsOnly}
                onClick={() => setUniqueHabitsOnly(false)}
                className={cn(
                  'px-2.5 py-1 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer',
                  !uniqueHabitsOnly
                    ? 'bg-[#111214] text-[#f4f4f5] border border-white/[0.12]'
                    : 'text-[#a1a1aa] hover:text-[#f4f4f5] border border-transparent',
                )}
              >
                All variants
              </button>
            </div>

            <div
              role="group"
              aria-label="Driver scope"
              className="inline-flex rounded-lg bg-[#16181c] p-1 border border-white/[0.08]"
            >
              {(
                [
                  { key: 'behavioural', label: 'Habits & Choices' },
                  { key: 'environmental', label: 'Weather & Season' },
                  { key: 'all', label: 'All' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={scopeFilter === opt.key}
                  onClick={() => {
                    setScopeFilter(opt.key);
                    updateUrlParam('scope', opt.key === 'behavioural' ? null : opt.key);
                  }}
                  className={cn(
                    'px-2.5 py-1 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer',
                    scopeFilter === opt.key
                      ? 'bg-[#93c5fd] text-[#09090b] font-semibold'
                      : 'text-[#a1a1aa] hover:text-[#f4f4f5]',
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Outcome Filter Pills */}
        <div role="group" aria-label="Filter by physiological outcome" className="flex flex-wrap gap-1.5">
          {OUTCOME_FILTERS.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={outcomeFilter === item.key}
              onClick={() => {
                setOutcomeFilter(item.key);
                updateUrlParam('outcome', item.key === 'all' ? null : item.key);
              }}
              className={cn(
                'px-2.5 py-1 rounded-md text-xs font-medium border transition-colors duration-150 cursor-pointer',
                outcomeFilter === item.key
                  ? 'bg-sky-300/15 text-[#93c5fd] border-sky-300/35'
                  : 'bg-[#16181c] text-[#a1a1aa] border-white/[0.08] hover:text-[#f4f4f5]',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Positive Drivers Column */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                <span>Top Positive Drivers (Do More)</span>
              </span>
              <span className="text-[11px] font-mono tabular-nums text-[#71717a]">
                {positiveDrivers.length} found
              </span>
            </div>

            {visiblePositiveDrivers.length === 0 ? (
              <div className="rounded-lg bg-[#16181c] border border-white/[0.06] p-4 text-xs text-[#a1a1aa]">
                No positive habit claims passed sample-size guardrails for this filter yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {visiblePositiveDrivers.map((driver) => (
                  <DriverCard
                    key={driver.id}
                    driver={driver}
                    variant="positive"
                    showScopeTag={scopeFilter === 'all'}
                    showTechnicalStats={showTechnicalStats}
                    onStartTrial={(d) =>
                      openTrialFormWith(
                        buildTrialDefaults({
                          featureKey: d.featureKey,
                          featureLabel: d.featureLabel,
                          outcomeKey: d.outcomeKey,
                          outcomeLabel: d.outcomeLabel,
                        }),
                      )
                    }
                  />
                ))}
              </div>
            )}

            {(positiveDrivers.length > visiblePositiveDrivers.length || showAllPositive) && (
              <button
                type="button"
                onClick={() => setShowAllPositive((v) => !v)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#16181c] border border-white/[0.08] text-xs text-[#f4f4f5] hover:bg-[#1c1f24] hover:border-white/[0.14] transition-colors duration-150 cursor-pointer"
              >
                {showAllPositive ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                    <span>Show less</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                    <span>Show all {positiveDrivers.length} positive drivers</span>
                  </>
                )}
              </button>
            )}
          </div>

          {/* Negative Drains Column */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                <TrendingDown className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                <span>Top Drains &amp; Suppressors (Reduce)</span>
              </span>
              <span className="text-[11px] font-mono tabular-nums text-[#71717a]">
                {negativeDrivers.length} found
              </span>
            </div>

            {visibleNegativeDrivers.length === 0 ? (
              <div className="rounded-lg bg-[#16181c] border border-white/[0.06] p-4 text-xs text-[#a1a1aa]">
                No negative drains matched this filter yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {visibleNegativeDrivers.map((driver) => (
                  <DriverCard
                    key={driver.id}
                    driver={driver}
                    variant="negative"
                    showScopeTag={scopeFilter === 'all'}
                    showTechnicalStats={showTechnicalStats}
                    onStartTrial={(d) =>
                      openTrialFormWith(
                        buildTrialDefaults({
                          featureKey: d.featureKey,
                          featureLabel: d.featureLabel,
                          outcomeKey: d.outcomeKey,
                          outcomeLabel: d.outcomeLabel,
                        }),
                      )
                    }
                  />
                ))}
              </div>
            )}

            {(negativeDrivers.length > visibleNegativeDrivers.length || showAllNegative) && (
              <button
                type="button"
                onClick={() => setShowAllNegative((v) => !v)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#16181c] border border-white/[0.08] text-xs text-[#f4f4f5] hover:bg-[#1c1f24] hover:border-white/[0.14] transition-colors duration-150 cursor-pointer"
              >
                {showAllNegative ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                    <span>Show less</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                    <span>Show all {negativeDrivers.length} drains</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </Surface>

      {/* Personal Operating Rules (Threshold Cliffs) */}
      <Surface variant="primary" padding="md" className="space-y-3.5">
        <SectionHeader
          title="Personal Operating Rules"
          subtitle="Clear day-to-day cutoff points where your recovery or sleep noticeably shifts."
          actions={
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-mono tabular-nums text-[#71717a]">
                Showing {visibleCliffs.length} of {sortedCliffs.length} rules
              </span>
              <button
                type="button"
                aria-pressed={showEarlyRules}
                onClick={() => setShowEarlyRules((v) => !v)}
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors duration-150 cursor-pointer',
                  showEarlyRules
                    ? 'bg-amber-400/15 text-amber-300 border-amber-400/35'
                    : 'bg-[#16181c] text-[#a1a1aa] border-white/[0.08] hover:text-[#f4f4f5]',
                )}
              >
                <span>Show Early Signals</span>
                <span className="font-mono text-[10px] uppercase">
                  {showEarlyRules ? 'ON' : `OFF${earlyCliffsHiddenCount > 0 ? ` (${earlyCliffsHiddenCount})` : ''}`}
                </span>
              </button>
            </div>
          }
        />

        {visibleCliffs.length === 0 ? (
          <div className="rounded-lg bg-[#16181c] border border-white/[0.06] p-4 text-xs text-[#a1a1aa]">
            No operating rules found for the selected filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {visibleCliffs.map((cliff) => {
              const totalDays = cliff.lowN + cliff.highN;
              const impactColor =
                Math.abs(cliff.medianDelta) < 0.05
                  ? 'text-[#71717a]'
                  : cliff.isBeneficialDelta
                    ? 'text-emerald-300'
                    : 'text-rose-300';

              return (
                <div
                  key={cliff.id}
                  className="rounded-lg bg-[#16181c] border border-white/[0.08] p-3.5 space-y-2.5 min-w-0"
                >
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#f4f4f5]">
                        {cliff.featureLabel}
                      </div>
                      <div className="text-[11px] text-[#71717a] mt-0.5">
                        {cliff.comparisonLabel}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1 shrink-0">
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-[#111214] text-[#a1a1aa] border border-white/[0.08] whitespace-nowrap">
                        {cliff.timingLabel}
                      </span>
                      <span
                        className={cn(
                          'text-[10px] font-medium px-2 py-0.5 rounded-md border whitespace-nowrap',
                          confidenceBadgeStyle(cliff.confidenceLabel),
                        )}
                      >
                        {cliff.confidenceLabel}
                      </span>
                      {cliff.isEarlySample && (
                        <span
                          className={cn(
                            'text-[10px] font-medium px-2 py-0.5 rounded-md border whitespace-nowrap',
                            sampleStageBadgeStyle(cliff.sampleStage),
                          )}
                        >
                          {cliff.sampleStage}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div
                      className={cn(
                        'text-base font-mono tabular-nums font-semibold tracking-tight',
                        impactColor,
                      )}
                    >
                      {formatOutcomeDelta(cliff.outcomeKey, cliff.medianDelta)}{' '}
                      <span className="text-xs font-sans font-medium text-[#f4f4f5]">
                        {cliff.outcomeLabel}
                      </span>
                    </div>
                    <p className="text-xs text-[#a1a1aa] leading-relaxed">{cliff.plainVerdict}</p>
                    {cliff.observationalCaveat && (
                      <div className="rounded-md bg-amber-400/10 border border-amber-400/25 px-2.5 py-1.5 text-[11px] text-amber-300">
                        {cliff.observationalCaveat}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/[0.06] text-xs">
                    <div className="rounded-md bg-[#111214] px-2.5 py-1.5 border border-white/[0.06]">
                      <div className="text-[11px] text-[#71717a] truncate">
                        {cliff.lowBucketLabel}
                      </div>
                      <div className="font-mono tabular-nums text-[#f4f4f5] font-semibold mt-0.5 whitespace-nowrap">
                        {formatOutcomeValue(cliff.outcomeKey, cliff.lowMedian)}
                      </div>
                    </div>
                    <div className="rounded-md bg-[#111214] px-2.5 py-1.5 border border-white/[0.06]">
                      <div className="text-[11px] text-[#71717a] truncate">
                        {cliff.highBucketLabel}
                      </div>
                      <div className="font-mono tabular-nums text-[#f4f4f5] font-semibold mt-0.5 whitespace-nowrap">
                        {formatOutcomeValue(cliff.outcomeKey, cliff.highMedian)}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#71717a]">
                    <span className="font-mono tabular-nums whitespace-nowrap">
                      Based on {formatDayCountPhrase(totalDays)}
                    </span>
                    <div className="flex items-center gap-2.5">
                      {showTechnicalStats && (
                        <span translate="no" className="font-mono tabular-nums whitespace-nowrap">
                          p = {formatPValue(cliff.pValue)} · n = {cliff.lowN} vs {cliff.highN}
                        </span>
                      )}
                      {cliff.scope === 'behavioural' && (
                        <button
                          type="button"
                          onClick={() =>
                            openTrialFormWith(
                              buildTrialDefaults({
                                featureKey: cliff.featureKey,
                                featureLabel: cliff.featureLabel,
                                outcomeKey: cliff.outcomeKey,
                                outcomeLabel: cliff.outcomeLabel,
                                comparisonLabel: cliff.comparisonLabel,
                              }),
                            )
                          }
                          className="px-2 py-0.5 rounded-md bg-sky-300/10 text-sky-300 border border-sky-300/25 hover:bg-sky-300/20 text-[11px] font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer"
                        >
                          Start 14-Day Trial
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {(sortedCliffs.length > visibleCliffs.length || showAllCliffs) && (
          <div className="pt-1 flex justify-center">
            <button
              type="button"
              onClick={() => setShowAllCliffs((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#16181c] border border-white/[0.08] text-xs text-[#f4f4f5] hover:bg-[#1c1f24] hover:border-white/[0.14] transition-colors duration-150 cursor-pointer"
            >
              {showAllCliffs
                ? 'Show less'
                : `Show all ${sortedCliffs.length} rules`}
            </button>
          </div>
        )}
      </Surface>

      {/* Best 10% vs Worst 10% Days Fingerprint */}
      <Surface variant="primary" padding="md" className="space-y-3.5">
        <SectionHeader
          title="Your Best Days vs. Worst Days"
          subtitle="Averages from your top 10% recovery days compared with your bottom 10% days."
          actions={
            <div
              role="group"
              aria-label="Filter contrast table by scope"
              className="inline-flex rounded-lg bg-[#16181c] p-1 border border-white/[0.08]"
            >
              {(
                [
                  { key: 'all', label: 'All' },
                  { key: 'behavioural', label: 'Habits Only' },
                  { key: 'environmental', label: 'Seasonal Only' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={contrastScope === opt.key}
                  onClick={() => setContrastScope(opt.key)}
                  className={cn(
                    'px-2.5 py-1 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer',
                    contrastScope === opt.key
                      ? 'bg-[#93c5fd] text-[#09090b] font-semibold'
                      : 'text-[#a1a1aa] hover:text-[#f4f4f5]',
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          }
        />

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-[11px] uppercase tracking-wider text-[#71717a]">
                <th className="py-2.5 pr-4 font-medium">Habit or Factor</th>
                <th className="py-2.5 px-3 font-medium">Type</th>
                <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">Best 10% Days</th>
                <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">Worst 10% Days</th>
                <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">Days Compared</th>
                <th className="py-2.5 pl-3 text-right font-medium whitespace-nowrap">Impact Size</th>
                {showTechnicalStats && (
                  <th className="py-2.5 pl-3 text-right font-mono font-medium whitespace-nowrap">
                    Cohen’s d
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {filteredContrasts.slice(0, 18).map((c) => (
                <tr key={c.id} className="hover:bg-[#16181c] transition-colors duration-150">
                  <td className="py-2.5 pr-4 font-medium text-[#f4f4f5]">
                    {c.featureLabel}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span
                      className={cn(
                        'text-[10px] font-medium px-2 py-0.5 rounded-md border',
                        c.scope === 'behavioural'
                          ? 'bg-sky-300/10 text-sky-300 border-sky-300/25'
                          : 'bg-[#16181c] text-[#a1a1aa] border-white/[0.08]',
                      )}
                    >
                      {contrastScopeBadge(c.scope)}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-300 whitespace-nowrap">
                    {c.best10Formatted}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-300 whitespace-nowrap">
                    {c.worst10Formatted}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#71717a] whitespace-nowrap">
                    {formatDayCountPhrase(c.sampleN)}
                  </td>
                  <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                    <span
                      className={cn(
                        'inline-block text-[10px] font-medium px-2 py-0.5 rounded-md border',
                        impactSizeBadgeStyle(c.effectSizeLabel),
                      )}
                    >
                      {c.effectSizeLabel}
                    </span>
                  </td>
                  {showTechnicalStats && (
                    <td className="py-2.5 pl-3 text-right font-mono tabular-nums font-semibold text-[#f4f4f5] whitespace-nowrap">
                      {formatSigned(c.effectSizeD, 3)}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Surface>

      {/* All-Time Personal Records & Extremes (Best vs. Worst) */}
      {initialData.extremes && initialData.extremes.pairs.length > 0 && (
        <Surface variant="primary" padding="md" className="space-y-4">
          <SectionHeader
            title="All-Time Records (Best vs. Worst)"
            icon={<Trophy className="w-4 h-4 text-emerald-300" strokeWidth={1.5} aria-hidden="true" />}
            subtitle={initialData.extremes.fullNightRule}
            actions={
              <div
                role="group"
                aria-label="Filter all-time records by category"
                className="flex flex-wrap rounded-lg bg-[#16181c] p-1 border border-white/[0.08] gap-0.5"
              >
                {EXTREME_FILTERS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    aria-pressed={extremeFilter === opt.key}
                    onClick={() => setExtremeFilter(opt.key)}
                    className={cn(
                      'px-2.5 py-1 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap',
                      extremeFilter === opt.key
                        ? 'bg-[#93c5fd] text-[#09090b] font-semibold'
                        : 'text-[#a1a1aa] hover:text-[#f4f4f5]',
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            }
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Left Column: All-Time Best */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                  <span>All-Time Best</span>
                </span>
                <span className="text-[11px] font-mono tabular-nums text-[#71717a]">
                  {filteredExtremePairs.length} metrics
                </span>
              </div>

              <div className="space-y-2">
                {filteredExtremePairs.map((pair) => {
                  const rec = pair.best;
                  return (
                    <div
                      key={`best-${pair.metricKey}`}
                      className="rounded-lg bg-[#16181c] border border-emerald-400/20 px-3.5 py-2.5 flex items-center justify-between gap-3 min-w-0"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-xs font-semibold text-[#f4f4f5] truncate">
                          {rec.label}
                        </div>
                        <div className="text-[11px] text-[#71717a] truncate">{rec.context}</div>
                      </div>
                      <div className="shrink-0 text-right space-y-0.5">
                        <div className="text-sm font-mono tabular-nums font-semibold text-emerald-300 whitespace-nowrap">
                          {rec.value}
                        </div>
                        {rec.sleepLinkDay ? (
                          <Link
                            href={`/sleep?day=${encodeURIComponent(rec.sleepLinkDay)}`}
                            className="inline-block text-[11px] font-mono tabular-nums text-[#93c5fd] hover:underline whitespace-nowrap"
                          >
                            {formatUkShortDate(rec.day)} ({rec.day})
                          </Link>
                        ) : (
                          <div className="text-[11px] font-mono tabular-nums text-[#a1a1aa] whitespace-nowrap">
                            {formatUkShortDate(rec.day)} ({rec.day})
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right Column: All-Time Worst */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                  <TrendingDown className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                  <span>All-Time Worst</span>
                </span>
                <span className="text-[11px] font-mono tabular-nums text-[#71717a]">
                  Across {filteredExtremePairs[0]?.totalDays ?? 0}+ days
                </span>
              </div>

              <div className="space-y-2">
                {filteredExtremePairs.map((pair) => {
                  const rec = pair.worst;
                  return (
                    <div
                      key={`worst-${pair.metricKey}`}
                      className="rounded-lg bg-[#16181c] border border-amber-400/20 px-3.5 py-2.5 flex items-center justify-between gap-3 min-w-0"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-xs font-semibold text-[#f4f4f5] truncate">
                          {rec.label}
                        </div>
                        <div className="text-[11px] text-[#71717a] truncate">{rec.context}</div>
                      </div>
                      <div className="shrink-0 text-right space-y-0.5">
                        <div className="text-sm font-mono tabular-nums font-semibold text-amber-300 whitespace-nowrap">
                          {rec.value}
                        </div>
                        {rec.sleepLinkDay ? (
                          <Link
                            href={`/sleep?day=${encodeURIComponent(rec.sleepLinkDay)}`}
                            className="inline-block text-[11px] font-mono tabular-nums text-[#93c5fd] hover:underline whitespace-nowrap"
                          >
                            {formatUkShortDate(rec.day)} ({rec.day})
                          </Link>
                        ) : (
                          <div className="text-[11px] font-mono tabular-nums text-[#a1a1aa] whitespace-nowrap">
                            {formatUkShortDate(rec.day)} ({rec.day})
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </Surface>
      )}

      {/* Personal 14-Day Experiments */}
      <Surface id="experiments-section" variant="primary" padding="md" className="space-y-4 scroll-mt-20">
        <SectionHeader
          title="Personal 14-Day Experiments"
          icon={<FlaskConical className="w-4 h-4 text-[#93c5fd]" strokeWidth={1.5} aria-hidden="true" />}
          subtitle="Test one habit change at a time and automatically compare against your prior baseline."
          actions={
            <button
              type="button"
              aria-expanded={formOpen}
              onClick={() => setFormOpen((open) => !open)}
              className={cn(
                'inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer',
                formOpen
                  ? 'bg-[#16181c] border border-white/[0.12] text-[#f4f4f5] hover:bg-[#1c1f24]'
                  : 'bg-[#93c5fd] text-[#09090b] hover:bg-[#bfdbfe]',
              )}
            >
              {formOpen ? (
                <>
                  <X className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>Close Form</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>New Experiment</span>
                </>
              )}
            </button>
          }
        />

        <div aria-live="polite" className="space-y-2">
          {formError && (
            <div role="alert" className="rounded-lg bg-rose-400/10 border border-rose-400/30 p-3 text-xs text-rose-300">
              {formError}
            </div>
          )}
          {formSuccess && (
            <div className="rounded-lg bg-emerald-400/10 border border-emerald-400/25 p-3 text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <span>{formSuccess}</span>
            </div>
          )}
        </div>

        {formOpen && (
          <form
            onSubmit={handleCreateExperiment}
            className="rounded-lg bg-[#16181c] border border-white/[0.1] p-4 space-y-4"
          >
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#a1a1aa]">
                Quick Presets
              </div>
              <div className="flex flex-wrap gap-1.5">
                {EXPERIMENT_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className="px-2.5 py-1 rounded-md bg-[#111214] border border-white/[0.1] text-xs text-[#a1a1aa] hover:border-sky-300/45 hover:text-[#f4f4f5] transition-colors duration-150 cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="exp-name"
                  className="block text-[11px] uppercase tracking-wider text-[#a1a1aa] mb-1.5"
                >
                  Trial Name
                </label>
                <input
                  id="exp-name"
                  name="expName"
                  type="text"
                  autoComplete="off"
                  required
                  value={expName}
                  onChange={(e) => setExpName(e.target.value)}
                  className="w-full rounded-lg bg-[#111214] border border-white/[0.12] px-3 py-2 text-xs text-[#f4f4f5] focus-visible:outline-2 focus-visible:outline-[#93c5fd]/80"
                />
              </div>

              <div>
                <label
                  htmlFor="exp-feature"
                  className="block text-[11px] uppercase tracking-wider text-[#a1a1aa] mb-1.5"
                >
                  Habit to Test
                </label>
                <select
                  id="exp-feature"
                  name="expFeatureKey"
                  value={expFeatureKey}
                  onChange={(e) => setExpFeatureKey(e.target.value)}
                  className="w-full rounded-lg bg-[#111214] border border-white/[0.12] px-3 py-2 text-xs text-[#f4f4f5] focus-visible:outline-2 focus-visible:outline-[#93c5fd]/80"
                >
                  {FEATURE_KEY_OPTIONS.map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="exp-hypothesis"
                className="block text-[11px] uppercase tracking-wider text-[#a1a1aa] mb-1.5"
              >
                What You Expect to Improve
              </label>
              <textarea
                id="exp-hypothesis"
                name="expHypothesis"
                rows={2}
                required
                value={expHypothesis}
                onChange={(e) => setExpHypothesis(e.target.value)}
                className="w-full rounded-lg bg-[#111214] border border-white/[0.12] px-3 py-2 text-xs text-[#f4f4f5] focus-visible:outline-2 focus-visible:outline-[#93c5fd]/80"
              />
            </div>

            <fieldset className="space-y-1.5">
              <legend className="block text-[11px] uppercase tracking-wider text-[#a1a1aa]">
                Outcomes to Track
              </legend>
              <div className="flex flex-wrap gap-1.5">
                {EXPERIMENT_OUTCOME_OPTIONS.map((opt) => {
                  const selected = expOutcomes.includes(opt.key);
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleOutcomeTarget(opt.key)}
                      className={cn(
                        'px-2.5 py-1 rounded-md text-xs border transition-colors duration-150 cursor-pointer',
                        selected
                          ? 'bg-sky-300/15 text-[#93c5fd] border-sky-300/35'
                          : 'bg-[#111214] text-[#a1a1aa] border-white/[0.08] hover:text-[#f4f4f5]',
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="exp-start"
                  className="block text-[11px] uppercase tracking-wider text-[#a1a1aa] mb-1.5"
                >
                  Start Date
                </label>
                <input
                  id="exp-start"
                  name="expStartDay"
                  type="date"
                  required
                  value={expStartDay}
                  onChange={(e) => setExpStartDay(e.target.value)}
                  className="w-full rounded-lg bg-[#111214] border border-white/[0.12] px-3 py-2 text-xs font-mono text-[#f4f4f5] focus-visible:outline-2 focus-visible:outline-[#93c5fd]/80"
                />
              </div>
              <div>
                <label
                  htmlFor="exp-end"
                  className="block text-[11px] uppercase tracking-wider text-[#a1a1aa] mb-1.5"
                >
                  End Date
                </label>
                <input
                  id="exp-end"
                  name="expEndDay"
                  type="date"
                  required
                  value={expEndDay}
                  onChange={(e) => setExpEndDay(e.target.value)}
                  className="w-full rounded-lg bg-[#111214] border border-white/[0.12] px-3 py-2 text-xs font-mono text-[#f4f4f5] focus-visible:outline-2 focus-visible:outline-[#93c5fd]/80"
                />
              </div>
              <div>
                <label
                  htmlFor="exp-baseline"
                  className="block text-[11px] uppercase tracking-wider text-[#a1a1aa] mb-1.5"
                >
                  Baseline Days
                </label>
                <input
                  id="exp-baseline"
                  name="expBaselineDays"
                  type="number"
                  inputMode="numeric"
                  min={7}
                  max={90}
                  required
                  value={expBaselineDays}
                  onChange={(e) => setExpBaselineDays(Number(e.target.value) || 21)}
                  className="w-full rounded-lg bg-[#111214] border border-white/[0.12] px-3 py-2 text-xs font-mono tabular-nums text-[#f4f4f5] focus-visible:outline-2 focus-visible:outline-[#93c5fd]/80"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="px-3 py-1.5 rounded-lg bg-[#111214] border border-white/[0.1] text-xs text-[#a1a1aa] hover:text-[#f4f4f5] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={expPending}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#93c5fd] text-[#09090b] text-xs font-semibold hover:bg-[#bfdbfe] disabled:opacity-60 cursor-pointer"
              >
                {expPending && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" strokeWidth={1.75} aria-hidden="true" />
                )}
                <span>{expPending ? 'Starting Trial…' : 'Start Trial'}</span>
              </button>
            </div>
          </form>
        )}

        {initialData.experiments.length === 0 ? (
          <div className="rounded-lg bg-[#16181c] border border-dashed border-white/[0.08] p-5 text-center space-y-1">
            <p className="text-xs font-medium text-[#f4f4f5]">
              No Experiments Running Yet
            </p>
            <p className="text-xs text-[#a1a1aa]">
              Select “Start 14-Day Trial” on any rule above or “New Experiment” to begin testing a habit.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {initialData.experiments.map((exp) => (
              <div
                key={exp.id}
                className="rounded-lg bg-[#16181c] border border-white/[0.08] p-4 space-y-2.5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-semibold text-[#f4f4f5]">
                      {exp.name}
                    </span>
                    <StatusBadge
                      tone={
                        exp.status === 'active'
                          ? 'ice'
                          : exp.status === 'completed'
                            ? 'emerald'
                            : 'neutral'
                      }
                      showIcon={false}
                      className="text-[10px] uppercase"
                    >
                      {exp.status}
                    </StatusBadge>
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-[#71717a]">
                    {exp.startDay} to {exp.endDay} ({formatDayCountPhrase(exp.baselineDays)} baseline)
                  </div>
                </div>

                <p className="text-xs text-[#a1a1aa] leading-relaxed">
                  {exp.hypothesis}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06] text-[11px]">
                  <span className="text-[#71717a]">
                    Tracking: {exp.targetOutcomes.map((o) => getOutcomeLabel(o)).join(', ')}
                  </span>

                  {exp.status === 'active' && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={expPending}
                        onClick={() => handleStatusChange(exp.id, 'completed')}
                        className="px-2.5 py-1 rounded-md bg-emerald-400/10 text-emerald-300 border border-emerald-400/25 text-[11px] font-medium hover:bg-emerald-400/20 transition-colors duration-150 cursor-pointer"
                      >
                        Mark Completed
                      </button>
                      <button
                        type="button"
                        disabled={expPending}
                        onClick={() => handleStatusChange(exp.id, 'cancelled')}
                        className="px-2.5 py-1 rounded-md bg-[#111214] text-[#a1a1aa] border border-white/[0.1] text-[11px] font-medium hover:text-[#f4f4f5] transition-colors duration-150 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>

                {exp.verdict && (
                  <div className="rounded-md bg-[#111214] border border-white/[0.06] px-3 py-2 text-xs text-[#a1a1aa]">
                    Verdict: {exp.verdict}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Surface>
    </div>
  );
}
