import { useEffect, useState } from 'react';
import { deleteFinancial, listFinancial, saveFinancial, type FinancialRecord } from '../services/api';

const SECTIONS = [
  { id: 'profile', label: 'Profile', fields: ['fullName', 'preferredCurrency', 'country', 'planningPreferences'] },
  { id: 'income', label: 'Income sources', fields: ['name', 'amount', 'currency', 'frequency', 'expectedPaymentDate', 'startDate', 'endDate', 'active'] },
  { id: 'account', label: 'Accounts', fields: ['name', 'type', 'currency', 'openingBalance', 'currentBalance', 'description', 'active'] },
  { id: 'savings', label: 'Current savings', fields: ['location', 'amount', 'currency', 'lastUpdated', 'notes'] },
  { id: 'obligation', label: 'Obligations', fields: ['name', 'amount', 'currency', 'frequency', 'dueDate', 'startDate', 'endDate', 'category', 'active'] },
];

export function FinancialWorkspace({ activeSection }: { activeSection?: string }) {
  const [section, setSection] = useState(SECTIONS.find(item => item.id === activeSection) ?? SECTIONS[0]); const [records, setRecords] = useState<FinancialRecord[]>([]);
  const [editing, setEditing] = useState<FinancialRecord | null>(null); const [busy, setBusy] = useState(false); const [message, setMessage] = useState('');
  async function load() { setBusy(true); try { setRecords(await listFinancial(section.id)); setMessage(''); } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not load records'); } finally { setBusy(false); } }
  useEffect(() => { void load(); setEditing(null); }, [section]);
  useEffect(() => { const selected = SECTIONS.find(item => item.id === activeSection); if (selected) setSection(selected); }, [activeSection]);
  async function submit(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); const values = new FormData(event.currentTarget); const data: Record<string, unknown> = {}; for (const field of section.fields) { const value = values.get(field); if (value !== null && String(value) !== '') data[field] = ['amount', 'openingBalance', 'currentBalance'].includes(field) ? Number(value) : value; }
    try { await saveFinancial(section.id, data, editing?._id); setEditing(null); setMessage('Saved successfully'); await load(); } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not save'); }
  }
  async function remove(id: string) { if (!window.confirm('Delete this record?')) return; try { await deleteFinancial(section.id, id); await load(); } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not delete'); } }
  return <div className="space-y-6"><nav className="flex flex-wrap gap-2">{SECTIONS.map(item => <button key={item.id} onClick={() => setSection(item)} className={`rounded-lg px-4 py-2 ${item.id === section.id ? 'bg-pace-ink text-white' : 'bg-white text-pace-ink'}`}>{item.label}</button>)}</nav>
    <section className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)]"><div className="space-y-3">{message && <p role="status" className="rounded-lg bg-white p-3 text-sm">{message}</p>}{busy ? <p>Loading…</p> : records.length === 0 ? <p className="rounded-xl bg-white p-6">No {section.label.toLowerCase()} yet.</p> : records.map(record => <article key={record._id} className="flex items-center justify-between gap-3 rounded-xl bg-white p-4"><div><strong>{String(record.data.name ?? record.data.fullName ?? record.data.location ?? section.label)}</strong><p className="text-sm text-slate-500">{String(record.data.amount ?? record.data.preferredCurrency ?? record.data.country ?? '')} {String(record.data.currency ?? '')}</p></div><div className="flex gap-2"><button onClick={() => setEditing(record)} className="text-sm text-blue-700">Edit</button><button onClick={() => void remove(record._id)} className="text-sm text-red-700">Delete</button></div></article>)}</div>
    <form onSubmit={submit} className="space-y-3 rounded-xl bg-white p-5"><h2 className="font-semibold">{editing ? 'Edit' : 'Add'} {section.label}</h2>{section.fields.map(field => <label key={field} className="block text-sm capitalize">{field.replace(/[A-Z]/g, c => ` ${c}`)}<input name={field} defaultValue={String(editing?.data[field] ?? '')} required={['name', 'fullName', 'amount', 'currency'].includes(field)} type={field.toLowerCase().includes('date') ? 'date' : ['amount', 'balance'].some(v => field.toLowerCase().includes(v)) ? 'number' : 'text'} min={field.toLowerCase().includes('amount') || field.toLowerCase().includes('balance') ? '0' : undefined} className="mt-1 w-full rounded-lg border p-2.5" /></label>)}<button className="w-full rounded-lg bg-pace-accent p-3 font-medium text-white">Save</button>{editing && <button type="button" onClick={() => setEditing(null)} className="w-full text-sm">Cancel edit</button>}</form></section></div>;
}
