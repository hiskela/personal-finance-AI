import { useEffect, useState, type FormEvent } from 'react';
import { deleteFinancial, listFinancial, saveFinancial, type FinancialRecord } from '../services/api';

const SECTIONS = [
  { id: 'profile', label: 'Profile', fields: ['fullName', 'preferredCurrency', 'country', 'planningPreferences'] },
  { id: 'income', label: 'Income sources', fields: ['name', 'amount', 'currency', 'frequency', 'expectedPaymentDate', 'startDate', 'endDate', 'active'] },
  { id: 'account', label: 'Accounts', fields: ['name', 'type', 'currency', 'openingBalance', 'currentBalance', 'description', 'active'] },
  { id: 'savings', label: 'Current savings', fields: ['location', 'amount', 'currency', 'lastUpdated', 'notes'] },
  { id: 'obligation', label: 'Obligations', fields: ['name', 'amount', 'currency', 'frequency', 'dueDate', 'startDate', 'endDate', 'category', 'active'] },
  { id: 'transaction', label: 'Transactions', fields: ['type', 'amount', 'currency', 'category', 'accountId', 'destinationAccountId', 'date', 'description', 'notes'] },
  { id: 'goal', label: 'Savings goals', fields: ['name', 'targetAmount', 'currentAmount', 'currency', 'deadline', 'priority', 'description'] },
];

const labelOf = (field: string) => field.replace(/[A-Z]/g, c => ` ${c}`).replace(/^./, c => c.toUpperCase());

export function FinancialWorkspace({ activeSection }: { activeSection?: string }) {
  const sectionId = activeSection === 'accounts' ? 'account' : activeSection === 'goals' ? 'goal' : activeSection === 'transactions' ? 'transaction' : activeSection === 'savings' ? 'savings' : activeSection ?? 'profile';
  const [section, setSection] = useState(SECTIONS.find(item => item.id === sectionId) ?? SECTIONS[0]);
  const [records, setRecords] = useState<FinancialRecord[]>([]);
  const [accounts, setAccounts] = useState<FinancialRecord[]>([]);
  const [editing, setEditing] = useState<FinancialRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function load() {
    setBusy(true);
    try { setRecords(await listFinancial(section.id)); setMessage(''); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not load records'); }
    finally { setBusy(false); }
  }

  useEffect(() => { void load(); setEditing(null); }, [section]);
  useEffect(() => { const selected = SECTIONS.find(item => item.id === sectionId); if (selected) setSection(selected); }, [sectionId]);
  useEffect(() => { void listFinancial('account').then(setAccounts).catch(() => setAccounts([])); }, [section]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const data: Record<string, unknown> = {};
    for (const field of section.fields) {
      const value = values.get(field);
      if (value === null || String(value) === '') continue;
      data[field] = ['amount', 'openingBalance', 'currentBalance', 'targetAmount', 'currentAmount'].includes(field)
        ? Number(value) : field === 'active' ? value === 'true' : value;
    }
    try { await saveFinancial(section.id, data, editing?._id); setEditing(null); setMessage('Saved successfully'); await load(); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not save'); }
  }

  async function remove(id: string) {
    if (!window.confirm('Delete this record?')) return;
    try { await deleteFinancial(section.id, id); await load(); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not delete'); }
  }

  function renderField(field: string) {
    const common = { name: field, required: ['type', 'accountId'].includes(field), className: 'mt-1 w-full rounded-lg border p-2.5', defaultValue: String(editing?.data[field] ?? (field === 'type' ? 'expense' : field === 'frequency' ? 'monthly' : field === 'currency' ? 'ETB' : '')) };
    if (['type', 'frequency', 'priority', 'active'].includes(field)) {
      const options = field === 'type' ? ['income', 'expense', 'transfer'] : field === 'frequency' ? ['monthly', 'weekly', 'daily', 'irregular', 'one-time'] : field === 'priority' ? ['low', 'medium', 'high'] : ['true', 'false'];
      return <select {...common} key={field}>{options.map(option => <option key={option} value={option}>{option}</option>)}</select>;
    }
    if (field === 'accountId' || field === 'destinationAccountId') {
      return <select {...common} key={field} defaultValue={String(editing?.data[field] ?? '')}><option value="">Select account</option>{accounts.map(account => <option key={account._id} value={account._id}>{String(account.data.name)} · {String(account.data.currency)}</option>)}</select>;
    }
    const numeric = ['amount', 'openingBalance', 'currentBalance', 'targetAmount', 'currentAmount'].includes(field);
    const date = field.toLowerCase().includes('date') || field === 'deadline';
    return <input {...common} key={field} type={date ? 'date' : numeric ? 'number' : 'text'} step={numeric ? '0.01' : undefined} min={numeric ? '0' : undefined} />;
  }

  return <div className="space-y-6">
    <nav className="flex flex-wrap gap-2" aria-label="Financial sections">{SECTIONS.map(item => <button key={item.id} onClick={() => setSection(item)} className={`rounded-lg px-4 py-2 ${item.id === section.id ? 'bg-pace-ink text-white' : 'bg-white text-pace-ink'}`}>{item.label}</button>)}</nav>
    <section className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)]">
      <div className="space-y-3">{message && <p role="status" className="rounded-lg bg-white p-3 text-sm">{message}</p>}{busy ? <p>Loading…</p> : records.length === 0 ? <p className="rounded-xl bg-white p-6">No {section.label.toLowerCase()} yet.</p> : records.map(record => <article key={record._id} className="flex items-center justify-between gap-3 rounded-xl bg-white p-4"><div><strong>{String(record.data.name ?? record.data.description ?? record.data.fullName ?? record.data.location ?? section.label)}</strong><p className="text-sm text-slate-500">{String(record.data.type ?? '')} {String(record.data.amount ?? record.data.preferredCurrency ?? record.data.country ?? '')} {String(record.data.currency ?? '')}</p></div><div className="flex gap-2"><button onClick={() => setEditing(record)} className="text-sm text-blue-700">Edit</button><button onClick={() => void remove(record._id)} className="text-sm text-red-700">Delete</button></div></article>)}</div>
      <form onSubmit={submit} className="space-y-3 rounded-xl bg-white p-5"><h2 className="font-semibold">{editing ? 'Edit' : 'Add'} {section.label}</h2>{section.fields.map(field => <label key={field} className="block text-sm">{labelOf(field)}{renderField(field)}</label>)}<button className="w-full rounded-lg bg-pace-accent p-3 font-medium text-white">Save</button>{editing && <button type="button" onClick={() => setEditing(null)} className="w-full text-sm">Cancel edit</button>}</form>
    </section>
  </div>;
}
