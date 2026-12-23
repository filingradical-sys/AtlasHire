import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckSquare,
  ExternalLink,
  FileDown,
  Loader2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { VisaChecklistData } from '../types';
import { exportVisaChecklistToPdf } from '../utils/resumeExport';
import { safeExternalUrl } from '../utils/exportUtils';

interface VisaChecklistModalProps {
  isOpen: boolean;
  onClose: () => void;
  country: string;
  role?: string;
}

export function VisaChecklistModal({
  isOpen,
  onClose,
  country,
  role,
}: VisaChecklistModalProps) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [data, setData] = useState<VisaChecklistData | null>(null);
  const [notice, setNotice] = useState('');
  const [customCountry, setCustomCountry] = useState(country);

  const fetchChecklist = async (targetCountry: string) => {
    if (!targetCountry.trim()) return;
    setLoading(true);
    setErrorMsg('');
    setNotice('');
    setData(null);
    try {
      const res = await fetch('/api/visa-checklist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ country: targetCountry.trim(), role: role || '' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not load visa checklist.');
      setData(json.checklist as VisaChecklistData);
      setNotice(typeof json.notice === 'string' ? json.notice.trim() : '');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to fetch checklist.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setCustomCountry(country);
    if (country.trim()) {
      void fetchChecklist(country);
    }
  }, [isOpen, country, role]);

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
      aria-labelledby="visa-checklist-title"
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Visa &amp; Document Checklist</span>
            </div>
            <h2
              id="visa-checklist-title"
              className="mt-0.5 font-display text-base font-bold text-slate-900"
            >
              Working in {data?.country || customCountry || 'Target Country'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close visa checklist"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Country selector / refresh */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void fetchChecklist(customCountry);
          }}
          className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-6 py-3"
        >
          <input
            type="text"
            value={customCountry}
            onChange={(e) => setCustomCountry(e.target.value)}
            placeholder="Country (e.g., Greece, Poland, UAE, UK, Canada)"
            className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !customCountry.trim()}
            className="h-9 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            Check Visa
          </button>
        </form>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <Loader2 className="h-6 w-6 animate-spin text-blue-700" />
              <p className="mt-3 text-sm font-medium text-slate-700">
                Checking official work visa requirements and processing times...
              </p>
            </div>
          ) : errorMsg ? (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          ) : data ? (
            <div className="space-y-5">
              {notice && (
                <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                  <span>{notice}</span>
                </div>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                  <div className="text-[11px] font-semibold text-slate-500">
                    Work Visa / Permit Type
                  </div>
                  <div className="mt-1 text-sm font-bold text-slate-900">
                    {data.visaType}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                  <div className="text-[11px] font-semibold text-slate-500">
                    Typical Processing Time
                  </div>
                  <div className="mt-1 text-sm font-bold text-slate-900 tabular-nums">
                    {data.processingTime}
                  </div>
                </div>
              </div>

              {data.summary && (
                <p className="text-xs leading-relaxed text-slate-700">{data.summary}</p>
              )}

              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                  Required Documents
                </h3>
                <ul className="mt-2.5 space-y-2">
                  {data.requiredDocuments.map((docItem, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 text-xs leading-relaxed text-slate-700"
                    >
                      <CheckSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-700" />
                      <span>{docItem}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {data.stepByStep.length > 0 && (
                <div className="border-t border-slate-100 pt-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                    Application Steps (From Abroad)
                  </h3>
                  <ol className="mt-2.5 space-y-2">
                    {data.stepByStep.map((step, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-700"
                      >
                        <span className="font-mono text-[11px] font-semibold text-slate-500 tabular-nums">
                          {idx + 1}.
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {data.feesAndTips && (
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 text-xs leading-relaxed text-amber-900">
                  <span className="font-semibold">Fees &amp; Attestation Tips: </span>
                  {data.feesAndTips}
                </div>
              )}

              {data.sources && data.sources.length > 0 && (
                <div className="border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                  <span className="font-semibold text-slate-700">Verified Sources: </span>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                    {data.sources.slice(0, 5).map((src) => {
                      const safeUrl = safeExternalUrl(src.url);
                      if (!safeUrl) return null;
                      return (
                        <a
                          key={safeUrl}
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-700 hover:underline max-w-[200px] truncate"
                        >
                          <span className="truncate">{src.title || safeUrl}</span>
                          <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-3">
          <button
            type="button"
            onClick={() => data && exportVisaChecklistToPdf(data)}
            disabled={!data || loading}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-45 whitespace-nowrap"
          >
            <FileDown className="h-3.5 w-3.5 text-rose-700" />
            Download Checklist PDF
          </button>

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
