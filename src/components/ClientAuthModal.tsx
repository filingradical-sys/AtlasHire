import { useRef, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  CheckCircle2,
  FileText,
  FileUp,
  Globe2,
  Loader2,
  Lock,
  LogIn,
  Mail,
  Phone,
  ShieldCheck,
  User,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { PortalUserPublic } from '../types';

interface ClientAuthPanelProps {
  onSuccess: (token: string, user: PortalUserPublic) => void;
  onClose?: () => void;
  inline?: boolean;
  initialMode?: 'login' | 'register';
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

function formatKb(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ClientAuthPanel({
  onSuccess,
  onClose,
  inline = false,
  initialMode = 'login',
}: ClientAuthPanelProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [isDraggingCv, setIsDraggingCv] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const canRegister =
    fullName.trim().length >= 2 &&
    email.trim().includes('@') &&
    phone.trim().length >= 5 &&
    password.length >= 6 &&
    !submitting;

  const canLogin = email.trim().includes('@') && password.length > 0 && !submitting;

  const handleFileChange = (file: File | null) => {
    setErrorMsg('');
    if (!file) {
      setCvFile(null);
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('CV file must be under 10 MB.');
      setCvFile(null);
      return;
    }
    const lower = file.name.toLowerCase();
    const ok =
      lower.endsWith('.pdf') ||
      lower.endsWith('.docx') ||
      lower.endsWith('.png') ||
      lower.endsWith('.jpg') ||
      lower.endsWith('.jpeg') ||
      lower.endsWith('.webp') ||
      lower.endsWith('.txt');
    if (!ok) {
      setErrorMsg('Please upload a PDF, DOCX, PNG, JPG, or WebP CV file.');
      setCvFile(null);
      return;
    }
    setCvFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);

    try {
      if (mode === 'login') {
        const res = await fetch('/api/portal/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email.trim(), password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not sign in.');
        onSuccess(data.token as string, data.user as PortalUserPublic);
      } else {
        let cvPayload:
          | { fileName: string; mimeType: string; dataBase64: string; textContent: string }
          | undefined;

        if (cvFile) {
          const dataBase64 = await readFileAsBase64(cvFile);
          let textContent = '';
          const lower = cvFile.name.toLowerCase();
          if (lower.endsWith('.docx')) {
            try {
              const mammoth = await import('mammoth');
              const arrayBuffer = await cvFile.arrayBuffer();
              const extracted = await mammoth.extractRawText({ arrayBuffer });
              textContent = (extracted.value || '').slice(0, 24000);
            } catch {
              textContent = '';
            }
          }

          const mimeType =
            cvFile.type ||
            (lower.endsWith('.docx')
              ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
              : lower.endsWith('.pdf')
                ? 'application/pdf'
                : 'application/octet-stream');

          cvPayload = {
            fileName: cvFile.name,
            mimeType,
            dataBase64,
            textContent,
          };
        }

        const res = await fetch('/api/portal/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fullName: fullName.trim(),
            email: email.trim(),
            phone: phone.trim(),
            password,
            ...(cvPayload ? { cvFile: cvPayload } : {}),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not create account.');
        onSuccess(data.token as string, data.user as PortalUserPublic);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Request failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const formContent = (
    <div
      className={`mx-auto grid w-full max-w-4xl grid-cols-1 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xl md:grid-cols-12 ${
        inline ? '' : 'max-h-[92vh]'
      }`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Mobile-only Compact 1-Line Trust Badge */}
      <div className="auth-navy-panel flex items-center justify-between gap-2 px-4 py-2.5 text-white md:hidden">
        <div className="flex min-w-0 items-center gap-2">
          <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-300" />
          <span className="truncate text-[11px] font-semibold text-slate-100">
            Verified Employers · 500+ Placements · 15+ Countries
          </span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-slate-200 hover:bg-white/20"
            aria-label="Close sign in dialog"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Left Executive Trust Panel (Desktop & Tablet) */}
      <div className="auth-navy-panel relative hidden flex-col justify-between overflow-hidden p-7 text-white md:col-span-5 md:flex md:p-9">
        <div className="subtle-dot-grid pointer-events-none absolute inset-0 opacity-45" />
        <div className="relative z-10">
          <div className="inline-flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/12 ring-1 ring-white/20">
              <Globe2 className="h-5 w-5 text-blue-300" />
            </span>
            <span className="font-display text-lg font-extrabold tracking-tight text-white">
              AtlasHire
            </span>
          </div>

          <h2 className="mt-8 font-display text-2xl font-bold leading-tight tracking-tight text-white md:text-[28px] [text-wrap:balance]">
            Your Gateway to Verified International Careers
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-300">
            Create your candidate profile once to explore vetted overseas roles and track every application in real time.
          </p>

          <ul className="mt-8 space-y-4">
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/25">
                <BadgeCheck className="h-4 w-4" />
              </span>
              <div>
                <div className="text-sm font-semibold text-white">
                  100% Verified Overseas Employers
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-300/90">
                  Screened hospitality groups, logistics hubs, and corporate teams.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-500/20 text-blue-200 ring-1 ring-blue-400/25">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <div>
                <div className="text-sm font-semibold text-white">
                  End-to-End Visa &amp; Work Permit Support
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-300/90">
                  Guidance through sponsorship, contracts, and embassy documentation.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-400/25">
                <Users className="h-4 w-4" />
              </span>
              <div>
                <div className="text-sm font-semibold text-white">
                  Dedicated Recruiter Representation
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-300/90">
                  Our team presents your formatted CV directly to hiring managers.
                </p>
              </div>
            </li>
          </ul>
        </div>

        <div className="relative z-10 mt-8 border-t border-white/15 pt-5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-slate-200 tabular-nums">
            <span>500+ Global Placements</span>
            <span aria-hidden="true" className="text-slate-500">
              •
            </span>
            <span>15+ Countries</span>
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            Strict privacy protection — your profile and CV are never shared with other candidates.
          </p>
        </div>
      </div>

      {/* Right Clean White Form Panel */}
      <div className="flex flex-col overflow-y-auto bg-white p-6 sm:p-8 md:col-span-7">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="font-display text-xl font-bold tracking-tight text-slate-900">
              {mode === 'login' ? 'Welcome back' : 'Create Jobseeker Account'}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              {mode === 'login'
                ? 'Sign in to search global jobs and track your application status.'
                : 'Register in seconds — CV upload is optional and can be added later.'}
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-800 md:flex"
              aria-label="Close sign in dialog"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Segmented Pill Mode Switcher */}
        <div className="mt-5 grid grid-cols-2 rounded-xl border border-slate-200/80 bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setErrorMsg('');
            }}
            className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
              mode === 'login'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <LogIn className="h-3.5 w-3.5" />
            Log In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setErrorMsg('');
            }}
            className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
              mode === 'register'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          {mode === 'register' && (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Full Name <span className="text-red-600">*</span>
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g., Arjun Patel"
                    className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-9 pr-3 text-sm text-slate-900 transition-colors focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Phone / WhatsApp <span className="text-red-600">*</span>
                </label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-9 pr-3 text-sm text-slate-900 transition-colors focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                  />
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Email Address <span className="text-red-600">*</span>
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-9 pr-3 text-sm text-slate-900 transition-colors focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Password <span className="text-red-600">*</span>
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="password"
                required
                minLength={mode === 'register' ? 6 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'Minimum 6 characters' : 'Enter your password'}
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-9 pr-3 text-sm text-slate-900 transition-colors focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>
          </div>

          {mode === 'register' && (
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Upload CV (Optional — you can also upload later)
                </label>
                {cvFile && (
                  <button
                    type="button"
                    onClick={() => handleFileChange(null)}
                    className="text-[11px] font-semibold text-slate-500 hover:text-red-600"
                  >
                    Remove
                  </button>
                )}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.docx,.png,.jpg,.jpeg,.webp,.txt"
                onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
                className="sr-only"
                aria-label="Upload CV optional"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                onDragEnter={(e) => {
                  e.preventDefault();
                  setIsDraggingCv(true);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingCv(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setIsDraggingCv(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingCv(false);
                  const dropped = e.dataTransfer.files?.[0] || null;
                  handleFileChange(dropped);
                }}
                className={`flex w-full items-center justify-between gap-3 rounded-xl border-2 border-dashed px-4 py-3 text-left transition-all ${
                  cvFile
                    ? 'border-emerald-300 bg-emerald-50/70 text-emerald-950'
                    : isDraggingCv
                      ? 'border-blue-500 bg-blue-50/70 text-blue-950'
                      : 'border-slate-300 bg-slate-50/70 text-slate-700 hover:border-blue-400 hover:bg-blue-50/40'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      cvFile
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-white text-blue-600 shadow-xs ring-1 ring-slate-200/80'
                    }`}
                  >
                    {cvFile ? (
                      <CheckCircle2 className="h-4.5 w-4.5" />
                    ) : (
                      <FileUp className="h-4.5 w-4.5" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 truncate text-xs font-semibold">
                      {cvFile && <FileText className="h-3.5 w-3.5 shrink-0 text-emerald-700" />}
                      <span className="truncate">
                        {cvFile ? cvFile.name : 'Drag & drop your CV, or click to browse'}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                      {cvFile
                        ? `${formatKb(cvFile.size)} · Ready for skill extraction`
                        : 'Optional · PDF, DOCX, JPG, or PNG (max 10 MB)'}
                    </div>
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                    cvFile
                      ? 'bg-emerald-600/10 text-emerald-800'
                      : 'bg-white text-blue-700 ring-1 ring-slate-200/80'
                  }`}
                >
                  {cvFile ? 'Change' : 'Browse'}
                </span>
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={mode === 'login' ? !canLogin : !canRegister}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] text-sm font-semibold text-white shadow-sm transition-all hover:from-blue-600 hover:to-blue-800 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {mode === 'register'
                  ? cvFile
                    ? 'Parsing CV & Creating Account...'
                    : 'Creating Account...'
                  : 'Signing in...'}
              </>
            ) : mode === 'register' ? (
              <>
                <UserPlus className="h-4 w-4" />
                Create Account &amp; Unlock Jobs
              </>
            ) : (
              <>
                <LogIn className="h-4 w-4" />
                Sign In &amp; Search Jobs
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );

  if (inline) return formContent;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      {formContent}
    </div>
  );
}
