import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Loader2,
  Mail,
  MessageCircle,
  RefreshCw,
  Rocket,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  PORTAL_INQUIRY_STATUSES,
  PortalInquiry,
  PortalInquiryStatus,
} from '../types';
import { getCountryFlag } from '../utils/countryFlags';
import {
  B2B_INQUIRIES_FALLBACK_KEY,
  loadFallbackPortalInquiries,
} from './PortalPricing';

interface AdminLeadsPanelProps {
  adminToken: string;
  onCountChange?: (count: number) => void;
}

function saveFallbackList(list: PortalInquiry[]) {
  try {
    localStorage.setItem(B2B_INQUIRIES_FALLBACK_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage errors
  }
}

function getPackageBadgeClass(packageId: PortalInquiry['packageId']): string {
  if (packageId === 'enterprise') {
    return 'bg-[#0F172A] text-white ring-1 ring-slate-800';
  }
  if (packageId === 'growth') {
    return 'bg-blue-50 text-blue-800 ring-1 ring-blue-200';
  }
  return 'bg-slate-100 text-slate-800 ring-1 ring-slate-200';
}

function getStatusSelectClass(status: PortalInquiryStatus): string {
  switch (status) {
    case 'New Lead':
      return 'border-amber-200 bg-amber-50 text-amber-900';
    case 'Demo Scheduled':
      return 'border-blue-200 bg-blue-50 text-blue-900';
    case 'Proposal Sent':
      return 'border-indigo-200 bg-indigo-50 text-indigo-900';
    case 'Closed Won':
      return 'border-emerald-200 bg-emerald-50 text-emerald-900';
    default:
      return 'border-slate-200 bg-slate-50 text-slate-700';
  }
}

function buildWaHref(whatsapp: string, inquiry: PortalInquiry): string {
  const digits = (whatsapp || '').replace(/[^\d]/g, '');
  const text = `Hi ${inquiry.contactPerson}, thank you for requesting the ${inquiry.packageName} ($${inquiry.priceUsd.toLocaleString()}) portal setup for ${inquiry.businessName}. When would you like to schedule your live demo?`;
  return digits
    ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function AdminLeadsPanel({ adminToken, onCountChange }: AdminLeadsPanelProps) {
  const [leads, setLeads] = useState<PortalInquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [toast, setToast] = useState('');
  const [filterText, setFilterText] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [savingId, setSavingId] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2800);
  };

  const fetchLeads = useCallback(async () => {
    setLoading(true);
    const localFallbacks = loadFallbackPortalInquiries();
    try {
      const res = await fetch('/api/admin/portal-inquiries', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not load B2B portal inquiries.');
      }
      const serverLeads = Array.isArray(data.inquiries)
        ? (data.inquiries as PortalInquiry[])
        : [];
      const seen = new Set(serverLeads.map((l) => l.id));
      const merged = [
        ...serverLeads,
        ...localFallbacks.filter((l) => !seen.has(l.id)),
      ].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

      setLeads(merged);
      onCountChange?.(merged.length);
      setErrorMsg('');
    } catch (err) {
      if (localFallbacks.length > 0) {
        setLeads(localFallbacks);
        onCountChange?.(localFallbacks.length);
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load B2B leads.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, onCountChange]);

  useEffect(() => {
    void fetchLeads();
  }, [fetchLeads]);

  const filteredLeads = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return leads.filter((lead) => {
      if (statusFilter !== 'ALL' && lead.status !== statusFilter) return false;
      if (!q) return true;
      return [
        lead.businessName,
        lead.contactPerson,
        lead.email,
        lead.whatsapp,
        lead.targetCountry,
        lead.packageName,
        lead.notes,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [leads, filterText, statusFilter]);

  const handleStatusChange = async (lead: PortalInquiry, status: PortalInquiryStatus) => {
    setSavingId(lead.id);
    const updatedAt = new Date().toISOString();

    if (lead.id.startsWith('local-')) {
      const next = leads.map((l) =>
        l.id === lead.id ? { ...l, status, updatedAt } : l
      );
      setLeads(next);
      saveFallbackList(next.filter((l) => l.id.startsWith('local-')));
      showToast(`Lead marked as "${status}".`);
      setSavingId(null);
      return;
    }

    try {
      const res = await fetch(
        `/api/admin/portal-inquiries/${encodeURIComponent(lead.id)}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ status }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update lead status.');
      setLeads((prev) =>
        prev.map((l) => (l.id === lead.id ? { ...l, status, updatedAt } : l))
      );
      showToast(`Lead updated to "${status}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Status update failed.');
    } finally {
      setSavingId(null);
    }
  };

  const handleDeleteLead = async (lead: PortalInquiry) => {
    setSavingId(lead.id);
    if (lead.id.startsWith('local-')) {
      const next = leads.filter((l) => l.id !== lead.id);
      setLeads(next);
      onCountChange?.(next.length);
      saveFallbackList(next.filter((l) => l.id.startsWith('local-')));
      showToast('Lead removed.');
      setSavingId(null);
      return;
    }

    try {
      const res = await fetch(
        `/api/admin/portal-inquiries/${encodeURIComponent(lead.id)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${adminToken}` },
        }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Could not delete lead.');
      }
      const next = leads.filter((l) => l.id !== lead.id);
      setLeads(next);
      onCountChange?.(next.length);
      showToast('Lead removed.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setSavingId(null);
    }
  };

  const newLeadsCount = leads.filter((l) => l.status === 'New Lead').length;
  const demoCount = leads.filter((l) => l.status === 'Demo Scheduled').length;
  const pipelineValue = leads
    .filter((l) => l.status !== 'Archived')
    .reduce((sum, l) => sum + (Number(l.priceUsd) || 0), 0);

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-semibold text-slate-500">Total B2B Leads</div>
          <div className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {leads.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-semibold text-slate-500">New Leads</div>
          <div className="mt-1 font-display text-2xl font-bold text-amber-700 tabular-nums">
            {newLeadsCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-semibold text-slate-500">Demo Scheduled</div>
          <div className="mt-1 font-display text-2xl font-bold text-blue-700 tabular-nums">
            {demoCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-semibold text-slate-500">Pipeline Value</div>
          <div className="mt-1 font-display text-2xl font-bold text-emerald-700 tabular-nums">
            ${pipelineValue.toLocaleString()}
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

      {/* Search & Status Filter */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Search agency, contact person, WhatsApp, email, country, or package..."
            className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
        >
          <option value="ALL">All Lead Statuses ({leads.length})</option>
          {PORTAL_INQUIRY_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void fetchLeads()}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Leads List */}
      {loading ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white py-16">
          <Loader2 className="h-6 w-6 animate-spin text-blue-700" />
          <p className="mt-2 text-xs text-slate-500">Loading B2B portal inquiries...</p>
        </div>
      ) : filteredLeads.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-16 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-700 ring-1 ring-blue-100">
            <Rocket className="h-5 w-5" />
          </span>
          <p className="mt-3 font-display text-sm font-bold text-slate-900">
            No B2B Portal Leads Yet
          </p>
          <p className="mt-1 max-w-md text-xs text-slate-500">
            When immigration or recruitment businesses submit a setup request from the &ldquo;Buy This Portal&rdquo; pricing modal, they will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5">
          {filteredLeads.map((lead) => {
            const flag = getCountryFlag(lead.targetCountry);
            const isLocal = lead.id.startsWith('local-');
            const createdLabel = lead.createdAt
              ? new Date(lead.createdAt).toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })
              : '—';

            return (
              <article
                key={lead.id}
                className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition-all hover:border-blue-200 hover:shadow-md"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  {/* Left: Agency & Contact */}
                  <div className="min-w-[240px] flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 font-display text-base font-bold text-slate-900">
                        <Building2 className="h-4 w-4 text-slate-400" />
                        {lead.businessName}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${getPackageBadgeClass(
                          lead.packageId
                        )}`}
                      >
                        {lead.packageName} · ${Number(lead.priceUsd).toLocaleString()}
                      </span>
                      {isLocal && (
                        <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-amber-200">
                          Browser Backup
                        </span>
                      )}
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                        <User className="h-3.5 w-3.5 text-slate-400" />
                        {lead.contactPerson}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span aria-hidden="true">{flag}</span>
                        <span className="font-medium text-slate-700">
                          {lead.targetCountry || 'Global'}
                        </span>
                      </span>
                      <span className="text-[11px] text-slate-400">
                        Submitted {createdLabel}
                      </span>
                    </div>

                    {lead.notes && (
                      <p className="mt-3 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2 text-xs leading-relaxed text-slate-700">
                        {lead.notes}
                      </p>
                    )}
                  </div>

                  {/* Right: Actions & Status */}
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={lead.status}
                      disabled={savingId === lead.id}
                      onChange={(e) =>
                        void handleStatusChange(
                          lead,
                          e.target.value as PortalInquiryStatus
                        )
                      }
                      aria-label={`Update status for ${lead.businessName}`}
                      className={`h-9 rounded-xl border px-3 text-xs font-semibold focus:outline-none ${getStatusSelectClass(
                        lead.status
                      )}`}
                    >
                      {PORTAL_INQUIRY_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>

                    <a
                      href={buildWaHref(lead.whatsapp, lead)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
                      title={`Chat with ${lead.contactPerson} on WhatsApp (${lead.whatsapp})`}
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      WhatsApp
                    </a>

                    <a
                      href={`mailto:${encodeURIComponent(
                        lead.email
                      )}?subject=${encodeURIComponent(
                        `AtlasHire Portal Setup — ${lead.packageName}`
                      )}`}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
                      title={lead.email}
                    >
                      <Mail className="h-3.5 w-3.5" />
                      Email
                    </a>

                    <button
                      type="button"
                      disabled={savingId === lead.id}
                      onClick={() => void handleDeleteLead(lead)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-400 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                      title="Delete lead"
                      aria-label={`Delete inquiry from ${lead.businessName}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
