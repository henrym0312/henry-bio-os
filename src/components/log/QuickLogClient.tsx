'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Coffee, Loader2, PlusCircle } from 'lucide-react';
import {
  submitDailyCheckIn,
  submitQuickCaffeine,
} from '@/app/log/actions';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Surface } from '@/components/ui/Surface';
import type { QuickLogInitialState } from '@/lib/life/quick-log';
import { cn } from '@/lib/utils';

const SCALE_1_TO_10 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

const SOCIAL_BANDWIDTH_OPTIONS = [
  { value: 0, label: '0 Solo', detail: 'Quiet / alone' },
  { value: 1, label: '1 Routine', detail: 'Normal contact' },
  { value: 2, label: '2 Energising', detail: 'Good company' },
  { value: 3, label: '3 Heavy', detail: 'Draining social load' },
] as const;

function formatLondonTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(dt);
}

function ScoreButtonRow({
  id,
  label,
  lowHint,
  highHint,
  value,
  onChange,
}: {
  id: string;
  label: string;
  lowHint: string;
  highHint: string;
  value: number;
  onChange: (next: number) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <legend id={id} className="text-sm font-medium text-[#f4f4f5]">
          {label}
        </legend>
        <span className="text-xs font-mono tabular-nums text-[#93c5fd] font-semibold">
          {value} / 10
        </span>
      </div>

      <div
        role="radiogroup"
        aria-labelledby={id}
        className="grid grid-cols-5 sm:grid-cols-10 gap-1.5"
      >
        {SCALE_1_TO_10.map((num) => {
          const selected = value === num;
          return (
            <button
              key={num}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`${label}: ${num} of 10`}
              onClick={() => onChange(num)}
              className={cn(
                'min-h-[44px] rounded-lg border text-sm font-mono tabular-nums font-semibold transition-[background-color,border-color,color] duration-150 cursor-pointer',
                selected
                  ? 'bg-[#93c5fd] text-[#09090b] border-[#93c5fd]'
                  : 'bg-[#16181c] text-[#f4f4f5] border-white/[0.1] hover:bg-[#1c1f24] hover:border-white/[0.2]',
              )}
            >
              {num}
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between text-[11px] text-[#71717a]">
        <span>1 — {lowHint}</span>
        <span>10 — {highHint}</span>
      </div>
    </fieldset>
  );
}

export function QuickLogClient({
  initialState,
}: {
  initialState: QuickLogInitialState;
}) {
  const router = useRouter();

  const [caffeinePending, startCaffeineTransition] = useTransition();
  const [todayTotalMg, setTodayTotalMg] = useState(
    initialState.caffeine.todayTotalMg,
  );
  const [bedtimeMg, setBedtimeMg] = useState(
    initialState.caffeine.bedtimeEstimatedMg,
  );
  const [recentEntries, setRecentEntries] = useState(
    initialState.caffeine.recentEntries,
  );
  const [caffeineMsg, setCaffeineMsg] = useState<string | null>(null);
  const [caffeineErr, setCaffeineErr] = useState<string | null>(null);

  const [checkInPending, startCheckInTransition] = useTransition();
  const [loggedToday, setLoggedToday] = useState(
    initialState.checkIn.loggedToday,
  );
  const [energy, setEnergy] = useState(initialState.checkIn.energy);
  const [mentalFocus, setMentalFocus] = useState(
    initialState.checkIn.mentalFocus,
  );
  const [moodCalm, setMoodCalm] = useState(initialState.checkIn.moodCalm);
  const [socialBandwidth, setSocialBandwidth] = useState(
    initialState.checkIn.socialBandwidth,
  );
  const [notes, setNotes] = useState(initialState.checkIn.notes);
  const [checkInSavedMsg, setCheckInSavedMsg] = useState<string | null>(null);
  const [checkInErr, setCheckInErr] = useState<string | null>(null);

  const handleQuickCaffeine = (mg: number, source: string, label: string) => {
    setCaffeineMsg(null);
    setCaffeineErr(null);

    startCaffeineTransition(async () => {
      const res = await submitQuickCaffeine(mg, source);
      if (!res.ok) {
        setCaffeineErr(res.error);
        return;
      }
      setTodayTotalMg(res.todayTotalMg);
      setBedtimeMg(res.bedtimeEstimatedMg);
      setRecentEntries(res.recentEntries);
      setCaffeineMsg(`Logged ${label} (${mg} mg)`);
      router.refresh();
    });
  };

  const handleSaveCheckIn = (e: React.FormEvent) => {
    e.preventDefault();
    setCheckInSavedMsg(null);
    setCheckInErr(null);

    startCheckInTransition(async () => {
      const res = await submitDailyCheckIn({
        energy,
        mentalFocus,
        moodCalm,
        socialBandwidth,
        notes,
      });
      if (!res.ok) {
        setCheckInErr(res.error);
        return;
      }
      setLoggedToday(true);
      setCheckInSavedMsg(`Saved check-in for ${res.day}`);
      router.refresh();
    });
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <SectionHeader
        as="h1"
        title="Quick Log"
        icon={<PlusCircle className="w-5 h-5 text-[#93c5fd]" strokeWidth={1.5} aria-hidden="true" />}
        subtitle="Fast mobile entry for daily caffeine and subjective state."
        actions={
          <span className="px-2.5 py-1 rounded-lg bg-[#111214] border border-white/[0.08] text-xs font-mono tabular-nums text-[#f4f4f5]">
            {initialState.todayDay}
          </span>
        }
      />

      {/* Card 1: Quick Caffeine */}
      <Surface variant="primary" padding="md" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Coffee className="w-4 h-4 text-amber-300" strokeWidth={1.5} aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[#f4f4f5]">
              Quick Caffeine
            </h2>
          </div>
          {caffeinePending && (
            <span aria-live="polite" className="inline-flex items-center gap-1.5 text-xs font-mono text-[#93c5fd]">
              <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" strokeWidth={1.5} aria-hidden="true" />
              Saving…
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            disabled={caffeinePending}
            onClick={() =>
              handleQuickCaffeine(150, 'americano', 'Black Americano')
            }
            className="min-h-[54px] px-4 py-3 rounded-lg bg-[#16181c] border border-white/[0.1] hover:bg-[#1c1f24] hover:border-[#93c5fd]/45 text-left transition-colors duration-150 disabled:opacity-60 cursor-pointer flex items-center justify-between gap-3"
          >
            <span className="text-sm font-semibold text-[#f4f4f5]">
              Black Americano · 150 mg
            </span>
            <span className="text-xs font-mono text-[#93c5fd] shrink-0">+ Log</span>
          </button>

          <button
            type="button"
            disabled={caffeinePending}
            onClick={() =>
              handleQuickCaffeine(75, 'espresso', 'Single Espresso')
            }
            className="min-h-[54px] px-4 py-3 rounded-lg bg-[#16181c] border border-white/[0.1] hover:bg-[#1c1f24] hover:border-[#93c5fd]/45 text-left transition-colors duration-150 disabled:opacity-60 cursor-pointer flex items-center justify-between gap-3"
          >
            <span className="text-sm font-semibold text-[#f4f4f5]">
              Single Espresso · 75 mg
            </span>
            <span className="text-xs font-mono text-[#93c5fd] shrink-0">+ Log</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 pt-0.5">
          <div className="rounded-lg bg-[#16181c] border border-white/[0.06] px-3.5 py-2.5">
            <div className="text-[11px] text-[#a1a1aa]">Logged Today</div>
            <div className="text-base font-mono tabular-nums font-semibold text-[#f4f4f5] mt-0.5">
              {todayTotalMg} mg
            </div>
          </div>

          <div className="rounded-lg bg-[#16181c] border border-white/[0.06] px-3.5 py-2.5">
            <div className="text-[11px] text-[#a1a1aa]">
              Estimated at Bedtime (23:00)
            </div>
            <div
              className={cn(
                'text-base font-mono tabular-nums font-semibold mt-0.5',
                bedtimeMg > 50 ? 'text-amber-300' : 'text-emerald-300',
              )}
            >
              {bedtimeMg} mg
            </div>
          </div>
        </div>

        <div aria-live="polite" className="space-y-2">
          {caffeineMsg && (
            <div className="rounded-lg bg-emerald-400/10 border border-emerald-400/25 px-3 py-2 text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <span>{caffeineMsg}</span>
            </div>
          )}
          {caffeineErr && (
            <div role="alert" className="rounded-lg bg-rose-400/10 border border-rose-400/30 px-3 py-2 text-xs text-rose-300">
              {caffeineErr}
            </div>
          )}
        </div>

        {recentEntries.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {recentEntries.map((entry) => (
              <span
                key={entry.id}
                className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-md bg-[#16181c] border border-white/[0.08] text-[#a1a1aa]"
              >
                {formatLondonTime(entry.takenAtIso)} · {entry.mg} mg ({entry.source})
              </span>
            ))}
          </div>
        )}
      </Surface>

      {/* Card 2: Daily Check-In */}
      <Surface variant="primary" padding="md">
        <form onSubmit={handleSaveCheckIn} className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#f4f4f5]">
              Daily Check-In
            </h2>
            {loggedToday && (
              <StatusBadge tone="emerald" mono={false}>
                Logged for today
              </StatusBadge>
            )}
          </div>

          <ScoreButtonRow
            id="score-physical-energy"
            label="Physical Energy"
            lowHint="Exhausted"
            highHint="High energy"
            value={energy}
            onChange={setEnergy}
          />

          <ScoreButtonRow
            id="score-mental-focus"
            label="Mental Focus"
            lowHint="Foggy"
            highHint="Locked in"
            value={mentalFocus}
            onChange={setMentalFocus}
          />

          <ScoreButtonRow
            id="score-mood-calm"
            label="Mood & Calm"
            lowHint="Tense"
            highHint="Calm & steady"
            value={moodCalm}
            onChange={setMoodCalm}
          />

          <fieldset className="space-y-2">
            <legend id="social-bandwidth-legend" className="text-sm font-medium text-[#f4f4f5]">
              Social Bandwidth
            </legend>
            <div
              role="radiogroup"
              aria-labelledby="social-bandwidth-legend"
              className="grid grid-cols-2 sm:grid-cols-4 gap-2"
            >
              {SOCIAL_BANDWIDTH_OPTIONS.map((opt) => {
                const selected = socialBandwidth === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setSocialBandwidth(opt.value)}
                    className={cn(
                      'min-h-[52px] px-3 py-2 rounded-lg border text-left transition-colors duration-150 cursor-pointer',
                      selected
                        ? 'bg-sky-300/15 border-[#93c5fd]/60 text-[#f4f4f5]'
                        : 'bg-[#16181c] border-white/[0.1] text-[#a1a1aa] hover:bg-[#1c1f24] hover:border-white/[0.2]',
                    )}
                  >
                    <div className="text-xs font-semibold text-[#f4f4f5]">{opt.label}</div>
                    <div className="text-[11px] text-[#a1a1aa] mt-0.5">
                      {opt.detail}
                    </div>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div>
            <label
              htmlFor="quick-log-notes"
              className="block text-xs font-medium text-[#a1a1aa] mb-1.5"
            >
              Optional Note
            </label>
            <input
              id="quick-log-notes"
              name="notes"
              type="text"
              autoComplete="off"
              maxLength={280}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Late coffee, stressful deadline, gym PR…"
              className="w-full min-h-[44px] rounded-lg bg-[#16181c] border border-white/[0.12] px-3 py-2 text-sm text-[#f4f4f5] placeholder:text-[#71717a] focus-visible:outline-2 focus-visible:outline-[#93c5fd]/80"
            />
          </div>

          <div aria-live="polite" className="space-y-2">
            {checkInSavedMsg && (
              <div className="rounded-lg bg-emerald-400/10 border border-emerald-400/25 px-3 py-2.5 text-xs text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                <span>{checkInSavedMsg}</span>
              </div>
            )}
            {checkInErr && (
              <div role="alert" className="rounded-lg bg-rose-400/10 border border-rose-400/30 px-3 py-2.5 text-xs text-rose-300">
                {checkInErr}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={checkInPending}
            className="w-full min-h-[48px] rounded-lg bg-[#93c5fd] text-[#09090b] text-sm font-semibold hover:bg-[#bfdbfe] disabled:opacity-60 transition-colors duration-150 cursor-pointer flex items-center justify-center gap-2"
          >
            {checkInPending && (
              <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>
              {checkInPending
                ? 'Saving Check-In…'
                : loggedToday
                  ? 'Update Check-In'
                  : 'Save Check-In'}
            </span>
          </button>
        </form>
      </Surface>
    </div>
  );
}
