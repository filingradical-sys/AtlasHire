import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, MessageSquareText, X } from 'lucide-react';
import { CVProfile, InterviewPrepData, TailoredResume } from '../types';

interface InterviewPrepModalProps {
  isOpen: boolean;
  onClose: () => void;
  role: string;
  company?: string;
  country?: string;
  cvProfile?: CVProfile | null;
  resume?: TailoredResume | null;
}

export function InterviewPrepModal({
  isOpen,
  onClose,
  role,
  company,
  country,
  cvProfile,
  resume,
}: InterviewPrepModalProps) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [prep, setPrep] = useState<InterviewPrepData | null>(null);

  useEffect(() => {
    if (!isOpen || !role) return;
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setErrorMsg('');
      setPrep(null);
      try {
        const res = await fetch('/api/interview-prep', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            role,
            company: company || 'International Employer',
            country: country || '',
            cvProfile: cvProfile || null,
            resume: resume || null,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not generate interview prep.');
        if (!cancelled) setPrep(data.prep as InterviewPrepData);
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Failed to load interview prep.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [isOpen, role, company, country, cvProfile, resume]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="interview-prep-title"
    >
      <div
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-700">
              <MessageSquareText className="h-3.5 w-3.5" />
              <span>AI Interview Prep</span>
            </div>
            <h2
              id="interview-prep-title"
              className="mt-0.5 truncate font-display text-base font-bold text-slate-900"
            >
              {role}
              {company ? ` — ${company}` : ''}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close interview prep"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Loader2 className="h-6 w-6 animate-spin text-blue-700" />
              <p className="mt-3 text-sm font-medium text-slate-700">
                Preparing top 10 interview questions and tailored answers...
              </p>
            </div>
          ) : errorMsg ? (
            <div className="flex items-center gap-2.5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          ) : prep ? (
            <div className="space-y-6">
              {/* Top 10 Questions */}
              <div className="space-y-4">
                {prep.questions.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-slate-200 bg-white p-4"
                  >
                    <div className="flex items-baseline justify-between gap-2 text-[11px] font-semibold text-slate-500">
                      <span className="font-mono tabular-nums text-blue-700">
                        Question {idx + 1}
                      </span>
                      <span>{item.focusArea}</span>
                    </div>
                    <h3 className="mt-1 text-sm font-bold text-slate-900">
                      {item.question}
                    </h3>
                    <div className="mt-2.5 border-t border-slate-100 pt-2.5 text-xs leading-relaxed text-slate-700">
                      <span className="font-semibold text-slate-900">Sample Answer: </span>
                      {item.sampleAnswer}
                    </div>
                  </div>
                ))}
              </div>

              {/* Recruiter Tips */}
              {prep.recruiterTips.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Tips to Impress International Recruiters
                  </h3>
                  <ul className="mt-2.5 space-y-2">
                    {prep.recruiterTips.map((tip, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 text-xs leading-relaxed text-slate-700"
                      >
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-end border-t border-slate-200 bg-slate-50 px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
