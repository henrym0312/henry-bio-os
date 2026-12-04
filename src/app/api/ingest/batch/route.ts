import { sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb } from '@/db';
import {
  deviceBatteryState,
  externalWidgetCache,
  financeBalances,
  remindersLiveSnapshot,
  vitaminStock,
} from '@/db/schema';
import { verifyHubAuth } from '@/lib/env';
import { recordSyncLog } from '@/lib/oura/sync';

export const dynamic = 'force-dynamic';

function parsePercent(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') {
    if (Number.isNaN(val)) return null;
    return val <= 1 && val > 0 ? Math.round(val * 100) : Math.round(val);
  }
  if (typeof val === 'string') {
    const num = parseFloat(val.replace('%', '').trim());
    if (!Number.isNaN(num)) {
      return num <= 1 && num > 0 ? Math.round(num * 100) : Math.round(num);
    }
  }
  return null;
}

interface NormalizedReminder {
  id?: string;
  title: string;
  dueDate: string | null;
  hasTime: boolean;
  priority: number;
  flagged: boolean;
  list: string;
  notes?: string;
}

function normalizeReminders(rawItems: unknown[]): NormalizedReminder[] {
  const out: NormalizedReminder[] = [];
  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    if (item.completed === true || item.isCompleted === true) continue;

    const title = String(item.title ?? item.name ?? item.text ?? '').trim();
    if (!title) continue;

    const rawList = item.list ?? item.listName ?? 'Task';
    const list =
      typeof rawList === 'string'
        ? rawList.trim()
        : String((rawList as Record<string, unknown>)?.title ?? 'Task').trim();

    const rawDue = item.dueDate ?? item.deadline ?? null;
    let dueDate: string | null = null;
    let hasTime = Boolean(item.hasTime);
    if (typeof rawDue === 'string' && rawDue.trim()) {
      const parsed = new Date(rawDue);
      if (!Number.isNaN(parsed.getTime())) {
        dueDate = parsed.toISOString();
        if (item.hasTime === undefined) {
          hasTime = parsed.getHours() !== 0 || parsed.getMinutes() !== 0;
        }
      }
    }

    const priority =
      typeof item.priority === 'number'
        ? item.priority
        : parseInt(String(item.priority ?? '0'), 10) || 0;

    out.push({
      ...(item.id ? { id: String(item.id) } : {}),
      title,
      dueDate,
      hasTime,
      priority,
      flagged: Boolean(item.flagged),
      list: list || 'Task',
      ...(item.notes ? { notes: String(item.notes).slice(0, 280) } : {}),
    });
  }

  out.sort((a, b) => {
    const aT = a.dueDate ? Date.parse(a.dueDate) : Number.POSITIVE_INFINITY;
    const bT = b.dueDate ? Date.parse(b.dueDate) : Number.POSITIVE_INFINITY;
    if (aT !== bT) return aT - bT;
    if (a.flagged !== b.flagged) return a.flagged ? -1 : 1;
    const aP = a.priority > 0 ? a.priority : 99;
    const bP = b.priority > 0 ? b.priority : 99;
    if (aP !== bP) return aP - bP;
    return a.title.localeCompare(b.title);
  });

  return out;
}

const DEFAULT_DEVICE_LABELS: Record<string, string> = {
  macbook: 'MacBook Air',
  iphone: 'iPhone',
  oura: 'Oura Ring',
  keyboard: 'Logitech Keyboard',
  mouse: 'Logitech Mouse',
  airpods: 'AirPods Pro',
  bose: 'Bose QC2',
  yealink: 'Yealink Headset',
};

export async function POST(req: Request) {
  const auth = verifyHubAuth(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const db = getDb();
  const now = new Date();
  const updatedDomains: string[] = [];

  try {
    // 1. Single-device battery shortcut compatibility: { device: "iphone", percent: 82 }
    if (typeof body.device === 'string' && body.percent !== undefined) {
      const rawKey = body.device.toLowerCase();
      const key =
        rawKey === 'phone' || rawKey === 'ios'
          ? 'iphone'
          : rawKey === 'mac'
            ? 'macbook'
            : rawKey === 'headphones' || rawKey === 'qc2'
              ? 'bose'
              : rawKey;
      const pct = parsePercent(body.percent);
      const label =
        typeof body.name === 'string'
          ? body.name
          : DEFAULT_DEVICE_LABELS[key] ?? body.device;
      await db
        .insert(deviceBatteryState)
        .values({
          deviceKey: key,
          label,
          percent: pct,
          isCharging: typeof body.charging === 'boolean' ? body.charging : null,
          powerSource: typeof body.powerSource === 'string' ? body.powerSource : null,
          source: 'shortcut',
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: deviceBatteryState.deviceKey,
          set: {
            label,
            percent: pct,
            isCharging: typeof body.charging === 'boolean' ? body.charging : sql`${deviceBatteryState.isCharging}`,
            powerSource: typeof body.powerSource === 'string' ? body.powerSource : sql`${deviceBatteryState.powerSource}`,
            source: 'shortcut',
            updatedAt: now,
          },
        });
      updatedDomains.push(`battery:${key}`);
    }

    // 2. Multi-device batteries map: { batteries: { macbook: {...}, airpods: {...}, ... } }
    if (body.batteries && typeof body.batteries === 'object') {
      const bats = body.batteries as Record<string, unknown>;
      for (const [rawKey, val] of Object.entries(bats)) {
        if (!val || typeof val !== 'object') continue;
        const item = val as Record<string, unknown>;
        const key = rawKey.toLowerCase();
        const label =
          typeof item.name === 'string'
            ? item.name
            : typeof item.label === 'string'
              ? item.label
              : DEFAULT_DEVICE_LABELS[key] ?? key;

        const extra: Record<string, unknown> = {};
        if (item.left !== undefined) extra.left = parsePercent(item.left);
        if (item.right !== undefined) extra.right = parsePercent(item.right);
        if (item.case !== undefined) extra.case = parsePercent(item.case);

        const pct =
          parsePercent(item.percent ?? item.battery) ??
          (typeof extra.left === 'number' && typeof extra.right === 'number'
            ? Math.min(extra.left, extra.right)
            : (extra.left as number | undefined) ?? (extra.right as number | undefined) ?? null);

        await db
          .insert(deviceBatteryState)
          .values({
            deviceKey: key,
            label,
            percent: pct,
            isCharging: typeof item.charging === 'boolean' ? item.charging : null,
            powerSource: typeof item.powerSource === 'string' ? item.powerSource : null,
            extraJson: Object.keys(extra).length > 0 ? extra : null,
            source: 'mac_agent',
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: deviceBatteryState.deviceKey,
            set: {
              label,
              percent: pct,
              isCharging: typeof item.charging === 'boolean' ? item.charging : null,
              powerSource: typeof item.powerSource === 'string' ? item.powerSource : null,
              extraJson: Object.keys(extra).length > 0 ? extra : null,
              source: 'mac_agent',
              updatedAt: now,
            },
          });
      }
      updatedDomains.push('batteries');
    }

    // 3. Live Now Playing state
    if ('nowPlaying' in body) {
      const np =
        body.nowPlaying && typeof body.nowPlaying === 'object'
          ? { ...(body.nowPlaying as Record<string, unknown>), updatedAt: now.toISOString() }
          : { isPlaying: false, updatedAt: now.toISOString() };
      await db
        .insert(externalWidgetCache)
        .values({ cacheKey: 'now_playing', payloadJson: np, updatedAt: now })
        .onConflictDoUpdate({
          target: externalWidgetCache.cacheKey,
          set: { payloadJson: np, updatedAt: now },
        });
      updatedDomains.push('nowPlaying');
    }

    // 4. Live Reminders snapshot
    if (Array.isArray(body.reminders)) {
      const normalized = normalizeReminders(body.reminders);
      const counts = { total: normalized.length };
      await db
        .insert(remindersLiveSnapshot)
        .values({
          id: 'active',
          itemsJson: normalized as unknown as Array<Record<string, unknown>>,
          countsJson: counts,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: remindersLiveSnapshot.id,
          set: {
            itemsJson: normalized as unknown as Array<Record<string, unknown>>,
            countsJson: counts,
            updatedAt: now,
          },
        });
      updatedDomains.push('reminders');
    }

    // 5. Vitamin Stock updates
    if (Array.isArray(body.vitaminStock)) {
      for (const raw of body.vitaminStock) {
        if (!raw || typeof raw !== 'object') continue;
        const v = raw as Record<string, unknown>;
        const name = String(v.name ?? '').trim();
        if (!name) continue;
        const perDay = Number(v.perDay ?? 1) || 1;
        const count = Math.max(0, Math.round(Number(v.count ?? 0)));
        const color = typeof v.color === 'string' ? v.color : '#0A84FF';
        const reminderSent = Boolean(v.reminderSent);

        await db
          .insert(vitaminStock)
          .values({ name, perDay, count, color, reminderSent, updatedAt: now })
          .onConflictDoUpdate({
            target: vitaminStock.name,
            set: { perDay, count, color, reminderSent, updatedAt: now },
          });
      }
      updatedDomains.push('vitaminStock');
    }

    // 6. Finance balances (Savings & Humber Bridge)
    if (body.finance && typeof body.finance === 'object') {
      const fin = body.finance as Record<string, unknown>;
      if (fin.savings && typeof fin.savings === 'object') {
        const sav = fin.savings as Record<string, unknown>;
        const rawBal = Number(sav.rawBalance ?? 0) || 0;
        await db
          .insert(financeBalances)
          .values({
            accountKey: 'savings_summary',
            category: 'savings',
            balanceGbp: rawBal,
            payloadJson: sav,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: financeBalances.accountKey,
            set: { balanceGbp: rawBal, payloadJson: sav, updatedAt: now },
          });
      }
      if (fin.humberBridge && typeof fin.humberBridge === 'object') {
        const hb = fin.humberBridge as Record<string, unknown>;
        const bal =
          typeof hb.balanceGbp === 'number'
            ? hb.balanceGbp
            : parseFloat(String(hb.balance ?? '0').replace(/[^0-9.-]/g, '')) || 0;
        const payload = { balance: hb.balance ?? `£${bal.toFixed(2)}` };
        await db
          .insert(financeBalances)
          .values({
            accountKey: 'humber_bridge',
            category: 'humber',
            balanceGbp: bal,
            payloadJson: payload,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: financeBalances.accountKey,
            set: { balanceGbp: bal, payloadJson: payload, updatedAt: now },
          });
      }
      updatedDomains.push('finance');
    }

    // 7. Email Triage Brief
    if (body.emailBrief && typeof body.emailBrief === 'object') {
      await db
        .insert(externalWidgetCache)
        .values({
          cacheKey: 'email_brief_latest',
          payloadJson: body.emailBrief as Record<string, unknown>,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: externalWidgetCache.cacheKey,
          set: {
            payloadJson: body.emailBrief as Record<string, unknown>,
            updatedAt: now,
          },
        });
      updatedDomains.push('emailBrief');
    }

    // 8. Calendar Events snapshot
    if (Array.isArray(body.calendarEvents)) {
      await db
        .insert(externalWidgetCache)
        .values({
          cacheKey: 'calendar_events',
          payloadJson: { events: body.calendarEvents, updatedAt: now.toISOString() },
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: externalWidgetCache.cacheKey,
          set: {
            payloadJson: { events: body.calendarEvents, updatedAt: now.toISOString() },
            updatedAt: now,
          },
        });
      updatedDomains.push('calendarEvents');
    }

    // 9. Fuel stations upload fallback
    if (Array.isArray(body.fuelStations)) {
      await db
        .insert(externalWidgetCache)
        .values({
          cacheKey: 'fuel_dataset',
          payloadJson: { updatedAt: now.toISOString(), stations: body.fuelStations },
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: externalWidgetCache.cacheKey,
          set: {
            payloadJson: { updatedAt: now.toISOString(), stations: body.fuelStations },
            updatedAt: now,
          },
        });
      updatedDomains.push('fuelStations');
    }

    await recordSyncLog({
      source: 'ingest_batch',
      dataType: updatedDomains.join(',') || 'noop',
      statusCode: 200,
      recordsProcessed: updatedDomains.length,
    });

    return NextResponse.json({
      ok: true,
      updatedDomains,
      updatedAt: now.toISOString(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Batch ingestion failed';
    await recordSyncLog({
      source: 'ingest_batch',
      dataType: 'error',
      statusCode: 500,
      recordsProcessed: 0,
      errorMessage: message,
    }).catch(() => undefined);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
