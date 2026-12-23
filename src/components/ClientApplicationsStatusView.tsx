import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Briefcase,
  Building2,
  Clock,
  Download,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { ClientJobApplication, PortalApplicationStatus, PortalUserPublic } from '../types';
import { getCountryFlag } from '../utils/countryFlags';

interface ClientApplicationsStatusViewProps {
  clientToken: string;
  clientUser: PortalUserPublic;
  onGoToSearch: () => void;
}

const STATUS_BADGE_CLASS: Record<PortalApplicationStatus, string> = {
  'Interested (Pending Admin Approval)': 'bg-amber-50 text-amber-800 border-amber-200',
  Applied: 'bg-blue-50 text-blue-700 border-blue-200',
  'Under Review': 'bg-indigo-50 text-indigo-700 border-indigo-200',
  'Interview Scheduled': 'bg-violet-50 text-violet-700 border-violet-200',
  'Selection Approved': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Eligible: 'bg-emerald-50 text-emerald-800 border-emerald-300',
  Rejected: 'bg-red-50 text-red-700 border-red-200',
};

export function ClientApplicationsStatusView({
  clientToken,
  clientUser,
  onGoToSearch,
}: ClientApplicationsStatusViewProps) {
  const [applications, setApplications] = useState<ClientJobApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [downloadingCv, setDownloadingCv] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const fetchApplications = useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        const res = await fetch('/api/client/applications', {
          headers: { Authorization: `Bearer ${clientToken}` },
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not load your applications.');
        const rows = Array.isArray(data.applications)
          ? (data.applications as ClientJobApplication[])
          : [];
        // Strictly display only records owned by the logged-in client ID
        setApplications(rows.filter((a) => a.portalUserId === clientUser.id));
        setErrorMsg('');
      } catch (err) {
        if (!silent) {
          setErrorMsg(err instanceof Error ? err.message : 'Failed to load applications.');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [clientToken, clientUser.id]
  );

  // Clear previous user's state immediately whenever account changes
  useEffect(() => {
    setApplications([]);
    setLoading(true);
    setErrorMsg('');
    void fetchApplications(false);
    const interval = setInterval(() => {
      void fetchApplications(true);
    }, 10000);
    return () => clearInterval(interval);
  }, [fetchApplications, clientUser.id]);

  const handleDownloadOwnCv = async () => {
    setDownloadingCv(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/client/me/cv', {
        headers: { Authorization: `Bearer ${clientToken}` },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Could not download your CV.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = clientUser.cvFileName || 'my-cv.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not download your CV.');
    } finally {
      setDownloadingCv(false);
    }
  };

  const appliedCount = applications.filter((a) => a.status === 'Applied').length;
  const positiveCount = applications.filter(
    (a) =>
      a.status === 'Interview Scheduled' ||
      a.status === 'Selection Approved' ||
      a.status === 'Eligible'
  ).length;
  const pendingCount = applications.filter(
    (a) => a.status === 'Interested (Pending Admin Approval)'
  ).length;

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-6xl space-y-6">
        {/* Executive Profile Header Banner */}
        <div className="hero-navy-surface relative overflow-hidden rounded-2xl p-6 text-white shadow-sm sm:p-7">
          <div className="subtle-dot-grid pointer-events-none absolute inset-0 opacity-35" />
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-200">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
                <span>Private Candidate Tracker</span>
              </div>
              <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                My Applications &amp; Status
              </h1>
              <p className="mt-1 text-xs text-slate-300 sm:text-sm">
                <span className="font-semibold text-white">{clientUser.fullName}</span>
                <span aria-hidden="true" className="mx-2 text-slate-500">·</span>
                <span>{clientUser.email}</span>
                <span aria-hidden="true" className="mx-2 text-slate-500">·</span>
                <span>CV: {clientUser.cvFileName || 'On file'}</span>
                <span aria-hidden="true" className="mx-2 text-slate-500">·</span>
                <span>Auto-syncs every 10s</span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleDownloadOwnCv()}
                disabled={downloadingCv}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white/12 px-3.5 text-xs font-semibold text-white ring-1 ring-white/20 transition-colors hover:bg-white/20 disabled:opacity-60 whitespace-nowrap"
              >
                {downloadingCv ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                My CV
              </button>
              <button
                type="button"
                onClick={() => void fetchApplications(false)}
                disabled={refreshing}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white/12 px-3.5 text-xs font-semibold text-white ring-1 ring-white/20 transition-colors hover:bg-white/20 disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                onClick={onGoToSearch}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white px-4 text-xs font-semibold text-slate-900 shadow-sm transition-colors hover:bg-blue-50 whitespace-nowrap"
              >
                <Search className="h-3.5 w-3.5 text-blue-700" />
                Find More Jobs
              </button>
            </div>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="text-xs font-medium text-slate-500">Total Requests</div>
            <div className="mt-1.5 font-display text-3xl font-bold text-slate-900 tabular-nums">
              {applications.length}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="text-xs font-medium text-slate-500">Pending Approval</div>
            <div className="mt-1.5 font-display text-3xl font-bold text-amber-600 tabular-nums">
              {pendingCount}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="text-xs font-medium text-slate-500">Submitted / Applied</div>
            <div className="mt-1.5 font-display text-3xl font-bold text-blue-600 tabular-nums">
              {appliedCount}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="text-xs font-medium text-slate-500">Interview / Approved</div>
            <div className="mt-1.5 font-display text-3xl font-bold text-emerald-600 tabular-nums">
              {positiveCount}
            </div>
          </div>
        </div>

        {errorMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Elevated Status Cards List */}
        {loading ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-white py-16 text-center shadow-sm">
            <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
            <p className="mt-3 text-xs font-medium text-slate-500">
              Loading your live application statuses...
            </p>
          </div>
        ) : applications.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-white px-6 py-16 text-center shadow-sm">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
              <Briefcase className="h-6 w-6" />
            </span>
            <h2 className="mt-4 font-display text-lg font-bold text-slate-900">
              No applications tracked yet
            </h2>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">
              Search for jobs in Global Job Search and click &ldquo;I&apos;m Interested&rdquo; on any matching position. Our agency team will review and apply on your behalf.
            </p>
            <button
              type="button"
              onClick={onGoToSearch}
              className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] px-5 text-xs font-semibold text-white shadow-sm transition-all hover:shadow-md"
            >
              <Search className="h-3.5 w-3.5" />
              Browse Global Jobs
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {applications.map((app) => {
              const badgeClass =
                STATUS_BADGE_CLASS[app.status] ||
                'bg-slate-50 text-slate-700 border-slate-200';
              return (
                <article
                  key={app.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition-all hover:border-blue-200 hover:shadow-md"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                          <span aria-hidden="true" className="text-base leading-none">
                            {getCountryFlag(app.country)}
                          </span>
                          <span className="truncate">{app.country || 'International'}</span>
                        </div>
                        <h3 className="mt-1.5 font-display text-base font-bold leading-snug text-slate-900">
                          {app.role}
                        </h3>
                        <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                          <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <span className="truncate font-medium">{app.company}</span>
                        </div>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${badgeClass}`}
                      >
                        {app.status}
                      </span>
                    </div>

                    {app.adminNotes && (
                      <div className="mt-4 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700 ring-1 ring-slate-200/70">
                        <div className="text-[11px] font-semibold text-slate-500">
                          Agency Update
                        </div>
                        <p className="mt-0.5 leading-relaxed">{app.adminNotes}</p>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-500 tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3 w-3 text-slate-400" />
                      Updated {new Date(app.updatedAt).toLocaleDateString()}
                    </span>
                    {!app.adminNotes && (
                      <span className="text-slate-400">Awaiting recruiter notes</span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
