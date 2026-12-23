import { useMemo, useState } from 'react';
import {
  Bookmark,
  ExternalLink,
  FileSpreadsheet,
  MessageSquareText,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { ApplicationStatus, JobListing } from '../types';
import { exportApplicationsTrackerToExcel } from '../utils/agencyUtils';
import { safeExternalUrl } from '../utils/exportUtils';

interface MyApplicationsViewProps {
  jobs: JobListing[];
  onUpdateJobStatus: (jobId: string, status: ApplicationStatus) => void;
  onUpdateJobNotes: (jobId: string, notes: string) => void;
  onRemoveJob: (jobId: string) => void;
  onClearAll: () => void;
  onGoToSearch: () => void;
  onOpenInterviewPrep: (job: JobListing) => void;
  onOpenMatchCandidates: (job: JobListing) => void;
}

const STATUS_OPTIONS: ApplicationStatus[] = [
  'Saved',
  'Applied',
  'Interviewing',
  'Offer',
];

const STATUS_TEXT_CLASS: Record<ApplicationStatus, string> = {
  Saved: 'text-slate-700 border-slate-200 bg-slate-50',
  Applied: 'text-blue-800 border-blue-200 bg-blue-50',
  Interviewing: 'text-amber-800 border-amber-200 bg-amber-50',
  Offer: 'text-emerald-800 border-emerald-200 bg-emerald-50',
};

export function MyApplicationsView({
  jobs,
  onUpdateJobStatus,
  onUpdateJobNotes,
  onRemoveJob,
  onClearAll,
  onGoToSearch,
  onOpenInterviewPrep,
  onOpenMatchCandidates,
}: MyApplicationsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ApplicationStatus>('All');
  const [notice, setNotice] = useState('');

  const counts = useMemo(() => {
    const map: Record<ApplicationStatus, number> = {
      Saved: 0,
      Applied: 0,
      Interviewing: 0,
      Offer: 0,
    };
    for (const j of jobs) {
      const s = j.applicationStatus || 'Saved';
      map[s] = (map[s] || 0) + 1;
    }
    return map;
  }, [jobs]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return jobs.filter((job) => {
      const st = job.applicationStatus || 'Saved';
      if (statusFilter !== 'All' && st !== statusFilter) return false;
      if (!q) return true;
      return [job.company, job.role, job.country, job.city, job.notes || '']
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [jobs, searchQuery, statusFilter]);

  const handleExport = () => {
    if (filtered.length === 0) return;
    exportApplicationsTrackerToExcel(filtered);
    setNotice(`Exported ${filtered.length} tracked application${filtered.length === 1 ? '' : 's'} to Excel.`);
    setTimeout(() => setNotice(''), 2800);
  };

  return (
    <div className="mx-auto w-full max-w-[1340px] px-4 py-6 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            My Applications
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Track bookmarked roles from saved to offer stage, prepare for interviews, and export your full tracker to Excel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            disabled={filtered.length === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export Tracker to Excel
          </button>
          {jobs.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear All
            </button>
          )}
        </div>
      </div>

      {notice && (
        <p className="mt-3 text-xs font-semibold text-emerald-700">{notice}</p>
      )}

      {jobs.length === 0 ? (
        <div className="mt-8 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-20 text-center">
          <Bookmark className="h-7 w-7 text-slate-400" />
          <h2 className="mt-3 font-display text-base font-bold text-slate-900">
            No saved applications yet
          </h2>
          <p className="mt-1 max-w-sm text-xs text-slate-500">
            Click Save Job on any search result in Global Job Search to track your application progress here.
          </p>
          <button
            type="button"
            onClick={onGoToSearch}
            className="mt-5 inline-flex h-9 items-center gap-2 rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <Search className="h-3.5 w-3.5" />
            Go to Global Job Search
          </button>
        </div>
      ) : (
        <>
          {/* Filter + summary strip */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setStatusFilter('All')}
                className={`h-8 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === 'All'
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                All <span className="ml-1 font-mono tabular-nums">{jobs.length}</span>
              </button>
              {STATUS_OPTIONS.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`h-8 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                    statusFilter === st
                      ? 'border-blue-700 bg-blue-700 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {st} <span className="ml-1 font-mono tabular-nums">{counts[st]}</span>
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search company, role, notes..."
                className="h-8 w-56 rounded-lg border border-slate-200 bg-white pl-8 pr-7 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  aria-label="Clear filter"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Tracker Table */}
          <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="table-scroll overflow-x-auto">
              <table className="w-full min-w-[1040px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="py-2.5 pl-4 pr-3">Status</th>
                    <th className="px-3 py-2.5">Company &amp; Role</th>
                    <th className="px-3 py-2.5">Location</th>
                    <th className="px-3 py-2.5">Visa &amp; Salary</th>
                    <th className="px-3 py-2.5">Notes</th>
                    <th className="py-2.5 pl-3 pr-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                        No applications match this filter.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((job) => {
                      const currentStatus: ApplicationStatus =
                        job.applicationStatus || 'Saved';
                      const safeUrl = safeExternalUrl(job.applyUrl);
                      return (
                        <tr
                          key={job.id}
                          className="align-top transition-colors hover:bg-slate-50/75"
                        >
                          <td className="py-3 pl-4 pr-3">
                            <select
                              value={currentStatus}
                              onChange={(e) =>
                                onUpdateJobStatus(
                                  job.id,
                                  e.target.value as ApplicationStatus
                                )
                              }
                              aria-label={`Application status for ${job.role} at ${job.company}`}
                              className={`h-8 rounded-md border px-2 text-xs font-semibold focus:border-blue-600 focus:outline-none ${STATUS_TEXT_CLASS[currentStatus]}`}
                            >
                              {STATUS_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                            {job.savedAt && (
                              <div className="mt-1 font-mono text-[10px] text-slate-400 tabular-nums">
                                {new Date(job.savedAt).toLocaleDateString()}
                              </div>
                            )}
                          </td>

                          <td className="px-3 py-3">
                            <div className="font-semibold text-slate-900">
                              {job.role}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-600">
                              {job.company}
                            </div>
                          </td>

                          <td className="px-3 py-3 text-slate-700">
                            <div>{job.country}</div>
                            {job.city && (
                              <div className="mt-0.5 text-[11px] text-slate-500">
                                {job.city}
                              </div>
                            )}
                          </td>

                          <td className="max-w-[200px] px-3 py-3">
                            <div className="font-medium text-slate-800">
                              {job.visaStatus}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                              {job.salaryBenefits}
                            </div>
                          </td>

                          <td className="px-3 py-3">
                            <input
                              type="text"
                              value={job.notes || ''}
                              onChange={(e) => onUpdateJobNotes(job.id, e.target.value)}
                              placeholder="Add interview date or note..."
                              className="h-8 w-48 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                            />
                          </td>

                          <td className="py-3 pl-3 pr-4">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => onOpenInterviewPrep(job)}
                                className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 whitespace-nowrap"
                                title="Prepare for Interview"
                              >
                                <MessageSquareText className="h-3 w-3" />
                                Prep
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenMatchCandidates(job)}
                                className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 whitespace-nowrap"
                                title="Match My Candidates"
                              >
                                <Users className="h-3 w-3" />
                                Match
                              </button>
                              {safeUrl && (
                                <a
                                  href={safeUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                                >
                                  Apply
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => onRemoveJob(job.id)}
                                className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-700"
                                aria-label={`Remove ${job.role}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
