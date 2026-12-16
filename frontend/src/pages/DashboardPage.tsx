import { useEffect, useState } from 'react';
import { listFinancial, type FinancialRecord } from '../services/api';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { NavSectionId } from '../components/layout/Sidebar';

const money = (value: number, currency: string) => `${currency} ${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const sumRecords = (records: FinancialRecord[], key = 'amount') => records.reduce((sum, record) => sum + Math.round(Number(record.data[key] ?? 0) * 100), 0) / 100;
const sumBalances = (records: FinancialRecord[]) => records.reduce((sum, record) => sum + Math.round(Number(record.data.currentBalance ?? record.data.openingBalance ?? 0) * 100), 0) / 100;

export function DashboardPage({ onNavigate }: { onNavigate: (section: NavSectionId) => void }) {
  const [accounts, setAccounts] = useState<FinancialRecord[]>([]);
  const [transactions, setTransactions] = useState<FinancialRecord[]>([]);
  const [goals, setGoals] = useState<FinancialRecord[]>([]);
  const [obligations, setObligations] = useState<FinancialRecord[]>([]);
  const [budgets, setBudgets] = useState<FinancialRecord[]>([]);
  const [profile, setProfile] = useState<FinancialRecord[]>([]);
  const [incomeSources, setIncomeSources] = useState<FinancialRecord[]>([]);
  const [savings, setSavings] = useState<FinancialRecord[]>([]);
  const [setupHidden, setSetupHidden] = useState(() => localStorage.getItem('pace-ai-setup-dismissed') === 'true');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    void Promise.all([listFinancial('account'), listFinancial('transaction'), listFinancial('goal'), listFinancial('obligation'), listFinancial('budget'), listFinancial('profile'), listFinancial('income'), listFinancial('savings')])
      .then(([a, t, g, o, b, p, i, s]) => { setAccounts(a); setTransactions(t); setGoals(g); setObligations(o); setBudgets(b); setProfile(p); setIncomeSources(i); setSavings(s); })
      .catch(e => setError(e instanceof Error ? e.message : 'Financial data is unavailable'))
      .finally(() => setLoading(false));
  }, []);
  const currency = String(accounts[0]?.data.currency ?? 'ETB');
  const accountTotal = sumBalances(accounts.filter(x => x.data.currency === currency));
  const start = new Date(); start.setDate(1); start.setHours(0, 0, 0, 0);
  const period = transactions.filter(x => new Date(String(x.data.date)).getTime() >= start.getTime() && x.data.currency === currency);
  const income = sumRecords(period.filter(x => x.data.type === 'income'));
  const expenses = sumRecords(period.filter(x => x.data.type === 'expense'));
  const currentSavings = sumBalances(accounts.filter(x => x.data.currency === currency && x.data.type === 'savings'));
  const now = new Date();
  const cashFlow = Array.from({ length: 6 }, (_, offset) => {
    const month = new Date(now.getFullYear(), now.getMonth() - 5 + offset, 1);
    const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;
    const monthRecords = transactions.filter(x => String(x.data.date ?? '').startsWith(key) && x.data.currency === currency);
    return { month: month.toLocaleDateString(undefined, { month: 'short' }), income: sumRecords(monthRecords.filter(x => x.data.type === 'income')), expenses: sumRecords(monthRecords.filter(x => x.data.type === 'expense')) };
  });
  const categoryTotals = Object.entries(period.filter(x => x.data.type === 'expense').reduce<Record<string, number>>((group, x) => { const category = String(x.data.category || 'Uncategorized'); group[category] = (group[category] ?? 0) + Math.round(Number(x.data.amount) * 100); return group; }, {})).map(([name, amount]) => ({ name, amount: amount / 100 }));
  const recurring = Object.values(transactions.filter(x => x.data.type === 'expense' && x.data.currency === currency && new Date(String(x.data.date)).getTime() >= new Date(now.getFullYear(), now.getMonth() - 3, 1).getTime()).reduce<Record<string, { name: string; amount: number; count: number }>>((groups, x) => { const amount = Number(x.data.amount); const name = String(x.data.category || x.data.description || 'Uncategorized'); const key = `${name.toLowerCase()}-${amount.toFixed(2)}`; groups[key] ??= { name, amount, count: 0 }; groups[key].count += 1; return groups; }, {})).filter(x => x.count >= 3);
  const upcoming = obligations.filter(o => o.data.active !== false && o.data.currency === currency && o.data.dueDate).map(o => ({ ...o, days: Math.ceil((new Date(String(o.data.dueDate)).getTime() - now.getTime()) / 86400000) })).filter(o => o.days <= 30).sort((a, b) => a.days - b.days);
  const budgetUsage = budgets.filter(b => b.data.active !== false && b.data.currency === currency).map(b => {
    const startDate = new Date(String(b.data.startDate ?? now.toISOString()));
    const start = new Date(startDate);
    if (b.data.period === 'weekly') { start.setDate(now.getDate() - now.getDay()); start.setHours(0, 0, 0, 0); }
    else { start.setFullYear(now.getFullYear(), now.getMonth(), 1); start.setHours(0, 0, 0, 0); }
    const spent = sumRecords(transactions.filter(x => x.data.type === 'expense' && x.data.currency === currency && String(x.data.category ?? '').toLowerCase() === String(b.data.category ?? '').toLowerCase() && new Date(String(x.data.date)).getTime() >= start.getTime() && new Date(String(x.data.date)).getTime() <= now.getTime()));
    return { record: b, spent, limit: Number(b.data.limitAmount) };
  });
  const setupSteps: { label: string; section: NavSectionId; done: boolean }[] = [
    { label: 'Add a financial profile and preferred currency', section: 'profile', done: profile.length > 0 },
    { label: 'Add an income source', section: 'income', done: incomeSources.length > 0 },
    { label: 'Add a financial account', section: 'accounts', done: accounts.length > 0 },
    { label: 'Record current savings', section: 'savings', done: savings.length > 0 },
    { label: 'Add a financial obligation', section: 'obligations', done: obligations.length > 0 },
    { label: 'Record your first transaction', section: 'transactions', done: transactions.length > 0 },
  ];
  const setupComplete = setupSteps.filter(step => step.done).length;
  if (loading) return <p className="rounded-xl bg-white p-6">Loading your financial overview…</p>;
  return <div className="space-y-6">
    <header><p className="text-sm text-pace-muted">Overview</p><h1 className="text-2xl font-semibold text-pace-ink">Your finances, at a glance</h1><p className="mt-1 text-sm text-pace-muted">Current month · {currency}. Amounts in other currencies are kept separate.</p></header>
    {setupComplete < setupSteps.length && <article className="rounded-xl border border-pace-border bg-white p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold">Set up your financial workspace</h2><p className="mt-1 text-sm text-pace-muted">{setupComplete} of {setupSteps.length} suggested steps complete. You can skip these and return later.</p></div><div className="flex gap-2"><button onClick={() => setSetupHidden(value => { const next = !value; localStorage.setItem('pace-ai-setup-dismissed', String(next)); return next; })} className="rounded-lg border px-3 py-2 text-sm">{setupHidden ? 'Continue setup' : 'Skip for now'}</button></div></div>{!setupHidden && <><div className="mt-3 h-2 rounded bg-slate-100"><div className="h-2 rounded bg-emerald-600" style={{width:`${setupComplete / setupSteps.length * 100}%`}}/></div><ul className="mt-3 grid gap-2 sm:grid-cols-2">{setupSteps.map(step => <li key={step.section}><button onClick={() => onNavigate(step.section)} className="flex w-full items-center gap-2 rounded-lg bg-slate-50 p-3 text-left text-sm hover:bg-slate-100"><span aria-hidden="true" className={step.done ? 'text-emerald-700' : 'text-slate-400'}>{step.done ? '✓' : '○'}</span><span className={step.done ? 'text-slate-500 line-through' : 'text-pace-ink'}>{step.label}</span></button></li>)}</ul></>}</article>}
    {error && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}
    {!accounts.length && <p className="rounded-xl border border-pace-border bg-white p-4 text-sm">Start by adding a financial account. Your overview will fill in as you record real financial activity.</p>}
    <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {[['Account balances', accountTotal], ['Income this month', income], ['Expenses this month', expenses], ['Savings accounts', currentSavings]].map(([label, value]) => <article key={String(label)} className="rounded-xl border border-pace-border bg-white p-5"><p className="text-sm text-pace-muted">{label}</p><p className="mt-2 text-2xl font-semibold tabular-nums text-pace-ink">{money(Number(value), currency)}</p></article>)}
    </section>
    <section className="grid gap-6 lg:grid-cols-2">
      <article className="rounded-xl border border-pace-border bg-white p-5"><h2 className="font-semibold">Recent transactions</h2>{transactions.length ? <ul className="mt-3 divide-y">{transactions.slice(0, 6).map(t => <li key={t._id} className="flex justify-between gap-3 py-3 text-sm"><span>{String(t.data.description || t.data.category || t.data.type)}<span className="ml-2 text-xs text-slate-500">{String(t.data.date ?? '')}</span></span><span className="tabular-nums">{t.data.type === 'expense' ? '−' : t.data.type === 'income' ? '+' : '↔'} {money(Number(t.data.amount), String(t.data.currency))}</span></li>)}</ul> : <p className="mt-3 text-sm text-pace-muted">No transactions recorded yet.</p>}</article>
      <article className="rounded-xl border border-pace-border bg-white p-5"><h2 className="font-semibold">Savings goals</h2>{goals.length ? <ul className="mt-3 space-y-4">{goals.slice(0, 5).map(goal => { const target = Number(goal.data.targetAmount); const current = Number(goal.data.currentAmount); const progress = target > 0 ? Math.min(100, current / target * 100) : 0; const months = goal.data.deadline ? Math.max(1, Math.ceil((new Date(String(goal.data.deadline)).getTime() - now.getTime()) / (30 * 86400000))) : 0; const monthlyNeed = months ? Math.max(0, target - current) / months : 0; return <li key={goal._id}><div className="flex justify-between gap-2 text-sm"><span>{String(goal.data.name)}</span><span>{Math.round(progress)}%</span></div><div className="mt-2 h-2 rounded bg-slate-100"><div className="h-2 rounded bg-emerald-600" style={{ width: `${progress}%` }} /></div><p className="mt-1 text-xs text-pace-muted">{money(current, String(goal.data.currency))} saved of {money(target, String(goal.data.currency))} · {goal.data.deadline ? `deadline ${String(goal.data.deadline).slice(0, 10)}` : 'no deadline set'}</p>{months > 0 && <p className="text-xs text-pace-muted">About {money(monthlyNeed, String(goal.data.currency))} per month to meet the deadline.</p>}</li>; })}</ul> : <p className="mt-3 text-sm text-pace-muted">Create a savings goal to track your progress. Goals are shown separately from account balances.</p>}</article>
    </section>
    <section className="grid gap-6 xl:grid-cols-2">
      <article className="rounded-xl border border-pace-border bg-white p-5"><h2 className="font-semibold">Cash flow · six months</h2>{transactions.length ? <div className="mt-4 h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={cashFlow}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="month"/><YAxis/><Tooltip formatter={(value) => money(Number(value), currency)}/><Bar dataKey="income" fill="#13866f" radius={[4,4,0,0]}/><Bar dataKey="expenses" fill="#d66b68" radius={[4,4,0,0]}/></BarChart></ResponsiveContainer></div> : <p className="mt-3 text-sm text-pace-muted">Record transactions to see cash flow trends.</p>}</article>
      <article className="rounded-xl border border-pace-border bg-white p-5"><h2 className="font-semibold">Spending by category · this month</h2>{categoryTotals.length ? <div className="flex flex-col items-center sm:flex-row"><div className="h-56 w-full sm:w-1/2"><ResponsiveContainer><PieChart><Pie data={categoryTotals} dataKey="amount" nameKey="name" outerRadius={85}>{categoryTotals.map((_, i) => <Cell key={i} fill={['#13866f','#1f3b53','#e0a24c','#d66b68','#73899c','#6e62a8'][i % 6]}/>)}</Pie><Tooltip formatter={(value) => money(Number(value), currency)}/></PieChart></ResponsiveContainer></div><ul className="space-y-2 text-sm">{categoryTotals.map(x => <li key={x.name} className="flex justify-between gap-6"><span>{x.name}</span><span>{money(x.amount,currency)}</span></li>)}</ul></div> : <p className="mt-3 text-sm text-pace-muted">No categorized expenses this month yet.</p>}</article>
      <article className="rounded-xl border border-pace-border bg-white p-5"><h2 className="font-semibold">Budgets</h2>{budgetUsage.length ? <ul className="mt-3 space-y-4">{budgetUsage.map(({record,spent,limit}) => { const pct = limit > 0 ? spent / limit * 100 : 0; return <li key={record._id}><div className="flex justify-between gap-3 text-sm"><span>{String(record.data.category)} · {String(record.data.period)}</span><span>{money(spent,currency)} / {money(limit,currency)}</span></div><div className="mt-2 h-2 rounded bg-slate-100"><div className={`h-2 rounded ${pct >= 100 ? 'bg-rose-600' : pct >= 80 ? 'bg-amber-500' : 'bg-emerald-600'}`} style={{width:`${Math.min(100,pct)}%`}}/></div><p className={`mt-1 text-xs ${pct >= 80 ? 'text-amber-700' : 'text-pace-muted'}`}>{pct >= 100 ? 'Limit exceeded' : pct >= 80 ? 'Approaching limit' : `${money(Math.max(0,limit-spent),currency)} remaining`}</p></li>; })}</ul> : <p className="mt-3 text-sm text-pace-muted">Set a category budget to monitor spending against its limit.</p>}</article>
      <article className="rounded-xl border border-pace-border bg-white p-5"><h2 className="font-semibold">Upcoming obligations</h2>{upcoming.length ? <ul className="mt-3 divide-y">{upcoming.map(o => <li key={o._id} className="flex justify-between gap-3 py-3 text-sm"><span>{String(o.data.name)}<span className={`ml-2 text-xs ${o.days < 0 ? 'text-rose-700' : 'text-slate-500'}`}>{o.days < 0 ? `${Math.abs(o.days)} days overdue` : o.days === 0 ? 'Due today' : `Due in ${o.days} days`}</span></span><span>{money(Number(o.data.amount),currency)}</span></li>)}</ul> : <p className="mt-3 text-sm text-pace-muted">No active obligations due in the next 30 days.</p>}</article>
      <article className="rounded-xl border border-pace-border bg-white p-5 xl:col-span-2"><h2 className="font-semibold">Recurring expense signals</h2>{recurring.length ? <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{recurring.map(x => <li key={`${x.name}-${x.amount}`} className="rounded-lg bg-slate-50 p-3 text-sm">{x.name}<p className="mt-1 text-xs text-pace-muted">{x.count} matching expenses in the last 3 months · {money(x.amount,currency)} each</p></li>)}</ul> : <p className="mt-3 text-sm text-pace-muted">More transaction history is needed to identify repeated expenses. These are descriptive patterns, not predictions.</p>}</article>
    </section>
  </div>;
}
