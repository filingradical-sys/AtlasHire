import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Mail, RefreshCw, X } from 'lucide-react';
import { CVProfile, JobListing } from '../types';
import { buildMailtoUrl, extractUniqueEmails } from '../utils/exportUtils';

interface GmailDraftModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  jobs: JobListing[];
  initialSubject: string;
  initialBody: string;
  cvProfile: CVProfile | null;
}

export function GmailDraftModal({
  isOpen,
  onClose,
  title,
  jobs,
  initialSubject,
  initialBody,
  cvProfile,
}: GmailDraftModalProps) {
  const uniqueEmails = useMemo(() => extractUniqueEmails(jobs), [jobs]);
  const [selectedEmails, setSelectedEmails] = useState<string[]>(uniqueEmails);
  const [subject, setSubject] = useState(initialSubject);
  const [body, setBody] = useState(initialBody);
  const [copiedField, setCopiedField] = useState<'emails' | 'body' | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (isOpen) {
      setSelectedEmails(uniqueEmails);
      setSubject(initialSubject);
      setBody(initialBody);
      setErrorMsg('');
      setCopiedField(null);
    }
  }, [isOpen, uniqueEmails, initialSubject, initialBody]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const mailtoHref = buildMailtoUrl({
    bccEmails: selectedEmails,
    subject,
    body,
  });

  const mailtoLengthWarning = mailtoHref.length > 1800;

  const toggleEmail = (email: string) => {
    setSelectedEmails((prev) =>
      prev.includes(email) ? prev.filter((item) => item !== email) : [...prev, email]
    );
  };

  const handleCopy = async (text: string, field: 'emails' | 'body') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2200);
    } catch {
      setErrorMsg('Clipboard access was blocked by the browser.');
    }
  };

  const handleRegenerate = async () => {
    setRegenerating(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/draft-cover-letter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: title,
          cvProfile,
          jobs: jobs.slice(0, 8).map((j) => ({
            company: j.company,
            role: j.role,
            country: j.country,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not regenerate cover letter.');
      }
      if (data.subject) setSubject(data.subject);
      if (data.body) setBody(data.body);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to refresh draft.');
    } finally {
      setRegenerating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="gmail-draft-title"
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <h2
              id="gmail-draft-title"
              className="font-display text-base font-bold text-slate-900"
            >
              Email Draft &amp; BCC Recipients
            </h2>
            <p className="mt-0.5 truncate text-xs text-slate-500">
              {selectedEmails.length} of {uniqueEmails.length} HR email
              {uniqueEmails.length === 1 ? '' : 's'} selected
              {cvProfile ? ` · Tailored to ${cvProfile.fullName}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            aria-label="Close draft dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {errorMsg && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              {errorMsg}
            </div>
          )}

          {/* BCC recipients */}
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700">
                BCC Recipients
              </label>
              {uniqueEmails.length > 0 && (
                <div className="flex items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => setSelectedEmails(uniqueEmails)}
                    className="font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedEmails([])}
                    className="font-medium text-slate-500 hover:text-slate-800 hover:underline whitespace-nowrap shrink-0"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopy(selectedEmails.join(', '), 'emails')}
                    className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-slate-900 whitespace-nowrap shrink-0"
                  >
                    {copiedField === 'emails' ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-700" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy BCC
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>

            {uniqueEmails.length === 0 ? (
              <p className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-600">
                No direct HR email addresses were published in these results. You can still open the draft below and paste recipient emails manually.
              </p>
            ) : (
              <div className="max-h-28 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                <div className="flex flex-wrap gap-1.5">
                  {uniqueEmails.map((email) => {
                    const active = selectedEmails.includes(email);
                    return (
                      <button
                        key={email}
                        type="button"
                        onClick={() => toggleEmail(email)}
                        className={`rounded-md border px-2.5 py-1 font-mono text-xs transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'border-blue-200 bg-blue-50 text-blue-800'
                            : 'border-slate-200 bg-white text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {email}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Subject */}
          <div>
            <label
              htmlFor="draft-subject"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Subject
            </label>
            <input
              id="draft-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
          </div>

          {/* Body */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="draft-body"
                className="text-xs font-semibold text-slate-700"
              >
                Personalized Cover Letter
              </label>
              <button
                type="button"
                onClick={handleRegenerate}
                disabled={regenerating}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${regenerating ? 'animate-spin' : ''}`} />
                {regenerating ? 'Rewriting...' : 'Rewrite with AI'}
              </button>
            </div>
            <textarea
              id="draft-body"
              rows={9}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
            {mailtoLengthWarning && (
              <p className="mt-1.5 text-xs text-amber-700">
                This draft is long for some desktop email apps. If the body appears trimmed when launched, click Copy Letter below and paste it into Gmail.
              </p>
            )}
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <button
            type="button"
            onClick={() => handleCopy(body, 'body')}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 whitespace-nowrap shrink-0"
          >
            {copiedField === 'body' ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-700" />
                Copied Letter
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy Letter
              </>
            )}
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-lg px-4 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <a
              href={mailtoHref}
              onClick={() => {
                // Keep modal available briefly so user can copy fallback if needed
              }}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 whitespace-nowrap shrink-0"
            >
              <Mail className="h-3.5 w-3.5" />
              Open in Gmail / Mail App
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
