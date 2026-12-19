import React from 'react';
import {
  Activity,
  ArrowLeftRight,
  BarChart3,
  Brain,
  Calculator,
  LayoutDashboard,
  Target,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';

export type NavSectionId =
  | 'overview'
  | 'transactions'
  | 'expenses'
  | 'goals'
  | 'budgets'
  | 'behaviour'
  | 'simulator'
  | 'profile'
  | 'income'
  | 'accounts'
  | 'savings'
  | 'obligations';

interface NavItem {
  id: NavSectionId;
  label: string;
  phase: string;
  available: boolean;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', phase: '', available: true, icon: LayoutDashboard },
  { id: 'transactions', label: 'Transactions', phase: '', available: true, icon: ArrowLeftRight },
  { id: 'expenses', label: 'Expense Explorer', phase: '', available: true, icon: BarChart3 },
  { id: 'accounts', label: 'Accounts', phase: '', available: true, icon: Wallet },
  { id: 'income', label: 'Income sources', phase: '', available: true, icon: Wallet },
  { id: 'obligations', label: 'Obligations', phase: '', available: true, icon: Calculator },
  { id: 'savings', label: 'Current savings', phase: '', available: true, icon: Target },
  { id: 'goals', label: 'Savings goals', phase: '', available: true, icon: Target },
  { id: 'budgets', label: 'Budgets', phase: '', available: true, icon: Calculator },
  { id: 'profile', label: 'Profile', phase: '', available: true, icon: UserCheck },
  { id: 'behaviour', label: 'Insights', phase: 'Not ready', available: false, icon: Brain },
  { id: 'simulator', label: 'Purchase Simulator', phase: 'Not ready', available: false, icon: Calculator },
];

interface SidebarProps {
  activeSection: NavSectionId;
  onSelectSection: (id: NavSectionId) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSelectSection,
  mobileOpen,
  onCloseMobile,
}) => {
  const navContent = (
    <div className="flex h-full flex-col justify-between bg-pace-ink px-4 py-5 text-slate-200">
      <div>
        <div className="flex items-center justify-between px-2 pb-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-pace-accent text-white">
              <Activity className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-base font-semibold tracking-tight text-white">Pace AI</p>
              <p className="text-[11px] font-medium text-slate-400">Financial Intelligence</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="space-y-1" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={!item.available}
                onClick={() => {
                  onSelectSection(item.id);
                  onCloseMobile();
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
                  isActive
                    ? 'bg-slate-800/90 font-medium text-white'
                    : item.available ? 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200' : 'cursor-not-allowed text-slate-600'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-4 w-4 ${isActive ? 'text-emerald-400' : 'text-slate-400'}`}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </span>
                {!item.available && (
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                    {item.phase}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
        <p className="text-xs font-medium text-slate-200">Build Stage: Phases 2–4</p>
        <p className="mt-1 text-xs leading-relaxed text-slate-400">
          Auth, financial profiles, transactions, expense tracking, and budgets are active. AI insights arrive in Phases 5–7.
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden w-64 shrink-0 border-r border-slate-800 lg:block">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-72 max-w-[85vw]">{navContent}</aside>
        </div>
      )}
    </>
  );
};
