'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import {
  CheckCircle2,
  Database,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Webhook,
} from 'lucide-react';
import {
  renewWebhooksAction,
  setupWebhooksAction,
  triggerBackfillAction,
} from '@/app/actions';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Surface } from '@/components/ui/Surface';
import { ALL_OURA_ENDPOINTS, type OuraEndpointKey } from '@/lib/oura/types';
import { cn } from '@/lib/utils';

const CORE_HISTORY_ENDPOINTS: OuraEndpointKey[] = [
  'personal_info',
  'ring_configuration',
  'daily_readiness',
  'daily_sleep',
  'sleep',
  'sleep_time',
  'daily_activity',
  'daily_stress',
  'daily_resilience',
  'daily_spo2',
  'daily_cardiovascular_age',
  'vo2_max',
  'workout',
  'session',
  'enhanced_tag',
  'tag',
  'rest_mode_period',
];

export interface SettingsInitialData {
  dbReady: boolean;
  oauth: {
    connected: boolean;
    expiresAt: string | null;
    scopes: string | null;
    updatedAt: string | null;
  };
  subscriptions: Array<{
    id: string;
    dataType: string;
    eventType: string;
    expirationTime: string;
    callbackUrl: string;
  }>;
  syncLogs: Array<{
    id: number;
    source: string;
    dataType: string;
    eventType: string | null;
    objectId: string | null;
    statusCode: number;
    recordsProcessed: number;
    errorMessage: string | null;
    createdAt: string;
  }>;
  tableCounts: Array<{ name: string; count: number }>;
}

const intFormatter = new Intl.NumberFormat('en-GB');

export function SettingsClient({
  data,
  oauthStatusParam,
  oauthReasonParam,
}: {
  data: SettingsInitialData;
  oauthStatusParam?: string;
  oauthReasonParam?: string;
}) {
  const now = new Date();
  const defaultEnd = now.toISOString().slice(0, 10);
  const twoYearsAgo = new Date(now);
  twoYearsAgo.setUTCFullYear(twoYearsAgo.getUTCFullYear() - 2);
  const defaultStart = twoYearsAgo.toISOString().slice(0, 10);

  const [startDate, setStartDate] = useState(defaultStart);
  const [endDate, setEndDate] = useState(defaultEnd);
  const [selectedEndpoint, setSelectedEndpoint] = useState<string>('ALL');

  const [isBackfilling, startBackfill] = useTransition();
  const [isSettingUpWebhooks, startSetupWebhooks] = useTransition();
  const [isRenewingWebhooks, startRenewWebhooks] = useTransition();

  const [actionBanner, setActionBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const autoBackfillTriggeredRef = useRef(false);

  useEffect(() => {
    if (oauthStatusParam !== 'connected' || autoBackfillTriggeredRef.current) {
      return;
    }
    autoBackfillTriggeredRef.current = true;
    startBackfill(async () => {
      const res = await triggerBackfillAction({
        startDate,
        endDate,
        endpoints: CORE_HISTORY_ENDPOINTS,
      });
      if (res.ok) {
        setActionBanner({
          type: 'success',
          message: `2-year Oura historical backfill finished (${res.result.startDate} to ${res.result.endDate}). Total records restored: ${res.result.totalRecords}.`,
        });
      } else {
        setActionBanner({ type: 'error', message: res.error });
      }
    });
  }, [oauthStatusParam, startDate, endDate]);

  const handleBackfill = () => {
    setActionBanner(null);
    startBackfill(async () => {
      const endpoints =
        selectedEndpoint === 'ALL'
          ? undefined
          : [selectedEndpoint as OuraEndpointKey];
      const res = await triggerBackfillAction({
        startDate,
        endDate,
        endpoints,
      });
      if (res.ok) {
        setActionBanner({
          type: 'success',
          message: `Historical backfill finished (${res.result.startDate} to ${res.result.endDate}). Total records upserted: ${res.result.totalRecords}.`,
        });
      } else {
        setActionBanner({ type: 'error', message: res.error });
      }
    });
  };

  const handleSetupWebhooks = () => {
    setActionBanner(null);
    startSetupWebhooks(async () => {
      const res = await setupWebhooksAction();
      if (res.ok) {
        setActionBanner({
          type: 'success',
          message: `Webhook setup complete: ${res.result.created} created, ${res.result.updated} updated, ${res.result.unchanged} unchanged (${res.result.totalSubscriptions} total active).`,
        });
      } else {
        setActionBanner({ type: 'error', message: res.error });
      }
    });
  };

  const handleRenewWebhooks = () => {
    setActionBanner(null);
    startRenewWebhooks(async () => {
      const res = await renewWebhooksAction();
      if (res.ok) {
        setActionBanner({
          type: 'success',
          message: `Renewed ${res.result.renewed} webhook subscriptions (${res.result.failed} failed).`,
        });
      } else {
        setActionBanner({ type: 'error', message: res.error });
      }
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        as="h1"
        title="Pipeline Control & Ingestion Settings"
        subtitle={
          <>
            Manage Oura Cloud API v2 OAuth2 tokens, historical backfills, 16×3 webhook subscriptions, and synchronisation audit logs.
          </>
        }
      />

      {/* OAuth & Action Banners */}
      <div aria-live="polite" className="space-y-3">
        {oauthStatusParam === 'connected' && (
          <Surface variant="emerald" padding="sm" className="flex items-center gap-2.5 text-xs text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            <span>Oura Cloud API v2 OAuth2 tokens authorised and stored securely.</span>
          </Surface>
        )}
        {oauthStatusParam === 'error' && (
          <Surface variant="rose" padding="sm" className="flex items-center gap-2.5 text-xs text-rose-300">
            <ShieldAlert className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            <span>
              Oura OAuth2 authorisation failed: {oauthReasonParam ?? 'Unknown error'}
            </span>
          </Surface>
        )}

        {actionBanner && (
          <Surface
            variant={actionBanner.type === 'success' ? 'emerald' : 'rose'}
            padding="sm"
            className={cn(
              'text-xs',
              actionBanner.type === 'success' ? 'text-emerald-300' : 'text-rose-300',
            )}
          >
            {actionBanner.message}
          </Surface>
        )}
      </div>

      {/* OAuth2 + Backfill Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Surface variant="primary" padding="md" className="flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#f4f4f5]">
                Oura Cloud OAuth2 Connection
              </h2>
              <StatusBadge tone={data.oauth.connected ? 'emerald' : 'amber'}>
                {data.oauth.connected ? 'Authorised' : 'Not Connected'}
              </StatusBadge>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-[#a1a1aa]">Token Expires At</span>
                <span className="font-mono tabular-nums text-[#f4f4f5]">
                  {data.oauth.expiresAt
                    ? data.oauth.expiresAt.slice(0, 19).replace('T', ' ') + ' UTC'
                    : '—'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#a1a1aa]">Last Refreshed</span>
                <span className="font-mono tabular-nums text-[#f4f4f5]">
                  {data.oauth.updatedAt
                    ? data.oauth.updatedAt.slice(0, 19).replace('T', ' ') + ' UTC'
                    : '—'}
                </span>
              </div>
              <div className="pt-1">
                <span className="text-[#a1a1aa] block mb-1.5">Granted Scopes</span>
                <p
                  translate="no"
                  className="font-mono text-[11px] text-[#f4f4f5] bg-[#0d0e10] border border-white/[0.08] rounded-lg p-2.5 break-words leading-relaxed"
                >
                  {data.oauth.scopes ??
                    'email personal daily heartrate tag workout session spo2 ring_configuration stress heart_health'}
                </p>
              </div>
            </div>
          </div>

          <a
            href="/api/oura/login"
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#93c5fd] text-[#09090b] text-xs font-semibold hover:bg-[#bfdbfe] transition-colors duration-150"
          >
            <span>{data.oauth.connected ? 'Re-Authorise Oura Ring' : 'Connect Oura Ring'}</span>
            <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          </a>
        </Surface>

        <Surface variant="primary" padding="md" className="flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-[#f4f4f5]">
              Manual Historical Backfill
            </h2>
            <p className="text-xs text-[#a1a1aa] leading-relaxed">
              Idempotently pulls Oura v2 collections in 90-day chunks and{' '}
              <code translate="no" className="font-mono text-[#f4f4f5]">
                heartrate
              </code>{' '}
              /{' '}
              <code translate="no" className="font-mono text-[#f4f4f5]">
                ring_battery_level
              </code>{' '}
              in 30-day chunks.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="backfill-start"
                  className="block text-[11px] text-[#a1a1aa] mb-1.5"
                >
                  Start Date
                </label>
                <input
                  id="backfill-start"
                  name="backfillStart"
                  type="date"
                  autoComplete="off"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-lg bg-[#16181c] border border-white/[0.12] px-3 py-1.5 text-xs font-mono text-[#f4f4f5] focus-visible:outline-2 focus-visible:outline-[#93c5fd]/80"
                />
              </div>
              <div>
                <label
                  htmlFor="backfill-end"
                  className="block text-[11px] text-[#a1a1aa] mb-1.5"
                >
                  End Date
                </label>
                <input
                  id="backfill-end"
                  name="backfillEnd"
                  type="date"
                  autoComplete="off"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full rounded-lg bg-[#16181c] border border-white/[0.12] px-3 py-1.5 text-xs font-mono text-[#f4f4f5] focus-visible:outline-2 focus-visible:outline-[#93c5fd]/80"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="backfill-endpoint"
                className="block text-[11px] text-[#a1a1aa] mb-1.5"
              >
                Endpoint Scope
              </label>
              <select
                id="backfill-endpoint"
                name="backfillEndpoint"
                value={selectedEndpoint}
                onChange={(e) => setSelectedEndpoint(e.target.value)}
                className="w-full rounded-lg bg-[#16181c] border border-white/[0.12] px-3 py-1.5 text-xs font-mono text-[#f4f4f5] focus-visible:outline-2 focus-visible:outline-[#93c5fd]/80"
              >
                <option value="ALL">All 19 Oura V2 Production Endpoints</option>
                {ALL_OURA_ENDPOINTS.map((ep) => (
                  <option key={ep} value={ep}>
                    {ep}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={handleBackfill}
            disabled={isBackfilling || !data.oauth.connected}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#16181c] border border-white/[0.12] text-[#f4f4f5] text-xs font-medium hover:bg-[#1c1f24] hover:border-sky-300/40 disabled:opacity-50 transition-colors duration-150 cursor-pointer"
          >
            {isBackfilling ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" strokeWidth={1.5} aria-hidden="true" />
                <span>Backfilling Oura Telemetry…</span>
              </>
            ) : (
              <>
                <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                <span>Run Historical Backfill</span>
              </>
            )}
          </button>
        </Surface>
      </div>

      {/* Warehouse Table Coverage */}
      <Surface variant="primary" padding="md">
        <SectionHeader
          title="Warehouse Table Record Counts"
          icon={<Database className="w-4 h-4 text-[#93c5fd]" strokeWidth={1.5} aria-hidden="true" />}
          className="mb-3"
        />
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-7 gap-2.5">
          {data.tableCounts.map((t) => (
            <div
              key={t.name}
              className="rounded-lg bg-[#16181c] border border-white/[0.08] px-3 py-2 min-w-0"
            >
              <p translate="no" className="text-[10px] font-mono text-[#a1a1aa] truncate">
                {t.name}
              </p>
              <p className="text-sm font-semibold font-mono tabular-nums text-[#f4f4f5] mt-0.5">
                {intFormatter.format(t.count)}
              </p>
            </div>
          ))}
        </div>
      </Surface>

      {/* Webhook Subscriptions Control */}
      <Surface variant="primary" padding="none" className="overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#f4f4f5] flex items-center gap-2">
              <Webhook className="w-4 h-4 text-emerald-300" strokeWidth={1.5} aria-hidden="true" />
              <span>
                Oura Real-Time Webhook Subscriptions ({data.subscriptions.length} / 48)
              </span>
            </h2>
            <p className="text-xs text-[#a1a1aa] mt-0.5">
              Covers create, update, and delete events across all 16 supported{' '}
              <code translate="no" className="font-mono text-[#f4f4f5]">
                ExtApiV2DataType
              </code>{' '}
              schemas.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSetupWebhooks}
              disabled={isSettingUpWebhooks}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#93c5fd] text-[#09090b] text-xs font-semibold hover:bg-[#bfdbfe] disabled:opacity-50 transition-colors duration-150 cursor-pointer"
            >
              {isSettingUpWebhooks && (
                <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>
                {isSettingUpWebhooks ? 'Registering…' : 'Register All 16×3 Webhooks'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleRenewWebhooks}
              disabled={isRenewingWebhooks}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#16181c] border border-white/[0.12] text-[#f4f4f5] text-xs font-medium hover:bg-[#1c1f24] hover:border-emerald-400/40 disabled:opacity-50 transition-colors duration-150 cursor-pointer"
            >
              {isRenewingWebhooks && (
                <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" strokeWidth={1.5} aria-hidden="true" />
              )}
              <span>{isRenewingWebhooks ? 'Renewing…' : 'Renew All Subscriptions'}</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-72">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08] text-[#71717a] text-[11px] uppercase tracking-wider">
                <th className="py-2.5 px-4 font-medium">Data Type</th>
                <th className="py-2.5 px-4 font-medium">Event</th>
                <th className="py-2.5 px-4 font-medium">Expires At</th>
                <th className="py-2.5 px-4 font-medium">Callback URL</th>
                <th className="py-2.5 px-4 font-medium">Subscription ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] font-mono tabular-nums">
              {data.subscriptions.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 px-4 text-center text-[#71717a]">
                    No active webhook subscriptions registered in local repository.
                  </td>
                </tr>
              ) : (
                data.subscriptions.map((sub) => (
                  <tr key={sub.id} className="hover:bg-[#16181c]">
                    <td translate="no" className="py-2 px-4 text-[#f4f4f5]">
                      {sub.dataType}
                    </td>
                    <td translate="no" className="py-2 px-4 text-[#93c5fd]">
                      {sub.eventType}
                    </td>
                    <td className="py-2 px-4 text-[#a1a1aa]">
                      {sub.expirationTime.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td translate="no" className="py-2 px-4 text-[#71717a] truncate max-w-xs">
                      {sub.callbackUrl}
                    </td>
                    <td translate="no" className="py-2 px-4 text-[#71717a]">
                      {sub.id}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Surface>

      {/* Sync Logs Audit Trail */}
      <Surface variant="primary" padding="none" className="overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-white/[0.08]">
          <h2 className="text-sm font-semibold text-[#f4f4f5]">
            Recent Synchronisation Audit Logs (
            <code translate="no" className="font-mono text-[#93c5fd]">
              sync_logs
            </code>
            )
          </h2>
        </div>
        <div className="overflow-x-auto max-h-80">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08] text-[#71717a] text-[11px] uppercase tracking-wider">
                <th className="py-2.5 px-4 font-medium">Timestamp (UTC)</th>
                <th className="py-2.5 px-4 font-medium">Source</th>
                <th className="py-2.5 px-4 font-medium">Data Type</th>
                <th className="py-2.5 px-4 font-medium">Event</th>
                <th className="py-2.5 px-4 font-medium">HTTP</th>
                <th className="py-2.5 px-4 font-medium">Records</th>
                <th className="py-2.5 px-4 font-medium">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] font-mono tabular-nums">
              {data.syncLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 px-4 text-center text-[#71717a]">
                    No synchronisation events logged yet.
                  </td>
                </tr>
              ) : (
                data.syncLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#16181c]">
                    <td className="py-2 px-4 text-[#a1a1aa] whitespace-nowrap">
                      {log.createdAt.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td translate="no" className="py-2 px-4 text-[#f4f4f5]">
                      {log.source}
                    </td>
                    <td translate="no" className="py-2 px-4 text-[#93c5fd]">
                      {log.dataType}
                    </td>
                    <td translate="no" className="py-2 px-4 text-[#a1a1aa]">
                      {log.eventType ?? '—'}
                    </td>
                    <td className="py-2 px-4">
                      <StatusBadge
                        tone={
                          log.statusCode >= 200 && log.statusCode < 300
                            ? 'emerald'
                            : 'rose'
                        }
                        showIcon={false}
                      >
                        {log.statusCode}
                      </StatusBadge>
                    </td>
                    <td className="py-2 px-4 text-[#f4f4f5]">
                      {log.recordsProcessed}
                    </td>
                    <td className="py-2 px-4 text-[#71717a] truncate max-w-xs">
                      {log.errorMessage ?? log.objectId ?? 'OK'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Surface>
    </div>
  );
}
