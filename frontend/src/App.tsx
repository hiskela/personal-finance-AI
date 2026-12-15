import { useCallback, useEffect, useState } from 'react';
import { AppShell } from './components/layout/AppShell';
import type { NavSectionId } from './components/layout/Sidebar';
import { FoundationOverviewPage } from './pages/FoundationOverviewPage';
import { fetchAiHealth, fetchSystemHealth } from './services/api';
import type { AiServiceHealth, BackendSystemHealth } from './types/health';

export function App() {
  const [activeSection, setActiveSection] = useState<NavSectionId>('overview');
  const [backendHealth, setBackendHealth] = useState<BackendSystemHealth | null>(null);
  const [aiHealth, setAiHealth] = useState<AiServiceHealth | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadHealth = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    const errors: string[] = [];
    const [backendResult, aiResult] = await Promise.allSettled([
      fetchSystemHealth(),
      fetchAiHealth(),
    ]);

    if (backendResult.status === 'fulfilled') {
      setBackendHealth(backendResult.value);
    } else {
      setBackendHealth(null);
      errors.push(`Backend API: ${backendResult.reason instanceof Error ? backendResult.reason.message : 'unreachable'}`);
    }

    if (aiResult.status === 'fulfilled') {
      setAiHealth(aiResult.value);
    } else {
      setAiHealth(null);
      errors.push(`AI Engine: ${aiResult.reason instanceof Error ? aiResult.reason.message : 'unreachable'}`);
    }

    setError(errors.length > 0 ? errors.join(' | ') : null);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void loadHealth(false);
  }, [loadHealth]);

  const overallStatus: 'loading' | 'ok' | 'degraded' | 'offline' = loading
    ? 'loading'
    : !backendHealth
      ? 'offline'
      : backendHealth.status === 'ok' && aiHealth?.status === 'ok'
        ? 'ok'
        : 'degraded';

  return (
    <AppShell
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      title="Pace AI Workspace"
      subtitle="Phase 1 · Architecture & Service Telemetry"
      overallStatus={overallStatus}
      onRefreshHealth={() => void loadHealth(true)}
      isRefreshing={refreshing}
    >
      <FoundationOverviewPage
        activeSection={activeSection}
        backendHealth={backendHealth}
        aiHealth={aiHealth}
        loading={loading}
        error={error}
      />
    </AppShell>
  );
}

export default App;
