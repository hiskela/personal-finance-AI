import { useEffect, useState, type FormEvent } from 'react';
import { classifyExpense, deleteFinancial, listFinancial, saveFinancial, type ExpenseClassification, type FinancialRecord } from '../services/api';
import { ExpenseImportPanel } from './ExpenseImportPanel';

const EXPENSE_CATEGORIES = ['Food and groceries', 'Supermarkets', 'Restaurants', 'Food delivery', 'Housing and utilities', 'Rent', 'Electricity', 'Water', 'Internet', 'Transportation', 'Fuel', 'Public transport', 'Vehicle maintenance', 'Healthcare', 'Medicine', 'Hospitals', 'Medical services', 'Education', 'Entertainment', 'Shopping', 'Personal care', 'Communication', 'Family and dependents', 'Family support', 'Financial obligations', 'Other'];

const SECTIONS = [
  { id: 'profile', label: 'Profile', fields: ['fullName', 'country', 'preferredCurrency', 'employmentType', 'incomeFrequency', 'financialGoals', 'planningPreferences'] },
  { id: 'income', label: 'Income sources', fields: ['name', 'amount', 'currency', 'frequency', 'expectedPaymentDate', 'startDate', 'endDate', 'active'] },
  { id: 'account', label: 'Accounts', fields: ['name', 'type', 'currency', 'openingBalance', 'currentBalance', 'description', 'active'] },
  { id: 'savings', label: 'Current savings', fields: ['location', 'amount', 'currency', 'lastUpdated', 'notes'] },
  { id: 'obligation', label: 'Obligations', fields: ['name', 'amount', 'currency', 'frequency', 'dueDate', 'startDate', 'endDate', 'category', 'active'] },
  { id: 'transaction', label: 'Transactions', fields: ['type', 'amount', 'currency', 'category', 'priority', 'accountId', 'destinationAccountId', 'date', 'merchant', 'description', 'notes'] },
  { id: 'goal', label: 'Savings goals', fields: ['name', 'targetAmount', 'currentAmount', 'currency', 'deadline', 'priority', 'description'] },
  { id: 'budget', label: 'Budgets', fields: ['name', 'category', 'limitAmount', 'currency', 'period', 'startDate', 'active'] },
];

const ACCOUNT_TYPE_OPTIONS: Array<[string, string]> = [
  ['cash', 'Cash'],
  ['bank', 'Bank account'],
  ['mobile_money', 'Mobile money'],
  ['savings', 'Savings account'],
  ['other', 'Other'],
];
const EMPLOYMENT_OPTIONS: Array<[string, string]> = [
  ['salaried', 'Salaried employee'],
  ['self_employed', 'Self-employed'],
  ['freelance', 'Freelance / contractor'],
  ['business_owner', 'Business owner'],
  ['student', 'Student'],
  ['mixed', 'Multiple income types'],
  ['other', 'Other'],
];
const FREQUENCY_OPTIONS: Array<[string, string]> = [
  ['monthly', 'Monthly'],
  ['weekly', 'Weekly'],
  ['biweekly', 'Bi-weekly'],
  ['daily', 'Daily'],
  ['irregular', 'Irregular'],
  ['one-time', 'One-time'],
];
const COMMON_CURRENCIES = ['ETB', 'USD', 'EUR', 'GBP', 'KES'];
const ACCOUNT_TYPE_LABELS = Object.fromEntries(ACCOUNT_TYPE_OPTIONS);

const labelOf = (field: string) => {
  const overrides: Record<string, string> = {
    employmentType: 'Employment or income type',
    incomeFrequency: 'Primary income frequency',
    financialGoals: 'Preferred financial goals',
    preferredCurrency: 'Preferred currency',
    openingBalance: 'Initial balance',
    currentBalance: 'Current balance',
  };
  return overrides[field] ?? field.replace(/[A-Z]/g, c => ` ${c}`).replace(/^./, c => c.toUpperCase());
};

export function FinancialWorkspace({ activeSection }: { activeSection?: string }) {
  const sectionId = activeSection === 'accounts' ? 'account' : activeSection === 'goals' ? 'goal' : activeSection === 'budgets' ? 'budget' : activeSection === 'transactions' ? 'transaction' : activeSection === 'savings' ? 'savings' : activeSection ?? 'profile';
  const [section, setSection] = useState(SECTIONS.find(item => item.id === sectionId) ?? SECTIONS[0]);
  const [records, setRecords] = useState<FinancialRecord[]>([]);
  const [accounts, setAccounts] = useState<FinancialRecord[]>([]);
  const [editing, setEditing] = useState<FinancialRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterAccount, setFilterAccount] = useState('');
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');
  const [suggestion, setSuggestion] = useState<ExpenseClassification | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [expenseCategory, setExpenseCategory] = useState('Other');
  const [expensePriority, setExpensePriority] = useState('other');
  const [transactionType, setTransactionType] = useState('expense');
  const [transactionCurrency, setTransactionCurrency] = useState('ETB');
  const [showImporter, setShowImporter] = useState(false);

  async function load() {
    setBusy(true);
    try { setRecords(await listFinancial(section.id)); setMessage(''); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not load records'); }
    finally { setBusy(false); }
  }

  useEffect(() => { void load(); setEditing(null); }, [section]);
  useEffect(() => { const selected = SECTIONS.find(item => item.id === sectionId); if (selected) setSection(selected); }, [sectionId]);
  useEffect(() => { void listFinancial('account').then(setAccounts).catch(() => setAccounts([])); }, [section]);
  useEffect(() => {
    setExpenseCategory(String(editing?.data.category ?? 'Other'));
    setExpensePriority(String(editing?.data.priority ?? 'other'));
    setTransactionType(String(editing?.data.type ?? 'expense'));
    setTransactionCurrency(String(editing?.data.currency ?? 'ETB'));
    setSuggestion(null);
  }, [editing, section]);

  async function requestSuggestion(form: HTMLFormElement | null) {
    if (!form || section.id !== 'transaction' || transactionType !== 'expense') return;
    const values = new FormData(form);
    const description = String(values.get('description') ?? '');
    const merchant = String(values.get('merchant') ?? '');
    if (!description && !merchant) return;
    setSuggesting(true);
    try { setSuggestion(await classifyExpense(description, merchant)); }
    catch { setSuggestion(null); }
    finally { setSuggesting(false); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    const values = new FormData(event.currentTarget);
    const data: Record<string, unknown> = {};
    for (const field of section.fields) {
      const value = values.get(field);
      if (value === null || String(value) === '') continue;
      data[field] = ['amount', 'openingBalance', 'currentBalance', 'targetAmount', 'currentAmount', 'limitAmount'].includes(field)
        ? Number(value)
        : field === 'active'
          ? value === 'true'
          : field === 'currency' || field === 'preferredCurrency'
            ? String(value).trim().toUpperCase()
            : value;
    }
    if (section.id === 'transaction' && data.type === 'expense') {
      data.category = expenseCategory || 'Other';
      data.priority = expensePriority;
      data.classificationConfirmed = true;
      const differsFromSuggestion = Boolean(suggestion && (expenseCategory !== suggestion.category || expensePriority !== suggestion.priority));
      const differsFromSaved = Boolean(editing && (expenseCategory !== editing.data.category || expensePriority !== editing.data.priority));
      data.classificationMethod = suggestion && !differsFromSuggestion ? suggestion.method : 'user_confirmed';
      data.classificationCorrected = suggestion ? differsFromSuggestion : differsFromSaved;
      if (suggestion && !data.classificationCorrected) data.classificationConfidence = suggestion.confidence;
    }
    if (section.id === 'transaction') data.source = editing?.data.source ?? 'manual';
    try { await saveFinancial(section.id, data, editing?._id); setEditing(null); setMessage('Saved successfully'); await load(); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not save'); }
    finally { setSaving(false); }
  }

  async function remove(id: string) {
    if (!window.confirm('Delete this record?')) return;
    try { await deleteFinancial(section.id, id); await load(); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not delete'); }
  }

  function renderField(field: string) {
    const required = ['name', 'fullName', 'amount', 'currency', 'preferredCurrency', 'targetAmount', 'limitAmount'].includes(field) || (section.id === 'account' && ['type', 'openingBalance'].includes(field)) || (section.id === 'transaction' && ['accountId', 'date', 'description'].includes(field)) || (field === 'destinationAccountId' && transactionType === 'transfer');
    const fallbackValue = field === 'type'
      ? section.id === 'account' ? 'cash' : 'expense'
      : field === 'frequency' || field === 'incomeFrequency'
        ? 'monthly'
        : field === 'currency' || field === 'preferredCurrency'
          ? 'ETB'
          : field === 'active'
            ? 'true'
            : '';
    const common = { name: field, required, className: 'mt-1 w-full rounded-lg border p-2.5', defaultValue: String(editing?.data[field] ?? fallbackValue) };
    if (field === 'type' && section.id === 'transaction') return <select key={field} name={field} value={transactionType} onChange={event => { setTransactionType(event.target.value); setSuggestion(null); }} className="mt-1 w-full rounded-lg border p-2.5">{['income', 'expense', 'transfer'].map(option => <option key={option} value={option}>{option[0].toUpperCase() + option.slice(1)}</option>)}</select>;
    if (field === 'type' && section.id === 'account') return <select {...common} key={field}>{ACCOUNT_TYPE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>;
    if (field === 'employmentType') return <select {...common} key={field}><option value="">Select type</option>{EMPLOYMENT_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>;
    if (field === 'frequency' || field === 'incomeFrequency') return <select {...common} key={field}>{FREQUENCY_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>;
    if (field === 'currency' && section.id === 'transaction') {
      const currencies = [...new Set(['ETB', ...accounts.map(account => String(account.data.currency ?? '')).filter(Boolean)])];
      return <select key={field} name={field} required value={transactionCurrency} onChange={event => setTransactionCurrency(event.target.value)} className="mt-1 w-full rounded-lg border p-2.5">{currencies.map(value => <option key={value}>{value}</option>)}</select>;
    }
    if (field === 'currency' || field === 'preferredCurrency') {
      const currencyList = [...new Set([...COMMON_CURRENCIES, ...accounts.map(account => String(account.data.currency ?? '')).filter(Boolean)])];
      return <><input {...common} key={field} list="pace-currency-options" maxLength={3} pattern="[A-Za-z]{3}" placeholder="ETB" /><datalist id="pace-currency-options">{currencyList.map(code => <option key={code} value={code} />)}</datalist></>;
    }
    if (field === 'category' && section.id === 'transaction') {
      const previous = records.map(record => String(record.data.category ?? '')).filter(Boolean);
      const categories = [...new Set([...EXPENSE_CATEGORIES, ...previous])];
      return <><input key={field} name={field} required value={expenseCategory} list="expense-category-suggestions" onChange={event => setExpenseCategory(event.target.value)} className="mt-1 w-full rounded-lg border p-2.5"/><datalist id="expense-category-suggestions">{categories.map(option => <option key={option} value={option}/>)}</datalist></>;
    }
    if (field === 'priority' && section.id === 'transaction') {
      return <select key={field} name={field} value={expensePriority} onChange={event => setExpensePriority(event.target.value)} className="mt-1 w-full rounded-lg border p-2.5">{['need', 'want', 'emergency', 'other'].map(option => <option key={option} value={option}>{option[0].toUpperCase() + option.slice(1)}</option>)}</select>;
    }
    if (field === 'merchant') {
      const merchants = [...new Set(records.map(record => String(record.data.merchant ?? '')).filter(Boolean))];
      return <><input {...common} key={field} list="known-merchants" onBlur={event => void requestSuggestion(event.currentTarget.form)} /><datalist id="known-merchants">{merchants.map(name => <option key={name} value={name}/>)}</datalist></>;
    }
    if (field === 'description') return <input {...common} key={field} onBlur={event => void requestSuggestion(event.currentTarget.form)} />;
    if (['priority', 'active'].includes(field)) {
      const options: Array<[string, string]> = field === 'priority'
        ? [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']]
        : [['true', 'Active'], ['false', 'Inactive']];
      return <select {...common} key={field}>{options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>;
    }
    if (field === 'accountId' || field === 'destinationAccountId') {
      return <select {...common} key={field} defaultValue={String(editing?.data[field] ?? '')} onChange={event => { if (field === 'accountId' && section.id === 'transaction') { const selected = accounts.find(account => account._id === event.target.value); if (selected?.data.currency) setTransactionCurrency(String(selected.data.currency)); } }}><option value="">Select account</option>{accounts.map(account => <option key={account._id} value={account._id}>{String(account.data.name)} · {String(account.data.currency)}</option>)}</select>;
    }
    const numeric = ['amount', 'openingBalance', 'currentBalance', 'targetAmount', 'currentAmount'].includes(field);
    const isNumeric = numeric || field === 'limitAmount';
    const date = field.toLowerCase().includes('date') || field === 'deadline';
    return <input {...common} key={field} type={date ? 'date' : isNumeric ? 'number' : 'text'} step={isNumeric ? '0.01' : undefined} min={isNumeric ? '0' : undefined} />;
  }

  function recordSummary(record: FinancialRecord): string {
    const parts: string[] = [];
    if (section.id === 'account') {
      const typeLabel = ACCOUNT_TYPE_LABELS[String(record.data.type ?? '')] ?? String(record.data.type ?? '');
      if (typeLabel) parts.push(typeLabel);
      const balance = record.data.currentBalance ?? record.data.openingBalance;
      if (balance !== undefined) parts.push(`${String(record.data.currency ?? '')} ${Number(balance).toFixed(2)}`.trim());
      if (record.data.active === false) parts.push('Inactive');
      return parts.join(' · ');
    }
    if (section.id === 'profile') {
      if (record.data.country) parts.push(String(record.data.country));
      if (record.data.preferredCurrency) parts.push(String(record.data.preferredCurrency));
      if (record.data.incomeFrequency) parts.push(`${String(record.data.incomeFrequency)} income`);
      return parts.join(' · ');
    }
    if (record.data.type) parts.push(String(record.data.type));
    const amount = record.data.amount ?? record.data.limitAmount ?? record.data.targetAmount;
    if (amount !== undefined) parts.push(`${String(record.data.currency ?? '')} ${Number(amount).toFixed(2)}`.trim());
    if (record.data.frequency) parts.push(String(record.data.frequency));
    if (record.data.date || record.data.dueDate || record.data.expectedPaymentDate) {
      parts.push(String(record.data.date ?? record.data.dueDate ?? record.data.expectedPaymentDate).slice(0, 10));
    }
    if (record.data.active === false) parts.push('Inactive');
    return parts.join(' · ');
  }

  const visibleRecords = records.filter(record => {
    if (section.id !== 'transaction') return true;
    const value = record.data;
    const text = [value.description, value.category, value.notes].map(x => String(x ?? '').toLowerCase()).join(' ');
    const date = String(value.date ?? '').slice(0, 10);
    return (!search || text.includes(search.toLowerCase())) && (!filterType || value.type === filterType) &&
      (!filterCategory || String(value.category ?? '').toLowerCase().includes(filterCategory.toLowerCase())) &&
      (!filterAccount || value.accountId === filterAccount || value.destinationAccountId === filterAccount) &&
      (!filterFrom || date >= filterFrom) && (!filterTo || date <= filterTo);
  });

  return <div className="space-y-6">
    {section.id === 'transaction' && <div className="flex justify-end"><button type="button" onClick={() => setShowImporter(value => !value)} className="rounded-lg border border-pace-border bg-white px-4 py-2 text-sm">{showImporter ? 'Close import' : 'Import expenses'}</button></div>}
    {section.id === 'transaction' && showImporter && <ExpenseImportPanel accounts={accounts} transactions={records} onImported={() => void load()} />}
    <nav className="flex flex-wrap gap-2" aria-label="Financial sections">{SECTIONS.map(item => <button key={item.id} onClick={() => setSection(item)} className={`rounded-lg px-4 py-2 ${item.id === section.id ? 'bg-pace-ink text-white' : 'bg-white text-pace-ink'}`}>{item.label}</button>)}</nav>
    <section className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)]">
      <div className="space-y-3">{message && <p role="status" className="rounded-lg bg-white p-3 text-sm">{message}</p>}{section.id === 'transaction' && <div className="grid gap-2 rounded-xl bg-white p-3 sm:grid-cols-2 xl:grid-cols-3"><input aria-label="Search transactions" placeholder="Search description or notes" value={search} onChange={e => setSearch(e.target.value)} className="rounded-lg border p-2"/><select aria-label="Filter by type" value={filterType} onChange={e => setFilterType(e.target.value)} className="rounded-lg border p-2"><option value="">All types</option><option value="income">Income</option><option value="expense">Expense</option><option value="transfer">Transfer</option></select><input aria-label="Filter by category" placeholder="Category" value={filterCategory} onChange={e => setFilterCategory(e.target.value)} className="rounded-lg border p-2"/><select aria-label="Filter by account" value={filterAccount} onChange={e => setFilterAccount(e.target.value)} className="rounded-lg border p-2"><option value="">All accounts</option>{accounts.map(account => <option key={account._id} value={account._id}>{String(account.data.name)}</option>)}</select><input aria-label="From date" type="date" value={filterFrom} onChange={e => setFilterFrom(e.target.value)} className="rounded-lg border p-2"/><input aria-label="To date" type="date" value={filterTo} onChange={e => setFilterTo(e.target.value)} className="rounded-lg border p-2"/></div>}{busy ? <p>Loading…</p> : visibleRecords.length === 0 ? <p className="rounded-xl bg-white p-6">No matching {section.label.toLowerCase()}.</p> : visibleRecords.map(record => <article key={record._id} className="flex items-center justify-between gap-3 rounded-xl bg-white p-4"><div><strong>{String(record.data.name ?? record.data.description ?? record.data.fullName ?? record.data.location ?? section.label)}</strong><p className="text-sm text-slate-500">{recordSummary(record)}</p></div><div className="flex gap-2"><button onClick={() => setEditing(record)} className="text-sm text-blue-700">Edit</button><button onClick={() => void remove(record._id)} className="text-sm text-red-700">Delete</button></div></article>)}</div>
      <form key={`${section.id}-${editing?._id ?? 'new'}`} onSubmit={submit} className="space-y-3 rounded-xl bg-white p-5"><h2 className="font-semibold">{editing ? 'Edit' : 'Add'} {section.id === 'transaction' ? 'transaction' : section.label}</h2>{section.id === 'account' && <p className="rounded-lg bg-slate-50 p-2.5 text-xs text-pace-muted">Never enter bank passwords, PINs, or banking login credentials. Pace AI only tracks account names and balances.</p>}{section.fields.filter(field => !(section.id === 'transaction' && transactionType !== 'expense' && ['category', 'priority'].includes(field)) && !(section.id === 'transaction' && field === 'destinationAccountId' && transactionType !== 'transfer')).map(field => <label key={field} className="block text-sm">{labelOf(field)}{renderField(field)}</label>)}{section.id === 'transaction' && suggestion && transactionType === 'expense' && <div className="rounded-lg bg-slate-50 p-3 text-sm"><p>Suggested: {suggestion.category} · {suggestion.priority} ({Math.round(suggestion.confidence * 100)}% confidence)</p><p className="mt-1 text-xs text-pace-muted">{suggestion.explanation}{suggestion.needsConfirmation ? ' Please review before saving.' : ''}</p><button type="button" onClick={() => { setExpenseCategory(suggestion.category); setExpensePriority(suggestion.priority); }} className="mt-2 text-sm font-medium text-emerald-800">Use suggestion</button></div>}{suggesting && <p className="text-xs text-pace-muted">Checking your expense classifications…</p>}<button disabled={saving} className="w-full rounded-lg bg-pace-accent p-3 font-medium text-white disabled:opacity-60">{saving ? 'Saving…' : 'Save'}</button>{editing && <button type="button" onClick={() => setEditing(null)} className="w-full text-sm">Cancel edit</button>}</form>
    </section>
  </div>;
}
