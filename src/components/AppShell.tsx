'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  Battery,
  BatteryCharging,
  Compass,
  Database,
  FileText,
  HeartPulse,
  Laptop,
  Menu,
  Moon,
  PlusCircle,
  Radio,
  ScatterChart,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ShellStatusProps {
  oauthConnected: boolean;
  latestBatteryLevel: number | null;
  latestBatteryCharging: boolean | null;
  lastSyncAt: string | null;
  lastSyncDataType: string | null;
  dbReady: boolean;
}

interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: typeof Activity;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Daily Ops',
    items: [
      { href: '/today', label: 'Today Briefing', shortLabel: 'Today', icon: Sun },
      { href: '/', label: 'Command Overview', shortLabel: 'Overview', icon: Activity },
      { href: '/log', label: 'Quick Log', shortLabel: 'Log', icon: PlusCircle },
    ],
  },
  {
    title: 'Biometrics & Labs',
    items: [
      { href: '/sleep', label: 'Sleep Lab', shortLabel: 'Sleep', icon: Moon },
      { href: '/cardio', label: 'Cardio & Autonomic', shortLabel: 'Cardio', icon: HeartPulse },
      { href: '/screen', label: 'Screen Time', shortLabel: 'Screen', icon: Laptop },
      {
        href: '/correlations',
        label: 'Cross-Domain Lab',
        shortLabel: 'Lab',
        icon: ScatterChart,
      },
      {
        href: '/insights',
        label: 'Life Insights',
        shortLabel: 'Insights',
        icon: Compass,
      },
    ],
  },
  {
    title: 'Repository & System',
    items: [
      { href: '/briefings', label: 'AI Briefings', shortLabel: 'Briefings', icon: FileText },
      { href: '/archive', label: 'Archive & Raw Repo', shortLabel: 'Archive', icon: Database },
      { href: '/status', label: 'Data Status', shortLabel: 'Status', icon: Radio },
      { href: '/errors', label: 'System Errors', shortLabel: 'Errors', icon: AlertTriangle },
      {
        href: '/settings',
        label: 'Pipeline Control',
        shortLabel: 'Settings',
        icon: SlidersHorizontal,
      },
    ],
  },
];

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

const MOBILE_DOCK_ITEMS: NavItem[] = [
  { href: '/today', label: 'Today Briefing', shortLabel: 'Today', icon: Sun },
  { href: '/', label: 'Command Overview', shortLabel: 'Overview', icon: Activity },
  { href: '/log', label: 'Quick Log', shortLabel: 'Log', icon: PlusCircle },
  { href: '/sleep', label: 'Sleep Lab', shortLabel: 'Sleep', icon: Moon },
];

function formatRelativeTime(iso: string | null, nowMs: number | null): string {
  if (!iso) return 'Never';
  if (nowMs === null) return iso.slice(0, 10);
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '—';
  const diffSec = Math.max(0, Math.round((nowMs - ms) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 48) return `${diffHr}h ago`;
  return iso.slice(0, 10);
}

function isRouteActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}

function BrandMark() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      className="w-4 h-4 shrink-0 text-[#93c5fd]"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="2"
        y="2"
        width="20"
        height="20"
        rx="5"
        stroke="currentColor"
        strokeOpacity="0.35"
        strokeWidth="1.5"
      />
      <polyline
        points="4.5,13 8,13 10,8 12.5,17 15,7 17,13.5 19.5,13.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function AppShell({
  status,
  children,
}: {
  status: ShellStatusProps;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);

  // Hydration-safe clock & relative timestamp ticker
  useEffect(() => {
    const syncClock = () => setNowMs(Date.now());
    syncClock();
    const id = setInterval(syncClock, 30_000);
    return () => clearInterval(id);
  }, []);

  // Close mobile drawer on route change
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  // Escape handler + focus handoff when mobile drawer opens
  useEffect(() => {
    if (!drawerOpen) return;
    closeBtnRef.current?.focus();
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
        menuTriggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [drawerOpen]);

  const currentNav = useMemo(
    () => ALL_NAV_ITEMS.find((item) => isRouteActive(pathname, item.href)) ?? ALL_NAV_ITEMS[1],
    [pathname],
  );

  const utcClock = useMemo(() => {
    if (nowMs === null) return '--:--';
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'UTC',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(nowMs));
  }, [nowMs]);

  const isMoreRouteActive = useMemo(
    () => !MOBILE_DOCK_ITEMS.some((item) => isRouteActive(pathname, item.href)),
    [pathname],
  );

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-[#f4f4f5] flex flex-col lg:flex-row">
      {/* Skip link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-[#93c5fd] focus:px-3.5 focus:py-2 focus:text-xs focus:font-semibold focus:text-[#09090b]"
      >
        Skip to main content
      </a>

      {/* Desktop Navigation Rail */}
      <aside
        aria-label="Primary navigation"
        className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 border-r border-white/[0.08] bg-[#0c0d0f]"
      >
        <div className="px-4 h-14 border-b border-white/[0.08] flex items-center justify-between gap-2">
          <Link
            href="/"
            className="flex items-center gap-2.5 min-w-0 rounded-md py-1 px-1 -ml-1 hover:bg-[#16181c] transition-colors duration-150"
          >
            <BrandMark />
            <div className="min-w-0">
              <div
                translate="no"
                className="text-[13px] font-semibold tracking-tight text-[#f4f4f5] leading-none truncate"
              >
                HenryBioOS
              </div>
              <p
                translate="no"
                className="text-[10px] font-mono text-[#71717a] mt-1 leading-none truncate"
              >
                henry-bio-os.workers.dev
              </p>
            </div>
          </Link>
          <span
            translate="no"
            className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#16181c] text-[#71717a] border border-white/[0.08] shrink-0"
          >
            v1.0
          </span>
        </div>

        <nav className="flex-1 px-2.5 py-4 space-y-5 overflow-y-auto">
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="space-y-1">
              <div className="px-2.5 pb-1 text-[10px] font-medium uppercase tracking-widest text-[#71717a]">
                {group.title}
              </div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isRouteActive(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'relative flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium border transition-[background-color,border-color,color] duration-150',
                      active
                        ? 'bg-[#16181c] text-[#f4f4f5] border-white/[0.12] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]'
                        : 'text-[#a1a1aa] border-transparent hover:text-[#f4f4f5] hover:bg-[#16181c]/70',
                    )}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-[#93c5fd]"
                      />
                    )}
                    <Icon
                      className={cn(
                        'w-4 h-4 shrink-0',
                        active ? 'text-[#93c5fd]' : 'text-[#71717a]',
                      )}
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {/* System Status Footer */}
        <div className="p-3.5 border-t border-white/[0.08] space-y-2 text-[11px] bg-[#0a0a0a]/40">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#a1a1aa] inline-flex items-center gap-1.5 min-w-0">
              <Radio className="w-3.5 h-3.5 text-[#71717a] shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <span className="truncate">Oura OAuth2</span>
            </span>
            <span
              className={cn(
                'font-mono font-medium px-2 py-0.5 rounded-md border text-[10px] whitespace-nowrap',
                status.oauthConnected
                  ? 'bg-emerald-400/10 text-emerald-300 border-emerald-400/25'
                  : 'bg-amber-400/10 text-amber-300 border-amber-400/25',
              )}
            >
              {status.oauthConnected ? 'Connected' : 'Unlinked'}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[#a1a1aa] inline-flex items-center gap-1.5 min-w-0">
              {status.latestBatteryCharging ? (
                <BatteryCharging
                  className="w-3.5 h-3.5 text-emerald-300 shrink-0"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              ) : (
                <Battery
                  className="w-3.5 h-3.5 text-[#71717a] shrink-0"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              )}
              <span className="truncate">Ring Battery</span>
            </span>
            <span className="font-mono tabular-nums text-[#f4f4f5]">
              {status.latestBatteryLevel !== null ? `${status.latestBatteryLevel}%` : '—'}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[#a1a1aa]">Last Sync</span>
            <span className="font-mono tabular-nums text-[#f4f4f5]">
              {formatRelativeTime(status.lastSyncAt, nowMs)}
            </span>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-60 flex flex-col min-h-screen min-w-0">
        {/* Top Telemetry Bar */}
        <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0a0a0a]/95 pt-[env(safe-area-inset-top)]">
          <div className="px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3">
            {/* Mobile brand + active route */}
            <div className="flex items-center gap-2.5 lg:hidden min-w-0">
              <Link
                href="/"
                aria-label="HenryBioOS home"
                className="flex items-center gap-2 min-w-0"
              >
                <BrandMark />
                <span translate="no" className="text-sm font-semibold tracking-tight text-[#f4f4f5]">
                  HenryBioOS
                </span>
              </Link>
              <span className="text-white/20 text-xs" aria-hidden="true">
                /
              </span>
              <span className="text-xs font-medium text-[#a1a1aa] truncate">
                {currentNav.shortLabel}
              </span>
            </div>

            {/* Desktop telemetry status breadcrumb */}
            <div className="hidden lg:flex items-center gap-2.5 text-xs text-[#a1a1aa] min-w-0">
              <span className="font-mono uppercase tracking-wider text-[11px] text-[#71717a]">
                Telemetry Warehouse
              </span>
              <span className="text-white/15" aria-hidden="true">
                /
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
                <span
                  aria-hidden="true"
                  className={cn(
                    'w-1.5 h-1.5 rounded-full',
                    status.dbReady ? 'bg-emerald-400' : 'bg-amber-400',
                  )}
                />
                <span className="text-[#a1a1aa]">
                  {status.dbReady ? 'PostgreSQL Online' : 'Schema Push Required'}
                </span>
              </span>
              {status.lastSyncDataType && (
                <>
                  <span className="text-white/15" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono text-[11px] text-[#71717a] truncate">
                    Latest ingest:{' '}
                    <span translate="no" className="text-[#f4f4f5]">
                      {status.lastSyncDataType}
                    </span>{' '}
                    <span className="tabular-nums">
                      ({formatRelativeTime(status.lastSyncAt, nowMs)})
                    </span>
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {!status.oauthConnected && (
                <Link
                  href="/settings"
                  className="px-2.5 py-1 rounded-md text-xs font-medium bg-sky-300/10 text-sky-300 border border-sky-300/25 hover:bg-sky-300/20 transition-colors duration-150 whitespace-nowrap"
                >
                  Authorise Oura
                </Link>
              )}

              <div
                aria-label="UTC reference time"
                className="px-2.5 py-1 rounded-md bg-[#111214] border border-white/[0.08] text-[11px] font-mono tabular-nums text-[#a1a1aa]"
              >
                UTC {utcClock}
              </div>

              <button
                ref={menuTriggerRef}
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open navigation menu"
                aria-expanded={drawerOpen}
                aria-controls="mobile-nav-drawer"
                className="lg:hidden p-2 rounded-lg bg-[#111214] border border-white/[0.08] text-[#a1a1aa] hover:text-[#f4f4f5] hover:bg-[#16181c] transition-colors duration-150 cursor-pointer"
              >
                <Menu className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>

        {/* Main View */}
        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 pt-5 pb-24 lg:py-7 max-w-[1480px] w-full mx-auto focus-visible:outline-1 focus-visible:outline-[#93c5fd]/40"
        >
          {children}
        </main>
      </div>

      {/* Mobile Bottom Quick Dock */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-white/[0.08] bg-[#0c0d0f]/95 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-14 px-1">
          {MOBILE_DOCK_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isRouteActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-medium transition-colors duration-150',
                  active
                    ? 'text-[#93c5fd]'
                    : 'text-[#71717a] hover:text-[#a1a1aa]',
                )}
              >
                <Icon className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                <span className="truncate max-w-full px-1">{item.shortLabel}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="All views navigation"
            aria-expanded={drawerOpen}
            aria-controls="mobile-nav-drawer"
            className={cn(
              'flex flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-medium transition-colors duration-150 cursor-pointer',
              isMoreRouteActive
                ? 'text-[#93c5fd]'
                : 'text-[#71717a] hover:text-[#a1a1aa]',
            )}
          >
            <Menu className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
            <span>Views</span>
          </button>
        </div>
      </nav>

      {/* Mobile Full Navigation Drawer */}
      {drawerOpen && (
        <div
          id="mobile-nav-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          className="lg:hidden fixed inset-0 z-50 flex justify-end"
        >
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => {
              setDrawerOpen(false);
              menuTriggerRef.current?.focus();
            }}
            className="fixed inset-0 bg-black/75 cursor-pointer"
          />

          <div className="relative z-10 w-full max-w-xs h-full bg-[#0c0d0f] border-l border-white/[0.1] flex flex-col overscroll-contain pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
            <div className="px-4 h-14 border-b border-white/[0.08] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BrandMark />
                <span translate="no" className="text-sm font-semibold text-[#f4f4f5]">
                  HenryBioOS
                </span>
              </div>
              <button
                ref={closeBtnRef}
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  menuTriggerRef.current?.focus();
                }}
                aria-label="Close navigation menu"
                className="p-2 rounded-lg bg-[#16181c] border border-white/[0.08] text-[#a1a1aa] hover:text-[#f4f4f5] cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
              {NAV_GROUPS.map((group) => (
                <div key={group.title} className="space-y-1">
                  <div className="px-2.5 pb-1 text-[10px] font-medium uppercase tracking-widest text-[#71717a]">
                    {group.title}
                  </div>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = isRouteActive(pathname, item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium border transition-colors duration-150',
                          active
                            ? 'bg-[#16181c] text-[#f4f4f5] border-white/[0.12]'
                            : 'text-[#a1a1aa] border-transparent hover:text-[#f4f4f5] hover:bg-[#16181c]/70',
                        )}
                      >
                        <Icon
                          className={cn(
                            'w-4 h-4 shrink-0',
                            active ? 'text-[#93c5fd]' : 'text-[#71717a]',
                          )}
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              ))}
            </nav>

            <div className="p-4 border-t border-white/[0.08] space-y-2 text-xs bg-[#0a0a0a]/50">
              <div className="flex items-center justify-between">
                <span className="text-[#a1a1aa]">Oura OAuth2</span>
                <span
                  className={cn(
                    'font-mono text-[11px]',
                    status.oauthConnected ? 'text-emerald-300' : 'text-amber-300',
                  )}
                >
                  {status.oauthConnected ? 'Connected' : 'Unlinked'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#a1a1aa]">Ring Battery</span>
                <span className="font-mono tabular-nums text-[#f4f4f5]">
                  {status.latestBatteryLevel !== null ? `${status.latestBatteryLevel}%` : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#a1a1aa]">Last Sync</span>
                <span className="font-mono tabular-nums text-[#f4f4f5]">
                  {formatRelativeTime(status.lastSyncAt, nowMs)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
