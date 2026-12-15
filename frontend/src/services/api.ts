import type { AiServiceHealth, BackendSystemHealth } from '../types/health';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') || '/api/v1';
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
