import { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  Lock,
  MessageCircle,
  RefreshCw,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import { PortalUserPublic } from '../types';

interface AdminRegisteredUsersPanelProps {
  adminToken: string;
  users: PortalUserPublic[];
  loading: boolean;
  onRefresh: () => void | Promise<void>;
  onDownloadCv: (portalUserId: string, fileName: string) => void | Promise<void>;
}

function buildWhatsAppUserHref(user: PortalUserPublic): string {
  const digits = (user.phone || '').replace(/[^\d]/g, '');
  const text = `Hello ${user.fullName}, this is the AtlasHire recruitment team reaching out regarding your candidate account (${user.email}).`;
  return digits
    ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function AdminRegisteredUsersPanel({
  adminToken,
  users,
  loading,
  onRefresh,
  onDownloadCv,
}: AdminRegisteredUsersPanelProps) {
  const [filterText, setFilterText] = useState('');
  const [resetTarget, setResetTarget] = useState<PortalUserPublic | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [resetSaving, setResetSaving] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetDonePass, setResetDonePass] = useState('');
  const [copiedPass, setCopiedPass] = useState(false);
  const [toast, setToast] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const filteredUsers = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) =>
      [u.fullName, u.email, u.phone, u.jobTitle, u.cvFileName]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [users, filterText]);

  const withCvCount = users.filter((u) => Boolean(u.cvFileName)).length;
  const withoutCvCount = users.length - withCvCount;

  const handleExportExcel = () => {
    const rows = filteredUsers.map((u) => ({
      'Full Name': u.fullName,
      'Email (Login ID)': u.email,
      'Phone / WhatsApp': u.phone,
      'Password Status': 'Encrypted (Hashed)',
      'Job Title': u.jobTitle || '',
      Experience: u.yearsExperience || '',
      'CV Status': u.cvFileName ? `Uploaded (${u.cvFileName})` : 'Not Uploaded',
      'Registration Date': u.createdAt
        ? new Date(u.createdAt).toLocaleDateString()
        : '',
    }));
    const sheet = XLSX.utils.json_to_sheet(rows);
    sheet['!cols'] = [
      { wch: 24 },
      { wch: 28 },
      { wch: 18 },
      { wch: 20 },
      { wch: 20 },
      { wch: 14 },
      { wch: 28 },
      { wch: 16 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, 'Registered Users');
    const dateStamp = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `atlashire-registered-users-${dateStamp}.xlsx`);
    showToast(`Exported ${rows.length} user(s) to Excel.`);
  };

  const handleOpenResetModal = (user: PortalUserPublic) => {
    setResetTarget(user);
    setNewPassword('');
    setResetError('');
    setResetDonePass('');
    setCopiedPass(false);
  };

  const handleGeneratePassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    const random = new Uint8Array(10);
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      crypto.getRandomValues(random);
    } else {
      for (let i = 0; i < random.length; i++) random[i] = Math.floor(Math.random() * 256);
    }
    const generated = `Atlas-${Array.from(random, (n) => chars[n % chars.length]).join('')}`;
    setNewPassword(generated);
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    if (newPassword.length < 6) {
      setResetError('Password must be at least 6 characters long.');
      return;
    }
    setResetSaving(true);
    setResetError('');
    try {
      const res = await fetch(
        `/api/admin/portal-users/${encodeURIComponent(resetTarget.id)}/reset-password`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ newPassword }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not reset password.');
      }
      setResetDonePass(newPassword);
      showToast(`Password reset for ${resetTarget.fullName}.`);
    } catch (err) {
      setResetError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setResetSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-semibold text-slate-500">Total Registered Users</div>
          <div className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {users.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-semibold text-slate-500">With CV Uploaded</div>
          <div className="mt-1 font-display text-2xl font-bold text-emerald-700 tabular-nums">
            {withCvCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-semibold text-slate-500">CV Pending</div>
          <div className="mt-1 font-display text-2xl font-bold text-amber-700 tabular-nums">
            {withoutCvCount}
          </div>
        </div>
      </div>

      {toast && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          {toast}
        </div>
      )}

      {/* Search & Export Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Search by full name, email, phone/WhatsApp, or CV file..."
            className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => void onRefresh()}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
        <button
          type="button"
          disabled={filteredUsers.length === 0}
          onClick={handleExportExcel}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
        >
          <FileSpreadsheet className="h-3.5 w-3.5" />
          Export Users to Excel
        </button>
      </div>

      {/* Security note */}
      <div className="flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-[11px] leading-relaxed text-blue-900">
        <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-700" />
        <span>
          For account security, user passwords are stored strictly as encrypted hashes and are never shown in plain text. Use <strong>Reset Password</strong> on any row to issue new login credentials immediately.
        </span>
      </div>

      {/* Users Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-blue-700" />
            <p className="mt-2 text-xs text-slate-500">Loading registered users...</p>
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-16 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
              <UserCheck className="h-5 w-5" />
            </span>
            <p className="mt-3 font-display text-sm font-bold text-slate-900">
              No Registered Users Found
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Candidates who sign up via Create Account will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto table-scroll">
            <table className="w-full min-w-[960px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 pl-4 pr-3">Full Name</th>
                  <th className="px-3 py-3">Email (Login ID)</th>
                  <th className="px-3 py-3">Phone / WhatsApp</th>
                  <th className="px-3 py-3">Password</th>
                  <th className="px-3 py-3">CV Status</th>
                  <th className="py-3 pl-3 pr-4">Registration Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((user) => {
                  const dateLabel = user.createdAt
                    ? new Date(user.createdAt).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })
                    : '—';
                  return (
                    <tr key={user.id} className="align-middle hover:bg-slate-50/70">
                      <td className="py-3.5 pl-4 pr-3">
                        <div className="font-semibold text-slate-900">{user.fullName}</div>
                        {user.jobTitle && (
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {user.jobTitle}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3.5">
                        <span className="font-mono text-[11px] text-slate-800 break-all">
                          {user.email}
                        </span>
                      </td>
                      <td className="px-3 py-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] text-slate-700 tabular-nums">
                            {user.phone || '—'}
                          </span>
                          {user.phone && (
                            <a
                              href={buildWhatsAppUserHref(user)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex h-6 items-center gap-1 rounded-full bg-emerald-600 px-2 text-[10px] font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
                              title={`Chat with ${user.fullName} on WhatsApp`}
                            >
                              <MessageCircle className="h-3 w-3" />
                              WhatsApp
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                            <Lock className="h-2.5 w-2.5" />
                            Protected
                          </span>
                          <button
                            type="button"
                            onClick={() => handleOpenResetModal(user)}
                            className="inline-flex h-6 items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 text-[10px] font-semibold text-blue-800 hover:bg-blue-100 whitespace-nowrap"
                          >
                            <KeyRound className="h-2.5 w-2.5" />
                            Reset
                          </button>
                        </div>
                      </td>
                      <td className="px-3 py-3.5">
                        {user.cvFileName ? (
                          <button
                            type="button"
                            onClick={() => void onDownloadCv(user.id, user.cvFileName)}
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100"
                          >
                            <Download className="h-3 w-3" />
                            <span className="max-w-[160px] truncate">{user.cvFileName}</span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">
                            Not Uploaded
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 pl-3 pr-4 text-[11px] text-slate-600 tabular-nums whitespace-nowrap">
                        {dateLabel}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Secure Reset Password Modal */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
          onClick={() => setResetTarget(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <div className="text-[11px] font-semibold text-blue-700">
                  Credential Management
                </div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Reset Password — {resetTarget.fullName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close password reset modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {resetDonePass ? (
              <div className="space-y-4 p-5">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
                  <div className="font-semibold">Password updated securely!</div>
                  <p className="mt-1 text-emerald-800">
                    Share this new temporary password with{' '}
                    <strong>{resetTarget.fullName}</strong> ({resetTarget.email}). It is stored encrypted and will not be displayed again after closing this window.
                  </p>
                  <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-white px-3 py-2 font-mono text-xs font-bold text-slate-900">
                    <span className="truncate">{resetDonePass}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(resetDonePass);
                        setCopiedPass(true);
                        setTimeout(() => setCopiedPass(false), 2000);
                      }}
                      className="inline-flex h-7 items-center gap-1 rounded-md bg-emerald-700 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-800"
                    >
                      {copiedPass ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copiedPass ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {resetTarget.phone && (
                    <a
                      href={`https://wa.me/${resetTarget.phone.replace(/[^\d]/g, '')}?text=${encodeURIComponent(
                        `Hello ${resetTarget.fullName}, your AtlasHire login password has been reset.\nEmail: ${resetTarget.email}\nNew Password: ${resetDonePass}\nPlease sign in to check your application updates.`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Send via WhatsApp
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setResetTarget(null)}
                    className="h-9 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleResetSubmit} className="space-y-4 p-5 text-xs">
                <p className="text-slate-600">
                  Set a new password for <span className="font-mono font-semibold text-slate-900">{resetTarget.email}</span>.
                </p>
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="font-semibold text-slate-700">New Password</label>
                    <button
                      type="button"
                      onClick={handleGeneratePassword}
                      className="text-[11px] font-semibold text-blue-700 hover:underline"
                    >
                      Generate Strong Password
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                </div>
                {resetError && (
                  <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{resetError}</span>
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setResetTarget(null)}
                    className="h-9 rounded-lg border border-slate-200 px-3.5 font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={resetSaving || newPassword.length < 6}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-700 px-4 font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                  >
                    {resetSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Save New Password
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
