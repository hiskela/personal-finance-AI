import { useState, type FormEvent } from 'react';
import { Activity, AlertCircle, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { signIn, signUp, type SessionUser } from '../services/api';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_STRENGTH = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/;

export function AuthPage({ onAuthenticated }: { onAuthenticated: (user: SessionUser) => void }) {
  const [register, setRegister] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function validate(values: FormData): string | null {
    const email = String(values.get('email') ?? '').trim();
    const password = String(values.get('password') ?? '');

    if (register) {
      const fullName = String(values.get('name') ?? '').trim();
      const confirm = String(values.get('confirm') ?? '');
      if (fullName.length < 2 || fullName.length > 100) {
        return 'Full name must be between 2 and 100 characters.';
      }
      if (!EMAIL_PATTERN.test(email)) {
        return 'Please enter a valid email address.';
      }
      if (password.length < 8 || password.length > 72) {
        return 'Password must be between 8 and 72 characters.';
      }
      if (!PASSWORD_STRENGTH.test(password)) {
        return 'Password must include at least one uppercase letter, one lowercase letter, and one number.';
      }
      if (password !== confirm) {
        return 'Passwords do not match.';
      }
      return null;
    }

    if (!EMAIL_PATTERN.test(email)) {
      return 'Please enter a valid email address.';
    }
    if (!password) {
      return 'Password is required.';
    }
    return null;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError('');

    const values = new FormData(event.currentTarget);
    const validationError = validate(values);
    if (validationError) {
      setError(validationError);
      return;
    }

    setBusy(true);
    try {
      const email = String(values.get('email') ?? '').trim();
      const password = String(values.get('password') ?? '');
      const result = register
        ? await signUp(
            String(values.get('name') ?? '').trim(),
            email,
            password,
            String(values.get('confirm') ?? ''),
          )
        : await signIn(email, password);
      onAuthenticated(result.user);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to authenticate');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-pace-canvas px-4 py-10">
      <div className="w-full max-w-md space-y-5">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-pace-accent text-white shadow-sm">
            <Activity className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="mt-3 text-lg font-semibold tracking-tight text-pace-ink">Pace AI</p>
          <p className="text-xs text-pace-muted">Personal Financial Control &amp; Forecasting</p>
        </div>

        <form
          onSubmit={submit}
          noValidate
          className="space-y-4 rounded-2xl border border-pace-border bg-pace-surface p-7 shadow-sm sm:p-8"
        >
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-pace-ink">
              {register ? 'Create your Pace AI account' : 'Sign in to Pace AI'}
            </h1>
            <p className="mt-1 text-xs text-pace-muted">
              {register
                ? 'Set up your private financial workspace in seconds.'
                : 'Access your accounts, budgets, and spending insights.'}
            </p>
          </div>

          {register && (
            <label className="block text-sm font-medium text-pace-slate">
              Full name
              <input
                name="name"
                autoComplete="name"
                required
                minLength={2}
                maxLength={100}
                placeholder="Abebe Bikila"
                className="mt-1 w-full rounded-lg border border-pace-border bg-white px-3.5 py-2.5 text-sm text-pace-ink outline-none transition focus:border-pace-accent focus:ring-2 focus:ring-pace-accent/20"
              />
            </label>
          )}

          <label className="block text-sm font-medium text-pace-slate">
            Email address
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={255}
              placeholder="you@example.com"
              className="mt-1 w-full rounded-lg border border-pace-border bg-white px-3.5 py-2.5 text-sm text-pace-ink outline-none transition focus:border-pace-accent focus:ring-2 focus:ring-pace-accent/20"
            />
          </label>

          <label className="block text-sm font-medium text-pace-slate">
            Password
            <div className="relative mt-1">
              <input
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={register ? 'new-password' : 'current-password'}
                required
                minLength={register ? 8 : 1}
                maxLength={72}
                placeholder={register ? 'At least 8 characters' : 'Enter your password'}
                className="w-full rounded-lg border border-pace-border bg-white py-2.5 pl-3.5 pr-10 text-sm text-pace-ink outline-none transition focus:border-pace-accent focus:ring-2 focus:ring-pace-accent/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword(current => !current)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-pace-muted hover:text-pace-ink"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {register && (
              <span className="mt-1 block text-xs font-normal text-pace-muted">
                Use 8–72 characters with an uppercase letter, lowercase letter, and number.
              </span>
            )}
          </label>

          {register && (
            <label className="block text-sm font-medium text-pace-slate">
              Confirm password
              <input
                name="confirm"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                maxLength={72}
                placeholder="Re-enter your password"
                className="mt-1 w-full rounded-lg border border-pace-border bg-white px-3.5 py-2.5 text-sm text-pace-ink outline-none transition focus:border-pace-accent focus:ring-2 focus:ring-pace-accent/20"
              />
            </label>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-pace-ink px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            {busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}
          </button>

          <button
            type="button"
            onClick={() => {
              setRegister(current => !current);
              setError('');
            }}
            className="w-full text-center text-sm font-medium text-pace-accent hover:underline"
          >
            {register
              ? 'Already have an account? Sign in'
              : 'New to Pace AI? Create an account'}
          </button>
        </form>

        <p className="flex items-center justify-center gap-1.5 text-xs text-pace-muted">
          <ShieldCheck className="h-3.5 w-3.5 text-pace-accent" aria-hidden="true" />
          Protected with HTTP-only session cookies and CSRF checks.
        </p>
      </div>
    </main>
  );
}
