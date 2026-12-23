import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Clock,
  Download,
  EyeOff,
  FileDown,
  FileText,
  FileUp,
  Loader2,
  Mail,
  MessageSquareText,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Target,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  AgencyBranding,
  AtsCheckResult,
  CVProfile,
  PhotoShape,
  ResumeTheme,
  StyledCoverLetter,
  TailoredResume,
} from '../types';
import {
  exportCoverLetterToDocx,
  exportCoverLetterToPdf,
  exportResumeToDocx,
  exportResumeToPdf,
  getDisplayContactLine,
  RESUME_THEMES,
} from '../utils/resumeExport';
import { formatBytes } from '../utils/exportUtils';

interface TailorCvViewProps {
  authToken: string;
  isAdmin: boolean;
  userId?: string;
  userEmail?: string;
  resume: TailoredResume | null;
  onChangeResume: (resume: TailoredResume | null) => void;
  targetJobDescription: string;
  onChangeTargetJd: (value: string) => void;
  theme: ResumeTheme;
  onChangeTheme: (theme: ResumeTheme) => void;
  photoDataUrl: string | null;
  onChangePhotoDataUrl: (url: string | null) => void;
  photoShape: PhotoShape;
  onChangePhotoShape: (shape: PhotoShape) => void;
  sourceFileName: string;
  onChangeSourceFileName: (name: string) => void;
  existingCvProfile: CVProfile | null;
  agencyBranding: AgencyBranding;
  onOpenAgencyBranding: () => void;
  onFindMatchingJobs: (resume: TailoredResume, targetJd: string) => void;
  onOpenInterviewPrep: (resume: TailoredResume) => void;
}

const CV_COOLDOWN_MS = 24 * 60 * 60 * 1000;

function getQuotaStorageKey(userId?: string, userEmail?: string): string {
  const id = (userId || userEmail || 'anon').trim().toLowerCase();
  return `atlashire_cv_tailor_last_${id}`;
}

function formatCountdownMessage(remainingMs: number): string {
  const safeMs = Math.max(0, remainingMs);
  const totalMinutes = Math.ceil(safeMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const hLabel = hours === 1 ? 'hour' : 'hours';
  const mLabel = minutes === 1 ? 'minute' : 'minutes';
  return `Daily Limit Reached: You can generate 1 tailored CV every 24 hours. Next generation available in ${hours} ${hLabel} ${minutes} ${mLabel}.`;
}

const ALLOWED_CV_EXTENSIONS = new Set([
  'pdf',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'txt',
  'md',
  'csv',
]);

const QUICK_COMMANDS = [
  'Make it fit on 1 page',
  'Highlight measurable achievements',
  'Make the tone more executive',
  'Translate to German',
];

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

function inferMimeType(file: File): string {
  if (file.type) return file.type.toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'md') return 'text/markdown';
  if (ext === 'csv') return 'text/csv';
  return 'text/plain';
}

export function TailorCvView({
  authToken,
  isAdmin,
  userId,
  userEmail,
  resume,
  onChangeResume,
  targetJobDescription,
  onChangeTargetJd,
  theme,
  onChangeTheme,
  photoDataUrl,
  onChangePhotoDataUrl,
  photoShape,
  onChangePhotoShape,
  sourceFileName,
  onChangeSourceFileName,
  existingCvProfile,
  agencyBranding,
  onOpenAgencyBranding,
  onFindMatchingJobs,
  onOpenInterviewPrep,
}: TailorCvViewProps) {
  const cvInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const [inputMode, setInputMode] = useState<'upload' | 'paste'>('upload');
  const [selectedCvFile, setSelectedCvFile] = useState<File | null>(null);
  const [pastedText, setPastedText] = useState('');
  const [commandInput, setCommandInput] = useState('');

  const [isTailoring, setIsTailoring] = useState(false);
  const [isRevising, setIsRevising] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingDocx, setIsExportingDocx] = useState(false);

  // ATS Score & Optimizer state
  const [atsResult, setAtsResult] = useState<AtsCheckResult | null>(null);
  const [atsLoading, setAtsLoading] = useState(false);
  const [atsApplying, setAtsApplying] = useState(false);

  // Matching Cover Letter state
  const [coverLetter, setCoverLetter] = useState<StyledCoverLetter | null>(null);
  const [coverLetterOpen, setCoverLetterOpen] = useState(false);
  const [coverLetterLoading, setCoverLetterLoading] = useState(false);

  const [previousResume, setPreviousResume] = useState<TailoredResume | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusNotice, setStatusNotice] = useState('');

  // 24-hour generation cooldown state (authoritative on server, cached locally for instant UI)
  const [nextAvailableAt, setNextAvailableAt] = useState<number | null>(null);
  const [nowTs, setNowTs] = useState<number>(() => Date.now());

  const quotaStorageKey = getQuotaStorageKey(userId, userEmail);

  useEffect(() => {
    if (isAdmin) {
      setNextAvailableAt(null);
      return;
    }

    // Seed from localStorage display cache immediately while fetching server truth
    try {
      const cached = localStorage.getItem(quotaStorageKey);
      if (cached) {
        const lastTs = Number(cached);
        if (Number.isFinite(lastTs) && lastTs > 0) {
          const candidateNext = lastTs + CV_COOLDOWN_MS;
          if (candidateNext > Date.now()) {
            setNextAvailableAt(candidateNext);
          } else {
            localStorage.removeItem(quotaStorageKey);
          }
        }
      }
    } catch {
      // Ignore storage errors
    }

    if (!authToken) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch('/api/tailor-cv/quota', {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        if (data.unlimited) {
          setNextAvailableAt(null);
        } else if (data.limited && typeof data.nextAvailableAt === 'number') {
          setNextAvailableAt(data.nextAvailableAt);
          setNowTs(Date.now());
          if (typeof data.lastGeneratedAt === 'number') {
            try {
              localStorage.setItem(quotaStorageKey, String(data.lastGeneratedAt));
            } catch {
              // Ignore storage errors
            }
          }
        } else {
          setNextAvailableAt(null);
          try {
            localStorage.removeItem(quotaStorageKey);
          } catch {
            // Ignore storage errors
          }
        }
      } catch {
        // Keep cached display state on transient network error
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authToken, isAdmin, quotaStorageKey]);

  useEffect(() => {
    if (isAdmin || !nextAvailableAt || nextAvailableAt <= Date.now()) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowTs(current);
      if (current >= nextAvailableAt) {
        setNextAvailableAt(null);
        try {
          localStorage.removeItem(quotaStorageKey);
        } catch {
          // Ignore storage errors
        }
      }
    }, 30000);
    return () => window.clearInterval(timer);
  }, [isAdmin, nextAvailableAt, quotaStorageKey]);

  const remainingMs =
    !isAdmin && nextAvailableAt ? Math.max(0, nextAvailableAt - nowTs) : 0;
  const isDailyLimited = !isAdmin && remainingMs > 0;
  const dailyLimitMessage = isDailyLimited
    ? formatCountdownMessage(remainingMs)
    : '';

  const activeTheme = RESUME_THEMES[theme];
  const hasAgencyStrip = Boolean(
    agencyBranding.agencyName || agencyBranding.logoDataUrl
  );

  const flashStatus = (msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => setStatusNotice(''), 3000);
  };

  const handleCvFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (
      !ALLOWED_CV_EXTENSIONS.has(ext) &&
      !file.type.startsWith('image/') &&
      !file.type.startsWith('text/')
    ) {
      setErrorMsg('Upload a PDF, image (PNG/JPG/WebP), or text CV file.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('CV file exceeds the 10 MB size limit.');
      return;
    }

    setErrorMsg('');
    setSelectedCvFile(file);
    onChangeSourceFileName(file.name);
    await runTailorRequest({ file });
  };

  const handlePhotoPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type.toLowerCase())) {
      setErrorMsg('Profile photo must be a JPG, PNG, or WebP image.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setErrorMsg('Profile photo must be under 6 MB.');
      return;
    }
    try {
      const dataUrl = await fileToDataUrl(file);
      onChangePhotoDataUrl(dataUrl);
      setErrorMsg('');
      flashStatus('Profile photo added to resume header.');
    } catch {
      setErrorMsg('Could not read the selected photo.');
    }
  };

  const runTailorRequest = async (opts?: {
    file?: File | null;
    useExistingProfile?: boolean;
  }) => {
    if (isDailyLimited) {
      setErrorMsg(dailyLimitMessage);
      return;
    }

    const fileToUse = opts?.file !== undefined ? opts.file : selectedCvFile;
    const useExisting = Boolean(opts?.useExistingProfile && existingCvProfile);

    if (!fileToUse && !pastedText.trim() && !useExisting && !resume) {
      setErrorMsg('Upload a CV file or paste your existing resume text first.');
      return;
    }

    setErrorMsg('');
    setIsTailoring(true);
    setAtsResult(null);

    try {
      const body: Record<string, unknown> = {
        targetJobDescription: targetJobDescription.trim(),
      };

      if (fileToUse) {
        const mimeType = inferMimeType(fileToUse);
        const dataUrl = await fileToDataUrl(fileToUse);
        body.fileName = fileToUse.name;
        body.mimeType = mimeType;
        body.dataBase64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
        if (pastedText.trim()) body.pastedText = pastedText.trim();
      } else if (pastedText.trim() && !useExisting) {
        body.pastedText = pastedText.trim();
      } else if (useExisting && existingCvProfile) {
        body.existingProfile = existingCvProfile;
        onChangeSourceFileName(existingCvProfile.fileName || 'Global Search CV');
      } else if (resume) {
        body.existingProfile = resume;
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }

      const res = await fetch('/api/tailor-cv', {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 429 && typeof data.nextAvailableAt === 'number') {
          setNextAvailableAt(data.nextAvailableAt);
          setNowTs(Date.now());
          if (typeof data.lastGeneratedAt === 'number') {
            try {
              localStorage.setItem(quotaStorageKey, String(data.lastGeneratedAt));
            } catch {
              // Ignore storage errors
            }
          }
        }
        throw new Error(data.error || 'Could not tailor the CV.');
      }

      if (resume) setPreviousResume(resume);
      onChangeResume(data.resume as TailoredResume);

      if (!isAdmin && data.quota && typeof data.quota.nextAvailableAt === 'number') {
        setNextAvailableAt(data.quota.nextAvailableAt);
        setNowTs(Date.now());
        if (typeof data.quota.lastGeneratedAt === 'number') {
          try {
            localStorage.setItem(quotaStorageKey, String(data.quota.lastGeneratedAt));
          } catch {
            // Ignore storage errors
          }
        }
      }

      flashStatus('Executive resume generated and formatted.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to tailor CV.');
    } finally {
      setIsTailoring(false);
    }
  };

  const runRevision = async (mode: 'custom' | 'polish', customText?: string) => {
    if (!resume) {
      setErrorMsg('Generate or upload a CV first before revising.');
      return;
    }
    const finalCommand = (customText ?? commandInput).trim();
    if (mode === 'custom' && !finalCommand) {
      setErrorMsg('Enter a revision command or click Auto-Revise & Polish.');
      return;
    }

    setErrorMsg('');
    setIsRevising(true);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const res = await fetch('/api/revise-cv', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          resume,
          mode,
          command: finalCommand,
          targetJobDescription: targetJobDescription.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not apply revision.');

      setPreviousResume(resume);
      onChangeResume(data.resume as TailoredResume);
      if (mode === 'custom' && !customText) setCommandInput('');
      flashStatus(
        mode === 'polish'
          ? 'Resume auto-polished for clarity and executive impact.'
          : 'Revision applied to live preview.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to revise CV.');
    } finally {
      setIsRevising(false);
    }
  };

  const runAtsCheck = async (targetResumeOverride?: TailoredResume) => {
    const activeResume = targetResumeOverride || resume;
    if (!activeResume) return;
    setAtsLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/ats-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resume: activeResume,
          targetJobDescription: targetJobDescription.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'ATS check failed.');
      setAtsResult(data as AtsCheckResult);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ATS check failed.');
    } finally {
      setAtsLoading(false);
    }
  };

  const handleAutoAddKeywords = async () => {
    if (!resume || !atsResult || atsResult.missingKeywords.length === 0) return;
    setAtsApplying(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/ats-add-keywords', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resume,
          missingKeywords: atsResult.missingKeywords,
          targetJobDescription: targetJobDescription.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not integrate keywords.');
      const updated = data.resume as TailoredResume;
      setPreviousResume(resume);
      onChangeResume(updated);
      flashStatus('Missing ATS keywords integrated into your CV.');
      void runAtsCheck(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Keyword optimization failed.');
    } finally {
      setAtsApplying(false);
    }
  };

  const handleGenerateCoverLetter = async () => {
    if (!resume) return;
    setCoverLetterOpen(true);
    setCoverLetterLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/cover-letter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resume,
          targetJobDescription: targetJobDescription.trim(),
          agencyBranding,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate cover letter.');
      setCoverLetter(data.coverLetter as StyledCoverLetter);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Cover letter generation failed.');
    } finally {
      setCoverLetterLoading(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!resume) return;
    setIsExportingPdf(true);
    setErrorMsg('');
    try {
      await exportResumeToPdf(resume, theme, photoDataUrl, photoShape, agencyBranding);
      flashStatus('Downloaded print-ready A4 PDF.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'PDF export failed.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleDownloadDocx = async () => {
    if (!resume) return;
    setIsExportingDocx(true);
    setErrorMsg('');
    try {
      await exportResumeToDocx(resume, theme, photoDataUrl, photoShape, agencyBranding);
      flashStatus('Downloaded editable Word (.docx) file.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Word export failed.');
    } finally {
      setIsExportingDocx(false);
    }
  };

  const handleUndo = () => {
    if (!previousResume) return;
    onChangeResume(previousResume);
    setPreviousResume(null);
    flashStatus('Reverted to previous version.');
  };

  const busy = isTailoring || isRevising || atsApplying;

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
      <input
        ref={cvInputRef}
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.csv,application/pdf,image/png,image/jpeg,image/webp,text/plain"
        onChange={handleCvFilePicked}
        className="hidden"
      />
      <input
        ref={photoInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        onChange={handlePhotoPicked}
        className="hidden"
      />

      {/* Dark Studio Header */}
      <div className="hero-navy-surface relative mb-6 overflow-hidden rounded-2xl px-6 py-5 text-white shadow-sm">
        <div className="subtle-dot-grid pointer-events-none absolute inset-0 opacity-30" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-white">
              Tailor Your CV
            </h1>
            <p className="mt-1 text-xs text-slate-300 sm:text-sm">
              Format an executive A4 resume with ATS optimization, matching cover letters, agency branding, and PDF/Word export.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {isAdmin && (
              <div className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-500/20 px-3 text-xs font-semibold text-emerald-100 ring-1 ring-emerald-400/35 whitespace-nowrap">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
                Unlimited Admin Access
              </div>
            )}
            {agencyBranding.blindCvMode && (
              <button
                type="button"
                onClick={onOpenAgencyBranding}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-amber-400/20 px-3 text-xs font-semibold text-amber-100 ring-1 ring-amber-300/40 whitespace-nowrap hover:bg-amber-400/30"
              >
                <EyeOff className="h-3.5 w-3.5" />
                Blind CV Mode Active
              </button>
            )}
            {statusNotice && (
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-100 ring-1 ring-emerald-400/30">
                <Check className="h-3.5 w-3.5" />
                <span>{statusNotice}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {isDailyLimited && (
        <div
          className="mb-5 flex flex-wrap items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 shadow-xs"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-start gap-2.5">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <p className="font-semibold text-amber-950">{dailyLimitMessage}</p>
              <p className="mt-0.5 text-[11px] text-amber-800">
                You can still download your current tailored CV as Word or PDF anytime.
              </p>
            </div>
          </div>
        </div>
      )}

      {errorMsg && errorMsg !== dailyLimitMessage && (
        <div className="mb-5 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            className="text-red-500 hover:text-red-800"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Split Workspace */}
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        {/* Left Controls Rail */}
        <div className="w-full shrink-0 space-y-5 lg:w-[375px]">
          {/* 1. Upload Existing CV */}
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold text-slate-900">
                1. Existing CV
              </h2>
              <div className="flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => setInputMode('upload')}
                  className={`rounded px-2.5 py-1 transition-colors whitespace-nowrap ${
                    inputMode === 'upload'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Upload File
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode('paste')}
                  className={`rounded px-2.5 py-1 transition-colors whitespace-nowrap ${
                    inputMode === 'paste'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Paste Text
                </button>
              </div>
            </div>

            {inputMode === 'upload' ? (
              <div className="mt-3 space-y-2.5">
                <button
                  type="button"
                  onClick={() => cvInputRef.current?.click()}
                  disabled={busy || isDailyLimited}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-4 py-3.5 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-400 hover:bg-blue-50/40 hover:text-blue-800 disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {isTailoring ? (
                    <Loader2 className="h-4 w-4 animate-spin text-blue-700" />
                  ) : (
                    <FileUp className="h-4 w-4" />
                  )}
                  <span>
                    {isTailoring
                      ? 'Formatting Your CV...'
                      : isDailyLimited
                      ? 'Daily Limit Reached'
                      : 'Upload Existing CV'}
                  </span>
                </button>
                <p className="text-[11px] text-slate-500">
                  Accepts PDF, PNG, JPG, WebP, or TXT (max 10 MB).
                </p>
                {(selectedCvFile || sourceFileName) && (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <FileText className="h-3.5 w-3.5 shrink-0 text-blue-700" />
                      <span className="truncate font-medium text-slate-800">
                        {selectedCvFile?.name || sourceFileName}
                      </span>
                    </div>
                    {selectedCvFile && (
                      <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums">
                        {formatBytes(selectedCvFile.size)}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <textarea
                rows={4}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder="Paste your existing resume text here..."
                className="mt-3 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            )}

            {existingCvProfile && (
              <button
                type="button"
                onClick={() => void runTailorRequest({ useExistingProfile: true })}
                disabled={busy || isDailyLimited}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-blue-700 hover:border-blue-300 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-55"
              >
                <FileText className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  Load from Job Search ({existingCvProfile.fullName})
                </span>
              </button>
            )}
          </section>

          {/* 2. Profile Photo */}
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="font-display text-sm font-bold text-slate-900">
              2. Profile Photo (Optional)
            </h2>
            <div className="mt-3 flex items-center gap-3">
              {photoDataUrl ? (
                <img
                  src={photoDataUrl}
                  alt="Candidate headshot preview"
                  className={`h-12 w-12 shrink-0 border border-slate-200 object-cover ${
                    photoShape === 'circle' ? 'rounded-full' : 'rounded-xl'
                  }`}
                />
              ) : (
                <div
                  className={`flex h-12 w-12 shrink-0 items-center justify-center border border-dashed border-slate-300 bg-slate-50 text-slate-400 ${
                    photoShape === 'circle' ? 'rounded-full' : 'rounded-xl'
                  }`}
                >
                  <Camera className="h-4 w-4" />
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    {photoDataUrl ? 'Replace' : 'Upload Photo'}
                  </button>
                  {photoDataUrl && (
                    <button
                      type="button"
                      onClick={() => onChangePhotoDataUrl(null)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap"
                    >
                      <Trash2 className="h-3 w-3" />
                      Remove
                    </button>
                  )}
                </div>
                <div className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-medium">
                  <button
                    type="button"
                    onClick={() => onChangePhotoShape('circle')}
                    className={`rounded px-2 py-0.5 whitespace-nowrap ${
                      photoShape === 'circle'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500'
                    }`}
                  >
                    Circular
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangePhotoShape('rounded')}
                    className={`rounded px-2 py-0.5 whitespace-nowrap ${
                      photoShape === 'rounded'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500'
                    }`}
                  >
                    Rounded Square
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* 3. Target Role / JD */}
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <label
              htmlFor="target-jd-input"
              className="block font-display text-sm font-bold text-slate-900"
            >
              3. Target Role / Job Description
            </label>
            <textarea
              id="target-jd-input"
              rows={3}
              value={targetJobDescription}
              onChange={(e) => onChangeTargetJd(e.target.value)}
              placeholder="Paste target job title or full job description to tailor keywords and score ATS compatibility..."
              className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
          </section>

          {/* 4. Resume Theme + Tailor CTA */}
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="font-display text-sm font-bold text-slate-900">
              4. Resume Theme
            </h2>
            <div className="mt-2.5 grid grid-cols-3 gap-2">
              {(Object.keys(RESUME_THEMES) as ResumeTheme[]).map((key) => {
                const t = RESUME_THEMES[key];
                const selected = theme === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onChangeTheme(key)}
                    className={`flex flex-col items-center gap-1.5 rounded-lg border p-2 text-center transition-colors ${
                      selected
                        ? 'border-blue-600 bg-blue-50/50 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className="h-4 w-full rounded"
                      style={{ backgroundColor: t.primaryHex }}
                      aria-hidden="true"
                    />
                    <span className="text-[11px] font-semibold leading-tight">
                      {t.name}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => void runTailorRequest()}
              disabled={busy || isDailyLimited}
              className="mt-3.5 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-55 whitespace-nowrap"
            >
              {isTailoring ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isDailyLimited ? (
                <Clock className="h-4 w-4" />
              ) : (
                <Wand2 className="h-4 w-4" />
              )}
              {isTailoring
                ? 'Tailoring Resume...'
                : isDailyLimited
                ? 'Daily Limit Reached (1 / 24h)'
                : resume
                ? 'Re-Tailor CV'
                : 'Tailor & Format CV'}
            </button>
          </section>

          {/* 5. ATS Score & Keyword Check Panel */}
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Target className="h-4 w-4 text-blue-700" />
                <h2 className="font-display text-sm font-bold text-slate-900">
                  ATS Score &amp; Keyword Check
                </h2>
              </div>
              {atsResult && (
                <span
                  className={`font-mono text-base font-bold tabular-nums ${
                    atsResult.score >= 80
                      ? 'text-emerald-700'
                      : atsResult.score >= 60
                      ? 'text-amber-700'
                      : 'text-red-700'
                  }`}
                >
                  {atsResult.score}%
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => void runAtsCheck()}
              disabled={!resume || atsLoading || busy}
              className="mt-3 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-45 whitespace-nowrap"
            >
              {atsLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700" />
              ) : (
                <Target className="h-3.5 w-3.5" />
              )}
              {atsLoading ? 'Scoring CV...' : 'Run ATS Keyword Check'}
            </button>

            {atsResult && (
              <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full transition-all ${
                      atsResult.score >= 80
                        ? 'bg-emerald-600'
                        : atsResult.score >= 60
                        ? 'bg-amber-500'
                        : 'bg-red-500'
                    }`}
                    style={{ width: `${atsResult.score}%` }}
                  />
                </div>

                {atsResult.missingKeywords.length > 0 && (
                  <div>
                    <div className="text-[11px] font-semibold text-amber-800">
                      Missing Keywords ({atsResult.missingKeywords.length}):
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-700">
                      {atsResult.missingKeywords.join(' · ')}
                    </p>
                    <button
                      type="button"
                      onClick={handleAutoAddKeywords}
                      disabled={atsApplying || busy}
                      className="mt-2 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
                    >
                      {atsApplying ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Wand2 className="h-3.5 w-3.5" />
                      )}
                      {atsApplying ? 'Optimizing...' : 'Auto-Add Missing Keywords'}
                    </button>
                  </div>
                )}

                {atsResult.matchedKeywords.length > 0 && (
                  <div>
                    <div className="text-[11px] font-semibold text-emerald-800">
                      Matched ({atsResult.matchedKeywords.length}):
                    </div>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
                      {atsResult.matchedKeywords.join(' · ')}
                    </p>
                  </div>
                )}

                {atsResult.improvements.length > 0 && (
                  <ul className="space-y-1 text-[11px] text-slate-600">
                    {atsResult.improvements.slice(0, 2).map((tip, idx) => (
                      <li key={idx}>• {tip}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Right Live A4 Preview & Command Bar */}
        <div className="min-w-0 flex-1 space-y-4">
          {/* Dark-Toolbar Studio Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#0F172A] px-4 py-3 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={!resume || isExportingPdf || busy}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white/10 px-3 text-xs font-semibold text-white ring-1 ring-white/15 transition-colors hover:bg-white/20 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {isExportingPdf ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-rose-300" />
                ) : (
                  <FileDown className="h-3.5 w-3.5 text-rose-300" />
                )}
                Download PDF
              </button>

              <button
                type="button"
                onClick={handleDownloadDocx}
                disabled={!resume || isExportingDocx || busy}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white/10 px-3 text-xs font-semibold text-white ring-1 ring-white/15 transition-colors hover:bg-white/20 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {isExportingDocx ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-300" />
                ) : (
                  <Download className="h-3.5 w-3.5 text-blue-300" />
                )}
                Download Word
              </button>

              <button
                type="button"
                onClick={() => void handleGenerateCoverLetter()}
                disabled={!resume || busy}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white/10 px-3 text-xs font-semibold text-white ring-1 ring-white/15 transition-colors hover:bg-white/20 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <Mail className="h-3.5 w-3.5 text-emerald-300" />
                Cover Letter
              </button>

              <button
                type="button"
                onClick={() => resume && onOpenInterviewPrep(resume)}
                disabled={!resume || busy}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white/10 px-3 text-xs font-semibold text-white ring-1 ring-white/15 transition-colors hover:bg-white/20 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <MessageSquareText className="h-3.5 w-3.5 text-slate-300" />
                Interview Prep
              </button>
            </div>

            <button
              type="button"
              onClick={() => resume && onFindMatchingJobs(resume, targetJobDescription)}
              disabled={!resume || busy}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] px-3.5 text-xs font-semibold text-white shadow-sm transition-all hover:from-blue-500 hover:to-blue-700 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Search className="h-3.5 w-3.5" />
              Find Matching Jobs
            </button>
          </div>

          {/* Executive A4 Visual Resume Preview */}
          <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-slate-200/55 p-4 sm:p-8">
            {!resume ? (
              <div className="mx-auto flex min-h-[540px] w-full max-w-[794px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-8 py-16 text-center shadow-[0_20px_50px_-15px_rgba(15,23,42,0.16)]">
                <FileText className="h-9 w-9 text-slate-400" />
                <h2 className="mt-4 font-display text-lg font-bold text-slate-900">
                  Live A4 Resume Preview
                </h2>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">
                  Upload your existing CV or paste text on the left to generate a polished executive resume ready for ATS checking, cover letter generation, interview prep, and PDF/Word download.
                </p>
                <button
                  type="button"
                  onClick={() => cvInputRef.current?.click()}
                  disabled={busy || isDailyLimited}
                  className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] px-5 text-xs font-semibold text-white shadow-sm transition-all hover:shadow-md disabled:cursor-not-allowed disabled:opacity-55 whitespace-nowrap"
                >
                  {isDailyLimited ? (
                    <Clock className="h-3.5 w-3.5" />
                  ) : (
                    <FileUp className="h-3.5 w-3.5" />
                  )}
                  {isDailyLimited ? 'Daily Limit Reached' : 'Upload Existing CV'}
                </button>
              </div>
            ) : (
              <article
                className={`mx-auto min-h-[900px] w-full max-w-[794px] overflow-hidden rounded-sm bg-white shadow-[0_24px_60px_-12px_rgba(15,23,42,0.22)] ring-1 ring-slate-900/5 transition-opacity ${
                  busy ? 'opacity-65' : 'opacity-100'
                }`}
              >
                {/* Optional Agency Branding Header Strip */}
                {hasAgencyStrip && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-9 py-2.5">
                    <div className="flex items-center gap-2.5">
                      {agencyBranding.logoDataUrl && (
                        <img
                          src={agencyBranding.logoDataUrl}
                          alt="Agency logo"
                          className="h-6 max-w-[110px] object-contain"
                        />
                      )}
                      {agencyBranding.agencyName && (
                        <span
                          className="text-xs font-bold"
                          style={{ color: activeTheme.primaryHex }}
                        >
                          {agencyBranding.agencyName}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[10.5px] text-slate-500">
                      {agencyBranding.blindCvMode && (
                        <span className="font-semibold text-amber-800">
                          BLIND AGENCY PROFILE
                        </span>
                      )}
                      {agencyBranding.agencyEmail && (
                        <span className="font-mono">{agencyBranding.agencyEmail}</span>
                      )}
                      {agencyBranding.agencyPhone && (
                        <span className="font-mono">{agencyBranding.agencyPhone}</span>
                      )}
                    </div>
                  </div>
                )}

                {/* Main Header Band */}
                <div
                  className="flex items-center justify-between gap-6 px-9 py-7"
                  style={{ backgroundColor: activeTheme.primaryHex }}
                >
                  <div className="min-w-0 flex-1">
                    <h2 className="font-display text-2xl font-bold tracking-tight text-white sm:text-[28px]">
                      {resume.fullName}
                    </h2>
                    <p
                      className="mt-1 text-sm font-medium sm:text-base"
                      style={{ color: '#E2E8F0' }}
                    >
                      {resume.jobTitle}
                    </p>
                    <p
                      className="mt-3 text-xs leading-relaxed"
                      style={{ color: activeTheme.subOnPrimaryHex }}
                    >
                      {getDisplayContactLine(resume, agencyBranding)}
                    </p>
                  </div>

                  {photoDataUrl && (
                    <img
                      src={photoDataUrl}
                      alt={`${resume.fullName} portrait`}
                      className={`h-24 w-24 shrink-0 border-2 border-white/90 object-cover object-top shadow-sm ${
                        photoShape === 'circle' ? 'rounded-full' : 'rounded-xl'
                      }`}
                    />
                  )}
                </div>

                {/* Resume Body */}
                <div className="space-y-6 px-9 py-7 text-slate-800">
                  {resume.summary && (
                    <section>
                      <h3
                        className="border-b-2 pb-1 text-xs font-bold tracking-[0.12em] uppercase"
                        style={{
                          color: activeTheme.primaryHex,
                          borderColor: activeTheme.accentHex,
                        }}
                      >
                        Executive Summary
                      </h3>
                      <p className="mt-2.5 text-[13px] leading-relaxed text-slate-700">
                        {resume.summary}
                      </p>
                    </section>
                  )}

                  {resume.coreSkills.length > 0 && (
                    <section>
                      <h3
                        className="border-b-2 pb-1 text-xs font-bold tracking-[0.12em] uppercase"
                        style={{
                          color: activeTheme.primaryHex,
                          borderColor: activeTheme.accentHex,
                        }}
                      >
                        Core Skills
                      </h3>
                      <ul className="mt-2.5 grid grid-cols-2 gap-x-6 gap-y-1.5 sm:grid-cols-3">
                        {resume.coreSkills.map((skill) => (
                          <li
                            key={skill}
                            className="flex items-start gap-2 text-[12.5px] leading-snug text-slate-700"
                          >
                            <span
                              className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                              style={{ backgroundColor: activeTheme.accentHex }}
                              aria-hidden="true"
                            />
                            <span>{skill}</span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {resume.experience.length > 0 && (
                    <section>
                      <h3
                        className="border-b-2 pb-1 text-xs font-bold tracking-[0.12em] uppercase"
                        style={{
                          color: activeTheme.primaryHex,
                          borderColor: activeTheme.accentHex,
                        }}
                      >
                        Work Experience
                      </h3>
                      <div className="mt-3 space-y-4">
                        {resume.experience.map((exp, idx) => (
                          <div key={`${exp.company}-${exp.role}-${idx}`}>
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <h4 className="text-sm font-bold text-slate-900">
                                {exp.role}
                              </h4>
                              <span className="font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                                {[exp.startDate, exp.endDate]
                                  .filter(Boolean)
                                  .join(' – ')}
                              </span>
                            </div>
                            <div
                              className="mt-0.5 text-xs font-semibold"
                              style={{ color: activeTheme.accentHex }}
                            >
                              {[exp.company, exp.location].filter(Boolean).join(' · ')}
                            </div>
                            <ul className="mt-2 space-y-1.5">
                              {exp.bullets.map((bullet, bIdx) => (
                                <li
                                  key={bIdx}
                                  className="flex items-start gap-2.5 text-[12.5px] leading-relaxed text-slate-700"
                                >
                                  <span
                                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full"
                                    style={{ backgroundColor: activeTheme.primaryHex }}
                                    aria-hidden="true"
                                  />
                                  <span>{bullet}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {resume.education.length > 0 && (
                    <section>
                      <h3
                        className="border-b-2 pb-1 text-xs font-bold tracking-[0.12em] uppercase"
                        style={{
                          color: activeTheme.primaryHex,
                          borderColor: activeTheme.accentHex,
                        }}
                      >
                        Education
                      </h3>
                      <div className="mt-3 space-y-3">
                        {resume.education.map((edu, idx) => (
                          <div key={`${edu.institution}-${idx}`}>
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <h4 className="text-[13px] font-bold text-slate-900">
                                {edu.degree}
                              </h4>
                              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                                {edu.year}
                              </span>
                            </div>
                            <div className="text-xs text-slate-600">
                              {[edu.institution, edu.location]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                            {edu.details && (
                              <p className="mt-0.5 text-xs text-slate-500">
                                {edu.details}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {resume.certifications.length > 0 && (
                    <section>
                      <h3
                        className="border-b-2 pb-1 text-xs font-bold tracking-[0.12em] uppercase"
                        style={{
                          color: activeTheme.primaryHex,
                          borderColor: activeTheme.accentHex,
                        }}
                      >
                        Certifications
                      </h3>
                      <ul className="mt-2.5 space-y-1.5">
                        {resume.certifications.map((cert) => (
                          <li
                            key={cert}
                            className="flex items-start gap-2.5 text-[12.5px] text-slate-700"
                          >
                            <span
                              className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                              style={{ backgroundColor: activeTheme.accentHex }}
                              aria-hidden="true"
                            />
                            <span>{cert}</span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {resume.languages.length > 0 && (
                    <section>
                      <h3
                        className="border-b-2 pb-1 text-xs font-bold tracking-[0.12em] uppercase"
                        style={{
                          color: activeTheme.primaryHex,
                          borderColor: activeTheme.accentHex,
                        }}
                      >
                        Languages
                      </h3>
                      <p className="mt-2 text-[12.5px] text-slate-700">
                        {resume.languages.join('  ·  ')}
                      </p>
                    </section>
                  )}
                </div>
              </article>
            )}
          </div>

          {/* Interactive Revise & Custom Command Bar */}
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Custom Command / Revise CV
                </h2>
                {resume?.tailorNotes && (
                  <p className="mt-0.5 text-xs text-slate-500">
                    Latest update: {resume.tailorNotes}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                {previousResume && (
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={busy}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Undo
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void runRevision('polish')}
                  disabled={!resume || busy}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-45 whitespace-nowrap"
                >
                  {isRevising ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="h-3.5 w-3.5" />
                  )}
                  Auto-Revise &amp; Polish
                </button>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {QUICK_COMMANDS.map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  onClick={() => void runRevision('custom', cmd)}
                  disabled={!resume || busy}
                  className="h-7 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 disabled:opacity-45 whitespace-nowrap"
                >
                  {cmd}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runRevision('custom');
              }}
              className="mt-3 flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50/70 p-1.5 focus-within:border-blue-600 focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-600/15"
            >
              <input
                type="text"
                value={commandInput}
                onChange={(e) => setCommandInput(e.target.value)}
                disabled={!resume || busy}
                placeholder='Type any command (e.g., "Highlight my kitchen & HACCP experience", "Make it fit on 1 page", "Translate to German")...'
                className="h-9 min-w-0 flex-1 bg-transparent px-2 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={!resume || !commandInput.trim() || busy}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white hover:bg-blue-800 disabled:bg-slate-300 disabled:text-slate-500 whitespace-nowrap"
              >
                {isRevising ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                Revise
              </button>
            </form>
          </section>
        </div>
      </div>

      {/* Matching Styled Cover Letter Modal */}
      {coverLetterOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-[2px]"
          onClick={() => setCoverLetterOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="cover-letter-title"
        >
          <div
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2
                id="cover-letter-title"
                className="font-display text-base font-bold text-slate-900"
              >
                Matching Cover Letter ({activeTheme.name})
              </h2>
              <button
                type="button"
                onClick={() => setCoverLetterOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto bg-slate-100 p-5">
              {coverLetterLoading ? (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <Loader2 className="h-6 w-6 animate-spin text-blue-700" />
                  <p className="mt-3 text-xs font-medium text-slate-700">
                    Writing a formal cover letter matched to your CV theme...
                  </p>
                </div>
              ) : coverLetter ? (
                <div className="overflow-hidden rounded-sm bg-white shadow-md">
                  <div
                    className="px-8 py-6"
                    style={{ backgroundColor: activeTheme.primaryHex }}
                  >
                    <h3 className="font-display text-xl font-bold text-white">
                      {coverLetter.senderName}
                    </h3>
                    {coverLetter.senderTitle && (
                      <p className="mt-0.5 text-sm text-slate-200">
                        {coverLetter.senderTitle}
                      </p>
                    )}
                    {coverLetter.senderContact && (
                      <p
                        className="mt-2 text-xs"
                        style={{ color: activeTheme.subOnPrimaryHex }}
                      >
                        {coverLetter.senderContact}
                      </p>
                    )}
                  </div>
                  <div className="space-y-4 px-8 py-7 text-[13px] leading-relaxed text-slate-700">
                    <div className="text-xs text-slate-500">
                      {new Date().toLocaleDateString('en-US', {
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric',
                      })}
                    </div>
                    <div className="space-y-0.5">
                      <div className="font-semibold text-slate-900">
                        To: {coverLetter.recipientLine}
                      </div>
                      <div
                        className="font-semibold"
                        style={{ color: activeTheme.accentHex }}
                      >
                        Subject: {coverLetter.subject}
                      </div>
                    </div>
                    <p>{coverLetter.salutation}</p>
                    {coverLetter.paragraphs.map((p, idx) => (
                      <p key={idx}>{p}</p>
                    ))}
                    <div className="pt-2">
                      <p>{coverLetter.signOff}</p>
                      <p
                        className="mt-2 font-bold"
                        style={{ color: activeTheme.primaryHex }}
                      >
                        {coverLetter.senderName}
                      </p>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    coverLetter && void exportCoverLetterToPdf(coverLetter, theme)
                  }
                  disabled={!coverLetter || coverLetterLoading}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-45 whitespace-nowrap"
                >
                  <FileDown className="h-3.5 w-3.5 text-rose-700" />
                  Download PDF (.pdf)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    coverLetter && void exportCoverLetterToDocx(coverLetter, theme)
                  }
                  disabled={!coverLetter || coverLetterLoading}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-45 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5 text-blue-700" />
                  Download Word (.docx)
                </button>
              </div>
              <button
                type="button"
                onClick={() => setCoverLetterOpen(false)}
                className="h-9 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
