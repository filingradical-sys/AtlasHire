import {
  AgencyBranding,
  CVProfile,
  JobListing,
  PhotoShape,
  ResumeTheme,
  RosterCandidate,
  SearchSession,
  TailoredResume,
} from '../types';

const SESSIONS_KEY = 'atlashire_sessions_v1';
const SAVED_JOBS_KEY = 'atlashire_saved_jobs_v1';
const CV_PROFILE_KEY = 'atlashire_cv_profile_v1';
const TAILORED_STATE_KEY = 'atlashire_tailored_cv_v1';
const AGENCY_BRANDING_KEY = 'atlashire_agency_branding_v1';
const ROSTER_KEY = 'atlashire_candidate_roster_v1';

export interface StoredTailoredState {
  resume: TailoredResume | null;
  targetJobDescription: string;
  theme: ResumeTheme;
  photoDataUrl: string | null;
  photoShape: PhotoShape;
  sourceFileName: string;
}

export const DEFAULT_AGENCY_BRANDING: AgencyBranding = {
  agencyName: '',
  agencyEmail: '',
  agencyPhone: '',
  agencyWebsite: '',
  logoDataUrl: null,
  blindCvMode: false,
};

export function loadSessions(): SearchSession[] {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSessions(sessions: SearchSession[]): void {
  try {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions.slice(0, 25)));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadSavedJobs(): JobListing[] {
  try {
    const raw = localStorage.getItem(SAVED_JOBS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSavedJobs(jobs: JobListing[]): void {
  try {
    localStorage.setItem(SAVED_JOBS_KEY, JSON.stringify(jobs));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadCvProfile(): CVProfile | null {
  try {
    const raw = localStorage.getItem(CV_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as CVProfile) : null;
  } catch {
    return null;
  }
}

export function saveCvProfile(profile: CVProfile | null): void {
  try {
    if (!profile) {
      localStorage.removeItem(CV_PROFILE_KEY);
    } else {
      localStorage.setItem(CV_PROFILE_KEY, JSON.stringify(profile));
    }
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadTailoredState(): StoredTailoredState | null {
  try {
    const raw = localStorage.getItem(TAILORED_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as StoredTailoredState) : null;
  } catch {
    return null;
  }
}

export function saveTailoredState(state: StoredTailoredState): void {
  try {
    localStorage.setItem(TAILORED_STATE_KEY, JSON.stringify(state));
  } catch {
    try {
      localStorage.setItem(
        TAILORED_STATE_KEY,
        JSON.stringify({ ...state, photoDataUrl: null })
      );
    } catch {
      // Ignore gracefully
    }
  }
}

export function loadAgencyBranding(): AgencyBranding {
  try {
    const raw = localStorage.getItem(AGENCY_BRANDING_KEY);
    if (!raw) return { ...DEFAULT_AGENCY_BRANDING };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_AGENCY_BRANDING,
      ...(parsed && typeof parsed === 'object' ? parsed : {}),
    };
  } catch {
    return { ...DEFAULT_AGENCY_BRANDING };
  }
}

export function saveAgencyBranding(branding: AgencyBranding): void {
  try {
    localStorage.setItem(AGENCY_BRANDING_KEY, JSON.stringify(branding));
  } catch {
    try {
      localStorage.setItem(
        AGENCY_BRANDING_KEY,
        JSON.stringify({ ...branding, logoDataUrl: null })
      );
    } catch {
      // Ignore gracefully
    }
  }
}

export function loadRoster(): RosterCandidate[] {
  try {
    const raw = localStorage.getItem(ROSTER_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveRoster(roster: RosterCandidate[]): void {
  try {
    localStorage.setItem(ROSTER_KEY, JSON.stringify(roster));
  } catch {
    // Ignore storage quota errors gracefully
  }
}
