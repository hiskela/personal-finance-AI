import { useEffect, useMemo, useState } from 'react';
import { listFinancial, type FinancialRecord } from '../services/api';

type View = 'category' | 'priority' | 'merchant';
interface ExpenseGroup { key: string; label: string; records: FinancialRecord[]; previous: number; total: number; count: number; average: number; share: number; change: number | null }

const centsSum = (records: FinancialRecord[]) => records.reduce((sum, row) => sum + Math.round(Number(row.data.amount) * 100), 0) / 100;
const categoryGroups: Record<string, string> = {
  'food and groceries': 'Food and groceries', supermarkets: 'Food and groceries', restaurants: 'Food and groceries', 'food delivery': 'Food and groceries',
  'housing and utilities': 'Housing and utilities', rent: 'Housing and utilities', electricity: 'Housing and utilities', water: 'Housing and utilities', internet: 'Housing and utilities',
  transportation: 'Transportation', fuel: 'Transportation', 'public transport': 'Transportation', 'vehicle maintenance': 'Transportation',
  healthcare: 'Healthcare', medicine: 'Healthcare', hospitals: 'Healthcare', 'medical services': 'Healthcare',
  education: 'Education', entertainment: 'Entertainment', shopping: 'Shopping', 'personal care': 'Personal care', communication: 'Communication',
  'family and dependents': 'Family and dependents', 'family support': 'Family and dependents', 'financial obligations': 'Financial obligations', other: 'Other',
};
const groupFor = (record: FinancialRecord, view: View) => {
  if (view === 'priority') return String(record.data.priority ?? 'other').replace(/^./, s => s.toUpperCase());
  if (view === 'merchant') return String(record.data.merchant || record.data.description || 'Unknown merchant').trim().toLowerCase().replace(/\s+/g, ' ');
  const category = String(record.data.category || 'Other');
  return categoryGroups[category.toLowerCase()] ?? category;
};
const label = (record: FinancialRecord) => String(record.data.description || record.data.merchant || record.data.category || 'Expense');

export function ExpenseExplorerPage() {
  const [records, setRecords] = useState<FinancialRecord[]>([]);
  const [accounts, setAccounts] = useState<FinancialRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [view, setView] = useState<View>('category');
  const [range, setRange] = useState<'month' | 'year' | 'custom'>('month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [accountId, setAccountId] = useState('');
  const [currency, setCurrency] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'total' | 'count' | 'name'>('total');
  const [page, setPage] = useState(0);
  const [expanded, setExpanded] = useState<string | null>(null);
  useEffect(() => {
    void Promise.all([listFinancial('transaction'), listFinancial('account')]).then(([transactions, financialAccounts]) => {
      setRecords(transactions.filter(record => record.data.type === 'expense'));
      setAccounts(financialAccounts);
      const defaultCurrency = String(financialAccounts[0]?.data.currency ?? transactions.find(x => x.data.type === 'expense')?.data.currency ?? 'ETB');
      setCurrency(defaultCurrency);
    }).catch(e => setError(e instanceof Error ? e.message : 'Unable to load expense records')).finally(() => setLoading(false));
  }, []);

  const dates = useMemo(() => {
    const now = new Date();
    if (range === 'year') {
      const start = new Date(now.getFullYear(), 0, 1);
      const end = new Date(now.getFullYear() + 1, 0, 1);
      return { start, end, previousStart: new Date(now.getFullYear() - 1, 0, 1), previousEnd: start };
    }
    if (range === 'custom' && customFrom && customTo) {
      const start = new Date(`${customFrom}T00:00:00`);
      const end = new Date(`${customTo}T00:00:00`); end.setDate(end.getDate() + 1);
      const duration = end.getTime() - start.getTime();
      return { start, end, previousStart: new Date(start.getTime() - duration), previousEnd: start };
    }
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    return { start, end, previousStart: new Date(now.getFullYear(), now.getMonth() - 1, 1), previousEnd: start };
  }, [range, customFrom, customTo]);

  const filtered = records.filter(record => {
    const date = new Date(String(record.data.date));
    const text = [record.data.category, record.data.priority, record.data.merchant, record.data.description, record.data.notes].map(x => String(x ?? '').toLowerCase()).join(' ');
    return record.data.currency === currency && (!accountId || record.data.accountId === accountId) && date >= dates.start && date < dates.end && (!search || text.includes(search.toLowerCase()));
  });
  const previous = records.filter(record => {
    const date = new Date(String(record.data.date));
    const text = [record.data.category, record.data.priority, record.data.merchant, record.data.description].map(x => String(x ?? '').toLowerCase()).join(' ');
    return record.data.currency === currency && (!accountId || record.data.accountId === accountId) && date >= dates.previousStart && date < dates.previousEnd && (!search || text.includes(search.toLowerCase()));
  });
  const total = centsSum(filtered);
  const previousTotal = centsSum(previous);
  const groupsByKey = new Map<string, FinancialRecord[]>();
  const previousByKey = new Map<string, FinancialRecord[]>();
  for (const row of filtered) { const key = groupFor(row, view); groupsByKey.set(key, [...(groupsByKey.get(key) ?? []), row]); }
  for (const row of previous) { const key = groupFor(row, view); previousByKey.set(key, [...(previousByKey.get(key) ?? []), row]); }
  const groups: ExpenseGroup[] = [...groupsByKey.entries()].map(([key, groupRecords]) => {
    const amount = centsSum(groupRecords);
    const prior = centsSum(previousByKey.get(key) ?? []);
    return { key, label: key, records: groupRecords.sort((a,b) => String(b.data.date).localeCompare(String(a.data.date))), previous: prior, total: amount, count: groupRecords.length, average: amount / groupRecords.length, share: total > 0 ? amount / total * 100 : 0, change: prior > 0 ? (amount - prior) / prior * 100 : amount > 0 ? null : 0 };
  }).sort((a,b) => sort === 'name' ? a.label.localeCompare(b.label) : sort === 'count' ? b.count - a.count : b.total - a.total);
  const pageSize = 10;
  const pageGroups = groups.slice(page * pageSize, (page + 1) * pageSize);
  const periodTitle = range === 'year' ? String(dates.start.getFullYear()) : range === 'custom' ? `${customFrom || 'Start'} – ${customTo || 'End'}` : dates.start.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  return <main className="space-y-6">
    <header><p className="text-sm text-pace-muted">Money management / Expenses</p><h1 className="text-2xl font-semibold text-pace-ink">Expense Explorer</h1><p className="mt-1 text-sm text-pace-muted">Explore recorded expenses by category, priority, or merchant. Transfers and income are excluded.</p></header>
    {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
    <section className="grid gap-3 rounded-xl border border-pace-border bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
      <label className="text-xs">Period<select value={range} onChange={e => { setRange(e.target.value as typeof range); setPage(0); }} className="mt-1 w-full rounded border p-2"><option value="month">This month</option><option value="year">This year</option><option value="custom">Custom range</option></select></label>
      {range === 'custom' && <><label className="text-xs">From<input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)} className="mt-1 w-full rounded border p-2"/></label><label className="text-xs">To<input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)} className="mt-1 w-full rounded border p-2"/></label></>}
      <label className="text-xs">Account<select value={accountId} onChange={e => setAccountId(e.target.value)} className="mt-1 w-full rounded border p-2"><option value="">All accounts</option>{accounts.filter(a => a.data.currency === currency).map(a => <option key={a._id} value={a._id}>{String(a.data.name)}</option>)}</select></label>
      <label className="text-xs">Currency<select value={currency} onChange={e => setCurrency(e.target.value)} className="mt-1 w-full rounded border p-2">{[...new Set([...accounts.map(a => String(a.data.currency)), ...records.map(r => String(r.data.currency))].filter(Boolean))].map(x => <option key={x}>{x}</option>)}</select></label>
      <label className="text-xs">Search<input value={search} onChange={e => setSearch(e.target.value)} placeholder="Category, merchant, notes" className="mt-1 w-full rounded border p-2"/></label>
      <label className="text-xs">Sort by<select value={sort} onChange={e => setSort(e.target.value as typeof sort)} className="mt-1 w-full rounded border p-2"><option value="total">Total spending</option><option value="count">Transaction count</option><option value="name">Name</option></select></label>
    </section>
    <section className="grid gap-4 sm:grid-cols-3"><article className="rounded-xl border bg-white p-4"><p className="text-xs text-pace-muted">Expenses · {periodTitle}</p><p className="mt-1 text-xl font-semibold">{currency} {total.toFixed(2)}</p></article><article className="rounded-xl border bg-white p-4"><p className="text-xs text-pace-muted">Previous period</p><p className="mt-1 text-xl font-semibold">{currency} {previousTotal.toFixed(2)}</p></article><article className="rounded-xl border bg-white p-4"><p className="text-xs text-pace-muted">Change</p><p className={`mt-1 text-xl font-semibold ${total > previousTotal ? 'text-rose-700' : 'text-emerald-700'}`}>{previousTotal ? `${total > previousTotal ? '+' : ''}${((total - previousTotal) / previousTotal * 100).toFixed(1)}%` : total ? 'New activity' : '—'}</p></article></section>
    <nav className="flex flex-wrap gap-2" aria-label="Expense grouping">{([['category','Categories'],['priority','Spending priority'],['merchant','Merchants']] as const).map(([key,title]) => <button key={key} onClick={() => { setView(key); setPage(0); }} className={`rounded-lg px-4 py-2 text-sm ${view === key ? 'bg-pace-ink text-white' : 'bg-white'}`}>{title}</button>)}</nav>
    {loading ? <p className="rounded-xl bg-white p-5">Loading expense records…</p> : pageGroups.length === 0 ? <p className="rounded-xl bg-white p-5 text-sm text-pace-muted">No expenses match these filters.</p> : <section className="space-y-3">{pageGroups.map(group => <article key={group.key} className="rounded-xl border border-pace-border bg-white p-4"><button onClick={() => setExpanded(expanded === group.key ? null : group.key)} aria-expanded={expanded === group.key} className="w-full text-left"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">{group.label}</h2><p className="text-xs text-pace-muted">{group.count} transactions · avg {currency} {group.average.toFixed(2)} · {group.share.toFixed(1)}% of expenses</p></div><div className="text-right"><p className="font-semibold">{currency} {group.total.toFixed(2)}</p><p className={`text-xs ${group.change !== null && group.change > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{group.change === null ? 'No previous period' : `${group.change > 0 ? '+' : ''}${group.change.toFixed(1)}% vs previous`}</p></div></div><div className="mt-3 h-2 rounded bg-slate-100"><div className="h-2 rounded bg-emerald-600" style={{width:`${Math.min(100,group.share)}%`}}/></div></button>{expanded === group.key && <div className="mt-3 divide-y border-t">{group.records.map(record => <div key={record._id} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span>{label(record)}<span className="ml-2 text-xs text-pace-muted">{String(record.data.date).slice(0,10)} · {String(record.data.priority ?? 'other')}</span></span><span>{currency} {Number(record.data.amount).toFixed(2)}</span></div>)}</div>}</article>)}</section>}
    {groups.length > pageSize && <div className="flex justify-end gap-2"><button disabled={!page} onClick={() => setPage(value => value - 1)} className="rounded border bg-white px-3 py-2 text-sm disabled:opacity-40">Previous</button><span className="px-2 py-2 text-sm">Page {page + 1} of {Math.ceil(groups.length / pageSize)}</span><button disabled={(page + 1) * pageSize >= groups.length} onClick={() => setPage(value => value + 1)} className="rounded border bg-white px-3 py-2 text-sm disabled:opacity-40">Next</button></div>}
  </main>;
}
