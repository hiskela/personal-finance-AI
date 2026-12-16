import { useMemo, useState } from 'react';
import { importExpenses, type ExpenseImportResult, type FinancialRecord } from '../services/api';
import { normalizeImportDate, parseCsv, parseXlsx, type ParsedSheet } from '../utils/expenseImport';

type Field = 'amount' | 'date' | 'description' | 'merchant' | 'category' | 'currency';
const FIELDS: Array<{ key: Field; label: string; aliases: string[] }> = [
  { key: 'amount', label: 'Amount', aliases: ['amount', 'total', 'value', 'debit'] },
  { key: 'date', label: 'Date', aliases: ['date', 'transaction date', 'posted date'] },
  { key: 'description', label: 'Description', aliases: ['description', 'memo', 'details', 'narration'] },
  { key: 'merchant', label: 'Merchant', aliases: ['merchant', 'payee', 'vendor', 'recipient'] },
  { key: 'category', label: 'Category', aliases: ['category', 'type'] },
  { key: 'currency', label: 'Currency', aliases: ['currency', 'ccy'] },
];

function cents(value: unknown) { return Math.round(Number(value) * 100); }
function fingerprint(accountId: string, date: string, amount: number, currency: string, description: string, merchant: string) {
  return [accountId, date, cents(amount), currency.toUpperCase(), (merchant || description).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()].join('|');
}

export function ExpenseImportPanel({ accounts, transactions, onImported }: { accounts: FinancialRecord[]; transactions: FinancialRecord[]; onImported: () => void }) {
  const [sheet, setSheet] = useState<ParsedSheet | null>(null);
  const [fileName, setFileName] = useState('');
  const [mapping, setMapping] = useState<Partial<Record<Field, string>>>({});
  const [accountId, setAccountId] = useState('');
  const [excluded, setExcluded] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ExpenseImportResult | null>(null);
  const [error, setError] = useState('');

  const parsed = useMemo(() => {
    if (!sheet || !accountId) return [];
    const account = accounts.find(item => item._id === accountId);
    return sheet.rows.slice(0, 500).map((cells, index) => {
      const read = (field: Field) => { const column = mapping[field]; const position = column ? sheet.headers.indexOf(column) : -1; return position >= 0 ? (cells[position] ?? '').trim() : ''; };
      const rawAmount = read('amount').replace(/[\s,]/g, '').replace(/[^\d.\-]/g, '');
      const amount = Number(rawAmount);
      const date = normalizeImportDate(read('date'));
      const description = read('description');
      const merchant = read('merchant');
      const currency = (read('currency') || String(account?.data.currency ?? '')).toUpperCase();
      let issue = '';
      if (!Number.isFinite(amount) || amount <= 0 || Math.abs(amount - Math.round(amount * 100) / 100) > 1e-8) issue = 'Amount must be positive with at most two decimal places';
      else if (!date) issue = 'Invalid or missing date';
      else if (!description && !merchant) issue = 'Map a description or merchant column';
      else if (!account) issue = 'Choose an account';
      else if (currency !== String(account.data.currency).toUpperCase()) issue = 'Currency does not match the selected account';
      const duplicateKey = date && accountId && Number.isFinite(amount) ? fingerprint(accountId, date, amount, currency, description, merchant) : '';
      const duplicate = Boolean(duplicateKey && (transactions.some(record => fingerprint(String(record.data.accountId), String(record.data.date).slice(0, 10), Number(record.data.amount), String(record.data.currency), String(record.data.description ?? ''), String(record.data.merchant ?? '')) === duplicateKey) || sheet.rows.slice(0, index).some(previous => {
        const prevRead = (field: Field) => { const column = mapping[field]; const position = column ? sheet.headers.indexOf(column) : -1; return position >= 0 ? (previous[position] ?? '').trim() : ''; };
        const prevDate = normalizeImportDate(prevRead('date'));
        const prevAmount = Number(prevRead('amount').replace(/[\s,]/g, '').replace(/[^\d.\-]/g, ''));
        return prevDate && Number.isFinite(prevAmount) && fingerprint(accountId, prevDate, prevAmount, (prevRead('currency') || currency), prevRead('description'), prevRead('merchant')) === duplicateKey;
      })));
      const row: Record<string, unknown> = { importRowNumber: index + 2, amount, date, description: description || merchant, merchant, currency, accountId, category: read('category') || 'Other', priority: 'other', classificationConfirmed: false };
      return { index, row, issue, duplicate };
    });
  }, [sheet, mapping, accountId, accounts, transactions]);

  async function readFile(file?: File) {
    setError(''); setResult(null); setSheet(null); setExcluded(new Set());
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { setError('Choose a file under 10 MB.'); return; }
    try {
      const parsedSheet = file.name.toLowerCase().endsWith('.csv') ? parseCsv(await file.text()) : file.name.toLowerCase().endsWith('.xlsx') ? await parseXlsx(file) : null;
      if (!parsedSheet) throw new Error('Choose a CSV or .xlsx workbook. Legacy .xls files are not supported.');
      if (!parsedSheet.headers.length) throw new Error('The file has no header row.');
      setSheet(parsedSheet); setFileName(file.name);
      const next: Partial<Record<Field, string>> = {};
      for (const field of FIELDS) {
        const found = parsedSheet.headers.find(header => field.aliases.includes(header.toLowerCase().trim()));
        if (found) next[field.key] = found;
      }
      setMapping(next);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to read this file'); }
  }

  async function submitImport() {
    if (!sheet || !accountId) return;
    const rows = parsed.filter(item => !item.issue && !item.duplicate && !excluded.has(item.index)).map(item => item.row);
    if (!rows.length) { setError('There are no valid, included rows to import.'); return; }
    setBusy(true); setError('');
    try {
      const response = await importExpenses(rows, crypto.randomUUID());
      const previewSkipped = parsed.filter(item => item.duplicate || excluded.has(item.index)).length;
      const previewErrors = parsed.filter(item => item.issue).map(item => ({ row: item.index + 2, message: item.issue }));
      setResult({ ...response, skipped: response.skipped + previewSkipped, failed: response.failed + previewErrors.length, errors: [...previewErrors, ...response.errors] });
      onImported();
    } catch (e) { setError(e instanceof Error ? e.message : 'Import failed'); }
    finally { setBusy(false); }
  }

  return <section className="space-y-4 rounded-xl border border-pace-border bg-white p-5">
    <div><h2 className="font-semibold">Import expenses from CSV or Excel</h2><p className="mt-1 text-xs text-pace-muted">CSV and .xlsx files, up to 10 MB and 500 rows per import. Rows are previewed before saving.</p></div>
    <label className="block text-sm">File<input type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={event => void readFile(event.target.files?.[0])} className="mt-1 block w-full text-sm"/></label>
    {sheet && <>
      <p className="text-sm">{fileName} · {sheet.rows.length} rows found</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{FIELDS.map(field => <label key={field.key} className="text-xs">Map {field.label}<select value={mapping[field.key] ?? ''} onChange={event => setMapping(current => ({ ...current, [field.key]: event.target.value || undefined }))} className="mt-1 w-full rounded border p-2"><option value="">Not mapped</option>{sheet.headers.map(header => <option key={header} value={header}>{header}</option>)}</select></label>)}<label className="text-xs">Account<select value={accountId} onChange={event => setAccountId(event.target.value)} className="mt-1 w-full rounded border p-2"><option value="">Select account</option>{accounts.map(account => <option key={account._id} value={account._id}>{String(account.data.name)} · {String(account.data.currency)}</option>)}</select></label></div>
      {parsed.length > 0 && <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr className="border-b"><th className="p-2">Row</th><th className="p-2">Date</th><th className="p-2">Merchant / description</th><th className="p-2">Amount</th><th className="p-2">Status / include</th></tr></thead><tbody>{parsed.slice(0, 25).map(item => <tr key={item.index} className="border-b"><td className="p-2">{item.index + 2}</td><td className="p-2">{String(item.row.date ?? '')}</td><td className="p-2">{String(item.row.merchant || item.row.description || '')}</td><td className="p-2">{String(item.row.amount ?? '')} {String(item.row.currency ?? '')}</td><td className="p-2">{item.issue ? <span className="text-rose-700">{item.issue}</span> : item.duplicate ? <span className="text-amber-700">Possible duplicate (will skip)</span> : <label><input type="checkbox" checked={!excluded.has(item.index)} onChange={event => setExcluded(current => { const next = new Set(current); if (event.target.checked) next.delete(item.index); else next.add(item.index); return next; })}/> Include</label>}</td></tr>)}</tbody></table>{parsed.length > 25 && <p className="p-2 text-xs text-pace-muted">Showing first 25 rows; valid rows through row 500 will be imported.</p>}</div>}
      <button type="button" disabled={busy || !accountId || parsed.every(item => item.issue || item.duplicate || excluded.has(item.index))} onClick={() => void submitImport()} className="rounded-lg bg-pace-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{busy ? 'Importing…' : 'Import valid rows'}</button>
    </>}
    {result && <div role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Imported {result.imported}; skipped {result.skipped}; failed {result.failed}.{result.errors.length > 0 && <ul className="mt-2 list-inside list-disc">{result.errors.slice(0, 10).map(error => <li key={error.row}>Row {error.row}: {error.message}</li>)}</ul>}</div>}
    {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
  </section>;
}
