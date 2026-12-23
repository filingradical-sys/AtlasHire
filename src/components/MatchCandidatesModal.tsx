import { useEffect, useMemo } from 'react';
import { FileEdit, Users, X } from 'lucide-react';
import { JobListing, RosterCandidate } from '../types';
import { rankCandidatesForJob } from '../utils/agencyUtils';

interface MatchCandidatesModalProps {
  isOpen: boolean;
  onClose: () => void;
  job: JobListing | null;
  roster: RosterCandidate[];
  onFormatAgencyCv: (candidate: RosterCandidate, job?: JobListing) => void;
  onOpenRosterTab: () => void;
}

export function MatchCandidatesModal({
  isOpen,
  onClose,
  job,
  roster,
  onFormatAgencyCv,
  onOpenRosterTab,
}: MatchCandidatesModalProps) {
  const ranked = useMemo(
    () => (job ? rankCandidatesForJob(job, roster) : []),
    [job, roster]
  );

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !job) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="match-candidates-title"
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-700">
              <Users className="h-3.5 w-3.5" />
              <span>Smart Candidate Matching</span>
            </div>
            <h2
              id="match-candidates-title"
              className="mt-0.5 truncate font-display text-base font-bold text-slate-900"
            >
              {job.role} — {job.company} ({job.country})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close matcher"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {roster.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center">
              <Users className="mx-auto h-7 w-7 text-slate-400" />
              <h3 className="mt-3 font-display text-sm font-bold text-slate-900">
                Your Candidate Roster is empty
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Upload CVs in bulk under the Candidate Roster tab to automatically rank top matches for any global job posting.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenRosterTab();
                }}
                className="mt-4 h-9 rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
              >
                Open Candidate Roster
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {ranked.slice(0, 8).map(({ candidate, score, reasons }) => (
                <div
                  key={candidate.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono text-[11px] font-semibold text-slate-500">
                        {candidate.candidateCode}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="font-semibold text-slate-900">
                        {candidate.fullName}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="text-slate-600">{candidate.status}</span>
                    </div>
                    <div className="mt-0.5 text-xs font-medium text-blue-700">
                      {candidate.jobTitle} · {candidate.yearsExperience}
                    </div>
                    <div className="mt-1.5 text-[11px] text-slate-500">
                      {reasons.join(' · ')}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <div
                        className={`font-mono text-base font-bold tabular-nums ${
                          score >= 75
                            ? 'text-emerald-700'
                            : score >= 50
                            ? 'text-blue-700'
                            : 'text-slate-700'
                        }`}
                      >
                        {score}%
                      </div>
                      <div className="text-[10px] text-slate-400">match</div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onFormatAgencyCv(candidate, job);
                      }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 whitespace-nowrap"
                    >
                      <FileEdit className="h-3.5 w-3.5" />
                      Format Agency CV
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
