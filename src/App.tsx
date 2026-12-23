import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  ClipboardList,
  EyeOff,
  FileText,
  FileUp,
  Globe2,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Plus,
  Rocket,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  ActiveView,
  AgencyBranding,
  ApplicationStatus,
  CandidateStatus,
  ChatMessage,
  CVProfile,
  JobListing,
  PhotoShape,
  PortalUserPublic,
  RegionFilter,
  ResumeTheme,
  RosterCandidate,
  SearchSession,
  TailoredResume,
} from './types';
import {
  loadAgencyBranding,
  loadCvProfile,
  loadSavedJobs,
  loadSessions,
  loadTailoredState,
  saveAgencyBranding,
  saveCvProfile,
  saveSavedJobs,
  saveSessions,
  saveTailoredState,
} from './utils/storage';
import { logOutFirebase } from './lib/firebase';
import { formatBytes } from './utils/exportUtils';
import { JobResultsTable } from './components/JobResultsTable';
import { CvProfileView } from './components/CvProfileView';
import { TailorCvView } from './components/TailorCvView';
import { PublicApplyView } from './components/PublicApplyView';
import { MyApplicationsView } from './components/MyApplicationsView';
import { CandidateRosterView } from './components/CandidateRosterView';
import { AgencyBrandingDrawer } from './components/AgencyBrandingDrawer';
import { VisaChecklistModal } from './components/VisaChecklistModal';
import { InterviewPrepModal } from './components/InterviewPrepModal';
import { MatchCandidatesModal } from './components/MatchCandidatesModal';
import {
  AdminLoginModal,
  type AdminSession,
} from './components/AdminLoginModal';
import { ClientAuthPanel } from './components/ClientAuthModal';
import { ClientApplicationsStatusView } from './components/ClientApplicationsStatusView';
import { AdminApprovalsView } from './components/AdminApprovalsView';
import {
  PortalPricingModal,
  PortalPricingShowcase,
  type PortalPricingTier,
} from './components/PortalPricing';
import {
  LivePlacementTicker,
  TopDestinationCards,
} from './components/DestinationHighlights';

const REGION_FILTERS: RegionFilter[] = [
  'Global',
  'Europe',
  'Gulf/UAE',
  'UK',
  'Canada',
  'Australia',
];

const EXAMPLE_PROMPTS: Array<{
  title: string;
  query: string;
  region: RegionFilter;
  visaOnly: boolean;
}> = [
  {
    title: 'Hotel chef jobs in Greece',
    query: 'Latest hotel chef jobs in Greece with accommodation',
    region: 'Europe',
    visaOnly: true,
  },
  {
    title: 'Warehouse jobs in Poland',
    query: 'Warehouse operative jobs in Poland visa sponsorship',
    region: 'Europe',
    visaOnly: true,
  },
  {
    title: 'Storekeeper jobs in UAE',
    query: 'Latest storekeeper and inventory jobs in UAE Dubai',
    region: 'Gulf/UAE',
    visaOnly: false,
  },
  {
    title: 'Registered nurse jobs in UK',
    query: 'Registered nurse jobs in UK with Tier 2 sponsorship',
    region: 'UK',
    visaOnly: true,
  },
];

const ALLOWED_EXTENSIONS = new Set([
  'pdf',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'txt',
  'md',
  'csv',
]);

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

function inferMimeType(file: File): string {
  if (file.type) return file.type.toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'md') return 'text/markdown';
  if (ext === 'csv') return 'text/csv';
  return 'text/plain';
}

function SearchSkeleton() {
  return (
    <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700" />
          <span>Searching live career pages, agencies, and job portals...</span>
        </div>
        <div className="h-7 w-32 animate-pulse rounded-md bg-slate-100" />
      </div>
      <div className="divide-y divide-slate-100">
        {[1, 2, 3, 4, 5].map((row) => (
          <div
            key={row}
            className="grid grid-cols-12 items-center gap-3 px-4 py-3.5"
          >
            <div className="col-span-2 h-4 animate-pulse rounded bg-slate-100" />
            <div className="col-span-2 h-4 animate-pulse rounded bg-slate-100" />
            <div className="col-span-2 h-4 animate-pulse rounded bg-slate-100" />
            <div className="col-span-1 h-4 animate-pulse rounded bg-slate-100" />
            <div className="col-span-2 h-4 animate-pulse rounded bg-slate-100" />
            <div className="col-span-2 h-4 animate-pulse rounded bg-slate-100" />
            <div className="col-span-1 h-6 animate-pulse rounded bg-slate-100" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  const [sessions, setSessions] = useState<SearchSession[]>(() => loadSessions());
  const [activeSessionId, setActiveSessionId] = useState<string | null>(() => {
    const initial = loadSessions();
    return initial[0]?.id ?? null;
  });
  const [savedJobs, setSavedJobs] = useState<JobListing[]>(() => loadSavedJobs());
  const [cvProfile, setCvProfile] = useState<CVProfile | null>(() => loadCvProfile());
  const [agencyBranding, setAgencyBranding] = useState<AgencyBranding>(() =>
    loadAgencyBranding()
  );
  // Shared candidates are fetched strictly from Cloud SQL while Admin Mode is unlocked
  const [roster, setRoster] = useState<RosterCandidate[]>([]);
  const [adminSession, setAdminSession] = useState<AdminSession | null>(null);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [isSyncingRoster, setIsSyncingRoster] = useState(false);
  const isAdmin = Boolean(adminSession);

  const initialTailored = useMemo(() => loadTailoredState(), []);
  const [tailoredResume, setTailoredResume] = useState<TailoredResume | null>(
    () => initialTailored?.resume ?? null
  );
  const [targetJobDescription, setTargetJobDescription] = useState(
    () => initialTailored?.targetJobDescription ?? ''
  );
  const [resumeTheme, setResumeTheme] = useState<ResumeTheme>(
    () => initialTailored?.theme ?? 'navy'
  );
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(
    () => initialTailored?.photoDataUrl ?? null
  );
  const [photoShape, setPhotoShape] = useState<PhotoShape>(
    () => initialTailored?.photoShape ?? 'circle'
  );
  const [tailorSourceFileName, setTailorSourceFileName] = useState(
    () => initialTailored?.sourceFileName ?? ''
  );

  const [activeView, setActiveView] = useState<ActiveView>('search');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Modals & drawers
  const [agencyDrawerOpen, setAgencyDrawerOpen] = useState(false);
  const [visaModal, setVisaModal] = useState<{
    open: boolean;
    country: string;
    role?: string;
  }>({ open: false, country: '' });
  const [interviewModal, setInterviewModal] = useState<{
    open: boolean;
    role: string;
    company?: string;
    country?: string;
    resume?: TailoredResume | null;
  }>({ open: false, role: '' });
  const [matchModal, setMatchModal] = useState<{
    open: boolean;
    job: JobListing | null;
  }>({ open: false, job: null });
  const [pricingModalOpen, setPricingModalOpen] = useState(false);
  const [selectedPricingTier, setSelectedPricingTier] =
    useState<PortalPricingTier | null>(null);

  const openPricingModal = useCallback((tier?: PortalPricingTier | null) => {
    setSelectedPricingTier(tier ?? null);
    setPricingModalOpen(true);
  }, []);

  const [queryInput, setQueryInput] = useState('');
  const [selectedRegion, setSelectedRegion] = useState<RegionFilter>('Global');
  const [visaOnly, setVisaOnly] = useState(false);

  const [isSearching, setIsSearching] = useState(false);
  const [isParsingCv, setIsParsingCv] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [lastRetryPayload, setLastRetryPayload] = useState<{
    query: string;
    region: RegionFilter;
    visaOnly: boolean;
  } | null>(null);

  // In-memory Searcher/Client session (never stored in localStorage)
  const [clientSession, setClientSession] = useState<{
    token: string;
    user: PortalUserPublic;
  } | null>(null);
  const [clientAuthModalOpen, setClientAuthModalOpen] = useState(false);
  const [interestedKeys, setInterestedKeys] = useState<Set<string>>(new Set());
  const [interestToast, setInterestToast] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const dragCounterRef = useRef(0);
  const adminLogoClicksRef = useRef<number[]>([]);

  // Persist to localStorage
  useEffect(() => {
    saveSessions(sessions);
  }, [sessions]);

  useEffect(() => {
    saveSavedJobs(savedJobs);
  }, [savedJobs]);

  useEffect(() => {
    saveCvProfile(cvProfile);
  }, [cvProfile]);

  useEffect(() => {
    saveAgencyBranding(agencyBranding);
  }, [agencyBranding]);

  // Load client's existing "I'm Interested" keys when logged in
  const refreshClientInterestKeys = useCallback(async (token: string) => {
    try {
      const res = await fetch('/api/client/applications', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        setClientSession(null);
        setInterestedKeys(new Set());
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as {
          applications?: Array<{ company: string; role: string }>;
        };
        const keys = new Set<string>();
        for (const a of data.applications || []) {
          keys.add(`${(a.company || '').toLowerCase()}::${(a.role || '').toLowerCase()}`);
        }
        setInterestedKeys(keys);
      }
    } catch {
      // Keep current keys on transient error
    }
  }, []);

  const handleClientAuthSuccess = useCallback(
    (token: string, user: PortalUserPublic) => {
      // Clear any previous client's cached interest keys and active search view
      setInterestedKeys(new Set());
      setInterestToast('');
      setActiveSessionId(null);
      setClientSession({ token, user });
      setClientAuthModalOpen(false);
      // Sync user's parsed CV profile into active state for matched search UX
      setCvProfile({
        fileName: user.cvFileName || 'Registered CV',
        uploadedAt: user.createdAt,
        fullName: user.fullName,
        jobTitle: user.jobTitle || 'Candidate',
        yearsExperience: user.yearsExperience || 'Not specified',
        email: user.email,
        phone: user.phone,
        currentLocation: '',
        skills: user.skills || [],
        languages: user.languages || [],
        education: user.education || '',
        summary: user.summary || '',
        suggestedRoles: user.jobTitle ? [user.jobTitle] : [],
        targetCountries: [],
      });
      void refreshClientInterestKeys(token);
      setActiveView('search');
    },
    [refreshClientInterestKeys]
  );

  const handleClientLogout = () => {
    setClientSession(null);
    setInterestedKeys(new Set());
    setInterestToast('');
    setCvProfile(null);
    setActiveSessionId(null);
    if (activeView === 'my-status') {
      setActiveView('search');
    }
  };

  const handleMarkInterested = useCallback(
    async (job: JobListing) => {
      if (!clientSession) {
        setClientAuthModalOpen(true);
        return;
      }
      const res = await fetch('/api/client/applications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${clientSession.token}`,
        },
        body: JSON.stringify({
          jobId: job.id,
          company: job.company,
          country: job.country,
          role: job.role,
        }),
      });
      const data = await res.json();
      if (res.status === 401) {
        setClientSession(null);
        setClientAuthModalOpen(true);
        return;
      }
      if (!res.ok) {
        setUploadError(data.error || 'Could not submit your interest.');
        return;
      }
      const key = `${job.company.toLowerCase()}::${job.role.toLowerCase()}`;
      setInterestedKeys((prev) => {
        const next = new Set(prev);
        next.add(key);
        return next;
      });
      setInterestToast(`Sent! ${job.role} at ${job.company} is now pending Admin approval.`);
      setTimeout(() => setInterestToast(''), 3500);
    },
    [clientSession]
  );

  const fetchSharedRoster = useCallback(async (token?: string) => {
    const authToken = token ?? adminSession?.token;
    if (!authToken) return;
    setIsSyncingRoster(true);
    try {
      const res = await fetch('/api/candidates', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.status === 401 || res.status === 403) {
        setAdminSession(null);
        setRoster([]);
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as { candidates?: RosterCandidate[] };
        if (Array.isArray(data.candidates)) {
          setRoster(data.candidates);
        }
      }
    } catch {
      // Keep current roster view if offline momentarily
    } finally {
      setIsSyncingRoster(false);
    }
  }, [adminSession?.token]);

  const fetchSharedBranding = useCallback(async (token: string) => {
    try {
      const res = await fetch('/api/agency-settings', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { branding?: AgencyBranding | null };
        if (data.branding && typeof data.branding === 'object') {
          setAgencyBranding((prev) => ({
            ...prev,
            ...data.branding,
          }));
        }
      }
    } catch {
      // Fallback to local agency branding
    }
  }, []);

  const handleAdminUnlocked = useCallback(
    (session: AdminSession) => {
      setAdminSession(session);
      void fetchSharedRoster(session.token);
      void fetchSharedBranding(session.token);
    },
    [fetchSharedRoster, fetchSharedBranding]
  );

  const handleAdminLogout = useCallback(async () => {
    const wasFirebase = adminSession?.method === 'firebase';
    setAdminSession(null);
    setRoster([]);
    setAgencyDrawerOpen(false);
    setMatchModal({ open: false, job: null });
    if (
      activeView === 'roster' ||
      activeView === 'applications' ||
      activeView === 'approvals'
    ) {
      setActiveView('search');
    }
    if (wasFirebase) {
      try {
        await logOutFirebase();
      } catch {
        // Ignore sign-out errors
      }
    }
  }, [adminSession?.method, activeView]);

  const handleAgencyBrandingChange = useCallback(
    (next: AgencyBranding) => {
      setAgencyBranding(next);
      if (adminSession?.token) {
        void fetch('/api/agency-settings', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminSession.token}`,
          },
          body: JSON.stringify({ branding: next }),
        }).catch(() => {});
      }
    },
    [adminSession?.token]
  );

  useEffect(() => {
    saveTailoredState({
      resume: tailoredResume,
      targetJobDescription,
      theme: resumeTheme,
      photoDataUrl,
      photoShape,
      sourceFileName: tailorSourceFileName,
    });
  }, [
    tailoredResume,
    targetJobDescription,
    resumeTheme,
    photoDataUrl,
    photoShape,
    tailorSourceFileName,
  ]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? null,
    [sessions, activeSessionId]
  );

  const savedJobIds = useMemo(
    () => new Set(savedJobs.map((j) => j.id)),
    [savedJobs]
  );

  // Auto-scroll when new messages arrive
  useEffect(() => {
    if (activeView === 'search') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [activeSession?.messages.length, isSearching, isParsingCv, activeView]);

  const appendMessageToSession = useCallback(
    (
      targetSessionId: string,
      message: ChatMessage,
      sessionMeta?: { title?: string; region?: RegionFilter; visaOnly?: boolean }
    ) => {
      setSessions((prev) => {
        const exists = prev.some((s) => s.id === targetSessionId);
        const now = new Date().toISOString();
        if (!exists) {
          const newSession: SearchSession = {
            id: targetSessionId,
            title: sessionMeta?.title || 'Job Search',
            createdAt: now,
            updatedAt: now,
            region: sessionMeta?.region || 'Global',
            visaOnly: sessionMeta?.visaOnly ?? false,
            messages: [message],
          };
          return [newSession, ...prev];
        }
        return prev
          .map((s) =>
            s.id === targetSessionId
              ? {
                  ...s,
                  title: sessionMeta?.title || s.title,
                  region: sessionMeta?.region ?? s.region,
                  visaOnly: sessionMeta?.visaOnly ?? s.visaOnly,
                  updatedAt: now,
                  messages: [...s.messages, message],
                }
              : s
          )
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      });
    },
    []
  );

  const executeJobSearch = useCallback(
    async (params: {
      query: string;
      region: RegionFilter;
      visaOnly: boolean;
      overrideProfile?: CVProfile | null;
      skipUserMessage?: boolean;
      sessionIdOverride?: string;
    }) => {
      const trimmed = params.query.trim();
      if (!trimmed || isSearching) return;

      const sessionId = params.sessionIdOverride || activeSessionId || createId();
      if (!activeSessionId || params.sessionIdOverride) {
        setActiveSessionId(sessionId);
      }
      const authToken = adminSession?.token || clientSession?.token || '';
      if (!authToken) {
        setActiveView('search');
        setClientAuthModalOpen(true);
        return;
      }

      setActiveView('search');
      setUploadError('');
      setLastRetryPayload({
        query: trimmed,
        region: params.region,
        visaOnly: params.visaOnly,
      });

      const titleSnippet =
        trimmed.length > 48 ? `${trimmed.slice(0, 48).trim()}...` : trimmed;

      if (!params.skipUserMessage) {
        appendMessageToSession(
          sessionId,
          {
            id: createId(),
            role: 'user',
            content: trimmed,
            createdAt: new Date().toISOString(),
            region: params.region,
            visaOnly: params.visaOnly,
          },
          {
            title:
              activeSession && activeSession.id === sessionId
                ? activeSession.title
                : titleSnippet,
            region: params.region,
            visaOnly: params.visaOnly,
          }
        );
      }

      setQueryInput('');
      setIsSearching(true);

      try {
        const res = await fetch('/api/search-jobs', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            query: trimmed,
            region: params.region,
            visaOnly: params.visaOnly,
            cvProfile: params.overrideProfile !== undefined ? params.overrideProfile : cvProfile,
          }),
        });

        const data = await res.json();
        if (res.status === 401) {
          if (!adminSession) {
            setClientSession(null);
            setClientAuthModalOpen(true);
          }
          throw new Error(data.error || 'Please log in before searching for jobs.');
        }
        if (!res.ok) {
          throw new Error(data.error || 'Live job search failed. Please try again.');
        }

        appendMessageToSession(sessionId, {
          id: createId(),
          role: 'assistant',
          content: data.summary || 'Completed live job search.',
          createdAt: new Date().toISOString(),
          region: params.region,
          visaOnly: params.visaOnly,
          jobs: Array.isArray(data.jobs) ? data.jobs : [],
          sources: Array.isArray(data.sources) ? data.sources : [],
          coverLetterSubject: data.coverLetterSubject,
          coverLetterBody: data.coverLetterBody,
          searchQueryUsed: data.searchQueryUsed || trimmed,
          notice: typeof data.notice === 'string' && data.notice.trim() ? data.notice.trim() : undefined,
          isFallback: Boolean(data.isFallback),
        });
      } catch (err) {
        appendMessageToSession(sessionId, {
          id: createId(),
          role: 'assistant',
          content:
            err instanceof Error
              ? err.message
              : 'Something went wrong while fetching live jobs.',
          createdAt: new Date().toISOString(),
          error: true,
        });
      } finally {
        setIsSearching(false);
      }
    },
    [activeSessionId, activeSession, appendMessageToSession, cvProfile, isSearching, adminSession, clientSession]
  );

  const handleCvUpload = useCallback(
    async (file: File, autoSearch = true) => {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      if (!ALLOWED_EXTENSIONS.has(ext) && !file.type.startsWith('image/') && !file.type.startsWith('text/')) {
        setUploadError('Please upload a PDF, image (PNG/JPG/WebP), or text resume (.txt, .md, .csv).');
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        setUploadError('File exceeds the 10 MB size limit. Please upload a smaller resume.');
        return;
      }

      setUploadError('');
      setIsParsingCv(true);

      const sessionId = activeSessionId || createId();
      if (autoSearch) {
        setActiveSessionId(sessionId);
        setActiveView('search');
        appendMessageToSession(
          sessionId,
          {
            id: createId(),
            role: 'user',
            content: queryInput.trim()
              ? `Uploaded CV: ${file.name} — ${queryInput.trim()}`
              : `Uploaded CV for automatic job matching: ${file.name}`,
            createdAt: new Date().toISOString(),
            attachedFile: {
              fileName: file.name,
              mimeType: inferMimeType(file),
              sizeBytes: file.size,
            },
            region: selectedRegion,
            visaOnly,
          },
          {
            title: `CV Match: ${file.name.replace(/\.[^/.]+$/, '').slice(0, 32)}`,
            region: selectedRegion,
            visaOnly,
          }
        );
      }

      try {
        const mimeType = inferMimeType(file);
        let payload: Record<string, unknown> = {
          fileName: file.name,
          mimeType,
        };
        if (mimeType.startsWith('text/')) {
          payload.textContent = await file.text();
        } else {
          payload.dataBase64 = await fileToBase64(file);
        }

        const res = await fetch('/api/parse-cv', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Could not extract details from your CV.');
        }

        const extracted: CVProfile = data.profile;
        setCvProfile(extracted);
        setIsParsingCv(false);

        if (autoSearch) {
          const userNote = queryInput.trim();
          const targetDesc =
            extracted.targetCountries.length > 0
              ? extracted.targetCountries.join(', ')
              : selectedRegion !== 'Global'
              ? selectedRegion
              : 'Europe, UAE, UK, Canada, and Australia';

          const autoQuery = userNote
            ? `${extracted.jobTitle} jobs matching ${userNote}`
            : `Latest ${extracted.jobTitle} jobs in ${targetDesc}${
                visaOnly ? ' with visa sponsorship' : ''
              }`;

          appendMessageToSession(sessionId, {
            id: createId(),
            role: 'assistant',
            content: `I extracted your resume profile (${extracted.jobTitle}, ${extracted.yearsExperience}). Searching live hirings matching your skills in ${targetDesc} now.`,
            createdAt: new Date().toISOString(),
            extractedProfile: extracted,
          });

          await executeJobSearch({
            query: autoQuery,
            region: selectedRegion,
            visaOnly,
            overrideProfile: extracted,
            skipUserMessage: true,
            sessionIdOverride: sessionId,
          });
        }
      } catch (err) {
        setIsParsingCv(false);
        const msg = err instanceof Error ? err.message : 'Failed to parse CV.';
        setUploadError(msg);
        if (autoSearch) {
          appendMessageToSession(sessionId, {
            id: createId(),
            role: 'assistant',
            content: msg,
            createdAt: new Date().toISOString(),
            error: true,
          });
        }
      }
    },
    [activeSessionId, appendMessageToSession, executeJobSearch, queryInput, selectedRegion, visaOnly]
  );

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleCvUpload(file, true);
    }
    e.target.value = '';
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void executeJobSearch({
      query: queryInput,
      region: selectedRegion,
      visaOnly,
    });
  };

  const handleNewSearch = () => {
    setActiveSessionId(null);
    setActiveView('search');
    setQueryInput('');
    setUploadError('');
    setMobileMenuOpen(false);
  };

  const handleDeleteSession = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (activeSessionId === id) {
        setActiveSessionId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  const handleToggleSaveJob = (job: JobListing) => {
    setSavedJobs((prev) => {
      if (prev.some((j) => j.id === job.id)) {
        return prev.filter((j) => j.id !== job.id);
      }
      return [
        {
          ...job,
          savedAt: new Date().toISOString(),
          applicationStatus: job.applicationStatus || 'Saved',
        },
        ...prev,
      ];
    });
  };

  const handleUpdateJobStatus = (jobId: string, status: ApplicationStatus) => {
    setSavedJobs((prev) =>
      prev.map((job) =>
        job.id === jobId ? { ...job, applicationStatus: status } : job
      )
    );
  };

  const handleUpdateJobNotes = (jobId: string, notes: string) => {
    setSavedJobs((prev) =>
      prev.map((job) => (job.id === jobId ? { ...job, notes } : job))
    );
  };

  const handleRemoveSavedJob = (jobId: string) => {
    setSavedJobs((prev) => prev.filter((job) => job.id !== jobId));
  };

  const handleCandidateSaved = (candidate: RosterCandidate) => {
    setRoster((prev) => [
      candidate,
      ...prev.filter((c) => c.id !== candidate.id),
    ]);
  };

  const handleUpdateCandidateStatus = async (
    id: string,
    status: CandidateStatus
  ) => {
    if (!adminSession?.token) return;
    setRoster((prev) =>
      prev.map((c) => (c.id === id ? { ...c, status } : c))
    );
    try {
      const res = await fetch(`/api/candidates/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminSession.token}`,
        },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) {
        await fetchSharedRoster();
      }
    } catch {
      await fetchSharedRoster();
    }
  };

  const handleRemoveCandidate = async (id: string) => {
    if (!adminSession?.token) return;
    setRoster((prev) => prev.filter((c) => c.id !== id));
    try {
      const res = await fetch(`/api/candidates/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminSession.token}` },
      });
      if (!res.ok) {
        await fetchSharedRoster();
      }
    } catch {
      await fetchSharedRoster();
    }
  };

  const handleSearchJobsForCandidate = (candidate: RosterCandidate) => {
    const syncedProfile: CVProfile = {
      fileName: candidate.fileName,
      uploadedAt: candidate.uploadedAt,
      fullName: candidate.fullName,
      jobTitle: candidate.jobTitle,
      yearsExperience: candidate.yearsExperience,
      email: candidate.email,
      phone: candidate.phone,
      currentLocation: candidate.currentLocation,
      skills: candidate.skills,
      languages: candidate.languages,
      education: candidate.education,
      summary: candidate.summary,
      suggestedRoles: [candidate.jobTitle],
      targetCountries: candidate.targetCountries,
    };
    setCvProfile(syncedProfile);

    const destination =
      candidate.targetCountries.length > 0
        ? candidate.targetCountries.join(', ')
        : selectedRegion !== 'Global'
        ? selectedRegion
        : 'Europe, UAE, UK, Canada, and Australia';

    const autoQuery = `Latest ${candidate.jobTitle} jobs in ${destination}${
      visaOnly ? ' with visa sponsorship' : ''
    }`;

    const newSessionId = createId();
    appendMessageToSession(
      newSessionId,
      {
        id: createId(),
        role: 'user',
        content: `Find live jobs for candidate ${candidate.candidateCode}: ${candidate.fullName} — ${candidate.jobTitle}`,
        createdAt: new Date().toISOString(),
        region: selectedRegion,
        visaOnly,
      },
      {
        title: `Candidate: ${candidate.fullName.slice(0, 26)}`,
        region: selectedRegion,
        visaOnly,
      }
    );

    void executeJobSearch({
      query: autoQuery,
      region: selectedRegion,
      visaOnly,
      overrideProfile: syncedProfile,
      skipUserMessage: true,
      sessionIdOverride: newSessionId,
    });
  };

  const handleFormatAgencyCv = (
    candidate: RosterCandidate,
    job?: JobListing,
    candidatePhotoUrl?: string | null
  ) => {
    const syncedProfile: CVProfile = {
      fileName: candidate.fileName,
      uploadedAt: candidate.uploadedAt,
      fullName: candidate.fullName,
      jobTitle: candidate.jobTitle,
      yearsExperience: candidate.yearsExperience,
      email: candidate.email,
      phone: candidate.phone,
      currentLocation: candidate.currentLocation,
      skills: candidate.skills,
      languages: candidate.languages,
      education: candidate.education,
      summary: candidate.summary,
      suggestedRoles: [candidate.jobTitle],
      targetCountries: candidate.targetCountries,
    };
    setCvProfile(syncedProfile);

    const initialResume: TailoredResume = {
      fullName: candidate.fullName,
      jobTitle: job ? `${candidate.jobTitle} (${job.role})` : candidate.jobTitle,
      email: candidate.email,
      phone: candidate.phone,
      location: candidate.currentLocation,
      websiteOrLinkedIn: '',
      summary:
        candidate.summary ||
        `Results-driven ${candidate.jobTitle} with ${candidate.yearsExperience} of hands-on experience seeking international placement.`,
      coreSkills: candidate.skills,
      experience: [],
      education: candidate.education
        ? [
            {
              degree: candidate.education,
              institution: '',
              location: '',
              year: '',
              details: '',
            },
          ]
        : [],
      certifications: [],
      languages: candidate.languages,
      yearsExperience: candidate.yearsExperience,
      suggestedTargetCountries: candidate.targetCountries,
      tailorNotes: job
        ? `Loaded from Agency Roster (${candidate.candidateCode}) for ${job.company} — ${job.role}. Click Auto-Revise & Polish or Re-Tailor to expand work history.`
        : `Loaded from Agency Roster (${candidate.candidateCode}). Click Auto-Revise & Polish to expand bullet points with agency branding.`,
    };

    setTailoredResume(initialResume);
    setTailorSourceFileName(candidate.fileName);
    if (candidatePhotoUrl) {
      setPhotoDataUrl(candidatePhotoUrl);
    }
    if (job) {
      setTargetJobDescription(
        `${job.role} at ${job.company} (${job.city ? `${job.city}, ` : ''}${job.country}). Experience: ${job.experience}. Visa: ${job.visaStatus}. Benefits: ${job.salaryBenefits}.`
      );
    }
    setActiveView('tailor');
    setMatchModal({ open: false, job: null });
  };

  // Drag & drop handlers for CV upload
  const onDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current += 1;
    if (e.dataTransfer.types.includes('Files')) {
      setIsDraggingFile(true);
    }
  };
  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };
  const onDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current -= 1;
    if (dragCounterRef.current <= 0) {
      dragCounterRef.current = 0;
      setIsDraggingFile(false);
    }
  };
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current = 0;
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleCvUpload(file, true);
    }
  };

  return (
    <div className="flex h-screen flex-col overflow-x-hidden overflow-y-hidden bg-[#F8FAFC] text-slate-900">
      {/* Sleek Sticky Translucent Glassmorphism Navbar */}
      <header className="sticky top-0 z-30 flex h-15 shrink-0 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur-md sm:h-16 sm:px-6 lg:px-8">
        {/* Zone 1: Custom Modern Icon + Wordmark (preserves secret 6-click Admin trigger) */}
        <div className="flex items-center shrink-0">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              const now = Date.now();
              const recent = adminLogoClicksRef.current.filter((ts) => now - ts <= 3000);
              recent.push(now);
              if (recent.length >= 6) {
                adminLogoClicksRef.current = [];
                setAdminModalOpen(true);
                return;
              }
              adminLogoClicksRef.current = recent;
              setActiveView('search');
            }}
            className="inline-flex select-none items-center gap-2 whitespace-nowrap shrink-0 sm:gap-2.5"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#0B1120] via-[#1E3A8A] to-[#2563EB] text-white shadow-sm sm:h-9 sm:w-9">
              <Globe2 className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            </span>
            <span className="font-display text-base font-extrabold tracking-tight text-slate-900 sm:text-lg">
              AtlasHire
            </span>
          </a>
        </div>

        {/* Zone 2: Centered Pill-Style Navigation Tabs (Desktop & Tablet >= 768px only) */}
        <nav className="hidden items-center gap-1 rounded-xl border border-slate-200/70 bg-slate-100/85 p-1 text-xs font-semibold md:flex sm:text-[13px]">
          <button
            type="button"
            onClick={() => setActiveView('search')}
            className={`rounded-lg px-3 py-1.5 transition-all whitespace-nowrap shrink-0 ${
              activeView === 'search'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span className="hidden sm:inline">Global Job Search</span>
            <span className="sm:hidden">Jobs</span>
          </button>
          {clientSession && !isAdmin && (
            <button
              type="button"
              onClick={() => setActiveView('my-status')}
              className={`rounded-lg px-3 py-1.5 transition-all whitespace-nowrap shrink-0 ${
                activeView === 'my-status'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span className="hidden sm:inline">My Applications &amp; Status</span>
              <span className="sm:hidden">My Status</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveView('tailor')}
            className={`rounded-lg px-3 py-1.5 transition-all whitespace-nowrap shrink-0 ${
              activeView === 'tailor'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tailor Your CV
          </button>
          {!isAdmin && !clientSession && (
            <button
              type="button"
              onClick={() => setActiveView('apply')}
              className={`rounded-lg px-3 py-1.5 transition-all whitespace-nowrap shrink-0 ${
                activeView === 'apply'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span className="hidden sm:inline">Apply / Register</span>
              <span className="sm:hidden">Apply</span>
            </button>
          )}
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => setActiveView('approvals')}
                className={`rounded-lg px-3 py-1.5 transition-all whitespace-nowrap shrink-0 ${
                  activeView === 'approvals'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className="hidden lg:inline">Admin Approvals</span>
                <span className="lg:hidden">Approvals</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveView('applications')}
                className={`rounded-lg px-3 py-1.5 transition-all whitespace-nowrap shrink-0 ${
                  activeView === 'applications'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className="hidden sm:inline">Saved Jobs</span>
                <span className="sm:hidden">Saved</span>
                {savedJobs.length > 0 && (
                  <span className="ml-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                    {savedJobs.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveView('roster');
                  void fetchSharedRoster();
                }}
                className={`rounded-lg px-3 py-1.5 transition-all whitespace-nowrap shrink-0 ${
                  activeView === 'roster'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className="hidden lg:inline">Candidate Roster</span>
                <span className="lg:hidden">Roster</span>
                {roster.length > 0 && (
                  <span className="ml-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                    {roster.length}
                  </span>
                )}
              </button>
            </>
          )}
        </nav>

        {/* Zone 3: Buy Portal + User Profile Pill / Sign In / Admin Mode Active (Logout) */}
        <div className="flex items-center gap-1.5 shrink-0 sm:gap-2">
          <button
            type="button"
            onClick={() => openPricingModal(null)}
            className={`${
              isAdmin ? 'hidden xl:inline-flex' : 'inline-flex'
            } h-8 items-center gap-1.5 rounded-full bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] px-3 text-[11px] font-semibold text-white shadow-sm transition-all hover:from-blue-600 hover:to-blue-800 hover:shadow-md whitespace-nowrap shrink-0 sm:h-9 sm:px-3.5 sm:text-xs`}
          >
            <Rocket className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Buy This Portal</span>
            <span className="lg:hidden">Buy Portal</span>
          </button>
          {isAdmin ? (
            <>
              <button
                type="button"
                onClick={() => setAgencyDrawerOpen(true)}
                className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  agencyBranding.blindCvMode
                    ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                }`}
                title="Configure agency name, logo, and Blind CV Mode"
              >
                {agencyBranding.blindCvMode ? (
                  <EyeOff className="h-3.5 w-3.5 text-amber-700" />
                ) : (
                  <Building2 className="h-3.5 w-3.5 text-slate-500" />
                )}
                <span className="hidden xl:inline">
                  {agencyBranding.blindCvMode ? 'Agency · Blind' : 'Branding'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => void handleAdminLogout()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-100 whitespace-nowrap shrink-0"
                title={`Signed in as ${adminSession?.label}. Click to log out of Admin Mode.`}
              >
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                <span className="hidden sm:inline">Admin Mode Active (Logout)</span>
                <span className="sm:hidden">Admin Logout</span>
              </button>
              <button
                type="button"
                onClick={handleNewSearch}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0F172A] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">New Search</span>
                <span className="sm:hidden">New</span>
              </button>
            </>
          ) : clientSession ? (
            <button
              type="button"
              onClick={handleClientLogout}
              className="inline-flex h-9 items-center gap-2 rounded-full border border-slate-200 bg-white pl-1.5 pr-3 text-xs font-semibold text-slate-800 shadow-xs transition-all hover:border-blue-200 hover:bg-blue-50/40 whitespace-nowrap shrink-0"
              title={`Signed in as ${clientSession.user.fullName}. Click to sign out.`}
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] text-[11px] font-bold text-white">
                {clientSession.user.fullName.charAt(0).toUpperCase()}
              </span>
              <span className="hidden sm:inline max-w-[130px] truncate">
                {clientSession.user.fullName}
              </span>
              <LogOut className="h-3.5 w-3.5 text-slate-400" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setClientAuthModalOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] px-4 text-xs font-semibold text-white shadow-sm transition-all hover:from-blue-600 hover:to-blue-800 hover:shadow-md whitespace-nowrap shrink-0"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Full-Width Content Viewport (bottom padding reserves space for fixed mobile nav bar) */}
      <div className="relative flex min-h-0 flex-1 overflow-x-hidden overflow-y-hidden pb-16 md:pb-0">
        <main
          className="relative flex min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-hidden"
          onDragEnter={
            activeView === 'tailor' || activeView === 'roster' || activeView === 'apply'
              ? undefined
              : onDragEnter
          }
          onDragOver={
            activeView === 'tailor' || activeView === 'roster' || activeView === 'apply'
              ? undefined
              : onDragOver
          }
          onDragLeave={
            activeView === 'tailor' || activeView === 'roster' || activeView === 'apply'
              ? undefined
              : onDragLeave
          }
          onDrop={
            activeView === 'tailor' || activeView === 'roster' || activeView === 'apply'
              ? undefined
              : onDrop
          }
        >
          {/* Drag-and-drop overlay */}
          {isDraggingFile && (
            <div className="absolute inset-4 z-30 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-blue-500 bg-blue-50/95 text-center backdrop-blur-[1px]">
              <FileUp className="h-8 w-8 text-blue-700" />
              <p className="mt-2 font-display text-lg font-bold text-blue-950">
                Drop your CV to extract skills and match live jobs
              </p>
              <p className="mt-1 text-xs text-blue-800">
                Supports PDF, PNG, JPG, WebP, or text resumes up to 10 MB
              </p>
            </div>
          )}

          {/* Hidden shared file input */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.csv,application/pdf,image/png,image/jpeg,image/webp,text/plain"
            onChange={handleFileInputChange}
            className="hidden"
          />

          {activeView === 'tailor' ? (
            <div className="flex-1 overflow-y-auto">
              {!isAdmin && !clientSession ? (
                <div className="mx-auto flex min-h-[70vh] w-full max-w-2xl items-center justify-center px-4 py-12 sm:px-6">
                  <div className="w-full overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
                    <div className="hero-navy-surface relative overflow-hidden px-6 py-7 text-white sm:px-8">
                      <div className="subtle-dot-grid pointer-events-none absolute inset-0 opacity-25" />
                      <div className="relative z-10 flex items-center gap-3.5">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20">
                          <Lock className="h-5 w-5 text-blue-200" />
                        </div>
                        <div>
                          <h1 className="font-display text-xl font-bold tracking-tight text-white sm:text-2xl">
                            Sign In to Unlock AI CV Tailor
                          </h1>
                          <p className="mt-1 text-xs text-slate-300 sm:text-sm">
                            Jobseeker account required to generate tailored executive resumes.
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="px-6 py-7 sm:px-8">
                      <ul className="space-y-3 text-sm text-slate-600">
                        <li className="flex items-start gap-2.5">
                          <FileText className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
                          <span>
                            Format an ATS-ready executive A4 CV with instant PDF and Word (.docx) downloads.
                          </span>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                          <span>
                            Includes 1 free full tailored CV generation every 24 hours for registered Jobseekers.
                          </span>
                        </li>
                      </ul>

                      <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
                        <button
                          type="button"
                          onClick={() => setClientAuthModalOpen(true)}
                          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] px-6 text-sm font-semibold text-white shadow-sm transition-all hover:shadow-md whitespace-nowrap"
                        >
                          <LogIn className="h-4 w-4" />
                          Log In or Create Free Account
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <TailorCvView
                  authToken={adminSession?.token || clientSession?.token || ''}
                  isAdmin={isAdmin}
                  userId={clientSession?.user.id}
                  userEmail={clientSession?.user.email}
                  resume={tailoredResume}
                  onChangeResume={setTailoredResume}
                  targetJobDescription={targetJobDescription}
                  onChangeTargetJd={setTargetJobDescription}
                  theme={resumeTheme}
                  onChangeTheme={setResumeTheme}
                  photoDataUrl={photoDataUrl}
                  onChangePhotoDataUrl={setPhotoDataUrl}
                  photoShape={photoShape}
                  onChangePhotoShape={setPhotoShape}
                  sourceFileName={tailorSourceFileName}
                  onChangeSourceFileName={setTailorSourceFileName}
                  existingCvProfile={cvProfile}
                agencyBranding={
                  isAdmin
                    ? agencyBranding
                    : {
                        agencyName: '',
                        agencyEmail: '',
                        agencyPhone: '',
                        agencyWebsite: '',
                        logoDataUrl: null,
                        blindCvMode: false,
                      }
                }
                onOpenAgencyBranding={() => {
                  if (isAdmin) {
                    setAgencyDrawerOpen(true);
                  }
                }}
                onOpenInterviewPrep={(resume) =>
                  setInterviewModal({
                    open: true,
                    role: resume.jobTitle,
                    company: 'International Employer',
                    country: resume.suggestedTargetCountries[0] || '',
                    resume,
                  })
                }
                onFindMatchingJobs={(tailored, targetJd) => {
                  const syncedProfile: CVProfile = {
                    fileName: tailorSourceFileName || `${tailored.fullName} — Tailored CV`,
                    uploadedAt: new Date().toISOString(),
                    fullName: tailored.fullName,
                    jobTitle: tailored.jobTitle,
                    yearsExperience: tailored.yearsExperience || 'Experienced',
                    email: tailored.email,
                    phone: tailored.phone,
                    currentLocation: tailored.location,
                    skills: tailored.coreSkills,
                    languages: tailored.languages,
                    education: tailored.education
                      .map((e) => [e.degree, e.institution, e.year].filter(Boolean).join(', '))
                      .join(' | '),
                    summary: tailored.summary,
                    suggestedRoles: [tailored.jobTitle],
                    targetCountries: tailored.suggestedTargetCountries,
                  };
                  setCvProfile(syncedProfile);

                  const destination =
                    tailored.suggestedTargetCountries.length > 0
                      ? tailored.suggestedTargetCountries.join(', ')
                      : selectedRegion !== 'Global'
                      ? selectedRegion
                      : 'Europe, UAE, UK, Canada, and Australia';

                  const jdHint = targetJd.trim()
                    ? ` (targeting: ${targetJd.trim().slice(0, 90)})`
                    : '';

                  const searchQuery = `Latest ${tailored.jobTitle} jobs in ${destination}${
                    visaOnly ? ' with visa sponsorship' : ''
                  }${jdHint}`;

                  const newSessionId = createId();
                  appendMessageToSession(
                    newSessionId,
                    {
                      id: createId(),
                      role: 'user',
                      content: `Find live jobs matching my tailored CV: ${tailored.fullName} — ${tailored.jobTitle}`,
                      createdAt: new Date().toISOString(),
                      region: selectedRegion,
                      visaOnly,
                    },
                    {
                      title: `Tailored Match: ${tailored.jobTitle.slice(0, 32)}`,
                      region: selectedRegion,
                      visaOnly,
                    }
                  );

                  void executeJobSearch({
                    query: searchQuery,
                    region: selectedRegion,
                    visaOnly,
                    overrideProfile: syncedProfile,
                    skipUserMessage: true,
                    sessionIdOverride: newSessionId,
                  });
                }}
                />
              )}
            </div>
          ) : activeView === 'apply' ? (
            <div className="flex-1 overflow-y-auto">
              <PublicApplyView
                onGoToTailor={() => setActiveView('tailor')}
                onGoToJobs={() => setActiveView('search')}
              />
            </div>
          ) : activeView === 'applications' && isAdmin ? (
            <div className="flex-1 overflow-y-auto">
              <MyApplicationsView
                jobs={savedJobs}
                onUpdateJobStatus={handleUpdateJobStatus}
                onUpdateJobNotes={handleUpdateJobNotes}
                onRemoveJob={handleRemoveSavedJob}
                onClearAll={() => setSavedJobs([])}
                onGoToSearch={() => setActiveView('search')}
                onOpenInterviewPrep={(job) =>
                  setInterviewModal({
                    open: true,
                    role: job.role,
                    company: job.company,
                    country: job.country,
                    resume: tailoredResume,
                  })
                }
                onOpenMatchCandidates={(job) =>
                  setMatchModal({ open: true, job })
                }
              />
            </div>
          ) : activeView === 'roster' && isAdmin && adminSession ? (
            <div className="flex-1 overflow-y-auto">
              <CandidateRosterView
                roster={roster}
                adminToken={adminSession.token}
                agencyBranding={agencyBranding}
                isSyncing={isSyncingRoster}
                onRefresh={() => fetchSharedRoster()}
                onCandidateSaved={handleCandidateSaved}
                onUpdateCandidateStatus={handleUpdateCandidateStatus}
                onRemoveCandidate={handleRemoveCandidate}
                onSearchJobsForCandidate={handleSearchJobsForCandidate}
                onFormatAgencyCv={(candidate, photoUrl) =>
                  handleFormatAgencyCv(candidate, undefined, photoUrl)
                }
              />
            </div>
          ) : activeView === 'my-status' && clientSession ? (
            <ClientApplicationsStatusView
              clientToken={clientSession.token}
              clientUser={clientSession.user}
              onGoToSearch={() => setActiveView('search')}
            />
          ) : activeView === 'approvals' && isAdmin && adminSession ? (
            <AdminApprovalsView
              adminToken={adminSession.token}
              agencyBranding={agencyBranding}
            />
          ) : activeView === 'cv' ? (
            <div className="flex-1 overflow-y-auto">
              <CvProfileView
                profile={cvProfile}
                uploading={isParsingCv}
                onUploadFile={(file, auto) => void handleCvUpload(file, auto)}
                onUpdateProfile={setCvProfile}
                onClearProfile={() => setCvProfile(null)}
                onRunMatchedSearch={(q, r, v) => {
                  setSelectedRegion(r);
                  setVisaOnly(v);
                  void executeJobSearch({ query: q, region: r, visaOnly: v });
                }}
              />
            </div>
          ) : !isAdmin && !clientSession ? (
            <div className="flex-1 overflow-y-auto overflow-x-hidden">
              <div className="flex flex-col items-center px-4 pb-6 pt-4 sm:pt-10">
                <ClientAuthPanel
                  inline
                  initialMode="register"
                  onSuccess={handleClientAuthSuccess}
                />
              </div>
              <div className="px-4 sm:px-6 lg:px-8">
                <LivePlacementTicker />
                <TopDestinationCards
                  onSelectDestination={(dest) => {
                    setSelectedRegion(dest.region);
                    setVisaOnly(true);
                    setQueryInput(dest.searchQuery);
                    setClientAuthModalOpen(true);
                  }}
                />
              </div>
              <PortalPricingShowcase onSelectTier={(tier) => openPricingModal(tier)} />
              <footer className="mt-4 border-t border-slate-200/80 bg-white">
                <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-4 px-4 py-6 sm:px-6 lg:px-8">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#0F172A] via-[#1E3A8A] to-[#2563EB] text-white">
                      <Globe2 className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="font-display text-sm font-bold text-slate-900">
                        AtlasHire
                      </div>
                      <p className="text-[11px] text-slate-500">
                        © {new Date().getFullYear()} AtlasHire · White-label international recruitment platform
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openPricingModal(null)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] px-4 text-xs font-semibold text-white shadow-sm transition-all hover:from-blue-600 hover:to-blue-800 hover:shadow-md whitespace-nowrap"
                  >
                    <Rocket className="h-3.5 w-3.5" />
                    Buy This Portal
                  </button>
                </div>
              </footer>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto">
              <div className="mx-auto w-full max-w-[1320px] px-4 py-5 sm:px-6 lg:px-8">
                {/* Modern Enterprise Hero Banner + Floating Glassmorphic Search Bar */}
                <section className="relative mb-6">
                  <div className="hero-navy-surface relative overflow-hidden rounded-2xl border border-indigo-400/20 px-5 pb-14 pt-8 text-white shadow-[0_20px_50px_-20px_rgba(15,23,42,0.55)] sm:px-10 sm:pb-16 sm:pt-11">
                    <div className="subtle-dot-grid pointer-events-none absolute inset-0 opacity-35" />
                    <div className="pointer-events-none absolute -top-24 left-1/2 h-48 w-96 -translate-x-1/2 rounded-full bg-blue-500/20 blur-3xl" />
                    <div className="relative z-10 mx-auto max-w-3xl text-center">
                      <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-200 backdrop-blur-sm">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        Verified Global Sponsorship Engine
                      </div>
                      <h1 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-[42px] lg:leading-[1.12] [text-wrap:balance]">
                        Your Gateway to Verified International Careers
                      </h1>
                      <p className="mx-auto mt-3 max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-base">
                        Visa-sponsored hospitality, logistics, and corporate roles across Europe &amp; the Gulf
                      </p>

                      {/* Quick Country / Role Filter Pills */}
                      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                        {[
                          { label: '🇲🇹 Malta Hospitality', query: 'Hospitality and hotel staff jobs in Malta with work permit', region: 'Europe' as RegionFilter, visaOnly: true },
                          { label: '🇬🇷 Greece Seasonal', query: 'Seasonal hotel and resort chef jobs in Greece', region: 'Europe' as RegionFilter, visaOnly: true },
                          { label: '🇩🇪 Germany Logistics', query: 'Warehouse and logistics operator jobs in Germany with visa sponsorship', region: 'Europe' as RegionFilter, visaOnly: true },
                          { label: '🇦🇪 UAE Retail', query: 'Retail and hospitality roles in Dubai UAE with employment visa', region: 'Gulf/UAE' as RegionFilter, visaOnly: true },
                        ].map((chip) => (
                          <button
                            key={chip.label}
                            type="button"
                            onClick={() => {
                              setSelectedRegion(chip.region);
                              setVisaOnly(chip.visaOnly);
                              setQueryInput(chip.query);
                              void executeJobSearch({
                                query: chip.query,
                                region: chip.region,
                                visaOnly: chip.visaOnly,
                              });
                            }}
                            className="inline-flex h-8 items-center rounded-full bg-white/12 px-3.5 text-xs font-medium text-white ring-1 ring-white/20 backdrop-blur-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/22 whitespace-nowrap"
                          >
                            {chip.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Elevated Glassmorphic Floating Search Bar */}
                  <div className="relative z-20 mx-auto -mt-8 max-w-5xl px-1 sm:px-4">
                    <form
                      onSubmit={handleFormSubmit}
                      className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200/90 bg-white/95 p-2 shadow-[0_20px_45px_-18px_rgba(15,23,42,0.28)] backdrop-blur-md transition-all focus-within:border-blue-400 focus-within:ring-4 focus-within:ring-blue-500/10 sm:flex-nowrap"
                    >
                      <div className="relative flex min-w-[180px] flex-1 items-center">
                        <Search className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
                        <input
                          type="text"
                          value={queryInput}
                          onChange={(e) => setQueryInput(e.target.value)}
                          placeholder={
                            cvProfile
                              ? `Search ${cvProfile.jobTitle} roles or any country...`
                              : 'Search role, country, or visa need (e.g., Commis Chef in Malta)...'
                          }
                          className="h-11 w-full bg-transparent pl-9 pr-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                          disabled={isSearching || isParsingCv}
                        />
                      </div>

                      <select
                        value={selectedRegion}
                        onChange={(e) => setSelectedRegion(e.target.value as RegionFilter)}
                        aria-label="Filter by region"
                        className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 focus:border-blue-600 focus:bg-white focus:outline-none"
                      >
                        {REGION_FILTERS.map((region) => (
                          <option key={region} value={region}>
                            {region}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => setVisaOnly((prev) => !prev)}
                        className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          visaOnly
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span className="hidden md:inline">Visa Only</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isParsingCv || isSearching}
                        className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                        title="Upload PDF, image, or text CV"
                      >
                        {isParsingCv ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700" />
                        ) : (
                          <FileUp className="h-3.5 w-3.5" />
                        )}
                        <span className="hidden sm:inline">Upload CV</span>
                      </button>

                      <button
                        type="submit"
                        disabled={!queryInput.trim() || isSearching || isParsingCv}
                        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] px-5 text-xs font-semibold text-white shadow-sm transition-all hover:from-blue-600 hover:to-blue-800 hover:shadow-md disabled:opacity-45 disabled:shadow-none whitespace-nowrap shrink-0"
                      >
                        {isSearching ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        <span>Search</span>
                      </button>
                    </form>
                  </div>

                  {/* Horizontal Active Resume Badge & Recent Searches Chips */}
                  <div className="mx-auto mt-4 flex max-w-5xl flex-wrap items-center gap-2 px-2 sm:px-4">
                    {cvProfile ? (
                      <button
                        type="button"
                        onClick={() => setActiveView('cv')}
                        className="inline-flex h-8 max-w-xs items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-100"
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                        <span className="truncate">
                          Active CV: {cvProfile.fullName} · {cvProfile.jobTitle}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-dashed border-slate-300 bg-white px-3 text-xs font-medium text-slate-600 transition-colors hover:border-blue-400 hover:text-blue-700"
                      >
                        <FileUp className="h-3.5 w-3.5" />
                        Attach CV to auto-match
                      </button>
                    )}

                    {sessions.length > 0 && (
                      <>
                        <span className="mx-1 text-slate-300" aria-hidden="true">|</span>
                        <span className="text-[11px] font-semibold text-slate-400">Recent:</span>
                        {sessions.slice(0, 5).map((session) => {
                          const isActive = session.id === activeSessionId;
                          return (
                            <div
                              key={session.id}
                              className={`inline-flex h-8 items-center gap-1 rounded-full border pl-3 pr-1.5 text-xs transition-colors ${
                                isActive
                                  ? 'border-blue-300 bg-blue-50 font-semibold text-blue-900'
                                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveSessionId(session.id);
                                  setSelectedRegion(session.region);
                                  setVisaOnly(session.visaOnly);
                                  setActiveView('search');
                                }}
                                className="max-w-[160px] truncate whitespace-nowrap"
                              >
                                {session.title}
                              </button>
                              <button
                                type="button"
                                onClick={(e) => handleDeleteSession(session.id, e)}
                                className="rounded-full p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-red-600"
                                aria-label={`Delete search ${session.title}`}
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          );
                        })}
                      </>
                    )}
                  </div>

                  {uploadError && (
                    <div className="mx-auto mt-3 flex max-w-5xl items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-700">
                      <span className="truncate">{uploadError}</span>
                      <button
                        type="button"
                        onClick={() => setUploadError('')}
                        className="shrink-0 text-red-500 hover:text-red-800"
                        aria-label="Dismiss error"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </section>

                {/* Live Trust & Placement Ticker + Interactive Top Destination Cards */}
                <LivePlacementTicker />
                <TopDestinationCards
                  onSelectDestination={(dest) => {
                    setSelectedRegion(dest.region);
                    setVisaOnly(true);
                    setQueryInput(dest.searchQuery);
                    void executeJobSearch({
                      query: dest.searchQuery,
                      region: dest.region,
                      visaOnly: true,
                    });
                  }}
                />

                {/* Popular Searches Cards (Empty State) OR Live Results */}
                {!activeSession || activeSession.messages.length === 0 ? (
                  <div className="mx-auto max-w-5xl pb-8">
                    <div className="mb-3 flex items-center justify-between px-1">
                      <h2 className="font-display text-sm font-bold text-slate-900">
                        Explore Curated Global Searches
                      </h2>
                      <span className="text-xs text-slate-500">
                        Click any category to launch live hiring results
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                      {EXAMPLE_PROMPTS.map((item) => (
                        <button
                          key={item.title}
                          type="button"
                          onClick={() => {
                            setSelectedRegion(item.region);
                            setVisaOnly(item.visaOnly);
                            void executeJobSearch({
                              query: item.query,
                              region: item.region,
                              visaOnly: item.visaOnly,
                            });
                          }}
                          className="group rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-sm transition-all hover:border-blue-200 hover:shadow-md"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display text-sm font-bold text-slate-900 group-hover:text-blue-700">
                              {item.title}
                            </span>
                            <Search className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-blue-600" />
                          </div>
                          <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
                            <span>{item.region}</span>
                            {item.visaOnly && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-medium text-emerald-700">
                                  Visa Sponsorship
                                </span>
                              </>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                    <div className="space-y-6 pb-4">
                      {activeSession.messages.map((msg) => (
                        <div key={msg.id}>
                          {msg.role === 'user' ? (
                            <div className="flex justify-end">
                              <div className="max-w-2xl rounded-2xl rounded-br-sm border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900">
                                <p className="leading-relaxed">{msg.content}</p>
                                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                                  {msg.attachedFile && (
                                    <>
                                      <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                                        <FileText className="h-3 w-3" />
                                        {msg.attachedFile.fileName}
                                      </span>
                                      <span className="font-mono tabular-nums">
                                        {formatBytes(msg.attachedFile.sizeBytes)}
                                      </span>
                                      <span aria-hidden="true">·</span>
                                    </>
                                  )}
                                  {msg.region && <span>{msg.region}</span>}
                                  {msg.visaOnly && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span>Visa Sponsorship Only</span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="max-w-full">
                              {msg.error ? (
                                <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3.5 text-sm text-red-800">
                                  <div className="flex items-start gap-2.5">
                                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
                                    <span>{msg.content}</span>
                                  </div>
                                  {lastRetryPayload && (
                                    <button
                                      type="button"
                                      onClick={() => void executeJobSearch(lastRetryPayload)}
                                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-800 hover:bg-red-100 whitespace-nowrap shrink-0"
                                    >
                                      <RotateCcw className="h-3.5 w-3.5" />
                                      Retry
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <>
                                  {msg.notice && (
                                    <div className="mb-3 flex max-w-4xl items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900">
                                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                                      <span>{msg.notice}</span>
                                    </div>
                                  )}
                                  <p className="max-w-4xl text-sm leading-relaxed text-slate-800">
                                    {msg.content}
                                  </p>

                                  {interestToast && (
                                    <div className="mb-3 max-w-4xl rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800">
                                      {interestToast}
                                    </div>
                                  )}
                                  {msg.jobs && msg.jobs.length > 0 && (
                                    <JobResultsTable
                                      title={msg.searchQueryUsed || activeSession.title}
                                      jobs={msg.jobs}
                                      sources={msg.sources}
                                      region={msg.region}
                                      visaOnlyDefault={msg.visaOnly}
                                      cvProfile={cvProfile}
                                      coverLetterSubject={msg.coverLetterSubject}
                                      coverLetterBody={msg.coverLetterBody}
                                      savedJobIds={savedJobIds}
                                      onToggleSaveJob={handleToggleSaveJob}
                                      isAdmin={isAdmin}
                                      restrictedMode={!isAdmin}
                                      interestedKeys={interestedKeys}
                                      onMarkInterested={!isAdmin ? handleMarkInterested : undefined}
                                      onOpenVisaChecklist={
                                        isAdmin
                                          ? (country, role) =>
                                              setVisaModal({ open: true, country, role })
                                          : undefined
                                      }
                                      onOpenInterviewPrep={
                                        isAdmin
                                          ? (job) =>
                                              setInterviewModal({
                                                open: true,
                                                role: job.role,
                                                company: job.company,
                                                country: job.country,
                                                resume: tailoredResume,
                                              })
                                          : undefined
                                      }
                                      onOpenMatchCandidates={
                                        isAdmin
                                          ? (job) => setMatchModal({ open: true, job })
                                          : undefined
                                      }
                                    />
                                  )}
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      ))}

                      {isParsingCv && (
                        <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs font-medium text-slate-700">
                          <Loader2 className="h-4 w-4 animate-spin text-blue-700" />
                          <span>Extracting job title, skills, experience, and target destinations from your CV...</span>
                        </div>
                      )}

                      {isSearching && <SearchSkeleton />}

                      <div ref={chatEndRef} />
                    </div>
                  )}
              </div>
              <PortalPricingShowcase onSelectTier={(tier) => openPricingModal(tier)} />
              <footer className="mt-4 border-t border-slate-200/80 bg-white">
                <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-4 px-4 py-6 sm:px-6 lg:px-8">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#0F172A] via-[#1E3A8A] to-[#2563EB] text-white">
                      <Globe2 className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="font-display text-sm font-bold text-slate-900">
                        AtlasHire
                      </div>
                      <p className="text-[11px] text-slate-500">
                        © {new Date().getFullYear()} AtlasHire · White-label international recruitment platform
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openPricingModal(null)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] px-4 text-xs font-semibold text-white shadow-sm transition-all hover:from-blue-600 hover:to-blue-800 hover:shadow-md whitespace-nowrap"
                  >
                    <Rocket className="h-3.5 w-3.5" />
                    Buy This Portal
                  </button>
                </div>
              </footer>
            </div>
          )}
        </main>
      </div>

      {/* Global Agency & Intelligence Modals */}
      {clientAuthModalOpen && !isAdmin && !clientSession && (
        <ClientAuthPanel
          onSuccess={handleClientAuthSuccess}
          onClose={() => setClientAuthModalOpen(false)}
        />
      )}
      <AdminLoginModal
        isOpen={adminModalOpen}
        onClose={() => setAdminModalOpen(false)}
        onSuccess={handleAdminUnlocked}
      />
      <AgencyBrandingDrawer
        isOpen={agencyDrawerOpen && isAdmin}
        onClose={() => setAgencyDrawerOpen(false)}
        branding={agencyBranding}
        onChange={handleAgencyBrandingChange}
      />
      <VisaChecklistModal
        isOpen={visaModal.open}
        onClose={() => setVisaModal({ open: false, country: '' })}
        country={visaModal.country}
        role={visaModal.role}
      />
      <InterviewPrepModal
        isOpen={interviewModal.open}
        onClose={() => setInterviewModal({ open: false, role: '' })}
        role={interviewModal.role}
        company={interviewModal.company}
        country={interviewModal.country}
        cvProfile={cvProfile}
        resume={interviewModal.resume}
      />
      <MatchCandidatesModal
        isOpen={matchModal.open && isAdmin}
        onClose={() => setMatchModal({ open: false, job: null })}
        job={matchModal.job}
        roster={roster}
        onFormatAgencyCv={(candidate, job) =>
          handleFormatAgencyCv(candidate, job)
        }
        onOpenRosterTab={() => {
          setMatchModal({ open: false, job: null });
          setActiveView('roster');
          void fetchSharedRoster();
        }}
      />
      <PortalPricingModal
        isOpen={pricingModalOpen}
        initialTier={selectedPricingTier}
        agencyBranding={agencyBranding}
        onClose={() => setPricingModalOpen(false)}
      />

      {/* Sleek Fixed Mobile Bottom Navigation Bar (< 768px) */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 grid h-16 grid-cols-4 border-t border-slate-200/90 bg-white/95 px-2 backdrop-blur-md shadow-[0_-6px_24px_-12px_rgba(15,23,42,0.2)] md:hidden"
        aria-label="Mobile navigation"
      >
        <button
          type="button"
          onClick={() => setActiveView('search')}
          className={`flex flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-semibold transition-colors ${
            activeView === 'search' ? 'text-blue-700' : 'text-slate-500'
          }`}
        >
          <Search className="h-5 w-5" />
          <span>Search</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveView('tailor')}
          className={`flex flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-semibold transition-colors ${
            activeView === 'tailor' ? 'text-blue-700' : 'text-slate-500'
          }`}
        >
          <FileText className="h-5 w-5" />
          <span>Tailor CV</span>
        </button>
        {isAdmin ? (
          <button
            type="button"
            onClick={() => setActiveView('approvals')}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-semibold transition-colors ${
              activeView === 'approvals' ? 'text-blue-700' : 'text-slate-500'
            }`}
          >
            <ShieldCheck className="h-5 w-5" />
            <span>Approvals</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              if (clientSession) setActiveView('my-status');
              else setClientAuthModalOpen(true);
            }}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-semibold transition-colors ${
              activeView === 'my-status' ? 'text-blue-700' : 'text-slate-500'
            }`}
          >
            <ClipboardList className="h-5 w-5" />
            <span>My Apps</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => openPricingModal(null)}
          className={`flex flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-semibold transition-colors ${
            pricingModalOpen ? 'text-blue-700' : 'text-slate-500'
          }`}
        >
          <Rocket className="h-5 w-5" />
          <span>Pricing</span>
        </button>
      </nav>
    </div>
  );
}
