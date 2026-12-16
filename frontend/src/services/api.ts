import type { AiServiceHealth, BackendSystemHealth } from '../types/health';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') || '/api/v1';

function isNetworkError(error: unknown): boolean {
  return error instanceof TypeError;
}

function networkMessage(): string {
  return 'Cannot reach the Pace AI API. Make sure the backend is running on port 4000, then retry.';
}

export interface SessionUser { id: string; fullName: string; email: string }

function readCookie(name: string): string | undefined {
  return document.cookie.split('; ').find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
}

async function authRequest<T>(path: string, body?: unknown): Promise<T> {
  const csrf = readCookie('pace_ai_csrf_token');
  let response: Response;
  try { response = await fetch(`${API_BASE_URL}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'include',
    headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(csrf ? { 'X-CSRF-Token': decodeURIComponent(csrf) } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }); } catch (error) { if (isNetworkError(error)) throw new Error(networkMessage()); throw error; }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message ?? `Request failed (${response.status})`);
  return data as T;
}

export const getSession = () => authRequest<{ user: SessionUser }>('/auth/me');
export const signIn = (email: string, password: string) => authRequest<{ user: SessionUser }>('/auth/login', { email, password });
export const signUp = (fullName: string, email: string, password: string, confirmPassword: string) => authRequest<{ user: SessionUser }>('/auth/register', { fullName, email, password, confirmPassword });
export const signOut = () => authRequest<{ message: string }>('/auth/logout', {});
export interface FinancialRecord { _id: string; kind: string; data: Record<string, unknown> }
export interface ExpenseClassification { category: string; priority: 'need' | 'want' | 'emergency' | 'other'; confidence: number; method: 'rules' | 'previous_user_confirmed'; needsConfirmation: boolean; explanation: string }
export async function classifyExpense(description: string, merchant?: string): Promise<ExpenseClassification> {
  const csrf = readCookie('pace_ai_csrf_token');
  const response = await fetch(`${API_BASE_URL}/financial/transactions/classify`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', ...(csrf ? { 'X-CSRF-Token': decodeURIComponent(csrf) } : {}) }, body: JSON.stringify({ description, merchant }) });
  const value = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(value.message ?? 'Could not classify expense');
  return value as ExpenseClassification;
}
export interface ExpenseImportResult { imported: number; skipped: number; failed: number; errors: Array<{ row: number; message: string }> }
export async function importExpenses(rows: Record<string, unknown>[], importBatchReference: string): Promise<ExpenseImportResult> {
  const csrf = readCookie('pace_ai_csrf_token');
  const response = await fetch(`${API_BASE_URL}/financial/transactions/import`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', ...(csrf ? { 'X-CSRF-Token': decodeURIComponent(csrf) } : {}) }, body: JSON.stringify({ rows, importBatchReference }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.message ?? 'Could not import expenses');
  return result as ExpenseImportResult;
}
export async function listFinancial(kind: string): Promise<FinancialRecord[]> {
  let response: Response; try { response = await fetch(`${API_BASE_URL}/financial/${kind}`, { credentials: 'include', headers: { Accept: 'application/json' } }); } catch (error) { if (isNetworkError(error)) throw new Error(networkMessage()); throw error; }
  if (!response.ok) throw new Error(`Unable to load ${kind}`); return response.json() as Promise<FinancialRecord[]>;
}
export async function saveFinancial(kind: string, data: Record<string, unknown>, id?: string): Promise<FinancialRecord> {
  const csrf = readCookie('pace_ai_csrf_token');
  let response: Response; try { response = await fetch(`${API_BASE_URL}/financial/${kind}${id ? `/${id}` : ''}`, { method: id ? 'PATCH' : 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', ...(csrf ? { 'X-CSRF-Token': decodeURIComponent(csrf) } : {}) }, body: JSON.stringify({ data }) }); } catch (error) { if (isNetworkError(error)) throw new Error(networkMessage()); throw error; }
  const value = await response.json().catch(() => ({})); if (!response.ok) throw new Error(value.message ?? 'Unable to save record'); return value as FinancialRecord;
}
export async function deleteFinancial(kind: string, id: string): Promise<void> {
  const csrf = readCookie('pace_ai_csrf_token');
  let response: Response; try { response = await fetch(`${API_BASE_URL}/financial/${kind}/${id}`, { method: 'DELETE', credentials: 'include', headers: csrf ? { 'X-CSRF-Token': decodeURIComponent(csrf) } : {} }); } catch (error) { if (isNetworkError(error)) throw new Error(networkMessage()); throw error; }
  if (!response.ok) throw new Error('Unable to delete record');
}
const AI_BASE_URL =
  import.meta.env.VITE_AI_BASE_URL?.replace(/\/$/, '') || '/ai';

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`Request failed (${response.status} ${response.statusText})`);
  }

  return (await response.json()) as T;
}

export function fetchSystemHealth(): Promise<BackendSystemHealth> {
  return fetchJson<BackendSystemHealth>(`${API_BASE_URL}/health/system`);
}

export function fetchAiHealth(): Promise<AiServiceHealth> {
  return fetchJson<AiServiceHealth>(`${AI_BASE_URL}/health`);
}
