import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { deleteFinancial, getBudgetOverview, listFinancial, saveFinancial, type BudgetMetricsRecord, type BudgetOverview, type FinancialRecord } from '../services/api';

const DEFAULT_THRESHOLDS = [50, 75, 90, 100];
const CATEGORIES = ['Food and groceries', 'Supermarkets', 'Restaurants', 'Food delivery', 'Housing and utilities', 'Rent', 'Electricity', 'Water', 'Internet', 'Transportation', 'Fuel', 'Public transport', 'Vehicle maintenance', 'Healthcare', 'Medicine', 'Hospitals', 'Medical services', 'Education', 'Entertainment', 'Shopping', 'Personal care', 'Communication', 'Family and dependents', 'Financial obligations', 'Other'];
const money = (amount: number, currency: string) => `${currency} ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const statusLabel = (value: string) => ({ under_budget: 'Under budget', progress: 'On track', approaching: 'Approaching', warning: 'Warning', reached: 'Limit reached', exceeded: 'Exceeded', planned: 'Upcoming', ended: 'Ended' }[value] ?? value);
const today = () => new Date().toISOString().slice(0, 10);

export function BudgetManagementPage() {
  const [overview, setOverview] = useState<BudgetOverview | null>(null);
  const [accounts, setAccounts] = useState<FinancialRecord[]>([]);
  const [transactionCategories, setTransactionCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<BudgetMetricsRecord | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [budgetType, setBudgetType] = useState<'overall' | 'category'>('category');
  const [period, setPeriod] = useState<'weekly' | 'monthly' | 'custom'>('monthly');
  const [thresholds, setThresholds] = useState<number[]>(DEFAULT_THRESHOLDS);
  const [filterPeriod, setFilterPeriod] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [currency, setCurrency] = useState('');

  async function load() {
    setLoading(true); setError('');
    try {
      const [data, financialAccounts, transactions] = await Promise.all([getBudgetOverview(), listFinancial('account'), listFinancial('transaction')]);
      setOverview(data); setAccounts(financialAccounts);
      setTransactionCategories([...new Set(transactions.map(transaction => String(transaction.data.category ?? '')).filter(Boolean))]);
      setCurrency(current => current || data.totalsByCurrency[0]?.currency || String(financialAccounts[0]?.data.currency ?? 'ETB'));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load budget information'); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  const visible = useMemo(() => (overview?.budgets ?? []).filter(budget => {
    if (currency && budget.currency !== currency) return false;
    if (filterPeriod && budget.period !== filterPeriod) return false;
    if (filterCategory && String(budget.category ?? '') !== filterCategory) return false;
    if (filterStatus === 'active' && ['ended', 'planned'].includes(budget.status)) return false;
    if (filterStatus && filterStatus !== 'active' && budget.status !== filterStatus) return false;
    return true;
  }), [overview, currency, filterPeriod, filterCategory, filterStatus]);
  const totals = overview?.totalsByCurrency.find(item => item.currency === currency);
  const approachingCount = visible.filter(item => ['approaching', 'warning', 'reached'].includes(item.status)).length;
  const exceededCount = visible.filter(item => item.status === 'exceeded').length;

  function startCreate() {
    setEditing(null); setBudgetType('category'); setPeriod('monthly'); setThresholds(DEFAULT_THRESHOLDS); setShowForm(true); setNotice('');
  }
  function startEdit(budget: BudgetMetricsRecord) {
    setEditing(budget); setBudgetType(String(budget.settings.budgetType ?? budget.budgetType) as 'overall' | 'category'); setPeriod(budget.period); setThresholds(budget.thresholds); setShowForm(true); setNotice('');
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (saving) return; setSaving(true); setError('');
    const values = new FormData(event.currentTarget);
    const data: Record<string, unknown> = {
      name: String(values.get('name') ?? '').trim(), budgetType, period,
      limitAmount: Number(values.get('limitAmount')), currency: String(values.get('currency') ?? ''),
      startDate: String(values.get('startDate') ?? ''), endDate: String(values.get('endDate') ?? '') || undefined,
      category: budgetType === 'category' ? String(values.get('category') ?? '') : undefined,
      priority: String(values.get('priority') ?? '') || undefined,
      notificationThresholds: thresholds, active: values.get('active') !== 'false',
    };
    try {
      await saveFinancial('budget', data, editing?.budgetId);
      setNotice(editing ? 'Budget updated.' : 'Budget created.'); setShowForm(false); setEditing(null); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save this budget'); }
    finally { setSaving(false); }
  }
  async function deactivate(budget: BudgetMetricsRecord) {
    try { await saveFinancial('budget', { ...budget.settings, active: false }, budget.budgetId); setNotice('Budget deactivated.'); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not deactivate budget'); }
  }
  async function remove(budget: BudgetMetricsRecord) {
    if (!window.confirm(`Delete “${budget.name}”?`)) return;
    try { await deleteFinancial('budget', budget.budgetId); setNotice('Budget deleted.'); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not delete budget'); }
  }
  function beginEditSettings(budget: BudgetMetricsRecord) {
    const settings = budget.settings;
    return { name: String(settings.name ?? budget.name), budgetType: String(settings.budgetType ?? budget.budgetType), period: String(settings.period ?? budget.period), limitAmount: Number(settings.limitAmount ?? budget.limitAmount), currency: String(settings.currency ?? budget.currency), startDate: String(settings.startDate ?? budget.startDate), endDate: String(settings.endDate ?? ''), category: String(settings.category ?? budget.category ?? ''), priority: String(settings.priority ?? budget.priority ?? ''), active: settings.active === false ? 'false' : 'true' };
  }

  return <main className="space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm text-pace-muted">Financial planning</p><h1 className="text-2xl font-semibold text-pace-ink">Budget Management</h1><p className="mt-1 max-w-3xl text-sm text-pace-muted">Budget calculations use expense transactions in their transaction-date period, matching currency, category, and optional priority. Explicitly unconfirmed expenses are excluded; legacy expenses without a confirmation flag count. Budgets warn but never block spending.</p></div><button onClick={startCreate} className="rounded-lg bg-pace-accent px-4 py-2.5 text-sm font-medium text-white">Create budget</button></header>
    {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}
    {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
    {loading && !overview ? <p className="rounded-xl bg-white p-6">Loading budgets…</p> : <>
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="rounded-xl border bg-white p-4"><p className="text-xs text-pace-muted">Current allocations · {currency}</p><p className="mt-1 text-xl font-semibold">{money(totals?.totalAllocation ?? 0, currency)}</p></article>
        <article className="rounded-xl border bg-white p-4"><p className="text-xs text-pace-muted">Unique expenses covered</p><p className="mt-1 text-xl font-semibold">{money(totals?.uniqueExpensesCovered ?? 0, currency)}</p></article>
        <article className="rounded-xl border bg-white p-4"><p className="text-xs text-pace-muted">Budgets approaching or reached</p><p className="mt-1 text-xl font-semibold text-amber-700">{approachingCount}</p></article>
        <article className="rounded-xl border bg-white p-4"><p className="text-xs text-pace-muted">Exceeded budgets</p><p className="mt-1 text-xl font-semibold text-rose-700">{exceededCount}</p></article>
      </section>
      <section className="grid gap-3 rounded-xl border bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs">Currency<select value={currency} onChange={e => setCurrency(e.target.value)} className="mt-1 w-full rounded border p-2">{[...new Set([...(overview?.totalsByCurrency.map(x => x.currency) ?? []), ...accounts.map(a => String(a.data.currency ?? '')).filter(Boolean)])].map(value => <option key={value}>{value}</option>)}</select></label>
        <label className="text-xs">Period<select value={filterPeriod} onChange={e => setFilterPeriod(e.target.value)} className="mt-1 w-full rounded border p-2"><option value="">All periods</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="custom">Custom date range</option></select></label>
        <label className="text-xs">Category<select value={filterCategory} onChange={e => setFilterCategory(e.target.value)} className="mt-1 w-full rounded border p-2"><option value="">All categories</option>{[...new Set([...CATEGORIES, ...transactionCategories, ...((overview?.budgets ?? []).map(x => String(x.category ?? '')).filter(Boolean))])].map(value => <option key={value}>{value}</option>)}</select></label>
        <label className="text-xs">Status<select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className="mt-1 w-full rounded border p-2"><option value="">All statuses</option><option value="active">Active</option>{['planned','under_budget','progress','approaching','warning','reached','exceeded','ended'].map(value => <option key={value} value={value}>{statusLabel(value)}</option>)}</select></label>
      </section>
      {showForm && <form onSubmit={submit} className="space-y-4 rounded-xl border border-pace-border bg-white p-5">
        <div className="flex items-center justify-between"><h2 className="font-semibold">{editing ? 'Edit budget' : 'New budget'}</h2><button type="button" onClick={() => { setShowForm(false); setEditing(null); }} className="text-sm text-slate-600">Close</button></div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-sm">Name<input name="name" required defaultValue={editing ? beginEditSettings(editing).name : ''} className="mt-1 w-full rounded border p-2.5"/></label>
          <label className="text-sm">Budget type<select value={budgetType} onChange={e => setBudgetType(e.target.value as typeof budgetType)} className="mt-1 w-full rounded border p-2.5"><option value="overall">Overall</option><option value="category">Category-specific</option></select></label>
          <label className="text-sm">Period<select value={period} onChange={e => setPeriod(e.target.value as typeof period)} className="mt-1 w-full rounded border p-2.5"><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="custom">Custom date range</option></select></label>
          <label className="text-sm">Spending limit<input name="limitAmount" type="number" min="0.01" step="0.01" required defaultValue={editing ? beginEditSettings(editing).limitAmount : ''} className="mt-1 w-full rounded border p-2.5"/></label>
          <label className="text-sm">Currency<select name="currency" required defaultValue={editing ? beginEditSettings(editing).currency : currency || 'ETB'} className="mt-1 w-full rounded border p-2.5">{[...new Set(['ETB', ...accounts.map(a => String(a.data.currency ?? '')).filter(Boolean), ...(editing ? [beginEditSettings(editing).currency] : [])])].map(value => <option key={value}>{value}</option>)}</select></label>
          <label className="text-sm">Start date<input name="startDate" type="date" required defaultValue={editing ? beginEditSettings(editing).startDate : today()} className="mt-1 w-full rounded border p-2.5"/></label>
          <label className="text-sm">End date {period === 'custom' ? '' : '(optional)'}<input name="endDate" type="date" required={period === 'custom'} min={editing ? beginEditSettings(editing).startDate : undefined} defaultValue={editing ? beginEditSettings(editing).endDate : ''} className="mt-1 w-full rounded border p-2.5"/></label>
          {budgetType === 'category' && <label className="text-sm">Category<input name="category" list="budget-categories" required defaultValue={editing ? beginEditSettings(editing).category : ''} className="mt-1 w-full rounded border p-2.5"/><datalist id="budget-categories">{[...new Set([...CATEGORIES, ...transactionCategories])].map(value => <option key={value} value={value}/>)}</datalist></label>}
          <label className="text-sm">Spending priority (optional)<select name="priority" defaultValue={editing ? beginEditSettings(editing).priority : ''} className="mt-1 w-full rounded border p-2.5"><option value="">All priorities</option>{['need','want','emergency','other'].map(value => <option key={value} value={value}>{value[0].toUpperCase()+value.slice(1)}</option>)}</select></label>
          {editing && <label className="text-sm">State<select name="active" defaultValue={beginEditSettings(editing).active} className="mt-1 w-full rounded border p-2.5"><option value="true">Active</option><option value="false">Deactivated</option></select></label>}
        </div>
        <fieldset><legend className="text-sm font-medium">Alert thresholds</legend><div className="mt-2 flex flex-wrap gap-4">{DEFAULT_THRESHOLDS.map(value => <label key={value} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={thresholds.includes(value)} onChange={event => setThresholds(current => event.target.checked ? [...new Set([...current,value])].sort((a,b)=>a-b) : current.filter(x=>x!==value))}/>{value}%</label>)}</div><p className="mt-1 text-xs text-pace-muted">In-app notifications are recorded once per budget, period, and threshold.</p></fieldset>
        <button disabled={saving} className="rounded-lg bg-pace-accent px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50">{saving ? 'Saving…' : editing ? 'Save changes' : 'Create budget'}</button>
      </form>}
      {visible.length === 0 ? <div className="rounded-xl border bg-white p-8 text-center"><h2 className="font-medium">No matching budgets</h2><p className="mt-1 text-sm text-pace-muted">Create a budget to track spending against an overall or category limit.</p></div> : <section className="grid gap-4 lg:grid-cols-2">{visible.map(budget => <BudgetCard key={budget.budgetId} budget={budget} onEdit={() => startEdit(budget)} onDeactivate={() => void deactivate(budget)} onDelete={() => void remove(budget)} />)}</section>}
      <section className="grid gap-6 xl:grid-cols-2">
        <article className="rounded-xl border bg-white p-5"><h2 className="font-semibold">Budget alerts</h2>{overview?.alerts.length ? <ul className="mt-3 space-y-2">{overview.alerts.filter(alert => alert.data.currency === currency).slice(0,8).map(alert => <li key={alert._id} className={`rounded-lg p-3 text-sm ${alert.data.status === 'exceeded' ? 'bg-rose-50 text-rose-800' : 'bg-amber-50 text-amber-900'}`}><span className="font-medium">{String(alert.data.budgetName)}</span><span className="ml-2">{String(alert.data.message)}</span></li>)}</ul> : <p className="mt-3 text-sm text-pace-muted">No budget thresholds reached for this currency.</p>}</article>
        <article className="rounded-xl border bg-white p-5"><h2 className="font-semibold">Highest spending categories this month</h2>{overview?.insights.highestSpendingCategories.filter(item => item.currency === currency).length ? <ul className="mt-3 space-y-3">{overview.insights.highestSpendingCategories.filter(item => item.currency === currency).map(item => <li key={item.category}><div className="flex justify-between text-sm"><span>{item.category}</span><span>{money(item.spent,currency)}</span></div><div className="mt-1 h-2 rounded bg-slate-100"><div className="h-2 rounded bg-pace-accent" style={{width:`${Math.min(100, item.spent / Math.max(...overview.insights.highestSpendingCategories.filter(x=>x.currency===currency).map(x=>x.spent)) * 100)}%`}}/></div></li>)}</ul> : <p className="mt-3 text-sm text-pace-muted">No confirmed expense history for this month.</p>}</article>
        <article className="rounded-xl border bg-white p-5"><h2 className="font-semibold">Spending changes and exceeded budgets</h2>{overview?.insights.spendingChanges.filter(item => item.currency === currency).length ? <ul className="mt-3 space-y-2">{overview.insights.spendingChanges.filter(item => item.currency === currency).map(item => <li key={item.budgetId} className="flex justify-between text-sm"><span>{item.category}</span><span>{item.changePercent === null ? 'Not enough comparison data' : `${item.changePercent > 0 ? '+' : ''}${item.changePercent.toFixed(1)}% vs prior period`}</span></li>)}</ul> : <p className="mt-3 text-sm text-pace-muted">More than one budget period is needed for a comparison.</p>}{overview?.insights.frequentlyExceededBudgets.filter(item => visible.some(b => b.budgetId === item.budgetId)).map(item => <p key={item.budgetId} className="mt-2 text-sm text-rose-700">{item.name} exceeded its limit in {item.exceededPeriods} recent periods.</p>)}</article>
        <article className="rounded-xl border bg-white p-5"><h2 className="font-semibold">Suggested monthly amounts</h2>{overview?.insights.suggestedAmounts.filter(item => item.currency === currency).length ? <ul className="mt-3 space-y-3">{overview.insights.suggestedAmounts.filter(item => item.currency === currency).map(item => <li key={item.category} className="text-sm"><span className="font-medium">{item.category}: {money(item.suggestedMonthlyLimit,currency)}</span><p className="mt-1 text-xs text-pace-muted">{item.explanation}</p></li>)}</ul> : <p className="mt-3 text-sm text-pace-muted">{overview?.insights.insufficientHistory ? 'At least three months with recorded expenses are needed to calculate a historical average.' : 'No suggestions for this currency yet.'}</p>}</article>
      </section>
    </>}
  </main>;
}

function BudgetCard({ budget, onEdit, onDeactivate, onDelete }: { budget: BudgetMetricsRecord; onEdit: () => void; onDeactivate: () => void; onDelete: () => void }) {
  const pct = budget.percentageUsed;
  const tone = budget.status === 'exceeded' ? 'bg-rose-600' : ['warning','reached'].includes(budget.status) ? 'bg-amber-500' : 'bg-emerald-600';
  return <article className="rounded-xl border border-pace-border bg-white p-5">
    <div className="flex items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-wide text-pace-muted">{budget.budgetType} · {budget.period}{budget.category ? ` · ${budget.category}` : ''}{budget.priority ? ` · ${budget.priority}` : ''}</p><h2 className="mt-1 text-lg font-semibold">{budget.name}</h2><p className="text-xs text-pace-muted">{budget.startDate} to {budget.endDate} · {statusLabel(budget.status)}</p></div><span className={`rounded-full px-2.5 py-1 text-xs ${budget.status === 'exceeded' ? 'bg-rose-100 text-rose-800' : ['warning','reached','approaching'].includes(budget.status) ? 'bg-amber-100 text-amber-800' : 'bg-emerald-50 text-emerald-800'}`}>{statusLabel(budget.status)}</span></div>
    <div className="mt-4 grid grid-cols-2 gap-3 text-sm"><div><p className="text-xs text-pace-muted">Spent / limit</p><p className="font-semibold">{money(budget.spent,budget.currency)} / {money(budget.limitAmount,budget.currency)}</p></div><div><p className="text-xs text-pace-muted">Remaining</p><p className={`font-semibold ${budget.remaining < 0 ? 'text-rose-700' : ''}`}>{money(budget.remaining,budget.currency)}</p></div><div><p className="text-xs text-pace-muted">Transactions · average</p><p>{budget.transactionCount} · {money(budget.averageTransaction,budget.currency)}</p></div><div><p className="text-xs text-pace-muted">Usage</p><p>{budget.percentageUsed.toFixed(1)}%</p></div></div>
    <div className="mt-3 h-2 rounded-full bg-slate-100"><div className={`h-2 rounded-full ${tone}`} style={{width:`${Math.min(100,Math.max(0,pct))}%`}}/></div>
    <div className="mt-4"><p className="text-xs font-medium text-pace-muted">Recent budget history</p><div className="mt-2 flex h-16 items-end gap-1">{budget.history.map((item,index) => <div key={item.periodKey} title={`${item.startDate}–${item.endDate}: ${item.percentageUsed.toFixed(1)}%`} className="flex-1 rounded-t bg-emerald-600/80" style={{height:`${Math.max(4,Math.min(100,item.percentageUsed))}%`, opacity: 0.4 + index / Math.max(1,budget.history.length) * 0.6}}/>)}</div><div className="mt-1 flex justify-between text-[10px] text-pace-muted"><span>{budget.history[0]?.startDate ?? budget.startDate}</span><span>{budget.history.at(-1)?.endDate ?? budget.endDate}</span></div></div>
    <div className="mt-4 flex flex-wrap gap-2"><button onClick={onEdit} className="rounded border px-3 py-1.5 text-xs">Edit</button>{budget.settings.active !== false && <button onClick={onDeactivate} className="rounded border px-3 py-1.5 text-xs">Deactivate</button>}<button onClick={onDelete} className="rounded border border-rose-200 px-3 py-1.5 text-xs text-rose-700">Delete</button></div>
  </article>;
}
