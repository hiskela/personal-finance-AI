import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { AppShell } from './components/layout/AppShell';
import type { NavSectionId } from './components/layout/Sidebar';
import { fetchAiHealth, fetchSystemHealth } from './services/api';
import type { AiServiceHealth, BackendSystemHealth } from './types/health';
import { AuthPage } from './pages/AuthPage';
import { FinancialWorkspace } from './pages/FinancialWorkspace';
import { getSession, signOut, type SessionUser } from './services/api';

const DashboardPage = lazy(() => import('./pages/DashboardPage').then(module => ({ default: module.DashboardPage })));
const ExpenseExplorerPage = lazy(() => import('./pages/ExpenseExplorerPage').then(module => ({ default: module.ExpenseExplorerPage })));
const BudgetManagementPage = lazy(() => import('./pages/BudgetManagementPage').then(module => ({ default: module.BudgetManagementPage })));

export function App() {
  const [session, setSession] = useState<SessionUser | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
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

  useEffect(() => { void getSession().then(result => setSession(result.user)).catch(() => setSession(null)).finally(() => setSessionLoading(false)); }, []);

  if (sessionLoading) return <main className="grid min-h-screen place-items-center">Restoring your session…</main>;
  if (!session) return <AuthPage onAuthenticated={setSession} />;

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
      subtitle={`Signed in as ${session.fullName}`}
      overallStatus={overallStatus}
      onRefreshHealth={() => void loadHealth(true)}
      isRefreshing={refreshing}
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-pace-muted">{session.email}</p>
        <div className="flex items-center gap-3">
          {error && <p role="status" className="text-xs text-rose-700">{error}</p>}
          <button
            type="button"
            className="rounded-lg border border-pace-border bg-white px-4 py-2 text-sm font-medium text-pace-slate transition hover:bg-slate-50"
            onClick={() =>
              void signOut()
                .then(() => setSession(null))
                .catch(e => setError(e instanceof Error ? e.message : 'Could not sign out'))
            }
          >
            Sign out
          </button>
        </div>
      </div>
      {activeSection === 'overview' ? <Suspense fallback={<p className="rounded-xl bg-white p-6">Loading your overview…</p>}><DashboardPage onNavigate={setActiveSection} /></Suspense> : activeSection === 'expenses' ? <Suspense fallback={<p className="rounded-xl bg-white p-6">Loading expenses…</p>}><ExpenseExplorerPage /></Suspense> : activeSection === 'budgets' ? <Suspense fallback={<p className="rounded-xl bg-white p-6">Loading budgets…</p>}><BudgetManagementPage /></Suspense> : <FinancialWorkspace activeSection={activeSection} />}
    </AppShell>
  );
}

export default App;
