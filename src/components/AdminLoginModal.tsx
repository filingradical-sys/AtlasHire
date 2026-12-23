import { useEffect, useState } from 'react';
import {
  AlertCircle,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';

export interface AdminSession {
  token: string;
  label: string;
  method: 'pin' | 'firebase';
}

interface AdminLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (session: AdminSession) => void;
}

export function AdminLoginModal({
  isOpen,
  onClose,
  onSuccess,
}: AdminLoginModalProps) {
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [envConfigured, setEnvConfigured] = useState(false);
  const [pinClaimed, setPinClaimed] = useState(true);
  const [mode, setMode] = useState<'login' | 'setup'>('login');

  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setPin('');
    setConfirmPin('');

    let cancelled = false;
    const checkStatus = async () => {
      setLoadingStatus(true);
      try {
        const res = await fetch('/api/auth/status');
        if (res.ok) {
          const data = (await res.json()) as {
            envConfigured?: boolean;
            pinClaimed?: boolean;
          };
          if (!cancelled) {
            const isEnv = Boolean(data.envConfigured);
            const isClaimed = Boolean(data.pinClaimed);
            setEnvConfigured(isEnv);
            setPinClaimed(isClaimed);
            setMode(!isEnv && !isClaimed ? 'setup' : 'login');
          }
        }
      } catch {
        // Default safely to login mode
      } finally {
        if (!cancelled) setLoadingStatus(false);
      }
    };

    void checkStatus();
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const trimmed = pin.trim();
    if (!trimmed) {
      setErrorMsg('Please enter your Recruiter PIN.');
      return;
    }

    if (mode === 'setup') {
      if (trimmed.length < 4) {
        setErrorMsg('Choose a PIN with at least 4 characters.');
        return;
      }
      if (trimmed !== confirmPin.trim()) {
        setErrorMsg('PIN entries do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint =
        mode === 'setup' ? '/api/auth/setup-pin' : '/api/auth/pin-login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.needsSetup) {
          setMode('setup');
        }
        throw new Error(data.error || 'Could not unlock Admin Mode.');
      }
      onSuccess({
        token: data.token,
        label: data.adminLabel || 'Recruiter Admin',
        method: 'pin',
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setGoogleLoading(true);
    try {
      const cred = await signInWithGoogle();
      const idToken = await cred.user.getIdToken();
      const res = await fetch('/api/auth/firebase-login', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error || 'This Google account does not have recruiter access.'
        );
      }
      onSuccess({
        token: idToken,
        label: data.adminLabel || cred.user.email || 'Admin',
        method: 'firebase',
      });
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Google sign-in was cancelled.'
      );
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-login-title"
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-slate-700" />
            <h2
              id="admin-login-title"
              className="font-display text-base font-bold text-slate-900"
            >
              {mode === 'setup'
                ? 'Set Up Recruiter Admin PIN'
                : 'Recruiter Admin Login'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-6 py-5">
          {loadingStatus ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-blue-700" />
              Checking admin access...
            </div>
          ) : (
            <>
              <p className="text-xs leading-relaxed text-slate-600">
                {mode === 'setup'
                  ? 'Create a recruiter PIN for your team to unlock Candidate Roster, HR emails, Gmail drafting, and B2B employer pitch tools. You can also set ADMIN_PIN in server settings to override it.'
                  : 'Enter your Recruiter PIN or sign in with your owner Google account to unlock Candidate Roster, HR emails, Gmail drafting, and B2B pitch tools.'}
              </p>

              {errorMsg && (
                <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <form onSubmit={handlePinSubmit} className="mt-4 space-y-3">
                <div>
                  <label
                    htmlFor="admin-pin-input"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    {mode === 'setup' ? 'Create Recruiter PIN' : 'Recruiter PIN'}
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      id="admin-pin-input"
                      type="password"
                      autoComplete="off"
                      value={pin}
                      onChange={(e) => setPin(e.target.value)}
                      placeholder={
                        mode === 'setup'
                          ? 'Choose a 4+ character PIN'
                          : 'Enter recruiter PIN'
                      }
                      className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                      autoFocus
                    />
                  </div>
                </div>

                {mode === 'setup' && (
                  <div>
                    <label
                      htmlFor="admin-pin-confirm"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Confirm Recruiter PIN
                    </label>
                    <input
                      id="admin-pin-confirm"
                      type="password"
                      autoComplete="off"
                      value={confirmPin}
                      onChange={(e) => setConfirmPin(e.target.value)}
                      placeholder="Re-enter your PIN"
                      className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || googleLoading}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5" />
                  )}
                  {mode === 'setup'
                    ? 'Save PIN & Unlock Admin Mode'
                    : 'Unlock Admin Mode'}
                </button>
              </form>

              <div className="my-4 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-[11px] font-medium text-slate-400">OR</span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={submitting || googleLoading}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60"
              >
                {googleLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700" />
                ) : (
                  <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                )}
                Sign in with Google
              </button>

              {!envConfigured && pinClaimed && (
                <p className="mt-3 text-center text-[11px] text-slate-400">
                  Admin sessions clear automatically when you lock or refresh the page.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
