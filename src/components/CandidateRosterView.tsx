import { useEffect, useMemo, useRef, useState } from 'react';
import mammoth from 'mammoth';
import {
  AlertCircle,
  Camera,
  Check,
  Copy,
  Download,
  FileEdit,
  FileSpreadsheet,
  FileText,
  FileUp,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  ShieldCheck,
  Table2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  AgencyBranding,
  CandidateDocumentMeta,
  CandidateStatus,
  RosterCandidate,
} from '../types';
import {
  exportRosterToCsv,
  exportRosterToExcel,
  parseYearsExperienceNum,
} from '../utils/agencyUtils';
import { buildMailtoUrl } from '../utils/exportUtils';

interface CandidateRosterViewProps {
  roster: RosterCandidate[];
  adminToken: string;
  agencyBranding: AgencyBranding;
  isSyncing: boolean;
  onRefresh: () => Promise<void>;
  onCandidateSaved: (candidate: RosterCandidate) => void;
  onUpdateCandidateStatus: (id: string, status: CandidateStatus) => Promise<void>;
  onRemoveCandidate: (id: string) => Promise<void>;
  onSearchJobsForCandidate: (candidate: RosterCandidate) => void;
  onFormatAgencyCv: (candidate: RosterCandidate, photoDataUrl?: string | null) => void;
}

const CANDIDATE_STATUSES: CandidateStatus[] = [
  'New Application',
  'Verified',
  'Submitted to Hotel',
  'Interview',
  'Visa Processing',
];

const STATUS_STYLE: Record<CandidateStatus, string> = {
  'New Application': 'border-blue-200 bg-blue-50 text-blue-800',
  Verified: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  'Submitted to Hotel': 'border-indigo-200 bg-indigo-50 text-indigo-800',
  Interview: 'border-amber-200 bg-amber-50 text-amber-800',
  'Visa Processing': 'border-slate-300 bg-slate-100 text-slate-800',
};

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

function inferMime(file: File): string {
  if (file.type) return file.type.toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'docx')
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  return 'text/plain';
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read image data.'));
    reader.readAsDataURL(blob);
  });
}

export function CandidateRosterView({
  roster,
  adminToken,
  agencyBranding,
  isSyncing,
  onRefresh,
  onCandidateSaved,
  onUpdateCandidateStatus,
  onRemoveCandidate,
  onSearchJobsForCandidate,
  onFormatAgencyCv,
}: CandidateRosterViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [roleSearch, setRoleSearch] = useState('');
  const [countryFilter, setCountryFilter] = useState('All');
  const [roleFilter, setRoleFilter] = useState('All');
  const [expFilter, setExpFilter] = useState<'all' | '0-2' | '3-5' | '6+'>('all');
  const [statusFilter, setStatusFilter] = useState<'All' | CandidateStatus>('All');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [uploading, setUploading] = useState(false);
  const [downloadingDocId, setDownloadingDocId] = useState<string | null>(null);
  const [progress, setProgress] = useState({ current: 0, total: 0, label: '' });
  const [errorMsg, setErrorMsg] = useState('');
  const [notice, setNotice] = useState('');

  // Employer Pitch Email Modal state
  const [pitchOpen, setPitchOpen] = useState(false);
  const [pitchCompany, setPitchCompany] = useState('');
  const [pitchRole, setPitchRole] = useState('');
  const [pitchSubject, setPitchSubject] = useState('');
  const [pitchBody, setPitchBody] = useState('');
  const [pitchLoading, setPitchLoading] = useState(false);
  const [pitchCopied, setPitchCopied] = useState(false);

  // Real-time multi-recruiter polling every 12 seconds while Admin Roster is open
  useEffect(() => {
    const timer = window.setInterval(() => {
      void onRefresh();
    }, 12000);
    return () => window.clearInterval(timer);
  }, [onRefresh]);

  const countryOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of roster) {
      for (const tc of c.targetCountries) {
        if (tc.trim()) set.add(tc.trim());
      }
    }
    return ['All', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [roster]);

  const roleOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of roster) {
      if (c.jobTitle.trim()) set.add(c.jobTitle.trim());
    }
    return ['All', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [roster]);

  const filtered = useMemo(() => {
    const q = roleSearch.trim().toLowerCase();
    return roster.filter((c) => {
      if (statusFilter !== 'All' && c.status !== statusFilter) return false;
      if (
        countryFilter !== 'All' &&
        !c.targetCountries.some(
          (tc) => tc.toLowerCase() === countryFilter.toLowerCase()
        )
      ) {
        return false;
      }
      if (
        roleFilter !== 'All' &&
        c.jobTitle.toLowerCase() !== roleFilter.toLowerCase()
      ) {
        return false;
      }
      if (expFilter === '0-2' && c.experienceYearsNum > 2) return false;
      if (
        expFilter === '3-5' &&
        (c.experienceYearsNum < 3 || c.experienceYearsNum > 5)
      ) {
        return false;
      }
      if (expFilter === '6+' && c.experienceYearsNum < 6) return false;
      if (!q) return true;
      return [
        c.candidateCode,
        c.fullName,
        c.jobTitle,
        c.skills.join(' '),
        c.targetCountries.join(' '),
        c.currentLocation,
        c.email,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [roster, roleSearch, countryFilter, roleFilter, expFilter, statusFilter]);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3200);
  };

  const handleDownloadDocument = async (
    candidateId: string,
    doc: CandidateDocumentMeta
  ) => {
    setDownloadingDocId(doc.id);
    setErrorMsg('');
    try {
      const res = await fetch(
        `/api/candidates/${encodeURIComponent(candidateId)}/documents/${encodeURIComponent(doc.id)}`,
        {
          headers: { Authorization: `Bearer ${adminToken}` },
        }
      );
      if (!res.ok) {
        throw new Error('Could not download document.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.fileName || `${doc.docType}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloadingDocId(null);
    }
  };

  const handleOpenAgencyCvWithPhoto = async (candidate: RosterCandidate) => {
    const photoDoc = candidate.documents?.find((d) => d.docType === 'photo');
    if (!photoDoc) {
      onFormatAgencyCv(candidate, null);
      return;
    }
    try {
      const res = await fetch(
        `/api/candidates/${encodeURIComponent(candidate.id)}/documents/${encodeURIComponent(photoDoc.id)}?inline=1`,
        { headers: { Authorization: `Bearer ${adminToken}` } }
      );
      if (res.ok) {
        const blob = await res.blob();
        const dataUrl = await blobToDataUrl(blob);
        onFormatAgencyCv(candidate, dataUrl);
        return;
      }
    } catch {
      // Fallback without photo
    }
    onFormatAgencyCv(candidate, null);
  };

  const handleBulkFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (fileList.length === 0) return;

    setErrorMsg('');
    setUploading(true);
    setProgress({ current: 0, total: fileList.length, label: fileList[0].name });

    let addedCount = 0;
    const errors: string[] = [];

    for (let i = 0; i < fileList.length; i += 1) {
      const file = fileList[i];
      setProgress({ current: i + 1, total: fileList.length, label: file.name });

      try {
        if (file.size > 6 * 1024 * 1024) {
          throw new Error('exceeds 6 MB limit');
        }
        const ext = file.name.split('.').pop()?.toLowerCase() || '';
        const mimeType = inferMime(file);
        const parsePayload: Record<string, unknown> = {
          fileName: file.name,
          mimeType,
        };
        let rawText = '';
        let fileBase64 = '';

        if (ext === 'docx') {
          const arrayBuffer = await file.arrayBuffer();
          const result = await mammoth.extractRawText({ arrayBuffer });
          rawText = result.value.trim();
          if (!rawText) throw new Error('could not extract Word text');
          parsePayload.mimeType = 'text/plain';
          parsePayload.textContent = rawText;
          fileBase64 = await fileToBase64(file);
        } else if (
          ext === 'txt' ||
          ext === 'md' ||
          ext === 'csv' ||
          file.type.startsWith('text/')
        ) {
          rawText = await file.text();
          parsePayload.mimeType = 'text/plain';
          parsePayload.textContent = rawText;
          fileBase64 = await fileToBase64(file);
        } else {
          fileBase64 = await fileToBase64(file);
          parsePayload.dataBase64 = fileBase64;
        }

        const parseRes = await fetch('/api/parse-cv', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(parsePayload),
        });
        const parseData = await parseRes.json();
        if (!parseRes.ok) throw new Error(parseData.error || 'parse failed');

        const profile = parseData.profile;
        const saveRes = await fetch('/api/candidates/bulk', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            fileName: file.name,
            fullName: profile.fullName || 'Candidate',
            jobTitle: profile.jobTitle || 'General Role',
            yearsExperience: profile.yearsExperience || 'Not specified',
            experienceYearsNum: parseYearsExperienceNum(profile.yearsExperience || ''),
            email: profile.email || '',
            phone: profile.phone || '',
            currentLocation: profile.currentLocation || '',
            skills: Array.isArray(profile.skills) ? profile.skills : [],
            languages: Array.isArray(profile.languages) ? profile.languages : [],
            education: profile.education || '',
            summary: profile.summary || '',
            targetCountries: Array.isArray(profile.targetCountries)
              ? profile.targetCountries
              : [],
            status: 'New Application',
            rawText,
            cvFile: fileBase64
              ? { fileName: file.name, mimeType, dataBase64: fileBase64 }
              : null,
          }),
        });
        const saveData = await saveRes.json();
        if (!saveRes.ok) throw new Error(saveData.error || 'database save failed');
        if (saveData.candidate) {
          onCandidateSaved(saveData.candidate as RosterCandidate);
        }
        addedCount += 1;
      } catch (err) {
        errors.push(
          `${file.name}: ${err instanceof Error ? err.message : 'failed to upload'}`
        );
      }
    }

    if (addedCount > 0) {
      flashNotice(
        `Saved ${addedCount} candidate${addedCount === 1 ? '' : 's'} to shared roster.`
      );
    }
    if (errors.length > 0) {
      setErrorMsg(`Skipped ${errors.length} file(s) — ${errors.slice(0, 2).join('; ')}`);
    }

    setUploading(false);
    setProgress({ current: 0, total: 0, label: '' });
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === filtered.length && filtered.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filtered.map((c) => c.id));
    }
  };

  const selectedCandidates = useMemo(() => {
    if (selectedIds.length === 0) return filtered.slice(0, 6);
    return roster.filter((c) => selectedIds.includes(c.id));
  }, [selectedIds, filtered, roster]);

  const generatePitchEmail = async () => {
    if (selectedCandidates.length === 0) return;
    setPitchLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/employer-pitch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          candidates: selectedCandidates,
          agencyBranding,
          targetCompany: pitchCompany.trim(),
          targetRole: pitchRole.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate pitch email.');
      setPitchSubject(data.subject || '');
      setPitchBody(data.body || '');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to draft pitch email.');
    } finally {
      setPitchLoading(false);
    }
  };

  const openPitchModal = () => {
    setPitchOpen(true);
    setPitchSubject('');
    setPitchBody('');
    if (selectedCandidates.length > 0) {
      void generatePitchEmail();
    }
  };

  const pitchMailtoUrl = useMemo(
    () =>
      buildMailtoUrl({
        bccEmails: [],
        subject: pitchSubject,
        body: pitchBody,
      }),
    [pitchSubject, pitchBody]
  );

  const renderDocIcon = (docType: CandidateDocumentMeta['docType']) => {
    if (docType === 'photo') return <Camera className="h-3 w-3" />;
    if (docType === 'passport') return <ShieldCheck className="h-3 w-3" />;
    return <FileText className="h-3 w-3" />;
  };

  const renderDocLabel = (docType: CandidateDocumentMeta['docType']) => {
    if (docType === 'photo') return 'Photo';
    if (docType === 'passport') return 'Passport';
    return 'CV';
  };

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-8 sm:px-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Candidate Roster (Admin)
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Shared team database synced automatically with public applications and bulk CV uploads.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={isSyncing}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.docx,.png,.jpg,.jpeg,.webp,.txt,.md,.csv"
            onChange={handleBulkFiles}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {uploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileUp className="h-3.5 w-3.5" />
            )}
            {uploading ? 'Parsing CVs...' : 'Bulk Upload CVs'}
          </button>
        </div>
      </div>

      {/* Upload progress bar */}
      {uploading && (
        <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3">
          <div className="flex items-center justify-between text-xs font-medium text-blue-900">
            <span className="truncate">
              Parsing &amp; saving {progress.label}...
            </span>
            <span className="font-mono tabular-nums">
              {progress.current} / {progress.total}
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-blue-200">
            <div
              className="h-full bg-blue-700 transition-all"
              style={{
                width: `${
                  progress.total > 0 ? (progress.current / progress.total) * 100 : 0
                }%`,
              }}
            />
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            className="text-red-500 hover:text-red-800"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {notice && (
        <p className="mt-3 text-xs font-medium text-emerald-700">{notice}</p>
      )}

      {/* Search, Filters & Bulk Export Toolbar */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={roleSearch}
              onChange={(e) => setRoleSearch(e.target.value)}
              placeholder="Search name, ID, skill..."
              className="h-9 w-52 rounded-lg border border-slate-200 bg-white pl-8 pr-7 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
            {roleSearch && (
              <button
                type="button"
                onClick={() => setRoleSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <select
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
            aria-label="Filter by target country"
          >
            {countryOptions.map((c) => (
              <option key={c} value={c}>
                {c === 'All' ? 'All Countries' : c}
              </option>
            ))}
          </select>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="h-9 max-w-[180px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
            aria-label="Filter by job role"
          >
            {roleOptions.map((r) => (
              <option key={r} value={r}>
                {r === 'All' ? 'All Roles' : r}
              </option>
            ))}
          </select>

          <select
            value={expFilter}
            onChange={(e) =>
              setExpFilter(e.target.value as 'all' | '0-2' | '3-5' | '6+')
            }
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
            aria-label="Filter by experience"
          >
            <option value="all">All Experience</option>
            <option value="0-2">0–2 years</option>
            <option value="3-5">3–5 years</option>
            <option value="6+">6+ years</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'All' | CandidateStatus)
            }
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
            aria-label="Filter by status"
          >
            <option value="All">All Statuses</option>
            {CANDIDATE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (filtered.length === 0) return;
              exportRosterToExcel(filtered);
              flashNotice(`Exported ${filtered.length} candidate(s) to Excel.`);
            }}
            disabled={filtered.length === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
            Export Excel (.xlsx)
          </button>

          <button
            type="button"
            onClick={() => {
              if (filtered.length === 0) return;
              exportRosterToCsv(filtered);
              flashNotice(`Exported ${filtered.length} candidate(s) to CSV.`);
            }}
            disabled={filtered.length === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Table2 className="h-3.5 w-3.5 text-blue-700" />
            Google Sheets (.csv)
          </button>

          <button
            type="button"
            onClick={openPitchModal}
            disabled={selectedCandidates.length === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Mail className="h-3.5 w-3.5" />
            B2B Employer Pitch Email
            {selectedIds.length > 0 && ` (${selectedIds.length})`}
          </button>
        </div>
      </div>

      {/* Empty state or Roster Table */}
      {roster.length === 0 ? (
        <div className="mt-6 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-20 text-center">
          <Users className="h-8 w-8 text-slate-400" />
          <h2 className="mt-3 font-display text-base font-bold text-slate-900">
            No candidates yet
          </h2>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500">
            Applications submitted through the public Apply / Register tab appear here automatically, or bulk-upload multiple CVs now.
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-blue-700 px-5 text-xs font-semibold text-white hover:bg-blue-800"
          >
            <FileUp className="h-3.5 w-3.5" />
            Bulk Upload CVs
          </button>
        </div>
      ) : (
        <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="table-scroll overflow-x-auto">
            <table className="w-full min-w-[1180px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold text-slate-500">
                  <th className="w-10 py-3 pl-4 pr-2">
                    <input
                      type="checkbox"
                      checked={
                        filtered.length > 0 &&
                        selectedIds.length === filtered.length
                      }
                      onChange={toggleSelectAll}
                      className="rounded border-slate-300 accent-blue-700"
                      aria-label="Select all candidates"
                    />
                  </th>
                  <th className="px-3 py-3 whitespace-nowrap">ID</th>
                  <th className="px-3 py-3 whitespace-nowrap">Candidate</th>
                  <th className="px-3 py-3 whitespace-nowrap">Role / Trade</th>
                  <th className="px-3 py-3 whitespace-nowrap">Exp.</th>
                  <th className="px-3 py-3 whitespace-nowrap">Target Country</th>
                  <th className="px-3 py-3 whitespace-nowrap">Documents</th>
                  <th className="px-3 py-3 whitespace-nowrap">Status</th>
                  <th className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 align-top">
                {filtered.length === 0 ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="px-6 py-10 text-center text-slate-500"
                    >
                      No candidates match your current filters.
                    </td>
                  </tr>
                ) : (
                  filtered.map((candidate) => (
                    <tr
                      key={candidate.id}
                      className="transition-colors hover:bg-slate-50/70"
                    >
                      <td className="py-3 pl-4 pr-2">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(candidate.id)}
                          onChange={() => toggleSelect(candidate.id)}
                          className="mt-1 rounded border-slate-300 accent-blue-700"
                          aria-label={`Select ${candidate.fullName}`}
                        />
                      </td>
                      <td className="px-3 py-3 font-mono text-[11px] font-semibold text-slate-600 tabular-nums whitespace-nowrap">
                        {candidate.candidateCode}
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-semibold text-slate-900">
                          {candidate.fullName}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {[candidate.email, candidate.phone]
                            .filter(Boolean)
                            .join(' · ') || 'No contact info'}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-medium text-slate-800">
                          {candidate.jobTitle}
                        </div>
                        {candidate.skills.length > 0 && (
                          <div className="mt-0.5 max-w-[200px] truncate text-[11px] text-slate-500">
                            {candidate.skills.slice(0, 4).join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-slate-700 tabular-nums whitespace-nowrap">
                        {candidate.yearsExperience}
                      </td>
                      <td className="px-3 py-3 text-slate-700">
                        {candidate.targetCountries.join(', ') || 'Flexible'}
                      </td>
                      <td className="px-3 py-3">
                        {candidate.documents && candidate.documents.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {candidate.documents.map((doc) => (
                              <button
                                key={doc.id}
                                type="button"
                                onClick={() =>
                                  void handleDownloadDocument(candidate.id, doc)
                                }
                                disabled={downloadingDocId === doc.id}
                                className="inline-flex h-6 items-center gap-1 rounded border border-slate-200 bg-white px-2 text-[10px] font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-800 disabled:opacity-50 whitespace-nowrap"
                                title={`Download ${doc.fileName}`}
                              >
                                {downloadingDocId === doc.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  renderDocIcon(doc.docType)
                                )}
                                {renderDocLabel(doc.docType)}
                                <Download className="h-2.5 w-2.5 text-slate-400" />
                              </button>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            No files
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <select
                          value={candidate.status}
                          onChange={(e) =>
                            void onUpdateCandidateStatus(
                              candidate.id,
                              e.target.value as CandidateStatus
                            )
                          }
                          className={`h-7 rounded-md border px-2 text-[11px] font-semibold focus:outline-none ${
                            STATUS_STYLE[candidate.status] ||
                            'border-slate-200 bg-slate-50 text-slate-700'
                          }`}
                          aria-label={`Status for ${candidate.fullName}`}
                        >
                          {CANDIDATE_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 pl-3 pr-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSearchJobsForCandidate(candidate)}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 whitespace-nowrap"
                          >
                            <Search className="h-3 w-3" />
                            Search Jobs
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleOpenAgencyCvWithPhoto(candidate)
                            }
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 whitespace-nowrap"
                          >
                            <FileEdit className="h-3 w-3" />
                            Agency CV
                          </button>
                          <button
                            type="button"
                            onClick={() => void onRemoveCandidate(candidate.id)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-700"
                            aria-label={`Delete ${candidate.fullName}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* B2B Employer Pitch Email Modal */}
      {pitchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-[2px]"
          onClick={() => setPitchOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  B2B Employer Pitch Email
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Pitching {selectedCandidates.length}{' '}
                  {selectedCandidates.length === 1 ? 'candidate' : 'candidates'}
                  {agencyBranding.blindCvMode ? ' · Blind CV Mode active' : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPitchOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  value={pitchCompany}
                  onChange={(e) => setPitchCompany(e.target.value)}
                  placeholder="Target Hotel / Company (optional)"
                  className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                <input
                  type="text"
                  value={pitchRole}
                  onChange={(e) => setPitchRole(e.target.value)}
                  placeholder="Hiring Role / Department (optional)"
                  className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() => void generatePitchEmail()}
                disabled={pitchLoading}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60"
              >
                {pitchLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700" />
                ) : (
                  <Mail className="h-3.5 w-3.5 text-blue-700" />
                )}
                {pitchLoading ? 'Drafting Pitch...' : 'Regenerate Pitch'}
              </button>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Subject
                </label>
                <input
                  type="text"
                  value={pitchSubject}
                  onChange={(e) => setPitchSubject(e.target.value)}
                  className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Email Body
                </label>
                <textarea
                  rows={10}
                  value={pitchBody}
                  onChange={(e) => setPitchBody(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white p-3 text-xs leading-relaxed text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      `Subject: ${pitchSubject}\n\n${pitchBody}`
                    );
                    setPitchCopied(true);
                    setTimeout(() => setPitchCopied(false), 2000);
                  } catch {
                    // ignore clipboard failure
                  }
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                {pitchCopied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-700" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {pitchCopied ? 'Copied' : 'Copy Email'}
              </button>
              <a
                href={pitchMailtoUrl}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white hover:bg-blue-800"
              >
                <Mail className="h-3.5 w-3.5" />
                Open in Gmail / Mail
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
