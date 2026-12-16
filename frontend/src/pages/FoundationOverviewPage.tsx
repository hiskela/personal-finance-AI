import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  Database,
  Lock,
  Server,
  Sparkles,
} from 'lucide-react';
import type { AiServiceHealth, BackendSystemHealth } from '../types/health';
import { MetricSkeletonCard } from '../components/common/MetricSkeletonCard';
import { StatusBadge, type BadgeTone } from '../components/common/StatusBadge';
import type { NavSectionId } from '../components/layout/Sidebar';

interface FoundationOverviewPageProps {
  activeSection: NavSectionId;
  backendHealth: BackendSystemHealth | null;
  aiHealth: AiServiceHealth | null;
  loading: boolean;
  error: string | null;
}

interface PhaseRoadmapItem {
  phase: string;
  title: string;
  description: string;
  status: 'completed' | 'next' | 'pending';
}

const ROADMAP: PhaseRoadmapItem[] = [
  {
    phase: 'Phase 1',
    title: 'Platform Foundation & Service Health',
    description: 'React + Vite UI shell, NestJS REST API with Swagger, and Python FastAPI ML service.',
    status: 'completed',
  },
  {
    phase: 'Phase 2',
    title: 'Authentication & Financial Profile',
    description: 'JWT auth, password hashing, ETB-ready accounts, income sources, and obligations.',
    status: 'next',
  },
  {
    phase: 'Phase 3',
    title: 'Income & Expense Transaction Ledger',
    description: 'Cash and digital transactions, custom categories, filtering, and CSV import structure.',
    status: 'pending',
  },
  {
    phase: 'Phase 4',
    title: 'Savings Goals & Live Dashboard',
    description: 'Multi-goal tracking, real-time balances, and Recharts spending analytics.',
    status: 'pending',
  },
  {
    phase: 'Phase 5',
    title: 'Behaviour Feature Engineering & Online Learning',
    description: 'River incremental updates, anomaly isolation, and post-payday spending signatures.',
    status: 'pending',
  },
  {
    phase: 'Phase 6',
    title: 'Monte Carlo Goal Probability Forecasting',
    description: 'Scenario ranges (worst, typical, best), confidence metrics, and honest uncertainty.',
    status: 'pending',
  },
  {
    phase: 'Phase 7',
    title: 'Adaptive Recommendations & Purchase Simulator',
    description: 'Feedback-aware nudges and pre-purchase goal impact simulation.',
    status: 'pending',
  },
];

function statusToTone(status?: string): BadgeTone {
  if (status === 'up' || status === 'ok') return 'healthy';
  if (status === 'connecting' || status === 'degraded') return 'warning';
  return 'error';
}

export const FoundationOverviewPage: React.FC<FoundationOverviewPageProps> = ({
  activeSection,
  backendHealth,
  aiHealth,
  loading,
  error,
}) => {
  if (activeSection !== 'overview') {
    const sectionTitles: Record<Exclude<NavSectionId, 'overview'>, { name: string; phase: string }> = {
      profile: { name: 'Financial Profile & Accounts', phase: 'Phase 2' },
      income: { name: 'Income Sources', phase: 'Phase 2' },
      accounts: { name: 'Financial Accounts', phase: 'Phase 2' },
      savings: { name: 'Current Savings', phase: 'Phase 2' },
      obligations: { name: 'Financial Obligations', phase: 'Phase 2' },
      transactions: { name: 'Transaction Management', phase: 'Phase 3' },
      expenses: { name: 'Expense Explorer', phase: 'Financial Analytics' },
      goals: { name: 'Savings Goals & Analytics', phase: 'Phase 4' },
      budgets: { name: 'Budgets', phase: 'Financial Planning' },
      behaviour: { name: 'Personalized Behaviour Learning', phase: 'Phase 5' },
      simulator: { name: 'Purchase Impact Simulator', phase: 'Phase 7' },
    };
    const info = sectionTitles[activeSection];

    return (
      <section className="rounded-2xl border border-pace-border bg-pace-surface p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-pace-slate">
          <Lock className="h-5 w-5" aria-hidden="true" />
        </div>
        <h2 className="mt-4 text-lg font-semibold text-pace-ink">{info.name}</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-pace-muted">
          This module is scheduled for <span className="font-medium text-pace-ink">{info.phase}</span>.
          Pace AI does not display synthetic or placeholder financial records before real backend
          models and endpoints are implemented.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-pace-border bg-pace-surface p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-pace-accentSoft px-2.5 py-1 text-xs font-medium text-pace-accent">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Phase 1 Foundation Ready
            </div>
            <h2 className="mt-3 text-xl font-semibold tracking-tight text-pace-ink">
              Personalized Financial Behaviour &amp; Savings Forecasting Stack
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-pace-muted">
              Live telemetry from the NestJS API, MongoDB persistence layer, and Python FastAPI
              machine-learning engine. Financial balances and predictions remain empty until
              authentication and ledger data are connected in Phases 2–6.
            </p>
          </div>
          <div className="shrink-0 rounded-xl border border-pace-border bg-pace-canvas px-4 py-3 text-right">
            <p className="text-xs font-medium text-pace-muted">Default Currency</p>
            <p className="mt-0.5 text-base font-semibold tabular-nums text-pace-ink">ETB (Birr)</p>
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          <div>
            <p className="font-medium">Could not reach one or more backend services</p>
            <p className="mt-0.5 text-xs text-rose-700">{error}</p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <MetricSkeletonCard />
          <MetricSkeletonCard />
          <MetricSkeletonCard />
        </div>
      ) : (
        <section aria-label="Live service health">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <article className="rounded-xl border border-pace-border bg-pace-surface p-5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-medium text-pace-muted">
                  <Server className="h-4 w-4 text-pace-slate" aria-hidden="true" />
                  NestJS REST API
                </span>
                <StatusBadge
                  label={backendHealth ? backendHealth.status.toUpperCase() : 'OFFLINE'}
                  tone={statusToTone(backendHealth?.status)}
                />
              </div>
              <p className="mt-4 text-lg font-semibold tabular-nums text-pace-ink">
                {backendHealth ? `v${backendHealth.version}` : 'Unavailable'}
              </p>
              <p className="mt-1 text-xs text-pace-muted">
                {backendHealth
                  ? `Uptime: ${backendHealth.uptimeSeconds}s · Env: ${backendHealth.environment}`
                  : 'Start backend on port 4000'}
              </p>
            </article>

            <article className="rounded-xl border border-pace-border bg-pace-surface p-5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-medium text-pace-muted">
                  <Database className="h-4 w-4 text-pace-slate" aria-hidden="true" />
                  MongoDB Database
                </span>
                <StatusBadge
                  label={
                    backendHealth?.dependencies.database.status.toUpperCase() ?? 'UNKNOWN'
                  }
                  tone={statusToTone(backendHealth?.dependencies.database.status)}
                />
              </div>
              <p className="mt-4 text-lg font-semibold text-pace-ink">
                {backendHealth?.dependencies.database.engine ?? 'mongodb'}
              </p>
              <p className="mt-1 text-xs text-pace-muted">
                {backendHealth?.dependencies.database.status === 'up'
                  ? 'Mongoose connection active'
                  : 'Waiting for MongoDB connection'}
              </p>
            </article>

            <article className="rounded-xl border border-pace-border bg-pace-surface p-5 sm:col-span-2 lg:col-span-1">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-medium text-pace-muted">
                  <Cpu className="h-4 w-4 text-pace-slate" aria-hidden="true" />
                  Python AI Engine
                </span>
                <StatusBadge
                  label={aiHealth ? aiHealth.status.toUpperCase() : 'OFFLINE'}
                  tone={statusToTone(aiHealth?.status)}
                />
              </div>
              <p className="mt-4 text-lg font-semibold tabular-nums text-pace-ink">
                {aiHealth ? `v${aiHealth.version}` : 'Unavailable'}
              </p>
              <p className="mt-1 text-xs text-pace-muted">
                {aiHealth
                  ? `scikit-learn ${aiHealth.ml_libraries.scikit_learn} · river ${aiHealth.ml_libraries.river}`
                  : 'Start FastAPI AI service on port 8000'}
              </p>
            </article>
          </div>
        </section>
      )}

      {aiHealth && (
        <section className="rounded-2xl border border-pace-border bg-pace-surface p-6">
          <h3 className="text-sm font-semibold text-pace-ink">ML Runtime Verification</h3>
          <p className="mt-1 text-xs text-pace-muted">
            Installed Python libraries verified live from the FastAPI AI engine.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Object.entries(aiHealth.ml_libraries).map(([lib, version]) => (
              <div
                key={lib}
                className="flex items-center justify-between rounded-lg border border-pace-border bg-pace-canvas px-3.5 py-2.5"
              >
                <span className="text-xs font-medium text-pace-slate">{lib}</span>
                <span className="text-xs font-semibold tabular-nums text-pace-accent">
                  {version}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-pace-border bg-pace-surface p-6">
        <h3 className="text-sm font-semibold text-pace-ink">Implementation Roadmap</h3>
        <p className="mt-1 text-xs text-pace-muted">
          Incremental delivery plan—each phase is verified before advancing.
        </p>
        <div className="mt-4 divide-y divide-pace-border">
          {ROADMAP.map((item) => (
            <div
              key={item.phase}
              className="flex flex-col gap-2 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <CheckCircle2
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    item.status === 'completed' ? 'text-pace-accent' : 'text-slate-300'
                  }`}
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-medium text-pace-ink">
                    <span className="mr-2 text-xs font-semibold text-pace-muted">{item.phase}</span>
                    {item.title}
                  </p>
                  <p className="mt-0.5 text-xs text-pace-muted">{item.description}</p>
                </div>
              </div>
              <div className="pl-7 sm:pl-0">
                <StatusBadge
                  label={
                    item.status === 'completed'
                      ? 'Active'
                      : item.status === 'next'
                        ? 'Up next'
                        : 'Pending'
                  }
                  tone={
                    item.status === 'completed'
                      ? 'healthy'
                      : item.status === 'next'
                        ? 'warning'
                        : 'neutral'
                  }
                />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
