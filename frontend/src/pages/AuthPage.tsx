import { useState } from 'react';
import { signIn, signUp, type SessionUser } from '../services/api';

export function AuthPage({ onAuthenticated }: { onAuthenticated: (user: SessionUser) => void }) {
  const [register, setRegister] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return; setError(''); setBusy(true);
    const values = new FormData(event.currentTarget);
    try {
      const result = register
        ? await signUp(String(values.get('name')), String(values.get('email')), String(values.get('password')), String(values.get('confirm')))
        : await signIn(String(values.get('email')), String(values.get('password')));
      onAuthenticated(result.user);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to authenticate'); }
    finally { setBusy(false); }
  }
  return <main className="grid min-h-screen place-items-center bg-pace-canvas p-4"><form onSubmit={submit} className="w-full max-w-md space-y-4 rounded-2xl bg-white p-8 shadow-sm">
    <h1 className="text-2xl font-semibold text-pace-ink">{register ? 'Create your Pace AI account' : 'Sign in to Pace AI'}</h1>
    {register && <label className="block text-sm">Full name<input name="name" required minLength={2} maxLength={100} className="mt-1 w-full rounded-lg border p-3" /></label>}
    <label className="block text-sm">Email<input name="email" type="email" required maxLength={255} className="mt-1 w-full rounded-lg border p-3" /></label>
    <label className="block text-sm">Password<input name="password" type="password" required minLength={8} maxLength={72} className="mt-1 w-full rounded-lg border p-3" /></label>
    {register && <label className="block text-sm">Confirm password<input name="confirm" type="password" required className="mt-1 w-full rounded-lg border p-3" /></label>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <button disabled={busy} className="w-full rounded-lg bg-pace-ink p-3 font-medium text-white disabled:opacity-50">{busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}</button>
    <button type="button" onClick={() => { setRegister(!register); setError(''); }} className="w-full text-sm text-pace-accent">{register ? 'Already have an account? Sign in' : 'New to Pace AI? Create an account'}</button>
  </form></main>;
}
