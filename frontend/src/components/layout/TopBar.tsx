import React from 'react';
import { Menu, RefreshCw } from 'lucide-react';
import { StatusBadge } from '../common/StatusBadge';

interface TopBarProps {
  title: string;
  subtitle: string;
  overallStatus: 'loading' | 'ok' | 'degraded' | 'offline';
  onOpenMobileMenu: () => void;
  onRefreshHealth: () => void;
  isRefreshing: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  title,
  subtitle,
  overallStatus,
  onOpenMobileMenu,
  onRefreshHealth,
  isRefreshing,
}) => {
  const badgeConfig = {
    loading: { label: 'Checking services', tone: 'neutral' as const },
    ok: { label: 'All services healthy', tone: 'healthy' as const },
    degraded: { label: 'Partially degraded', tone: 'warning' as const },
    offline: { label: 'Backend unreachable', tone: 'error' as const },
  }[overallStatus];

  return (
    <header className="sticky top-0 z-20 flex items-center justify-between border-b border-pace-border bg-pace-surface/95 px-4 py-3.5 backdrop-blur-xs sm:px-6 lg:px-8">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="rounded-lg border border-pace-border p-2 text-pace-slate hover:bg-slate-50 lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-4 w-4" />
        </button>
        <div>
          <h1 className="text-base font-semibold tracking-tight text-pace-ink sm:text-lg">
            {title}
          </h1>
          <p className="text-xs text-pace-muted">{subtitle}</p>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <StatusBadge label={badgeConfig.label} tone={badgeConfig.tone} />
        <button
          type="button"
          onClick={onRefreshHealth}
          disabled={isRefreshing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-pace-border bg-pace-surface px-3 py-1.5 text-xs font-medium text-pace-slate transition-colors hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </div>
    </header>
  );
};
