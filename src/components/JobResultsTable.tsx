import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpDown,
  Bookmark,
  Building2,
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Mail,
  MessageSquareText,
  Search,
  ShieldCheck,
  ShieldOff,
  Table2,
  Users,
  X,
} from 'lucide-react';
import { CVProfile, GroundingSource, JobListing, VisaStatus } from '../types';
import { getCountryFlag } from '../utils/countryFlags';
import {
  buildDefaultCoverLetter,
  buildMailtoUrl,
  exportJobsToCsv,
  exportJobsToExcel,
  exportJobsToPdf,
  extractUniqueEmails,
  isValidEmail,
  safeExternalUrl,
} from '../utils/exportUtils';
import { GmailDraftModal } from './GmailDraftModal';

interface JobResultsTableProps {
  title: string;
  jobs: JobListing[];
  sources?: GroundingSource[];
  region?: string;
  visaOnlyDefault?: boolean;
  cvProfile: CVProfile | null;
  coverLetterSubject?: string;
  coverLetterBody?: string;
  savedJobIds: Set<string>;
  onToggleSaveJob: (job: JobListing) => void;
  onOpenVisaChecklist?: (country: string, role?: string) => void;
  onOpenInterviewPrep?: (job: JobListing) => void;
  onOpenMatchCandidates?: (job: JobListing) => void;
  isAdmin?: boolean;
  restrictedMode?: boolean;
  interestedKeys?: Set<string>;
  onMarkInterested?: (job: JobListing) => Promise<void> | void;
  showRemoveLabel?: boolean;
}

type SortField = 'company' | 'country' | 'role' | 'visaStatus';

const VISA_SORT_RANK: Record<VisaStatus, number> = {
  Sponsored: 1,
  'Work Permit Available': 2,
  'Verify With Employer': 3,
  'Not Sponsored': 4,
};

function VisaStatusLabel({ status }: { status: VisaStatus }) {
  if (status === 'Sponsored') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 whitespace-nowrap">
        <ShieldCheck className="h-3 w-3 shrink-0" />
        Sponsored
      </span>
    );
  }
  if (status === 'Work Permit Available') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 whitespace-nowrap">
        <ShieldCheck className="h-3 w-3 shrink-0" />
        Work Permit
      </span>
    );
  }
  if (status === 'Not Sponsored') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-red-700 whitespace-nowrap">
        <ShieldOff className="h-3 w-3 shrink-0" />
        Not Sponsored
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 whitespace-nowrap">
      <AlertCircle className="h-3 w-3 shrink-0" />
      Verify Status
    </span>
  );
}

export function JobResultsTable({
  title,
  jobs,
  sources,
  region,
  visaOnlyDefault = false,
  cvProfile,
  coverLetterSubject,
  coverLetterBody,
  savedJobIds,
  onToggleSaveJob,
  onOpenVisaChecklist,
  onOpenInterviewPrep,
  onOpenMatchCandidates,
  isAdmin = false,
  restrictedMode = false,
  interestedKeys,
  onMarkInterested,
  showRemoveLabel = false,
}: JobResultsTableProps) {
  const [submittingInterestId, setSubmittingInterestId] = useState<string | null>(null);
  const [tableSearch, setTableSearch] = useState('');
  const [localVisaOnly, setLocalVisaOnly] = useState(false);
  const [sortField, setSortField] = useState<SortField | null>(null);
  const [sortAsc, setSortAsc] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [draftOpen, setDraftOpen] = useState(false);

  const filteredJobs = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    let list = jobs.filter((job) => {
      if (
        localVisaOnly &&
        job.visaStatus !== 'Sponsored' &&
        job.visaStatus !== 'Work Permit Available'
      ) {
        return false;
      }
      if (!q) return true;
      return [
        job.company,
        job.country,
        job.city,
        job.role,
        job.experience,
        job.visaStatus,
        job.visaNote,
        job.salaryBenefits,
        job.hrEmail,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });

    if (sortField) {
      list = [...list].sort((a, b) => {
        if (sortField === 'visaStatus') {
          const diff =
            (VISA_SORT_RANK[a.visaStatus] ?? 9) - (VISA_SORT_RANK[b.visaStatus] ?? 9);
          return sortAsc ? diff : -diff;
        }
        const av = (a[sortField] || '').toLowerCase();
        const bv = (b[sortField] || '').toLowerCase();
        return sortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
      });
    }
    return list;
  }, [jobs, tableSearch, localVisaOnly, sortField, sortAsc]);

  const uniqueEmails = useMemo(() => extractUniqueEmails(filteredJobs), [filteredJobs]);
  const visaFriendlyCount = useMemo(
    () =>
      filteredJobs.filter(
        (j) => j.visaStatus === 'Sponsored' || j.visaStatus === 'Work Permit Available'
      ).length,
    [filteredJobs]
  );

  // Determine most common country for the Visa & Document Checklist shortcut
  const primaryCountry = useMemo(() => {
    const counts = new Map<string, number>();
    for (const j of filteredJobs) {
      const c = (j.country || '').trim();
      if (!c) continue;
      counts.set(c, (counts.get(c) || 0) + 1);
    }
    let best = region && region !== 'Global' ? region : '';
    let max = 0;
    for (const [country, count] of counts.entries()) {
      if (count > max) {
        max = count;
        best = country;
      }
    }
    return best || 'United Kingdom';
  }, [filteredJobs, region]);

  const defaultDraft = useMemo(
    () => buildDefaultCoverLetter(title, cvProfile),
    [title, cvProfile]
  );
  const finalSubject = coverLetterSubject || defaultDraft.subject;
  const finalBody = coverLetterBody || defaultDraft.body;

  const quickMailtoUrl = useMemo(
    () =>
      buildMailtoUrl({
        bccEmails: uniqueEmails,
        subject: finalSubject,
        body: finalBody,
      }),
    [uniqueEmails, finalSubject, finalBody]
  );

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc((prev) => !prev);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  const flashNotice = (msg: string) => {
    setExportNotice(msg);
    setTimeout(() => setExportNotice(null), 2600);
  };

  const handleCopyText = async (value: string, key: string, noticeText?: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      if (noticeText) flashNotice(noticeText);
      setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      flashNotice('Clipboard unavailable — please copy manually.');
    }
  };

  // Strictly restricted Searcher/Client view: ONLY Company Name, Country, Job Position + "I'm Interested"
  if (restrictedMode && !isAdmin) {
    return (
      <div className="mt-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-600">
          <span className="font-semibold text-slate-900 tabular-nums">
            {jobs.length} {jobs.length === 1 ? 'matching position' : 'matching positions'}
          </span>
          <span className="text-xs text-slate-500">
            Select &ldquo;I&apos;m Interested&rdquo; to request dedicated agency representation
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
          {jobs.map((job) => {
            const key = `${job.company.toLowerCase()}::${job.role.toLowerCase()}`;
            const isInterested = Boolean(interestedKeys?.has(key));
            const isBusy = submittingInterestId === job.id;
            return (
              <article
                key={job.id}
                className="group flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition-all hover:border-blue-200 hover:shadow-md"
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                    <span aria-hidden="true" className="text-base leading-none">
                      {getCountryFlag(job.country)}
                    </span>
                    <span className="truncate">{job.country || 'International'}</span>
                  </div>
                  <h3 className="mt-2 font-display text-base font-bold leading-snug text-slate-900 group-hover:text-blue-900">
                    {job.role}
                  </h3>
                  <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-600">
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="truncate font-medium">{job.company}</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100">
                  {isInterested ? (
                    <span className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-700">
                      <Check className="h-3.5 w-3.5" />
                      Interested · Pending Approval
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy || !onMarkInterested}
                      onClick={async () => {
                        if (!onMarkInterested) return;
                        setSubmittingInterestId(job.id);
                        try {
                          await onMarkInterested(job);
                        } finally {
                          setSubmittingInterestId(null);
                        }
                      }}
                      className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] px-4 text-xs font-semibold text-white shadow-sm transition-all hover:from-blue-600 hover:to-blue-800 hover:shadow-md disabled:opacity-60 whitespace-nowrap"
                    >
                      {isBusy ? (
                        'Submitting...'
                      ) : (
                        <>
                          I&apos;m Interested
                          <ArrowRight className="h-3.5 w-3.5" />
                        </>
                      )}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="mt-5 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
      {/* Table toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
          <span className="font-semibold text-slate-900 tabular-nums">
            {filteredJobs.length} {filteredJobs.length === 1 ? 'role' : 'roles'}
          </span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span className="tabular-nums">
            {visaFriendlyCount} visa/permit friendly
          </span>
          {isAdmin && (
            <>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="tabular-nums">
                {uniqueEmails.length} HR {uniqueEmails.length === 1 ? 'email' : 'emails'}
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
              placeholder="Filter rows..."
              className="h-8 w-44 rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-7 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              aria-label="Filter job rows"
            />
            {tableSearch && (
              <button
                type="button"
                onClick={() => setTableSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                aria-label="Clear table filter"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setLocalVisaOnly((prev) => !prev)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              localVisaOnly
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Visa / Permit Only
          </button>
        </div>
      </div>

      {/* Horizontal scroll table */}
      <div className="table-scroll overflow-x-auto">
        <table className="w-full min-w-[1160px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold text-slate-600">
              <th className="py-2.5 pl-4 pr-3">
                <button
                  type="button"
                  onClick={() => handleSort('company')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                >
                  Company / Employer
                  <ArrowUpDown className="h-3 w-3 text-slate-400" />
                </button>
              </th>
              <th className="px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => handleSort('country')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                >
                  Country &amp; City
                  <ArrowUpDown className="h-3 w-3 text-slate-400" />
                </button>
              </th>
              <th className="px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => handleSort('role')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                >
                  Job Role
                  <ArrowUpDown className="h-3 w-3 text-slate-400" />
                </button>
              </th>
              <th className="px-3 py-2.5 whitespace-nowrap">Experience</th>
              <th className="px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => handleSort('visaStatus')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                >
                  Visa Sponsorship
                  <ArrowUpDown className="h-3 w-3 text-slate-400" />
                </button>
              </th>
              <th className="px-3 py-2.5 whitespace-nowrap">Salary / Benefits</th>
              <th className="px-3 py-2.5 whitespace-nowrap">HR Email</th>
              <th className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredJobs.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-4 py-10 text-center text-sm text-slate-500"
                >
                  No jobs match your current table filter.{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setTableSearch('');
                      setLocalVisaOnly(false);
                    }}
                    className="font-semibold text-blue-700 hover:underline"
                  >
                    Reset filters
                  </button>
                </td>
              </tr>
            ) : (
              filteredJobs.map((job) => {
                const safeUrl = safeExternalUrl(job.applyUrl);
                const validEmail = isValidEmail(job.hrEmail) ? job.hrEmail.trim() : '';
                const isSaved = savedJobIds.has(job.id);
                const locationText = [job.country, job.city].filter(Boolean).join(', ');

                return (
                  <tr
                    key={job.id}
                    className="align-top transition-colors hover:bg-slate-50/75"
                  >
                    <td className="py-3 pl-4 pr-3">
                      <div className="flex items-start gap-2">
                        <button
                          type="button"
                          onClick={() => onToggleSaveJob(job)}
                          className={`mt-0.5 shrink-0 rounded p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                            isSaved
                              ? 'text-blue-700 hover:text-blue-900'
                              : 'text-slate-300 hover:text-slate-600'
                          }`}
                          title={
                            isSaved || showRemoveLabel ? 'Remove from My Applications' : 'Save Job'
                          }
                          aria-label={
                            isSaved || showRemoveLabel
                              ? `Remove ${job.role} at ${job.company}`
                              : `Save Job: ${job.role} at ${job.company}`
                          }
                        >
                          <Bookmark
                            className="h-3.5 w-3.5"
                            fill={isSaved ? 'currentColor' : 'none'}
                          />
                        </button>
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900">{job.company}</div>
                          {job.sourceLabel && (
                            <div className="mt-0.5 text-[11px] text-slate-500">
                              {job.sourceLabel}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="px-3 py-3.5 text-slate-700">
                      <div className="flex items-center gap-1.5 font-medium text-slate-900">
                        <span aria-hidden="true" className="text-sm leading-none">
                          {getCountryFlag(job.country)}
                        </span>
                        <span>{job.country}</span>
                      </div>
                      {job.city && (
                        <div className="mt-0.5 pl-5 text-[11px] text-slate-500">{job.city}</div>
                      )}
                      {!locationText && <span className="text-slate-400">International</span>}
                    </td>

                    <td className="px-3 py-3">
                      <div className="font-medium text-slate-900">{job.role}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                        <span>{job.employmentType || 'Full-time'}</span>
                        {job.postedDate && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{job.postedDate}</span>
                          </>
                        )}
                      </div>
                    </td>

                    <td className="px-3 py-3 text-slate-700 tabular-nums">
                      {job.experience || 'Not specified'}
                    </td>

                    <td className="max-w-[190px] px-3 py-3">
                      <VisaStatusLabel status={job.visaStatus} />
                      {job.visaNote && (
                        <div className="mt-1 text-[11px] leading-snug text-slate-500">
                          {job.visaNote}
                        </div>
                      )}
                    </td>

                    <td className="max-w-[180px] px-3 py-3 text-slate-700 tabular-nums">
                      {job.salaryBenefits || 'Not disclosed'}
                    </td>

                    <td className="px-3 py-3">
                      {!isAdmin ? (
                        <span className="text-[11px] text-slate-400">
                          Recruiter only
                        </span>
                      ) : validEmail ? (
                        <div className="flex items-center gap-1.5">
                          <a
                            href={`mailto:${encodeURIComponent(validEmail)}?subject=${encodeURIComponent(
                              `Application: ${job.role}`
                            )}`}
                            className="font-mono text-[11px] text-blue-700 hover:underline break-all"
                          >
                            {validEmail}
                          </a>
                          <button
                            type="button"
                            onClick={() => handleCopyText(validEmail, `email-${job.id}`)}
                            className="shrink-0 rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                            title="Copy HR email"
                            aria-label={`Copy ${validEmail}`}
                          >
                            {copiedKey === `email-${job.id}` ? (
                              <Check className="h-3 w-3 text-emerald-700" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">Apply via portal</span>
                      )}
                    </td>

                    <td className="py-3 pl-3 pr-4">
                      <div className="flex flex-col items-end gap-1.5">
                        <div className="flex items-center gap-1.5">
                          {safeUrl ? (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-800 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 whitespace-nowrap shrink-0"
                            >
                              Apply
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : (
                            <span className="text-[11px] text-slate-400">No link</span>
                          )}
                          <button
                            type="button"
                            onClick={() => onToggleSaveJob(job)}
                            className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                              isSaved
                                ? 'border-blue-200 bg-blue-50 text-blue-800'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {isSaved ? 'Saved' : 'Save Job'}
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {onOpenInterviewPrep && (
                            <button
                              type="button"
                              onClick={() => onOpenInterviewPrep(job)}
                              className="inline-flex h-6 items-center gap-1 rounded px-1.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100 hover:text-blue-800 whitespace-nowrap"
                              title="Prepare for Interview"
                            >
                              <MessageSquareText className="h-3 w-3" />
                              Prep
                            </button>
                          )}
                          {isAdmin && onOpenMatchCandidates && (
                            <button
                              type="button"
                              onClick={() => onOpenMatchCandidates(job)}
                              className="inline-flex h-6 items-center gap-1 rounded px-1.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100 hover:text-blue-800 whitespace-nowrap"
                              title="Match My Candidates"
                            >
                              <Users className="h-3 w-3" />
                              Match My Candidates
                            </button>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Action Bar below every table */}
      <div className="border-t border-slate-200 bg-slate-50/80 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (filteredJobs.length === 0) return;
              const rows = isAdmin
                ? filteredJobs
                : filteredJobs.map((j) => ({ ...j, hrEmail: '' }));
              exportJobsToExcel(rows, title);
              flashNotice(`Downloaded Excel workbook (${rows.length} roles).`);
            }}
            disabled={filteredJobs.length === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:border-slate-300 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
            Download Excel (.xlsx)
          </button>

          <button
            type="button"
            onClick={() => {
              if (filteredJobs.length === 0) return;
              const rows = isAdmin
                ? filteredJobs
                : filteredJobs.map((j) => ({ ...j, hrEmail: '' }));
              exportJobsToCsv(rows, title);
              flashNotice(`Downloaded Google Sheets CSV (${rows.length} roles).`);
            }}
            disabled={filteredJobs.length === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:border-slate-300 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Table2 className="h-3.5 w-3.5 text-blue-700" />
            Download Google Sheets (.csv)
          </button>

          <button
            type="button"
            onClick={() => {
              if (filteredJobs.length === 0) return;
              const rows = isAdmin
                ? filteredJobs
                : filteredJobs.map((j) => ({ ...j, hrEmail: '' }));
              exportJobsToPdf(rows, title, {
                region,
                visaOnly: visaOnlyDefault || localVisaOnly,
                cvProfile,
              });
              flashNotice(`Downloaded formatted PDF report (${rows.length} roles).`);
            }}
            disabled={filteredJobs.length === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:border-slate-300 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <FileText className="h-3.5 w-3.5 text-rose-700" />
            Download PDF
          </button>

          {onOpenVisaChecklist && (
            <button
              type="button"
              onClick={() =>
                onOpenVisaChecklist(primaryCountry, filteredJobs[0]?.role || title)
              }
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Visa &amp; Document Checklist
            </button>
          )}

          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() =>
                  handleCopyText(
                    uniqueEmails.join(', '),
                    'all-emails',
                    `Copied ${uniqueEmails.length} HR email${uniqueEmails.length === 1 ? '' : 's'} to clipboard.`
                  )
                }
                disabled={uniqueEmails.length === 0}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:border-slate-300 hover:bg-slate-100 disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                {copiedKey === 'all-emails' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-700" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-slate-600" />
                )}
                {copiedKey === 'all-emails'
                  ? 'Copied HR Emails'
                  : `Copy All HR Emails (${uniqueEmails.length})`}
              </button>

              <div className="flex items-center gap-1.5 sm:ml-auto">
                <button
                  type="button"
                  onClick={() => setDraftOpen(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  Preview Draft
                </button>
                <a
                  href={quickMailtoUrl}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Draft &amp; Open in Gmail
                </a>
              </div>
            </>
          )}
        </div>

        {exportNotice && (
          <p className="mt-2 text-xs font-medium text-emerald-700">{exportNotice}</p>
        )}
      </div>

      {/* Grounded search source links */}
      {sources && sources.length > 0 && (
        <div className="border-t border-slate-100 bg-white px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500">
            <span className="font-semibold text-slate-700">Sources:</span>
            {sources.slice(0, 6).map((source, idx) => {
              const safeUrl = safeExternalUrl(source.url);
              if (!safeUrl) return null;
              let label = source.title || '';
              if (!label) {
                try {
                  label = new URL(safeUrl).hostname.replace(/^www\./, '');
                } catch {
                  label = `Source ${idx + 1}`;
                }
              }
              return (
                <a
                  key={safeUrl}
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-slate-600 hover:text-blue-700 hover:underline max-w-[180px] truncate"
                >
                  <span className="truncate">{label}</span>
                  <ExternalLink className="h-2.5 w-2.5 shrink-0 text-slate-400" />
                </a>
              );
            })}
          </div>
        </div>
      )}

      {isAdmin && (
        <GmailDraftModal
          isOpen={draftOpen}
          onClose={() => setDraftOpen(false)}
          title={title}
          jobs={filteredJobs}
          initialSubject={finalSubject}
          initialBody={finalBody}
          cvProfile={cvProfile}
        />
      )}
    </div>
  );
}
