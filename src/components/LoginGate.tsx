import React, { useState } from 'react';
import { Layers, Loader2, Lock, ShieldCheck } from 'lucide-react';

interface LoginGateProps {
  totpRequired?: boolean;
  onSuccess: () => void;
}

export const LoginGate: React.FC<LoginGateProps> = ({
  totpRequired = false,
  onSuccess,
}) => {
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim() || loading) return;
    if (totpRequired && totpCode.replace(/\s+/g, '').length !== 6) {
      setError('Enter the 6-digit code from Google Authenticator.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password,
          totpCode: totpRequired ? totpCode.replace(/\s+/g, '') : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Sign-in failed.');
        return;
      }
      if (data.token) {
        try {
          localStorage.setItem('studyhub_app_token', data.token);
        } catch {
          // ignore
        }
      }
      onSuccess();
    } catch {
      setError('Could not reach StudyHub server.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-screen w-screen flex items-center justify-center bg-surface p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-2xl border border-surface-border bg-surface-raised p-7 shadow-2xl space-y-5"
      >
        <div className="flex flex-col items-center text-center gap-2">
          <div className="w-12 h-12 rounded-2xl bg-white flex items-center justify-center shadow-lg">
            <Layers className="w-8 h-8 text-black" strokeWidth={2.1} />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-100 leading-tight">StudyHub</h1>
            <p className="text-[11px] text-neutral-400 tracking-tight mt-0.5">
              your single source of truth
            </p>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            {totpRequired
              ? 'Enter your password and 6-digit Google Authenticator code.'
              : 'Enter your password to unlock your study workspace.'}
          </p>
        </div>

        <div className="space-y-3">
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              autoFocus
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              className="w-full rounded-lg bg-surface border border-surface-border pl-9 pr-3 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>

          {totpRequired && (
            <div className="relative">
              <ShieldCheck className="w-4 h-4 text-emerald-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="6-digit Authenticator code"
                className="w-full rounded-lg bg-surface border border-surface-border pl-9 pr-3 py-2.5 text-sm font-mono tracking-widest text-slate-100 placeholder-slate-500 placeholder:tracking-normal placeholder:font-sans focus:outline-none focus:border-emerald-500"
              />
            </div>
          )}

          {error && <p className="text-xs text-rose-400">{error}</p>}
        </div>

        <button
          type="submit"
          disabled={
            loading ||
            !password.trim() ||
            (totpRequired && totpCode.replace(/\s+/g, '').length !== 6)
          }
          className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-medium bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-white transition"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          Unlock StudyHub
        </button>
      </form>
    </div>
  );
};
