import React, { useState } from 'react';
import { Sidebar, type NavSectionId } from './Sidebar';
import { TopBar } from './TopBar';

interface AppShellProps {
  activeSection: NavSectionId;
  onSelectSection: (id: NavSectionId) => void;
  title: string;
  subtitle: string;
  overallStatus: 'loading' | 'ok' | 'degraded' | 'offline';
  onRefreshHealth: () => void;
  isRefreshing: boolean;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeSection,
  onSelectSection,
  title,
  subtitle,
  overallStatus,
  onRefreshHealth,
  isRefreshing,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-pace-canvas">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={onSelectSection}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          title={title}
          subtitle={subtitle}
          overallStatus={overallStatus}
          onOpenMobileMenu={() => setMobileOpen(true)}
          onRefreshHealth={onRefreshHealth}
          isRefreshing={isRefreshing}
        />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
};
