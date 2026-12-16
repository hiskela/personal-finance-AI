import { useEffect, useState } from 'react';
import { listFinancial, type FinancialRecord } from '../services/api';

const money = (value: number, currency: string) => `${currency} ${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function DashboardPage() {
  const [accounts, setAccounts] = useState<FinancialRecord[]>([]);
  const [transactions, setTransactions] = useState<FinancialRecord[]>([]);
  const [goals, setGoals] = useState<FinancialRecord[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    void Promise.all([listFinancial('account'), listFinancial('transaction'), listFinancial('goal')])
      .then(([a, t, g]) => { setAccounts(a); setTransactions(t); setGoals(g); })
      .catch(e => setError(e instanceof Error ? e.message : 'Financial data is unavailable'))
      .finally(() => setLoading(false));
  }, []);
  const currency = String(accounts[0]?.data.currency ?? 'ETB');
  const accountTotal = accounts.filter(x => x.data.currency === currency).reduce((sum, x) => sum + Number(x.data.currentBalance ?? x.data.openingBalance ?? 0), 0);
  const start = new Date(); start.setDate(1); start.setHours(0, 0, 0, 0);
  const period = transactions.filter(x => new Date(String(x.data.date)).getTime() >= start.getTime() && x.data.currency === currency);
  const income = period.filter(x => x.data.type === 'income').reduce((sum, x) => sum + Number(x.data.amount), 0);
  const expenses = period.filter(x => x.data.type === 'expense').reduce((sum, x) => sum + Number(x.data.amount), 0);
  const currentSavings = accounts.filter(x => x.data.currency === currency && x.data.type === 'savings').reduce((sum, x) => sum + Number(x.data.currentBalance ?? x.data.openingBalance ?? 0), 0);
  if (loading) return <p className="rounded-xl bg-white p-6">Loading your financial overview…</p>;
  return <div className="space-y-6">
    <header><p className="text-sm text-pace-muted">Overview</p><h1 className="text-2xl font-semibold text-pace-ink">Your finances, at a glance</h1><p className="mt-1 text-sm text-pace-muted">Current month · {currency}. Amounts in other currencies are kept separate.</p></header>
    {error && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}
    {!accounts.length && <p className="rounded-xl border border-pace-border bg-white p-4 text-sm">Start by adding a financial account. Your overview will fill in as you record real financial activity.</p>}
    <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {[['Account balances', accountTotal], ['Income this month', income], ['Expenses this month', expenses], ['Savings accounts', currentSavings]].map(([label, value]) => <article key={String(label)} className="rounded-xl border border-pace-border bg-white p-5"><p className="text-sm text-pace-muted">{label}</p><p className="mt-2 text-2xl font-semibold tabular-nums text-pace-ink">{money(Number(value), currency)}</p></article>)}
    </section>
    <section className="grid gap-6 lg:grid-cols-2">
      <article className="rounded-xl border border-pace-border bg-white p-5"><h2 className="font-semibold">Recent transactions</h2>{transactions.length ? <ul className="mt-3 divide-y">{transactions.slice(0, 6).map(t => <li key={t._id} className="flex justify-between gap-3 py-3 text-sm"><span>{String(t.data.description || t.data.category || t.data.type)}<span className="ml-2 text-xs text-slate-500">{String(t.data.date ?? '')}</span></span><span className="tabular-nums">{t.data.type === 'expense' ? '−' : t.data.type === 'income' ? '+' : '↔'} {money(Number(t.data.amount), String(t.data.currency))}</span></li>)}</ul> : <p className="mt-3 text-sm text-pace-muted">No transactions recorded yet.</p>}</article>
      <article className="rounded-xl border border-pace-border bg-white p-5"><h2 className="font-semibold">Savings goals</h2>{goals.length ? <ul className="mt-3 space-y-4">{goals.slice(0, 5).map(goal => { const target = Number(goal.data.targetAmount); const current = Number(goal.data.currentAmount); const progress = target > 0 ? Math.min(100, current / target * 100) : 0; return <li key={goal._id}><div className="flex justify-between gap-2 text-sm"><span>{String(goal.data.name)}</span><span>{Math.round(progress)}%</span></div><div className="mt-2 h-2 rounded bg-slate-100"><div className="h-2 rounded bg-emerald-600" style={{ width: `${progress}%` }} /></div><p className="mt-1 text-xs text-pace-muted">{money(current, String(goal.data.currency))} saved of {money(target, String(goal.data.currency))}</p></li>; })}</ul> : <p className="mt-3 text-sm text-pace-muted">Create a savings goal to track your progress. Goals are shown separately from account balances.</p>}</article>
    </section>
  </div>;
}
