import crypto from 'node:crypto';
import { desc, eq, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { systemErrorLog } from '@/db/schema';
import { getAppUrl } from '@/lib/env';

export type ErrorSeverity = 'info' | 'warning' | 'error' | 'critical';
export type ErrorStatus = 'open' | 'resolved' | 'ignored';
export type SystemErrorRow = typeof systemErrorLog.$inferSelect;

export interface RecordSystemErrorInput {
  platform: string;
  source: string;
  severity?: ErrorSeverity | string;
  message: string;
  stackTrace?: string | null;
  context?: Record<string, unknown> | null;
  fingerprint?: string | null;
}

export interface ErrorSourceSpec {
  localPath: string;
  verifyCmd: string;
  notes?: string;
}

const NOTIFY_COOLDOWN_MS = 60 * 60 * 1000;
const SENSITIVE_KEY_RE = /(secret|token|password|authorization|api_?key|database_url)/i;

export const ERROR_SOURCE_MAP: Record<string, ErrorSourceSpec> = {
  'henry-bio-os:cron/sync-external': {
    localPath: '~/Projects/henry-bio-os/src/app/api/cron/sync-external/route.ts & src/lib/hub/external-sync.ts',
    verifyCmd: 'cd ~/Projects/henry-bio-os && npm run typecheck && npm run build 2>&1 | tail -n 25',
  },
  'henry-bio-os:ingest': {
    localPath: '~/Projects/henry-bio-os/src/app/api/ingest/ & src/lib/life/ingest.ts',
    verifyCmd: 'cd ~/Projects/henry-bio-os && npm run typecheck && npm run build 2>&1 | tail -n 25',
  },
  'henry-bio-os': {
    localPath: '~/Projects/henry-bio-os/src/',
    verifyCmd: 'cd ~/Projects/henry-bio-os && npm run typecheck && npm run build 2>&1 | tail -n 25',
  },
  'scriptable:henry-api': {
    localPath: '~/Library/Mobile Documents/iCloud~dk~simonbs~Scriptable/Documents/lib/henry-api.js',
    verifyCmd: 'node --check ~/Library/Mobile\ Documents/iCloud~dk~simonbs~Scriptable/Documents/lib/henry-api.js',
  },
  'scriptable:Update Savings JSON': {
    localPath: '~/Library/Mobile Documents/iCloud~dk~simonbs~Scriptable/Documents/Update Savings JSON.js',
    verifyCmd: 'node --check ~/Library/Mobile\ Documents/iCloud~dk~simonbs~Scriptable/Documents/Update\ Savings\ JSON.js',
  },
  scriptable: {
    localPath: '~/Library/Mobile Documents/iCloud~dk~simonbs~Scriptable/Documents/',
    verifyCmd: 'node --check ~/Library/Mobile\ Documents/iCloud~dk~simonbs~Scriptable/Documents/lib/henry-api.js',
  },
  'mac-agent': {
    localPath: '~/Projects/henry-mac-agent/agent.py',
    verifyCmd: 'python3 -m py_compile ~/Projects/henry-mac-agent/agent.py && launchctl kickstart -k gui/$(id -u)/uk.henrymilner.mac-agent',
  },
  'github-actions': {
    localPath: '~/Projects/henry-bio-os/.github/workflows/cloud-sync-and-analytics.yml',
    verifyCmd: 'gh run list --repo henrymilner/henry-bio-os --workflow=cloud-sync-and-analytics.yml --limit 5',
  },
  'ios-shortcut': {
    localPath: 'iPhone Apple Shortcuts ("Log System Error" + caller shortcut)',
    verifyCmd: 'Test shortcut run on iPhone and verify via GET https://henry-bio-os-616955841985.us-central1.run.app/api/errors/open',
  },
};

export function redactSecretsInString(input: string): string {
  return input
    .replace(/Bearer\s+[A-Za-z0-9._\-+/=]{4,}/gi, 'Bearer [REDACTED]')
    .replace(/postgres(?:ql)?:\/\/[^\s"'`<>]+/gi, 'postgresql://[REDACTED]')
    .replace(/([?&](?:secret|token|password|authorization|api_?key)=)[^&\s"']+/gi, '$1[REDACTED]')
    .replace(/(["']?(?:secret|token|password|authorization|api_?key|database_url)["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, '$1[REDACTED]');
}

export function redactValue(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'string') return redactSecretsInString(value);
  if (depth >= 6) return '[MAX_DEPTH]';
  if (typeof value !== 'object') return String(value);

  if (seen.has(value)) return '[CIRCULAR]';
  seen.add(value);

  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => redactValue(item, depth + 1, seen));
  }

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_RE.test(k)) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = redactValue(v, depth + 1, seen);
    }
  }
  return out;
}

export function redactContext(context: unknown): Record<string, unknown> | null {
  if (!context || typeof context !== 'object' || Array.isArray(context)) {
    return context === undefined || context === null ? null : { value: redactValue(context) };
  }
  return redactValue(context) as Record<string, unknown>;
}

function normalizeSeverity(raw?: string): ErrorSeverity {
  const s = (raw ?? 'error').toLowerCase().trim();
  if (s === 'info' || s === 'warning' || s === 'error' || s === 'critical') return s;
  if (s === 'warn') return 'warning';
  if (s === 'fatal') return 'critical';
  return 'error';
}

export function computeErrorFingerprint(platform: string, source: string, message: string): string {
  const normalizedMsg = message
    .replace(/\b\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?\b/g, '<TS>')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<UUID>')
    .slice(0, 220);
  return crypto
    .createHash('sha256')
    .update(`${platform.trim().toLowerCase()}::${source.trim().toLowerCase()}::${normalizedMsg}`)
    .digest('hex')
    .slice(0, 32);
}

function resolveSourceSpec(platform: string, source: string): ErrorSourceSpec {
  const p = platform.trim().toLowerCase();
  const s = source.trim();
  const exact = ERROR_SOURCE_MAP[`${p}:${s}`];
  if (exact) return exact;
  if (p === 'henry-bio-os' && s.startsWith('ingest')) {
    return ERROR_SOURCE_MAP['henry-bio-os:ingest'];
  }
  if (p === 'scriptable') {
    const fileGuess = s.endsWith('.js') ? s : `${s}.js`;
    return {
      localPath: `~/Library/Mobile Documents/iCloud~dk~simonbs~Scriptable/Documents/${fileGuess}`,
      verifyCmd: `node --check ~/Library/Mobile\ Documents/iCloud~dk~simonbs~Scriptable/Documents/${fileGuess.replace(/ /g, '\\ ')}`,
    };
  }
  if (ERROR_SOURCE_MAP[p]) return ERROR_SOURCE_MAP[p];
  return {
    localPath: `Source "${s}" on platform "${p}"`,
    verifyCmd: 'Inspect logs and re-run producer',
  };
}

export function buildAntigravityPrompt(row: SystemErrorRow): string {
  const spec = resolveSourceSpec(row.platform, row.source);
  const stackSnippet = row.stackTrace
    ? redactSecretsInString(row.stackTrace).split('\n').slice(0, 8).join('\n').slice(0, 600)
    : null;
  const ctxSnippet = row.contextJson
    ? JSON.stringify(redactContext(row.contextJson)).slice(0, 450)
    : null;

  const lines = [
    `Fix HenryBioOS system error #${row.id} (${row.platform} / ${row.source}, severity=${row.severity}, count=${row.occurrenceCount}).`,
    `Local path: ${spec.localPath}`,
    `Message: ${redactSecretsInString(row.message).slice(0, 400)}`,
  ];
  if (stackSnippet) lines.push(`Stack:\n${stackSnippet}`);
  if (ctxSnippet) lines.push(`Context: ${ctxSnippet}`);
  lines.push(
    `Rules: Never print secrets/tokens/DATABASE_URL; cap shell output with | tail -n 30.`,
    `Verify: ${spec.verifyCmd}`,
    `Resolve on finish: PATCH ${getAppUrl()}/api/errors/${row.id} {"status":"resolved"}`,
  );
  return lines.join('\n');
}

async function dispatchErrorNotification(row: SystemErrorRow): Promise<boolean> {
  const topic = process.env.NTFY_TOPIC?.trim();
  if (!topic) return false;
  const serverUrl = (process.env.NTFY_SERVER_URL?.trim() || 'https://ntfy.sh').replace(/\/+$/, '');
  const token = process.env.NTFY_TOKEN?.trim();
  const errorUrl = `${getAppUrl()}/errors?id=${row.id}`;

  const headers: Record<string, string> = {
    Title: `[${row.platform}] ${row.source} (${row.occurrenceCount}x)`,
    Priority: row.severity === 'critical' ? 'urgent' : row.severity === 'warning' ? 'default' : 'high',
    Click: errorUrl,
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const body = `${redactSecretsInString(row.message).slice(0, 260)}\n${errorUrl}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${serverUrl}/${encodeURIComponent(topic)}`, {
      method: 'POST',
      headers,
      body,
      signal: controller.signal,
    });
    return res.ok;
  } finally {
    clearTimeout(timer);
  }
}

export async function recordSystemError(
  input: RecordSystemErrorInput,
): Promise<{ row: SystemErrorRow; notified: boolean }> {
  const db = getDb();
  const now = new Date();
  const platform = (input.platform || 'unknown').trim().slice(0, 64);
  const source = (input.source || 'unknown').trim().slice(0, 128);
  const severity = normalizeSeverity(input.severity);
  const message = redactSecretsInString((input.message || 'Unknown error').trim()).slice(0, 4000);
  const stackTrace = input.stackTrace
    ? redactSecretsInString(input.stackTrace).slice(0, 16000)
    : null;
  const contextJson = redactContext(input.context);
  const fingerprint = (input.fingerprint?.trim() || computeErrorFingerprint(platform, source, message)).slice(0, 128);

  const [row] = await db
    .insert(systemErrorLog)
    .values({
      fingerprint,
      platform,
      source,
      severity,
      message,
      stackTrace,
      contextJson,
      status: 'open',
      occurrenceCount: 1,
      firstSeenAt: now,
      lastSeenAt: now,
      resolvedAt: null,
    })
    .onConflictDoUpdate({
      target: systemErrorLog.fingerprint,
      set: {
        platform,
        source,
        severity,
        message,
        stackTrace,
        contextJson,
        status: 'open',
        occurrenceCount: sql`${systemErrorLog.occurrenceCount} + 1`,
        lastSeenAt: now,
        resolvedAt: null,
      },
    })
    .returning();

  let notified = false;
  const lastNotifiedMs = row.lastNotifiedAt?.getTime();
  const cooldownElapsed =
    lastNotifiedMs === undefined || now.getTime() - lastNotifiedMs >= NOTIFY_COOLDOWN_MS;

  if (cooldownElapsed) {
    try {
      const sent = await dispatchErrorNotification(row);
      if (sent) {
        notified = true;
        await db
          .update(systemErrorLog)
          .set({ lastNotifiedAt: now })
          .where(eq(systemErrorLog.id, row.id));
      }
    } catch {
      // Never block or throw on notification failure
    }
  }

  return { row, notified };
}

export async function listSystemErrors(statusFilter?: ErrorStatus | 'all', limit = 150) {
  const db = getDb();
  const query = db.select().from(systemErrorLog);
  const rows =
    statusFilter && statusFilter !== 'all'
      ? await query.where(eq(systemErrorLog.status, statusFilter)).orderBy(desc(systemErrorLog.lastSeenAt)).limit(limit)
      : await query.orderBy(desc(systemErrorLog.lastSeenAt)).limit(limit);

  return rows.map((row) => ({
    ...row,
    antigravityPrompt: buildAntigravityPrompt(row),
  }));
}

export async function updateSystemErrorStatus(
  id: number,
  status: ErrorStatus,
): Promise<SystemErrorRow | null> {
  const db = getDb();
  const now = new Date();
  const [updated] = await db
    .update(systemErrorLog)
    .set({
      status,
      resolvedAt: status === 'resolved' ? now : null,
    })
    .where(eq(systemErrorLog.id, id))
    .returning();
  return updated ?? null;
}
