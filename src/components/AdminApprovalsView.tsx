import { useCallback, useEffect, useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  Loader2,
  Mail,
  MessageCircle,
  Plus,
  RefreshCw,
  Rocket,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  AdminJobApplication,
  AgencyBranding,
  PORTAL_APPLICATION_STATUSES,
  PortalApplicationStatus,
  PortalUserPublic,
} from '../types';
import { buildMailtoUrl, safeExternalUrl } from '../utils/exportUtils';
import { AdminLeadsPanel } from './AdminLeadsPanel';
import { AdminRegisteredUsersPanel } from './AdminRegisteredUsersPanel';
import { loadFallbackPortalInquiries } from './PortalPricing';

interface AdminApprovalsViewProps {
  adminToken: string;
  agencyBranding: AgencyBranding;
}

function downloadTailoredPdfForClient(app: AdminJobApplication, branding: AgencyBranding) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const margin = 44;
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - margin * 2;
  let y = 52;

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 86, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(app.clientName || 'Candidate', margin, 40);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.text(
    `${app.clientJobTitle || app.role}  ·  ${app.clientYearsExperience || 'Experienced'}`,
    margin,
    60
  );

  doc.setFontSize(9);
  const contactLine = branding.blindCvMode && branding.agencyName
    ? [branding.agencyName, branding.agencyEmail, branding.agencyPhone, branding.agencyWebsite]
        .filter(Boolean)
        .join('  |  ')
    : [app.clientEmail, app.clientPhone].filter(Boolean).join('  |  ');
  if (contactLine) {
    doc.text(contactLine, margin, 75);
  }

  y = 116;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('TARGET POSITION', margin, y);
  y += 16;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `${app.role} at ${app.company}${app.country ? ` (${app.country})` : ''}`,
    margin,
    y
  );
  y += 24;

  if (app.clientSkills.length > 0) {
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('CORE SKILLS & QUALIFICATIONS', margin, y);
    y += 16;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(51, 65, 85);
    const skillLines = doc.splitTextToSize(app.clientSkills.join('  •  '), contentWidth);
    doc.text(skillLines, margin, y);
    y += skillLines.length * 14 + 14;
  }

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('EXPERIENCE & PROFILE SUMMARY', margin, y);
  y += 16;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(51, 65, 85);
  const digest =
    app.clientParsedCvText ||
    `Pre-screened ${app.clientJobTitle || app.role} candidate with ${app.clientYearsExperience || 'relevant'} experience.`;
  const summaryLines = doc.splitTextToSize(digest, contentWidth);
  for (const line of summaryLines) {
    if (y > 780) {
      doc.addPage();
      y = 48;
    }
    doc.text(line, margin, y);
    y += 14;
  }

  if (branding.agencyName) {
    y += 24;
    if (y > 760) {
      doc.addPage();
      y = 48;
    }
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, pageWidth - margin, y);
    y += 16;
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Represented by ${branding.agencyName}${branding.agencyEmail ? ` · ${branding.agencyEmail}` : ''}${branding.agencyPhone ? ` · ${branding.agencyPhone}` : ''}`,
      margin,
      y
    );
  }

  const slug = `${app.clientName}-${app.role}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50);
  doc.save(`${slug}-cv.pdf`);
}

export function AdminApprovalsView({
  adminToken,
  agencyBranding,
}: AdminApprovalsViewProps) {
  const [activeTab, setActiveTab] = useState<'applications' | 'users' | 'leads'>('applications');
  const [leadCount, setLeadCount] = useState<number>(0);
  const [recentlyUpdatedIds, setRecentlyUpdatedIds] = useState<Set<string>>(new Set());
  const [applications, setApplications] = useState<AdminJobApplication[]>([]);
  const [portalUsers, setPortalUsers] = useState<PortalUserPublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [toast, setToast] = useState('');
  const [filterText, setFilterText] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  // Email modal state
  const [emailModalApp, setEmailModalApp] = useState<AdminJobApplication | null>(null);
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailTo, setEmailTo] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [copiedEmail, setCopiedEmail] = useState(false);

  // Manual application modal state
  const [manualOpen, setManualOpen] = useState(false);
  const [manualSubmitting, setManualSubmitting] = useState(false);
  const [manualForm, setManualForm] = useState({
    portalUserId: '',
    company: '',
    country: '',
    city: '',
    role: '',
    hrEmail: '',
    applyUrl: '',
    salaryBenefits: '',
    status: 'Applied' as PortalApplicationStatus,
    adminNotes: '',
  });

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2800);
  };

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [appsRes, usersRes] = await Promise.all([
        fetch('/api/admin/applications', {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
        fetch('/api/admin/portal-users', {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      ]);
      const appsJson = await appsRes.json();
      const usersJson = await usersRes.json();
      if (!appsRes.ok) throw new Error(appsJson.error || 'Could not load applications.');
      const appsList = Array.isArray(appsJson.applications)
        ? (appsJson.applications as AdminJobApplication[])
        : [];
      setApplications(appsList);
      setNotesDraft(
        Object.fromEntries(appsList.map((a) => [a.id, a.adminNotes || '']))
      );
      if (usersRes.ok && Array.isArray(usersJson.users)) {
        const usersList = usersJson.users as PortalUserPublic[];
        setPortalUsers(usersList);
        setManualForm((prev) => ({
          ...prev,
          portalUserId: prev.portalUserId || usersList[0]?.id || '',
        }));
      }
      // Best-effort B2B lead badge count
      try {
        const leadsRes = await fetch('/api/admin/portal-inquiries', {
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        const localFallbacks = loadFallbackPortalInquiries();
        if (leadsRes.ok) {
          const leadsJson = await leadsRes.json();
          const serverLeads = Array.isArray(leadsJson.inquiries)
            ? (leadsJson.inquiries as Array<{ id: string }>)
            : [];
          const seen = new Set(serverLeads.map((l) => l.id));
          setLeadCount(
            serverLeads.length + localFallbacks.filter((l) => !seen.has(l.id)).length
          );
        } else {
          setLeadCount(localFallbacks.length);
        }
      } catch {
        setLeadCount(loadFallbackPortalInquiries().length);
      }
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load admin approvals.');
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const filteredApps = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return applications.filter((a) => {
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (!q) return true;
      return [a.clientName, a.clientEmail, a.company, a.country, a.role, a.hrEmail, a.adminNotes]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [applications, filterText, statusFilter]);

  const updateApplication = async (
    id: string,
    patch: { status?: PortalApplicationStatus; adminNotes?: string; hrEmail?: string }
  ) => {
    setSavingId(id);
    try {
      const res = await fetch(`/api/admin/applications/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not update status.');
      setApplications((prev) =>
        prev.map((a) =>
          a.id === id
            ? {
                ...a,
                ...(patch.status ? { status: patch.status } : {}),
                ...(typeof patch.adminNotes === 'string' ? { adminNotes: patch.adminNotes } : {}),
                ...(typeof patch.hrEmail === 'string' ? { hrEmail: patch.hrEmail } : {}),
                updatedAt: new Date().toISOString(),
              }
            : a
        )
      );
      if (patch.status) {
        setRecentlyUpdatedIds((prev) => {
          const next = new Set(prev);
          next.add(id);
          return next;
        });
      }
      showToast(
        patch.status ? `Status updated to "${patch.status}". Use Send WhatsApp Update to notify client.` : 'Application updated.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setSavingId(null);
    }
  };

  const handleDeleteApp = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/applications/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error('Could not delete application.');
      setApplications((prev) => prev.filter((a) => a.id !== id));
      showToast('Application removed.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleOpenEmailModal = async (app: AdminJobApplication) => {
    setEmailModalApp(app);
    setEmailTo(app.hrEmail || '');
    setEmailSubject('');
    setEmailBody('');
    setEmailLoading(true);
    setCopiedEmail(false);
    try {
      const res = await fetch(
        `/api/admin/applications/${encodeURIComponent(app.id)}/draft-email`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ agencyBranding }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate cover email.');
      setEmailTo(data.toEmail || app.hrEmail || '');
      setEmailSubject(data.subject || '');
      setEmailBody(data.body || '');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Email generation failed.');
    } finally {
      setEmailLoading(false);
    }
  };

  const handleDownloadOriginalCv = async (portalUserId: string, fileName: string) => {
    try {
      const res = await fetch(
        `/api/admin/portal-users/${encodeURIComponent(portalUserId)}/cv`,
        { headers: { Authorization: `Bearer ${adminToken}` } }
      );
      if (!res.ok) throw new Error('CV download failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName || 'client-cv.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast(`Downloaded ${fileName || 'client CV'}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not download CV.');
    }
  };

  const handleCreateManualApp = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualSubmitting(true);
    try {
      const res = await fetch('/api/admin/applications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(manualForm),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not create application.');
      const created = json.application as AdminJobApplication;
      setApplications((prev) => [created, ...prev]);
      setNotesDraft((prev) => ({ ...prev, [created.id]: created.adminNotes || '' }));
      setManualOpen(false);
      setManualForm((prev) => ({
        ...prev,
        company: '',
        country: '',
        city: '',
        role: '',
        hrEmail: '',
        applyUrl: '',
        salaryBenefits: '',
        adminNotes: '',
      }));
      showToast('Manual application added and synced to client tracker.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Manual application failed.');
    } finally {
      setManualSubmitting(false);
    }
  };

  const pendingCount = applications.filter(
    (a) => a.status === 'Interested (Pending Admin Approval)'
  ).length;
  const appliedCount = applications.filter((a) => a.status === 'Applied').length;
  const approvedCount = applications.filter(
    (a) => a.status === 'Selection Approved' || a.status === 'Eligible'
  ).length;

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-[1380px] space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Admin Applications &amp; Approvals
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Review client interest requests, generate on-behalf-of cover emails with CV download, and sync live application statuses.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {activeTab === 'applications' && (
              <>
                <button
                  type="button"
                  onClick={() => void fetchAll()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={() => setManualOpen(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Admin Add Manual Application
                </button>
              </>
            )}
          </div>
        </div>

        {/* Segmented Admin Sub-Navigation */}
        <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200/80 bg-slate-100/90 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab('applications')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 transition-all whitespace-nowrap ${
              activeTab === 'applications'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>Client Applications</span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 tabular-nums">
              {applications.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 transition-all whitespace-nowrap ${
              activeTab === 'users'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="h-3.5 w-3.5 text-emerald-600" />
            <span>Registered Users</span>
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[11px] text-emerald-700 tabular-nums">
              {portalUsers.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('leads')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 transition-all whitespace-nowrap ${
              activeTab === 'leads'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Rocket className="h-3.5 w-3.5 text-blue-600" />
            <span>B2B Portal Leads</span>
            <span className="rounded-full bg-blue-50 px-2 py-0.5 font-mono text-[11px] text-blue-700 tabular-nums">
              {leadCount}
            </span>
          </button>
        </div>

        {activeTab === 'leads' ? (
          <AdminLeadsPanel adminToken={adminToken} onCountChange={setLeadCount} />
        ) : activeTab === 'users' ? (
          <AdminRegisteredUsersPanel
            adminToken={adminToken}
            users={portalUsers}
            loading={loading}
            onRefresh={fetchAll}
            onDownloadCv={handleDownloadOriginalCv}
          />
        ) : (
          <>
        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-[11px] font-semibold text-slate-500">Registered Clients</div>
            <div className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
              {portalUsers.length}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-[11px] font-semibold text-slate-500">Pending Approval</div>
            <div className="mt-1 font-display text-2xl font-bold text-amber-700 tabular-nums">
              {pendingCount}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-[11px] font-semibold text-slate-500">Applied</div>
            <div className="mt-1 font-display text-2xl font-bold text-blue-700 tabular-nums">
              {appliedCount}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-[11px] font-semibold text-slate-500">Approved / Eligible</div>
            <div className="mt-1 font-display text-2xl font-bold text-emerald-700 tabular-nums">
              {approvedCount}
            </div>
          </div>
        </div>

        {toast && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
            {toast}
          </div>
        )}

        {errorMsg && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {errorMsg}
            </span>
            <button type="button" onClick={() => setErrorMsg('')}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Filter bar */}
        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Search client, company, position, country, or HR email..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value="ALL">All Statuses ({applications.length})</option>
            {PORTAL_APPLICATION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        {/* Table */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-blue-700" />
              <p className="mt-2 text-xs text-slate-500">Loading applications...</p>
            </div>
          ) : filteredApps.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500">
              No client applications match this filter yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1160px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="py-3 pl-4 pr-3">Client / Jobseeker</th>
                    <th className="px-3 py-3">Employer &amp; Role</th>
                    <th className="px-3 py-3">Hidden HR Details</th>
                    <th className="px-3 py-3">Status Updater</th>
                    <th className="px-3 py-3">Admin Notes (Visible to Client)</th>
                    <th className="py-3 pl-3 pr-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredApps.map((app) => {
                    const safeUrl = safeExternalUrl(app.applyUrl);
                    return (
                      <tr key={app.id} className="align-top hover:bg-slate-50/70">
                        <td className="py-3.5 pl-4 pr-3">
                          <div className="font-semibold text-slate-900">{app.clientName}</div>
                          <div className="mt-0.5 text-[11px] text-slate-600">{app.clientEmail}</div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            {app.clientPhone}
                            {app.clientYearsExperience ? ` · ${app.clientYearsExperience}` : ''}
                          </div>
                          {app.clientCvFileName && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleDownloadOriginalCv(
                                  app.portalUserId,
                                  app.clientCvFileName
                                )
                              }
                              className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
                            >
                              <Download className="h-3 w-3" />
                              {app.clientCvFileName}
                            </button>
                          )}
                        </td>

                        <td className="px-3 py-3.5">
                          <div className="font-semibold text-slate-900">{app.company}</div>
                          <div className="mt-0.5 font-medium text-slate-700">{app.role}</div>
                          <div className="text-[11px] text-slate-500">
                            {[app.city, app.country].filter(Boolean).join(', ') || 'International'}
                            {app.isManual ? ' · Manual' : ''}
                          </div>
                        </td>

                        <td className="px-3 py-3.5">
                          {app.hrEmail ? (
                            <div className="font-mono text-[11px] text-blue-700 break-all">
                              {app.hrEmail}
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-400">No HR email</div>
                          )}
                          {app.salaryBenefits && (
                            <div className="mt-0.5 text-[11px] text-slate-600">
                              {app.salaryBenefits}
                            </div>
                          )}
                          {safeUrl && (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-blue-700 hover:underline"
                            >
                              Apply Portal
                              <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          )}
                        </td>

                        <td className="px-3 py-3.5">
                          <div className="flex flex-col gap-1.5">
                            <select
                              value={app.status}
                              disabled={savingId === app.id}
                              onChange={(e) =>
                                void updateApplication(app.id, {
                                  status: e.target.value as PortalApplicationStatus,
                                })
                              }
                              className="h-8 w-52 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-800 focus:border-blue-600 focus:outline-none disabled:opacity-60"
                            >
                              {PORTAL_APPLICATION_STATUSES.map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                            {(() => {
                              const digits = (app.clientPhone || '').replace(/[^\d]/g, '');
                              const msg = `Hello ${app.clientName}, this is an update from ${agencyBranding.agencyName || 'AtlasHire'} regarding your application for the *${app.role}* position at *${app.company}*${app.country ? ` (${app.country})` : ''}.\n\nYour application status has been updated to: *${app.status}*.\n\nPlease log in to your candidate dashboard anytime to view full details, or reply to this message if you have any questions. Best regards!`;
                              const waUrl = digits
                                ? `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`
                                : `https://wa.me/?text=${encodeURIComponent(msg)}`;
                              const isHighlighted = recentlyUpdatedIds.has(app.id);
                              return (
                                <a
                                  href={waUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className={`inline-flex h-7 w-fit items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold text-white transition-all whitespace-nowrap ${
                                    isHighlighted
                                      ? 'bg-emerald-600 ring-2 ring-emerald-300 shadow-sm hover:bg-emerald-700'
                                      : 'bg-emerald-600/90 hover:bg-emerald-700'
                                  }`}
                                  title={`Notify ${app.clientName} on WhatsApp (${app.clientPhone || 'no phone'})`}
                                >
                                  <MessageCircle className="h-3.5 w-3.5" />
                                  Send WhatsApp Update
                                </a>
                              );
                            })()}
                          </div>
                        </td>

                        <td className="px-3 py-3.5">
                          <div className="flex items-start gap-1.5">
                            <input
                              type="text"
                              value={notesDraft[app.id] ?? ''}
                              onChange={(e) =>
                                setNotesDraft((prev) => ({
                                  ...prev,
                                  [app.id]: e.target.value,
                                }))
                              }
                              onBlur={() => {
                                if ((notesDraft[app.id] ?? '') !== (app.adminNotes || '')) {
                                  void updateApplication(app.id, {
                                    adminNotes: notesDraft[app.id] ?? '',
                                  });
                                }
                              }}
                              placeholder="Add status note for client..."
                              className="h-8 w-52 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11px] text-slate-800 focus:border-blue-600 focus:bg-white focus:outline-none"
                            />
                          </div>
                        </td>

                        <td className="py-3.5 pl-3 pr-4">
                          <div className="flex flex-col items-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleOpenEmailModal(app)}
                              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-blue-700 px-3 text-[11px] font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
                            >
                              <Mail className="h-3.5 w-3.5" />
                              1-Click Create Client Email &amp; Apply
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteApp(app.id)}
                              className="inline-flex h-6 items-center gap-1 rounded px-1.5 text-[11px] text-slate-400 hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="h-3 w-3" />
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
          </>
        )}
      </div>

      {/* 1-Click Client Email & Apply Modal */}
      {emailModalApp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]"
          onClick={() => setEmailModalApp(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <div className="text-xs font-semibold text-blue-700">
                  On Behalf of Candidate Email
                </div>
                <h2 className="mt-0.5 font-display text-base font-bold text-slate-900">
                  {emailModalApp.clientName} → {emailModalApp.company} ({emailModalApp.role})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEmailModalApp(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3.5">
              {emailLoading ? (
                <div className="flex flex-col items-center justify-center py-12">
                  <Loader2 className="h-6 w-6 animate-spin text-blue-700" />
                  <p className="mt-2.5 text-xs font-medium text-slate-600">
                    Generating tailored agency pitch from {emailModalApp.clientName}&apos;s uploaded CV...
                  </p>
                </div>
              ) : (
                <>
                  {/* CV Download Action Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5">
                    <div className="text-xs text-emerald-900">
                      <span className="font-semibold">Step 1:</span> Attach{' '}
                      {emailModalApp.clientName}&apos;s CV before sending in Gmail.
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => downloadTailoredPdfForClient(emailModalApp, agencyBranding)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-[11px] font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                      >
                        <FileDown className="h-3.5 w-3.5" />
                        Download Client&apos;s Tailored CV
                      </button>
                      {emailModalApp.clientCvFileName && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleDownloadOriginalCv(
                              emailModalApp.portalUserId,
                              emailModalApp.clientCvFileName
                            )
                          }
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-2.5 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap"
                        >
                          <Download className="h-3 w-3" />
                          Original File
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      To (Company HR Email)
                    </label>
                    <input
                      type="email"
                      value={emailTo}
                      onChange={(e) => setEmailTo(e.target.value)}
                      placeholder="careers@company.com"
                      className="h-9 w-full rounded-lg border border-slate-200 px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Subject
                    </label>
                    <input
                      type="text"
                      value={emailSubject}
                      onChange={(e) => setEmailSubject(e.target.value)}
                      className="h-9 w-full rounded-lg border border-slate-200 px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Email Body
                    </label>
                    <textarea
                      rows={11}
                      value={emailBody}
                      onChange={(e) => setEmailBody(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs leading-relaxed text-slate-800 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </>
              )}
            </div>

            {!emailLoading && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3">
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(`${emailSubject}\n\n${emailBody}`);
                    setCopiedEmail(true);
                    setTimeout(() => setCopiedEmail(false), 2000);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  {copiedEmail ? (
                    <Check className="h-3.5 w-3.5 text-emerald-700" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedEmail ? 'Copied' : 'Copy Email'}
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await updateApplication(emailModalApp.id, {
                        status: 'Applied',
                        ...(emailTo.trim() ? { hrEmail: emailTo.trim() } : {}),
                      });
                      setEmailModalApp(null);
                    }}
                    className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    Mark as Applied
                  </button>
                  <a
                    href={buildMailtoUrl({
                      toEmail: emailTo.trim() || undefined,
                      bccEmails: [],
                      subject: emailSubject,
                      body: emailBody,
                    })}
                    onClick={() => {
                      void updateApplication(emailModalApp.id, {
                        status: 'Applied',
                        ...(emailTo.trim() ? { hrEmail: emailTo.trim() } : {}),
                      });
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white hover:bg-blue-800"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    Open in Gmail &amp; Mark Applied
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Admin Add Manual Application Modal */}
      {manualOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]"
          onClick={() => setManualOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="font-display text-base font-bold text-slate-900">
                Admin Add Manual Application
              </h2>
              <button
                type="button"
                onClick={() => setManualOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateManualApp} className="space-y-3 px-6 py-4 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Registered Client <span className="text-red-600">*</span>
                </label>
                <select
                  required
                  value={manualForm.portalUserId}
                  onChange={(e) =>
                    setManualForm((prev) => ({ ...prev, portalUserId: e.target.value }))
                  }
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs focus:border-blue-600 focus:outline-none"
                >
                  {portalUsers.length === 0 && (
                    <option value="">No registered clients yet</option>
                  )}
                  {portalUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName} ({u.email})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Company Name <span className="text-red-600">*</span>
                  </label>
                  <input
                    required
                    value={manualForm.company}
                    onChange={(e) =>
                      setManualForm((prev) => ({ ...prev, company: e.target.value }))
                    }
                    className="h-9 w-full rounded-lg border border-slate-200 px-3 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Job Position <span className="text-red-600">*</span>
                  </label>
                  <input
                    required
                    value={manualForm.role}
                    onChange={(e) =>
                      setManualForm((prev) => ({ ...prev, role: e.target.value }))
                    }
                    className="h-9 w-full rounded-lg border border-slate-200 px-3 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Country</label>
                  <input
                    value={manualForm.country}
                    onChange={(e) =>
                      setManualForm((prev) => ({ ...prev, country: e.target.value }))
                    }
                    placeholder="e.g., Greece, UAE"
                    className="h-9 w-full rounded-lg border border-slate-200 px-3 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">City</label>
                  <input
                    value={manualForm.city}
                    onChange={(e) =>
                      setManualForm((prev) => ({ ...prev, city: e.target.value }))
                    }
                    className="h-9 w-full rounded-lg border border-slate-200 px-3 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">HR Email</label>
                  <input
                    type="email"
                    value={manualForm.hrEmail}
                    onChange={(e) =>
                      setManualForm((prev) => ({ ...prev, hrEmail: e.target.value }))
                    }
                    placeholder="hr@hotel.com"
                    className="h-9 w-full rounded-lg border border-slate-200 px-3 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Initial Status</label>
                  <select
                    value={manualForm.status}
                    onChange={(e) =>
                      setManualForm((prev) => ({
                        ...prev,
                        status: e.target.value as PortalApplicationStatus,
                      }))
                    }
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 focus:border-blue-600 focus:outline-none"
                  >
                    {PORTAL_APPLICATION_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Apply Link / URL</label>
                <input
                  type="url"
                  value={manualForm.applyUrl}
                  onChange={(e) =>
                    setManualForm((prev) => ({ ...prev, applyUrl: e.target.value }))
                  }
                  placeholder="https://..."
                  className="h-9 w-full rounded-lg border border-slate-200 px-3 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Admin Notes</label>
                <textarea
                  rows={2}
                  value={manualForm.adminNotes}
                  onChange={(e) =>
                    setManualForm((prev) => ({ ...prev, adminNotes: e.target.value }))
                  }
                  placeholder="Visible to the client in My Applications & Status..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setManualOpen(false)}
                  className="h-9 rounded-lg border border-slate-200 px-3.5 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={manualSubmitting || portalUsers.length === 0}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-4 font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {manualSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Application
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
