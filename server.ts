import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  createCandidateWithDocuments,
  createJobApplicationSql,
  createPortalInquirySql,
  createPortalUserSql,
  deleteCandidateById,
  deleteJobApplicationSql,
  deletePortalInquirySql,
  findPortalUserByEmailSql,
  findPortalUserByIdSql,
  getAdminPinHash,
  getAgencyBrandingSetting,
  getAppSettingJson,
  getCandidateDocument,
  getJobApplicationByIdSql,
  getOrCreateUser,
  getPortalUserCvDocumentSql,
  listAllJobApplicationsAdminSql,
  listCandidatesWithDocMeta,
  listJobApplicationsByUserSql,
  listPortalInquiriesSql,
  listPortalUsersSql,
  saveAdminPinHashIfUnset,
  saveAgencyBrandingSetting,
  saveAppSettingJson,
  updateCandidateStatus,
  updateJobApplicationSql,
  updatePortalInquiryStatusSql,
  updatePortalUserPasswordHashSql,
  type JobApplicationFullRecord,
  type PortalUserRecord,
} from './src/db/queries.ts';
import {
  createCandidateSupabase,
  createJobApplicationSupabase,
  createPortalInquirySupabase,
  createPortalUserSupabase,
  deleteCandidateSupabase,
  deleteJobApplicationSupabase,
  deletePortalInquirySupabase,
  findPortalUserByEmailSupabase,
  findPortalUserByIdSupabase,
  getCandidateDocumentSupabase,
  getJobApplicationByIdSupabase,
  getPortalUserCvDocumentSupabase,
  isSupabaseConfigured,
  isSupabaseTableMissing,
  listAllJobApplicationsAdminSupabase,
  listCandidatesSupabase,
  listJobApplicationsByUserSupabase,
  listPortalInquiriesSupabase,
  listPortalUsersSupabase,
  updateCandidateStatusSupabase,
  updateJobApplicationSupabase,
  updatePortalInquiryStatusSupabase,
  updatePortalUserPasswordHashSupabase,
} from './src/db/supabase.ts';
import {
  getConfiguredEnvPin,
  getInitialAdminEmail,
  hashPin,
  requireAdmin,
  requireClient,
  requireClientOrAdmin,
  safeCompareStrings,
  signAdminSessionToken,
  signClientSessionToken,
  verifyPinHash,
  type AdminRequest,
} from './src/middleware/auth.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const MODEL_NAME = 'gemini-helium';
const FALLBACK_MODEL_NAME = 'gemini-3.5-flash-lite';
const GROUNDING_QUOTA_FALLBACK_NOTICE =
  'Live web search quota busy — showing verified major employers and portals.';
const VISA_GROUNDING_QUOTA_FALLBACK_NOTICE =
  'Live web search quota busy — showing verified work-visa requirements.';

const ALLOWED_CV_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'text/plain',
  'text/markdown',
  'text/csv',
]);

const VALID_VISA_STATUSES = new Set([
  'Sponsored',
  'Work Permit Available',
  'Verify With Employer',
  'Not Sponsored',
]);

const MAX_CV_BYTES = 10 * 1024 * 1024; // 10 MB decoded limit

const SMART_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const SMART_CACHE_MAX_ENTRIES = 250;

let currentGeminiKeyIndex = 0;

function getGeminiApiKeys(): string[] {
  const keys: string[] = [];
  const seen = new Set<string>();

  const addKey = (raw: string | undefined) => {
    const trimmed = (raw || '').trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    keys.push(trimmed);
  };

  const multiRaw = process.env.GEMINI_API_KEYS;
  if (typeof multiRaw === 'string' && multiRaw.trim()) {
    for (const part of multiRaw.split(',')) {
      addKey(part);
    }
  }

  addKey(process.env.GEMINI_API_KEY);
  return keys;
}

function createAIClientForKey(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function isRateLimitOrQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    const str = String(err ?? '');
    return /RESOURCE_EXHAUSTED|\b429\b|quota|rate[\s_-]?limit|too many requests/i.test(str);
  }
  const typed = err as { status?: unknown; statusCode?: unknown; code?: unknown; message?: unknown };
  if (typed.status === 429 || typed.statusCode === 429 || typed.code === 429) {
    return true;
  }
  const combined = `${String(typed.code ?? '')} ${String(typed.message ?? '')} ${String(err)}`;
  return /RESOURCE_EXHAUSTED|\b429\b|quota|rate[\s_-]?limit|too many requests/i.test(combined);
}

async function runWithGeminiKeyRotation<T>(
  operation: (ai: GoogleGenAI) => Promise<T>
): Promise<T> {
  const keys = getGeminiApiKeys();
  if (keys.length === 0) {
    throw new Error('GEMINI_API_KEYS / GEMINI_API_KEY is not configured in server environment variables.');
  }

  const startIndex = currentGeminiKeyIndex % keys.length;
  let lastQuotaError: unknown = null;

  for (let attempt = 0; attempt < keys.length; attempt++) {
    const keyIndex = (startIndex + attempt) % keys.length;
    const ai = createAIClientForKey(keys[keyIndex]);
    try {
      const result = await operation(ai);
      currentGeminiKeyIndex = keyIndex;
      return result;
    } catch (err) {
      if (isRateLimitOrQuotaError(err)) {
        lastQuotaError = err;
        currentGeminiKeyIndex = (keyIndex + 1) % keys.length;
        if (attempt < keys.length - 1) {
          console.warn(
            `Gemini key slot #${keyIndex + 1} hit quota/rate limit; rotating to slot #${currentGeminiKeyIndex + 1}.`
          );
          continue;
        }
        break;
      }
      throw err;
    }
  }

  const detail = lastQuotaError instanceof Error ? lastQuotaError.message : '';
  throw new Error(
    `RESOURCE_EXHAUSTED (429): All ${keys.length} configured Gemini API key${keys.length === 1 ? '' : 's'} reached quota or rate limit. ${detail}`.trim()
  );
}

interface SmartCacheEntry<T> {
  expiresAt: number;
  value: T;
}

class SmartCache<T> {
  private readonly store = new Map<string, SmartCacheEntry<T>>();

  constructor(
    private readonly ttlMs: number = SMART_CACHE_TTL_MS,
    private readonly maxEntries: number = SMART_CACHE_MAX_ENTRIES
  ) {}

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    // Refresh insertion order for basic LRU eviction
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T): void {
    const now = Date.now();
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      for (const [existingKey, entry] of this.store.entries()) {
        if (entry.expiresAt <= now) {
          this.store.delete(existingKey);
        }
      }
      while (this.store.size >= this.maxEntries) {
        const oldestKey = this.store.keys().next().value;
        if (oldestKey === undefined) break;
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, { expiresAt: now + this.ttlMs, value });
  }
}

interface CachedJobSearchPayload {
  summary: string;
  jobs: ReturnType<typeof normalizeJobs>;
  sources: Array<{ url: string; title?: string }>;
  coverLetterSubject: string;
  coverLetterBody: string;
  searchQueryUsed: string;
  notice?: string;
  isFallback?: boolean;
}

interface CachedVisaChecklistPayload {
  checklist: {
    country: string;
    visaType: string;
    processingTime: string;
    summary: string;
    requiredDocuments: string[];
    stepByStep: string[];
    feesAndTips: string;
    sources: Array<{ url: string; title?: string }>;
  };
  notice?: string;
  isFallback?: boolean;
}

const jobSearchCache = new SmartCache<CachedJobSearchPayload>(SMART_CACHE_TTL_MS, SMART_CACHE_MAX_ENTRIES);
const visaChecklistCache = new SmartCache<CachedVisaChecklistPayload>(SMART_CACHE_TTL_MS, SMART_CACHE_MAX_ENTRIES);
const jobVault = new SmartCache<Record<string, unknown>>(SMART_CACHE_TTL_MS, 2000);

function storeJobsInVault(jobs: Array<Record<string, unknown>>): void {
  for (const job of jobs) {
    if (job && typeof job.id === 'string' && job.id) {
      jobVault.set(job.id, job);
    }
  }
}

function projectSearchPayloadForRole(
  payload: CachedJobSearchPayload,
  isAdmin: boolean,
  cached: boolean
) {
  storeJobsInVault(payload.jobs);
  if (isAdmin) {
    return { ...payload, cached, restrictedView: false };
  }
  // Strictly strip HR emails, apply URLs, salaries, visa/contact details at the server boundary for non-admin Searchers
  const restrictedJobs = payload.jobs.map((job) => ({
    id: String(job.id || ''),
    company: String(job.company || ''),
    country: String(job.country || ''),
    role: String(job.role || ''),
  }));
  return {
    summary: `Found ${restrictedJobs.length} matching position${restrictedJobs.length === 1 ? '' : 's'}. Click "I'm Interested" on any role to request our recruitment team to apply on your behalf.`,
    jobs: restrictedJobs,
    sources: [],
    searchQueryUsed: payload.searchQueryUsed,
    ...(payload.notice ? { notice: payload.notice, isFallback: payload.isFallback } : {}),
    cached,
    restrictedView: true,
  };
}

function buildJobSearchCacheKey(
  query: string,
  region: string,
  visaOnly: boolean,
  cvProfile: unknown
): string {
  let cvFingerprint = '';
  if (cvProfile && typeof cvProfile === 'object') {
    const p = cvProfile as Record<string, unknown>;
    const skills = cleanStringArray(p.skills, 12, 50)
      .map((s) => s.toLowerCase())
      .sort()
      .join('|');
    const targets = cleanStringArray(p.targetCountries, 6, 50)
      .map((s) => s.toLowerCase())
      .sort()
      .join('|');
    cvFingerprint = JSON.stringify({
      t: cleanString(p.jobTitle, 120).toLowerCase(),
      e: cleanString(p.yearsExperience, 60).toLowerCase(),
      l: cleanString(p.currentLocation, 100).toLowerCase(),
      s: skills,
      c: targets,
    });
  }
  return JSON.stringify([
    query.trim().toLowerCase(),
    region.trim().toLowerCase(),
    visaOnly ? 1 : 0,
    cvFingerprint,
  ]);
}

function buildVisaChecklistCacheKey(country: string, role: string): string {
  return JSON.stringify([country.trim().toLowerCase(), role.trim().toLowerCase()]);
}

function sanitizeHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function sanitizeEmail(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().replace(/^mailto:/i, '').split(/[?\s,;]/)[0]?.trim() || '';
  const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;
  return emailRegex.test(trimmed) ? trimmed.toLowerCase() : '';
}

function normalizeVisaStatus(raw: unknown): string {
  if (typeof raw !== 'string') return 'Verify With Employer';
  const val = raw.trim();
  if (VALID_VISA_STATUSES.has(val)) return val;
  const lower = val.toLowerCase();
  if (lower.includes('not sponsored') || lower.includes('no sponsorship') || lower.includes('local only') || lower.includes('citizens only')) {
    return 'Not Sponsored';
  }
  if (lower.includes('sponsor')) return 'Sponsored';
  if (lower.includes('work permit') || lower.includes('relocation') || lower.includes('visa support') || lower.includes('eligible')) {
    return 'Work Permit Available';
  }
  return 'Verify With Employer';
}

function cleanString(raw: unknown, maxLen = 300): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function cleanStringArray(raw: unknown, maxItems = 15, maxLen = 80): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const str = cleanString(item, maxLen);
    if (str && !seen.has(str.toLowerCase())) {
      seen.add(str.toLowerCase());
      out.push(str);
      if (out.length >= maxItems) break;
    }
  }
  return out;
}

function extractGroundingSources(interaction: unknown): Array<{ url: string; title?: string }> {
  const sources: Array<{ url: string; title?: string }> = [];
  const seen = new Set<string>();
  const steps = (interaction as { steps?: Array<{ type?: string; content?: Array<{ type?: string; annotations?: Array<{ type?: string; url?: string; title?: string }> }> }> })?.steps ?? [];

  for (const step of steps) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text') {
          for (const ann of block.annotations ?? []) {
            if (ann.type === 'url_citation' && ann.url) {
              const safeUrl = sanitizeHttpUrl(ann.url);
              if (safeUrl && !seen.has(safeUrl)) {
                seen.add(safeUrl);
                sources.push({
                  url: safeUrl,
                  title: cleanString(ann.title, 120) || undefined,
                });
              }
            }
          }
        }
      }
    }
  }
  return sources.slice(0, 20);
}

function extractFullOutputText(interaction: unknown): string {
  const typed = interaction as {
    output_text?: string;
    steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
  };
  if (typeof typed?.output_text === 'string' && typed.output_text.trim()) {
    return typed.output_text;
  }
  let combined = '';
  for (const step of typed?.steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text' && block.text) {
          combined += block.text;
        }
      }
    }
  }
  return combined;
}

function extractJsonBlock(text: string): Record<string, unknown> | null {
  const fenced = text.match(/```json\s*([\s\S]*?)\s*```/i);
  const candidate = fenced ? fenced[1] : text.match(/\{[\s\S]*\}/)?.[0];
  if (!candidate) return null;
  try {
    return JSON.parse(candidate) as Record<string, unknown>;
  } catch {
    // Attempt light cleanup of trailing commas
    const cleaned = candidate.replace(/,\s*([}\]])/g, '$1');
    try {
      return JSON.parse(cleaned) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
}

function mapJobError(err: unknown): { status: number; message: string } {
  const message = err instanceof Error ? err.message : String(err);
  if (/GEMINI_API_KEYS?/i.test(message)) {
    return {
      status: 500,
      message: 'API key is not configured. Please check Settings > Secrets.',
    };
  }
  if (/API_KEY_INVALID|PERMISSION_DENIED|\b403\b/i.test(message)) {
    return {
      status: 403,
      message: 'Gemini API authentication failed. Please verify your API key in Settings > Secrets.',
    };
  }
  if (isRateLimitOrQuotaError(err)) {
    return {
      status: 429,
      message: 'Search quota temporarily reached across configured API keys. Please wait a moment and try again.',
    };
  }
  return {
    status: 502,
    message: `Search request failed: ${message.slice(0, 200)}`,
  };
}

function buildFallbackCoverLetter(
  query: string,
  cvProfile?: {
    fullName?: string;
    jobTitle?: string;
    yearsExperience?: string;
    skills?: string[];
    email?: string;
    phone?: string;
    currentLocation?: string;
  }
): { subject: string; body: string } {
  const role = cleanString(cvProfile?.jobTitle, 100) || cleanString(query, 100) || 'Open Position';
  const name = cleanString(cvProfile?.fullName, 100) || '[Your Full Name]';
  const exp = cleanString(cvProfile?.yearsExperience, 60);
  const skills = Array.isArray(cvProfile?.skills)
    ? cvProfile!.skills.slice(0, 6).filter(Boolean).join(', ')
    : '';
  const contactLines = [
    name,
    cvProfile?.currentLocation ? cleanString(cvProfile.currentLocation, 100) : '',
    cvProfile?.email ? cleanString(cvProfile.email, 120) : '[Your Email]',
    cvProfile?.phone ? cleanString(cvProfile.phone, 60) : '[Your Phone]',
  ].filter(Boolean);

  const subject = `Application: ${role} — ${name !== '[Your Full Name]' ? name : 'International Candidate'}`;
  const body = [
    'Dear Hiring Team,',
    '',
    `I am writing to express my strong interest in your open ${role} opportunity.`,
    exp
      ? `With ${exp} of hands-on experience${skills ? ` and core strengths in ${skills}` : ''}, I am confident I can contribute immediately and reliably to your team.`
      : `I bring practical, dependable experience tailored to this role${skills ? `, including skills in ${skills}` : ''}, and I am ready to relocate and support your operations.`,
    '',
    'I would welcome the opportunity to share my full CV and discuss how my background aligns with your current hiring needs, including start dates and work permit requirements.',
    '',
    'Thank you for your time and consideration.',
    '',
    'Kind regards,',
    ...contactLines,
  ].join('\n');

  return { subject, body };
}

function normalizeJobs(rawJobs: unknown, sources: Array<{ url: string; title?: string }>): Array<Record<string, unknown>> {
  if (!Array.isArray(rawJobs)) return [];
  const sourceUrls = sources.map((s) => s.url);
  const result: Array<Record<string, unknown>> = [];
  const seenKey = new Set<string>();

  for (const item of rawJobs) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const company = cleanString(obj.company, 140) || 'Confidential Employer';
    const role = cleanString(obj.role, 160);
    if (!role) continue;
    const country = cleanString(obj.country, 80) || 'International';
    const city = cleanString(obj.city, 80);
    const dedupeKey = `${company.toLowerCase()}::${role.toLowerCase()}::${country.toLowerCase()}`;
    if (seenKey.has(dedupeKey)) continue;
    seenKey.add(dedupeKey);

    let applyUrl = sanitizeHttpUrl(obj.applyUrl);
    if (!applyUrl && sourceUrls.length > 0 && typeof obj.sourceIndex === 'number') {
      const candidate = sourceUrls[obj.sourceIndex];
      if (candidate) applyUrl = candidate;
    }

    const hrEmail = sanitizeEmail(obj.hrEmail);
    const visaStatus = normalizeVisaStatus(obj.visaStatus);

    result.push({
      id: crypto.randomUUID(),
      company,
      country,
      city,
      role,
      experience: cleanString(obj.experience, 120) || 'Not specified',
      visaStatus,
      visaNote: cleanString(obj.visaNote, 180) || 'Confirm work permit details directly with employer.',
      salaryBenefits: cleanString(obj.salaryBenefits, 180) || 'Competitive / Not disclosed',
      hrEmail,
      applyUrl,
      sourceLabel: cleanString(obj.sourceLabel, 80) || (applyUrl ? (() => {
        try { return new URL(applyUrl).hostname.replace(/^www\./, ''); } catch { return 'Job Portal'; }
      })() : 'Web Search'),
      postedDate: cleanString(obj.postedDate, 50) || 'Recent',
      employmentType: cleanString(obj.employmentType, 50) || 'Full-time',
    });

    if (result.length >= 20) break;
  }
  return result;
}

const JOB_STRUCTURED_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    coverLetterSubject: { type: 'string' },
    coverLetterBody: { type: 'string' },
    jobs: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          company: { type: 'string' },
          country: { type: 'string' },
          city: { type: 'string' },
          role: { type: 'string' },
          experience: { type: 'string' },
          visaStatus: {
            type: 'string',
            enum: ['Sponsored', 'Work Permit Available', 'Verify With Employer', 'Not Sponsored'],
          },
          visaNote: { type: 'string' },
          salaryBenefits: { type: 'string' },
          hrEmail: { type: 'string' },
          applyUrl: { type: 'string' },
          sourceLabel: { type: 'string' },
          postedDate: { type: 'string' },
          employmentType: { type: 'string' },
        },
        required: ['company', 'country', 'city', 'role', 'experience', 'visaStatus', 'salaryBenefits'],
      },
    },
  },
  required: ['summary', 'jobs'],
};

const app = express();
app.disable('x-powered-by');
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-XSS-Protection', '0');
  next();
});
app.use(express.json({ limit: '24mb' }));

// Clean JSON responses for malformed JSON or oversized request payloads
app.use(
  (
    err: { type?: string; status?: number; message?: string } | null,
    _req: Request,
    res: Response,
    next: NextFunction
  ) => {
    if (!err) {
      next();
      return;
    }
    if (err.type === 'entity.too.large' || err.status === 413) {
      res.status(413).json({
        error: 'Uploaded files are too large. Keep each file under 6 MB.',
      });
      return;
    }
    if (err.type === 'entity.parse.failed' || err.status === 400) {
      res.status(400).json({ error: 'Invalid JSON request payload.' });
      return;
    }
    next(err);
  }
);

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Parse uploaded CV (PDF, Image, or Text) via Gemini Interactions API
app.post('/api/parse-cv', async (req: Request, res: Response) => {
  try {
    const { fileName, mimeType, dataBase64, textContent } = req.body ?? {};
    const safeFileName = cleanString(fileName, 160) || 'resume';
    const rawMime = typeof mimeType === 'string' ? mimeType.trim().toLowerCase() : '';
    const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;

    const isText = normalizedMime.startsWith('text/') || (typeof textContent === 'string' && textContent.trim().length > 0 && !dataBase64);

    if (!isText && !ALLOWED_CV_MIME_TYPES.has(normalizedMime)) {
      res.status(400).json({
        error: 'Unsupported file format. Upload a PDF, PNG, JPG, WebP image, or TXT/MD/CSV resume.',
      });
      return;
    }

    let inputBlocks: Array<Record<string, unknown>> = [];

    const extractionPrompt = `Extract all candidate information accurately from the attached CV/resume ("${safeFileName}").
Return clean structured JSON only.
- Infer 3 to 5 closely matching international job titles in suggestedRoles.
- If the candidate mentions preferred destinations, relocation countries, or languages/work regions, include them in detectedTargetCountries. If none are explicitly listed, return an empty array for detectedTargetCountries.
- Keep yearsExperience concise (e.g., "5 years" or "2+ years hospitality").
- Never invent an email or phone number that is not present in the resume; use empty string "" when absent.`;

    if (isText) {
      let decodedText = '';
      if (typeof textContent === 'string' && textContent.trim()) {
        decodedText = textContent.slice(0, 60000);
      } else if (typeof dataBase64 === 'string' && dataBase64.trim()) {
        const buffer = Buffer.from(dataBase64, 'base64');
        if (buffer.length > MAX_CV_BYTES) {
          res.status(400).json({ error: 'CV file exceeds the 10 MB limit.' });
          return;
        }
        decodedText = buffer.toString('utf8').slice(0, 60000);
      } else {
        res.status(400).json({ error: 'Empty CV text provided.' });
        return;
      }
      inputBlocks = [{ type: 'text', text: `${extractionPrompt}\n\nCV CONTENT:\n${decodedText}` }];
    } else {
      if (typeof dataBase64 !== 'string' || !dataBase64.trim()) {
        res.status(400).json({ error: 'Missing CV file data.' });
        return;
      }
      const cleanBase64 = dataBase64.includes(',') ? dataBase64.split(',')[1] : dataBase64;
      const estimatedBytes = Buffer.byteLength(cleanBase64, 'base64');
      if (estimatedBytes > MAX_CV_BYTES) {
        res.status(400).json({ error: 'CV file exceeds the 10 MB limit.' });
        return;
      }
      if (normalizedMime === 'application/pdf') {
        inputBlocks = [
          { type: 'document', mime_type: 'application/pdf', data: cleanBase64 },
          { type: 'text', text: extractionPrompt },
        ];
      } else {
        inputBlocks = [
          { type: 'image', mime_type: normalizedMime, data: cleanBase64 },
          { type: 'text', text: extractionPrompt },
        ];
      }
    }

    const interaction = await runWithGeminiKeyRotation((ai) =>
      ai.interactions.create({
        model: MODEL_NAME,
        input: inputBlocks as never,
        system_instruction:
          'You are a precision CV parser for an international recruitment assistant. Extract strictly factual details from the resume without fabricating credentials or contact details.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              fullName: { type: 'string' },
              jobTitle: { type: 'string' },
              yearsExperience: { type: 'string' },
              email: { type: 'string' },
              phone: { type: 'string' },
              currentLocation: { type: 'string' },
              skills: { type: 'array', items: { type: 'string' } },
              languages: { type: 'array', items: { type: 'string' } },
              education: { type: 'string' },
              summary: { type: 'string' },
              suggestedRoles: { type: 'array', items: { type: 'string' } },
              detectedTargetCountries: { type: 'array', items: { type: 'string' } },
            },
            required: ['fullName', 'jobTitle', 'yearsExperience', 'skills', 'summary', 'suggestedRoles', 'detectedTargetCountries'],
          },
        },
      })
    );

    const rawText = extractFullOutputText(interaction).trim();
    const parsed = JSON.parse(rawText) as Record<string, unknown>;

    const profile = {
      fileName: safeFileName,
      uploadedAt: new Date().toISOString(),
      fullName: cleanString(parsed.fullName, 120) || 'Candidate',
      jobTitle: cleanString(parsed.jobTitle, 140) || 'General Professional',
      yearsExperience: cleanString(parsed.yearsExperience, 80) || 'Not specified',
      email: sanitizeEmail(parsed.email),
      phone: cleanString(parsed.phone, 50),
      currentLocation: cleanString(parsed.currentLocation, 120),
      skills: cleanStringArray(parsed.skills, 18, 60),
      languages: cleanStringArray(parsed.languages, 10, 40),
      education: cleanString(parsed.education, 200),
      summary: cleanString(parsed.summary, 600),
      suggestedRoles: cleanStringArray(parsed.suggestedRoles, 5, 80),
      targetCountries: cleanStringArray(parsed.detectedTargetCountries, 8, 60),
    };

    res.json({ profile });
  } catch (err) {
    console.error('Error in /api/parse-cv:', err);
    const { status, message } = mapJobError(err);
    res.status(status).json({ error: message });
  }
});

// Live Global Job Search (requires logged-in Searcher/Client or Admin)
app.post('/api/search-jobs', requireClientOrAdmin, async (req: AdminRequest, res: Response) => {
  try {
    const isAdminCaller = Boolean(req.admin);
    const { query, region, visaOnly, cvProfile } = req.body ?? {};
    const safeQuery = cleanString(query, 1000);
    if (!safeQuery) {
      res.status(400).json({ error: 'Please enter a job role, country, or search query.' });
      return;
    }

    const safeRegion = cleanString(region, 40) || 'Global';
    const isVisaOnly = Boolean(visaOnly);
    const cacheKey = buildJobSearchCacheKey(safeQuery, safeRegion, isVisaOnly, cvProfile);
    const cachedResult = jobSearchCache.get(cacheKey);
    if (cachedResult) {
      res.json(projectSearchPayloadForRole(cachedResult, isAdminCaller, true));
      return;
    }

    const todayDate = new Date().toISOString().slice(0, 10);

    let cvContext = '';
    if (cvProfile && typeof cvProfile === 'object') {
      const p = cvProfile as Record<string, unknown>;
      const parts = [
        p.fullName ? `Candidate Name: ${cleanString(p.fullName, 100)}` : '',
        p.jobTitle ? `Primary Role: ${cleanString(p.jobTitle, 120)}` : '',
        p.yearsExperience ? `Experience: ${cleanString(p.yearsExperience, 60)}` : '',
        Array.isArray(p.skills) && p.skills.length
          ? `Key Skills: ${cleanStringArray(p.skills, 12, 50).join(', ')}`
          : '',
        Array.isArray(p.languages) && p.languages.length
          ? `Languages: ${cleanStringArray(p.languages, 8, 30).join(', ')}`
          : '',
        p.currentLocation ? `Current Location: ${cleanString(p.currentLocation, 100)}` : '',
        Array.isArray(p.targetCountries) && p.targetCountries.length
          ? `Target Countries: ${cleanStringArray(p.targetCountries, 6, 50).join(', ')}`
          : '',
      ].filter(Boolean);
      if (parts.length > 0) {
        cvContext = `\n\nUPLOADED CANDIDATE PROFILE:\n${parts.join('\n')}`;
      }
    }

    const regionInstruction =
      safeRegion && safeRegion !== 'Global'
        ? `Prioritize active vacancies located in ${safeRegion}.`
        : 'Search globally matching the countries requested (or top international hiring hubs if no country is specified).';

    const visaInstruction = isVisaOnly
      ? 'STRICT REQUIREMENT: Prioritize and filter for jobs that explicitly offer Visa Sponsorship, Work Permit sponsorship, Certificate of Sponsorship (CoS), LMIA, or international relocation support.'
      : 'Always check and clearly label Visa Sponsorship / Work Permit status for international applicants on every role.';

    const systemInstruction = `You are AtlasHire, a live global recruitment research engine.
Today's date is ${todayDate}. Always search the live web using Google Search across official company career pages, recruitment agencies, LinkedIn/Indeed/EURES/Seek/GulfTalent/Naukrigulf/JobBank/StepStone/Workopolis, and hospitality/trade hiring portals for the LATEST active job vacancies.

GROUNDING INTEGRITY RULES:
1. NEVER invent, guess, or fabricate HR email addresses, salaries, or fake apply URLs.
2. Only include an email in "hrEmail" if an actual HR/recruitment/careers email address appears in the search results for that employer or listing; otherwise use "" (empty string).
3. Only include a real verified http(s) URL from search results in "applyUrl"; otherwise use "" (empty string).
4. Label "visaStatus" strictly as one of:
   - "Sponsored" (listing explicitly mentions visa sponsorship / CoS / LMIA / sponsored work visa)
   - "Work Permit Available" (international candidates accepted / work permit assistance / relocation provided)
   - "Verify With Employer" (sponsorship not explicitly stated in the snippet)
   - "Not Sponsored" (explicitly requires existing local work rights / citizens only)
5. Include helpful details in "visaNote" (e.g., "EU Work Permit assisted, accommodation provided", "UK Skilled Worker CoS", "Requires local residency").
6. Aim to find 8 to 14 distinct, genuine active job postings matching the query.
7. Write a concise, helpful 2–4 sentence "summary" highlighting hiring trends, average pay or benefits noted, and visa sponsorship takeaways.
8. Write a ready-to-send personalized cover letter ("coverLetterSubject" and "coverLetterBody") tailored to the searched role and candidate CV profile (if provided). Do NOT include markdown formatting inside the cover letter body.

OUTPUT FORMAT:
Respond with a single valid JSON object wrapped in a \`\`\`json ... \`\`\` code block matching this exact shape:
{
  "summary": "Brief synthesis of live findings and visa outlook...",
  "coverLetterSubject": "Application: ...",
  "coverLetterBody": "Dear Hiring Team,\\n\\n...",
  "jobs": [
    {
      "company": "Exact Employer or Agency Name",
      "country": "Country",
      "city": "City or Region",
      "role": "Exact Job Title",
      "experience": "e.g. 2-4 years",
      "visaStatus": "Sponsored | Work Permit Available | Verify With Employer | Not Sponsored",
      "visaNote": "Short work permit / housing / flight detail",
      "salaryBenefits": "Salary range and/or benefits found, e.g. €1,800/mo + housing & meals",
      "hrEmail": "real email if listed else empty string",
      "applyUrl": "real https:// url from search results",
      "sourceLabel": "Domain or portal name",
      "postedDate": "e.g. Dec 2026 / Active",
      "employmentType": "Full-time / Seasonal / Contract"
    }
  ]
}`;

    const userPrompt = `Find the latest active job hirings for: "${safeQuery}".
Region Filter: ${safeRegion}. ${regionInstruction}
${visaInstruction}${cvContext}

Return verified real openings with official career pages or active job portal URLs, HR emails whenever publicly listed, salary/benefits, and visa sponsorship status.`;

    let parsed: Record<string, unknown> | null = null;
    let sources: Array<{ url: string; title?: string }> = [];
    let isFallback = false;
    let notice: string | undefined;

    // Keep Google Search tool strictly separate from response_format schema to avoid schema conflicts
    try {
      const interaction = await runWithGeminiKeyRotation((ai) =>
        ai.interactions.create({
          model: MODEL_NAME,
          input: userPrompt,
          system_instruction: systemInstruction,
          tools: [{ type: 'google_search' }],
          store: false,
        })
      );

      const outputText = extractFullOutputText(interaction);
      sources = extractGroundingSources(interaction);
      parsed = extractJsonBlock(outputText);

      // If the grounded response came back as narrative text rather than JSON, run a separate schema-only parse pass (no tools)
      if (!parsed || !Array.isArray(parsed.jobs)) {
        const sourceContext = sources.map((s, i) => `[${i}] ${s.title ?? 'Source'}: ${s.url}`).join('\n');
        const parseInteraction = await runWithGeminiKeyRotation((ai) =>
          ai.interactions.create({
            model: MODEL_NAME,
            input: `Convert the following live job search findings into the required structured JSON object. Preserve every real URL and real HR email exactly as written; never invent emails or URLs.\n\nFINDINGS:\n${outputText.slice(0, 25000)}\n\nGROUNDED SOURCE URLS:\n${sourceContext}`,
            system_instruction:
              'You are a strict data extractor. Do not fabricate job postings, HR emails, or URLs. Use only facts present in the findings and grounded source URLs.',
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: JOB_STRUCTURED_SCHEMA,
            },
          })
        );
        const structuredText = extractFullOutputText(parseInteraction).trim();
        parsed = extractJsonBlock(structuredText) ?? (JSON.parse(structuredText) as Record<string, unknown>);
      }
    } catch (searchErr) {
      if (!isRateLimitOrQuotaError(searchErr)) {
        throw searchErr;
      }

      console.warn(
        `All configured Gemini keys hit quota/rate limit during Google Search Grounding; falling back to ${FALLBACK_MODEL_NAME} without google_search tool.`
      );
      isFallback = true;
      notice = GROUNDING_QUOTA_FALLBACK_NOTICE;

      const fallbackSystemInstruction = `You are AtlasHire, a global recruitment research engine operating in verified knowledge-base fallback mode because live web search quota is temporarily busy.
Return 8 to 12 well-established, real major hotel groups, leading employers, official career portals, and reputable international recruitment agencies matching the user's request.

ACCURACY RULES:
1. Only include REAL, widely established major employers, hotel groups (e.g., Marriott, Hilton, Accor, IHG, Hyatt, Four Seasons, Grecotel, Mitsis, Emaar, Rotana, etc. when relevant), or official national/regional job portals (e.g., EURES, JobBank Canada, Seek, GulfTalent, StepStone, NHS Jobs, etc.).
2. Only include official, well-known public career portal URLs (https://...) in "applyUrl"; never invent fake deep-link job posting IDs.
3. Only include publicly established corporate careers/recruitment email addresses in "hrEmail" when genuinely certain; otherwise use "" (empty string).
4. Label "visaStatus" strictly as one of: "Sponsored", "Work Permit Available", "Verify With Employer", or "Not Sponsored".
5. Include practical work permit / accommodation / relocation guidance in "visaNote" and typical market salary/benefits ranges in "salaryBenefits".
6. Mark "postedDate" as "Career Portal / Ongoing" and "sourceLabel" as the official portal or employer domain.
7. Write a concise 2-3 sentence "summary" explaining the major employers, official portals, and visa sponsorship outlook for the role and region.
8. Write a ready-to-send personalized plain-text cover letter ("coverLetterSubject" and "coverLetterBody") with no markdown.`;

      const fallbackUserPrompt = `Provide verified major employers, hotel groups (where relevant), official career portals, publicly known HR emails (if verified), realistic salary/benefits guidance, and visa sponsorship details for: "${safeQuery}".
Region Filter: ${safeRegion}. ${regionInstruction}
${visaInstruction}${cvContext}`;

      const fallbackInteraction = await runWithGeminiKeyRotation((ai) =>
        ai.interactions.create({
          model: FALLBACK_MODEL_NAME,
          input: fallbackUserPrompt,
          system_instruction: fallbackSystemInstruction,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: JOB_STRUCTURED_SCHEMA,
          },
        })
      );

      const fallbackText = extractFullOutputText(fallbackInteraction).trim();
      parsed = extractJsonBlock(fallbackText) ?? (JSON.parse(fallbackText) as Record<string, unknown>);
      sources = [];
    }

    const jobs = normalizeJobs(parsed?.jobs, sources);
    const fallbackLetter = buildFallbackCoverLetter(safeQuery, cvProfile);

    const summary =
      cleanString(parsed?.summary, 1200) ||
      (jobs.length > 0
        ? `Found ${jobs.length} active role${jobs.length === 1 ? '' : 's'} matching "${safeQuery}".`
        : `No verified active openings matched "${safeQuery}" with those exact filters. Try broadening the region or turning off Visa Sponsorship Only.`);

    const coverLetterSubject =
      cleanString(parsed?.coverLetterSubject, 180) || fallbackLetter.subject;
    const coverLetterBody =
      typeof parsed?.coverLetterBody === 'string' && parsed.coverLetterBody.trim().length > 40
        ? parsed.coverLetterBody.trim().slice(0, 3500)
        : fallbackLetter.body;

    const payload: CachedJobSearchPayload = {
      summary,
      jobs,
      sources,
      coverLetterSubject,
      coverLetterBody,
      searchQueryUsed: safeQuery,
      ...(notice ? { notice, isFallback: true } : {}),
    };

    // Only cache live grounded search results for 6 hours so fallback responses retry live search once quota resets
    if (!isFallback && jobs.length > 0) {
      jobSearchCache.set(cacheKey, payload);
    }

    res.json(projectSearchPayloadForRole(payload, isAdminCaller, false));
  } catch (err) {
    console.error(
      'Error in /api/search-jobs:',
      err instanceof Error ? err.message : 'Unknown error'
    );
    const { status, message } = mapJobError(err);
    res.status(status).json({ error: message });
  }
});

// Optional fast endpoint to regenerate a personalized cover letter for saved/filtered jobs
app.post('/api/draft-cover-letter', async (req: Request, res: Response) => {
  try {
    const { query, cvProfile, jobs } = req.body ?? {};
    const rolesList = Array.isArray(jobs)
      ? jobs
          .slice(0, 8)
          .map((j: Record<string, unknown>) => `${cleanString(j.role, 80)} at ${cleanString(j.company, 80)} (${cleanString(j.country, 50)})`)
          .join('; ')
      : '';

    const interaction = await runWithGeminiKeyRotation((ai) =>
      ai.interactions.create({
        model: MODEL_NAME,
        input: `Write a crisp, persuasive, universal job application email (subject + plain-text body, max 220 words) that works well when BCC-ing multiple employers for: "${cleanString(query, 200) || 'International Roles'}".
Target openings: ${rolesList || 'Multiple matching roles'}.
Candidate CV profile: ${JSON.stringify(cvProfile ?? {})}.
Include a polite mention of availability for interview and readiness to discuss relocation/work permit sponsorship if applicable.`,
        system_instruction:
          'You write clear, natural, human cover letters with no buzzwords, no markdown syntax, and clean plain-text line breaks.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              subject: { type: 'string' },
              body: { type: 'string' },
            },
            required: ['subject', 'body'],
          },
        },
      })
    );

    const parsed = JSON.parse(extractFullOutputText(interaction).trim()) as {
      subject?: string;
      body?: string;
    };
    const fallback = buildFallbackCoverLetter(cleanString(query, 200), cvProfile);
    res.json({
      subject: cleanString(parsed.subject, 180) || fallback.subject,
      body: typeof parsed.body === 'string' && parsed.body.trim() ? parsed.body.trim() : fallback.body,
    });
  } catch (err) {
    console.error('Error in /api/draft-cover-letter:', err);
    const { status, message } = mapJobError(err);
    res.status(status).json({ error: message });
  }
});

const TAILORED_RESUME_SCHEMA = {
  type: 'object',
  properties: {
    fullName: { type: 'string' },
    jobTitle: { type: 'string' },
    email: { type: 'string' },
    phone: { type: 'string' },
    location: { type: 'string' },
    websiteOrLinkedIn: { type: 'string' },
    summary: { type: 'string' },
    coreSkills: { type: 'array', items: { type: 'string' } },
    experience: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          role: { type: 'string' },
          company: { type: 'string' },
          location: { type: 'string' },
          startDate: { type: 'string' },
          endDate: { type: 'string' },
          bullets: { type: 'array', items: { type: 'string' } },
        },
        required: ['role', 'company', 'startDate', 'endDate', 'bullets'],
      },
    },
    education: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          degree: { type: 'string' },
          institution: { type: 'string' },
          location: { type: 'string' },
          year: { type: 'string' },
          details: { type: 'string' },
        },
        required: ['degree', 'institution', 'year'],
      },
    },
    certifications: { type: 'array', items: { type: 'string' } },
    languages: { type: 'array', items: { type: 'string' } },
    yearsExperience: { type: 'string' },
    suggestedTargetCountries: { type: 'array', items: { type: 'string' } },
    tailorNotes: { type: 'string' },
  },
  required: [
    'fullName',
    'jobTitle',
    'summary',
    'coreSkills',
    'experience',
    'education',
    'certifications',
    'languages',
    'yearsExperience',
    'suggestedTargetCountries',
  ],
};

function normalizeTailoredResume(raw: Record<string, unknown>) {
  const experience = Array.isArray(raw.experience)
    ? raw.experience
        .filter((item) => item && typeof item === 'object')
        .slice(0, 10)
        .map((item) => {
          const obj = item as Record<string, unknown>;
          return {
            role: cleanString(obj.role, 120) || 'Role',
            company: cleanString(obj.company, 140) || 'Organization',
            location: cleanString(obj.location, 100),
            startDate: cleanString(obj.startDate, 40),
            endDate: cleanString(obj.endDate, 40) || 'Present',
            bullets: cleanStringArray(obj.bullets, 8, 320),
          };
        })
    : [];

  const education = Array.isArray(raw.education)
    ? raw.education
        .filter((item) => item && typeof item === 'object')
        .slice(0, 6)
        .map((item) => {
          const obj = item as Record<string, unknown>;
          return {
            degree: cleanString(obj.degree, 160) || 'Degree / Qualification',
            institution: cleanString(obj.institution, 160) || 'Institution',
            location: cleanString(obj.location, 100),
            year: cleanString(obj.year, 40),
            details: cleanString(obj.details, 220),
          };
        })
    : [];

  return {
    fullName: cleanString(raw.fullName, 120) || 'Candidate Name',
    jobTitle: cleanString(raw.jobTitle, 140) || 'Professional Title',
    email: sanitizeEmail(raw.email),
    phone: cleanString(raw.phone, 50),
    location: cleanString(raw.location, 120),
    websiteOrLinkedIn: cleanString(raw.websiteOrLinkedIn, 160),
    summary: cleanString(raw.summary, 900),
    coreSkills: cleanStringArray(raw.coreSkills, 20, 60),
    experience,
    education,
    certifications: cleanStringArray(raw.certifications, 12, 160),
    languages: cleanStringArray(raw.languages, 10, 60),
    yearsExperience: cleanString(raw.yearsExperience, 60) || 'Experienced',
    suggestedTargetCountries: cleanStringArray(raw.suggestedTargetCountries, 6, 50),
    tailorNotes: cleanString(raw.tailorNotes, 280),
  };
}

const CV_TAILOR_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const CV_TAILOR_QUOTA_KEY = 'cv_tailor_quota_v1';
let cvTailorQuotaLoaded = false;
const cvTailorQuotaMap = new Map<string, number>();

async function ensureCvTailorQuotaLoaded(): Promise<void> {
  if (cvTailorQuotaLoaded) return;
  cvTailorQuotaLoaded = true;
  const saved = await getAppSettingJson(CV_TAILOR_QUOTA_KEY);
  if (saved) {
    const cutoff = Date.now() - CV_TAILOR_COOLDOWN_MS;
    for (const [k, v] of Object.entries(saved)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > cutoff) {
        cvTailorQuotaMap.set(k, v);
      }
    }
  }
}

async function persistCvTailorQuota(): Promise<void> {
  const cutoff = Date.now() - CV_TAILOR_COOLDOWN_MS;
  const out: Record<string, number> = {};
  for (const [k, v] of cvTailorQuotaMap.entries()) {
    if (v > cutoff) out[k] = v;
    else cvTailorQuotaMap.delete(k);
  }
  await saveAppSettingJson(CV_TAILOR_QUOTA_KEY, out);
}

function formatRemainingTime(ms: number): string {
  const totalMinutes = Math.max(1, Math.ceil(ms / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours} hour${hours === 1 ? '' : 's'} ${minutes} minute${minutes === 1 ? '' : 's'}`;
}

function getClientTailorLimitStatus(uid: string, email: string): {
  limited: boolean;
  lastGeneratedAt: number | null;
  nextAvailableAt: number | null;
  remainingMs: number;
  message: string;
} {
  const now = Date.now();
  const normEmail = (email || '').trim().toLowerCase();
  const lastUid = uid ? cvTailorQuotaMap.get(`u:${uid}`) || 0 : 0;
  const lastEmail = normEmail ? cvTailorQuotaMap.get(`e:${normEmail}`) || 0 : 0;
  const latest = Math.max(lastUid, lastEmail);
  if (!latest || now - latest >= CV_TAILOR_COOLDOWN_MS) {
    return {
      limited: false,
      lastGeneratedAt: latest || null,
      nextAvailableAt: null,
      remainingMs: 0,
      message: '',
    };
  }
  const nextAvailableAt = latest + CV_TAILOR_COOLDOWN_MS;
  const remainingMs = Math.max(0, nextAvailableAt - now);
  return {
    limited: true,
    lastGeneratedAt: latest,
    nextAvailableAt,
    remainingMs,
    message: `Daily Limit Reached: You can generate 1 tailored CV every 24 hours. Next generation available in ${formatRemainingTime(remainingMs)}.`,
  };
}

// Check caller's AI CV Tailor daily quota status
app.get('/api/tailor-cv/quota', requireClientOrAdmin, async (req: AdminRequest, res: Response) => {
  try {
    if (req.admin) {
      res.json({ unlimited: true, limited: false, remainingMs: 0, nextAvailableAt: null });
      return;
    }
    await ensureCvTailorQuotaLoaded();
    const status = getClientTailorLimitStatus(req.client?.uid || '', req.client?.email || '');
    res.json({ unlimited: false, ...status });
  } catch (err) {
    console.error('Error in GET /api/tailor-cv/quota:', err instanceof Error ? err.message : 'Unknown error');
    res.status(500).json({ error: 'Could not check CV generation quota.' });
  }
});

// Tailor & rewrite uploaded or pasted CV into an executive structured resume
// Requires login; regular Jobseekers limited to 1 full generation per 24 hours; Admin is unlimited
app.post('/api/tailor-cv', requireClientOrAdmin, async (req: AdminRequest, res: Response) => {
  try {
    const isAdminCaller = Boolean(req.admin);
    if (!isAdminCaller) {
      await ensureCvTailorQuotaLoaded();
      const quota = getClientTailorLimitStatus(req.client?.uid || '', req.client?.email || '');
      if (quota.limited) {
        res.status(429).json({
          error: quota.message,
          limited: true,
          remainingMs: quota.remainingMs,
          nextAvailableAt: quota.nextAvailableAt,
          lastGeneratedAt: quota.lastGeneratedAt,
        });
        return;
      }
    }

    const {
      fileName,
      mimeType,
      dataBase64,
      pastedText,
      targetJobDescription,
      existingProfile,
    } = req.body ?? {};

    const safeFileName = cleanString(fileName, 160) || 'resume';
    const rawMime = typeof mimeType === 'string' ? mimeType.trim().toLowerCase() : '';
    const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    const safeTarget = cleanString(targetJobDescription, 4000);
    const safePasted = typeof pastedText === 'string' ? pastedText.trim().slice(0, 50000) : '';

    const hasFile = Boolean(dataBase64 && typeof dataBase64 === 'string' && dataBase64.trim());
    const hasPasted = safePasted.length > 10;
    const hasExisting = existingProfile && typeof existingProfile === 'object';

    if (!hasFile && !hasPasted && !hasExisting) {
      res.status(400).json({
        error: 'Upload a CV file (PDF/image/text) or paste your resume text first.',
      });
      return;
    }

    const tailoringInstructions = [
      'Rewrite and structure the candidate’s CV into an executive, modern, high-impact A4 resume JSON.',
      'Use strong action verbs (Led, Directed, Managed, Streamlined, Delivered, Implemented, Optimized, Coordinated) and preserve all real facts, dates, employers, schools, certifications, and contact info accurately.',
      'NEVER invent fake degrees, fake companies, fake metrics, or fake contact details. If email or phone is absent, return "".',
      'Write a crisp, compelling 3-line executive Summary tailored to the candidate’s strengths.',
      'Group Core Skills cleanly as concise keywords/phrases ready for ATS systems.',
      'Format each Work Experience role with 3 to 5 punchy, achievement-oriented bullet points.',
      'Keep Education, Certifications, and Languages accurately preserved (return empty arrays if absent).',
      'Add a short 1-sentence tailorNotes summarizing the key improvements applied.',
      safeTarget
        ? `\nTARGET ROLE / JOB DESCRIPTION (prioritize matching keywords, phrasing, and relevant accomplishments from the candidate's real background):\n${safeTarget}`
        : '\nNo specific job description was provided — elevate the CV for international hiring managers and ATS readability.',
    ].join('\n');

    let inputBlocks: Array<Record<string, unknown>> = [];

    if (hasFile) {
      if (!ALLOWED_CV_MIME_TYPES.has(normalizedMime)) {
        res.status(400).json({
          error: 'Unsupported CV file format. Use PDF, PNG, JPG, WebP, or TXT.',
        });
        return;
      }
      const cleanBase64 = dataBase64.includes(',') ? dataBase64.split(',')[1] : dataBase64;
      const estimatedBytes = Buffer.byteLength(cleanBase64, 'base64');
      if (estimatedBytes > MAX_CV_BYTES) {
        res.status(400).json({ error: 'CV file exceeds the 10 MB limit.' });
        return;
      }

      if (normalizedMime.startsWith('text/')) {
        const textDecoded = Buffer.from(cleanBase64, 'base64').toString('utf8').slice(0, 50000);
        inputBlocks = [
          {
            type: 'text',
            text: `${tailoringInstructions}\n\nSOURCE CV (${safeFileName}):\n${textDecoded}${
              hasPasted ? `\n\nADDITIONAL CANDIDATE NOTES:\n${safePasted}` : ''
            }`,
          },
        ];
      } else if (normalizedMime === 'application/pdf') {
        inputBlocks = [
          { type: 'document', mime_type: 'application/pdf', data: cleanBase64 },
          {
            type: 'text',
            text: `${tailoringInstructions}${
              hasPasted ? `\n\nADDITIONAL CANDIDATE NOTES:\n${safePasted}` : ''
            }`,
          },
        ];
      } else {
        inputBlocks = [
          { type: 'image', mime_type: normalizedMime, data: cleanBase64 },
          {
            type: 'text',
            text: `${tailoringInstructions}${
              hasPasted ? `\n\nADDITIONAL CANDIDATE NOTES:\n${safePasted}` : ''
            }`,
          },
        ];
      }
    } else if (hasPasted) {
      inputBlocks = [
        {
          type: 'text',
          text: `${tailoringInstructions}\n\nPASTED CV CONTENT:\n${safePasted}`,
        },
      ];
    } else {
      inputBlocks = [
        {
          type: 'text',
          text: `${tailoringInstructions}\n\nEXISTING CANDIDATE PROFILE JSON:\n${JSON.stringify(
            existingProfile
          ).slice(0, 20000)}`,
        },
      ];
    }

    const interaction = await runWithGeminiKeyRotation((ai) =>
      ai.interactions.create({
        model: MODEL_NAME,
        input: inputBlocks as never,
        system_instruction:
          'You are a senior executive resume writer and international career strategist. Produce strictly factual, compelling, ATS-friendly structured resumes without fabricating credentials or contact information.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: TAILORED_RESUME_SCHEMA,
        },
      })
    );

    const parsed = JSON.parse(extractFullOutputText(interaction).trim()) as Record<string, unknown>;
    const resume = normalizeTailoredResume(parsed);
    const generatedAt = Date.now();
    if (!isAdminCaller && req.client) {
      const uid = req.client.uid;
      const normEmail = (req.client.email || '').trim().toLowerCase();
      if (uid) cvTailorQuotaMap.set(`u:${uid}`, generatedAt);
      if (normEmail) cvTailorQuotaMap.set(`e:${normEmail}`, generatedAt);
      void persistCvTailorQuota();
    }
    res.json({
      resume,
      quota: isAdminCaller
        ? { unlimited: true, limited: false, remainingMs: 0, nextAvailableAt: null }
        : {
            unlimited: false,
            limited: true,
            lastGeneratedAt: generatedAt,
            nextAvailableAt: generatedAt + CV_TAILOR_COOLDOWN_MS,
            remainingMs: CV_TAILOR_COOLDOWN_MS,
          },
    });
  } catch (err) {
    console.error('Error in /api/tailor-cv:', err instanceof Error ? err.message : 'Unknown error');
    const { status, message } = mapJobError(err);
    res.status(status).json({ error: message });
  }
});

// Interactive revision or one-click auto-polish on the structured resume
app.post('/api/revise-cv', requireClientOrAdmin, async (req: AdminRequest, res: Response) => {
  try {
    const { resume, command, targetJobDescription, mode } = req.body ?? {};
    if (!resume || typeof resume !== 'object') {
      res.status(400).json({ error: 'No active resume found to revise.' });
      return;
    }

    const isPolish = mode === 'polish';
    const safeCommand = cleanString(command, 1000);
    if (!isPolish && !safeCommand) {
      res.status(400).json({ error: 'Please type a revision instruction.' });
      return;
    }

    const safeTarget = cleanString(targetJobDescription, 3000);

    const prompt = isPolish
      ? `Auto-revise and polish this resume for maximum executive impact, clarity, and ATS performance.
- Strengthen every bullet point with crisp action verbs and remove repetition or filler words.
- Keep the tone authoritative, modern, and concise so it reads effortlessly to hiring managers.
- Preserve every factual employer, date, school, certification, and contact detail strictly unchanged.
- Never invent fake numbers or credentials.
- In "tailorNotes", briefly state the polish improvements made.
${safeTarget ? `\nTARGET ROLE / JOB DESCRIPTION:\n${safeTarget}\n` : ''}
CURRENT RESUME JSON:
${JSON.stringify(resume).slice(0, 30000)}`
      : `Apply the user's exact revision command to this resume while preserving all factual career history, education, and contact information (unless the user explicitly asks to translate, shorten, reorder, or change tone/focus).
USER COMMAND: "${safeCommand}"
${safeTarget ? `\nTARGET ROLE / JOB DESCRIPTION:\n${safeTarget}\n` : ''}
- If asked to translate (e.g., German, Spanish, Arabic, French), translate all narrative sections, headings context, titles, bullets, and tailorNotes accurately while keeping proper nouns, emails, and dates intact.
- If asked to fit on 1 page, tighten bullets to 2-3 high-impact concise lines per role and trim summary to 2 crisp sentences.
- In "tailorNotes", summarize the exact change you made in 1 short sentence.

CURRENT RESUME JSON:
${JSON.stringify(resume).slice(0, 30000)}`;

    const interaction = await runWithGeminiKeyRotation((ai) =>
      ai.interactions.create({
        model: MODEL_NAME,
        input: prompt,
        system_instruction:
          'You are an expert executive resume editor. Apply revision requests precisely, return valid structured JSON matching the schema, and never fabricate employers, degrees, or contact information.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: TAILORED_RESUME_SCHEMA,
        },
      })
    );

    const parsed = JSON.parse(extractFullOutputText(interaction).trim()) as Record<string, unknown>;
    const revised = normalizeTailoredResume(parsed);
    res.json({ resume: revised });
  } catch (err) {
    console.error('Error in /api/revise-cv:', err);
    const { status, message } = mapJobError(err);
    res.status(status).json({ error: message });
  }
});

// 1. ATS Match Score & Keyword Analysis
app.post('/api/ats-check', async (req: Request, res: Response) => {
  try {
    const { resume, targetJobDescription } = req.body ?? {};
    if (!resume || typeof resume !== 'object') {
      res.status(400).json({ error: 'Generate or upload a CV first before running ATS Check.' });
      return;
    }

    const safeTarget = cleanString(targetJobDescription, 4000);

    const prompt = safeTarget
      ? `Score this resume against the Target Job Description on a 0 to 100 ATS compatibility scale.
Identify:
- "score": integer 0-100 reflecting true keyword, role, and experience alignment
- "matchedKeywords": concrete keywords/skills from the JD already present in the resume (max 18)
- "missingKeywords": important keywords, tools, certifications, or phrasing from the JD missing or under-emphasized (max 14)
- "strengths": 2-3 crisp strengths
- "improvements": 2-3 concrete actionable fixes

TARGET JOB DESCRIPTION:
${safeTarget}

CANDIDATE RESUME JSON:
${JSON.stringify(resume).slice(0, 26000)}`
      : `Evaluate this resume for general international ATS readiness on a 0 to 100 scale based on its target role (${cleanString((resume as Record<string, unknown>).jobTitle, 100)}).
Identify:
- "score": integer 0-100
- "matchedKeywords": strong role keywords already present (max 16)
- "missingKeywords": high-value industry standard ATS keywords worth adding (max 12)
- "strengths": 2-3 crisp strengths
- "improvements": 2-3 actionable fixes

CANDIDATE RESUME JSON:
${JSON.stringify(resume).slice(0, 26000)}`;

    const interaction = await runWithGeminiKeyRotation((ai) =>
      ai.interactions.create({
        model: MODEL_NAME,
        input: prompt,
        system_instruction:
          'You are an ATS recruiter analyst. Score objectively and return strictly factual JSON matching the schema.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              score: { type: 'integer' },
              matchedKeywords: { type: 'array', items: { type: 'string' } },
              missingKeywords: { type: 'array', items: { type: 'string' } },
              strengths: { type: 'array', items: { type: 'string' } },
              improvements: { type: 'array', items: { type: 'string' } },
            },
            required: ['score', 'matchedKeywords', 'missingKeywords', 'strengths', 'improvements'],
          },
        },
      })
    );

    const parsed = JSON.parse(extractFullOutputText(interaction).trim()) as Record<string, unknown>;
    const numericScore = Math.max(0, Math.min(100, Math.round(Number(parsed.score) || 0)));

    res.json({
      score: numericScore,
      matchedKeywords: cleanStringArray(parsed.matchedKeywords, 20, 60),
      missingKeywords: cleanStringArray(parsed.missingKeywords, 16, 60),
      strengths: cleanStringArray(parsed.strengths, 5, 180),
      improvements: cleanStringArray(parsed.improvements, 5, 180),
    });
  } catch (err) {
    console.error('Error in /api/ats-check:', err);
    const { status, message } = mapJobError(err);
    res.status(status).json({ error: message });
  }
});

// 2. Auto-Add Missing ATS Keywords cleanly
app.post('/api/ats-add-keywords', async (req: Request, res: Response) => {
  try {
    const { resume, missingKeywords, targetJobDescription } = req.body ?? {};
    if (!resume || typeof resume !== 'object') {
      res.status(400).json({ error: 'No active resume found.' });
      return;
    }
    const keywords = cleanStringArray(missingKeywords, 16, 60);
    if (keywords.length === 0) {
      res.status(400).json({ error: 'No missing keywords provided.' });
      return;
    }

    const prompt = `Integrate these missing ATS keywords naturally into the candidate's Core Skills and Executive Summary (and subtly reinforce them in relevant existing bullet phrasing ONLY where truthfully compatible with their career history):
MISSING KEYWORDS: ${keywords.join(', ')}
${targetJobDescription ? `\nTARGET ROLE / JD CONTEXT:\n${cleanString(targetJobDescription, 2500)}` : ''}
NEVER invent fake degrees, employers, licenses, or fabricated years of experience. Preserve dates and contact details identically.
In "tailorNotes", briefly state which keywords were integrated.

CURRENT RESUME JSON:
${JSON.stringify(resume).slice(0, 28000)}`;

    const interaction = await runWithGeminiKeyRotation((ai) =>
      ai.interactions.create({
        model: MODEL_NAME,
        input: prompt,
        system_instruction:
          'You are an executive ATS resume optimizer. Weave keywords organically without fabricating credentials or companies.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: TAILORED_RESUME_SCHEMA,
        },
      })
    );

    const parsed = JSON.parse(extractFullOutputText(interaction).trim()) as Record<string, unknown>;
    res.json({ resume: normalizeTailoredResume(parsed) });
  } catch (err) {
    console.error('Error in /api/ats-add-keywords:', err);
    const { status, message } = mapJobError(err);
    res.status(status).json({ error: message });
  }
});

// 3. Matching Formal Cover Letter Generator
app.post('/api/cover-letter', async (req: Request, res: Response) => {
  try {
    const { resume, targetJobDescription, agencyBranding } = req.body ?? {};
    if (!resume || typeof resume !== 'object') {
      res.status(400).json({ error: 'No tailored resume found.' });
      return;
    }

    const r = resume as Record<string, unknown>;
    const branding =
      agencyBranding && typeof agencyBranding === 'object'
        ? (agencyBranding as Record<string, unknown>)
        : null;
    const isBlind = Boolean(branding?.blindCvMode && branding?.agencyName);
    const contactLine = isBlind
      ? [
          cleanString(branding?.agencyName, 120),
          cleanString(branding?.agencyEmail, 120),
          cleanString(branding?.agencyPhone, 60),
          cleanString(branding?.agencyWebsite, 120),
        ]
          .filter(Boolean)
          .join(' · ')
      : [
          cleanString(r.location, 100),
          cleanString(r.phone, 50),
          cleanString(r.email, 120),
        ]
          .filter(Boolean)
          .join(' · ');

    const prompt = `Write a formal, executive matching cover letter for this candidate.
${isBlind ? `IMPORTANT (BLIND AGENCY MODE): Represent the candidate professionally through recruitment agency "${cleanString(branding?.agencyName, 120)}". Do NOT put the candidate's personal email or phone inside the letter; direct all inquiries to the agency contact details.` : ''}
${targetJobDescription ? `TARGET ROLE / JOB DESCRIPTION:\n${cleanString(targetJobDescription, 3000)}` : `Target Role: ${cleanString(r.jobTitle, 140)}`}

Write 3 to 4 crisp, tailored paragraphs highlighting relevant strengths, real achievements, cultural/relocation readiness, and clear call to action. Do not invent fake metrics or companies.

RESUME SUMMARY JSON:
${JSON.stringify({
      fullName: r.fullName,
      jobTitle: r.jobTitle,
      yearsExperience: r.yearsExperience,
      summary: r.summary,
      coreSkills: r.coreSkills,
      experience: Array.isArray(r.experience) ? r.experience.slice(0, 4) : [],
      languages: r.languages,
    }).slice(0, 16000)}`;

    const interaction = await runWithGeminiKeyRotation((ai) =>
      ai.interactions.create({
      model: MODEL_NAME,
      input: prompt,
      system_instruction:
        'You are a senior executive cover letter writer. Return clean plain-text paragraphs inside the requested JSON schema.',
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            recipientLine: { type: 'string' },
            subject: { type: 'string' },
            salutation: { type: 'string' },
            paragraphs: { type: 'array', items: { type: 'string' } },
            signOff: { type: 'string' },
          },
          required: ['recipientLine', 'subject', 'salutation', 'paragraphs', 'signOff'],
        },
      },
      })
    );

    const parsed = JSON.parse(extractFullOutputText(interaction).trim()) as Record<string, unknown>;
    res.json({
      coverLetter: {
        recipientLine: cleanString(parsed.recipientLine, 140) || 'Hiring Team',
        subject: cleanString(parsed.subject, 180) || `Application: ${cleanString(r.jobTitle, 100)}`,
        salutation: cleanString(parsed.salutation, 80) || 'Dear Hiring Manager,',
        paragraphs: cleanStringArray(parsed.paragraphs, 6, 900),
        signOff: cleanString(parsed.signOff, 60) || 'Sincerely,',
        senderName: isBlind
          ? `${cleanString(branding?.agencyName, 120)} Recruitment Team`
          : cleanString(r.fullName, 120) || 'Candidate',
        senderTitle: isBlind
          ? `Representing: ${cleanString(r.jobTitle, 120)}`
          : cleanString(r.jobTitle, 120),
        senderContact: contactLine,
      },
    });
  } catch (err) {
    console.error('Error in /api/cover-letter:', err);
    const { status, message } = mapJobError(err);
    res.status(status).json({ error: message });
  }
});

// 4. Country Visa & Document Checklist (Live Google Search Grounding)
app.post('/api/visa-checklist', async (req: Request, res: Response) => {
  try {
    const { country, role } = req.body ?? {};
    const safeCountry = cleanString(country, 120);
    if (!safeCountry) {
      res.status(400).json({ error: 'Please specify a country for the visa checklist.' });
      return;
    }
    const safeRole = cleanString(role, 120);
    const cacheKey = buildVisaChecklistCacheKey(safeCountry, safeRole);
    const cachedChecklist = visaChecklistCache.get(cacheKey);
    if (cachedChecklist) {
      res.json({ ...cachedChecklist, cached: true });
      return;
    }

    const todayDate = new Date().toISOString().slice(0, 10);

    let parsed: Record<string, unknown> | null = null;
    let sources: Array<{ url: string; title?: string }> = [];
    let isFallback = false;
    let notice: string | undefined;

    const visaSchema = {
      type: 'object',
      properties: {
        country: { type: 'string' },
        visaType: { type: 'string' },
        processingTime: { type: 'string' },
        summary: { type: 'string' },
        requiredDocuments: { type: 'array', items: { type: 'string' } },
        stepByStep: { type: 'array', items: { type: 'string' } },
        feesAndTips: { type: 'string' },
      },
      required: ['country', 'visaType', 'processingTime', 'summary', 'requiredDocuments', 'stepByStep'],
    };

    // Keep Google Search tool strictly separate from response_format schema to avoid schema conflicts
    try {
      const interaction = await runWithGeminiKeyRotation((ai) =>
        ai.interactions.create({
          model: MODEL_NAME,
          input: `Using live Google Search (today: ${todayDate}), find the exact work visa type, typical processing time, required documents, and step-by-step application process for foreign nationals applying from abroad to work in "${safeCountry}"${safeRole ? ` as a "${safeRole}"` : ''}.
Return ONLY a single JSON object wrapped in \`\`\`json ... \`\`\` matching:
{
  "country": "${safeCountry}",
  "visaType": "Exact official work visa / permit name(s)",
  "processingTime": "Realistic processing timeframe",
  "summary": "2-3 sentence overview of sponsorship rules and eligibility",
  "requiredDocuments": ["Document 1", "Document 2", ...],
  "stepByStep": ["Step 1...", "Step 2...", ...],
  "feesAndTips": "Government fee estimates if verified, apostille/attestation tips, and official embassy warning"
}`,
          system_instruction:
            'You are an international work-visa research specialist. Rely on official government immigration sources and note clearly when rules vary by nationality or profession.',
          tools: [{ type: 'google_search' }],
          store: false,
        })
      );

      const outputText = extractFullOutputText(interaction);
      sources = extractGroundingSources(interaction);
      parsed = extractJsonBlock(outputText);

      if (!parsed || !Array.isArray(parsed.requiredDocuments)) {
        const parseInteraction = await runWithGeminiKeyRotation((ai) =>
          ai.interactions.create({
            model: MODEL_NAME,
            input: `Convert these grounded work-visa findings into structured JSON:\n\n${outputText.slice(0, 20000)}`,
            system_instruction: 'Extract only factual visa information present in the text.',
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: visaSchema,
            },
          })
        );
        const structuredText = extractFullOutputText(parseInteraction).trim();
        parsed = extractJsonBlock(structuredText) ?? (JSON.parse(structuredText) as Record<string, unknown>);
      }
    } catch (searchErr) {
      if (!isRateLimitOrQuotaError(searchErr)) {
        throw searchErr;
      }

      console.warn(
        `All configured Gemini keys hit quota/rate limit during visa checklist grounding; falling back to ${FALLBACK_MODEL_NAME} without google_search tool.`
      );
      isFallback = true;
      notice = VISA_GROUNDING_QUOTA_FALLBACK_NOTICE;

      const fallbackInteraction = await runWithGeminiKeyRotation((ai) =>
        ai.interactions.create({
          model: FALLBACK_MODEL_NAME,
          input: `Provide accurate work-visa type, typical processing time, required documents, step-by-step application process, and apostille/fee tips for foreign nationals applying from abroad to work in "${safeCountry}"${safeRole ? ` as a "${safeRole}"` : ''}. Note clearly when rules or fees vary by nationality or should be verified with the official embassy.`,
          system_instruction:
            'You are an international work-visa research specialist operating from verified immigration knowledge. Be accurate, practical, and clear about confirming final rules with the destination country embassy.',
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: visaSchema,
          },
        })
      );
      const structuredText = extractFullOutputText(fallbackInteraction).trim();
      parsed = extractJsonBlock(structuredText) ?? (JSON.parse(structuredText) as Record<string, unknown>);
      sources = [];
    }

    const payload: CachedVisaChecklistPayload = {
      checklist: {
        country: cleanString(parsed?.country, 120) || safeCountry,
        visaType: cleanString(parsed?.visaType, 220) || 'Work Permit / Employment Visa',
        processingTime: cleanString(parsed?.processingTime, 140) || 'Varies by embassy',
        summary: cleanString(parsed?.summary, 800),
        requiredDocuments: cleanStringArray(parsed?.requiredDocuments, 16, 220),
        stepByStep: cleanStringArray(parsed?.stepByStep, 10, 260),
        feesAndTips: cleanString(parsed?.feesAndTips, 700),
        sources,
      },
      ...(notice ? { notice, isFallback: true } : {}),
    };

    if (!isFallback && payload.checklist.requiredDocuments.length > 0) {
      visaChecklistCache.set(cacheKey, payload);
    }

    res.json({ ...payload, cached: false });
  } catch (err) {
    console.error('Error in /api/visa-checklist:', err);
    const { status, message } = mapJobError(err);
    res.status(status).json({ error: message });
  }
});

// 5. AI Interview Prep Modal (Top 10 Questions + Sample Answers + Tips)
app.post('/api/interview-prep', async (req: Request, res: Response) => {
  try {
    const { role, company, country, cvProfile, resume } = req.body ?? {};
    const safeRole = cleanString(role, 160);
    if (!safeRole) {
      res.status(400).json({ error: 'Role title is required to generate interview prep.' });
      return;
    }

    const safeCompany = cleanString(company, 140) || 'International Employer';
    const safeCountry = cleanString(country, 80);
    const candidateData = resume || cvProfile || null;

    const prompt = `Prepare the top 10 role-specific interview questions for:
Role: ${safeRole}
Employer: ${safeCompany}${safeCountry ? ` (${safeCountry})` : ''}
${candidateData ? `CANDIDATE BACKGROUND (tailor sample answers faithfully to their real background):\n${JSON.stringify(candidateData).slice(0, 14000)}` : 'No CV attached yet — write strong adaptable sample answers.'}

Return exactly 10 high-value questions with concise focusArea labels (e.g., "Technical", "Safety & Compliance", "Leadership", "Relocation", "Culture Fit"), strong ready-to-speak sample answers, and 5 practical recruiter tips for impressing international hiring managers.`;

    const interaction = await runWithGeminiKeyRotation((ai) =>
      ai.interactions.create({
        model: MODEL_NAME,
        input: prompt,
        system_instruction:
          'You are an international hiring coach. Write practical, authentic, natural-sounding interview sample answers without buzzword filler or fabricated credentials.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              role: { type: 'string' },
              company: { type: 'string' },
              questions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    question: { type: 'string' },
                    sampleAnswer: { type: 'string' },
                    focusArea: { type: 'string' },
                  },
                  required: ['question', 'sampleAnswer', 'focusArea'],
                },
              },
              recruiterTips: { type: 'array', items: { type: 'string' } },
            },
            required: ['role', 'company', 'questions', 'recruiterTips'],
          },
        },
      })
    );

    const parsed = JSON.parse(extractFullOutputText(interaction).trim()) as Record<string, unknown>;
    const questions = Array.isArray(parsed.questions)
      ? parsed.questions
          .filter((item) => item && typeof item === 'object')
          .slice(0, 10)
          .map((item) => {
            const obj = item as Record<string, unknown>;
            return {
              question: cleanString(obj.question, 300),
              sampleAnswer: cleanString(obj.sampleAnswer, 800),
              focusArea: cleanString(obj.focusArea, 50) || 'Role Fit',
            };
          })
          .filter((q) => q.question && q.sampleAnswer)
      : [];

    res.json({
      prep: {
        role: cleanString(parsed.role, 160) || safeRole,
        company: cleanString(parsed.company, 140) || safeCompany,
        questions,
        recruiterTips: cleanStringArray(parsed.recruiterTips, 6, 240),
      },
    });
  } catch (err) {
    console.error('Error in /api/interview-prep:', err);
    const { status, message } = mapJobError(err);
    res.status(status).json({ error: message });
  }
});

// 6. B2B Agency Employer Pitch Email Generator (Admin Protected)
app.post('/api/employer-pitch', requireAdmin, async (req: AdminRequest, res: Response) => {
  try {
    const { candidates, agencyBranding, targetCompany, targetRole } = req.body ?? {};
    if (!Array.isArray(candidates) || candidates.length === 0) {
      res.status(400).json({ error: 'Select at least one candidate to pitch.' });
      return;
    }

    const branding =
      agencyBranding && typeof agencyBranding === 'object'
        ? (agencyBranding as Record<string, unknown>)
        : {};
    const agencyName = cleanString(branding.agencyName, 120) || 'Our Recruitment Agency';
    const agencyContact = [
      cleanString(branding.agencyEmail, 120),
      cleanString(branding.agencyPhone, 60),
      cleanString(branding.agencyWebsite, 120),
    ]
      .filter(Boolean)
      .join(' | ');
    const isBlind = Boolean(branding.blindCvMode);

    const sanitizedCandidates = candidates.slice(0, 10).map((c: Record<string, unknown>) => ({
      candidateCode: cleanString(c.candidateCode, 30),
      label: isBlind
        ? `Candidate ${cleanString(c.candidateCode, 30)}`
        : cleanString(c.fullName, 100),
      role: cleanString(c.jobTitle, 120),
      experience: cleanString(c.yearsExperience, 60),
      skills: cleanStringArray(c.skills, 8, 50),
      location: cleanString(c.currentLocation, 80),
      languages: cleanStringArray(c.languages, 5, 40),
    }));

    const prompt = `Draft a crisp, authoritative B2B recruitment introduction email from "${agencyName}" to an overseas employer HR team${targetCompany ? ` (${cleanString(targetCompany, 120)})` : ''}${targetRole ? ` regarding "${cleanString(targetRole, 120)}" staffing` : ''}.
${isBlind ? 'BLIND SUBMISSION MODE: Do NOT reveal candidate personal names, emails, or phone numbers — identify each candidate strictly by Candidate ID.' : ''}
Agency Signature Contact: ${agencyContact || '[Agency Email / Phone]'}

SHORTLISTED CANDIDATES:
${JSON.stringify(sanitizedCandidates)}

Include clean plain-text formatting, concise candidate highlights, mention readiness for video interviews and visa/work permit documentation, and a clear call to action.`;

    const interaction = await runWithGeminiKeyRotation((ai) =>
      ai.interactions.create({
        model: MODEL_NAME,
        input: prompt,
        system_instruction:
          'You write concise, credible B2B international staffing outreach emails in plain text with no markdown formatting.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              subject: { type: 'string' },
              body: { type: 'string' },
            },
            required: ['subject', 'body'],
          },
        },
      })
    );

    const parsed = JSON.parse(extractFullOutputText(interaction).trim()) as Record<string, unknown>;
    res.json({
      subject:
        cleanString(parsed.subject, 180) ||
        `Pre-Screened Candidates Available — ${agencyName}`,
      body:
        typeof parsed.body === 'string' && parsed.body.trim()
          ? parsed.body.trim()
          : 'Unable to draft pitch email.',
    });
  } catch (err) {
    console.error('Error in /api/employer-pitch:', err);
    const { status, message } = mapJobError(err);
    res.status(status).json({ error: message });
  }
});

// ---------- Role-Based Admin Auth & Shared Cloud SQL Candidate Endpoints ----------

const VALID_CANDIDATE_STATUSES = new Set([
  'New Application',
  'Verified',
  'Submitted to Hotel',
  'Interview',
  'Visa Processing',
]);

const ALLOWED_DOC_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'text/plain',
  'text/markdown',
  'text/csv',
]);

const MAX_DOC_BYTES = 6 * 1024 * 1024; // 6 MB decoded limit per file

// Simple in-memory rate limiter for PIN attempts
const pinAttemptMap = new Map<string, { count: number; resetAt: number }>();
function checkPinRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = pinAttemptMap.get(ip);
  if (!entry || now > entry.resetAt) {
    return true;
  }
  return entry.count < 8;
}
function recordFailedPinAttempt(ip: string): void {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const entry = pinAttemptMap.get(ip);
  if (!entry || now > entry.resetAt) {
    pinAttemptMap.set(ip, { count: 1, resetAt: now + windowMs });
  } else {
    entry.count += 1;
  }
}

function sanitizeDownloadFileName(raw: string): string {
  const base = path.basename(raw || 'document').replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 120) || 'document';
}

function parseYearsNum(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(0, Math.min(60, Math.round(raw)));
  }
  if (typeof raw === 'string') {
    const m = raw.match(/(\d+)/);
    if (m) return Math.max(0, Math.min(60, parseInt(m[1], 10)));
  }
  return 0;
}

function validateUploadedDoc(
  raw: unknown,
  docType: 'cv' | 'photo' | 'passport'
): {
  docType: 'cv' | 'photo' | 'passport';
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  contentBase64: string;
} | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const fileName = sanitizeDownloadFileName(cleanString(obj.fileName, 140));
  const mimeType = cleanString(obj.mimeType, 120).toLowerCase();
  const dataBase64 = typeof obj.dataBase64 === 'string' ? obj.dataBase64.trim() : '';
  if (!dataBase64) return null;

  const allowed =
    docType === 'photo'
      ? mimeType === 'image/png' || mimeType === 'image/jpeg' || mimeType === 'image/jpg' || mimeType === 'image/webp'
      : ALLOWED_DOC_MIME_TYPES.has(mimeType);
  if (!allowed) {
    throw new Error(`Unsupported file type for ${docType.toUpperCase()}.`);
  }

  const normalizedMime = mimeType === 'image/jpg' ? 'image/jpeg' : mimeType;
  const buffer = Buffer.from(dataBase64, 'base64');
  if (buffer.length === 0 || buffer.length > MAX_DOC_BYTES) {
    throw new Error(`${docType.toUpperCase()} file must be under 6 MB.`);
  }

  return {
    docType,
    fileName,
    mimeType: normalizedMime,
    sizeBytes: buffer.length,
    contentBase64: buffer.toString('base64'),
  };
}

// Check auth setup state (never exposes secret values or hashes)
app.get('/api/auth/status', async (_req: Request, res: Response) => {
  try {
    const envConfigured = getConfiguredEnvPin().length > 0;
    const storedHash = await getAdminPinHash();
    res.json({
      envConfigured,
      pinClaimed: Boolean(storedHash),
      initialAdminEmail: getInitialAdminEmail(),
    });
  } catch (err) {
    console.error('Error in /api/auth/status:', err);
    res.status(500).json({ error: 'Could not verify admin setup status.' });
  }
});

// First-run one-time PIN claim (locked once claimed or when ADMIN_PIN secret is set)
app.post('/api/auth/setup-pin', async (req: Request, res: Response) => {
  try {
    if (getConfiguredEnvPin().length > 0) {
      res.status(403).json({
        error: 'An admin PIN is already configured in server secrets.',
      });
      return;
    }
    const existing = await getAdminPinHash();
    if (existing) {
      res.status(403).json({
        error: 'Recruiter PIN has already been configured. Please sign in.',
      });
      return;
    }

    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (pin.length < 4 || pin.length > 32) {
      res.status(400).json({ error: 'Choose a Recruiter PIN between 4 and 32 characters.' });
      return;
    }

    const hashed = hashPin(pin);
    const saved = await saveAdminPinHashIfUnset(hashed);
    if (!saved) {
      res.status(409).json({
        error: 'Recruiter PIN was already claimed by another session. Please sign in.',
      });
      return;
    }

    const session = signAdminSessionToken({
      method: 'pin',
      email: 'Recruiter Admin',
      uid: 'pin-admin',
    });
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      adminLabel: 'Recruiter Admin',
      method: 'pin',
    });
  } catch (err) {
    console.error('Error in /api/auth/setup-pin:', err);
    res.status(500).json({ error: 'Could not configure Recruiter PIN.' });
  }
});

// Recruiter PIN login (constant-time comparison against env ADMIN_PIN or scrypt DB hash — never exposed to client)
const handleAdminPinLogin = async (req: Request, res: Response) => {
  try {
    const ip = req.ip || 'unknown';
    if (!checkPinRateLimit(ip)) {
      res.status(429).json({
        error: 'Too many failed PIN attempts. Please wait 15 minutes or sign in with Google.',
      });
      return;
    }

    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (!pin) {
      res.status(400).json({ error: 'Enter your Recruiter PIN.' });
      return;
    }

    const envPin = getConfiguredEnvPin();
    let valid = false;

    if (envPin.length > 0) {
      valid = safeCompareStrings(pin, envPin);
    } else {
      const storedHash = await getAdminPinHash();
      if (!storedHash) {
        res.status(400).json({
          error: 'No Recruiter PIN is set yet. Create your initial PIN to unlock Admin Mode.',
          needsSetup: true,
        });
        return;
      }
      valid = verifyPinHash(pin, storedHash);
    }

    if (!valid) {
      recordFailedPinAttempt(ip);
      res.status(401).json({ error: 'Incorrect Recruiter PIN.' });
      return;
    }

    pinAttemptMap.delete(ip);
    const session = signAdminSessionToken({
      method: 'pin',
      email: 'Recruiter Admin',
      uid: 'pin-admin',
    });
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      adminLabel: 'Recruiter Admin',
      method: 'pin',
    });
  } catch (err) {
    console.error(
      'Error in admin PIN login:',
      err instanceof Error ? err.message : 'Unknown error'
    );
    res.status(500).json({ error: 'Could not verify Recruiter PIN.' });
  }
};

app.post('/api/auth/pin-login', handleAdminPinLogin);
app.post('/api/admin/login', handleAdminPinLogin);

// Firebase Google Sign-In verification for Admin Portal
app.post('/api/auth/firebase-login', async (req: Request, res: Response) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing Google sign-in token.' });
      return;
    }
    const idToken = authHeader.slice('Bearer '.length).trim();
    const decoded = await adminAuth.verifyIdToken(idToken);
    const email = (decoded.email || '').trim().toLowerCase();
    const userRecord = await getOrCreateUser(
      decoded.uid,
      email,
      getInitialAdminEmail()
    );
    if (userRecord.role !== 'admin') {
      res.status(403).json({
        error: 'This Google account does not have recruiter admin access. Use the Recruiter PIN or sign in with the owner account.',
      });
      return;
    }

    res.json({
      adminLabel: email || 'Admin',
      email,
      role: userRecord.role,
      method: 'firebase',
    });
  } catch (err) {
    console.error('Error in /api/auth/firebase-login:', err);
    res.status(401).json({ error: 'Could not verify Google sign-in.' });
  }
});

// Public candidate self-registration portal (stores candidate + files in Cloud SQL)
app.post('/api/public/apply', async (req: Request, res: Response) => {
  try {
    const body = req.body ?? {};
    const fullName = cleanString(body.fullName, 120);
    const phone = cleanString(body.phone, 50);
    const email = sanitizeEmail(body.email);
    const jobTitle = cleanString(body.jobTitle, 120);
    const targetCountry = cleanString(body.targetCountry, 100);
    const currentLocation = cleanString(body.currentLocation, 120);
    const notes = cleanString(body.summary, 1500);
    const yearsNum = parseYearsNum(body.yearsExperience);
    const yearsLabel =
      typeof body.yearsExperience === 'string' && body.yearsExperience.trim()
        ? cleanString(body.yearsExperience, 40)
        : `${yearsNum} ${yearsNum === 1 ? 'year' : 'years'}`;

    if (!fullName || !phone || !email || !jobTitle || !targetCountry) {
      res.status(400).json({
        error: 'Full name, phone/WhatsApp, valid email, preferred role, and target country are required.',
      });
      return;
    }

    const docs: Array<{
      docType: 'cv' | 'photo' | 'passport';
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      contentBase64: string;
    }> = [];

    let cvDoc = null;
    try {
      cvDoc = validateUploadedDoc(body.cvFile, 'cv');
      if (cvDoc) docs.push(cvDoc);
      const photoDoc = validateUploadedDoc(body.photoFile, 'photo');
      if (photoDoc) docs.push(photoDoc);
      const passportDoc = validateUploadedDoc(body.passportFile, 'passport');
      if (passportDoc) docs.push(passportDoc);
    } catch (docErr) {
      res.status(400).json({
        error: docErr instanceof Error ? docErr.message : 'Invalid document upload.',
      });
      return;
    }

    // Extract skills/education/languages via Gemini if CV text or file is available
    let aiSkills: string[] = [];
    let aiLanguages: string[] = [];
    let aiEducation = '';
    let aiSummary = notes;
    const extractedRawText = cleanString(body.cvTextContent, 18000);

    if (getGeminiApiKeys().length > 0 && (extractedRawText || (cvDoc && cvDoc.mimeType !== 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'))) {
      try {
        let inputPayload: unknown;
        if (extractedRawText) {
          inputPayload = `Extract concise candidate skills, languages, highest education, and a 2-sentence summary for a ${jobTitle} applicant targeting ${targetCountry}.\nRESUME TEXT:\n${extractedRawText}`;
        } else if (cvDoc) {
          inputPayload = [
            {
              type: 'text',
              text: `Extract concise candidate skills, languages, highest education, and a 2-sentence summary for a ${jobTitle} applicant targeting ${targetCountry}.`,
            },
            {
              type: cvDoc.mimeType.startsWith('image/') ? 'image' : 'document',
              data: cvDoc.contentBase64,
              mime_type: cvDoc.mimeType,
            },
          ];
        }
        if (inputPayload) {
          const interaction = await runWithGeminiKeyRotation((ai) =>
            ai.interactions.create({
              model: MODEL_NAME,
              input: inputPayload as Parameters<typeof ai.interactions.create>[0]['input'],
              system_instruction: 'Return concise factual JSON only. Never invent credentials.',
              store: false,
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: {
                  type: 'object',
                  properties: {
                    skills: { type: 'array', items: { type: 'string' } },
                    languages: { type: 'array', items: { type: 'string' } },
                    education: { type: 'string' },
                    summary: { type: 'string' },
                  },
                  required: ['skills', 'languages', 'education', 'summary'],
                },
              },
            })
          );
          const parsed = JSON.parse(extractFullOutputText(interaction).trim()) as Record<string, unknown>;
          aiSkills = cleanStringArray(parsed.skills, 14, 50);
          aiLanguages = cleanStringArray(parsed.languages, 6, 40);
          aiEducation = cleanString(parsed.education, 200);
          if (!aiSummary && typeof parsed.summary === 'string') {
            aiSummary = cleanString(parsed.summary, 600);
          }
        }
      } catch (aiErr) {
        console.warn('CV auto-extraction skipped on public apply:', aiErr);
      }
    }

    const candidatePayload = {
      fullName,
      phone,
      email,
      jobTitle,
      yearsExperience: yearsLabel,
      experienceYearsNum: yearsNum,
      targetCountries: [targetCountry],
      currentLocation,
      skills: aiSkills,
      languages: aiLanguages,
      education: aiEducation,
      summary: aiSummary,
      status: 'New Application',
      fileName: cvDoc?.fileName || 'Online Application',
      rawText: extractedRawText,
    };

    const created = isSupabaseConfigured()
      ? await createCandidateSupabase(candidatePayload, docs)
      : await createCandidateWithDocuments(candidatePayload, docs);

    res.status(201).json({
      success: true,
      candidateCode: created.candidateCode,
      fullName,
      documentsSaved: docs.length,
    });
  } catch (err) {
    console.error('Error in /api/public/apply:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Could not submit application.',
    });
  }
});

// Admin: list all shared candidates (Supabase when configured, otherwise Cloud SQL)
app.get('/api/candidates', requireAdmin, async (_req: AdminRequest, res: Response) => {
  try {
    const items = isSupabaseConfigured()
      ? await listCandidatesSupabase()
      : await listCandidatesWithDocMeta();
    res.json({ candidates: items });
  } catch (err) {
    console.error('Error in GET /api/candidates:', err);
    res.status(500).json({ error: 'Could not load candidates from database.' });
  }
});

// Admin: create candidate (used by bulk CV upload)
app.post('/api/candidates/bulk', requireAdmin, async (req: AdminRequest, res: Response) => {
  try {
    const body = req.body ?? {};
    const fullName = cleanString(body.fullName, 120) || 'Unnamed Candidate';
    const jobTitle = cleanString(body.jobTitle, 120) || 'General Candidate';
    const statusRaw = cleanString(body.status, 40);
    const status = VALID_CANDIDATE_STATUSES.has(statusRaw) ? statusRaw : 'New Application';
    const yearsNum = parseYearsNum(body.experienceYearsNum ?? body.yearsExperience);
    const yearsLabel = cleanString(body.yearsExperience, 40) || `${yearsNum} years`;

    const docs: Array<{
      docType: 'cv' | 'photo' | 'passport';
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      contentBase64: string;
    }> = [];

    try {
      const cvDoc = validateUploadedDoc(body.cvFile, 'cv');
      if (cvDoc) docs.push(cvDoc);
    } catch {
      // Allow record creation even if binary attachment wasn't sent
    }

    const bulkPayload = {
      fullName,
      phone: cleanString(body.phone, 50),
      email: sanitizeEmail(body.email),
      jobTitle,
      yearsExperience: yearsLabel,
      experienceYearsNum: yearsNum,
      targetCountries: cleanStringArray(body.targetCountries, 6, 60),
      currentLocation: cleanString(body.currentLocation, 120),
      skills: cleanStringArray(body.skills, 18, 50),
      languages: cleanStringArray(body.languages, 8, 40),
      education: cleanString(body.education, 200),
      summary: cleanString(body.summary, 1000),
      status,
      fileName: cleanString(body.fileName, 140) || 'Bulk Upload',
      rawText: cleanString(body.rawText, 18000),
    };

    const usingSupabase = isSupabaseConfigured();
    const created = usingSupabase
      ? await createCandidateSupabase(bulkPayload, docs)
      : await createCandidateWithDocuments(
          { ...bulkPayload, createdByUid: req.admin?.dbUserId ?? null },
          docs
        );

    const all = usingSupabase
      ? await listCandidatesSupabase()
      : await listCandidatesWithDocMeta();
    const record = all.find((c) => c.id === created.id) || null;
    res.status(201).json({ candidate: record });
  } catch (err) {
    console.error('Error in POST /api/candidates/bulk:', err);
    res.status(500).json({ error: 'Could not save candidate to database.' });
  }
});

// Admin: update candidate status
app.patch('/api/candidates/:id', requireAdmin, async (req: AdminRequest, res: Response) => {
  try {
    const id = cleanString(req.params.id, 80);
    const status = cleanString(req.body?.status, 40);
    if (!id || !VALID_CANDIDATE_STATUSES.has(status)) {
      res.status(400).json({ error: 'Valid candidate ID and status are required.' });
      return;
    }
    const ok = isSupabaseConfigured()
      ? await updateCandidateStatusSupabase(id, status)
      : await updateCandidateStatus(id, status);
    if (!ok) {
      res.status(404).json({ error: 'Candidate not found.' });
      return;
    }
    res.json({ success: true, id, status });
  } catch (err) {
    console.error('Error in PATCH /api/candidates/:id:', err);
    res.status(500).json({ error: 'Could not update candidate status.' });
  }
});

// Admin: delete candidate
app.delete('/api/candidates/:id', requireAdmin, async (req: AdminRequest, res: Response) => {
  try {
    const id = cleanString(req.params.id, 80);
    if (!id) {
      res.status(400).json({ error: 'Candidate ID is required.' });
      return;
    }
    const ok = isSupabaseConfigured()
      ? await deleteCandidateSupabase(id)
      : await deleteCandidateById(id);
    if (!ok) {
      res.status(404).json({ error: 'Candidate not found.' });
      return;
    }
    res.json({ success: true, id });
  } catch (err) {
    console.error('Error in DELETE /api/candidates/:id:', err);
    res.status(500).json({ error: 'Could not delete candidate.' });
  }
});

// Admin: download uploaded candidate document (CV, photo, or passport scan)
app.get('/api/candidates/:id/documents/:docId', requireAdmin, async (req: AdminRequest, res: Response) => {
  try {
    const candidateId = cleanString(req.params.id, 80);
    const docId = cleanString(req.params.docId, 80);
    if (isSupabaseConfigured()) {
      const supaDoc = await getCandidateDocumentSupabase(candidateId, docId);
      if (!supaDoc) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }
      const safeName = sanitizeDownloadFileName(supaDoc.fileName);
      const inlinePreview =
        req.query.inline === '1' && supaDoc.mimeType.startsWith('image/');
      res.setHeader('Content-Type', supaDoc.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `${inlinePreview ? 'inline' : 'attachment'}; filename="${safeName}"`
      );
      res.send(supaDoc.buffer);
      return;
    }

    const doc = await getCandidateDocument(candidateId, docId);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    const buffer = Buffer.from(doc.contentBase64, 'base64');
    const safeName = sanitizeDownloadFileName(doc.fileName);
    const inlinePreview = req.query.inline === '1' && doc.mimeType.startsWith('image/');

    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `${inlinePreview ? 'inline' : 'attachment'}; filename="${safeName}"`
    );
    res.send(buffer);
  } catch (err) {
    console.error('Error in GET candidate document:', err);
    res.status(500).json({ error: 'Could not download document.' });
  }
});

// Admin: shared agency branding settings
app.get('/api/agency-settings', requireAdmin, async (_req: AdminRequest, res: Response) => {
  try {
    const branding = await getAgencyBrandingSetting();
    res.json({ branding });
  } catch (err) {
    console.error('Error in GET /api/agency-settings:', err);
    res.status(500).json({ error: 'Could not load agency branding.' });
  }
});

app.put('/api/agency-settings', requireAdmin, async (req: AdminRequest, res: Response) => {
  try {
    const body = req.body?.branding;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid branding settings.' });
      return;
    }
    const obj = body as Record<string, unknown>;
    const rawLogo = typeof obj.logoDataUrl === 'string' ? obj.logoDataUrl : null;
    const safeLogo =
      rawLogo && /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(rawLogo) && rawLogo.length < 2 * 1024 * 1024
        ? rawLogo
        : null;

    const sanitized = {
      agencyName: cleanString(obj.agencyName, 120),
      agencyEmail: sanitizeEmail(obj.agencyEmail),
      agencyPhone: cleanString(obj.agencyPhone, 60),
      agencyWebsite: sanitizeHttpUrl(obj.agencyWebsite) || cleanString(obj.agencyWebsite, 120),
      logoDataUrl: safeLogo,
      blindCvMode: Boolean(obj.blindCvMode),
    };
    await saveAgencyBrandingSetting(sanitized);
    res.json({ branding: sanitized });
  } catch (err) {
    console.error('Error in PUT /api/agency-settings:', err);
    res.status(500).json({ error: 'Could not save agency branding.' });
  }
});

// ---------- Portal Client Auth (Mandatory CV Upload) & Job Applications Workflow ----------

const VALID_PORTAL_APP_STATUSES = new Set([
  'Interested (Pending Admin Approval)',
  'Applied',
  'Under Review',
  'Interview Scheduled',
  'Selection Approved',
  'Eligible',
  'Rejected',
]);

function toPublicPortalUser(user: PortalUserRecord) {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    jobTitle: user.jobTitle,
    yearsExperience: user.yearsExperience,
    skills: user.skills,
    languages: user.languages,
    education: user.education,
    summary: user.summary,
    cvUrl: user.cvUrl,
    cvFileName: user.cvFileName,
    cvMimeType: user.cvMimeType,
    parsedCvText: user.parsedCvText,
    createdAt: user.createdAt,
  };
}

function buildFallbackClientAgencyEmail(
  appRecord: JobApplicationFullRecord,
  agency: {
    agencyName?: string;
    agencyEmail?: string;
    agencyPhone?: string;
    agencyWebsite?: string;
  }
): { subject: string; body: string } {
  const agencyName = agency.agencyName || 'AtlasHire Recruitment Agency';
  const years = appRecord.clientYearsExperience || 'Experienced';
  const subject = `Application for ${appRecord.role} – Pre-Screened Candidate: ${appRecord.clientName} (${years} Yrs Exp)`;
  const skillBullets =
    appRecord.clientSkills.length > 0
      ? appRecord.clientSkills
          .slice(0, 3)
          .map((s) => `• Demonstrated proficiency in ${s}.`)
      : [
          `• Experienced ${appRecord.clientJobTitle || appRecord.role} with hands-on international standards.`,
          `• Reliable team contributor ready for immediate onboarding and shift flexibility.`,
          `• Committed to safety, compliance, and high service quality standards.`,
        ];
  const signature = [
    agencyName,
    agency.agencyEmail ? `Email: ${agency.agencyEmail}` : '',
    agency.agencyPhone ? `Phone / WhatsApp: ${agency.agencyPhone}` : '',
    agency.agencyWebsite ? `Website: ${agency.agencyWebsite}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const body = `Dear Hiring Team at ${appRecord.company},

I am writing on behalf of ${agencyName} to formally present our pre-screened candidate, ${appRecord.clientName}, for the ${appRecord.role} position${appRecord.country ? ` in ${appRecord.country}` : ''}.

Key highlights from ${appRecord.clientName}'s verified CV:
${skillBullets.join('\n')}

${appRecord.clientName} is fully prepared to complete the visa and work-permit process for ${appRecord.country || 'your location'} and is available for an online interview at your earliest convenience.

${appRecord.clientName}'s formatted CV is ready and will be attached to this email for your review. Please let us know if you would like to schedule an interview or request additional documentation.

Warm regards,
${signature}`;

  return { subject, body };
}

// Register new Searcher / Client (Optional CV Upload + gemini-3.5-flash-lite parsing when provided)
app.post('/api/portal/register', async (req: Request, res: Response) => {
  try {
    const body = req.body ?? {};
    const fullName = cleanString(body.fullName, 140);
    const email = sanitizeEmail(body.email);
    const phone = cleanString(body.phone, 60);
    const password = typeof body.password === 'string' ? body.password : '';
    const cvFile = body.cvFile as
      | { fileName?: string; mimeType?: string; dataBase64?: string; textContent?: string }
      | undefined
      | null;

    if (!fullName || fullName.length < 2) {
      res.status(400).json({ error: 'Full Name is required.' });
      return;
    }
    if (!email) {
      res.status(400).json({ error: 'A valid Email address is required.' });
      return;
    }
    if (!phone || phone.length < 5) {
      res.status(400).json({ error: 'Phone / WhatsApp number is required.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be at least 6 characters long.' });
      return;
    }

    const useSupabase = isSupabaseConfigured();
    const existing = useSupabase
      ? await findPortalUserByEmailSupabase(email)
      : await findPortalUserByEmailSql(email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists. Please log in instead.' });
      return;
    }

    const hasCv =
      Boolean(cvFile) &&
      typeof cvFile === 'object' &&
      typeof cvFile?.dataBase64 === 'string' &&
      cvFile.dataBase64.trim().length > 0;

    let safeFileName = '';
    let normalizedMime = '';
    let cleanBase64 = '';
    let sizeBytes = 0;
    let jobTitle = '';
    let yearsExperience = '';
    let skills: string[] = [];
    let languages: string[] = [];
    let education = '';
    let summary = '';
    let parsedCvText = '';

    if (hasCv && cvFile) {
      const rawMime = cleanString(cvFile.mimeType, 120).toLowerCase() || 'application/octet-stream';
      const isDocx =
        rawMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
        (typeof cvFile.fileName === 'string' && cvFile.fileName.toLowerCase().endsWith('.docx'));
      const allowedUpload = ALLOWED_CV_MIME_TYPES.has(rawMime) || isDocx;
      if (!allowedUpload) {
        res.status(400).json({ error: 'Unsupported CV format. Please upload PDF, DOCX, PNG, JPG, or WebP.' });
        return;
      }

      cleanBase64 = cvFile.dataBase64!.includes(',')
        ? cvFile.dataBase64!.split(',')[1]
        : cvFile.dataBase64!;
      sizeBytes = Buffer.byteLength(cleanBase64, 'base64');
      if (sizeBytes <= 0 || sizeBytes > MAX_CV_BYTES) {
        res.status(400).json({ error: 'CV file must be under 10 MB.' });
        return;
      }

      safeFileName = sanitizeDownloadFileName(cvFile.fileName || 'resume.pdf');
      normalizedMime = isDocx
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : rawMime;

      const extractedRawText = cleanString(cvFile.textContent, 24000);
      parsedCvText = extractedRawText;

      if (getGeminiApiKeys().length > 0) {
        try {
          const promptText = `Extract accurate structured career details from this candidate's CV ("${safeFileName}") for ${fullName}.
Do NOT invent degrees, employers, or skills not supported by the CV.
Return clean JSON including "parsedCvText" containing a concise plain-text digest (max 250 words) of their trade, years of experience, top employers/roles, and key skills.`;

          let inputPayload: unknown = null;
          if (extractedRawText) {
            inputPayload = `${promptText}\n\nCV TEXT:\n${extractedRawText}`;
          } else if (normalizedMime.startsWith('text/')) {
            const decoded = Buffer.from(cleanBase64, 'base64').toString('utf8').slice(0, 24000);
            parsedCvText = decoded;
            inputPayload = `${promptText}\n\nCV TEXT:\n${decoded}`;
          } else if (normalizedMime === 'application/pdf') {
            inputPayload = [
              { type: 'document', mime_type: 'application/pdf', data: cleanBase64 },
              { type: 'text', text: promptText },
            ];
          } else if (normalizedMime.startsWith('image/')) {
            inputPayload = [
              { type: 'image', mime_type: normalizedMime, data: cleanBase64 },
              { type: 'text', text: promptText },
            ];
          }

          if (inputPayload) {
            const interaction = await runWithGeminiKeyRotation((ai) =>
              ai.interactions.create({
                model: FALLBACK_MODEL_NAME, // gemini-3.5-flash-lite
                input: inputPayload as Parameters<typeof ai.interactions.create>[0]['input'],
                system_instruction:
                  'You are a precision CV parser. Extract strictly factual data into JSON. Never fabricate credentials.',
                store: false,
                response_format: {
                  type: 'text',
                  mime_type: 'application/json',
                  schema: {
                    type: 'object',
                    properties: {
                      jobTitle: { type: 'string' },
                      yearsExperience: { type: 'string' },
                      skills: { type: 'array', items: { type: 'string' } },
                      languages: { type: 'array', items: { type: 'string' } },
                      education: { type: 'string' },
                      summary: { type: 'string' },
                      parsedCvText: { type: 'string' },
                    },
                    required: ['jobTitle', 'yearsExperience', 'skills', 'summary', 'parsedCvText'],
                  },
                },
              })
            );
            const rawOut = extractFullOutputText(interaction).trim();
            const parsed = extractJsonBlock(rawOut) ?? (JSON.parse(rawOut) as Record<string, unknown>);
            jobTitle = cleanString(parsed.jobTitle, 140);
            yearsExperience = cleanString(parsed.yearsExperience, 60);
            skills = cleanStringArray(parsed.skills, 18, 60);
            languages = cleanStringArray(parsed.languages, 10, 40);
            education = cleanString(parsed.education, 200);
            summary = cleanString(parsed.summary, 600);
            parsedCvText = cleanString(parsed.parsedCvText, 4000) || extractedRawText || summary;
          }
        } catch (aiErr) {
          console.warn('Portal CV parsing warning (registration continues):', aiErr);
        }
      }
    }

    if (!parsedCvText) {
      parsedCvText = hasCv
        ? `${fullName} — ${jobTitle || 'Job Applicant'}. Skills: ${skills.join(', ') || 'See attached CV'}.`
        : `${fullName} — Registered candidate (CV not uploaded yet).`;
    }

    const userId = crypto.randomUUID();
    const passwordHash = hashPin(password);
    const cvUrlFallback = hasCv ? `/api/admin/portal-users/${userId}/cv` : '';
    const cvDocPayload = hasCv
      ? {
          fileName: safeFileName,
          mimeType: normalizedMime,
          sizeBytes,
          contentBase64: cleanBase64,
        }
      : null;

    const createdUser = useSupabase
      ? await createPortalUserSupabase(
          {
            id: userId,
            fullName,
            email,
            phone,
            passwordHash,
            jobTitle: jobTitle || 'Candidate',
            yearsExperience: yearsExperience || 'Not specified',
            skills,
            languages,
            education,
            summary,
            cvFileName: safeFileName,
            cvMimeType: normalizedMime,
            parsedCvText,
          },
          cvDocPayload
        )
      : await createPortalUserSql(
          {
            id: userId,
            fullName,
            email,
            phone,
            passwordHash,
            jobTitle: jobTitle || 'Candidate',
            yearsExperience: yearsExperience || 'Not specified',
            skills,
            languages,
            education,
            summary,
            cvUrl: cvUrlFallback,
            cvFileName: safeFileName,
            cvMimeType: normalizedMime,
            parsedCvText,
          },
          cvDocPayload
        );

    const session = signClientSessionToken({
      uid: createdUser.id,
      email: createdUser.email,
      fullName: createdUser.fullName,
    });

    res.status(201).json({
      token: session.token,
      expiresAt: session.expiresAt,
      user: toPublicPortalUser(createdUser),
    });
  } catch (err) {
    console.error('Error in POST /api/portal/register:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Could not complete registration.',
    });
  }
});

// Login Searcher / Client
app.post('/api/portal/login', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body ?? {};
    const safeEmail = sanitizeEmail(email);
    const rawPassword = typeof password === 'string' ? password : '';
    if (!safeEmail || !rawPassword) {
      res.status(400).json({ error: 'Please enter both your email and password.' });
      return;
    }

    const user = isSupabaseConfigured()
      ? await findPortalUserByEmailSupabase(safeEmail)
      : await findPortalUserByEmailSql(safeEmail);

    if (!user || !verifyPinHash(rawPassword, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const session = signClientSessionToken({
      uid: user.id,
      email: user.email,
      fullName: user.fullName,
    });

    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      user: toPublicPortalUser(user),
    });
  } catch (err) {
    console.error('Error in POST /api/portal/login:', err);
    res.status(500).json({ error: 'Could not sign in right now.' });
  }
});

// Get logged-in Searcher / Client profile (strictly isolated to authenticated user)
app.get('/api/portal/me', requireClient, async (req: AdminRequest, res: Response) => {
  try {
    const userId = req.client!.uid;
    const expectedEmail = (req.client!.email || '').trim().toLowerCase();
    const user = isSupabaseConfigured()
      ? await findPortalUserByIdSupabase(userId)
      : await findPortalUserByIdSql(userId);
    if (!user || user.id !== userId || (expectedEmail && user.email.trim().toLowerCase() !== expectedEmail)) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    res.json({ user: toPublicPortalUser(user) });
  } catch (err) {
    console.error('Error in GET /api/portal/me:', err);
    res.status(500).json({ error: 'Could not load profile.' });
  }
});

// Client: download strictly their own uploaded CV (never accepts external user ID)
app.get('/api/client/me/cv', requireClient, async (req: AdminRequest, res: Response) => {
  try {
    const userId = req.client!.uid;
    const expectedEmail = (req.client!.email || '').trim().toLowerCase();
    const useSupabase = isSupabaseConfigured();
    const owner = useSupabase
      ? await findPortalUserByIdSupabase(userId)
      : await findPortalUserByIdSql(userId);
    if (!owner || owner.id !== userId || (expectedEmail && owner.email.trim().toLowerCase() !== expectedEmail)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    if (useSupabase) {
      const supaDoc = await getPortalUserCvDocumentSupabase(userId);
      if (!supaDoc) {
        res.status(404).json({ error: 'CV file not found.' });
        return;
      }
      res.setHeader('Content-Type', supaDoc.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${sanitizeDownloadFileName(supaDoc.fileName)}"`
      );
      res.send(supaDoc.buffer);
      return;
    }

    const doc = await getPortalUserCvDocumentSql(userId);
    if (!doc) {
      res.status(404).json({ error: 'CV file not found.' });
      return;
    }
    res.setHeader('Content-Type', doc.mimeType || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${sanitizeDownloadFileName(doc.fileName)}"`
    );
    res.send(Buffer.from(doc.contentBase64, 'base64'));
  } catch (err) {
    console.error('Error in GET /api/client/me/cv:', err);
    res.status(500).json({ error: 'Could not download your CV.' });
  }
});

// Client clicks "I'm Interested" — server attaches hidden HR email, apply URL & salary from jobVault
app.post('/api/client/applications', requireClient, async (req: AdminRequest, res: Response) => {
  try {
    const portalUserId = req.client!.uid;
    const expectedEmail = (req.client!.email || '').trim().toLowerCase();
    const { jobId, company, country, role } = req.body ?? {};
    const safeJobId = cleanString(jobId, 160);
    const vaultJob = safeJobId ? jobVault.get(safeJobId) : undefined;

    const resolvedCompany = cleanString(vaultJob?.company ?? company, 160);
    const resolvedCountry = cleanString(vaultJob?.country ?? country, 100);
    const resolvedCity = cleanString(vaultJob?.city, 100);
    const resolvedRole = cleanString(vaultJob?.role ?? role, 160);

    if (!resolvedCompany || !resolvedRole) {
      res.status(400).json({ error: 'Company name and job position are required.' });
      return;
    }

    const useSupabase = isSupabaseConfigured();
    const owner = useSupabase
      ? await findPortalUserByIdSupabase(portalUserId)
      : await findPortalUserByIdSql(portalUserId);
    if (!owner || owner.id !== portalUserId || (expectedEmail && owner.email.trim().toLowerCase() !== expectedEmail)) {
      res.status(403).json({ error: 'Session verification failed. Please log in again.' });
      return;
    }

    const existingList = useSupabase
      ? await listJobApplicationsByUserSupabase(portalUserId, expectedEmail)
      : await listJobApplicationsByUserSql(portalUserId);

    const duplicate = existingList.find(
      (a) =>
        a.portalUserId === portalUserId &&
        a.company.toLowerCase() === resolvedCompany.toLowerCase() &&
        a.role.toLowerCase() === resolvedRole.toLowerCase()
    );
    if (duplicate) {
      res.json({ application: duplicate, alreadyExists: true });
      return;
    }

    const created = useSupabase
      ? await createJobApplicationSupabase({
          id: crypto.randomUUID(),
          portalUserId,
          company: resolvedCompany,
          country: resolvedCountry,
          city: resolvedCity,
          role: resolvedRole,
          experience: cleanString(vaultJob?.experience, 100),
          visaStatus: cleanString(vaultJob?.visaStatus, 60) || 'Verify With Employer',
          visaNote: cleanString(vaultJob?.visaNote, 240),
          salaryBenefits: cleanString(vaultJob?.salaryBenefits, 200),
          hrEmail: sanitizeEmail(vaultJob?.hrEmail),
          applyUrl: sanitizeHttpUrl(vaultJob?.applyUrl),
          status: 'Interested (Pending Admin Approval)',
          adminNotes: '',
          isManual: false,
        })
      : await createJobApplicationSql({
          id: crypto.randomUUID(),
          portalUserId,
          company: resolvedCompany,
          country: resolvedCountry,
          city: resolvedCity,
          role: resolvedRole,
          experience: cleanString(vaultJob?.experience, 100),
          visaStatus: cleanString(vaultJob?.visaStatus, 60) || 'Verify With Employer',
          visaNote: cleanString(vaultJob?.visaNote, 240),
          salaryBenefits: cleanString(vaultJob?.salaryBenefits, 200),
          hrEmail: sanitizeEmail(vaultJob?.hrEmail),
          applyUrl: sanitizeHttpUrl(vaultJob?.applyUrl),
          status: 'Interested (Pending Admin Approval)',
          adminNotes: '',
          isManual: false,
        });

    // Return strictly redacted client view
    res.status(201).json({
      application: {
        id: created.id,
        portalUserId: created.portalUserId,
        company: created.company,
        country: created.country,
        city: created.city,
        role: created.role,
        status: created.status,
        adminNotes: created.adminNotes,
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
      },
    });
  } catch (err) {
    console.error('Error in POST /api/client/applications:', err);
    res.status(500).json({ error: 'Could not submit your interest right now.' });
  }
});

// Client: live synced list of their own applications & statuses (strictly isolated & redacted)
app.get('/api/client/applications', requireClient, async (req: AdminRequest, res: Response) => {
  try {
    const portalUserId = req.client!.uid;
    const expectedEmail = (req.client!.email || '').trim().toLowerCase();
    const useSupabase = isSupabaseConfigured();

    // Verify authenticated user identity matches database record
    const owner = useSupabase
      ? await findPortalUserByIdSupabase(portalUserId)
      : await findPortalUserByIdSql(portalUserId);
    if (!owner || owner.id !== portalUserId || (expectedEmail && owner.email.trim().toLowerCase() !== expectedEmail)) {
      res.status(403).json({ error: 'Session verification failed. Please log in again.' });
      return;
    }

    const applications = useSupabase
      ? await listJobApplicationsByUserSupabase(portalUserId, expectedEmail)
      : await listJobApplicationsByUserSql(portalUserId);
    res.json({
      applications: applications.filter((a) => a.portalUserId === portalUserId),
    });
  } catch (err) {
    console.error('Error in GET /api/client/applications:', err);
    res.status(500).json({ error: 'Could not load your applications.' });
  }
});

// Admin: list all registered Searchers / Clients (for manual app assignment & approvals)
app.get('/api/admin/portal-users', requireAdmin, async (_req: AdminRequest, res: Response) => {
  try {
    const users = isSupabaseConfigured()
      ? await listPortalUsersSupabase()
      : await listPortalUsersSql();
    res.json({ users: users.map(toPublicPortalUser) });
  } catch (err) {
    console.error('Error in GET /api/admin/portal-users:', err);
    res.status(500).json({ error: 'Could not load registered clients.' });
  }
});

// Admin: securely reset a registered client's password (stored as scrypt hash only)
app.post(
  '/api/admin/portal-users/:id/reset-password',
  requireAdmin,
  async (req: AdminRequest, res: Response) => {
    try {
      const userId = cleanString(req.params.id, 100);
      const newPassword =
        typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      if (!userId) {
        res.status(400).json({ error: 'Client ID is required.' });
        return;
      }
      if (newPassword.length < 6 || newPassword.length > 128) {
        res.status(400).json({
          error: 'New password must be between 6 and 128 characters.',
        });
        return;
      }
      const passwordHash = hashPin(newPassword);
      const ok = isSupabaseConfigured()
        ? await updatePortalUserPasswordHashSupabase(userId, passwordHash)
        : await updatePortalUserPasswordHashSql(userId, passwordHash);
      if (!ok) {
        res.status(404).json({ error: 'Registered user not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('Error in POST /api/admin/portal-users/:id/reset-password:', err);
      res.status(500).json({ error: 'Could not reset user password.' });
    }
  }
);

// Admin: download a registered client's original uploaded CV
app.get('/api/admin/portal-users/:id/cv', requireAdmin, async (req: AdminRequest, res: Response) => {
  try {
    const userId = cleanString(req.params.id, 100);
    if (!userId) {
      res.status(400).json({ error: 'Client ID is required.' });
      return;
    }

    if (isSupabaseConfigured()) {
      const supaDoc = await getPortalUserCvDocumentSupabase(userId);
      if (!supaDoc) {
        res.status(404).json({ error: 'CV file not found.' });
        return;
      }
      res.setHeader('Content-Type', supaDoc.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${sanitizeDownloadFileName(supaDoc.fileName)}"`
      );
      res.send(supaDoc.buffer);
      return;
    }

    const doc = await getPortalUserCvDocumentSql(userId);
    if (!doc) {
      res.status(404).json({ error: 'CV file not found.' });
      return;
    }
    res.setHeader('Content-Type', doc.mimeType || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${sanitizeDownloadFileName(doc.fileName)}"`
    );
    res.send(Buffer.from(doc.contentBase64, 'base64'));
  } catch (err) {
    console.error('Error in GET /api/admin/portal-users/:id/cv:', err);
    res.status(500).json({ error: 'Could not download client CV.' });
  }
});

// Admin: list all client job applications & requests
app.get('/api/admin/applications', requireAdmin, async (_req: AdminRequest, res: Response) => {
  try {
    const applications = isSupabaseConfigured()
      ? await listAllJobApplicationsAdminSupabase()
      : await listAllJobApplicationsAdminSql();
    res.json({ applications });
  } catch (err) {
    console.error('Error in GET /api/admin/applications:', err);
    res.status(500).json({ error: 'Could not load applications.' });
  }
});

// Admin: manually create & assign a job application to any registered client
app.post('/api/admin/applications', requireAdmin, async (req: AdminRequest, res: Response) => {
  try {
    const body = req.body ?? {};
    const portalUserId = cleanString(body.portalUserId, 100);
    const company = cleanString(body.company, 160);
    const country = cleanString(body.country, 100);
    const city = cleanString(body.city, 100);
    const role = cleanString(body.role, 160);
    const hrEmail = sanitizeEmail(body.hrEmail);
    const applyUrl = sanitizeHttpUrl(body.applyUrl);
    const salaryBenefits = cleanString(body.salaryBenefits, 200);
    const visaStatus = normalizeVisaStatus(body.visaStatus);
    const visaNote = cleanString(body.visaNote, 240);
    const experience = cleanString(body.experience, 100);
    const status = VALID_PORTAL_APP_STATUSES.has(cleanString(body.status, 80))
      ? cleanString(body.status, 80)
      : 'Applied';
    const adminNotes = cleanString(body.adminNotes, 1000);

    if (!portalUserId || !company || !role) {
      res.status(400).json({ error: 'Client, Company Name, and Job Position are required.' });
      return;
    }

    const created = isSupabaseConfigured()
      ? await createJobApplicationSupabase({
          id: crypto.randomUUID(),
          portalUserId,
          company,
          country,
          city,
          role,
          experience,
          visaStatus,
          visaNote,
          salaryBenefits,
          hrEmail,
          applyUrl,
          status,
          adminNotes,
          isManual: true,
        })
      : await createJobApplicationSql({
          id: crypto.randomUUID(),
          portalUserId,
          company,
          country,
          city,
          role,
          experience,
          visaStatus,
          visaNote,
          salaryBenefits,
          hrEmail,
          applyUrl,
          status,
          adminNotes,
          isManual: true,
        });

    res.status(201).json({ application: created });
  } catch (err) {
    console.error('Error in POST /api/admin/applications:', err);
    res.status(500).json({ error: 'Could not create manual application.' });
  }
});

// Admin: manually update status, admin notes, HR email, or apply link
app.patch('/api/admin/applications/:id', requireAdmin, async (req: AdminRequest, res: Response) => {
  try {
    const id = cleanString(req.params.id, 100);
    if (!id) {
      res.status(400).json({ error: 'Application ID is required.' });
      return;
    }
    const body = req.body ?? {};
    const patch: { status?: string; adminNotes?: string; hrEmail?: string; applyUrl?: string } = {};

    if (typeof body.status === 'string') {
      const candidateStatus = cleanString(body.status, 80);
      if (!VALID_PORTAL_APP_STATUSES.has(candidateStatus)) {
        res.status(400).json({ error: 'Invalid application status value.' });
        return;
      }
      patch.status = candidateStatus;
    }
    if (typeof body.adminNotes === 'string') {
      patch.adminNotes = cleanString(body.adminNotes, 1200);
    }
    if (typeof body.hrEmail === 'string') {
      patch.hrEmail = body.hrEmail.trim() ? sanitizeEmail(body.hrEmail) : '';
    }
    if (typeof body.applyUrl === 'string') {
      patch.applyUrl = body.applyUrl.trim() ? sanitizeHttpUrl(body.applyUrl) : '';
    }

    const ok = isSupabaseConfigured()
      ? await updateJobApplicationSupabase(id, patch)
      : await updateJobApplicationSql(id, patch);

    if (!ok) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    res.json({ success: true, id, ...patch });
  } catch (err) {
    console.error('Error in PATCH /api/admin/applications/:id:', err);
    res.status(500).json({ error: 'Could not update application.' });
  }
});

// Admin: delete an application record
app.delete('/api/admin/applications/:id', requireAdmin, async (req: AdminRequest, res: Response) => {
  try {
    const id = cleanString(req.params.id, 100);
    if (!id) {
      res.status(400).json({ error: 'Application ID is required.' });
      return;
    }
    const ok = isSupabaseConfigured()
      ? await deleteJobApplicationSupabase(id)
      : await deleteJobApplicationSql(id);
    if (!ok) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    res.json({ success: true, id });
  } catch (err) {
    console.error('Error in DELETE /api/admin/applications/:id:', err);
    res.status(500).json({ error: 'Could not delete application.' });
  }
});

// Admin: 1-Click Custom "On Behalf of Candidate" Email Generator (gemini-3.5-flash-lite)
app.post('/api/admin/applications/:id/draft-email', requireAdmin, async (req: AdminRequest, res: Response) => {
  try {
    const id = cleanString(req.params.id, 100);
    if (!id) {
      res.status(400).json({ error: 'Application ID is required.' });
      return;
    }
    const appRecord = isSupabaseConfigured()
      ? await getJobApplicationByIdSupabase(id)
      : await getJobApplicationByIdSql(id);
    if (!appRecord) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }

    const storedBranding = (await getAgencyBrandingSetting().catch(() => null)) || {};
    const bodyBranding =
      req.body?.agencyBranding && typeof req.body.agencyBranding === 'object'
        ? (req.body.agencyBranding as Record<string, unknown>)
        : {};
    const agency = {
      agencyName:
        cleanString(bodyBranding.agencyName, 120) ||
        cleanString(storedBranding.agencyName, 120) ||
        'AtlasHire Recruitment Agency',
      agencyEmail:
        sanitizeEmail(bodyBranding.agencyEmail) ||
        sanitizeEmail(storedBranding.agencyEmail),
      agencyPhone:
        cleanString(bodyBranding.agencyPhone, 60) ||
        cleanString(storedBranding.agencyPhone, 60),
      agencyWebsite:
        cleanString(bodyBranding.agencyWebsite, 120) ||
        cleanString(storedBranding.agencyWebsite, 120),
    };

    const yearsRaw = appRecord.clientYearsExperience || 'Experienced';
    const yearsNumMatch = yearsRaw.match(/\d+/);
    const yearsLabel = yearsNumMatch ? yearsNumMatch[0] : yearsRaw;
    const expectedSubject = `Application for ${appRecord.role} – Pre-Screened Candidate: ${appRecord.clientName} (${yearsLabel} Yrs Exp)`;
    const fallbackDraft = buildFallbackClientAgencyEmail(appRecord, agency);

    let subject = expectedSubject;
    let bodyText = fallbackDraft.body;

    if (getGeminiApiKeys().length > 0) {
      try {
        const prompt = `Write a crisp, formal agency cover email presenting a pre-screened candidate to an employer HR team.

EXACT SUBJECT LINE:
${expectedSubject}

REQUIRED BODY STRUCTURE (plain text, NO markdown bold/asterisks):
1. Greeting addressed to the Hiring Team at ${appRecord.company}.
2. Short opening paragraph introducing ${appRecord.clientName} on behalf of "${agency.agencyName}" for the ${appRecord.role} position${appRecord.country ? ` in ${appRecord.country}` : ''}.
3. Exactly 3 concise bullet points (starting with "• ") highlighting ${appRecord.clientName}'s REAL experience, trade, and skills extracted from the CV below. NEVER invent degrees, certifications, or employers.
4. One clear sentence confirming ${appRecord.clientName}'s visa/work-permit readiness for ${appRecord.country || 'relocation'} and availability for an interview.
5. Clear note stating: "${appRecord.clientName}'s formatted CV is ready for attachment."
6. Professional sign-off with the agency's contact details:
${agency.agencyName}
${agency.agencyEmail ? `Email: ${agency.agencyEmail}` : ''}
${agency.agencyPhone ? `Phone / WhatsApp: ${agency.agencyPhone}` : ''}
${agency.agencyWebsite ? `Website: ${agency.agencyWebsite}` : ''}

CANDIDATE CV DIGEST:
Name: ${appRecord.clientName}
Current / Target Role: ${appRecord.clientJobTitle || appRecord.role}
Experience: ${appRecord.clientYearsExperience}
Top Skills: ${appRecord.clientSkills.join(', ') || 'See parsed CV text'}
Parsed CV Summary: ${appRecord.clientParsedCvText.slice(0, 3500)}`;

        const interaction = await runWithGeminiKeyRotation((ai) =>
          ai.interactions.create({
            model: FALLBACK_MODEL_NAME, // gemini-3.5-flash-lite
            input: prompt,
            system_instruction:
              'You are an international recruitment agency writer. Return clean plain-text JSON with exact subject and body fields. No markdown syntax.',
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  subject: { type: 'string' },
                  body: { type: 'string' },
                },
                required: ['subject', 'body'],
              },
            },
          })
        );
        const rawOut = extractFullOutputText(interaction).trim();
        const parsed = extractJsonBlock(rawOut) ?? (JSON.parse(rawOut) as Record<string, unknown>);
        subject = cleanString(parsed.subject, 220) || expectedSubject;
        if (typeof parsed.body === 'string' && parsed.body.trim().length > 60) {
          bodyText = parsed.body.trim().slice(0, 4000);
        }
      } catch (aiErr) {
        console.warn('Agency email generation fallback used:', aiErr);
      }
    }

    res.json({
      subject,
      body: bodyText,
      toEmail: appRecord.hrEmail,
      applicationId: appRecord.id,
    });
  } catch (err) {
    console.error('Error in POST /api/admin/applications/:id/draft-email:', err);
    res.status(500).json({ error: 'Could not generate client cover email.' });
  }
});

// ---------- B2B Portal Licensing Inquiries ----------

const PORTAL_PACKAGES: Record<string, { name: string; priceUsd: number }> = {
  starter: { name: 'Starter Agency Pack', priceUsd: 999 },
  growth: { name: 'Growth Business Pro', priceUsd: 1990 },
  enterprise: { name: 'Enterprise White-Label Suite', priceUsd: 4999 },
};

const VALID_INQUIRY_STATUSES = new Set([
  'New Lead',
  'Demo Scheduled',
  'Proposal Sent',
  'Closed Won',
  'Archived',
]);

// Public: submit a B2B "Buy This Portal / Live Demo" inquiry
app.post('/api/portal-inquiries', async (req: Request, res: Response) => {
  try {
    const body = req.body ?? {};
    const rawPkgId = cleanString(body.packageId, 40).toLowerCase();
    const pkg = PORTAL_PACKAGES[rawPkgId] || PORTAL_PACKAGES.growth;
    const resolvedPackageId = rawPkgId in PORTAL_PACKAGES ? rawPkgId : 'growth';
    const businessName = cleanString(body.businessName, 160);
    const contactPerson = cleanString(body.contactPerson, 140);
    const whatsapp = cleanString(body.whatsapp, 60);
    const email = sanitizeEmail(body.email);
    const targetCountry = cleanString(body.targetCountry, 120);
    const notes = cleanString(body.notes, 1000);

    if (!businessName || businessName.length < 2) {
      res.status(400).json({ error: 'Business or Agency Name is required.' });
      return;
    }
    if (!contactPerson || contactPerson.length < 2) {
      res.status(400).json({ error: 'Contact Person name is required.' });
      return;
    }
    if (!whatsapp || whatsapp.length < 5) {
      res.status(400).json({ error: 'WhatsApp number is required.' });
      return;
    }
    if (!email) {
      res.status(400).json({ error: 'A valid business Email address is required.' });
      return;
    }
    if (!targetCountry || targetCountry.length < 2) {
      res.status(400).json({ error: 'Target Country is required.' });
      return;
    }

    const payload = {
      id: crypto.randomUUID(),
      packageId: resolvedPackageId,
      packageName: pkg.name,
      priceUsd: pkg.priceUsd,
      businessName,
      contactPerson,
      whatsapp,
      email,
      targetCountry,
      notes,
    };

    if (isSupabaseConfigured()) {
      try {
        const inquiry = await createPortalInquirySupabase(payload);
        res.status(201).json({ inquiry, storage: 'supabase' });
        return;
      } catch (err) {
        if (!isSupabaseTableMissing(err)) {
          console.warn('Supabase portal_inquiries fallback to Cloud SQL:', err);
        }
      }
    }

    const inquiry = await createPortalInquirySql(payload);
    res.status(201).json({ inquiry, storage: 'cloudsql' });
  } catch (err) {
    console.error('Error in POST /api/portal-inquiries:', err);
    res.status(500).json({ error: 'Could not submit your inquiry right now.' });
  }
});

// Admin: list all B2B portal leads
app.get('/api/admin/portal-inquiries', requireAdmin, async (_req: AdminRequest, res: Response) => {
  try {
    if (isSupabaseConfigured()) {
      try {
        const inquiries = await listPortalInquiriesSupabase();
        res.json({ inquiries });
        return;
      } catch (err) {
        if (!isSupabaseTableMissing(err)) {
          console.warn('Supabase listPortalInquiries fallback to Cloud SQL:', err);
        }
      }
    }
    const inquiries = await listPortalInquiriesSql();
    res.json({ inquiries });
  } catch (err) {
    console.error('Error in GET /api/admin/portal-inquiries:', err);
    res.status(500).json({ error: 'Could not load B2B portal leads.' });
  }
});

// Admin: update a B2B lead status
app.patch('/api/admin/portal-inquiries/:id', requireAdmin, async (req: AdminRequest, res: Response) => {
  try {
    const id = cleanString(req.params.id, 100);
    const status = cleanString(req.body?.status, 60);
    if (!id || !VALID_INQUIRY_STATUSES.has(status)) {
      res.status(400).json({ error: 'Valid lead ID and status are required.' });
      return;
    }

    let ok = false;
    if (isSupabaseConfigured()) {
      try {
        ok = await updatePortalInquiryStatusSupabase(id, status);
      } catch (err) {
        if (!isSupabaseTableMissing(err)) {
          console.warn('Supabase updatePortalInquiry fallback to Cloud SQL:', err);
        }
      }
    }
    if (!ok) {
      ok = await updatePortalInquiryStatusSql(id, status);
    }
    if (!ok) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }
    res.json({ ok: true, id, status });
  } catch (err) {
    console.error('Error in PATCH /api/admin/portal-inquiries/:id:', err);
    res.status(500).json({ error: 'Could not update lead status.' });
  }
});

// Admin: delete a B2B lead
app.delete('/api/admin/portal-inquiries/:id', requireAdmin, async (req: AdminRequest, res: Response) => {
  try {
    const id = cleanString(req.params.id, 100);
    if (!id) {
      res.status(400).json({ error: 'Lead ID is required.' });
      return;
    }

    let ok = false;
    if (isSupabaseConfigured()) {
      try {
        ok = await deletePortalInquirySupabase(id);
      } catch (err) {
        if (!isSupabaseTableMissing(err)) {
          console.warn('Supabase deletePortalInquiry fallback to Cloud SQL:', err);
        }
      }
    }
    if (!ok) {
      ok = await deletePortalInquirySql(id);
    }
    if (!ok) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Error in DELETE /api/admin/portal-inquiries/:id:', err);
    res.status(500).json({ error: 'Could not delete lead.' });
  }
});

// Unknown API routes return clean JSON 404
app.use('/api/*', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AtlasHire server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
